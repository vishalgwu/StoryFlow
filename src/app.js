import { newAIRun, MAX_AI_RUNS } from './ai-history.js';
import { createAIHistoryUI } from './ai-historyui.js';
import { createSteeringUI } from './steeringui.js';
import { captureSteering, wireSteering, steeringGuidance } from './steering.js';
import { BranchEditor, createWorkspace, parseWorkspace, MAX_WORKSPACE_BYTES } from './history.js';
import { createExplorer } from './explorer.js';
import { createMemoryUI } from './memoryui.js';
import { createReviewUI } from './reviewui.js';
import { createCanvas } from './canvas.js';
import { createNavigation } from './navigation.js';
import { openStorage, loadSession, saveSession, listStories, loadStory, deleteStory } from './storage.js';
import { snapshot, restoreSession } from './session.js';
import { Generation, offlineContinuation } from './generation.js';
import { streamStory } from './live-ai.js';
import { planContinuation, joinContinuation } from './cursor.js';

const $ = id => document.getElementById(id);
let editor, generation, db, working = null, proposal = null;
let dirty = false, timer, sequence = 0, saveQueue = Promise.resolve(), writable = false, running = false;
let errorSource = null;
let explorer;
let memory;
let review;
let canvas;
let steering;
let aiHistory;
let switchingStory = false;
let aiConnection = null, aiAbort = null;
const libraryEvents = typeof BroadcastChannel === 'function' ? new BroadcastChannel('storyflow-library') : null;
if (libraryEvents) libraryEvents.onmessage = event => {
  if (event.data?.type === 'story-deleted' && !writable) {
    // Both tabs reload after deletion. A viewer must not race the editor for
    // its Web Lock while the editor's old document is being unloaded.
    const next = new URL(location.href); next.searchParams.set('storyflow-readonly-refresh', '1');
    dirty = false; location.replace(next);
  }
};
const showError = (error, source = 'action') => { errorSource = source; $('error').textContent = error.message; $('error').hidden = false; };
const clearError = () => { errorSource = null; $('error').hidden = true; };
const savedText = () => working ? 'Recovery checkpoint saved — paragraph not applied' : 'Saved in this browser';
function updateControls() {
  for (const id of ['title', 'save', 'add', 'generate', 'import', 'new-project']) $(id).disabled = !writable;
  $('title').disabled ||= !!working;
  $('add').disabled ||= !!working || editor.project.paragraphs.length >= 200;
  $('generate').disabled ||= !!working || running;
  $('import').disabled ||= !!working || running || !!review?.controller.active;
  $('new-project').disabled ||= !!working || running || !!review?.controller.active;
  $('new-story').disabled = !writable || !!working || running || switchingStory || !!review?.controller.active || !!memory?.busy() || !db;
  $('open-story').disabled = $('new-story').disabled;
  $('story-select').disabled = $('new-story').disabled;
  $('delete-story').disabled = $('new-story').disabled;
  $('undo').disabled = !writable || !!working || !editor.undoStack.length;
  $('redo').disabled = !writable || !!working || !editor.redoStack.length;
  $('stop').disabled = !running;
  $('ai-generate').disabled = !writable || !!working || running || switchingStory || !!review?.controller.active || !aiConnection?.configured;
  $('ai-generate').textContent = running ? 'Writing…' : $('ai-mode').value === 'rewrite' ? 'Rewrite passage' : 'Write next passage';
  $('inline-ai-status').textContent = working ? 'Save or cancel your edit first.' : running ? 'Creating your suggestion. Your saved story stays unchanged.' : aiConnection?.configured ? 'Ready · review the suggestion before adding it.' : 'Connection needs attention — open Writing options below.';
  // Keep setup discoverable even when the server is not configured yet.
  $('continue-ai').disabled = !writable || !!working || running || switchingStory || !!review?.controller.active || !!memory?.busy();
  $('generation-mode').textContent = working ? 'Save changes or Cancel edit, then choose Continue with AI for the next passage.' :
    running ? 'Writing is in progress. Stop keeps received output separately.' :
    aiConnection?.configured ? 'Continue with AI writes the next passage from the ⊕ cursor using your saved story. Review the proposal, then Save changes to keep it.' :
    'AI continuation unavailable until setup or connection is fixed. Choose Continue with AI to see the details. Demo sample is generic practice text, not a story-aware continuation.';
  $('ai-passage').disabled = $('ai-mode').value !== 'rewrite' || running;
  $('ai-apply').disabled = !writable || !!working || running || !proposal?.ai || proposal.status !== 'ready' || proposal.projectId !== editor.project.id || proposal.branchId !== editor.project.branchId || proposal.ai.baseRevisionId !== editor.project.revision;
  $('keep').disabled = !writable || running || !!working || !proposal?.text.trim() ||
    ['complete', 'applied'].includes(proposal.status) || proposal.projectId !== editor.project.id || proposal.branchId !== editor.project.branchId;
  $('export').disabled = false;
  $('edit-status').hidden = !working;
  $('export-edit').hidden = !working;
  $('edit-status').textContent = 'Unapplied paragraph edit. Save changes to apply it, or Cancel edit to restore the original. Changes are checkpointed for recovery.';
  $('words').textContent = `${editor.project.paragraphs.map(p => p.text).join(' ').trim().split(/\s+/).filter(Boolean).length} words`;
  explorer?.updateControls();
  memory?.updateControls();
  review?.updateControls();
  canvas?.updateControls();
  steering?.updateControls();
}
function changed() {
  dirty = true; sequence++;
  $('save-status').textContent = working ? 'Unapplied edit — checkpoint pending' : 'Unsaved changes';
  updateControls();
  clearTimeout(timer); timer = setTimeout(persist, 250);
}
async function persist() {
  clearTimeout(timer);
  if (!writable) return false;
  const version = sequence;
  let record;
  try { record = snapshot(editor, working, proposal); }
  catch (error) { showError(error); return false; }
  $('save-status').textContent = 'Saving…';
  // A failed transaction does not poison later retries. Only the latest checkpoint reports success.
  const task = saveQueue.catch(() => {}).then(async () => {
    if (!db) throw new Error('Saving disabled to protect existing data. Export a backup; reload to retry opening storage.');
    await saveSession(db, record);
    if (version === sequence) {
      dirty = false; $('save-status').textContent = savedText(); $('retry').hidden = true;
      if (errorSource === 'storage') clearError();
    }
  });
  saveQueue = task;
  try { await task; await refreshStories(); return true; }
  catch (error) {
    if (version !== sequence) return;
    $('save-status').textContent = 'Save failed — export a backup'; $('retry').hidden = !db;
    showError(new Error(error.name === 'QuotaExceededError' ? 'Browser storage is full. Your draft is still open. Export a backup, free storage, then Retry saving.' : error.message), 'storage');
    return false;
  }
}
async function refreshStories() {
  if (!db) return;
  const entries = await listStories(db), selected = $('story-select').value;
  $('story-select').replaceChildren(...entries.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map(entry => {
    const option = document.createElement('option'); option.value = entry.id;
    option.textContent = `${entry.title || 'Untitled story'}${entry.id === editor.project.id ? ' · current' : ''}`;
    return option;
  }));
  $('story-select').value = entries.some(e => e.id === selected) ? selected : editor.project.id;
}
async function changeStory(id = null) {
  if ($('new-story').disabled || (id && id === editor.project.id)) return;
  switchingStory = true; document.querySelector('main').inert = true; updateControls();
  try {
    if (!await persist()) throw new Error('The current story could not be saved. It is still open; export a backup before switching.');
    let next;
    if (id) next = await loadStory(db, id);
    else {
      const nextEditor = new BranchEditor(editor.workspace); nextEditor.replace(createWorkspace({ blank: true }));
      next = { editor: nextEditor, working: null, proposal: null };
    }
    await saveQueue.catch(() => {});
    await saveSession(db, snapshot(next.editor, next.working, next.proposal));
    generation.cancel(); editor = next.editor; working = next.working; proposal = next.proposal;
    generation = new Generation(editor); review.controller.editor = editor;
    sequence++; dirty = false; clearError(); render(); await refreshStories();
    $('story-select').value = editor.project.id;
    $('save-status').textContent = savedText();
    $('run-status').textContent = id ? 'Saved story opened. Other stories remain in Your stories.' : 'Blank story created. Your previous story is saved in Your stories.';
  } catch (error) { showError(error); }
  finally { switchingStory = false; document.querySelector('main').inert = false; updateControls(); }
  if (!id) { $('title').focus(); $('title').select(); }
}
function focusEdit() { document.querySelector('#paragraphs textarea:not([readonly])')?.focus(); }
function beginEdit(paragraph) {
  if (!writable || working) return;
  working = { paragraphId: paragraph.id, text: paragraph.text };
  editor.epoch++; render(); changed(); focusEdit();
}
function applyEdit() {
  if (!working) return true;
  try {
    const id = working.paragraphId;
    editor.edit(editor.project.title, editor.project.paragraphs.map(p => p.id === id ? { ...p, text: working.text } : p), 'manual', null, null, working.steering || null, working.runId || null);
    working = null; render(); changed();
    $('run-status').textContent = 'Edit applied. Choose Continue with AI to write the next passage; generated text stays a proposal until you review and save it.';
    document.querySelector(`[data-edit-id="${CSS.escape(id)}"]`)?.focus();
    return true;
  } catch (error) { showError(error); return false; }
}
function cancelEdit() {
  const id = working?.paragraphId; working = null; editor.epoch++; render(); changed();
  document.querySelector(`[data-edit-id="${CSS.escape(id)}"]`)?.focus();
}
function button(text, action) {
  const element = document.createElement('button'); element.textContent = text; element.onclick = action; return element;
}
function render() {
  $('title').value = editor.project.title; $('paragraphs').replaceChildren();
  editor.project.paragraphs.forEach((paragraph, index) => {
    const section = document.createElement('section'); section.className = 'passage';
    const label = document.createElement('label'); label.className = 'paragraph-label';
    label.htmlFor = `p-${paragraph.id}`; label.textContent = `PASSAGE ${index + 1}`;
    const input = document.createElement('textarea'); input.className = 'paragraph'; input.id = label.htmlFor;
    input.maxLength = 20_000; input.readOnly = working?.paragraphId !== paragraph.id || !writable;
    input.value = working?.paragraphId === paragraph.id ? working.text : paragraph.text;
    input.rows = Math.max(3, Math.min(16, Math.ceil(input.value.length / 65)));
    input.addEventListener('input', () => { working.text = input.value; editor.epoch++; changed(); });
    input.addEventListener('keydown', event => {
      if (event.key === 'Escape' && working) { event.preventDefault(); cancelEdit(); }
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && working) { event.preventDefault(); if (applyEdit()) persist(); }
    });
    const actions = document.createElement('div'); actions.className = 'passage-actions';
    if (!input.readOnly) {
      actions.append(button('Save changes', () => { if (applyEdit()) persist(); }), button('Cancel edit', cancelEdit));
    } else {
      const edit = button(`Edit passage ${index + 1}`, () => beginEdit(paragraph));
      edit.dataset.editId = paragraph.id; edit.disabled = !writable || !!working; actions.append(edit);
    }
    const prose = document.createElement('div'); prose.className = 'canvas-prose'; prose.dataset.paragraphId = paragraph.id;
    // The native read-only field supplies accessible prose; spans are its visual presentation.
    prose.setAttribute('aria-hidden', 'true'); prose.hidden = !input.readOnly;
    prose.ondblclick = () => beginEdit(paragraph);
    input.tabIndex = input.readOnly ? -1 : 0;
    section.append(label, prose, input, actions); $('paragraphs').append(section);
  });
  const selected = $('ai-passage').value;
  $('ai-passage').replaceChildren(...editor.project.paragraphs.map((p, index) => {
    const option = document.createElement('option'); option.value = p.id; option.textContent = `Passage ${index + 1}`; return option;
  }));
  if (editor.project.paragraphs.some(p => p.id === selected)) $('ai-passage').value = selected;
  renderProposal(); updateControls(); explorer?.render(); memory?.render(); review?.render(); canvas?.render(); steering?.render(); aiHistory?.render();
}
function renderProposal() {
  const output = proposal?.ai ? $('ai-output') : $('sample-output');
  if ($('proposal').parentElement !== output) output.append($('proposal'));
  $('proposal').hidden = !proposal; $('preview').textContent = proposal?.text || '';
  $('proposal-heading').textContent = proposal?.ai ? 'AI suggestion' : 'Recoverable sample';
  const run = proposal?.ai ? editor.workspace.aiRuns.find(r => r.id === proposal.id) : null;
  $('proposal-status').textContent = proposal?.ai ? ({ running: 'Writing the next part…', ready: 'Read it below, then review and add it to your story.', failed: 'This attempt could not finish.', canceled: 'Stopped. Any received text is kept below.', interrupted: 'Interrupted. Your saved story is safe.', stale: 'The story changed. Generate a fresh suggestion.', applied: working ? 'Edit the text in your story, then Save changes to keep it.' : run?.acceptedRevisionIds.length ? 'Saved in your story.' : 'This suggestion has been reviewed.' }[proposal.status] || '') : '';
  $('proposal-error').hidden = !run?.error;
  $('proposal-error').textContent = run?.error || '';
  $('keep').hidden = !!proposal?.ai; $('ai-apply').hidden = !proposal?.ai;
  $('sample-context').hidden = !proposal?.context;
  $('proposal-steering').hidden = !proposal?.ai?.steering;
  $('proposal-steering-value').textContent = proposal?.ai?.steering ? JSON.stringify({ settings: proposal.ai.steering, prompt: steeringGuidance(wireSteering(proposal.ai.steering)) }, null, 2) : '';
  if (proposal) {
    const branch = editor.workspace.branches.find(b => b.id === proposal.branchId);
    $('proposal-origin').textContent = `From ${branch?.name || 'another project'}${proposal.branchId !== editor.project.branchId ? ' — switch to that branch to add it' : ''}`;
    if (proposal.ai) $('proposal-origin').textContent += ` · ${proposal.ai.model} · ${proposal.ai.mode} · ${proposal.status}${proposal.ai.baseRevisionId !== editor.project.revision ? ' — draft changed; generate again before applying' : ''}`;
    if (proposal.ai?.cursor) $('proposal-origin').textContent += ` · source cursor ${proposal.ai.cursor.wordIndex}/${proposal.ai.cursor.wordCount}`;
  }
}
function download(content, name, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a'); link.href = url; link.download = name; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
$('title').addEventListener('input', () => {
  try { editor.edit($('title').value, editor.project.paragraphs); changed(); explorer.render(); memory.render(); review.render(); canvas.render(); }
  catch (error) { $('title').value = editor.project.title; showError(error); }
});
$('save').onclick = () => { if (applyEdit()) persist(); };
$('retry').onclick = persist;
for (const direction of ['undo', 'redo']) $(direction).onclick = () => {
  try { editor.restore(direction); render(); changed(); $('run-status').textContent = 'Draft history restored.'; }
  catch (error) { showError(error); }
};
$('add').onclick = () => {
  try { editor.append(''); const paragraph = editor.project.paragraphs.at(-1); beginEdit(paragraph); }
  catch (error) { showError(error); }
};
$('export').onclick = () => {
  try {
    // Preserve the full tree; a visible working edit becomes an export-only revision.
    const exported = new BranchEditor(editor.workspace);
    if (working) {
      try { exported.edit(editor.project.title, editor.project.paragraphs.map(p => p.id === working.paragraphId ? { ...p, text: working.text } : p), 'manual', null, null, working.steering || null, working.runId || null); }
      catch (error) {
        download(JSON.stringify(editor.workspace), 'storyflow-project.json', 'application/json');
        showError(new Error(`Committed history was exported without the unapplied edit: ${error.message} Use Export edit text to keep those new words separately.`)); return;
      }
    }
    download(JSON.stringify(exported.workspace), 'storyflow-project.json', 'application/json');
  } catch (error) { showError(error); }
};
$('export-edit').onclick = () => { if (working) download(working.text, 'storyflow-paragraph-edit.txt', 'text/plain'); };
$('import').onclick = () => { $('file').value = ''; $('file').click(); };
$('new-story').onclick = () => changeStory();
$('open-story').onclick = () => changeStory($('story-select').value);
$('delete-story').onclick = async () => {
  if ($('delete-story').disabled) return;
  try {
    const id = $('story-select').value, entry = (await listStories(db)).find(s => s.id === id);
    if ($('delete-story').disabled || $('story-select').value !== id) return;
    if (!entry || !confirm(`Permanently delete “${entry.title || 'Untitled story'}”?\nStory ID: ${id}\n\nThis removes its passages, branches, Undo history, AI generation history, memory, summaries, reviews and recovery copies from this browser. It cannot be undone. Other stories stay saved.\n\nIf it is open, the most recently saved remaining story opens; deleting the last story creates a blank one. Downloaded exports and data already sent to OpenAI are unaffected.`)) return;
    switchingStory = true; document.querySelector('main').inert = true; updateControls();
    if (!await persist()) throw new Error('Save failed. Nothing was deleted. Export a backup and retry saving first.');
    await saveQueue;
    await deleteStory(db, id, { expectedActiveId: editor.project.id, fallbackSession: snapshot(new BranchEditor(createWorkspace({ blank: true }))) });
    dirty = false; clearTimeout(timer);
    libraryEvents?.postMessage({ type: 'story-deleted' });
    // Recreate controllers and DOM as well as the active session: no old evidence,
    // semantic results, proposal or captured generation remains in the open UI.
    location.reload();
  } catch (error) {
    showError(error); switchingStory = false; document.querySelector('main').inert = false; updateControls();
  }
};
$('new-project').onclick = async () => {
  if (!writable || working || running || review.controller.active || !confirm('Start a new project? Export the current project first to keep an independent backup. Undo can restore it until your next edit or branch change.')) return;
  await changeStory();
};
$('file').onchange = async () => {
  const file = $('file').files[0]; if (!file || !writable || working || running || switchingStory || review.controller.active || memory.busy()) return;
  let activating = false;
  try {
    if (file.size > MAX_WORKSPACE_BYTES) throw new Error('Project exceeds the 20 MB history import limit.');
    const epoch = editor.epoch, next = parseWorkspace(await file.text());
    if (epoch !== editor.epoch || working || running || switchingStory || review.controller.active || memory.busy()) throw new Error('Draft changed while reading the file. Try importing again.');
    if (!confirm('Replace this project with the import? Export a backup first. Undo can restore the previous project until your next edit or branch change.')) return;
    activating = true; switchingStory = true; document.querySelector('main').inert = true; updateControls();
    clearTimeout(timer); await saveQueue.catch(() => {});
    const candidate = new BranchEditor(editor.workspace); candidate.replace(next);
    const saved = await saveSession(db, snapshot(candidate, null, proposal), { restoreDeleted: true });
    const restored = restoreSession(saved);
    generation.cancel(); editor = restored.editor; working = restored.working; proposal = restored.proposal;
    generation = new Generation(editor); review.controller.editor = editor;
    sequence++; dirty = false; render(); await refreshStories(); $('story-select').value = editor.project.id; clearError();
    $('save-status').textContent = savedText();
    $('run-status').textContent = 'Project imported. Undo restores the previous project until your next edit or branch change.';
  } catch (error) { showError(error); }
  finally { if (activating) { switchingStory = false; document.querySelector('main').inert = false; updateControls(); } }
};
$('generate').onclick = async () => {
  if (!writable || working || running) return;
  if (proposal && !['complete', 'applied'].includes(proposal.status) && proposal.text.trim() &&
      !confirm('Replace the recoverable sample with a new run? Export its text first if you want to keep it.')) return;
  let operation;
  try {
    if (!canvas.atEnd()) canvas.prepare();
    const context = memory.prepare();
    if (context.status === 'blocked') throw new Error(`Required instructions and locked facts need ${context.requiredTokens} estimated input tokens. Increase the memory context budget or explicitly unlock a rule. No sample started.`);
    operation = generation.begin(context); clearError();
  } catch (error) { showError(error); return; }
  proposal = { id: operation.id, projectId: operation.projectId, branchId: operation.branchId, text: '', status: 'running', context: operation.context };
  running = true; renderProposal(); changed();
  $('run-status').textContent = 'Streaming offline sample…';
  await persist();
  let chunks = 0;
  try {
    for await (const chunk of offlineContinuation(operation.context, operation.draft)) {
      if (operation.status !== 'running') break;
      operation.text += chunk; proposal.text = operation.text; renderProposal();
      dirty = true; sequence++;
      if (++chunks % 4 === 0) { changed(); await persist(); }
    }
    if (generation.finish(operation)) {
      proposal.status = 'complete'; render(); $('run-status').textContent = 'Sample added. Undo is available.';
    } else {
      proposal.status = operation.status;
      $('run-status').textContent = operation.status === 'stale' ? 'Draft changed. Sample kept separately for your review.' : 'Stopped. Partial sample kept separately.';
    }
  } catch (error) {
    operation.status = proposal.status = 'failed'; showError(error);
    $('run-status').textContent = 'Sample failed. Partial output is kept separately; export it or start a new run.';
  }
  finally { running = false; renderProposal(); changed(); await persist(); }
};
$('stop').onclick = () => { generation.cancel(); aiAbort?.abort(); if (proposal) proposal.status = 'canceled'; changed(); };
$('keep').onclick = () => {
  if ($('keep').disabled) return;
  try { editor.append(proposal.text, 'offline', proposal.id, proposal.context || null); proposal.status = 'applied'; render(); changed(); $('run-status').textContent = 'Sample added to current draft.'; }
  catch (error) { showError(error); }
};
$('download-partial').onclick = () => download(proposal?.text || '', 'storyflow-sample.txt', 'text/plain');
$('sample-context').onclick = () => { if (proposal?.context) memory.showContext(proposal.context); };
async function checkAIConnection() {
  try {
    const response = await fetch('/api/story', { cache: 'no-store' });
    if (!response.ok) throw new Error('AI connection could not be checked.');
    const config = await response.json();
    if (typeof config.configured !== 'boolean' || typeof config.model !== 'string') throw new Error('Invalid AI configuration response.');
    aiConnection = config;
    $('ai-connection').textContent = config.configured ? `OpenAI is configured · ${config.model}. Ready to write — no account, access code or personal API key needed.` : `Setup needed: ${Array.isArray(config.setupErrors) && config.setupErrors.length ? config.setupErrors.join(' ') : 'The demo owner needs to add OPENAI_API_KEY on the server.'} The owner must update Vercel and redeploy. Visitors do not need to enter any credentials.`;
  } catch { aiConnection = null; $('ai-connection').textContent = 'AI connection unavailable. Check the server, then choose Check connection.'; }
  updateControls();
}
$('ai-reconnect').onclick = checkAIConnection;
function revealAIField(field) {
  $('ai-writing').open = true;
  field.focus({ preventScroll: true });
  field.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
}
$('continue-ai').onclick = () => {
  if ($('continue-ai').disabled) return;
  $('ai-mode').value = 'continue'; updateControls();
  if (!aiConnection?.configured) { revealAIField($('ai-connection')); return; }
  $('ai-workspace-heading').focus({ preventScroll: true });
  $('ai-workspace').scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  $('ai-generate').click();
};
$('ai-mode').onchange = updateControls;
$('ai-generate').onclick = async () => {
  if ($('ai-generate').disabled) return;
  if (proposal?.text.trim() && !['complete', 'applied'].includes(proposal.status) && !confirm('Replace the previous proposal? Export its text first if you need a separate copy.')) return;
  let operation, durableRunId = null, startedAt = performance.now(), firstTextMs = null, finalError = null;
  try {
    if (editor.workspace.aiRuns.length >= MAX_AI_RUNS) throw new Error('AI run history is full. Export a backup and start a new project.');
    const mode = $('ai-mode').value, paragraphId = mode === 'rewrite' ? $('ai-passage').value : null;
    const passage = editor.project.paragraphs.find(p => p.id === paragraphId)?.text || '';
    const instructions = $('ai-instructions').value.trim();
    const plan = mode === 'continue' ? planContinuation(editor.project, canvas.getPosition()) : null;
    captureSteering(editor.branch.steering, { ...editor.project, paragraphs: plan?.paragraphs || editor.project.paragraphs });
    if (plan && !plan.atEnd) {
      // Validate the exact remapping transaction before creating a real branch.
      const preview = new BranchEditor(editor.workspace);
      preview.continueAt(canvas.getPosition());
      captureSteering(preview.branch.steering, preview.project);
    }
    const draft = (plan?.paragraphs || editor.project.paragraphs).map(p => p.text).join('\n\n');
    if (draft.length > 40000) throw new Error('This request is too large: choose an earlier cursor or use a draft of up to 40,000 characters.');
    if (!(draft.trim() || instructions) || (mode === 'rewrite' && (!passage.trim() || !instructions))) throw new Error('Provide an opening or premise. At the beginning, add your premise in Directions and references. For a rewrite, select a non-empty passage and describe your changes.');
    const previous = proposal?.ai?.cursor;
    const retryCursor = plan?.atEnd && previous?.joinParagraphId && previous.joinParagraphId === plan.paragraphs.at(-1)?.id &&
      proposal.projectId === editor.project.id && proposal.branchId === editor.project.branchId && proposal.ai.baseRevisionId === editor.project.revision ? previous : null;
    const cursor = retryCursor || plan?.cursor;
    if (plan && !plan.atEnd) canvas.prepare();
    const context = memory.prepare();
    if (context.status !== 'ready') throw new Error('The memory context is blocked. Increase its budget or resolve locked facts before generation.');
    operation = generation.begin(context);
    const capturedSteering = captureSteering(editor.branch.steering, operation.draft);
    const body = { steering: wireSteering(capturedSteering), mode, draft: operation.draft.paragraphs.map(p => p.text).join('\n\n'), context: context.prompt, instructions, passage };
    if (body.draft.length > 40000 || body.context.length > 20000) throw new Error('This request is too large: use a draft of up to 40,000 characters and a smaller memory context budget.');
    if (!(body.draft.trim() || instructions) || (mode === 'rewrite' && (!passage.trim() || !instructions))) throw new Error('Provide an opening or premise. For a rewrite, select a non-empty passage and describe your changes.');
    proposal = { id: operation.id, projectId: operation.projectId, branchId: operation.branchId, text: '', status: 'running', context, ai: { mode, paragraphId, baseRevisionId: operation.revision, model: aiConnection.model, instructions, steering: capturedSteering } };
    if (cursor) proposal.ai.cursor = cursor;
    editor.addAIRun(newAIRun({ id: operation.id, branchId: operation.branchId, baseRevisionId: operation.revision, model: aiConnection.model, request: body, steering: capturedSteering, context, cursor: cursor || null, paragraphId }));
    durableRunId = operation.id;
    aiAbort = new AbortController(); running = true; clearError(); renderProposal(); changed();
    $('run-status').textContent = plan && !plan.atEnd ? 'OpenAI is writing from the cursor on a new branch. The original ending is preserved.' : 'OpenAI is writing. Your saved prose is unchanged.';
    if (!await persist()) throw new Error('Save the current draft successfully before sending it to OpenAI.');
    let chunks = 0;
    for await (const event of streamStory(body, aiAbort.signal)) {
      if (operation.status !== 'running') break;
      if (event.type === 'start') {
        proposal.ai.model = event.model;
        if (event.configuration) editor.updateAIRun(durableRunId, { configuration: event.configuration });
        changed(); await persist();
      } else if (event.type === 'receipt') {
        editor.updateAIRun(durableRunId, { receipt: event.receipt, output: proposal.text, firstTextMs }); aiHistory.render(); changed(); await persist();
      } else {
        if (firstTextMs === null) firstTextMs = Math.round(performance.now() - startedAt);
        operation.text += event.text; proposal.text = operation.text; renderProposal();
        if (++chunks % 8 === 0) { editor.updateAIRun(durableRunId, { output: proposal.text, firstTextMs }); changed(); await persist(); }
      }
    }
    const p = editor.project;
    const same = operation.status === 'running' && p.id === operation.projectId && p.branchId === operation.branchId && p.revision === operation.revision && editor.epoch === operation.epoch;
    proposal.status = same ? 'ready' : operation.status === 'canceled' ? 'canceled' : 'stale';
    operation.status = proposal.status;
    $('run-status').textContent = same ? 'AI proposal ready. Choose Review AI text in editor, then Save changes to accept it.' : 'Draft changed or generation stopped. Output is kept separately and was not applied.';
  } catch (error) {
    finalError = error.name === 'AbortError' ? 'Request stopped. Final provider usage may be unavailable.' : error.message.slice(0, 1000);
    if (proposal?.ai && operation && proposal.id === operation.id) { proposal.status = aiAbort?.signal.aborted ? 'canceled' : 'failed'; operation.status = proposal.status; }
    if (error.name !== 'AbortError') showError(error);
    $('run-status').textContent = 'AI output was not applied. Partial text, if any, is kept separately.';
  } finally {
    if (durableRunId) {
      try { editor.updateAIRun(durableRunId, { status: proposal.status, output: proposal.text, error: finalError, endedAt: new Date().toISOString(), elapsedMs: Math.round(performance.now() - startedAt), firstTextMs }); }
      catch (error) { showError(error); }
    }
    running = false; aiAbort = null; renderProposal(); aiHistory?.render(); changed(); await persist();
  }
};
$('ai-apply').onclick = () => {
  if ($('ai-apply').disabled) return;
  try {
    const join = proposal.ai.cursor?.joinParagraphId, target = join || proposal.ai.paragraphId;
    if (join && editor.project.paragraphs.at(-1)?.id !== join) throw new Error('The cursor passage changed. Generate a fresh continuation.');
    const prefix = join ? editor.project.paragraphs.at(-1).text : '';
    const text = join ? joinContinuation(prefix, proposal.text) : proposal.text;
    if (text.length > 20000) throw new Error('The joined passage exceeds 20,000 characters. Export the proposal text or continue from a paragraph boundary.');
    if (proposal.ai.mode === 'continue' && !join && !(editor.project.paragraphs.length === 1 && !editor.project.paragraphs[0].text.trim())) editor.append('');
    const paragraph = target ? editor.project.paragraphs.find(p => p.id === target) : editor.project.paragraphs.at(-1);
    if (!paragraph) throw new Error('The selected passage is no longer available. Generate again.');
    proposal.status = 'applied'; beginEdit(paragraph); working.text = text; if (proposal.ai.steering) working.steering = structuredClone(proposal.ai.steering); if (editor.workspace.aiRuns.some(r => r.id === proposal.id)) working.runId = proposal.id; render(); changed(); focusEdit();
    $('run-status').textContent = 'Review and edit the AI text. Save changes accepts it; Cancel edit keeps the saved passage unchanged.';
  } catch (error) { showError(error); }
};
addEventListener('beforeunload', event => { if (dirty) { event.preventDefault(); event.returnValue = ''; } });
addEventListener('keydown', event => {
  if (switchingStory) return;
  if (!(event.ctrlKey || event.metaKey)) return;
  if (event.key.toLowerCase() === 's' && writable) { event.preventDefault(); if (applyEdit()) persist(); }
  const textEditing = ['INPUT', 'TEXTAREA'].includes(event.target.tagName) && !event.target.readOnly;
  if (event.key.toLowerCase() === 'z' && !working && !textEditing && event.target.tagName !== 'SELECT') {
    event.preventDefault(); (event.shiftKey ? $('redo') : $('undo')).click();
  }
});
async function openEditor(hasLock) {
  writable = hasLock;
  let restored;
  try {
    db = await openStorage(); restored = await loadSession(db);
    if (restored?.editor && !(restored.editor instanceof BranchEditor)) restored.editor = BranchEditor.fromLegacy(restored.editor);
  }
  catch (error) {
    db?.close(); db = null; restored = null;
    showError(new Error(`Could not restore browser storage: ${error.message} Saving is disabled to protect existing data. Export new work before closing.`));
  }
  editor = restored?.editor || new BranchEditor();
  working = restored?.working || null; proposal = restored?.proposal || null;
  generation = new Generation(editor);
  explorer = createExplorer({ getEditor: () => editor, canMutate: () => writable && !working,
    onMutation: () => { render(); changed(); $('run-status').textContent = running ? 'Path changed. Running output remains owned by its original branch.' : 'Branch history updated.'; }, onError: showError });
  memory = createMemoryUI({ onBusyChange: updateControls, getAIConfig: () => aiConnection, getEditor: () => editor, canMutate: () => writable && !working, onMutation: () => { render(); changed(); }, onError: showError });
  review = createReviewUI({ getEditor: () => editor, canMutate: () => writable && !working, onMutation: () => { render(); changed(); }, onStateChange: changed, persist, onError: showError, download });
  aiHistory = createAIHistoryUI({ getEditor: () => editor, download });
  steering = createSteeringUI({ getEditor: () => editor, canMutate: () => writable && !working && !switchingStory, onMutation: () => { render(); changed(); }, onError: showError });
  canvas = createCanvas({ getEditor: () => editor, canWrite: () => writable && !working && !running,
    onMutation: () => { render(); changed(); }, onBeginWriting: () => beginEdit(editor.project.paragraphs.at(-1)),
    onBeginAI: () => { $('ai-mode').value = 'continue'; $('ai-writing').open = true; updateControls(); $('ai-instructions').focus(); }, onError: showError });
  render();
  createNavigation();
  checkAIConnection();
  if (!hasLock && db) { try { await refreshStories(); } catch (error) { showError(error); } }
  if (!hasLock) {
    $('save-status').textContent = 'Read-only — another tab is editing';
    showError(new Error('Another StoryFlow tab owns this draft, or editing locks are unavailable. Close the editing tab and reload to edit here.'));
    return;
  }
  if (proposal && !['complete', 'applied'].includes(proposal.status)) $('run-status').textContent = proposal.ai ? 'Recovered AI proposal. Only ready proposals can be reviewed in the editor; interrupted output remains separate.' : 'Recovered sample. Review it before adding to your draft.';
  if (working) $('run-status').textContent = 'Recovered an unapplied paragraph edit. Save or cancel it to continue.';
  if (db) { changed(); await persist(); }
  else $('save-status').textContent = 'Storage unavailable — export a backup';
}
async function start() {
  const url = new URL(location.href);
  if (url.searchParams.get('storyflow-readonly-refresh') === '1') {
    url.searchParams.delete('storyflow-readonly-refresh');
    history.replaceState(null, '', url);
    return openEditor(false);
  }
  if (!navigator.locks) return openEditor(false);
  await navigator.locks.request('storyflow-active-editor', { ifAvailable: true }, async lock => {
    await openEditor(!!lock);
    if (lock) await new Promise(resolve => addEventListener('pagehide', resolve, { once: true }));
  });
}
addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
start().catch(showError);
