import { usageReceipt } from './ai-usage.js';
import { validateAIRequest, buildAIPrompt, PROMPT_VERSION } from '../src/ai-prompt.js';
import { validateWireSteering } from '../src/steering.js';
import { createHash, timingSafeEqual } from 'node:crypto';
import { once } from 'node:events';
import { streamText } from 'ai';
import { createOpenAI } from '@ai-sdk/openai';

export const DEFAULT_MODEL = 'gpt-6.2-sol';
const digest = value => createHash('sha256').update(value).digest();
const json = (res, status, body) => res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(body));
export { validateAIRequest, buildAIPrompt } from '../src/ai-prompt.js';
export function validateGeneratedText(body, output) {
  for (const anchor of validateWireSteering(body.steering, body.draft).anchors) {
    if (body.mode === 'rewrite' && anchor.pinned && body.passage.includes(anchor.quote) && !output.includes(anchor.quote)) { const error = new Error('AI changed a pinned phrase. The proposal was not applied. Adjust the directions or unpin the phrase and retry.'); error.code = 'PIN_CHANGED'; throw error; }
  }
  const normalize = text => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const candidate = normalize(output);
  const repeats = body.mode === 'rewrite' ? candidate === normalize(body.passage) :
    body.draft.split(/[.!?…]+(?:\s+|$)/u).map(normalize).filter(sentence => sentence.length >= 40).some(sentence => candidate.includes(sentence));
  if (!candidate || repeats) { const error = new Error('AI repeated saved prose or returned no changes. Change your directions and try again.'); error.code = 'REPEATED_PROSE'; throw error; }
}
export function createStoryHandler({ env = process.env, stream = streamText, provider = createOpenAI, now = Date.now, monotonic = () => performance.now() } = {}) {
  let active = false, nextAllowed = 0;
  return async function storyHandler(req, res) {
    const model = env.OPENAI_MODEL?.trim() || DEFAULT_MODEL;
    const setupErrors = [];
    if (!env.OPENAI_API_KEY?.trim()) setupErrors.push('OPENAI_API_KEY is missing or empty.');
    if ((env.STORYFLOW_ACCESS_CODE?.length || 0) < 24 || env.STORYFLOW_ACCESS_CODE.length > 512) setupErrors.push('STORYFLOW_ACCESS_CODE must contain 24–512 characters.');
    const configured = setupErrors.length === 0;
    if (req.method === 'GET') return json(res, 200, { configured, model, maxOutputTokens: 2000, setupErrors });
    if (req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return json(res, 405, { error: 'Method not allowed.' }); }
    if (!configured) return json(res, 503, { error: 'AI is not configured. Set OPENAI_API_KEY and STORYFLOW_ACCESS_CODE (at least 24 characters) on the server, then redeploy.' });
    const expected = env.STORYFLOW_ACCESS_CODE;
    const supplied = req.headers.authorization?.replace(/^Bearer /, '') || '';
    if (supplied.length > 512 || !timingSafeEqual(digest(supplied), digest(expected))) return json(res, 401, { error: 'Enter the private studio access code. Never enter your OpenAI API key here.' });
    try {
      if (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) return json(res, 403, { error: 'Open the studio on its own domain before generating.' });
    } catch { return json(res, 403, { error: 'Invalid request origin.' }); }
    if (!req.headers['content-type']?.startsWith('application/json')) return json(res, 415, { error: 'Send JSON.' });
    let body;
    try {
      if (Number(req.headers['content-length'] || 0) > 256000) return json(res, 413, { error: 'Story request is too large.' });
      if (req.body !== undefined) {
        if (Buffer.byteLength(typeof req.body === 'string' ? req.body : JSON.stringify(req.body)) > 256000) return json(res, 413, { error: 'Story request is too large.' });
        body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
      } else {
        const chunks = []; let bytes = 0;
        for await (const chunk of req) { bytes += chunk.length; if (bytes > 256000) return json(res, 413, { error: 'Story request is too large.' }); chunks.push(chunk); }
        body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      }
      validateAIRequest(body);
    } catch (error) { return json(res, 400, { error: error instanceof SyntaxError ? 'Invalid JSON.' : error.message }); }
    if (active || now() < nextAllowed) return json(res, 429, { error: 'Wait a few seconds before another AI request.' });
    active = true; nextAllowed = now() + 10000;
    const startedAt = monotonic();
    let firstTextMs = null, usage = null, finishReason = null, responseId = null, actualModel = model, serviceTier = 'default', receiptSent = false;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 45000);
    const disconnected = () => { if (!res.writableEnded) controller.abort(); };
    res.on('close', disconnected);
    const send = async event => { if (!res.write(JSON.stringify(event) + '\n')) await once(res, 'drain', { signal: controller.signal }); };
    const sendReceipt = async () => {
      if (receiptSent || !res.headersSent || res.destroyed) return;
      receiptSent = true;
      await send({ type: 'receipt', receipt: usageReceipt({ model: actualModel, responseId, finishReason, usage, durationMs: Math.max(0, Math.round(monotonic() - startedAt)), firstTextMs, serviceTier, pricingModel: model }) });
    };
    try {
      const openai = provider({ apiKey: env.OPENAI_API_KEY, baseURL: 'https://api.openai.com/v1' });
      const result = stream({ model: openai(model), ...buildAIPrompt(body), maxOutputTokens: 2000, maxRetries: 0, abortSignal: controller.signal, providerOptions: { openai: { store: false, serviceTier: 'default', ...(/^gpt-(5|6)/.test(model) ? { reasoningEffort: 'low' } : {}) } }, onError: () => {} });
      res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      await send({ type: 'start', model, configuration: { model, maxRetries: 0, timeoutMs: 45000, promptVersion: PROMPT_VERSION, maxOutputTokens: 2000, reasoningEffort: /^gpt-(5|6)/.test(model) ? 'low' : null, store: false, serviceTier: 'default' } });
      let output = '', finished = false;
      for await (const part of result.fullStream) {
        if (part.type === 'error') throw part.error;
        if (part.type === 'abort') throw new Error('aborted');
        if (part.type === 'finish-step') {
          usage = part.usage || usage; responseId = part.response?.id || null; actualModel = part.response?.modelId || model;
          serviceTier = part.providerMetadata?.openai?.serviceTier || 'default';
        }
        if (part.type === 'text-delta') {
          if (part.text && firstTextMs === null) firstTextMs = Math.max(0, Math.round(monotonic() - startedAt));
          output += part.text;
          if (output.length > 20000) throw new Error('output too large');
          await send({ type: 'text', text: part.text });
        }
        if (part.type === 'finish') {
          usage = part.totalUsage || usage; finishReason = part.finishReason;
          if (part.finishReason !== 'stop' || !output.length) throw new Error('incomplete output');
          finished = true;
        }
      }
      if (!finished) throw new Error('interrupted output');
      await sendReceipt();
      validateGeneratedText(body, output);
      await send({ type: 'done' });
    } catch (error) {
      const message = ['REPEATED_PROSE', 'PIN_CHANGED'].includes(error?.code) ? error.message : controller.signal.aborted ? 'AI request stopped or timed out. Partial text was not applied.' :
        error?.statusCode === 429 ? 'OpenAI rejected the request due to credits or rate limits. Check your OpenAI project billing.' :
        error?.statusCode === 401 ? 'OpenAI rejected the server API key. Update OPENAI_API_KEY in Vercel.' :
        'AI could not complete this request. Check the model and API key configuration, or try again. Partial output was not applied.';
      await sendReceipt().catch(() => {});
      if (!res.destroyed) { if (!res.headersSent) json(res, 502, { error: message }); else res.write(JSON.stringify({ type: 'error', error: message }) + '\n'); }
    } finally {
      clearTimeout(timeout); res.off('close', disconnected); active = false;
      if (!res.writableEnded && !res.destroyed) res.end();
    }
  };
}
