import { validateAIRequest, buildAIPrompt, PROMPT_VERSION } from './ai-prompt.js';
import { validateSteering, wireSteering } from './steering.js';
import { validateContextRecord } from './memory.js';
export const MAX_AI_RUNS = 500;
export function interruptAIRuns(workspace) {
  for (const run of workspace.aiRuns) if (run.status === 'running') {
    run.status = 'interrupted'; run.endedAt = new Date(Math.max(Date.now(), Date.parse(run.startedAt))).toISOString();
  }
}
export const shape = (v, keys) => v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v, k));
const str = (v, max, required = false) => typeof v === 'string' && v.length <= max && (!required || v.trim().length > 0);
const id = v => str(v, 120, true);
const count = v => Number.isSafeInteger(v) && v >= 0 && v <= 100_000_000;
const nullable = (v, check) => v === null || check(v);
const date = v => str(v, 30, true) && Number.isFinite(Date.parse(v));
const bad = () => { throw new Error('Invalid AI generation history or usage receipt.'); };
export function validateConfiguration(v) {
  if (!shape(v, ['promptVersion', 'maxOutputTokens', 'reasoningEffort', 'store', 'serviceTier', 'model', 'maxRetries', 'timeoutMs']) || !str(v.promptVersion, 100, true) || !id(v.model) || v.maxRetries !== 0 || v.timeoutMs !== 45000 || v.maxOutputTokens !== 2000 || ![null, 'low'].includes(v.reasoningEffort) || v.store !== false || v.serviceTier !== 'default') bad();
}
export function validateReceipt(v) {
  if (!shape(v, ['model', 'responseId', 'finishReason', 'usage', 'durationMs', 'firstTextMs', 'cost']) || !id(v.model) || !nullable(v.responseId, id) || !nullable(v.finishReason, x => str(x, 100, true)) || !count(v.durationMs) || !nullable(v.firstTextMs, count) || (v.firstTextMs !== null && v.firstTextMs > v.durationMs)) bad();
  if (v.usage !== null) {
    const u = v.usage;
    if (!shape(u, ['inputTokens', 'outputTokens', 'totalTokens', 'cachedInputTokens', 'reasoningTokens', 'cacheWriteTokens', 'cacheWrite30mTokens', 'cacheWrite12hTokens']) || !Object.values(u).every(x => nullable(x, count)) ||
        (u.inputTokens !== null && u.cachedInputTokens !== null && u.cachedInputTokens > u.inputTokens) || (u.outputTokens !== null && u.reasoningTokens !== null && u.reasoningTokens > u.outputTokens) ||
        (u.inputTokens !== null && ((u.cacheWriteTokens || 0) > u.inputTokens || (u.cachedInputTokens !== null && u.cachedInputTokens + (u.cacheWriteTokens || 0) > u.inputTokens))) || (u.cacheWriteTokens !== null && u.cacheWrite30mTokens !== null && u.cacheWrite12hTokens !== null && u.cacheWrite30mTokens + u.cacheWrite12hTokens !== u.cacheWriteTokens) ||
        (u.inputTokens !== null && u.outputTokens !== null && u.totalTokens !== null && u.totalTokens !== u.inputTokens + u.outputTokens)) bad();
  }
  if (v.cost !== null) {
    const c = v.cost, u = v.usage;
    if (!shape(c, ['usd', 'inputPerMillion', 'cachedPerMillion', 'outputPerMillion', 'source', 'checkedAt', 'basis', 'model', 'cacheWrite30mPerMillion', 'cacheWrite12hPerMillion']) || ![c.usd, c.inputPerMillion, c.cachedPerMillion, c.outputPerMillion, c.cacheWrite30mPerMillion, c.cacheWrite12hPerMillion].every(n => Number.isFinite(n) && n >= 0 && n < 1_000_000) ||
        !id(c.model) || c.source !== 'https://developers.openai.com/api/docs/pricing' || !/^\d{4}-\d{2}-\d{2}$/.test(c.checkedAt) || c.basis !== 'standard-list-price' || !u || [u.inputTokens, u.outputTokens, u.cachedInputTokens].some(n => n === null) || u.cachedInputTokens + (u.cacheWriteTokens || 0) > u.inputTokens || ((u.cacheWriteTokens || 0) > 0 && (u.cacheWrite30mTokens === null || u.cacheWrite12hTokens === null || u.cacheWrite30mTokens + u.cacheWrite12hTokens !== u.cacheWriteTokens)) || (!(u.cacheWriteTokens > 0) && (u.cacheWrite30mTokens > 0 || u.cacheWrite12hTokens > 0)) ||
        Math.abs(c.usd - ((u.inputTokens - u.cachedInputTokens - (u.cacheWriteTokens || 0)) * c.inputPerMillion + (u.cacheWrite30mTokens || 0) * c.cacheWrite30mPerMillion + (u.cacheWrite12hTokens || 0) * c.cacheWrite12hPerMillion + u.cachedInputTokens * c.cachedPerMillion + u.outputTokens * c.outputPerMillion) / 1e6) > 1e-10) bad();
  }
  return structuredClone(v);
}
export function newAIRun({ id, branchId, baseRevisionId, model, request, steering, context, cursor = null, paragraphId = null }) {
  return { id, branchId, baseRevisionId, provider: 'openai', model, paragraphId, startedAt: new Date().toISOString(), endedAt: null, status: 'running', request: structuredClone(request),
    prompt: { version: PROMPT_VERSION, ...buildAIPrompt(request) }, steering: structuredClone(steering), context: structuredClone(context), cursor: structuredClone(cursor),
    configuration: null, output: '', error: null, receipt: null, elapsedMs: null, firstTextMs: null, acceptedRevisionIds: [] };
}
export function validateAIRun(r, workspace = null) {
  if (!shape(r, ['id', 'branchId', 'baseRevisionId', 'provider', 'model', 'paragraphId', 'startedAt', 'endedAt', 'status', 'request', 'prompt', 'steering', 'context', 'cursor', 'configuration', 'output', 'error', 'receipt', 'elapsedMs', 'firstTextMs', 'acceptedRevisionIds']) ||
      r.provider !== 'openai' || ![r.id, r.branchId, r.baseRevisionId].every(v => id(v) && v.length <= 100) || !id(r.model) || !date(r.startedAt) || !nullable(r.endedAt, date) || !['running', 'ready', 'failed', 'canceled', 'stale', 'interrupted'].includes(r.status) ||
      (r.status === 'running') !== (r.endedAt === null) || (r.endedAt !== null && Date.parse(r.endedAt) < Date.parse(r.startedAt)) || !str(r.output, 20000) || !nullable(r.error, x => str(x, 1000)) || !nullable(r.elapsedMs, count) || !nullable(r.firstTextMs, count) ||
      !Array.isArray(r.acceptedRevisionIds) || r.acceptedRevisionIds.length > 50 || new Set(r.acceptedRevisionIds).size !== r.acceptedRevisionIds.length || !r.acceptedRevisionIds.every(id)) bad();
  validateAIRequest(r.request);
  if (!shape(r.request, ['mode', 'draft', 'context', 'instructions', 'passage', 'steering']) || !shape(r.prompt, ['version', 'system', 'prompt']) || !str(r.prompt.version, 100, true) || !str(r.prompt.system, 10000, true) || !str(r.prompt.prompt, 256000, true)) bad();
  if (r.request.mode === 'continue' ? r.paragraphId !== null : !id(r.paragraphId)) bad();
  if (r.prompt.version === PROMPT_VERSION && JSON.stringify({ system: r.prompt.system, prompt: r.prompt.prompt }) !== JSON.stringify(buildAIPrompt(r.request))) bad();
  validateSteering(r.steering, workspace?.paragraphVersions);
  if (JSON.stringify(wireSteering(r.steering)) !== JSON.stringify(r.request.steering)) bad();
  if (r.context !== null) { validateContextRecord(r.context); if (r.context.prompt !== r.request.context) bad(); }
  if (r.cursor !== null && (!shape(r.cursor, ['branchId', 'revisionId', 'wordIndex', 'wordCount', 'joinParagraphId']) || ![r.cursor.branchId, r.cursor.revisionId].every(id) || !count(r.cursor.wordIndex) || !count(r.cursor.wordCount) || r.cursor.wordIndex > r.cursor.wordCount || !nullable(r.cursor.joinParagraphId, id) || r.request.mode !== 'continue')) bad();
  if (r.configuration !== null) { validateConfiguration(r.configuration); if (r.configuration.promptVersion !== r.prompt.version) bad(); }
  if (r.receipt !== null) validateReceipt(r.receipt);
  if (r.status === 'ready' && !r.output.trim()) bad();
  if (r.acceptedRevisionIds.length && r.status !== 'ready') bad();
  if (workspace) {
    const branch = workspace.branches.find(b => b.id === r.branchId), base = workspace.revisions.find(v => v.id === r.baseRevisionId);
    if (!branch || !base || (base.branchId !== branch.id && base.id !== branch.forkRevisionId)) bad();
    const prose = base.paragraphVersionIds.map(id => workspace.paragraphVersions.find(p => p.id === id));
    if (prose.some(p => !p) || r.request.draft !== prose.map(p => p.text).join('\n\n') || (r.request.mode === 'rewrite' && !prose.some(p => p.paragraphId === r.paragraphId && p.text === r.request.passage))) bad();
    if (r.steering.anchors.some(a => a.status !== 'active' || !base.paragraphVersionIds.includes(a.versionId))) bad();
    if (r.context && (r.context.projectId !== workspace.id || r.context.branchId !== r.branchId || r.context.baseRevisionId !== r.baseRevisionId)) bad();
    if (r.acceptedRevisionIds.some(id => { const rev = workspace.revisions.find(v => v.id === id); return !rev || rev.branchId !== r.branchId || rev.generation?.provider !== 'openai' || rev.generation.runId !== r.id || JSON.stringify(rev.steering) !== JSON.stringify(r.steering); })) bad();
  }
  return structuredClone(r);
}
export function usageSummary(run) {
  const u = run.receipt?.usage, show = n => n === null || n === undefined ? 'unavailable' : n.toLocaleString();
  const cost = run.receipt?.cost;
  return `OpenAI ${run.receipt?.model || run.configuration?.model || run.model} · Input ${show(u?.inputTokens)} · cached ${show(u?.cachedInputTokens)} · cache writes ${show(u?.cacheWriteTokens)} · output ${show(u?.outputTokens)} · reasoning ${show(u?.reasoningTokens)} · total ${show(u?.totalTokens)} tokens. ${cost ? `Calculated cost $${cost.usd.toFixed(6)} USD (Standard list price, ${cost.checkedAt}; not an invoice).` : 'Cost unavailable.'} Server time ${show(run.receipt?.durationMs)} ms · first text ${show(run.receipt?.firstTextMs)} ms · browser elapsed ${show(run.elapsedMs)} ms.`;
}
