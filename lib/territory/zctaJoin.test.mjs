import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { feature } from 'topojson-client';
import { zctaId } from './mapFilter.mjs';

test('current zcta.json turns South Dakota and 78xxx Texas into polygons', async () => {
  const topology = JSON.parse(await readFile(new URL('../../public/territory/zcta.json', import.meta.url), 'utf8'));
  const collection = feature(topology, topology.objects.zcta);
  const seen = new Set();
  let missingGeometry = 0;
  for (const item of collection.features) {
    if (!item.geometry) {
      missingGeometry += 1;
      continue;
    }
    seen.add(zctaId(item.id ?? item.properties?.zcta));
  }
  const count = (prefix) => [...seen].filter((id) => id.startsWith(prefix)).length;
  assert.equal(missingGeometry, 0);
  assert.equal(seen.size, 12474);
  assert.equal(count('57'), 375);
  assert.equal(count('75'), 55);
  assert.equal(count('76'), 128);
  assert.equal(count('77'), 390);
  assert.equal(count('78'), 449);
  assert.equal(zctaId(57780), '57780');
  assert.equal(seen.has(zctaId(57780)), true);
  assert.equal(seen.has(zctaId('78150')), true);
  assert.equal(seen.has('75831'), true);
  assert.equal(seen.has('76837'), true);
  assert.equal(seen.has('77875'), true);
});
