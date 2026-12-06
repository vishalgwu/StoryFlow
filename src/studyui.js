import { STUDY_VERSION, STUDY_TASKS, studyPlan, studyRequest, requestEvidence, summarizeStudy } from './study.js';
import { TONES, PACES } from './steering.js';
import { streamStory } from './live-ai.js';
const $ = id => document.getElementById(id);
let plan = [], participant = '', records = [], index = 0, attempts = [], taskStarted = 0, controller = null, config = null;
const fail = error => { $('study-error').hidden = false; $('study-error').textContent = error.message; };
for (const [id, options] of [['study-tone', TONES], ['study-pace', PACES]]) for (const [value, label] of Object.entries(options)) { const o = document.createElement('option'); o.value = value; o.textContent = `${value}: ${label}`; $(id).append(o); }
function render() {
  const trial = plan[index]; $('study-task').hidden = !trial;
  $('study-status').textContent = trial ? `Trial ${index + 1} of ${plan.length} · ${trial.condition === 'visual' ? 'Visual steering' : 'Prompt box'} · no automatic generation` : plan.length ? 'Session finished. Export your results.' : 'No session started.';
  if (!trial) return;
  const task = STUDY_TASKS.find(t => t.id === trial.taskId);
  $('task-heading').textContent = `${task.title} · ${trial.condition === 'visual' ? 'Visual steering' : 'Prompt box'}`;
  $('task-intent').textContent = `${task.intent} Target: ${task.tone} tone, ${task.pace} pace, reference emphasis ${trial.strength}/5.`;
  $('task-story').textContent = task.draft; $('task-facts').textContent = task.facts.join('\n');
  $('study-instructions').value = task.intent;
  $('visual-controls').hidden = trial.condition !== 'visual'; $('study-tone').value = task.tone; $('study-pace').value = task.pace;
  $('study-anchor').textContent = `Reference: ${task.anchor}`; $('study-weight').value = trial.strength; $('study-weight-value').textContent = `${trial.strength} / 5`; $('study-pin').checked = true;
  $('study-output').textContent = ''; $('study-rating').value = ''; $('study-accepted').checked = false; attempts = []; taskStarted = performance.now();
  $('task-heading').focus();
}
$('study-weight').oninput = () => { $('study-weight-value').textContent = `${$('study-weight').value} / 5`; };
$('study-start').onclick = async () => {
  try {
    if (!$('study-consent').checked) throw new Error('Consent is required before starting a study session.');
    participant = $('participant').value.trim(); const nextPlan = studyPlan(participant);
    const response = await fetch('/api/story'); if (!response.ok) throw new Error('Cannot check the writing service.'); config = await response.json();
    plan = nextPlan; records = []; index = 0; $('study-setup').hidden = true; render();
    if (!config.configured) fail(new Error('Live AI is not configured. You can inspect the workflow, but model comparisons require server setup.'));
  } catch (error) { fail(error); }
};
function lock(busy) {
  for (const id of ['study-generate', 'study-next', 'study-clear', 'study-instructions', 'study-tone', 'study-pace', 'study-weight', 'study-pin', 'study-rating', 'study-accepted', 'study-code']) $(id).disabled = busy;
  $('study-stop').disabled = !busy;
}
$('study-generate').onclick = async () => {
  if (controller || !plan[index]) return;
  try {
    if (!config?.configured) throw new Error('Configure the server AI connection before generating.');
    if (attempts.length >= 2 || records.reduce((n, r) => n + r.attempts.length, attempts.length) >= 48) throw new Error('Pilot limit reached: two attempts per trial and 48 requests per session. Export the results before planning any further paid work.');
    const code = $('study-code').value; if (code.length < 24 || code.startsWith('sk-')) throw new Error('Enter the private studio code, never an OpenAI API key.');
    const request = studyRequest(plan[index], { instructions: $('study-instructions').value, tone: $('study-tone').value, pace: $('study-pace').value, weight: Number($('study-weight').value), pinned: $('study-pin').checked });
    const attempt = { id: crypto.randomUUID(), request, ...requestEvidence(request), model: config.model, configuration: null, status: 'interrupted', output: '', receipt: null, elapsedMs: 0, firstTextMs: null, error: null, startedAt: new Date().toISOString() };
    attempts.push(attempt); controller = new AbortController(); lock(true); $('study-error').hidden = true; $('study-output').textContent = '';
    const started = performance.now();
    try {
      for await (const event of streamStory(request, code, controller.signal)) {
        if (event.type === 'start') { attempt.model = event.model; attempt.configuration = event.configuration ?? null; }
        if (event.type === 'text') { attempt.firstTextMs ??= Math.round(performance.now() - started); attempt.output += event.text; $('study-output').textContent = attempt.output; }
        if (event.type === 'receipt') attempt.receipt = event.receipt;
        attempt.elapsedMs = Math.round(performance.now() - started);
      }
      attempt.status = 'complete'; $('study-status').textContent = 'Sample complete. Rate control, decide whether to keep it, then record this trial.';
    } catch (error) { attempt.status = controller.signal.aborted ? 'canceled' : 'failed'; attempt.error = error.name === 'AbortError' ? 'Stopped; final usage may be unavailable.' : error.message; fail(new Error(attempt.error)); }
    finally { attempt.elapsedMs = Math.round(performance.now() - started); controller = null; lock(false); }
  } catch (error) { fail(error); }
};
$('study-stop').onclick = () => controller?.abort();
function currentRecord() {
  const trial = plan[index]; if (!trial) return null;
  const rating = $('study-rating').value ? Number($('study-rating').value) : null;
  return { studyVersion: STUDY_VERSION, participant, trial, taskTimeMs: Math.round(performance.now() - taskStarted), status: attempts.at(-1)?.status ?? 'interrupted', accepted: $('study-accepted').checked && attempts.at(-1)?.status === 'complete', rating, attempts: structuredClone(attempts) };
}
$('study-next').onclick = () => { if (controller || !plan[index]) return; records.push(currentRecord()); index++; render(); };
$('study-export').onclick = () => {
  try {
    if (!plan.length) throw new Error('Start a session before exporting.');
    const rows = [...records, ...(plan[index] ? [currentRecord()] : [])];
    const blob = new Blob([JSON.stringify({ studyVersion: STUDY_VERSION, records: rows, summary: summarizeStudy(rows) }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'), url = URL.createObjectURL(blob); a.href = url; a.download = 'storyflow-study.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (error) { fail(error); }
};
$('study-clear').onclick = () => { if (controller || !confirm('Discard this session from memory? Export first to keep results.')) return; plan = []; records = []; attempts = []; $('study-code').value = ''; $('study-setup').hidden = false; $('study-output').textContent = ''; $('study-instructions').value = ''; $('task-story').textContent = ''; $('task-facts').textContent = ''; render(); $('participant').focus(); };
addEventListener('beforeunload', event => { if (plan.length) { event.preventDefault(); event.returnValue = ''; } });
