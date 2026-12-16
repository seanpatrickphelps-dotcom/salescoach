import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeStatus, parseCsv, toCsv, validateImport } from './csv.mjs';
import { packZctas, unpackZctas } from './rows.mjs';

test('normalizeStatus accepts the three planner statuses', () => {
  assert.equal(normalizeStatus('Filled'), 'filled');
  assert.equal(normalizeStatus('not this year'), 'not_this_year');
  assert.equal(normalizeStatus('not-this-year'), 'not_this_year');
  assert.equal(normalizeStatus('open'), null);
});

test('parseCsv keeps commas and quotes inside notes', () => {
  const parsed = parseCsv('zip,status,notes\n80202,filled,"Hello, ""Sean"""\n');
  assert.equal(parsed.fileError, null);
  assert.equal(parsed.records.length, 1);
  assert.equal(parsed.records[0].notes, 'Hello, "Sean"');
  assert.equal(parsed.records[0].zip, '80202');
});

test('validateImport reports bad rows and skips duplicate zips', () => {
  const csv = [
    'zip,status,intern_name',
    '80202,filled,Alex',
    '80202,unfilled,Sam',
    '123,filled,',
    '99999,filled,',
    '80301,later,',
    '80302,not this year,Jordan',
  ].join('\n');
  const report = validateImport(parseCsv(csv), new Set(['80202', '80301', '80302']));
  assert.equal(report.fileError, null);
  assert.deepEqual(report.valid.map((row) => row.zcta), ['80302']);
  assert.equal(report.valid[0].internName, 'Jordan');
  assert.equal(report.valid[0].status, 'not_this_year');
  const messages = report.errors.map((error) => error.message).join(' ');
  assert.match(messages, /appears on lines/);
  assert.match(messages, /5 digits/);
  assert.match(messages, /not in the territory/);
  assert.match(messages, /Status must be/);
});

test('a status-only file does not claim intern or notes columns', () => {
  const report = validateImport(
    parseCsv('zip,status\n80302,unfilled\n'),
    new Set(['80302'])
  );
  assert.equal(report.valid.length, 1);
  assert.equal('internName' in report.valid[0], false);
  assert.equal('notes' in report.valid[0], false);
});

test('toCsv round-trips the import columns', () => {
  const csv = toCsv([{
    zcta: '80302',
    status: 'filled',
    internName: 'Alex',
    notes: 'Line one',
    state: 'CO',
    placeName: null,
    market: 'Colorado',
    score: 80,
    residential: true,
    top100: false,
    newMarket: false,
  }]);
  const report = validateImport(parseCsv(csv), new Set(['80302']));
  assert.equal(report.errors.length, 0);
  assert.equal(report.valid[0].status, 'filled');
  assert.equal(report.valid[0].internName, 'Alex');
});

test('packZctas and unpackZctas preserve fields', () => {
  const [row] = unpackZctas(packZctas([{ zcta: '80302', score: 12, status: 'unfilled' }]));
  assert.equal(row.zcta, '80302');
  assert.equal(row.score, 12);
  assert.equal(row.placeName, null);
  assert.equal(row.status, 'unfilled');
});
