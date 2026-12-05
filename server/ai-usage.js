// Standard short-context list prices checked against the linked official table.
const rates = { 'gpt-6.2-sol': [2, .10, 10, 2.5, 5], 'gpt-6.2-astra': [8, .40, 40, 10, 20], 'gpt-6.1-sol': [2, .10, 10, 2.5, 5] };
const token = v => Number.isSafeInteger(v) && v >= 0 && v <= 100_000_000 ? v : null;
export function usageReceipt({ model, responseId = null, finishReason = null, usage, durationMs, firstTextMs, pricingModel = model, serviceTier = 'default' }) {
  let normalized = usage ? { inputTokens: token(usage.inputTokens), outputTokens: token(usage.outputTokens), totalTokens: token(usage.totalTokens),
    cachedInputTokens: token(usage.inputTokenDetails?.cacheReadTokens), reasoningTokens: token(usage.outputTokenDetails?.reasoningTokens), cacheWriteTokens: token(usage.inputTokenDetails?.cacheWriteTokens), cacheWrite30mTokens: token(usage.raw?.input_tokens_details?.cache_write_tokens_details?.ttl_30m_tokens), cacheWrite12hTokens: token(usage.raw?.input_tokens_details?.cache_write_tokens_details?.ttl_12h_tokens) } : null;
  if (normalized && ((normalized.inputTokens !== null && normalized.cachedInputTokens !== null && normalized.cachedInputTokens > normalized.inputTokens) || (normalized.outputTokens !== null && normalized.reasoningTokens !== null && normalized.reasoningTokens > normalized.outputTokens) || (normalized.inputTokens !== null && normalized.outputTokens !== null && normalized.totalTokens !== null && normalized.totalTokens !== normalized.inputTokens + normalized.outputTokens))) normalized = null;
  if (normalized && normalized.inputTokens !== null && ((normalized.cacheWriteTokens || 0) > normalized.inputTokens || (normalized.cachedInputTokens !== null && normalized.cachedInputTokens + (normalized.cacheWriteTokens || 0) > normalized.inputTokens))) normalized = null;
  if (normalized && normalized.cacheWriteTokens !== null && normalized.cacheWrite30mTokens !== null && normalized.cacheWrite12hTokens !== null && normalized.cacheWrite30mTokens + normalized.cacheWrite12hTokens !== normalized.cacheWriteTokens) normalized = null;
  const price = Object.hasOwn(rates, pricingModel) ? rates[pricingModel] : null; let cost = null;
  const writes = normalized?.cacheWriteTokens || 0;
  const writeDetailsKnown = !writes ? !(normalized?.cacheWrite30mTokens > 0 || normalized?.cacheWrite12hTokens > 0) : normalized.cacheWrite30mTokens !== null && normalized.cacheWrite12hTokens !== null && normalized.cacheWrite30mTokens + normalized.cacheWrite12hTokens === writes;
  if (price && normalized && [normalized.inputTokens, normalized.outputTokens, normalized.cachedInputTokens].every(n => n !== null) && normalized.inputTokens <= 272000 && writeDetailsKnown && normalized.cachedInputTokens + writes <= normalized.inputTokens && ['default', 'standard'].includes(serviceTier)) {
    const [inputPerMillion, cachedPerMillion, outputPerMillion, cacheWrite30mPerMillion, cacheWrite12hPerMillion] = price;
    cost = { usd: ((normalized.inputTokens - normalized.cachedInputTokens - writes) * inputPerMillion + (normalized.cacheWrite30mTokens || 0) * cacheWrite30mPerMillion + (normalized.cacheWrite12hTokens || 0) * cacheWrite12hPerMillion + normalized.cachedInputTokens * cachedPerMillion + normalized.outputTokens * outputPerMillion) / 1e6,
      inputPerMillion, cachedPerMillion, outputPerMillion, cacheWrite30mPerMillion, cacheWrite12hPerMillion, model: pricingModel, source: 'https://developers.openai.com/api/docs/pricing', checkedAt: '2026-12-05', basis: 'standard-list-price' };
  }
  return { model, responseId, finishReason, usage: normalized, durationMs, firstTextMs, cost };
}
