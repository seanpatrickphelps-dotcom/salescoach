import assert from 'node:assert/strict';
import test from 'node:test';
import { fallingPart, risingPart, scoreBreakdown } from './score.mjs';

test('home value and housing rise from the zero threshold to 25', () => {
  assert.equal(risingPart(0.9, 0.9, 1.5), 0);
  assert.equal(risingPart(1.5, 0.9, 1.5), 25);
  assert.equal(risingPart(2, 0.9, 1.5), 25);
  assert.ok(Math.abs(risingPart(1.2, 0.9, 1.5) - 12.5) < 1e-9);
  assert.equal(risingPart(1000, 1000, 5000), 0);
  assert.equal(risingPart(5000, 1000, 5000), 25);
  assert.equal(risingPart(3000, 1000, 5000), 12.5);
  assert.equal(risingPart(null, 0.9, 1.5), null);
});

test('distance parts are full inside the near threshold and zero at the far one', () => {
  assert.equal(fallingPart(5, 5, 25), 25);
  assert.equal(fallingPart(0, 5, 25), 25);
  assert.equal(fallingPart(25, 5, 25), 0);
  assert.equal(fallingPart(30, 5, 25), 0);
  assert.equal(fallingPart(15, 5, 25), 12.5);
  assert.equal(fallingPart(10, 10, 40), 25);
  assert.equal(fallingPart(40, 10, 40), 0);
  assert.equal(fallingPart(25, 10, 40), 12.5);
});

test('scoreBreakdown reads the four zip fields', () => {
  const parts = scoreBreakdown({
    homeValueRatio: 1.5,
    swMiles: 25,
    collegeMiles: 10,
    housingUnits: 1000,
  });
  assert.deepEqual(parts.map((part) => [part.id, part.points]), [
    ['home', 25],
    ['sherwin', 0],
    ['college', 25],
    ['housing', 0],
  ]);
  assert.equal(scoreBreakdown({}).every((part) => part.points == null), true);
});
