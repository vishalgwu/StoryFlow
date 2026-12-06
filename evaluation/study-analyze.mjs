import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { summarizeStudy, STUDY_TASKS } from '../src/study.js';

const paths = process.argv.slice(2), blindIndex = paths.indexOf('--blind');
const blindDir = blindIndex >= 0 ? paths.splice(blindIndex, 2)[1] : null;
if (!paths.length || (blindIndex >= 0 && !blindDir)) throw new Error('Usage: npm run study:analyze -- session.json [more.json] [--blind evaluation/private/blind]');
const records = [];
for (const path of paths) {
  const bytes = await readFile(path, 'utf8'); if (Buffer.byteLength(bytes) > 25_000_000) throw new Error('Study export exceeds 25 MB.');
  const data = JSON.parse(bytes); if (!Array.isArray(data.records)) throw new Error('Expected an exported study session.'); records.push(...data.records);
}
const summary = summarizeStudy(records);
if (blindDir) {
  await mkdir(resolve(blindDir), { recursive: true });
  const reader = [], key = [];
  for (const pair of summary.pairs) {
    if (!pair.bothCompleted || !pair.comparable) continue;
    const rows = records.filter(r => r.participant === pair.participant && r.trial.pairId === pair.pairId);
    const id = createHash('sha256').update(`${pair.participant}:${pair.pairId}`).digest('hex').slice(0, 12);
    const order = parseInt(id.slice(0, 2), 16) % 2 ? [...rows].reverse() : rows;
    const task = STUDY_TASKS.find(t => t.id === order[0].trial.taskId);
    if (!task) throw new Error('Unknown task in a paired study record.');
    reader.push({ id, intent: `${task.intent} Target: ${task.tone} tone, ${task.pace} pace, reference emphasis ${order[0].trial.strength}/5.`, story: order[0].attempts.at(-1).request.draft, outputs: order.map((r, i) => ({ label: i ? 'B' : 'A', text: r.attempts.at(-1).output })), preference: null, reason: '' });
    key.push({ id, participant: pair.participant, pairId: pair.pairId, A: order[0].trial.condition, B: order[1].trial.condition });
  }
  await writeFile(resolve(blindDir, 'reader.json'), JSON.stringify(reader, null, 2) + '\n', { flag: 'wx' });
  await writeFile(resolve(blindDir, 'PRIVATE-condition-key.json'), JSON.stringify(key, null, 2) + '\n', { flag: 'wx' });
}
console.log(JSON.stringify(summary, null, 2));
