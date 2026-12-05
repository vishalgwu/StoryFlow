import { TONES, PACES, defaultSteering, captureSteering, steeringGuidance, wireSteering } from './steering.js';
const $ = id => document.getElementById(id);
const node = (tag, text) => { const n = document.createElement(tag); n.textContent = text; return n; };
export function createSteeringUI({ getEditor, canMutate, onMutation, onError }) {
  let selection = null, scope = '', stamp = '';
  const currentScope = () => { const p = getEditor().project; return `${p.id}:${p.branchId}:${p.revision}`; };
  const save = action => {
    if (!canMutate()) return;
    try { const settings = getEditor().branch.steering; action(settings); getEditor().setSteering(settings); onMutation(); }
    catch (error) { onError(error); }
  };
  for (const [id, options] of [['steering-tone', TONES], ['steering-pace', PACES]]) {
    $(id).replaceChildren(...Object.entries(options).map(([value, label]) => { const o = node('option', `${value} · ${label}`); o.value = value; return o; }));
    $(id).onchange = () => save(s => { s[id === 'steering-tone' ? 'tone' : 'pace'] = $(id).value; });
  }
  const select = (paragraphId, start, end) => {
    const p = getEditor().project.paragraphs.find(p => p.id === paragraphId);
    if (!p || start === end) return;
    const quote = p.text.slice(start, end);
    if (!quote.trim() || quote.length > 300) { selection = null; $('anchor-selection').textContent = 'Select between 1 and 300 characters.'; updateControls(); return; }
    const editor = getEditor(), head = editor.workspace.revisions.find(r => r.id === editor.branch.headRevisionId);
    const version = editor.workspace.paragraphVersions.find(p => head.paragraphVersionIds.includes(p.id) && p.paragraphId === paragraphId);
    selection = { paragraphId, versionId: version.id, start, end, quote, scope: currentScope() };
    $('anchor-selection').textContent = `Selected: “${quote}”`;
    updateControls();
  };
  document.addEventListener('selectionchange', () => {
    const selected = getSelection();
    if (!selected?.rangeCount || selected.isCollapsed) return;
    const range = selected.getRangeAt(0), root = range.startContainer.parentElement?.closest('.canvas-prose');
    if (!root || !root.contains(range.endContainer)) return;
    const before = range.cloneRange(); before.selectNodeContents(root); before.setEnd(range.startContainer, range.startOffset);
    select(root.dataset.paragraphId, before.toString().length, before.toString().length + range.toString().length);
  });
  const sourceSelection = () => select($('anchor-passage').value, $('anchor-source').selectionStart, $('anchor-source').selectionEnd);
  $('anchor-source').addEventListener('select', sourceSelection);
  $('anchor-source').addEventListener('keyup', sourceSelection);
  $('anchor-source').addEventListener('mouseup', sourceSelection);
  $('anchor-passage').onchange = () => { selection = null; showSource(); updateControls(); };
  function showSource() {
    $('anchor-source').value = getEditor().project.paragraphs.find(p => p.id === $('anchor-passage').value)?.text || '';
    $('anchor-selection').textContent = 'No text selected.';
  }
  $('steer-selection').onclick = () => { $('ai-writing').open = true; $('steering-panel').open = true; $('steering-panel').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'center' }); if (selection) $('anchor-add').focus({ preventScroll: true }); else $('anchor-source').focus({ preventScroll: true }); };
  $('anchor-weight').oninput = () => { $('anchor-weight-value').textContent = `${$('anchor-weight').value} / 5`; };
  const selectedAnchor = () => {
    if (!selection || selection.scope !== currentScope()) throw new Error('Select source text in the current draft first.');
    const { scope: _, ...source } = selection; return source;
  };
  $('anchor-add').onclick = () => save(s => {
    if (s.anchors.length >= 12) throw new Error('Use up to 12 anchors per branch. Remove an anchor before adding another.');
    s.anchors.push({ id: crypto.randomUUID(), ...selectedAnchor(), weight: Number($('anchor-weight').value), pinned: $('anchor-pin').checked, status: 'active' });
  });
  $('steering-reset').onclick = () => save(s => Object.assign(s, defaultSteering()));
  function updateControls() {
    const disabled = !canMutate();
    for (const id of ['steering-tone', 'steering-pace', 'anchor-weight', 'anchor-pin', 'steering-reset', 'steer-selection', 'anchor-passage']) $(id).disabled = disabled;
    $('anchor-add').disabled = disabled || !selection || selection.scope !== currentScope() || getEditor().branch.steering.anchors.length >= 12;
    for (const input of $('anchor-list').querySelectorAll('input,button')) input.disabled = disabled || (input.dataset.action === 'relink' && (!selection || selection.scope !== currentScope()));
  }
  function render() {
    const editor = getEditor(), settings = editor.branch.steering, next = currentScope();
    if (scope !== next) {
      scope = next; selection = null;
      const chosen = $('anchor-passage').value;
      $('anchor-passage').replaceChildren(...editor.project.paragraphs.map((p, i) => { const o = node('option', `Passage ${i + 1}`); o.value = p.id; return o; }));
      if (editor.project.paragraphs.some(p => p.id === chosen)) $('anchor-passage').value = chosen;
      showSource();
    }
    $('steering-tone').value = settings.tone; $('steering-pace').value = settings.pace;
    try { $('steering-prompt').textContent = JSON.stringify(steeringGuidance(wireSteering(captureSteering(settings, editor.project))), null, 2) + '\n\nPreview for the full draft. The selected story cursor is checked again when generating; unavailable unpinned anchors are omitted.'; }
    catch (error) { $('steering-prompt').textContent = `Generation blocked: ${error.message}`; }
    const nextStamp = JSON.stringify(settings);
    if (stamp !== nextStamp) {
      const focus = document.activeElement, focusedId = focus?.closest('[data-anchor-id]')?.dataset.anchorId, action = focus?.dataset.action;
      stamp = nextStamp; $('anchor-list').replaceChildren();
      for (const a of settings.anchors) {
        const card = node('section', ''); card.className = 'anchor-card'; card.dataset.anchorId = a.id;
        card.append(node('blockquote', a.quote), node('p', `${a.status === 'stale' ? 'Needs review · select text and relink' : 'Active reference'}${a.pinned ? ' · pinned' : ''}`));
        const label = node('label', `Weight ${a.weight} / 5 `), weight = node('input', ''); weight.type = 'range'; weight.min = 1; weight.max = 5; weight.value = a.weight; weight.dataset.action = 'weight'; weight.setAttribute('aria-label', `Anchor weight: ${a.quote}`);
        weight.onchange = () => save(s => { s.anchors.find(x => x.id === a.id).weight = Number(weight.value); }); label.append(weight); card.append(label);
        const pinLabel = node('label', ' Pin reference '), pin = node('input', ''); pin.type = 'checkbox'; pin.checked = a.pinned; pin.dataset.action = 'pin'; pin.setAttribute('aria-label', `Pin anchor: ${a.quote}`); pin.onchange = () => save(s => { s.anchors.find(x => x.id === a.id).pinned = pin.checked; }); pinLabel.className = 'pin-label'; pinLabel.prepend(pin); card.append(pinLabel);
        const relink = node('button', 'Relink to selection'); relink.dataset.action = 'relink'; relink.onclick = () => save(s => Object.assign(s.anchors.find(x => x.id === a.id), selectedAnchor(), { status: 'active' }));
        const remove = node('button', 'Remove anchor'); remove.dataset.action = 'remove'; remove.onclick = () => save(s => { s.anchors = s.anchors.filter(x => x.id !== a.id); }); card.append(relink, remove); $('anchor-list').append(card);
      }
      if (focusedId && action) $('anchor-list').querySelector(`[data-anchor-id="${CSS.escape(focusedId)}"] [data-action="${action}"]`)?.focus({ preventScroll: true });
    }
    updateControls();
  }
  return { render, updateControls };
}
