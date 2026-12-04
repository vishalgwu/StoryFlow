import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { PUBLIC_ASSETS, SECURITY_HEADERS } from '../deployment.mjs';

test('deployment contains only allowlisted assets and all relative module imports resolve', async () => {
  execFileSync(process.execPath, ['build.mjs'], { cwd: new URL('..', import.meta.url), stdio: 'pipe' });
  const root = new URL('../dist/', import.meta.url);
  const deployed = (await readdir(root, { recursive: true, withFileTypes: true })).filter(entry => entry.isFile());
  assert.equal(deployed.length, PUBLIC_ASSETS.length);
  for (const asset of PUBLIC_ASSETS) {
    const content = await readFile(new URL(asset, root), 'utf8');
    assert.equal(content, await readFile(new URL(`../${asset}`, import.meta.url), 'utf8'));
    if (asset.endsWith('.js')) for (const match of content.matchAll(/from\s+['"](\.\.?\/[^'"]+)['"]/g)) {
      await readFile(new URL(match[1], new URL(asset, root)));
    }
  }
  const config = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url)));
  assert.equal(config.outputDirectory, 'dist');
  assert.equal(config.buildCommand, 'npm run build');
  const headers = Object.fromEntries(config.headers[0].headers.map(h => [h.key, h.value]));
  for (const [key, value] of Object.entries(SECURITY_HEADERS)) assert.equal(headers[key], value);
});
