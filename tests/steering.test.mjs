import test from 'node:test';
import assert from 'node:assert/strict';
import { BranchEditor, parseWorkspace } from '../src/history.js';
import { defaultSteering, validateSteering, captureSteering, wireSteering, remapSteering } from '../src/steering.js';
import { snapshot, restoreSession } from '../src/session.js';
import { validateAIRequest, buildAIPrompt, validateGeneratedText } from '../server/story-ai.js';
const setup = (text = 'Before dawn, Mara held the brass key near the gate.') => {
  const e = new BranchEditor(); e.edit('Story', [{ id: 'passage', text }]);
  const v = e.workspace.paragraphVersions.find(v => v.id === e.workspace.revisions.at(-1).paragraphVersionIds[0]);
  const start = text.indexOf('brass key');
  e.setSteering({ tone: 'tense', pace: 'slow', anchors: [{ id: 'anchor', paragraphId: v.paragraphId, versionId: v.id, start, end: start + 9, quote: 'brass key', weight: 5, pinned: true, status: 'active' }] }); return e;
};
test('steering is branch-local, durable, and does not invalidate an in-flight draft', () => {
  const e = setup(), parent = e.branch.id, epoch = e.epoch, captured = captureSteering(e.branch.steering, e.project);
  e.setSteering({ ...e.branch.steering, tone: 'warm' }); assert.equal(e.epoch, epoch); assert.equal(captured.tone, 'tense');
  e.fork('Alternative'); e.setSteering({ ...e.branch.steering, pace: 'fast' }); e.switchBranch(parent);
  assert.equal(e.branch.steering.pace, 'slow');
  assert.deepEqual(parseWorkspace(JSON.stringify(e.workspace)), e.workspace);
  assert.deepEqual(restoreSession(snapshot(e)).editor.branch.steering, e.branch.steering);
});
test('safe prefix/suffix edits move anchors; overlapping, removed and ambiguous text needs review', () => {
  const e = setup(), initial = e.branch.steering.anchors[0];
  e.edit('Story', [{ id: 'passage', text: 'At night. ' + e.project.paragraphs[0].text }]);
  assert.equal(e.branch.steering.anchors[0].start, initial.start + 10);
  e.edit('Story', [{ id: 'passage', text: e.project.paragraphs[0].text.replace('brass key', 'silver key') }]);
  assert.equal(e.branch.steering.anchors[0].status, 'stale');
  assert.throws(() => captureSteering(e.branch.steering, e.project), /pinned anchor/);
  const repeated = setup('brass key beside brass key');
  repeated.edit('Story', [{ id: 'passage', text: 'beside brass key' }]); assert.equal(repeated.branch.steering.anchors[0].status, 'stale');
  const removed = setup(); removed.edit('Story', []); assert.equal(removed.branch.steering.anchors[0].status, 'stale');
});
test('cursor prefixes cannot leak future anchors and pins block before generation', () => {
  const e = setup(), prefix = { ...e.project, paragraphs: [{ id: 'passage', text: 'Before dawn,' }] };
  assert.throws(() => captureSteering(e.branch.steering, prefix), /beyond the story cursor/);
  const settings = e.branch.steering; settings.anchors[0].pinned = false;
  assert.deepEqual(captureSteering(settings, prefix).anchors, []);
});
test('accepted revisions retain request settings while later controls remain independent', () => {
  const e = setup(), captured = captureSteering(e.branch.steering, e.project);
  e.setSteering({ ...e.branch.steering, tone: 'warm' });
  e.edit('Story', [{ id: 'passage', text: e.project.paragraphs[0].text + ' She listened.' }], 'manual', null, null, captured);
  assert.equal(e.workspace.revisions.at(-1).steering.tone, 'tense'); assert.equal(e.branch.steering.tone, 'warm');
  const restored = restoreSession(snapshot(e, { paragraphId: 'passage', text: 'Edit', steering: captured })); assert.deepEqual(restored.working.steering, captured);
  e.restoreRevision(e.workspace.revisions.at(-1).id); assert.equal(e.branch.steering.tone, 'tense');
});
test('schema 4 migration preserves IDs and rejects hidden steering fields', () => {
  const old = new BranchEditor().workspace; old.schemaVersion = 4; delete old.memorySummaries; old.branches.forEach(b => delete b.summaryIds); delete old.aiRuns;
  old.branches.forEach(b => delete b.steering); old.revisions.forEach(r => delete r.steering);
  const migrated = parseWorkspace(JSON.stringify(old)); assert.equal(migrated.schemaVersion, 7); assert.equal(migrated.revisions[0].id, old.revisions[0].id); assert.deepEqual(migrated.branches[0].steering, defaultSteering());
  old.branches[0].steering = defaultSteering(); assert.throws(() => parseWorkspace(JSON.stringify(old)), /legacy/);
});
test('untrusted settings, foreign sources, wire controls and pinned rewrites are validated', () => {
  const e = setup(), s = e.branch.steering;
  assert.throws(() => validateSteering({ ...s, secret: 'hidden' }));
  assert.throws(() => validateSteering({ ...s, anchors: [{ ...s.anchors[0], weight: 6 }] }));
  assert.throws(() => e.setSteering({ ...s, anchors: [{ ...s.anchors[0], versionId: 'missing' }] }));
  const body = { mode: 'rewrite', draft: e.project.paragraphs[0].text, context: '', instructions: 'Raise tension', passage: e.project.paragraphs[0].text, steering: wireSteering(s) };
  validateAIRequest(body); assert.equal(JSON.parse(buildAIPrompt(body).prompt).steering.anchors[0].priority, 5);
  assert.throws(() => validateAIRequest({ ...body, steering: { ...body.steering, anchors: [{ quote: 'foreign', weight: 3, pinned: false }] } }));
  assert.throws(() => validateGeneratedText(body, 'Mara hid a silver key.'), /pinned phrase/);
  assert.doesNotThrow(() => validateGeneratedText(body, 'Mara clutched the brass key as the hinges groaned.'));
  const parent = e.branch.id;
  e.fork('Sibling'); e.edit('Story', [{ id: 'passage', text: 'Later. ' + body.draft }]);
  const foreign = e.branch.steering;
  e.switchBranch(parent);
  assert.throws(() => e.setSteering(foreign), /outside branch ancestry/);
});
