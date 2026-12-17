import assert from 'node:assert/strict';
import test from 'node:test';
import { allowedStatesFor, filterRowsByState, ScopeConfigError } from './scope.mjs';

test('missing, blank, and unlisted users are unrestricted', () => {
  assert.equal(allowedStatesFor('sean', undefined), null);
  assert.equal(allowedStatesFor('sean', '   '), null);
  assert.equal(allowedStatesFor('Sean', '{"brett":{"states":["OH"]}}'), null);
});

test('a listed user is limited to uppercase state codes', () => {
  const raw = '{"brett":{"states":["oh","OH","MI"]}}';
  assert.deepEqual(allowedStatesFor('Brett', raw), ['OH', 'MI']);
  assert.deepEqual(allowedStatesFor('brett', '{"brett":{"states":[]}}'), []);
});

test('invalid scope JSON fails closed', () => {
  assert.throws(() => allowedStatesFor('sean', '{'), ScopeConfigError);
  assert.throws(() => allowedStatesFor('sean', '[]'), ScopeConfigError);
  assert.throws(() => allowedStatesFor('brett', '{"brett":{"states":["Ohio"]}}'), ScopeConfigError);
});

test('row filtering keeps only allowed states', () => {
  const rows = [{ zcta: '43215', state: 'OH' }, { zcta: '60601', state: 'IL' }];
  assert.equal(filterRowsByState(rows, null).length, 2);
  assert.deepEqual(filterRowsByState(rows, ['OH']).map((row) => row.zcta), ['43215']);
});
