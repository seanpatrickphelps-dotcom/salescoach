import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { feature } from 'topojson-client';
import { GeoJSONVT } from '@maplibre/geojson-vt';
import { zctaId } from './mapFilter.mjs';
import { OVERVIEW_TILE_MAXZOOM, simplifyPolygons } from './zipSource.mjs';

const EXTENT = 4096;

function indexAt(features, { tolerance = 0.375, maxZoom = 18 } = {}) {
  return new GeoJSONVT({ type: 'FeatureCollection', features }, {
    buffer: 128 * (EXTENT / 512),
    tolerance: tolerance * (EXTENT / 512),
    extent: EXTENT,
    maxZoom,
  });
}

function countPoints(geometry) {
  let count = 0;
  const walk = (value) => {
    if (typeof value?.[0] === 'number') count += 1;
    else if (Array.isArray(value)) value.forEach(walk);
  };
  walk(geometry?.coordinates);
  return count;
}

function idsAtZoom(index, zoom, prefix) {
  const found = new Set();
  const tiles = 1 << zoom;
  for (let x = 0; x < tiles; x += 1) {
    for (let y = 0; y < tiles; y += 1) {
      const tile = index.getTile(zoom, x, y);
      if (!tile) continue;
      for (const item of tile.features) {
        const id = zctaId(item.id);
        if (id.startsWith(prefix)) found.add(id);
      }
    }
  }
  return found;
}

test('boundary tiles keep South Dakota and south Texas polygons at overview zoom', async () => {
  assert.equal(OVERVIEW_TILE_MAXZOOM, 3);
  const topology = JSON.parse(await readFile(new URL('../../public/territory/zcta.json', import.meta.url), 'utf8'));
  const collection = feature(topology, topology.objects.zcta);
  const features = [];
  const expected = { 57: new Set(), 78: new Set() };
  for (const item of collection.features) {
    const id = zctaId(item.id ?? item.properties?.zcta);
    if (!item.geometry || (!id.startsWith('57') && !id.startsWith('78'))) continue;
    expected[id.slice(0, 2)].add(id);
    features.push({ type: 'Feature', id, properties: {}, geometry: item.geometry });
  }
  assert.equal(expected['57'].size, 375);
  assert.equal(expected['78'].size, 449);

  const overview = simplifyPolygons({ type: 'FeatureCollection', features });
  assert.equal(overview.features.length, features.length);
  const overviewPoints = overview.features.reduce((sum, item) => sum + countPoints(item.geometry), 0);
  const fullPoints = features.reduce((sum, item) => sum + countPoints(item.geometry), 0);
  assert.ok(overviewPoints < fullPoints * 0.5);

  const kept = indexAt(overview.features, { maxZoom: OVERVIEW_TILE_MAXZOOM });
  assert.equal(idsAtZoom(kept, 3, '57').size, expected['57'].size);
  assert.equal(idsAtZoom(kept, 3, '78').size, expected['78'].size);

  const simplified = indexAt(features);
  assert.ok(idsAtZoom(simplified, 3, '78').size < expected['78'].size);
  assert.ok(idsAtZoom(simplified, 3, '57').size < expected['57'].size);
});
