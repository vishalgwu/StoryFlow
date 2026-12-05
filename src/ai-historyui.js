import { usageSummary } from './ai-history.js';
const $ = id => document.getElementById(id);
export function createAIHistoryUI({ getEditor, download }) {
  let scope = '', selected = '', stamp = '';
  $('ai-history-filter').onchange = () => { selected = ''; render(); };
  $('ai-run-select').onchange = () => { selected = $('ai-run-select').value; inspect(); };
  const chosen = () => getEditor().workspace.aiRuns.find(r => r.id === $('ai-run-select').value);
  function inspect() {
    const run = chosen();
    $('ai-run-export').disabled = !run;
    $('ai-run-info').textContent = run ? `${run.status}${run.acceptedRevisionIds.length ? ' · accepted in ' + run.acceptedRevisionIds.map(id => id.slice(0, 8)).join(', ') : ' · not accepted'} · ${new Date(run.startedAt).toLocaleString()}\n${usageSummary(run)}${run.error ? '\n' + run.error : ''}` : 'No AI runs in this view.';
    $('ai-run-output').textContent = run?.output || '';
    $('ai-run-details').textContent = run ? JSON.stringify(run, null, 2) : '';
  }
  $('ai-run-export').onclick = () => { const run = chosen(); if (run) download(JSON.stringify(run, null, 2), `storyflow-ai-run-${run.id}.json`, 'application/json'); };
  function render() {
    const editor = getEditor(), w = editor.workspace;
    if (scope !== w.id) { scope = w.id; selected = ''; stamp = ''; }
    const runs = w.aiRuns.filter(r => $('ai-history-filter').value === 'all' || r.branchId === editor.branch.id);
    const nextStamp = JSON.stringify([w.branches.map(b => [b.id, b.name]), runs.map(r => [r.id, r.status, r.output.length, r.receipt, r.acceptedRevisionIds])]);
    if (nextStamp !== stamp) {
      stamp = nextStamp;
      const previous = selected || $('ai-run-select').value;
      $('ai-run-select').replaceChildren(...[...runs].reverse().map(r => {
        const option = document.createElement('option'); option.value = r.id;
        option.textContent = `${w.branches.find(b => b.id === r.branchId)?.name || 'Branch'} · ${r.request.mode} · ${r.status}${r.acceptedRevisionIds.length ? ' · accepted' : ''} · ${r.id.slice(0, 8)}`;
        return option;
      }));
      if (runs.some(r => r.id === previous)) $('ai-run-select').value = previous;
      else selected = '';
    }
    let cost = 0, unknownCost = 0, input = 0, output = 0, unknownUsage = 0;
    for (const r of runs) {
      if (r.receipt?.cost) cost += r.receipt.cost.usd; else unknownCost++;
      const u = r.receipt?.usage;
      if (u?.inputTokens !== null && u?.inputTokens !== undefined && u?.outputTokens !== null && u?.outputTokens !== undefined) { input += u.inputTokens; output += u.outputTokens; } else unknownUsage++;
    }
    $('ai-history-totals').textContent = `${runs.length} saved runs · reported input ${input.toLocaleString()} / output ${output.toLocaleString()} tokens (${unknownUsage} runs unavailable) · known calculated cost subtotal $${cost.toFixed(6)} USD (${unknownCost} runs unavailable). Unknown costs are excluded, not treated as free.`;
    inspect();
  }
  return { render };
}
