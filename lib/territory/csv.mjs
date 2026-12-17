import { emptyToNull } from './rows.mjs';

export const STATUSES = ['filled', 'unfilled', 'not_this_year'];
const STATUS_SET = new Set(STATUSES);

const HEADER_ALIASES = {
  zip: 'zip',
  zcta: 'zip',
  zipcode: 'zip',
  zip_code: 'zip',
  status: 'status',
  intern_name: 'internName',
  intern: 'internName',
  internname: 'internName',
  notes: 'notes',
  note: 'notes',
};

const EXPORT_COLUMNS = [
  ['zip', (row) => row.zcta],
  ['status', (row) => row.status || 'unfilled'],
  ['intern_name', (row) => row.internName || ''],
  ['notes', (row) => row.notes || ''],
  ['state', (row) => row.state || ''],
  ['place_name', (row) => row.placeName || ''],
  ['market', (row) => row.market || ''],
  ['score', (row) => row.score ?? ''],
  ['residential', (row) => (row.residential === false ? 'false' : 'true')],
  ['median_home_value', (row) => row.medianHomeValue ?? ''],
  ['median_income', (row) => row.medianIncome ?? ''],
  ['housing_units', (row) => row.housingUnits ?? ''],
  ['size_basis_units', (row) => row.sizeBasisUnits ?? ''],
  ['median_year_built', (row) => row.medianYearBuilt ?? ''],
  ['owner_occupied_units', (row) => row.ownerOccupiedUnits ?? ''],
  ['owner_homes_10mi', (row) => row.ownerHomes10mi ?? ''],
  ['home_value_ratio', (row) => row.homeValueRatio ?? ''],
  ['sw_miles', (row) => row.swMiles ?? ''],
  ['sw_stores_10mi', (row) => row.swStores10mi ?? ''],
  ['sw_density_10k', (row) => row.swDensity10k ?? ''],
  ['hdd', (row) => row.hdd ?? ''],
  ['college_miles', (row) => row.collegeMiles ?? ''],
  ['nearest_college', (row) => row.nearestCollege || ''],
  ['top100', (row) => (row.top100 ? 'true' : 'false')],
  ['top100_production', (row) => row.top100Production ?? ''],
  ['new_market', (row) => (row.newMarket ? 'true' : 'false')],
];

export function normalizeStatus(value) {
  if (typeof value !== 'string') return null;
  const token = value.trim().toLowerCase().replace(/[\s-]+/g, '_');
  return STATUS_SET.has(token) ? token : null;
}

export function parseCsv(text) {
  const src = String(text ?? '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const table = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  let line = 1;
  let rowLine = 1;

  const pushField = () => {
    row.push(field);
    field = '';
  };
  const pushRow = () => {
    table.push({ line: rowLine, cells: row });
    row = [];
    rowLine = line;
  };

  for (let i = 0; i < src.length; i += 1) {
    const char = src[i];
    if (inQuotes) {
      if (char === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        if (char === '\n') line += 1;
        field += char;
      }
      continue;
    }
    if (char === '"') {
      inQuotes = true;
      continue;
    }
    if (char === ',') {
      pushField();
      continue;
    }
    if (char === '\n') {
      pushField();
      pushRow();
      line += 1;
      rowLine = line;
      continue;
    }
    field += char;
  }
  if (inQuotes) {
    return { fileError: 'A quoted field was never closed.', records: [] };
  }
  if (field.length || row.length) {
    pushField();
    pushRow();
  }
  return { fileError: null, records: interpret(table) };
}

function interpret(table) {
  const headerRow = table.find((entry) => entry.cells.some((cell) => String(cell).trim()));
  if (!headerRow) return [];
  const columns = headerRow.cells.map((cell) => HEADER_ALIASES[String(cell).trim().toLowerCase()] || null);
  if (!columns.includes('zip') || !columns.includes('status')) {
    return { missingHeader: true };
  }
  const hasIntern = columns.includes('internName');
  const hasNotes = columns.includes('notes');
  const records = [];
  for (const entry of table) {
    if (entry === headerRow) continue;
    if (entry.cells.every((cell) => !String(cell).trim())) continue;
    const record = { line: entry.line, hasIntern, hasNotes, zip: '', status: '' };
    columns.forEach((name, index) => {
      if (!name) return;
      record[name] = String(entry.cells[index] ?? '').trim();
    });
    records.push(record);
  }
  return records;
}

/**
 * @param {Array|object} parsed records from parseCsv, or the whole parse result
 * @param {Set<string>} knownZips
 */
export function validateImport(parsed, knownZips) {
  if (parsed && !Array.isArray(parsed) && parsed.fileError) {
    return {
      fileError: parsed.fileError,
      valid: [],
      errors: [],
      preview: [],
    };
  }
  const records = Array.isArray(parsed) ? parsed : parsed?.records;
  if (records && !Array.isArray(records) && records.missingHeader) {
    return {
      fileError: 'The CSV needs a header row with zip and status columns. intern_name and notes are optional.',
      valid: [],
      errors: [],
      preview: [],
    };
  }
  const list = Array.isArray(records) ? records : [];
  if (list.missingHeader) {
    return {
      fileError: 'The CSV needs a header row with zip and status columns. intern_name and notes are optional.',
      valid: [],
      errors: [],
      preview: [],
    };
  }

  const errors = [];
  const byZip = new Map();
  for (const record of list) {
    const zip = String(record.zip ?? '').trim();
    const status = normalizeStatus(record.status);
    if (!/^\d{5}$/.test(zip)) {
      errors.push({ line: record.line, zip, message: 'Zip must be 5 digits.' });
      continue;
    }
    if (!status) {
      errors.push({
        line: record.line,
        zip,
        message: 'Status must be filled, unfilled, or not_this_year.',
      });
      continue;
    }
    if (!knownZips.has(zip)) {
      errors.push({ line: record.line, zip, message: 'Zip is not in the territory list.' });
      continue;
    }
    const internName = record.hasIntern ? emptyToNull(record.internName) : undefined;
    const notes = record.hasNotes ? emptyToNull(record.notes) : undefined;
    if (internName && internName.length > 200) {
      errors.push({ line: record.line, zip, message: 'Intern name is longer than 200 characters.' });
      continue;
    }
    if (notes && notes.length > 4000) {
      errors.push({ line: record.line, zip, message: 'Notes are longer than 4000 characters.' });
      continue;
    }
    const row = { line: record.line, zcta: zip, status };
    if (record.hasIntern) row.internName = internName;
    if (record.hasNotes) row.notes = notes;
    if (!byZip.has(zip)) byZip.set(zip, []);
    byZip.get(zip).push(row);
  }

  const valid = [];
  for (const [zip, rows] of byZip) {
    if (rows.length > 1) {
      const lines = rows.map((row) => row.line).join(', ');
      errors.push({
        line: rows[0].line,
        zip,
        message: `Zip ${zip} appears on lines ${lines}. Those rows were skipped.`,
      });
      continue;
    }
    valid.push(rows[0]);
  }
  valid.sort((a, b) => a.line - b.line);
  errors.sort((a, b) => a.line - b.line || String(a.zip).localeCompare(String(b.zip)));

  return {
    fileError: null,
    valid,
    errors,
    preview: valid.slice(0, 25).map((row) => ({
      line: row.line,
      zip: row.zcta,
      status: row.status,
      internName: row.internName ?? '',
      notes: row.notes ?? '',
    })),
  };
}

function csvEscape(value) {
  const text = value == null ? '' : String(value);
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function toCsv(rows) {
  const lines = [EXPORT_COLUMNS.map(([name]) => name).join(',')];
  for (const row of rows) {
    lines.push(EXPORT_COLUMNS.map(([, read]) => csvEscape(read(row))).join(','));
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}
