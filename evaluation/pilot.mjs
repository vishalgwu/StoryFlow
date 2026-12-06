import { writeFile, readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { BranchEditor } from '../src/history.js';
import { snapshot, restoreSession } from '../src/session.js';
import { assembleContext } from '../src/memory.js';
import { STUDY_VERSION, STUDY_TASKS, studyPlan, studyRequest, requestEvidence } from '../src/study.js';

const results = [];
const finishReview = editor => {
  const id = editor.startReview({}, 1000);
  for (let n = 1; n <= 100; n++) { editor.advanceReview(id, 1000 + n); if (editor.workspace.reviewRuns.find(r => r.id === id).status !== 'running') return editor.workspace.reviewRuns.find(r => r.id === id); }
  throw new Error('Review exceeded the pilot step limit.');
};
for (const task of STUDY_TASKS) {
  const start = performance.now(), editor = new BranchEditor();
  editor.edit(task.title, task.draft.split('\n\n').map((text, i) => ({ id: `${task.id}-${i}`, text })));
  const w = editor.workspace, source = w.paragraphVersions.find(p => w.revisions.at(-1).paragraphVersionIds.includes(p.id) && p.text.includes(task.anchor));
  const startQuote = source.text.indexOf(task.anchor), quote = task.anchor;
  const fact = editor.updateFact(editor.proposeFact({ paragraphVersionId: source.id, start: startQuote, end: startQuote + quote.length, claim: quote }), {}, 'accepted');
  const sourceBranch = editor.branch.id;
  editor.fork('Pilot sibling'); const sibling = editor.branch.id;
  const siblingFact = editor.updateFact(editor.proposeFact({ paragraphVersionId: source.id, start: startQuote, end: startQuote + quote.length, claim: 'Sibling-only private clue' }), {}, 'accepted');
  editor.switchBranch(sourceBranch);
  for (let n = 0; n < 30; n++) editor.append(`Rain crossed the distant road. Passage ${n + 1}.`);
  const context = assembleContext(editor.workspace, { query: task.anchor, budget: 4096 });
  const distantRetrieved = context.included.some(f => f.factId === fact);
  const siblingExcluded = !context.included.some(f => f.factId === siblingFact);
  const before = editor.workspace;
  const review = editor.startReview({}, 1000);
  for (let n = 1; n <= 100; n++) { editor.advanceReview(review, 1000 + n); if (editor.workspace.reviewRuns.find(r => r.id === review).status !== 'running') break; }
  const run = editor.workspace.reviewRuns.find(r => r.id === review);
  const citationsValid = run.findings.every(f => [f.sourceEvidence, f.targetEvidence].every(e => editor.workspace.paragraphVersions.find(p => p.id === e.paragraphVersionId)?.text.slice(e.start, e.end) === e.quote));
  assert.equal(editor.project.revision, before.branches.find(b => b.id === before.activeBranchId).headRevisionId);
  const roundtrip = restoreSession(snapshot(editor)).editor;
  assert.deepEqual(roundtrip.workspace, editor.workspace);
  editor.edit(editor.project.title, editor.project.paragraphs.map(p => p.id === source.paragraphId ? { ...p, text: 'This evidence was deliberately replaced.' } : p));
  const staleExcluded = !assembleContext(editor.workspace, { query: task.anchor, budget: 4096 }).included.some(f => f.factId === fact);
  const subject = { rescue: 'Arun', observatory: 'Nessa', ferry: 'Ivo' }[task.id], object = { rescue: 'flare', observatory: 'lens', ferry: 'letter' }[task.id];
  const ablations = [];
  for (const conflict of [true, false]) for (const memoryEnabled of [false, true]) {
    const probe = new BranchEditor(); probe.edit(task.title, task.draft.split('\n\n').map((text, i) => ({ id: `probe-${i}`, text })));
    probe.append(`${subject} lost the ${object}.`);
    const source = probe.workspace.paragraphVersions.find(p => p.id === probe.workspace.revisions.at(-1).paragraphVersionIds.at(-1));
    if (memoryEnabled) probe.updateFact(probe.proposeFact({ paragraphVersionId: source.id, start: 0, end: source.text.length, claim: source.text, entities: [subject] }), {}, 'accepted');
    probe.append(conflict ? `${subject} carries the ${object}.` : `${subject} does not carry the ${object}.`);
    const review = finishReview(probe), detected = review.findings.length > 0;
    const citations = review.findings.every(f => [f.sourceEvidence, f.targetEvidence].every(e => probe.workspace.paragraphVersions.find(p => p.id === e.paragraphVersionId)?.text.slice(e.start, e.end) === e.quote));
    assert.equal(detected, conflict && memoryEnabled); assert.ok(citations);
    ablations.push({ seededConflict: conflict, memoryEnabled, detected, findings: review.findings.length, citationsValid: citations });
  }
  assert.ok(distantRetrieved && siblingExcluded && citationsValid && staleExcluded);
  results.push({ taskId: task.id, genre: task.genre, originalWords: task.draft.split(/\s+/).length, passagesWithDistanceProbe: 34, distantRetrieved, siblingExcluded, staleExcluded, recoveryRoundTrip: true, reviewStatus: run.status, findings: run.findings.length, citationsValid, ablations, elapsedMs: Math.round((performance.now() - start) * 100) / 100 });
}
const plan = studyPlan('internal-pilot');
const trials = plan.map(t => ({ ...t, ...requestEvidence(studyRequest(t)), request: studyRequest(t) }));
for (const pairId of new Set(plan.map(t => t.pairId))) {
  const pair = trials.filter(t => t.pairId === pairId); assert.equal(pair.length, 2);
  for (const field of ['draft', 'context', 'mode', 'passage']) assert.deepEqual(pair[0].request[field], pair[1].request[field]);
}
const report = { studyVersion: STUDY_VERSION, collectedAt: new Date().toISOString(), runtime: process.version, platform: process.platform, kind: 'original-synthetic-story technical pilot', independentWriters: 0, modelRequests: 0, billedUsage: null, modelQualityOutcome: null, comparisonTrialsPrepared: trials.length, stories: results, limitations: 'Author-created and labelled, known during implementation. These are local correctness observations, not real-model writing quality, held-out fiction, human ratings or a completed writer study. Timings are one local run, not p50/p95.' };
if (process.argv.includes('--write')) await writeFile(new URL('./pilot-results.json', import.meta.url), JSON.stringify(report, null, 2) + '\n');
else { const baseline = JSON.parse(await readFile(new URL('./pilot-results.json', import.meta.url), 'utf8')); assert.deepEqual(results.map(({ elapsedMs, ...r }) => r), baseline.stories.map(({ elapsedMs, ...r }) => r)); }
console.log(JSON.stringify(report, null, 2));
