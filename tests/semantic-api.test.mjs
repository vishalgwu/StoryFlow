import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { createOpenAI } from '@ai-sdk/openai';
import { createSemanticHandler } from '../server/memory-ai.js';
const code = 'fake-studio-code-for-tests-123456789', env = { STORYFLOW_ACCESS_CODE: code, OPENAI_API_KEY: 'fake-provider-key' };
const body = { query: 'Find the missing lock opener', items: [{ id: 'key', text: 'Mara misplaced a brass key.' }, { id: 'rain', text: 'Rain fell on the hills.' }] };
async function serve(options, action) { const server = createServer(createSemanticHandler(options)); server.listen(0, '127.0.0.1'); await once(server, 'listening'); try { await action(`http://127.0.0.1:${server.address().port}`); } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); } }
const post = (url, value = body, access = code, headers = {}) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${access}`, ...headers }, body: JSON.stringify(value) });
test('semantic endpoint enforces setup, access, origin, limits and fixed model before a paid call', async () => {
  let calls = 0;
  await serve({ env: {}, embed: () => { calls++; } }, async url => assert.equal((await post(url)).status, 503));
  await serve({ env, embed: () => { calls++; } }, async url => {
    assert.equal((await fetch(url)).status, 405); assert.equal((await post(url, body, 'wrong')).status, 401);
    assert.equal((await post(url, body, code, { Origin: 'https://foreign.example' })).status, 403);
    for (const bad of [{ ...body, model: 'foreign' }, { ...body, items: [body.items[0], body.items[0]] }, { ...body, query: '' }, { ...body, apiKey: 'not-allowed' }]) assert.equal((await post(url, bad)).status, 400);
    assert.equal(calls, 0);
  });
});
test('semantic endpoint ranks cosine vectors and reports actual-shaped usage without returning vectors or credentials', async () => {
  let options;
  await serve({ env, provider: () => ({ embeddingModel: m => m }), embed: async o => { options = o; return { embeddings: [[1, 0], [.9, .1], [0, 1]], usage: { tokens: 30 } }; } }, async url => {
    const result = await (await post(url)).json(); assert.equal(result.rankings[0].id, 'key'); assert.equal(result.inputTokens, 30); assert.equal(result.estimatedCostUsd, 30 * .02 / 1e6);
    assert.equal(options.model, 'text-embedding-3-small'); assert.equal(options.dimensions, 256); assert.equal(options.maxRetries, 0); assert.equal(options.maxParallelCalls, 1);
    assert.deepEqual(options.values, [body.query, ...body.items.map(i => i.text)]); assert.ok(!JSON.stringify(result).includes(env.OPENAI_API_KEY)); assert.ok(!Object.hasOwn(result, 'embeddings'));
    assert.equal((await post(url)).status, 429);
  });
});
test('installed OpenAI embedding adapter sends only server credentials and decodes real response shape', async () => {
  let wire;
  await serve({ env, provider: options => createOpenAI({ ...options, fetch: async (url, init) => {
    wire = { url: String(url), headers: new Headers(init.headers), body: JSON.parse(init.body) };
    return new Response(JSON.stringify({ object: 'list', data: [[1, 0], [.9, .1], [0, 1]].map((embedding, index) => ({ object: 'embedding', index, embedding })), model: 'text-embedding-3-small', usage: { prompt_tokens: 45, total_tokens: 45 } }), { headers: { 'Content-Type': 'application/json' } });
  } }) }, async url => {
    const response = await post(url), result = await response.json(); assert.equal(response.status, 200); assert.equal(result.inputTokens, 45);
    assert.equal(wire.url, 'https://api.openai.com/v1/embeddings'); assert.equal(wire.headers.get('authorization'), `Bearer ${env.OPENAI_API_KEY}`); assert.equal(wire.body.dimensions, 256); assert.ok(!JSON.stringify(wire.body).includes(code));
  });
});
test('semantic failures are redacted and never replace local retrieval with a fabricated result', async () => {
  await serve({ env, provider: () => ({ embeddingModel: m => m }), embed: async () => { throw Error('secret fake-provider-key'); } }, async url => {
    const response = await post(url), text = await response.text(); assert.equal(response.status, 502); assert.ok(!text.includes(env.OPENAI_API_KEY)); assert.match(text, /Local retrieval/);
  });
});
