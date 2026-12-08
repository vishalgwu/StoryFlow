import { storyWords } from './cursor.js';
const $ = id => document.getElementById(id);
export function createCanvas({ getEditor, canWrite, onMutation, onBeginWriting, onBeginAI, onError }) {
  let scope = '', index = 0, words = [], spans = [], dragging = null, moved = false, animation = 0, paintedIndex = -1, markedIndex = -1, geometry = null, menuFocus = 0;
  const cursor = $('story-cursor');
  const track = $('story-track'), host = $('paragraphs');
  const dropTarget = document.createElement('span'); dropTarget.id = 'cursor-drop-target'; dropTarget.hidden = true; dropTarget.setAttribute('aria-hidden', 'true'); track.append(dropTarget);
  const setText = (id, text) => { if ($(id).textContent !== text) $(id).textContent = text; };
  const position = () => { const p = getEditor().project; return { projectId: p.id, branchId: p.branchId, baseRevisionId: p.revision, wordIndex: index }; };
  function paint(reposition = true) {
    if (paintedIndex !== index) {
      // Only repaint the words crossed since the last frame. Keep the existing
      // inline handle space fixed until release so dragging never reflows prose.
      const from = paintedIndex < 0 ? 0 : Math.min(paintedIndex, index), to = paintedIndex < 0 ? spans.length : Math.max(paintedIndex, index);
      for (let i = from; i < to; i++) spans[i]?.classList.toggle('future-word', i >= index);
      paintedIndex = index;
    }
    if (!(dragging && moved) && markedIndex !== index) {
      if (markedIndex > 0) spans[markedIndex - 1]?.classList.remove('cursor-word');
      if (markedIndex === 0) spans[0]?.classList.remove('cursor-start-word');
      if (index > 0) spans[index - 1]?.classList.add('cursor-word');
      else spans[0]?.classList.add('cursor-start-word');
      markedIndex = index; geometry = null;
    }
    if (reposition && !dragging) {
      const host = $('paragraphs').getBoundingClientRect(), target = spans[Math.max(0, index - 1)];
      const rects = target ? [...target.getClientRects()] : [], rect = rects.at(index ? -1 : 0);
      const top = rect ? rect.top - host.top - 8 : 0;
      const left = rect ? (index ? rect.right - host.left - 44 : rect.left - host.left) : -44;
      cursor.style.transform = `translate3d(${left}px, ${top}px, 0)`;
    }
    cursor.hidden = !!document.querySelector('#paragraphs textarea:not([readonly])');
    const atEnd = index === words.length;
    const label = `Story cursor: after word ${index} of ${words.length}${atEnd ? ', at the end' : ''}`;
    if (cursor.getAttribute('aria-label') !== label) cursor.setAttribute('aria-label', label);
    setText('cursor-position', atEnd ? 'At the end · keep writing' : index ? `After “${words[index - 1].text}” · word ${index} / ${words.length}` : 'At the beginning');
    $('cursor-end').hidden = atEnd;
    setText('cursor-hint', dragging && moved ? 'Release to place the cursor · Esc cancels' : atEnd ? 'Drag ⊕ to a word · arrow keys move it · click to write' : 'Writing here creates a new branch. Your original ending stays saved.');
    $('cursor-write').disabled = !canWrite(); cursor.disabled = !canWrite();
    $('cursor-submit').disabled = !canWrite();
    $('cursor-ai').disabled = !canWrite();
    const aiTarget = $('ai-mode').value === 'rewrite' ? 'Rewriting uses the selected passage; it does not move or branch at the circle.' :
      atEnd ? 'OpenAI will continue at the end. No alternative branch is created.' :
      `OpenAI will continue ${index ? `after word ${index} of ${words.length}` : 'from the beginning'} on a new branch. The original ending stays saved.`;
    if ($('ai-cursor-target').textContent !== aiTarget) $('ai-cursor-target').textContent = aiTarget;
  }
  function choose(value, reveal = false) {
    index = Math.max(0, Math.min(words.length, value)); paint();
    if (reveal) (spans[Math.max(0, index - 1)] || cursor).scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }
  function close() { $('cursor-composer').hidden = true; cursor.focus({ preventScroll: true }); }
  function open(pointer = false) {
    if (!canWrite()) return;
    $('cursor-composer').hidden = false;
    clearTimeout(menuFocus);
    // Keep the handle under the pointer for a second click. Keyboard activation
    // focuses immediately; pointer activation reveals the menu immediately too.
    if (pointer) menuFocus = setTimeout(() => { if (!$('cursor-composer').hidden) $('cursor-submit').focus(); }, 300);
    else $('cursor-submit').focus();
  }
  function prepare(writing = null) {
    if (!canWrite()) throw new Error('Save or cancel the active passage edit before using the story cursor.');
    const branched = getEditor().continueAt(position(), writing);
    $('cursor-composer').hidden = true;
    onMutation();
    $('cursor-feedback').textContent = branched ? 'New path created. The original ending is preserved in Branches.' : 'Your next passage is saved.';
    return branched;
  }
  cursor.onclick = event => { if (!moved || event.detail === 0) open(event.detail > 0); };
  cursor.ondblclick = () => { clearTimeout(menuFocus); $('cursor-composer').hidden = true; choose(words.length, true); };
  cursor.onkeydown = event => {
    if (dragging && ['Escape', 'Enter', ' ', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) {
      event.preventDefault(); if (event.key === 'Escape') endDrag({ pointerId: dragging.id }, true); return;
    }
    const commands = { ArrowLeft: index - 1, ArrowUp: index - 1, ArrowRight: index + 1, ArrowDown: index + 1, Home: 0, End: words.length };
    if (event.key in commands) { event.preventDefault(); choose(commands[event.key], true); }
    if (event.key === 'Escape') { event.preventDefault(); close(); choose(words.length); }
  };
  $('cursor-end').onclick = () => { choose(words.length, true); cursor.focus({ preventScroll: true }); };
  const startWriting = () => {
    if (!canWrite()) return;
    try { const branched = getEditor().continueAt(position(), ''); $('cursor-composer').hidden = true; onBeginWriting();
      $('cursor-feedback').textContent = branched ? 'New path created. The original ending is preserved in Branches.' : 'Write your next passage, then Save changes.';
    } catch (error) { onError(error); }
  };
  $('cursor-write').onclick = startWriting;
  $('cursor-close').onclick = close;
  $('cursor-submit').onclick = startWriting;
  $('cursor-ai').onclick = () => { if (canWrite()) { $('cursor-composer').hidden = true; onBeginAI(); } };
  $('cursor-composer').onkeydown = event => { if (event.key === 'Escape') { event.preventDefault(); close(); } };
  $('paragraphs').addEventListener('click', event => {
    const word = event.target.closest('.story-word');
    if (!word || !canWrite() || window.getSelection()?.toString()) return;
    choose(Number(word.dataset.word) + 1);
  });
  function nearest(x, y) {
    // A native caret hit avoids scanning a whole chapter on every drag frame.
    const caret = document.caretPositionFromPoint?.(x, y);
    const fallback = !caret && document.caretRangeFromPoint?.(x, y);
    const node = caret?.offsetNode || fallback?.startContainer;
    const word = (node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement)?.closest('.story-word');
    if (word && spans[Number(word.dataset.word)] === word) {
      const range = document.createRange(); range.selectNodeContents(word);
      const rect = [...range.getClientRects()].find(r => y >= r.top && y <= r.bottom);
      if (rect && x >= rect.left && x <= rect.right) return Number(word.dataset.word) + (x < rect.left + rect.width / 2 ? 0 : 1);
    }
    // Cache document-space line geometry once for whitespace/margin hits.
    // Scrolling does not invalidate it, and row lookup is logarithmic.
    if (!geometry) {
      const rows = new Map(), range = document.createRange();
      for (let i = 0; i < spans.length; i++) {
        range.selectNodeContents(spans[i]);
        for (const rect of range.getClientRects()) {
          const top = rect.top + scrollY, key = top.toFixed(2);
          if (!rows.has(key)) rows.set(key, { top, bottom: rect.bottom + scrollY, rects: [] });
          rows.get(key).rects.push({ left: rect.left + scrollX, right: rect.right + scrollX, index: i });
        }
      }
      geometry = [...rows.values()].sort((a, b) => a.top - b.top);
    }
    const px = x + scrollX, py = y + scrollY;
    let low = 0, high = geometry.length;
    while (low < high) { const mid = (low + high) >>> 1; if (geometry[mid].top < py) low = mid + 1; else high = mid; }
    let best = index, distance = Infinity;
    for (let i = Math.max(0, low - 2); i < Math.min(geometry.length, low + 2); i++) {
      const row = geometry[i], dy = Math.max(row.top - py, 0, py - row.bottom);
      for (const rect of row.rects) {
        const delta = Math.max(rect.left - px, 0, px - rect.right) ** 2 + dy ** 2 * 4;
        if (delta < distance) { distance = delta; best = rect.index + (px < (rect.left + rect.right) / 2 ? 0 : 1); }
      }
    }
    return best;
  }
  function dragBounds() {
    const rect = host.getBoundingClientRect();
    return { left: rect.left + scrollX, top: rect.top + scrollY,
      edgeTop: Math.max(64, document.querySelector('.studio-nav').getBoundingClientRect().bottom + 20),
      edgeBottom: innerHeight - (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--dock-clearance')) || 140),
      minScroll: Math.min(scrollY, Math.max(0, rect.top + scrollY - 90)),
      maxScroll: Math.max(scrollY, rect.bottom + scrollY - innerHeight + 180) };
  }
  function dragFrame(time) {
    animation = 0;
    const d = dragging; if (!d || !moved) return;
    const elapsed = d.time ? Math.min(32, time - d.time) : 16; d.time = time;
    const bounds = d.bounds || (d.bounds = dragBounds());
    const edge = d.y < bounds.edgeTop ? -Math.min(1, (bounds.edgeTop - d.y) / 80) : d.y > bounds.edgeBottom ? Math.min(1, (d.y - bounds.edgeBottom) / 80) : 0;
    const nextScroll = Math.max(bounds.minScroll, Math.min(bounds.maxScroll, scrollY + Math.sign(edge) * edge ** 2 * 850 * elapsed / 1000));
    const beforeScroll = scrollY;
    if (edge && Math.abs(nextScroll - scrollY) > .1) window.scrollBy({ top: nextScroll - scrollY, behavior: 'instant' });
    if (d.lastX !== d.x || d.lastY !== d.y || d.lastScroll !== scrollY) {
      index = nearest(d.x, d.y); paint(false);
      const target = spans[Math.max(0, index - 1)];
      if (target) {
        const range = document.createRange(); range.selectNodeContents(target);
        const rect = [...range.getClientRects()].at(index ? -1 : 0);
        if (rect) {
          dropTarget.hidden = false;
          dropTarget.style.transform = `translate3d(${(index ? rect.right : rect.left) + scrollX - bounds.left}px, ${rect.top + scrollY - bounds.top}px, 0)`;
          dropTarget.style.height = `${rect.height}px`;
        }
      }
      // The handle follows the actual grip point; only the insertion marker snaps.
      cursor.style.transform = `translate3d(${d.x - d.grabX + scrollX - bounds.left}px, ${d.y - d.grabY + scrollY - bounds.top}px, 0)`;
      d.lastX = d.x; d.lastY = d.y; d.lastScroll = scrollY;
    }
    if (edge && scrollY !== beforeScroll) animation = requestAnimationFrame(dragFrame);
  }
  function scheduleDrag() { if (!animation) animation = requestAnimationFrame(dragFrame); }
  function endDrag(event, canceled = false) {
    if (!dragging || event.pointerId !== dragging.id) return;
    if (event.type === 'pointerup') { dragging.x = event.clientX; dragging.y = event.clientY; }
    if (moved && !canceled) index = nearest(dragging.x, dragging.y);
    const original = dragging.original; dragging = null; cancelAnimationFrame(animation); animation = 0; geometry = null;
    if (canceled) moved = true;
    cursor.classList.remove('dragging', 'pressed'); track.classList.remove('cursor-drag-active'); dropTarget.hidden = true;
    if (canceled) choose(original); else paint();
    if (cursor.hasPointerCapture(event.pointerId)) cursor.releasePointerCapture(event.pointerId);
    // The next pointerdown resets moved. Keyboard activation remains available.
  }
  cursor.onpointerdown = event => {
    if (dragging || event.button !== 0 || !canWrite()) return;
    clearTimeout(menuFocus);
    event.preventDefault(); cursor.focus({ preventScroll: true });
    window.scrollTo({ left: scrollX, top: scrollY, behavior: 'instant' });
    cursor.classList.add('pressed');
    const rect = cursor.getBoundingClientRect(), bounds = dragBounds();
    dragging = { id: event.pointerId, x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY, grabX: event.clientX - rect.left, grabY: event.clientY - rect.top, original: index, bounds };
    geometry = null; moved = false;
    cursor.style.transform = `translate3d(${rect.left + scrollX - bounds.left}px, ${rect.top + scrollY - bounds.top}px, 0)`;
    cursor.setPointerCapture(event.pointerId);
  };
  cursor.onpointermove = event => {
    if (!dragging || event.pointerId !== dragging.id) return;
    dragging.x = event.clientX; dragging.y = event.clientY;
    if (Math.hypot(event.clientX - dragging.startX, event.clientY - dragging.startY) > 4) { moved = true; cursor.classList.add('dragging'); track.classList.add('cursor-drag-active'); scheduleDrag(); }
  };
  cursor.onpointerup = event => endDrag(event);
  cursor.onpointercancel = event => endDrag(event, true);
  cursor.onlostpointercapture = event => endDrag(event, true);
  addEventListener('scroll', () => { if (dragging && moved) { dragging.bounds = null; scheduleDrag(); } }, { passive: true });
  addEventListener('resize', () => { geometry = null; if (dragging) { dragging.bounds = null; dragging.lastX = null; scheduleDrag(); } else paint(); });
  function render() {
    if (dragging) endDrag({ pointerId: dragging.id }, true);
    const project = getEditor().project, nextScope = `${project.id}:${project.branchId}:${project.revision}`;
    words = storyWords(project);
    if (scope !== nextScope) { scope = nextScope; index = words.length; $('cursor-composer').hidden = true; }
    let count = 0;
    for (const prose of document.querySelectorAll('.canvas-prose')) {
      prose.replaceChildren();
      const paragraph = project.paragraphs.find(p => p.id === prose.dataset.paragraphId);
      let offset = 0;
      const anchors = getEditor().branch.steering.anchors.filter(a => a.status === "active" && a.paragraphId === paragraph.id);
      for (const part of paragraph.text.split(/(\s+)/u)) {
        if (!part || /^\s+$/u.test(part)) { prose.append(document.createTextNode(part)); offset += part.length; continue; }
        const span = document.createElement('span'); span.className = 'story-word'; span.dataset.word = count++; span.textContent = part;
        const matches = anchors.filter(a => a.start < offset + part.length && a.end > offset);
        if (matches.length) { span.classList.add('anchored-word'); span.dataset.weight = Math.max(...matches.map(a => a.weight)); if (matches.some(a => a.pinned)) span.classList.add('pinned-word'); }
        offset += part.length; prose.append(span);
      }
    }
    spans = [...document.querySelectorAll('.story-word')]; paintedIndex = -1; markedIndex = -1; geometry = null; paint();
  }
  return { render, updateControls: () => paint(false), prepare, getPosition: position, atEnd: () => index === words.length };
}
