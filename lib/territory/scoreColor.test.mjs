import assert from 'node:assert/strict';
import test from 'node:test';
import { SCORE_TIERS, scoreFillExpression } from './scoreColor.mjs';

test('score tiers cover 0 to 100 in one paint expression', () => {
  assert.deepEqual(SCORE_TIERS.map((tier) => tier.min), [0, 20, 40, 60, 75, 90]);
  const expression = scoreFillExpression({ grayFilled: true });
  assert.equal(expression[0], 'case');
  assert.equal(expression[2][0], 'step');
  assert.equal(expression[3][0], 'step');
  assert.equal(scoreFillExpression()[0], 'step');
});
