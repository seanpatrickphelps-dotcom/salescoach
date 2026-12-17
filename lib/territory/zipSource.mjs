/**
 * MapLibre turns GeoJSON into vector tiles with geojson-vt.
 * The default tolerance drops polygons smaller than about half a pixel when
 * tiles are built below the source max zoom. The overview source is a
 * pre-simplified copy whose tile max zoom is the map's minimum zoom, so the
 * overview tile keeps every polygon, including the small ones. The full
 * boundary geometry is loaded only after the map zooms in.
 * Zips with no polygon stay on the separate circle source.
 */
export const OVERVIEW_TILE_MAXZOOM = 3;
export const OVERVIEW_MAX_ZOOM = 8;
export const DETAIL_MIN_ZOOM = 6;
export const OVERVIEW_EPSILON = 0.012;

export function simplifyPolygons(collection, epsilon = OVERVIEW_EPSILON) {
  return {
    type: 'FeatureCollection',
    features: collection.features.map((item) => ({
      type: 'Feature',
      id: item.id,
      properties: item.properties,
      geometry: simplifyGeometry(item.geometry, epsilon),
    })),
  };
}

function simplifyGeometry(geometry, epsilon) {
  if (!geometry) return geometry;
  if (geometry.type === 'Polygon') {
    return { type: 'Polygon', coordinates: simplifyPolygon(geometry.coordinates, epsilon) };
  }
  if (geometry.type === 'MultiPolygon') {
    return {
      type: 'MultiPolygon',
      coordinates: geometry.coordinates.map((polygon) => simplifyPolygon(polygon, epsilon)),
    };
  }
  return geometry;
}

function simplifyPolygon(rings, epsilon) {
  const simplified = rings.map((ring, index) => {
    const next = simplifyRing(ring, epsilon);
    if (next.length >= 4) return next;
    return index === 0 ? ring : null;
  });
  return simplified.filter(Boolean);
}

function simplifyRing(ring, epsilon) {
  if (ring.length <= 4) return ring;
  const sq = epsilon * epsilon;
  const keep = new Array(ring.length).fill(false);
  keep[0] = true;
  keep[ring.length - 1] = true;
  const stack = [[0, ring.length - 1]];
  while (stack.length) {
    const [first, last] = stack.pop();
    let max = 0;
    let index = -1;
    const [x1, y1] = ring[first];
    const [x2, y2] = ring[last];
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = dx * dx + dy * dy || 1;
    for (let i = first + 1; i < last; i += 1) {
      const [x, y] = ring[i];
      const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / len));
      const px = x1 + dx * t;
      const py = y1 + dy * t;
      const dist = (x - px) * (x - px) + (y - py) * (y - py);
      if (dist > max) {
        max = dist;
        index = i;
      }
    }
    if (max > sq && index !== -1) {
      keep[index] = true;
      stack.push([first, index], [index, last]);
    }
  }
  const out = [];
  for (let i = 0; i < ring.length; i += 1) if (keep[i]) out.push(ring[i]);
  return out;
}
