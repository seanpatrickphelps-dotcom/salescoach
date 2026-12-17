import assert from 'node:assert/strict';
import test from 'node:test';
import { fallingPart, risingPart, scoreBreakdown } from './score.mjs';

test('housing ramps from 0 at 1,000 units to 50 at 5,000', () => {
  assert.equal(risingPart(1000, 1000, 5000, 50), 0);
  assert.equal(risingPart(5000, 1000, 5000, 50), 50);
  assert.equal(risingPart(8000, 1000, 5000, 50), 50);
  assert.equal(risingPart(3000, 1000, 5000, 50), 25);
  assert.equal(risingPart(null, 1000, 5000, 50), null);
});

test('home value ramps from 0 at 0.9× to 30 at 1.5×', () => {
  assert.equal(risingPart(0.9, 0.9, 1.5, 30), 0);
  assert.equal(risingPart(1.5, 0.9, 1.5, 30), 30);
  assert.equal(risingPart(2, 0.9, 1.5, 30), 30);
  assert.ok(Math.abs(risingPart(1.2, 0.9, 1.5, 30) - 15) < 1e-9);
});

test('Sherwin-Williams is 20 within 5 miles and 0 at 25 miles', () => {
  assert.equal(fallingPart(5, 5, 25, 20), 20);
  assert.equal(fallingPart(0, 5, 25, 20), 20);
  assert.equal(fallingPart(25, 5, 25, 20), 0);
  assert.equal(fallingPart(30, 5, 25, 20), 0);
  assert.equal(fallingPart(15, 5, 25, 20), 10);
  assert.equal(fallingPart(null, 5, 25, 20), null);
});

test('score breakdown is housing 50, home value 30, and Sherwin-Williams 20', () => {
  const parts = scoreBreakdown({
    housingUnits: 5000,
    homeValueRatio: 1.5,
    swMiles: 5,
    collegeMiles: 1,
  });
  assert.deepEqual(parts.map((part) => [part.id, part.points, part.max]), [
    ['housing', 50, 50],
    ['home', 30, 30],
    ['sherwin', 20, 20],
  ]);
  assert.equal(parts.some((part) => part.id === 'college'), false);
  assert.equal(parts.reduce((sum, part) => sum + part.max, 0), 100);

  const missingValue = scoreBreakdown({ housingUnits: 1000, swMiles: 25 });
  assert.equal(missingValue.find((part) => part.id === 'home').points, 15);
  assert.equal(missingValue.find((part) => part.id === 'home').max, 30);
  assert.equal(missingValue.find((part) => part.id === 'housing').points, 0);
  assert.equal(missingValue.find((part) => part.id === 'sherwin').points, 0);
});
