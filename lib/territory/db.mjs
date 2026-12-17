import { createClient } from '@supabase/supabase-js';
import { STATUSES } from './csv.mjs';
import { applyFixtureUpdates, loadFixturePins, loadFixtureZctas } from './fixture.mjs';
import { asBoolean, asNumber, emptyToNull, roundTo } from './rows.mjs';

const STATUS_SET = new Set(STATUSES);
const PAGE_SIZE = 1000;
const ATTRIBUTE_TTL_MS = 10 * 60 * 1000;
const ZCTA_COLUMNS = [
  'zcta', 'state', 'place_name', 'market', 'lat', 'lon', 'score',
  'home_value_ratio', 'median_home_value', 'median_income', 'housing_units', 'median_year_built',
  'owner_occupied_units', 'owner_homes_10mi', 'sw_miles', 'college_miles',
  'nearest_college', 'residential', 'new_market', 'top100', 'top100_production',
].join(',');

let clientSingleton = null;
let attributeCache = { at: 0, rows: null };

export class TerritoryDataError extends Error {
  constructor(message, status = 500, code = 'data_error') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function envValue(name) {
  const value = process.env[name];
  return typeof value === 'string' && value.trim() ? value.trim() : '';
}

export function fixtureEnabled() {
  if (process.env.TERRITORY_USE_FIXTURE !== '1') return false;
  return !envValue('TERRITORY_SUPABASE_URL') && !envValue('TERRITORY_SUPABASE_SERVICE_KEY');
}

export function dataSource() {
  return fixtureEnabled() ? 'fixture' : 'database';
}

function configMessage() {
  const localHint = process.env.NODE_ENV === 'production'
    ? ''
    : ' For a local sample map, set TERRITORY_USE_FIXTURE=1 and leave the Supabase variables unset.';
  return `Territory data is not configured. Set TERRITORY_SUPABASE_URL and TERRITORY_SUPABASE_SERVICE_KEY.${localHint}`;
}

function assertServiceKey(key) {
  if (key.startsWith('sb_publishable_')) {
    throw new TerritoryDataError(
      'TERRITORY_SUPABASE_SERVICE_KEY is a publishable key. Use the service role key on the server only.',
      503,
      'not_configured'
    );
  }
  const parts = key.split('.');
  if (parts.length < 2) return;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    if (payload.role === 'anon' || payload.role === 'authenticated') {
      throw new TerritoryDataError(
        'TERRITORY_SUPABASE_SERVICE_KEY must be the service role key, not the anon key.',
        503,
        'not_configured'
      );
    }
  } catch (err) {
    if (err instanceof TerritoryDataError) throw err;
  }
}

function getClient() {
  const url = envValue('TERRITORY_SUPABASE_URL');
  const key = envValue('TERRITORY_SUPABASE_SERVICE_KEY');
  if (!url || !key) throw new TerritoryDataError(configMessage(), 503, 'not_configured');
  assertServiceKey(key);
  if (!clientSingleton) {
    clientSingleton = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return clientSingleton;
}

function throwDb(error, action) {
  const message = error?.message || '';
  console.error(`Territory ${action} failed: ${error?.code || ''} ${message}`.slice(0, 500));
  if (/does not exist|schema cache|Could not find the table/i.test(message)) {
    throw new TerritoryDataError(
      'Territory tables are not in Supabase yet. Run supabase/territory_schema.sql, then load the tables.',
      503,
      'tables_missing'
    );
  }
  if (/permission denied|row-level security|42501/i.test(message)) {
    throw new TerritoryDataError(
      'The service role could not access the territory tables. Check the grants and TERRITORY_SUPABASE_SERVICE_KEY.',
      503,
      'forbidden'
    );
  }
  throw new TerritoryDataError(`Could not ${action} territory data.`, 502, 'data_error');
}

async function selectAll(client, table, columns, orderColumn) {
  const head = await client
    .from(table)
    .select(columns, { count: 'exact' })
    .order(orderColumn, { ascending: true })
    .range(0, PAGE_SIZE - 1);
  if (head.error) throwDb(head.error, `read ${table}`);
  const rows = [...(head.data || [])];
  const total = head.count ?? rows.length;
  if (rows.length < PAGE_SIZE || rows.length >= total) return rows;

  const requests = [];
  for (let from = PAGE_SIZE; from < total; from += PAGE_SIZE) {
    requests.push(
      client.from(table).select(columns).order(orderColumn, { ascending: true }).range(from, from + PAGE_SIZE - 1)
    );
  }
  const rest = await Promise.all(requests);
  for (const part of rest) {
    if (part.error) throwDb(part.error, `read ${table}`);
    rows.push(...(part.data || []));
  }
  return rows;
}

function mapAttribute(row) {
  return {
    zcta: /^\d{1,5}$/.test(String(row.zcta ?? '').trim())
      ? String(row.zcta).trim().padStart(5, '0')
      : String(row.zcta ?? '').trim(),
    state: row.state || '',
    placeName: emptyToNull(row.place_name),
    market: row.market || '',
    lat: asNumber(row.lat),
    lon: asNumber(row.lon),
    score: roundTo(row.score, 1),
    homeValueRatio: roundTo(row.home_value_ratio, 3),
    medianHomeValue: roundTo(row.median_home_value, 0),
    medianIncome: roundTo(row.median_income, 0),
    housingUnits: asNumber(row.housing_units),
    medianYearBuilt: asNumber(row.median_year_built),
    ownerOccupiedUnits: asNumber(row.owner_occupied_units),
    ownerHomes10mi: asNumber(row.owner_homes_10mi),
    swMiles: roundTo(row.sw_miles, 1),
    collegeMiles: roundTo(row.college_miles, 1),
    nearestCollege: emptyToNull(row.nearest_college),
    residential: asBoolean(row.residential),
    newMarket: asBoolean(row.new_market) === true,
    top100: asBoolean(row.top100) === true,
    top100Production: asNumber(row.top100_production),
  };
}

async function loadAttributes(client) {
  if (attributeCache.rows && Date.now() - attributeCache.at < ATTRIBUTE_TTL_MS) {
    return attributeCache.rows;
  }
  const rows = await selectAll(client, 'territory_zctas', ZCTA_COLUMNS, 'zcta');
  const mapped = rows.map(mapAttribute);
  attributeCache = { at: Date.now(), rows: mapped };
  return mapped;
}

export async function loadTerritoryZctas() {
  if (fixtureEnabled()) return loadFixtureZctas();
  const client = getClient();
  const [attributes, statuses] = await Promise.all([
    loadAttributes(client),
    selectAll(client, 'territory_status', 'zcta,status,intern_name,notes,updated_at,updated_by', 'zcta'),
  ]);
  const byZip = new Map(statuses.map((row) => [String(row.zcta).padStart(5, '0'), row]));
  return attributes.map((row) => {
    const status = byZip.get(row.zcta);
    return {
      ...row,
      status: STATUS_SET.has(status?.status) ? status.status : 'unfilled',
      internName: emptyToNull(status?.intern_name),
      notes: emptyToNull(status?.notes),
      updatedAt: status?.updated_at || null,
      updatedBy: emptyToNull(status?.updated_by),
    };
  });
}

export async function loadPins() {
  if (fixtureEnabled()) return loadFixturePins();
  const client = getClient();
  const [colleges, stores] = await Promise.all([
    selectAll(client, 'territory_colleges', 'id,name,city,state,lat,lon,undergrad_enrollment', 'id'),
    selectAll(client, 'territory_sw_stores', 'id,address,city,state,lat,lon', 'id'),
  ]);
  return {
    colleges: colleges
      .map((row) => ({
        id: String(row.id),
        name: row.name || 'College',
        city: row.city || '',
        state: row.state || '',
        lat: asNumber(row.lat),
        lon: asNumber(row.lon),
        enrollment: asNumber(row.undergrad_enrollment) || 0,
      }))
      .filter((row) => row.lat != null && row.lon != null),
    stores: stores
      .map((row) => ({
        id: String(row.id),
        address: row.address || '',
        city: row.city || '',
        state: row.state || '',
        lat: asNumber(row.lat),
        lon: asNumber(row.lon),
      }))
      .filter((row) => row.lat != null && row.lon != null),
  };
}

export async function applyStatusUpdates(updates, username) {
  if (!Array.isArray(updates) || updates.length === 0) {
    throw new TerritoryDataError('No updates were sent.', 400, 'bad_update');
  }
  if (updates.length > 20000) {
    throw new TerritoryDataError('Too many updates in one request.', 400, 'bad_update');
  }
  const actor = String(username || '').slice(0, 320);
  const now = new Date().toISOString();
  const groups = new Map();

  for (const update of updates) {
    const zcta = String(update?.zcta || '').trim();
    const status = update?.status;
    if (!/^\d{5}$/.test(zcta) || !STATUS_SET.has(status)) {
      throw new TerritoryDataError('Each update needs a 5-digit zip and a valid status.', 400, 'bad_update');
    }
    const hasIntern = Object.prototype.hasOwnProperty.call(update, 'internName');
    const hasNotes = Object.prototype.hasOwnProperty.call(update, 'notes');
    if (hasIntern && update.internName && String(update.internName).length > 200) {
      throw new TerritoryDataError('Intern name is longer than 200 characters.', 400, 'bad_update');
    }
    if (hasNotes && update.notes && String(update.notes).length > 4000) {
      throw new TerritoryDataError('Notes are longer than 4000 characters.', 400, 'bad_update');
    }
    const key = `${hasIntern ? 'i' : ''}${hasNotes ? 'n' : ''}`;
    if (!groups.has(key)) groups.set(key, []);
    const row = { zcta, status, updated_at: now, updated_by: actor };
    if (hasIntern) row.intern_name = emptyToNull(update.internName);
    if (hasNotes) row.notes = emptyToNull(update.notes);
    groups.get(key).push(row);
  }

  if (fixtureEnabled()) {
    await applyFixtureUpdates(updates.map((update) => ({
      zcta: String(update.zcta).trim(),
      status: update.status,
      ...(Object.prototype.hasOwnProperty.call(update, 'internName')
        ? { internName: emptyToNull(update.internName) }
        : {}),
      ...(Object.prototype.hasOwnProperty.call(update, 'notes')
        ? { notes: emptyToNull(update.notes) }
        : {}),
    })), actor);
    return { applied: updates.length, updatedAt: now, updatedBy: actor };
  }

  const client = getClient();
  let applied = 0;
  for (const rows of groups.values()) {
    for (let i = 0; i < rows.length; i += 400) {
      const slice = rows.slice(i, i + 400);
      const { error } = await client.from('territory_status').upsert(slice, { onConflict: 'zcta' });
      if (error) throwDb(error, 'save');
      applied += slice.length;
    }
  }
  return { applied, updatedAt: now, updatedBy: actor };
}
