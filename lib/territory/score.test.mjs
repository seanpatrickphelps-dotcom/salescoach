import assert from 'node:assert/strict';
import test from 'node:test';
import { risingPart, scoreBreakdown, swSoftFloor } from './score.mjs';

test('homes ramp from 0 at 1,000 units to 45 at 5,000', () => {
  assert.equal(risingPart(1000, 1000, 5000, 45), 0);
  assert.equal(risingPart(5000, 1000, 5000, 45), 45);
  assert.equal(risingPart(9000, 1000, 5000, 45), 45);
  assert.equal(risingPart(3000, 1000, 5000, 45), 22.5);
  assert.equal(risingPart(null, 1000, 5000, 45), null);
});

test('home value ramps from 0 at 0.9× to 25 at 2.0×', () => {
  assert.equal(risingPart(0.9, 0.9, 2, 25), 0);
  assert.equal(risingPart(2, 0.9, 2, 25), 25);
  assert.equal(risingPart(2.4, 0.9, 2, 25), 25);
  assert.ok(Math.abs(risingPart(1.45, 0.9, 2, 25) - 12.5) < 1e-9);
});

test('a zero or missing home-value ratio gets midpoint credit', () => {
  for (const homeValueRatio of [0, -0.2, null, undefined, Number.NaN]) {
    const part = scoreBreakdown({ homeValueRatio }).find((item) => item.id === 'home');
    assert.equal(part.points, 12.5);
    assert.equal(part.hint, 'No home value data (midpoint credit)');
  }
});

test('the homes part prefers size basis and names a 10-mile ring when it differs', () => {
  const ring = scoreBreakdown({ housingUnits: 40, sizeBasisUnits: 5000 }).find((part) => part.id === 'housing');
  assert.equal(ring.points, 45);
  assert.equal(ring.hint, '5,000 housing units, based on the surrounding 10-mile area');

  const same = scoreBreakdown({ housingUnits: 3000, sizeBasisUnits: 3000 }).find((part) => part.id === 'housing');
  assert.equal(same.points, 22.5);
  assert.equal(same.hint, '3,000 housing units');

  const fallback = scoreBreakdown({ housingUnits: 3000, sizeBasisUnits: null }).find((part) => part.id === 'housing');
  assert.equal(fallback.points, 22.5);
  assert.equal(fallback.hint, '3,000 housing units');
});

test('a zip with no stores within 10 miles uses the distance soft floor', () => {
  assert.equal(swSoftFloor(null), 0);
  assert.equal(swSoftFloor(10), 8);
  assert.equal(swSoftFloor(4), 8);
  assert.ok(Math.abs(swSoftFloor(17) - ((25 - 17) / 15) * 8) < 1e-9);
  assert.equal(swSoftFloor(30), 0);
});

test('score breakdown is homes 45, home value 25, Sherwin-Williams density 20, and winter 10', () => {
  const full = scoreBreakdown({
    housingUnits: 5000,
    homeValueRatio: 2,
    swStores10mi: 3,
    swDensity10k: 0.8649,
    hdd: 5500,
    collegeMiles: 1,
  });
  assert.deepEqual(full.map((part) => [part.id, part.points, part.max]), [
    ['housing', 45, 45],
    ['home', 25, 25],
    ['sherwin', 20, 20],
    ['winter', 10, 10],
  ]);
  assert.equal(full.some((part) => part.id === 'college'), false);
  assert.equal(full.reduce((sum, part) => sum + part.max, 0), 100);
  assert.equal(full.reduce((sum, part) => sum + part.points, 0), 100);
  assert.equal(full.find((part) => part.id === 'sherwin').hint, '3 SW stores within 10 mi · 0.86 per 10k homes');
  assert.equal(full.find((part) => part.id === 'winter').hint, '5,500 heating degree days');

  const partial = scoreBreakdown({
    swStores10mi: 4,
    swDensity10k: 0.43245,
  });
  assert.ok(Math.abs(partial.find((part) => part.id === 'sherwin').points - 10) < 1e-9);
  assert.equal(partial.find((part) => part.id === 'sherwin').hint, '4 SW stores within 10 mi · 0.43 per 10k homes');
});

test('missing values use the stated fallbacks and never throw', () => {
  const missing = scoreBreakdown({});
  assert.equal(missing.find((part) => part.id === 'home').points, 12.5);
  assert.equal(missing.find((part) => part.id === 'winter').points, 5);
  assert.equal(missing.find((part) => part.id === 'housing').points, null);
  assert.equal(missing.find((part) => part.id === 'sherwin').points, 0);
  assert.equal(missing.find((part) => part.id === 'sherwin').hint, 'Nearest Sherwin-Williams unknown');

  const distant = scoreBreakdown({ swStores10mi: 0, swMiles: 14, swDensity10k: 9 });
  assert.ok(Math.abs(distant.find((part) => part.id === 'sherwin').points - ((25 - 14) / 15) * 8) < 1e-9);
  assert.equal(distant.find((part) => part.id === 'sherwin').hint, 'Nearest SW 14 mi (soft credit)');

  const near = scoreBreakdown({ swStores10mi: 0, swMiles: 8 });
  assert.equal(near.find((part) => part.id === 'sherwin').points, 8);

  const far = scoreBreakdown({ swStores10mi: 0, swMiles: 30 });
  assert.equal(far.find((part) => part.id === 'sherwin').points, 0);

  const oldRow = scoreBreakdown({ swMiles: 17 });
  assert.ok(Math.abs(oldRow.find((part) => part.id === 'sherwin').points - swSoftFloor(17)) < 1e-9);
  assert.equal(oldRow.find((part) => part.id === 'sherwin').hint, 'Nearest SW 17 mi (soft credit)');

  const densityMissing = scoreBreakdown({ swStores10mi: 2, swMiles: 6 });
  assert.equal(densityMissing.find((part) => part.id === 'sherwin').points, 8);
});
