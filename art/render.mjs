// Render layer strips to PNG.
//   node art/render.mjs            -> every layer script in art/layers
//   node art/render.mjs l8         -> only layers whose name starts with "l8"
// Writes art/out/<name>.png at 1x and <name>@6x.png (a preview), and copies the 1x strip
// to web/src/assets/layers/lN.png, where the dig view picks it up.
import { readdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join, dirname } from 'node:path';
import { writePng } from './lib/png.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const filter = process.argv[2] ?? '';
const files = readdirSync(join(here, 'layers')).filter((f) => f.endsWith('.mjs') && f.startsWith(filter));

for (const f of files) {
  const layer = await import(pathToFileURL(join(here, 'layers', f)).href);
  const grid = layer.draw();
  writePng(join(here, 'out', `${layer.name}.png`), grid, layer.palette, 1);
  writePng(join(here, 'out', `${layer.name}@6x.png`), grid, layer.palette, 6);
  const n = layer.name.match(/^l(\d)/)?.[1];
  if (n) writePng(join(here, '..', 'web', 'src', 'assets', 'layers', `l${n}.png`), grid, layer.palette, 1);
  console.log(`rendered ${layer.name} (${grid[0].length}x${grid.length})`);
}
