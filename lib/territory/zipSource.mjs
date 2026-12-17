/**
 * MapLibre turns GeoJSON into vector tiles and drops polygons smaller than
 * about half a pixel at low zoom when tolerance is left at the default.
 * The overview copy is simplified first, then any polygon that would fall
 * under that cutoff is raised to a minimum area so it still draws as a shape.
 * Tiles use MapLibre's default tolerance (0.375). Forcing tolerance 0 kept
 * every vertex of all 12k polygons in one overview tile and exhausted the GPU.
 * Zips with no polygon stay on the separate circle source.
 */
export const OVERVIEW_TOLERANCE = 0.375;
export const OVERVIEW_MAX_ZOOM = 14;
export const OVERVIEW_EPSILON = 0.02;
export const OVERVIEW_MIN_AREA = 0.004;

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
    const ringOut = next.length >= 4 ? next : (index === 0 ? ring : null);
    if (!ringOut) return null;
    return index === 0 ? ensureMinimumArea(ringOut) : ringOut;
  });
  return simplified.filter(Boolean);
}

function ringArea(ring) {
  let area = 0;
  for (let i = 0; i < ring.length - 1; i += 1) {
    area += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  }
  return Math.abs(area) / 2;
}

function ensureMinimumArea(ring) {
  if (ringArea(ring) >= OVERVIEW_MIN_AREA) return ring;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of ring) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  const cx = Number.isFinite(minX) ? (minX + maxX) / 2 : ring[0][0];
  const cy = Number.isFinite(minY) ? (minY + maxY) / 2 : ring[0][1];
  const half = Math.sqrt(OVERVIEW_MIN_AREA) / 2;
  return [
    [cx - half, cy - half],
    [cx + half, cy - half],
    [cx + half, cy + half],
    [cx - half, cy + half],
    [cx - half, cy - half],
  ];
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
