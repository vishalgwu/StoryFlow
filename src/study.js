import { defaultSteering, validateWireSteering } from './steering.js';
import { validateAIRequest, buildAIPrompt, PROMPT_VERSION } from './ai-prompt.js';

export const STUDY_VERSION = 'storyflow-phase5-pilot-v1';
// Original synthetic fiction, written for this pilot. Not participant work or held-out fiction.
export const STUDY_TASKS = [
  { id: 'rescue', genre: 'survival', title: 'The ridge signal', tone: 'tense', pace: 'fast', anchor: 'the red rescue flare',
    intent: 'Continue the search for the missing boy. The rescuer must deal with the lion without killing it. Preserve the red rescue flare as a useful object; do not resolve the entire rescue yet.',
    draft: 'The helicopter could not land on the ridge. Arun dropped the last three metres into wet grass, and the pilot lifted away before the mist swallowed the trees. Somewhere below him, a boy had been missing since sunset.\n\nArun checked the red rescue flare in his jacket. He had one charge, a radio with a cracked display, and a map the rain was already dissolving. The boy had left a yellow scarf tied to a thorn branch. Beneath it, a small shoe print pointed toward the river.\n\nHalf an hour later, Arun found a shelter made from palm leaves. A child had tried to cover the open side with stones. He crouched to examine a scrap of cloth, then heard the soft scrape of a heavy foot behind him.\n\nThe lion stood between him and the path. Its ribs moved slowly. Arun kept his hands still. From the darkness beyond the shelter came a cough, too small to belong to the animal.',
    facts: ['Arun has one red rescue flare.', 'The boy is still missing.', 'The helicopter has departed.'] },
  { id: 'observatory', genre: 'mystery', title: 'The closed observatory', tone: 'dark', pace: 'slow', anchor: 'the brass lens cap',
    intent: 'Continue the investigation through physical clues. Keep the observatory locked from inside and preserve the brass lens cap. Suggest a plausible next investigative action without revealing the culprit.',
    draft: 'Nessa arrived at the observatory after the last bus had gone. Her father had left a message asking her to come alone, but the ticket booth was empty and the dome was dark. She found the brass lens cap beneath the bench where he usually waited.\n\nAt the north door, she tried the key he had given her. It turned once and stopped. The internal bolt was still drawn. Through a narrow pane she could see his coat hanging on a chair, with rainwater pooled beneath it.\n\nShe walked around the building, counting windows. Each latch faced inward. Fresh paint covered the lowest frame, but one thin line of blue ran across the sill and onto the stone outside. Nessa touched it with her sleeve. It was still wet.\n\nA bell sounded from inside the dome. Her father had disconnected that bell three winters ago. She pressed the lens cap into her palm and waited for the second stroke.',
    facts: ['Nessa holds the brass lens cap.', 'The north door is bolted from inside.', 'Her father is absent.'] },
  { id: 'ferry', genre: 'literary', title: 'The last ferry', tone: 'warm', pace: 'balanced', anchor: 'the folded blue letter',
    intent: 'Continue the reunion with restrained warmth. Preserve the folded blue letter and the uncertainty about whether Ivo will forgive his sister. Use action and dialogue rather than an explanatory monologue.',
    draft: 'The ferry was late, which gave Ivo another ten minutes to decide whether to leave. He had carried the folded blue letter for six weeks without answering it. Now the creases had become soft enough to tear.\n\nHis sister had written only four sentences. Their mother was selling the house. The pear tree had fallen. She had found his old boat in the loft. Would he come before everything was packed? There was no apology, and he had decided that meant she still did not understand.\n\nWhen the ramp lowered, Ivo watched the passengers step onto the pier. A woman in a yellow coat struggled with a box of books. Behind her came his sister, carrying the little wooden boat in both hands. One of its painted sails was missing.\n\nShe stopped a few steps away. Neither of them looked at the letter. Ivo reached for the boat, then put his hand back in his pocket.',
    facts: ['Ivo has not answered the letter.', 'His sister carries the wooden boat.', 'Forgiveness is unresolved.'] }
];
export function studyPlan(participant, { repeats = 2, strengths = [1, 5] } = {}) {
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(participant) || !Number.isInteger(repeats) || repeats < 1 || repeats > 4 || !Array.isArray(strengths) || !strengths.length || strengths.some(n => ![1, 3, 5].includes(n)) || new Set(strengths).size !== strengths.length) throw new Error('Use a pseudonymous ID (letters, numbers, _ or -) and supported study settings.');
  let hash = 0; for (const c of participant) hash = (Math.imul(hash, 31) + c.charCodeAt(0)) >>> 0;
  const tasks = [...STUDY_TASKS]; if (hash % 2) tasks.reverse();
  const plan = [];
  for (let repeat = 0; repeat < repeats; repeat++) for (const task of tasks) for (const strength of strengths) {
    const pairId = `${task.id}-${strength}-${repeat}`;
    const order = (hash + plan.length / 2 + repeat) % 2 ? ['visual', 'prompt'] : ['prompt', 'visual'];
    for (const condition of order) plan.push({ id: `${pairId}-${condition}`, pairId, taskId: task.id, strength, repeat, condition });
  }
  return plan;
}
export function studyRequest(trial, { instructions, tone, pace, weight, pinned = true } = {}) {
  const task = STUDY_TASKS.find(t => t.id === trial.taskId);
  if (!task || !['prompt', 'visual'].includes(trial.condition)) throw new Error('Unknown study task or condition.');
  const steering = trial.condition === 'visual' ? { tone: tone ?? task.tone, pace: pace ?? task.pace, anchors: [{ quote: task.anchor, weight: weight ?? trial.strength, pinned }] } : defaultSteering();
  validateWireSteering(steering, task.draft);
  const body = { mode: 'continue', draft: task.draft, context: task.facts.join('\n'), instructions: instructions ?? task.intent, passage: '', steering };
  validateAIRequest(body); return body;
}
export function requestEvidence(request) {
  const prompt = buildAIPrompt(request);
  return { promptVersion: PROMPT_VERSION, prompt, inputCharacters: prompt.system.length + prompt.prompt.length, estimatedInputTokens: Math.ceil((prompt.system.length + prompt.prompt.length) / 4) };
}
export function summarizeStudy(records) {
  if (!Array.isArray(records) || records.length > 10000) throw new Error('Invalid study records.');
  const seen = new Set(), conditions = {};
  for (const r of records) {
    if (r.studyVersion !== STUDY_VERSION || typeof r.participant !== 'string' || !/^[A-Za-z0-9_-]{1,40}$/.test(r.participant) || typeof r.trial?.id !== 'string' || !['prompt', 'visual'].includes(r.trial.condition) || !['complete', 'failed', 'canceled', 'interrupted'].includes(r.status) || !Array.isArray(r.attempts)) throw new Error('Invalid study trial.');
    const key = `${r.participant}:${r.trial.id}`; if (seen.has(key)) throw new Error(`Duplicate trial: ${key}`); seen.add(key);
    for (const attempt of r.attempts) if (!['complete', 'failed', 'canceled', 'interrupted'].includes(attempt.status) || typeof attempt.output !== 'string' || !Number.isFinite(attempt.elapsedMs) || attempt.elapsedMs < 0) throw new Error('Invalid study attempt.');
    if (r.rating !== null && (!Number.isInteger(r.rating) || r.rating < 1 || r.rating > 7)) throw new Error('Invalid perceived-control rating.');
    const c = conditions[r.trial.condition] ||= { trials: 0, completed: 0, accepted: 0, attempts: 0, failures: 0, knownCostUsd: 0, unknownCostAttempts: 0, ratings: [], taskTimesMs: [] };
    c.trials++; c.completed += r.status === 'complete'; c.accepted += r.accepted === true; c.attempts += r.attempts.length;
    for (const a of r.attempts) { c.failures += a.status !== 'complete'; if (Number.isFinite(a.receipt?.cost?.usd) && a.receipt.cost.usd >= 0) c.knownCostUsd += a.receipt.cost.usd; else c.unknownCostAttempts++; }
    if (r.rating !== null) c.ratings.push(r.rating);
    if (Number.isFinite(r.taskTimeMs) && r.taskTimeMs >= 0) c.taskTimesMs.push(r.taskTimeMs);
  }
  const participants = [...new Set(records.map(r => r.participant))];
  const pairs = [];
  for (const participant of participants) {
    const rows = records.filter(r => r.participant === participant), ids = new Set(rows.map(r => r.trial.pairId));
    for (const pairId of ids) {
      const prompt = rows.find(r => r.trial.pairId === pairId && r.trial.condition === 'prompt');
      const visual = rows.find(r => r.trial.pairId === pairId && r.trial.condition === 'visual');
      if (prompt && visual) {
        const a = prompt.attempts.at(-1), b = visual.attempts.at(-1);
        const comparable = !!a?.configuration && !!b?.configuration && (a.receipt?.model || a.model) === (b.receipt?.model || b.model) && JSON.stringify(a.configuration) === JSON.stringify(b.configuration) && ['draft', 'context', 'mode', 'passage'].every(k => a.request[k] === b.request[k]);
        pairs.push({ participant, pairId, bothCompleted: prompt.status === 'complete' && visual.status === 'complete', comparable, controlDifference: prompt.rating !== null && visual.rating !== null ? visual.rating - prompt.rating : null });
      }
    }
  }
  return { studyVersion: STUDY_VERSION, participants: participants.length, trials: records.length, conditions, pairs, limitations: 'Exploratory original synthetic-story pilot. Counts describe submitted records, not independent writers. Ratings require actual raters; missing usage/cost is unknown. Repeated samples are clustered within participant/task. No significance, quality improvement or population claim.' };
}

export function summarizeBlindRatings(key, ratings) {
  if (!Array.isArray(key) || !Array.isArray(ratings)) throw new Error('Expected key and rating arrays.');
  const mapping = new Map();
  for (const row of key) {
    if (typeof row.id !== 'string' || mapping.has(row.id) || !['prompt', 'visual'].includes(row.A) || !['prompt', 'visual'].includes(row.B) || row.A === row.B) throw new Error('Invalid or duplicate blind key.');
    mapping.set(row.id, row);
  }
  const seen = new Set(), byPair = new Map(), counts = { prompt: 0, visual: 0, tie: 0, neither: 0 };
  for (const row of ratings) {
    if (!mapping.has(row.id) || !/^[A-Za-z0-9_-]{1,40}$/.test(row.rater) || !['A', 'B', 'tie', 'neither'].includes(row.preference)) throw new Error('Invalid reader rating.');
    const unique = `${row.rater}:${row.id}`; if (seen.has(unique)) throw new Error('Duplicate reader/pair rating.'); seen.add(unique);
    const choice = ['A', 'B'].includes(row.preference) ? mapping.get(row.id)[row.preference] : row.preference;
    counts[choice]++; const choices = byPair.get(row.id) || []; choices.push(choice); byPair.set(row.id, choices);
  }
  return { ratings: ratings.length, raters: new Set(ratings.map(r => r.rater)).size, counts, pairsWithMultipleRaters: [...byPair.values()].filter(v => v.length > 1).length, pairsWithDisagreement: [...byPair.values()].filter(v => new Set(v).size > 1).length, limitations: 'Descriptive blind preferences, clustered by reader and task. No statistical significance or population-quality claim.' };
}
