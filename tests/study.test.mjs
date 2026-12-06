import test from 'node:test';
import assert from 'node:assert/strict';
import { STUDY_VERSION, studyPlan, studyRequest, summarizeStudy, summarizeBlindRatings } from '../src/study.js';
test('counterbalanced study pairs preserve source/context, record strength/repeats and reject invalid IDs', () => {
  const p = studyPlan('pilot-01'); assert.equal(p.length, 24); assert.deepEqual(studyPlan('pilot-01'), p);
  assert.ok(new Set(['a', 'b'].map(id => studyPlan(id)[0].condition)).size === 2);
  for (const id of new Set(p.map(t => t.pairId))) {
    const pair = p.filter(t => t.pairId === id), a = studyRequest(pair[0]), b = studyRequest(pair[1]);
    assert.equal(a.draft, b.draft); assert.equal(a.context, b.context); assert.equal(a.instructions, b.instructions);
    assert.equal(studyRequest(pair.find(t => t.condition === 'prompt')).steering.anchors.length, 0);
    assert.equal(studyRequest(pair.find(t => t.condition === 'visual')).steering.anchors[0].weight, pair[0].strength);
  }
  assert.throws(() => studyPlan('name@email.com')); assert.throws(() => studyPlan('id', { repeats: 0 }));
});
test('blind ratings decode conditions, retain disagreement and reject duplicate raters', () => {
  const key = [{ id: 'pair', A: 'visual', B: 'prompt' }];
  const ratings = [{ id: 'pair', rater: 'reader-1', preference: 'A' }, { id: 'pair', rater: 'reader-2', preference: 'B' }];
  const result = summarizeBlindRatings(key, ratings);
  assert.deepEqual(result.counts, { prompt: 1, visual: 1, tie: 0, neither: 0 }); assert.equal(result.pairsWithDisagreement, 1);
  assert.throws(() => summarizeBlindRatings(key, [...ratings, ratings[0]]), /Duplicate/);
  assert.throws(() => summarizeBlindRatings(key, [{ ...ratings[0], id: 'unknown' }]));
});
test('analysis includes failures, retries and missing costs, without inventing ratings or duplicate participants', () => {
  const plan = studyPlan('id'), row = (trial, rating = null) => ({ studyVersion: STUDY_VERSION, participant: 'id', trial, rating, accepted: false, taskTimeMs: 200, status: 'complete', attempts: [{ status: 'failed', output: '', elapsedMs: 10, receipt: null }, { status: 'complete', output: 'New prose.', elapsedMs: 100, receipt: { cost: { usd: .01 } } }] });
  const rows = [row(plan[0], 4), row(plan[1], 5)], result = summarizeStudy(rows);
  assert.equal(result.participants, 1); assert.equal(result.pairs.length, 1);
  assert.equal(result.conditions.prompt.attempts, 2); assert.equal(result.conditions.visual.unknownCostAttempts, 1);
  assert.throws(() => summarizeStudy([...rows, rows[0]]), /Duplicate/);
  assert.throws(() => summarizeStudy([row(plan[0], 8)]));
  assert.deepEqual(summarizeStudy([]).conditions, {});
});
