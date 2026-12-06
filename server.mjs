import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, extname } from 'node:path';
import { PUBLIC_ASSETS, SECURITY_HEADERS } from './deployment.mjs';
import { createSemanticHandler } from './server/memory-ai.js';
import { createStoryHandler } from './server/story-ai.js';
for (const file of ['.env.local', '.env']) {
  try { process.loadEnvFile(file); } catch (error) { if (error.code !== 'ENOENT') throw error; }
}
const storyHandler = createStoryHandler();
const semanticHandler = createSemanticHandler();

const root = fileURLToPath(new URL(process.env.STORYFLOW_SERVE_DIST === '1' ? './dist/' : '.', import.meta.url));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
export const server = createServer(async (request, response) => {
  try {
    const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    if (pathname === '/api/memory') return await semanticHandler(request, response);
    if (pathname === '/api/story') return await storyHandler(request, response);
    const file = resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
    const relative = file.slice(root.length).replaceAll('\\', '/');
    if (!file.startsWith(root) || relative.startsWith('.') ||
        !PUBLIC_ASSETS.includes(relative)) {
      response.writeHead(404).end('Not found'); return;
    }
    if (!['GET', 'HEAD'].includes(request.method)) { response.writeHead(405).end(); return; }
    const body = await readFile(file);
    response.writeHead(200, { 'Content-Type': (types[extname(file)] || 'application/octet-stream') + '; charset=utf-8',
      'Cache-Control': 'no-store', ...SECURITY_HEADERS });
    response.end(request.method === 'HEAD' ? undefined : body);
  } catch { response.writeHead(404).end('Not found'); }
});
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  server.listen(4173, '127.0.0.1', () => console.log('StoryFlow: http://127.0.0.1:4173'));
}
