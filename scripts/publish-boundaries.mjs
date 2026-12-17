/**
 * Publish a content-hashed copy of the public ZCTA topology.
 * The app requests this URL, not /territory/zcta.json, so a new file
 * is a new address and cannot reuse a cached copy or a cached login redirect.
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = path.join(root, 'public', 'territory', 'zcta.json');
const destDir = path.join(root, 'public', 'boundaries');
const bytes = await readFile(source);
const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 16);
const name = `zcta-${hash}.json`;

await mkdir(destDir, { recursive: true });
const existing = await readdir(destDir).catch(() => []);
await Promise.all(existing
  .filter((file) => file.startsWith('zcta-') && file !== name)
  .map((file) => rm(path.join(destDir, file))));
await writeFile(path.join(destDir, name), bytes);
await writeFile(
  path.join(root, 'lib', 'territory', 'zctaUrl.js'),
  `export const ZCTA_URL = '/boundaries/${name}';\n`,
);
console.log(`Published /boundaries/${name}`);
