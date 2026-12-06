import { visibleSummaries, summaryState } from './summaries.js';
const $ = id => document.getElementById(id);
const node = (tag, text) => { const n = document.createElement(tag); n.textContent = text; return n; };
export function createSummaryUI({ getEditor, canMutate, getOptions, getContext, onMutation, onError, inspectFact }) {
  let stamp = '';
  const safe = action => { if (!canMutate()) return; try { action(); onMutation(); $('memory-status').textContent = 'Recap decision saved. Prepare context again to inspect what will be used.'; $('memory-status').focus(); } catch (error) { onError(error); } };
  $('summary-create').onclick = () => safe(() => {
    const context = getContext(), w = getEditor().workspace;
    const ids = context.included.map(i => i.factId).filter(id => !w.memoryFacts.find(f => f.id === id).locked);
    let length = 0; const factIds = [];
    for (const id of ids.slice(0, 20)) { const fact = w.memoryFacts.find(f => f.id === id); if (length + fact.claim.length + 3 > 3000) break; length += fact.claim.length + 3; factIds.push(id); }
    const { narrativeTime, viewpoint } = getOptions();
    getEditor().createSummary({ factIds, narrativeTime, viewpoint, title: $('summary-title').value.trim() || 'Approved memory recap' });
  });
  function updateControls() {
    $('summary-create').disabled = !canMutate(); $('summary-title').disabled = !canMutate();
    for (const b of $('summary-cards').querySelectorAll('button[data-mutation]')) b.disabled = !canMutate() || b.dataset.stale === 'true';
  }
  function render() {
    const e = getEditor(), w = e.workspace, summaries = visibleSummaries(w), next = JSON.stringify([w.id, e.branch.id, e.branch.headRevisionId, e.branch.memoryFactIds, summaries]);
    if (next !== stamp) {
      const open = new Set([...$('summary-cards').querySelectorAll('details[open]')].map(d => d.dataset.root));
      stamp = next; $('summary-cards').replaceChildren();
      for (const s of summaries) {
        const state = summaryState(w, s), card = node('article', ''); card.className = 'summary-card'; card.dataset.summaryId = s.id;
        card.append(node('h4', s.title), node('p', `${s.status}${state.stale ? ' · stale' : ''} · time ${s.narrativeTime} · viewpoint ${s.viewpoint || 'reader'}. ${state.reason}`));
        const details = node('details', ''); details.dataset.root = s.rootId; details.open = open.has(s.rootId); details.append(node('summary', 'Inspect recap and original sources'), node('pre', s.text));
        for (const id of s.factIds) {
          const fact = w.memoryFacts.find(f => f.id === id), button = node('button', 'Inspect recap source');
          button.onclick = () => inspectFact(fact); const p = node('p', `${fact.evidence.quote} · version ${fact.evidence.paragraphVersionId.slice(0, 8)}`); p.append(button); details.append(p);
        }
        card.append(details);
        for (const [label, status] of [['Approve recap', 'accepted'], ['Dismiss recap', 'dismissed']]) {
          if (s.status === status) continue;
          const button = node('button', label); button.dataset.mutation = 'true'; button.dataset.stale = String(status === 'accepted' && state.stale);
          button.onclick = () => safe(() => getEditor().decideSummary(s.id, status)); card.append(button);
        }
        $('summary-cards').append(card);
      }
      if (!summaries.length) $('summary-cards').append(node('p', 'No recaps yet. Approve at least two eligible, unlocked facts, then prepare context and build a recap.'));
    }
    updateControls();
  }
  return { render, updateControls };
}
