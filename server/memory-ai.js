import { createHash, timingSafeEqual } from 'node:crypto';
import { embedMany } from 'ai';
import { createOpenAI } from '@ai-sdk/openai';
import { cosine } from '../src/retrieval.js';
const model = 'text-embedding-3-small';
const digest = s => createHash('sha256').update(s).digest();
const json = (res, status, value) => res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(value));
export function validateSemanticRequest(body) {
  const shape = (v, keys) => v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v, k));
  if (!shape(body, ['query', 'items']) || typeof body.query !== 'string' || !body.query.trim() || body.query.length > 500 || !Array.isArray(body.items) || !body.items.length || body.items.length > 500 ||
      new Set(body.items.map(i => i?.id)).size !== body.items.length || !body.items.every(i => shape(i, ['id', 'text']) && typeof i.id === 'string' && i.id.length > 0 && i.id.length <= 100 && typeof i.text === 'string' && i.text.trim() && i.text.length <= 2000) ||
      new TextEncoder().encode(body.query + body.items.map(i => i.text).join('')).length > 200000) throw new Error('Semantic lookup needs a query and 1–500 facts (up to 200,000 UTF-8 bytes total).');
  return body;
}
export function createSemanticHandler({ env = process.env, embed = embedMany, provider = createOpenAI, now = Date.now } = {}) {
  let active = false, nextAllowed = 0;
  return async (req, res) => {
    if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return json(res, 405, { error: 'Send a semantic lookup request.' }); }
    if (!env.OPENAI_API_KEY?.trim() || (env.STORYFLOW_ACCESS_CODE?.length || 0) < 24 || env.STORYFLOW_ACCESS_CODE.length > 512) return json(res, 503, { error: 'Configure OPENAI_API_KEY and a 24–512 character STORYFLOW_ACCESS_CODE before semantic lookup.' });
    const access = req.headers.authorization?.replace(/^Bearer /, '') || '';
    if (access.length > 512 || !timingSafeEqual(digest(access), digest(env.STORYFLOW_ACCESS_CODE))) return json(res, 401, { error: 'Enter the private studio code in AI writing, never your OpenAI API key.' });
    try { if (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) return json(res, 403, { error: 'Use the studio’s own domain.' }); }
    catch { return json(res, 403, { error: 'Invalid origin.' }); }
    if (!req.headers['content-type']?.startsWith('application/json')) return json(res, 415, { error: 'Send JSON.' });
    let body;
    try {
      if (Number(req.headers['content-length'] || 0) > 512000) return json(res, 413, { error: 'Semantic request is too large.' });
      if (req.body !== undefined) { if (Buffer.byteLength(typeof req.body === 'string' ? req.body : JSON.stringify(req.body)) > 512000) throw new Error('Semantic request is too large.'); body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body; }
      else { let size = 0; const chunks = []; for await (const chunk of req) { size += chunk.length; if (size > 512000) throw new Error('Semantic request is too large.'); chunks.push(chunk); } body = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
      validateSemanticRequest(body);
    } catch (error) { return json(res, 400, { error: error instanceof SyntaxError ? 'Invalid JSON.' : error.message }); }
    if (active || now() < nextAllowed) return json(res, 429, { error: 'Wait a few seconds before another semantic lookup.' });
    active = true; nextAllowed = now() + 10000;
    const controller = new AbortController(), start = performance.now(), timer = setTimeout(() => controller.abort(), 20000);
    const closed = () => { if (!res.writableEnded) controller.abort(); }; res.on('close', closed);
    try {
      const openai = provider({ apiKey: env.OPENAI_API_KEY, baseURL: 'https://api.openai.com/v1' });
      const result = await embed({ model: openai.embeddingModel(model), values: [body.query, ...body.items.map(i => i.text)], maxRetries: 0, maxParallelCalls: 1, abortSignal: controller.signal, dimensions: 256 });
      if (result.embeddings.length !== body.items.length + 1) throw new Error('Invalid embedding count.');
      const rankings = body.items.map((item, i) => ({ id: item.id, score: cosine(result.embeddings[0], result.embeddings[i + 1]) })).sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
      const inputTokens = Number.isSafeInteger(result.usage?.tokens) && result.usage.tokens >= 0 ? result.usage.tokens : null;
      if (!res.destroyed) json(res, 200, { model, query: body.query, rankings, inputTokens, durationMs: Math.round(performance.now() - start), estimatedCostUsd: inputTokens === null ? null : inputTokens * .02 / 1e6, inputPerMillion: .02, pricingSource: 'https://developers.openai.com/api/docs/models/text-embedding-3-small', pricingCheckedAt: '2026-12-05' });
    } catch { if (!res.destroyed) json(res, 502, { error: controller.signal.aborted ? 'Semantic lookup stopped or timed out; partial billing may be unavailable.' : 'Semantic lookup failed. Check OpenAI access, credits and limits. Local retrieval is still available.' }); }
    finally { clearTimeout(timer); res.off('close', closed); active = false; }
  };
}
