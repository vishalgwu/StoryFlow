import test from 'node:test';
import assert from 'node:assert/strict';
import { BranchEditor, parseWorkspace } from '../src/history.js';
import { newAIRun, validateReceipt, MAX_AI_RUNS } from '../src/ai-history.js';
import { defaultSteering, wireSteering } from '../src/steering.js';
import { snapshot, restoreSession } from '../src/session.js';
import { usageReceipt } from '../server/ai-usage.js';
import { streamStory } from '../src/live-ai.js';
const make = editor => newAIRun({ id: crypto.randomUUID(), branchId: editor.branch.id, baseRevisionId: editor.project.revision, model: 'gpt-6.2-sol',
  request: { mode: 'continue', draft: editor.project.paragraphs.map(p => p.text).join('\n\n'), context: '', instructions: 'Advance the scene.', passage: '', steering: wireSteering(defaultSteering()) }, steering: defaultSteering(), context: null });
const sdkUsage = { inputTokens: 1000, outputTokens: 200, totalTokens: 1200, inputTokenDetails: { cacheReadTokens: 400 }, outputTokenDetails: { reasoningTokens: 50 } };
const receipt = () => usageReceipt({ model: 'gpt-6.2-sol', usage: sdkUsage, durationMs: 1200, firstTextMs: 350, finishReason: 'stop' });
const finalize = (e, id, status = 'ready') => e.updateAIRun(id, { output: 'Mara turned toward the river.', status, endedAt: new Date().toISOString(), receipt: receipt(), elapsedMs: 1500, firstTextMs: 500 });
test('AI request snapshots and acceptance links survive later runs, undo, export and recovery', () => {
  const e = new BranchEditor(), epoch = e.epoch, run = make(e); e.addAIRun(run); assert.equal(e.epoch, epoch);
  finalize(e, run.id); const original = e.workspace.aiRuns[0];
  e.edit(e.project.title, [{ ...e.project.paragraphs[0], text: original.output }], 'manual', null, null, run.steering, run.id);
  const accepted = e.workspace.revisions.at(-1); assert.deepEqual(accepted.generation, { provider: 'openai', runId: run.id });
  assert.deepEqual(e.workspace.aiRuns[0].acceptedRevisionIds, [accepted.id]);
  const next = make(e); e.addAIRun(next); finalize(e, next.id, 'failed'); e.restore('undo');
  assert.equal(e.workspace.aiRuns.length, 2); assert.equal(e.workspace.aiRuns[0].request.draft, run.request.draft);
  assert.deepEqual(parseWorkspace(JSON.stringify(e.workspace)), e.workspace);
  assert.deepEqual(restoreSession(snapshot(e)).editor.workspace, e.workspace);
  run.request.instructions = 'Changed'; assert.notEqual(e.workspace.aiRuns[0].request.instructions, 'Changed');
  assert.throws(() => e.updateAIRun(run.id, { output: 'Overwritten' }), /already final/);
});
test('interrupted runs recover checkpointed output without inventing usage, charges or acceptance', () => {
  const e = new BranchEditor(), run = make(e); e.addAIRun(run); e.updateAIRun(run.id, { output: 'Partial words.' });
  const recovered = restoreSession(snapshot(e)).editor.workspace.aiRuns[0];
  assert.equal(recovered.status, 'interrupted'); assert.equal(recovered.output, 'Partial words.'); assert.equal(recovered.receipt, null); assert.deepEqual(recovered.acceptedRevisionIds, []);
  assert.equal(e.workspace.aiRuns[0].status, 'running');
  const importedLive = new BranchEditor(); importedLive.replace(e.workspace);
  assert.equal(importedLive.workspace.aiRuns[0].status, 'interrupted');
  assert.equal(importedLive.workspace.aiRuns[0].output, 'Partial words.');
  e.replace(new BranchEditor().workspace);
  const imported = restoreSession(snapshot(e)).editor; imported.restore('undo');
  assert.equal(imported.workspace.aiRuns[0].status, 'interrupted');
});
test('token reporting prices cached input and includes reasoning only once; unknowns stay unknown', () => {
  const r = receipt(); validateReceipt(r); assert.equal(r.cost.usd, (600 * 2 + 400 * .1 + 200 * 10) / 1e6); assert.equal(r.usage.reasoningTokens, 50);
  assert.equal(usageReceipt({ model: 'unknown', usage: sdkUsage, durationMs: 0, firstTextMs: null }).cost, null);
  assert.equal(usageReceipt({ model: 'gpt-6.2-sol', durationMs: 0, firstTextMs: null }).usage, null);
  assert.equal(usageReceipt({ model: 'gpt-6.2-sol', usage: { ...sdkUsage, inputTokenDetails: {} }, durationMs: 0, firstTextMs: null }).cost, null);
  assert.equal(usageReceipt({ model: 'gpt-6.2-sol', usage: { ...sdkUsage, inputTokenDetails: { cacheReadTokens: 400, cacheWriteTokens: 100 } }, durationMs: 0, firstTextMs: null }).cost, null);
  const writes = usageReceipt({ model: 'gpt-6.2-sol', usage: { ...sdkUsage, inputTokenDetails: { cacheReadTokens: 400, cacheWriteTokens: 100 }, raw: { input_tokens_details: { cache_write_tokens_details: { ttl_30m_tokens: 60, ttl_12h_tokens: 40 } } } }, durationMs: 0, firstTextMs: null });
  assert.equal(writes.cost.usd, (500 * 2 + 400 * .1 + 60 * 2.5 + 40 * 5 + 200 * 10) / 1e6); validateReceipt(writes);
  assert.equal(usageReceipt({ model: 'gpt-6.2-sol', usage: sdkUsage, serviceTier: 'priority', durationMs: 0, firstTextMs: null }).cost, null);
  assert.equal(usageReceipt({ model: 'gpt-6.2-sol', usage: { ...sdkUsage, totalTokens: 1 }, durationMs: 0, firstTextMs: null }).usage, null);
  const zero = usageReceipt({ model: 'gpt-6.2-sol', usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0, inputTokenDetails: { cacheReadTokens: 0 } }, durationMs: 0, firstTextMs: null });
  assert.equal(zero.cost.usd, 0); validateReceipt(zero);
  assert.throws(() => validateReceipt({ ...r, cost: { ...r.cost, usd: 99 } }));
  assert.throws(() => validateReceipt({ ...r, usage: { ...r.usage, reasoningTokens: 300 } }));
});
test('schema 5 imports migrate without invented runs; malformed and secret-bearing histories fail atomically', () => {
  const e = new BranchEditor(), old = e.workspace; old.schemaVersion = 5; delete old.memorySummaries; old.branches.forEach(b => delete b.summaryIds); delete old.aiRuns;
  const migrated = parseWorkspace(JSON.stringify(old)); assert.equal(migrated.schemaVersion, 7); assert.deepEqual(migrated.aiRuns, []);
  const run = make(e); e.addAIRun(run); const before = e.workspace;
  assert.throws(() => e.updateAIRun(run.id, { request: { ...run.request, apiKey: 'not-allowed' } }));
  assert.deepEqual(e.workspace, before);
  for (const mutate of [w => w.aiRuns[0].apiKey = 'no', w => w.aiRuns[0].baseRevisionId = 'missing', w => w.aiRuns[0].request.draft = 'forged', w => w.aiRuns[0].acceptedRevisionIds = ['missing'], w => w.aiRuns[0].prompt.system = 'forged']) {
    const bad = structuredClone(before); mutate(bad); assert.throws(() => parseWorkspace(JSON.stringify(bad)));
  }
  const main = e.branch.id; e.fork('Other'); e.edit('Other draft', [{ ...e.project.paragraphs[0], text: 'A different scene.' }]); const foreign = make(e); e.switchBranch(main); e.addAIRun(foreign); // Stored on its original branch, independent of the visible branch.
  const illegal = e.workspace; illegal.aiRuns[1].branchId = main; assert.throws(() => parseWorkspace(JSON.stringify(illegal)));
});
test('AI run capacity refuses a new run without silently pruning history', () => {
  const e = new BranchEditor(), w = e.workspace, run = make(e);
  w.aiRuns = Array.from({ length: MAX_AI_RUNS }, (_, i) => ({ ...structuredClone(run), id: `run-${i}`, status: 'failed', endedAt: run.startedAt }));
  const full = new BranchEditor(w), before = full.workspace;
  assert.throws(() => full.addAIRun(make(full)), /history is full/); assert.deepEqual(full.workspace, before);
});
test('stream decoder preserves validated receipts and rejects duplicate or malformed metrics', async () => {
  const originalFetch = globalThis.fetch;
  const events = [{ type: 'start', model: 'gpt-6.2-sol' }, { type: 'text', text: 'Fresh prose.' }, { type: 'receipt', receipt: receipt() }, { type: 'done' }];
  const mock = values => { globalThis.fetch = async () => new Response(values.map(JSON.stringify).join('\n') + '\n'); };
  try {
    mock(events); const received = []; for await (const e of streamStory({}, 'fake', new AbortController().signal)) received.push(e);
    assert.equal(received.at(-1).type, 'receipt'); assert.deepEqual(received.at(-1).receipt, receipt());
    for (const invalid of [[...events.slice(0, 3), events[2], events[3]], [events[0], events[1], { type: 'receipt', receipt: { ...receipt(), secret: 'no' } }, events[3]]]) {
      mock(invalid); await assert.rejects(async () => { for await (const _ of streamStory({}, 'fake', new AbortController().signal)) { /* consume */ } });
    }
  } finally { globalThis.fetch = originalFetch; }
});
