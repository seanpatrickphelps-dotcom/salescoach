/** Column order for the compact /api/territory/zctas payload. */
export const ZCTA_FIELDS = [
  'zcta',
  'state',
  'placeName',
  'market',
  'lat',
  'lon',
  'score',
  'homeValueRatio',
  'medianHomeValue',
  'medianIncome',
  'housingUnits',
  'sizeBasisUnits',
  'medianYearBuilt',
  'ownerOccupiedUnits',
  'ownerHomes10mi',
  'swMiles',
  'swStores10mi',
  'swDensity10k',
  'hdd',
  'collegeMiles',
  'nearestCollege',
  'residential',
  'newMarket',
  'top100',
  'top100Production',
  'status',
  'internName',
  'notes',
  'updatedAt',
  'updatedBy',
];

export function packZctas(rows) {
  return {
    fields: ZCTA_FIELDS,
    rows: rows.map((row) => ZCTA_FIELDS.map((field) => {
      const value = row[field];
      return value === undefined ? null : value;
    })),
  };
}

export function unpackZctas(payload) {
  const fields = Array.isArray(payload?.fields) ? payload.fields : ZCTA_FIELDS;
  const rows = Array.isArray(payload?.rows) ? payload.rows : [];
  return rows.map((values) => {
    const row = {};
    for (let i = 0; i < fields.length; i += 1) row[fields[i]] = values[i] ?? null;
    return row;
  });
}

export function roundTo(value, digits) {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return null;
  const p = 10 ** digits;
  return Math.round(n * p) / p;
}

export function asNumber(value) {
  if (value == null || value === '') return null;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

export function asBoolean(value) {
  if (value == null || value === '') return null;
  if (typeof value === 'boolean') return value;
  if (value === 't' || value === 'true' || value === '1') return true;
  if (value === 'f' || value === 'false' || value === '0') return false;
  return null;
}

export function emptyToNull(value) {
  if (value == null) return null;
  const text = String(value).trim();
  return text ? text : null;
}
