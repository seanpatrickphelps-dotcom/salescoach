/** Census ACS codes 1939 as "1939 or earlier". */
export const YEAR_BUILT_MIN = 1939;
export const YEAR_BUILT_MAX = 2024;

export function yearBuiltActive(minYear, maxYear) {
  const min = Number(minYear);
  const max = Number(maxYear);
  if (!Number.isFinite(min) || !Number.isFinite(max)) return false;
  return min > YEAR_BUILT_MIN || max < YEAR_BUILT_MAX;
}

export function yearBuiltLabel(minYear, maxYear) {
  const min = Number(minYear);
  const max = Number(maxYear);
  if (!yearBuiltActive(min, max)) return 'YEAR BUILT Any';
  if (min <= YEAR_BUILT_MIN) return `YEAR BUILT ≤ ${max}`;
  if (max >= YEAR_BUILT_MAX) return `YEAR BUILT ≥ ${min}`;
  return `YEAR BUILT ${min}–${max}`;
}

export function formatMedianYearBuilt(value) {
  if (value == null || value === '') return '—';
  const year = Number(value);
  if (!Number.isFinite(year)) return '—';
  if (year <= YEAR_BUILT_MIN) return '≤1939';
  return String(Math.round(year));
}

/** Five-digit zip id. Numbers and short strings match the topology ids. */
export function zctaId(value) {
  const text = String(value ?? '').trim();
  if (!/^\d{1,5}$/.test(text)) return text;
  return text.padStart(5, '0');
}

/** Lowercased text the list and the map both search. */
export function searchBlob(row) {
  return [row?.zcta, row?.placeName, row?.market, row?.state, row?.internName, row?.nearestCollege]
    .filter((part) => part != null && String(part).trim() !== '')
    .join(' ')
    .toLowerCase();
}

export function zipLayerFilter(filters = {}) {
  const clauses = ['all'];
  if (filters.market) clauses.push(['==', ['get', 'market'], filters.market]);
  if (filters.state) clauses.push(['==', ['get', 'state'], filters.state]);
  if (filters.minScore > 0) clauses.push(['>=', ['to-number', ['get', 'score']], Number(filters.minScore)]);
  if (filters.minHomes > 0) clauses.push(['>=', ['to-number', ['get', 'housingUnits']], Number(filters.minHomes)]);
  if (yearBuiltActive(filters.yearMin, filters.yearMax)) {
    clauses.push(['>=', ['to-number', ['get', 'medianYearBuilt']], Number(filters.yearMin)]);
    clauses.push(['<=', ['to-number', ['get', 'medianYearBuilt']], Number(filters.yearMax)]);
  }
  if (filters.residentialOnly) clauses.push(['!=', ['get', 'residential'], false]);
  if (filters.status) clauses.push(['==', ['get', 'status'], filters.status]);
  const query = String(filters.query || '').trim().toLowerCase();
  if (query) clauses.push(['>=', ['index-of', query, ['coalesce', ['get', 'q'], '']], 0]);
  return clauses.length > 1 ? clauses : null;
}

/** Zips that fail the current filter. They stay on the map as faint context. */
export function contextFilter(filters) {
  const match = zipLayerFilter(filters);
  if (!match) return ['literal', false];
  return ['!', match];
}

/** Keep an extra clause, such as "status is filled", when the user filter changes. */
export function combineFilter(filters, extra) {
  const base = zipLayerFilter(filters);
  if (!extra) return base;
  if (!base) return extra;
  return ['all', extra, ...base.slice(1)];
}
