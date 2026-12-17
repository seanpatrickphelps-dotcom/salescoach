import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { feature } from 'topojson-client';
import { zctaId } from './mapFilter.mjs';
import { DETAIL_MIN_ZOOM, OVERVIEW_TOLERANCE, simplifyTopology } from './zipSource.mjs';

function ringPoints(collection) {
  let count = 0;
  const walk = (value) => {
    if (typeof value?.[0] === 'number') count += 1;
    else if (Array.isArray(value)) value.forEach(walk);
  };
  for (const item of collection.features) walk(item.geometry?.coordinates);
  return count;
}

function arcIndexes(arcs) {
  const indexes = [];
  const visit = (value) => {
    if (Array.isArray(value)) value.forEach(visit);
    else indexes.push(value < 0 ? ~value : value);
  };
  visit(arcs);
  return indexes;
}

test('overview simplification keeps shared borders and about 128k vertices', async () => {
  assert.equal(OVERVIEW_TOLERANCE, 0);
  assert.equal(DETAIL_MIN_ZOOM, 8);
  const topology = JSON.parse(await readFile(new URL('../../public/territory/zcta.json', import.meta.url), 'utf8'));
  const simplified = simplifyTopology(topology);
  const collection = feature(simplified, simplified.objects.zcta);
  assert.equal(collection.features.length, 12474);
  const points = ringPoints(collection);
  assert.ok(points > 110000 && points < 150000, `ring points ${points}`);

  const users = new Map();
  simplified.objects.zcta.geometries.forEach((geometry, featureIndex) => {
    for (const index of arcIndexes(geometry.arcs)) {
      if (!users.has(index)) users.set(index, []);
      users.get(index).push(featureIndex);
    }
  });
  const shared = [...users.entries()].find(([, owners]) => owners.length >= 2);
  assert.ok(shared, 'expected a shared arc');
  const [arcIndex, owners] = shared;
  const arc = simplified.arcs[arcIndex].map(([x, y]) => `${x.toFixed(5)},${y.toFixed(5)}`);
  const arcText = arc.join('|');
  const reversed = [...arc].reverse().join('|');
  for (const featureIndex of owners.slice(0, 2)) {
    const item = collection.features[featureIndex];
    const coords = [];
    const walk = (value) => {
      if (typeof value?.[0] === 'number') coords.push(`${value[0].toFixed(5)},${value[1].toFixed(5)}`);
      else if (Array.isArray(value)) value.forEach(walk);
    };
    walk(item.geometry.coordinates);
    const text = coords.join('|');
    assert.ok(text.includes(arcText) || text.includes(reversed), zctaId(item.id));
  }

  const ids = new Set(collection.features.map((item) => zctaId(item.id)));
  for (const id of ['72901', '72956', '75831', '78150', '57780']) {
    assert.equal(ids.has(id), true, id);
  }
});
