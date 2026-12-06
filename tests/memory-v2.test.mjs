import test from 'node:test';
import assert from 'node:assert/strict';
import { BranchEditor, parseWorkspace } from '../src/history.js';
import { assembleContext, validateContext, semanticRequest } from '../src/memory.js';
import { summaryState } from '../src/summaries.js';
import { rankMemory, cosine, validateSemanticResult } from '../src/retrieval.js';
const story = (lines = ['Mara lost the key.', 'Mara knows the password.']) => {
  const e = new BranchEditor(); e.edit('Test', lines.map((text, i) => ({ id: `p-${i}`, text }))); return e;
};
const approve = (e, index = 0, updates = {}) => {
  const w = e.workspace, v = w.paragraphVersions.find(p => p.id === w.revisions.at(-1).paragraphVersionIds[index]);
  const id = e.proposeFact({ paragraphVersionId: v.id, start: 0, end: v.text.length, claim: v.text, entities: ['Mara'] }); return e.updateFact(id, updates, 'accepted');
};
const recap = e => { approve(e); approve(e, 1); const id = e.createSummary(); return e.decideSummary(id, 'accepted'); };
const finish = e => { const id = e.startReview({}, 1000); for (let i = 1; i <= 100; i++) { e.advanceReview(id, 1000 + i); const r = e.workspace.reviewRuns.find(r => r.id === id); if (r.status !== 'running') return r; } throw Error('Did not finish'); };
test('approved extractive recaps compact context, retain exact source links and round-trip', () => {
  const e = story(), id = recap(e), plain = assembleContext(e.workspace), compact = assembleContext(e.workspace, { useSummaries: true });
  assert.deepEqual(compact.summaryIds, [id]); assert.ok(compact.prompt.includes('APPROVED EXTRACTIVE RECAP')); assert.equal(compact.included.length, 2);
  assert.ok(compact.estimatedTokens < plain.estimatedTokens); validateContext(compact, e.workspace);
  assert.deepEqual(parseWorkspace(JSON.stringify(e.workspace)), e.workspace);
  e.append('Wind crossed the bridge.', 'offline', 'sample', compact); assert.doesNotThrow(() => parseWorkspace(JSON.stringify(e.workspace)));
  e.decideSummary(id, 'dismissed'); e.updateFact(e.branch.memoryFactIds[0], {}, 'dismissed');
  assert.doesNotThrow(() => validateContext(compact, e.workspace));
  assert.doesNotThrow(() => parseWorkspace(JSON.stringify(e.workspace)));
});
test('summary approval, changed decisions, edited evidence and scope are enforced', () => {
  const e = story(); approve(e); approve(e, 1); const pending = e.createSummary();
  assert.deepEqual(assembleContext(e.workspace, { useSummaries: true }).summaryIds, []);
  const approved = e.decideSummary(pending, 'accepted');
  assert.deepEqual(assembleContext(e.workspace, { useSummaries: true, viewpoint: 'Rowan' }).summaryIds, []);
  e.updateFact(e.branch.memoryFactIds[0], { claim: 'Mara no longer has the key.' }, 'pending');
  assert.ok(summaryState(e.workspace, e.workspace.memorySummaries.find(s => s.id === approved)).stale);
  assert.deepEqual(assembleContext(e.workspace, { useSummaries: true }).summaryIds, []);
  assert.throws(() => e.decideSummary(approved, 'accepted'), /fresh recap/);
  const other = story(); const old = recap(other); other.edit('Test', other.project.paragraphs.map(p => ({ ...p, text: p.text + ' More.' })));
  assert.ok(summaryState(other.workspace, other.workspace.memorySummaries.find(s => s.id === old)).stale);
});
test('summary decisions are branch-local and historical forks exclude later recaps', () => {
  const e = story(), before = e.project.revision, id = recap(e), parent = e.branch.id;
  e.fork('Child'); e.decideSummary(id, 'dismissed'); e.switchBranch(parent);
  assert.equal(e.workspace.memorySummaries.find(s => s.id === e.branch.summaryIds[0]).status, 'accepted');
  e.append('Later scene.'); const later = e.createSummary(); e.decideSummary(later, 'accepted'); e.fork('Earlier', before);
  assert.equal(e.branch.summaryIds.length, 1); assert.equal(e.branch.summaryIds[0], id);
});
test('locked facts never disappear through compaction and malformed recaps cannot import', () => {
  const e = story(); recap(e); const locked = e.updateFact(e.branch.memoryFactIds[0], { locked: true }, 'accepted');
  const context = assembleContext(e.workspace, { useSummaries: true }); assert.deepEqual(context.summaryIds, []); assert.ok(context.prompt.includes(`LOCKED ${locked}`)); validateContext(context, e.workspace);
  for (const mutate of [w => w.memorySummaries[0].text = 'Invented prose.', w => w.memorySummaries[0].factIds = ['missing'], w => w.branches[0].summaryIds.push('missing')]) {
    const w = e.workspace; mutate(w); assert.throws(() => parseWorkspace(JSON.stringify(w)));
  }
});
test('semantic snapshots contain only eligible facts and invalidate after source/scope changes', () => {
  const e = story(); approve(e); approve(e, 1, { readerKnows: false });
  const first = semanticRequest(e.workspace, { query: 'unlock the gate' }); assert.equal(first.request.items.length, 1);
  e.fork('Alternative'); assert.notEqual(semanticRequest(e.workspace, { query: 'unlock the gate' }).key, first.key);
  e.edit('Changed', e.project.paragraphs.map(p => ({ ...p, text: 'The evidence was changed.' }))); assert.equal(semanticRequest(e.workspace).request.items.length, 0);
});
test('dense similarity improves a paraphrase ranking, with strict receipt validation and captured provenance', () => {
  const e = story(['Mara misplaced the brass key.', 'Mara heard the gate rattling.']); approve(e); approve(e, 1);
  const request = semanticRequest(e.workspace, { query: 'retrieve the missing lock opener' }).request;
  const result = { model: 'text-embedding-3-small', query: request.query, rankings: [{ id: request.items[0].id, score: .95 }, { id: request.items[1].id, score: .05 }], inputTokens: 40, durationMs: 2, estimatedCostUsd: 40 * .02 / 1e6, inputPerMillion: .02, pricingSource: 'https://developers.openai.com/api/docs/models/text-embedding-3-small', pricingCheckedAt: '2026-12-05' };
  validateSemanticResult(result, request.items);
  const context = assembleContext(e.workspace, { query: request.query, semantic: result }); assert.equal(context.included[0].factId, request.items[0].id); assert.match(context.included[0].reason, /Hybrid/); validateContext(context, e.workspace);
  assert.equal(cosine([1, 0], [1, 0]), 1); assert.throws(() => cosine([0], [0]));
  assert.throws(() => validateSemanticResult({ ...result, rankings: [result.rankings[0], result.rankings[0]] }, request.items));
  assert.throws(() => assembleContext(e.workspace, { query: 'different query', semantic: result }), /stale/);
  const forged = structuredClone(context); forged.retrieval.rankings[0].id = 'foreign'; assert.throws(() => validateContext(forged, e.workspace));
  assert.equal(rankMemory([{ id: 'x', claim: 'Mara waits.', entities: [] }], 'waits')[0].fact.id, 'x');
});
test('schema 6 migration preserves existing history without inventing recaps', () => {
  const w = story().workspace; w.schemaVersion = 6; delete w.memorySummaries; w.branches.forEach(b => delete b.summaryIds);
  const migrated = parseWorkspace(JSON.stringify(w)); assert.equal(migrated.schemaVersion, 7); assert.deepEqual(migrated.memorySummaries, []); assert.equal(migrated.revisions[0].id, w.revisions[0].id);
});
test('review replacements preserve extra whitespace outside the changed verb', () => {
  const e = story(['Mara lost the key.']); approve(e); e.append('Mara   carries the key.');
  assert.equal(finish(e).findings[0].patch.replacement, 'Mara   does not carry the key.');
});
for (const [label, source, target, between = [], expected = true] of [
  ['eye color', 'Mara has green eyes.', 'Mara has blue eyes.'],
  ['possessive eyes', 'Mara has green eyes.', 'Mara’s eyes are blue.'],
  ['birthplace', 'Mara was born in Delhi.', 'Mara was born in Paris.'],
  ['knowledge', 'Mara does not know the password.', 'Mara knows the password.'],
  ['title alias', 'Mara lost the key.', 'Captain Mara carries the key.'],
  ['pocket paraphrase', 'Mara lost the key.', 'The key remains in Mara’s pocket.'],
  ['learning event', 'Mara does not know the password.', 'Mara knows the password.', ['Mara learned the password.'], false],
  ['contact lenses', 'Mara has green eyes.', 'Mara has blue eyes.', ['Mara put on blue contact lenses.'], false],
  ['revelation', 'Mara was born in Delhi.', 'Mara discovered she was born in Paris.', [], false],
  ['same color synonym', 'Mara has grey eyes.', 'Mara has gray eyes.', [], false],
  ['other character', 'Mara has green eyes.', 'Rowan has blue eyes.', [], false],
  ['dialogue', 'Mara has green eyes.', '“Mara has blue eyes.”', [], false],
]) test(`expanded continuity: ${label}`, () => {
  const e = story([source]); approve(e); for (const line of between) e.append(line); e.append(target);
  const run = finish(e); assert.equal(run.findings.length > 0, expected);
  for (const finding of run.findings) {
    const p = e.workspace.paragraphVersions.find(p => p.id === finding.targetEvidence.paragraphVersionId);
    assert.equal(p.text.slice(finding.targetEvidence.start, finding.targetEvidence.end), finding.targetEvidence.quote);
    assert.notEqual(finding.patch.replacement, target);
  }
  assert.equal(e.project.paragraphs.at(-1).text, target);
});
