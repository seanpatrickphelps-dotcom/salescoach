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
  if (filters.residentialOnly) clauses.push(['!=', ['get', 'residential'], false]);
  if (filters.status) clauses.push(['==', ['get', 'status'], filters.status]);
  const query = String(filters.query || '').trim().toLowerCase();
  if (query) clauses.push(['>=', ['index-of', query, ['coalesce', ['get', 'q'], '']], 0]);
  return clauses.length > 1 ? clauses : null;
}

/** Keep an extra clause, such as "status is filled", when the user filter changes. */
export function combineFilter(filters, extra) {
  const base = zipLayerFilter(filters);
  if (!extra) return base;
  if (!base) return extra;
  return ['all', extra, ...base.slice(1)];
}
