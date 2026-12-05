import { steeringGuidance, defaultSteering } from '../src/steering.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { createOpenAI } from '@ai-sdk/openai';
import { createStoryHandler, validateAIRequest, buildAIPrompt, validateGeneratedText, DEFAULT_MODEL } from '../server/story-ai.js';
import { BranchEditor } from '../src/history.js';
import { snapshot, restoreSession, validateSession } from '../src/session.js';

const code = 'test-studio-code-with-32-characters';
const env = { OPENAI_API_KEY: 'test-server-key', STORYFLOW_ACCESS_CODE: code, OPENAI_MODEL: 'test-model' };
const body = { mode: 'continue', draft: 'A rescuer faced a lion while searching for a boy.', context: 'The boy is still missing.', instructions: 'Continue the rescue. Do not restart.', passage: '' };
const post = (url, value = body, access = code, extra = {}) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${access}`, ...extra }, body: JSON.stringify(value) });
async function serve(options, action) {
  const server = createServer(createStoryHandler(options)); server.listen(0, '127.0.0.1'); await once(server, 'listening');
  try { await action(`http://127.0.0.1:${server.address().port}/api/story`); }
  finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
}
const provider = () => model => model;

test('steering is validated before the provider and pinned rewrite failures stay unaccepted', async () => {
  let calls = 0, options;
  const writing = { ...body, mode: 'rewrite', passage: body.draft, steering: { tone: 'tense', pace: 'fast', anchors: [{ quote: 'lion', weight: 5, pinned: true }] } };
  await serve({ env, provider, stream: input => {
    calls++; options = input;
    return { fullStream: (async function* () { yield { type: 'text-delta', text: 'The rescuer ducked beneath a branch and called for the child.' }; yield { type: 'finish', finishReason: 'stop' }; })() };
  } }, async url => {
    assert.equal((await post(url, { ...writing, steering: { ...writing.steering, anchors: [{ quote: 'foreign detail', weight: 5, pinned: true }] } })).status, 400);
    assert.equal((await post(url, { ...writing, steering: { ...writing.steering, anchors: [{ quote: 'lion', weight: 99, pinned: true }] } })).status, 400);
    assert.equal(calls, 0);
    const events = (await (await post(url, writing)).text()).trim().split('\n').map(JSON.parse);
    assert.equal(calls, 1); assert.equal(JSON.parse(options.prompt).steering.anchors[0].priority, 5);
    assert.equal(events.at(-1).type, 'error'); assert.match(events.at(-1).error, /pinned phrase/); assert.ok(!events.some(e => e.type === 'done'));
  });
});

test('unconfigured AI is explicit and status never exposes credentials', async () => {
  let calls = 0;
  await serve({ env: {}, stream: () => { calls++; } }, async url => {
    assert.equal((await (await fetch(url)).json()).configured, false);
    assert.equal((await post(url)).status, 503); assert.equal(calls, 0);
  });
  await serve({ env }, async url => {
    const config = await (await fetch(url)).text(); assert.ok(!config.includes(env.OPENAI_API_KEY)); assert.ok(!config.includes(code));
  });
  await serve({ env: { ...env, STORYFLOW_ACCESS_CODE: 'short-test-code' } }, async url => {
    const config = await (await fetch(url)).json();
    assert.equal(config.configured, false);
    assert.deepEqual(config.setupErrors, ['STORYFLOW_ACCESS_CODE must contain 24–512 characters.']);
    assert.ok(!JSON.stringify(config).includes('short-test-code'));
    assert.ok(!JSON.stringify(config).includes(env.OPENAI_API_KEY));
  });
});

test('unauthorized, cross-origin, oversized and malformed requests never call a model', async () => {
  let calls = 0;
  await serve({ env, provider, stream: () => { calls++; } }, async url => {
    assert.equal((await post(url, body, 'wrong')).status, 401);
    assert.equal((await post(url, body, code, { Origin: 'https://different.invalid' })).status, 403);
    assert.equal((await post(url, { ...body, draft: 'x'.repeat(40001) })).status, 400);
    assert.equal((await post(url, { ...body, apiKey: 'never-accepted' })).status, 400);
    assert.equal((await post(url, { ...body, mode: 'rewrite', passage: '', instructions: '' })).status, 400);
    assert.equal(calls, 0);
  });
});

test('authorized writing carries draft, facts and directions, bounded tokens, no storage and no retries', async () => {
  let options;
  await serve({ env, provider, stream: input => {
    options = input;
    return { fullStream: (async function* () { yield { type: 'text-delta', text: 'He stepped back slowly. ' }; yield { type: 'text-delta', text: 'The lion watched.' }; yield { type: 'finish', finishReason: 'stop' }; })() };
  } }, async url => {
    const response = await post(url); assert.equal(response.status, 200);
    const events = (await response.text()).trim().split('\n').map(JSON.parse);
    assert.equal(events[0].model, env.OPENAI_MODEL); assert.equal(events.at(-1).type, 'done');
    assert.ok(events.some(event => event.text?.includes('lion')));
    assert.deepEqual(JSON.parse(options.prompt), { task: body.mode, writerDirections: body.instructions, story: body.draft, approvedContext: body.context, selectedPassage: '', steering: steeringGuidance(defaultSteering()) });
    assert.equal(options.maxOutputTokens, 2000); assert.equal(options.maxRetries, 0); assert.equal(options.providerOptions.openai.store, false);
    assert.equal((await post(url)).status, 429);
  });
});

test('partial failures are explicit, redact provider errors, and cannot look complete', async () => {
  await serve({ env, provider, stream: () => ({ fullStream: (async function* () {
    yield { type: 'text-delta', text: 'Partial text' }; yield { type: 'error', error: new Error('test-server-key private trace') };
  })() }) }, async url => {
    const text = await (await post(url)).text(); assert.ok(text.includes('Partial text'));
    assert.ok(text.includes('"type":"error"')); assert.ok(!text.includes('"type":"done"')); assert.ok(!text.includes('test-server-key'));
  });
});

test('client disconnect aborts the provider request', async () => {
  let observed;
  const aborted = new Promise(resolve => { observed = resolve; });
  await serve({ env, provider, stream: ({ abortSignal }) => ({ fullStream: (async function* () {
    yield { type: 'text-delta', text: 'Starting' };
    await new Promise(resolve => abortSignal.addEventListener('abort', () => { observed(); resolve(); }, { once: true }));
    yield { type: 'abort' };
  })() }) }, async url => {
    const controller = new AbortController();
    const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${code}` }, body: JSON.stringify(body), signal: controller.signal });
    await response.body.getReader().read(); controller.abort();
    await Promise.race([aborted, new Promise((_, reject) => { const timer = setTimeout(() => reject(new Error('Provider was not aborted')), 2000); timer.unref(); })]);
  });
});

test('the actual SDK adapter consumes OpenAI Responses events and sends only server credentials', async () => {
  let wire;
  const frames = [
    { type: 'response.created', response: { id: 'resp_test', created_at: 1700000000, model: DEFAULT_MODEL } },
    { type: 'response.output_item.added', output_index: 0, item: { type: 'message', id: 'msg_test' } },
    { type: 'response.output_text.delta', item_id: 'msg_test', output_index: 0, delta: 'He moved slowly toward the trees.' },
    { type: 'response.output_item.done', output_index: 0, item: { type: 'message', id: 'msg_test', content: [{ type: 'output_text', text: 'He moved slowly toward the trees.', annotations: [] }] } },
    { type: 'response.completed', response: { usage: { input_tokens: 20, output_tokens: 10, total_tokens: 30, input_tokens_details: { cached_tokens: 8, cache_write_tokens: 2, cache_write_tokens_details: { ttl_30m_tokens: 2, ttl_12h_tokens: 0 } }, output_tokens_details: { reasoning_tokens: 3 } } } }
  ];
  await serve({ env: { ...env, OPENAI_MODEL: DEFAULT_MODEL }, provider: options => createOpenAI({ ...options, fetch: async (url, init) => {
    wire = { url: String(url), headers: init.headers, body: JSON.parse(init.body) };
    return new Response(frames.map(frame => `data: ${JSON.stringify(frame)}\n\n`).join(''), { headers: { 'Content-Type': 'text/event-stream' } });
  } }) }, async url => {
    const result = await (await post(url)).text(); assert.match(result, /"type":"done"/);
    const receipt = result.trim().split('\n').map(JSON.parse).find(e => e.type === 'receipt').receipt;
    assert.equal(receipt.usage.inputTokens, 20); assert.equal(receipt.usage.cachedInputTokens, 8); assert.equal(receipt.usage.outputTokens, 10); assert.equal(receipt.usage.reasoningTokens, 3); assert.equal(receipt.usage.totalTokens, 30);
    assert.equal(receipt.usage.cacheWriteTokens, 2); assert.equal(receipt.usage.cacheWrite30mTokens, 2);
    assert.equal(receipt.cost.usd, (10 * 2 + 8 * .1 + 2 * 2.5 + 10 * 10) / 1e6); assert.ok(receipt.durationMs >= receipt.firstTextMs);
    assert.equal(wire.body.service_tier, 'default');
    assert.equal(wire.url, 'https://api.openai.com/v1/responses');
    assert.equal(new Headers(wire.headers).get('authorization'), `Bearer ${env.OPENAI_API_KEY}`);
    assert.equal(wire.body.store, false); assert.equal(wire.body.max_output_tokens, 2000);
    assert.equal(wire.body.reasoning.effort, 'low');
    assert.ok(!JSON.stringify(wire.body).includes(code));
  });
});

test('AI proposal recovery preserves ownership and directions but refuses credential fields', () => {
  const editor = new BranchEditor();
  const proposal = { id: crypto.randomUUID(), projectId: editor.project.id, branchId: editor.project.branchId, text: 'New prose', status: 'ready', context: null,
    ai: { mode: 'rewrite', paragraphId: editor.project.paragraphs[0].id, baseRevisionId: editor.project.revision, model: 'test-model', instructions: 'Make this tense.' } };
  const record = snapshot(editor, null, proposal);
  assert.deepEqual(restoreSession(record).proposal, proposal);
  record.proposal.ai.accessCode = code; assert.throws(() => validateSession(record), /AI proposal/);
  assert.throws(() => validateAIRequest({ ...body, mode: 'rewrite', instructions: '' }));
  assert.match(buildAIPrompt(body).system, /Do not repeat/);
  assert.throws(() => validateGeneratedText(body, body.draft), /repeated saved prose/);
  assert.throws(() => validateGeneratedText({ ...body, mode: 'rewrite', passage: 'Unchanged passage.' }, 'UNCHANGED passage!'), /no changes/);
});

test('cursor-bound AI proposals recover their original target and reject malformed anchors', () => {
  const editor = new BranchEditor();
  const proposal = { id: crypto.randomUUID(), projectId: editor.project.id, branchId: editor.project.branchId, text: 'A continuation', status: 'running', context: null,
    ai: { mode: 'continue', paragraphId: null, baseRevisionId: editor.project.revision, model: 'test-model', instructions: '',
      cursor: { branchId: editor.project.branchId, revisionId: editor.project.revision, wordIndex: 2, wordCount: 20, joinParagraphId: editor.project.paragraphs[0].id } } };
  const record = snapshot(editor, null, proposal), recovered = restoreSession(record);
  assert.equal(recovered.proposal.status, 'interrupted'); assert.deepEqual(recovered.proposal.ai.cursor, proposal.ai.cursor);
  const invalid = structuredClone(record); invalid.proposal.ai.cursor.wordIndex = 21;
  assert.throws(() => validateSession(invalid), /AI cursor recovery/);
  invalid.proposal.ai.cursor = { ...proposal.ai.cursor, secret: 'not-allowed' };
  assert.throws(() => validateSession(invalid), /AI cursor recovery/);
  delete record.proposal.ai.cursor; assert.doesNotThrow(() => restoreSession(record));
});
