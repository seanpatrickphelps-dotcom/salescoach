/**
 * Rebuild public/territory/zcta.json from Census 2020 cartographic ZCTAs.
 *
 * The output is public-domain boundary geometry, not market data. The map
 * still draws only the zips returned by /api/territory/zctas.
 *
 * Coverage:
 * - Every ZCTA that touches CO, IL, IN, IA, KS, MI, MN, MO, NE, ND, OH, OK, SD, WI
 * - Northwest Arkansas counties: Benton, Washington, Madison, Carroll,
 *   Crawford, Sebastian, Boone, Franklin. This includes the Fort Smith
 *   ZCTAs 72901, 72903, 72904, 72908, 72916, 72921, 72923, 72932, 72934,
 *   72935, 72936, 72937, 72938, 72940, 72941, 72944, 72945, 72946, 72947,
 *   72948, 72952, 72955, and 72956.
 * - Texas ZCTAs whose 2020 Gazetteer interior latitude is at or south of 31
 * - Additional Census ZCTAs listed in scripts/extra-zctas.txt
 *
 * Usage: node scripts/build-zcta-topology.mjs
 * Downloads Census files into data/census/ (gitignored) and runs npx mapshaper.
 */
import { spawn } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const cache = path.join(root, 'data', 'census');
const shpZip = path.join(cache, 'cb_2020_us_zcta520_500k.zip');
const relFile = path.join(cache, 'tab20_zcta520_county20_natl.txt');
const gazZip = path.join(cache, '2020_Gaz_zcta_national.zip');

const FULL_STATES = new Set(['08', '17', '18', '19', '20', '26', '27', '29', '31', '38', '39', '40', '46', '55']);
const NWA_COUNTIES = new Set(['05007', '05143', '05087', '05015', '05033', '05131', '05009', '05047']);

async function download(url, dest) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Download failed ${response.status} ${url}`);
  await pipeline(response.body, createWriteStream(dest));
}

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: 'inherit' });
    child.on('error', reject);
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`${command} exited ${code}`))));
  });
}

await mkdir(cache, { recursive: true });
const tasks = [];
try { await readFile(shpZip); } catch { tasks.push(download('https://www2.census.gov/geo/tiger/GENZ2020/shp/cb_2020_us_zcta520_500k.zip', shpZip)); }
try { await readFile(relFile); } catch { tasks.push(download('https://www2.census.gov/geo/docs/maps-data/data/rel2020/zcta520/tab20_zcta520_county20_natl.txt', relFile)); }
try { await readFile(gazZip); } catch { tasks.push(download('https://www2.census.gov/geo/docs/maps-data/data/gazetteer/2020_Gazetteer/2020_Gaz_zcta_national.zip', gazZip)); }
await Promise.all(tasks);

await run('unzip', ['-qo', shpZip, '-d', cache]);
await run('unzip', ['-qo', gazZip, '-d', cache]);

const gaz = new Map();
const gazText = await readFile(path.join(cache, '2020_Gaz_zcta_national.txt'), 'latin1');
for (const line of gazText.split(/\r?\n/).slice(1)) {
  const cols = line.split('\t');
  if (cols.length < 7) continue;
  const lat = Number(cols[5]);
  if (Number.isFinite(lat)) gaz.set(cols[0].trim(), lat);
}

const counties = new Map();
const rel = await readFile(relFile, 'utf8');
for (const line of rel.replace(/^\uFEFF/, '').split(/\r?\n/).slice(1)) {
  const parts = line.split('|');
  const zcta = parts[1]?.trim();
  const county = parts[9]?.trim();
  if (!/^\d{5}$/.test(zcta || '') || !/^\d{5}$/.test(county || '')) continue;
  if (!counties.has(zcta)) counties.set(zcta, new Set());
  counties.get(zcta).add(county);
}

const keep = [];
for (const [zcta, set] of counties) {
  const states = new Set([...set].map((county) => county.slice(0, 2)));
  const texas = states.has('48') && (gaz.get(zcta) ?? 99) <= 31;
  const northwestArkansas = [...set].some((county) => NWA_COUNTIES.has(county));
  if ([...states].some((state) => FULL_STATES.has(state)) || northwestArkansas || texas) keep.push(zcta);
}
const extraText = await readFile(path.join(root, 'scripts', 'extra-zctas.txt'), 'utf8');
const extra = new Set(keep);
for (const zcta of extraText.split(/\s+/)) {
  if (/^\d{5}$/.test(zcta)) extra.add(zcta);
}
const keepAll = [...extra].sort();
keep.length = 0;
keep.push(...keepAll);
const allow = path.join(cache, 'allow.csv');
await writeFile(allow, `zcta\n${keep.join('\n')}\n`);

const rawOut = path.join(cache, 'zcta.topojson');
const shp = path.join(cache, 'cb_2020_us_zcta520_500k.shp');
await run('npx', ['--yes', 'mapshaper', shp,
  '-filter-fields', 'ZCTA5CE20',
  '-join', allow, 'keys=ZCTA5CE20,zcta', 'string-fields=zcta', 'fields=zcta',
  '-filter', 'zcta != null',
  '-filter-fields', 'zcta',
  '-simplify', 'weighted', 'interval=220m', 'keep-shapes',
  '-rename-layers', 'zcta',
  '-o', 'format=topojson', 'quantization=100000', 'id-field=zcta', rawOut,
]);

const topology = JSON.parse(await readFile(rawOut, 'utf8'));
for (const geometry of topology.objects.zcta.geometries) {
  delete geometry.properties;
  if (geometry.id != null) geometry.id = String(geometry.id).padStart(5, '0');
}
const dest = path.join(root, 'public', 'territory', 'zcta.json');
await mkdir(path.dirname(dest), { recursive: true });
await writeFile(dest, JSON.stringify(topology));
console.log(`Wrote ${dest} (${topology.objects.zcta.geometries.length} zctas, allow list ${keep.length})`);
