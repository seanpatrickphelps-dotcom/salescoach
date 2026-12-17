import assert from 'node:assert/strict';
import test from 'node:test';
import { combineFilter, contextFilter, searchBlob, zctaId, zipLayerFilter } from './mapFilter.mjs';

test('searchBlob matches the list fields and ignores blanks', () => {
  assert.equal(
    searchBlob({
      zcta: '49506',
      placeName: 'Grand Rapids',
      market: 'Michigan',
      state: 'MI',
      internName: null,
      nearestCollege: 'University of Michigan',
    }),
    '49506 grand rapids michigan mi university of michigan',
  );
});

test('zipLayerFilter is empty until a filter is set', () => {
  assert.equal(zipLayerFilter({}), null);
  assert.equal(zipLayerFilter({ query: '   ', minScore: 0 }), null);
});

test('search adds a case-sensitive index lookup on the lowercase blob', () => {
  const filter = zipLayerFilter({ query: 'Grand Rapids', market: 'Michigan' });
  assert.equal(filter[0], 'all');
  assert.deepEqual(filter[1], ['==', ['get', 'market'], 'Michigan']);
  assert.deepEqual(filter[2], ['>=', ['index-of', 'grand rapids', ['coalesce', ['get', 'q'], '']], 0]);
});

test('zctaId normalizes numeric and short zip ids', () => {
  assert.equal(zctaId(57780), '57780');
  assert.equal(zctaId('78150'), '78150');
  assert.equal(zctaId('501'), '00501');
  assert.equal(zctaId(' 57021 '), '57021');
});

test('contextFilter is the negation of an active filter and empty otherwise', () => {
  assert.deepEqual(contextFilter({}), ['literal', false]);
  const match = zipLayerFilter({ state: 'SD' });
  assert.deepEqual(contextFilter({ state: 'SD' }), ['!', match]);
});

test('combineFilter keeps the filled-marker clause with the user filter', () => {
  const filled = ['==', ['get', 'status'], 'filled'];
  assert.deepEqual(combineFilter({}, filled), filled);
  const combined = combineFilter({ status: 'unfilled' }, filled);
  assert.deepEqual(combined, ['all', filled, ['==', ['get', 'status'], 'unfilled']]);
});
