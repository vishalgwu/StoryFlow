import { cp, lstat, mkdir, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { PUBLIC_ASSETS } from './deployment.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
const output = resolve(root, 'dist');
// Only replace this checkout's generated directory; never follow a directory link.
if (output !== join(resolve(root), 'dist')) throw new Error('Invalid deployment output path.');
const existing = await lstat(output).catch(error => { if (error.code !== 'ENOENT') throw error; });
if (existing?.isSymbolicLink()) throw new Error('Refusing to replace a linked deployment directory.');
await rm(output, { recursive: true, force: true });
await mkdir(output);
for (const asset of PUBLIC_ASSETS) {
  const source = join(root, asset);
  if (!(await lstat(source)).isFile()) throw new Error(`Deployment asset must be a regular file: ${asset}`);
  await mkdir(dirname(join(output, asset)), { recursive: true });
  await cp(source, join(output, asset));
}
console.log(`Built ${PUBLIC_ASSETS.length} allowlisted public assets in dist/.`);
