/**
 * Low-zoom zip shapes are simplified on the shared TopoJSON arcs, so
 * neighboring zips keep the same edge. MapLibre then draws that lighter
 * copy with simplification left off, which keeps every zip visible without
 * putting the full-resolution vertices in one tile.
 * At DETAIL_MIN_ZOOM and closer, the map swaps to the original boundaries
 * for the area on screen.
 */
import { presimplify, simplify } from 'topojson-simplify';

export const OVERVIEW_TOLERANCE = 0;
export const OVERVIEW_MIN_WEIGHT = 0.001;
export const OVERVIEW_MAX_ZOOM = 8;
export const DETAIL_MIN_ZOOM = 8;

export function simplifyTopology(topology, minWeight = OVERVIEW_MIN_WEIGHT) {
  const copy = JSON.parse(JSON.stringify(topology));
  return simplify(presimplify(copy), minWeight);
}

export function geometryIndex(topology) {
  const scale = topology.transform ? topology.transform.scale : [1, 1];
  const translate = topology.transform ? topology.transform.translate : [0, 0];
  const boxes = topology.arcs.map((arc) => {
    let x = 0;
    let y = 0;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const point of arc) {
      x += point[0];
      y += point[1];
      const lon = x * scale[0] + translate[0];
      const lat = y * scale[1] + translate[1];
      if (lon < minX) minX = lon;
      if (lon > maxX) maxX = lon;
      if (lat < minY) minY = lat;
      if (lat > maxY) maxY = lat;
    }
    return [minX, minY, maxX, maxY];
  });
  return topology.objects.zcta.geometries.map((geometry) => {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    const visit = (value) => {
      if (Array.isArray(value)) {
        value.forEach(visit);
        return;
      }
      const box = boxes[value < 0 ? ~value : value];
      if (!box) return;
      if (box[0] < minX) minX = box[0];
      if (box[1] < minY) minY = box[1];
      if (box[2] > maxX) maxX = box[2];
      if (box[3] > maxY) maxY = box[3];
    };
    visit(geometry.arcs);
    return { geometry, bbox: [minX, minY, maxX, maxY] };
  });
}
