/**
 * Local sample territories. Generated from public ZCTA geometry plus made-up
 * scores and statuses. This is not market data and is never used when
 * TERRITORY_SUPABASE_URL and TERRITORY_SUPABASE_SERVICE_KEY are set.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { feature } from 'topojson-client';
import { roundTo } from './rows.mjs';

const COLLEGES = [
  ['cu', 'University of Colorado Boulder', 'Boulder', 'CO', 40.0076, -105.2659, 31000],
  ['uiuc', 'University of Illinois Urbana-Champaign', 'Urbana', 'IL', 40.102, -88.2272, 35000],
  ['uic', 'University of Illinois Chicago', 'Chicago', 'IL', 41.8697, -87.6496, 22000],
  ['northwestern', 'Northwestern University', 'Evanston', 'IL', 42.0565, -87.6753, 8900],
  ['uchicago', 'University of Chicago', 'Chicago', 'IL', 41.7886, -87.5987, 7500],
  ['purdue', 'Purdue University', 'West Lafayette', 'IN', 40.4237, -86.9212, 41000],
  ['uiowa', 'University of Iowa', 'Iowa City', 'IA', 41.6627, -91.5549, 22000],
  ['ku', 'University of Kansas', 'Lawrence', 'KS', 38.9543, -95.2558, 20000],
  ['umich', 'University of Michigan', 'Ann Arbor', 'MI', 42.278, -83.7382, 33000],
  ['umn', 'University of Minnesota', 'Minneapolis', 'MN', 44.974, -93.2277, 31000],
  ['mizzou', 'University of Missouri', 'Columbia', 'MO', 38.9404, -92.3277, 23000],
  ['unl', 'University of Nebraska–Lincoln', 'Lincoln', 'NE', 40.8202, -96.7005, 20000],
  ['ndsu', 'North Dakota State University', 'Fargo', 'ND', 46.8978, -96.8025, 10000],
  ['osu', 'Ohio State University', 'Columbus', 'OH', 40.0067, -83.0305, 46000],
  ['ou', 'University of Oklahoma', 'Norman', 'OK', 35.2058, -97.4457, 22000],
  ['uw', 'University of Wisconsin–Madison', 'Madison', 'WI', 43.0766, -89.4125, 35000],
  ['uark', 'University of Arkansas', 'Fayetteville', 'AR', 36.0687, -94.1748, 28000],
  ['utaustin', 'University of Texas at Austin', 'Austin', 'TX', 30.2849, -97.7341, 42000],
  ['uh', 'University of Houston', 'Houston', 'TX', 29.7199, -95.3422, 38000],
  ['utsa', 'University of Texas at San Antonio', 'San Antonio', 'TX', 29.583, -98.619, 31000],
];

const STORES = [
  ['Denver', 'CO', 39.7392, -104.9903],
  ['Boulder', 'CO', 40.015, -105.2705],
  ['Colorado Springs', 'CO', 38.8339, -104.8214],
  ['Chicago', 'IL', 41.8781, -87.6298],
  ['Aurora', 'IL', 41.7606, -88.3201],
  ['Champaign', 'IL', 40.1164, -88.2434],
  ['Indianapolis', 'IN', 39.7684, -86.1581],
  ['Des Moines', 'IA', 41.5868, -93.625],
  ['Kansas City', 'KS', 39.1155, -94.6268],
  ['Detroit', 'MI', 42.3314, -83.0458],
  ['Ann Arbor', 'MI', 42.2808, -83.743],
  ['Minneapolis', 'MN', 44.9778, -93.265],
  ['St. Louis', 'MO', 38.627, -90.1994],
  ['Omaha', 'NE', 41.2565, -95.9345],
  ['Fargo', 'ND', 46.8772, -96.7898],
  ['Columbus', 'OH', 39.9612, -82.9988],
  ['Cleveland', 'OH', 41.4993, -81.6944],
  ['Oklahoma City', 'OK', 35.4676, -97.5164],
  ['Milwaukee', 'WI', 43.0389, -87.9065],
  ['Madison', 'WI', 43.0731, -89.4012],
  ['Fayetteville', 'AR', 36.0626, -94.1574],
  ['Bentonville', 'AR', 36.3729, -94.2088],
  ['Houston', 'TX', 29.7604, -95.3698],
  ['San Antonio', 'TX', 29.4241, -98.4936],
  ['Austin', 'TX', 30.2672, -97.7431],
  ['Corpus Christi', 'TX', 27.8006, -97.3964],
];

const PEAKS = [
  [41.88, -87.63, 1],
  [39.74, -104.99, 0.95],
  [44.98, -93.27, 0.85],
  [29.76, -95.37, 1],
  [29.42, -98.49, 0.82],
  [30.27, -97.74, 0.78],
  [39.96, -82.99, 0.72],
  [42.33, -83.05, 0.68],
  [38.63, -90.2, 0.62],
  [39.1, -94.58, 0.58],
  [43.04, -87.91, 0.55],
  [36.17, -94.21, 0.7],
];

const INTERNS = ['Alex Kim', 'Jordan Lee', 'Riley Shah', 'Casey Nguyen', 'Taylor Brooks'];

let cache = null;

export async function loadFixture() {
  if (!cache) cache = await buildFixture();
  return cache;
}

export async function loadFixtureZctas() {
  const data = await loadFixture();
  return data.zctas.map((row) => ({ ...row }));
}

export async function loadFixturePins() {
  const data = await loadFixture();
  return { colleges: data.colleges, stores: data.stores };
}

export async function applyFixtureUpdates(updates, username) {
  const data = await loadFixture();
  const now = new Date().toISOString();
  for (const update of updates) {
    const row = data.byZcta.get(update.zcta);
    if (!row) continue;
    row.status = update.status;
    if (Object.prototype.hasOwnProperty.call(update, 'internName')) row.internName = update.internName;
    if (Object.prototype.hasOwnProperty.call(update, 'notes')) row.notes = update.notes;
    row.updatedAt = now;
    row.updatedBy = username;
  }
}

async function buildFixture() {
  const file = path.join(process.cwd(), 'public', 'territory', 'zcta.json');
  const topology = JSON.parse(await readFile(file, 'utf8'));
  const collection = feature(topology, topology.objects.zcta);
  const colleges = COLLEGES.map(([id, name, city, state, lat, lon, enrollment]) => ({
    id, name, city, state, lat, lon, enrollment,
  }));
  const stores = STORES.map(([city, state, lat, lon], index) => ({
    id: `sw-demo-${index + 1}`,
    address: `${100 + index * 25} Demo Ave`,
    city,
    state,
    lat,
    lon,
  }));

  const zctas = [];
  const byZcta = new Map();
  for (const item of collection.features) {
    const zcta = String(item.id).padStart(5, '0');
    const ring = largestRing(item.geometry);
    const point = ring ? ringPoint(ring) : null;
    if (!point) continue;
    const row = makeRow(zcta, point.lat, point.lon, colleges, stores);
    zctas.push(row);
    byZcta.set(zcta, row);
  }
  zctas.sort((a, b) => a.zcta.localeCompare(b.zcta));
  return { zctas, byZcta, colleges, stores };
}

function makeRow(zcta, lat, lon, colleges, stores) {
  const [state, market] = marketFor(zcta, lat, lon);
  const noise = (hash(zcta) % 17) - 8;
  const score = scoreAt(lat, lon, noise);
  const roll = hash(`${zcta}:s`) % 100;
  let status = 'unfilled';
  if (roll < 8) status = 'not_this_year';
  else if (roll < 20) status = 'filled';
  const residential = hash(`${zcta}:r`) % 19 !== 0;
  const top100 = score >= 88 && hash(`${zcta}:t`) % 5 === 0;
  const college = nearest(lat, lon, colleges);
  const store = nearest(lat, lon, stores);
  const units = 1500 + (hash(`${zcta}:h`) % 14000);
  const occupied = Math.round(units * (0.48 + (hash(`${zcta}:o`) % 35) / 100));
  return {
    zcta,
    state,
    placeName: hash(`${zcta}:name`) % 17 === 0
      ? `${store.item.city} Heights and Sample Neighborhood`
      : store.item.city,
    market,
    lat: roundTo(lat, 5),
    lon: roundTo(lon, 5),
    score,
    homeValueRatio: roundTo(0.72 + score / 150, 2),
    medianHomeValue: Math.round((160000 + score * 2800) / 100) * 100,
    medianIncome: Math.round((42000 + score * 520) / 100) * 100,
    housingUnits: units,
    medianYearBuilt: hash(`${zcta}:y`) % 20 === 0 ? null : 1939 + (hash(`${zcta}:yb`) % 86),
    ownerOccupiedUnits: occupied,
    ownerHomes10mi: 6000 + score * 520 + (hash(`${zcta}:m`) % 4000),
    swMiles: roundTo(store.distance, 1),
    swStores10mi: hash(`${zcta}:swc`) % 5,
    swDensity10k: roundTo((hash(`${zcta}:swd`) % 120) / 100, 2),
    hdd: 3800 + (hash(`${zcta}:hdd`) % 2200),
    collegeMiles: roundTo(college.distance, 1),
    nearestCollege: college.item.name,
    residential,
    newMarket: state === 'AR' || (state === 'TX' && hash(`${zcta}:n`) % 7 === 0),
    top100,
    top100Production: top100 ? 120000 + (hash(`${zcta}:p`) % 80000) : null,
    status,
    internName: status === 'filled' ? INTERNS[hash(`${zcta}:i`) % INTERNS.length] : null,
    notes: hash(`${zcta}:note`) % 29 === 0 ? 'Sample note from the fixture generator.' : null,
    updatedAt: null,
    updatedBy: null,
  };
}

function marketFor(zcta, lat, lon) {
  const n = Number(zcta);
  if (n >= 77000 && n <= 77999) return ['TX', 'Houston'];
  if ((n >= 73300 && n <= 73399) || (n >= 77800 && n <= 77899) || (n >= 78600 && n <= 78799)) {
    return ['TX', 'Austin'];
  }
  if (n >= 75000 && n <= 79999) return ['TX', 'South Texas'];
  if (n >= 71600 && n <= 72999) return ['AR', 'Northwest Arkansas'];
  if (n >= 60000 && n <= 60899) return ['IL', 'Chicago'];
  if (n >= 60900 && n <= 62999) return ['IL', 'Central Illinois'];
  const bands = [
    [43000, 45999, 'OH', 'Ohio'],
    [46000, 47999, 'IN', 'Indiana'],
    [48000, 49999, 'MI', 'Michigan'],
    [50000, 52899, 'IA', 'Iowa'],
    [53000, 54999, 'WI', 'Wisconsin'],
    [55000, 56799, 'MN', 'Minnesota'],
    [58000, 58899, 'ND', 'North Dakota'],
    [63000, 65899, 'MO', 'Missouri'],
    [66000, 67999, 'KS', 'Kansas'],
    [68000, 69399, 'NE', 'Nebraska'],
    [73000, 74999, 'OK', 'Oklahoma'],
    [80000, 81699, 'CO', 'Colorado'],
  ];
  for (const [min, max, state, market] of bands) {
    if (n >= min && n <= max) return [state, market];
  }
  return nearestOperatingMarket(lat, lon);
}

function nearestOperatingMarket(lat, lon) {
  const places = [
    [39.7, -105, 'CO', 'Colorado'],
    [41.9, -87.6, 'IL', 'Chicago'],
    [40.1, -88.2, 'IL', 'Central Illinois'],
    [39.8, -86.1, 'IN', 'Indiana'],
    [41.6, -93.6, 'IA', 'Iowa'],
    [39, -95.7, 'KS', 'Kansas'],
    [42.3, -83, 'MI', 'Michigan'],
    [44.9, -93.2, 'MN', 'Minnesota'],
    [38.6, -90.2, 'MO', 'Missouri'],
    [41.2, -96, 'NE', 'Nebraska'],
    [46.8, -96.8, 'ND', 'North Dakota'],
    [40, -83, 'OH', 'Ohio'],
    [35.5, -97.5, 'OK', 'Oklahoma'],
    [43, -87.9, 'WI', 'Wisconsin'],
    [36.1, -94.1, 'AR', 'Northwest Arkansas'],
    [29.7, -95.3, 'TX', 'Houston'],
    [30.3, -97.7, 'TX', 'Austin'],
    [29.4, -98.5, 'TX', 'South Texas'],
  ];
  let best = places[0];
  let bestDistance = Infinity;
  for (const place of places) {
    const distance = Math.hypot((lat - place[0]) * 69, (lon - place[1]) * 53);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = place;
    }
  }
  return [best[2], best[3]];
}

function scoreAt(lat, lon, noise) {
  let heat = 16;
  for (const [plat, plon, weight] of PEAKS) {
    const distance = Math.hypot((lat - plat) * 69, (lon - plon) * 53);
    heat += weight * Math.max(0, 76 - distance * 1.28);
  }
  return Math.max(1, Math.min(99, Math.round(heat + noise)));
}

function nearest(lat, lon, places) {
  let best = places[0];
  let distance = miles(lat, lon, best.lat, best.lon);
  for (let i = 1; i < places.length; i += 1) {
    const candidate = miles(lat, lon, places[i].lat, places[i].lon);
    if (candidate < distance) {
      distance = candidate;
      best = places[i];
    }
  }
  return { item: best, distance };
}

function miles(lat1, lon1, lat2, lon2) {
  const radius = 3958.8;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * radius * Math.asin(Math.min(1, Math.sqrt(a)));
}

function hash(value) {
  let h = 2166136261;
  const text = String(value);
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function largestRing(geometry) {
  let best = null;
  let bestArea = -1;
  const consider = (ring) => {
    if (!ring || ring.length < 4) return;
    let area = 0;
    for (let i = 0; i < ring.length - 1; i += 1) {
      area += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
    }
    area = Math.abs(area);
    if (area > bestArea) {
      bestArea = area;
      best = ring;
    }
  };
  if (!geometry) return null;
  if (geometry.type === 'Polygon') consider(geometry.coordinates[0]);
  else if (geometry.type === 'MultiPolygon') {
    for (const polygon of geometry.coordinates) consider(polygon[0]);
  }
  return best;
}

function ringPoint(ring) {
  const closed = ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1];
  const count = closed ? ring.length - 1 : ring.length;
  let lon = 0;
  let lat = 0;
  for (let i = 0; i < count; i += 1) {
    lon += ring[i][0];
    lat += ring[i][1];
  }
  return { lon: lon / count, lat: lat / count };
}
