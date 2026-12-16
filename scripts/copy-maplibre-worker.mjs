/**
 * MapLibre's map worker must be a real URL. Webpack cannot turn the bundled
 * worker into a blob reliably, so dev and build copy the CSP worker into public/.
 * The file is gitignored and always matches the installed maplibre-gl version.
 */
import { copyFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'node_modules/maplibre-gl/dist/maplibre-gl-csp-worker.js');
const destDir = join(root, 'public/territory');
const dest = join(destDir, 'maplibre-gl-csp-worker.js');

await mkdir(destDir, { recursive: true });
await copyFile(src, dest);
