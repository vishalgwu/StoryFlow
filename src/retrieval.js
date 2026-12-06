// Local BM25-style lexical retrieval plus optional weighted cosine fusion.
const stops = new Set('the a an and or of to in on at for is was were are be it this that with by from she he they'.split(' '));
export const terms = text => (text.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter(w => w.length > 1 && !stops.has(w));
export function rankMemory(facts, query, semantic = null) {
  const documents = facts.map(f => terms(`${f.claim} ${f.entities.join(' ')}`)), words = [...new Set(terms(query))];
  const average = documents.reduce((n, d) => n + d.length, 0) / (documents.length || 1) || 1;
  const frequency = new Map(), counts = documents.map(document => {
    const tf = new Map(); for (const word of document) tf.set(word, (tf.get(word) || 0) + 1);
    for (const word of tf.keys()) frequency.set(word, (frequency.get(word) || 0) + 1); return tf;
  });
  const lexical = facts.map((fact, i) => {
    let score = 0;
    for (const word of words) {
      const tf = counts[i].get(word) || 0, df = frequency.get(word) || 0;
      score += Math.log(1 + (facts.length - df + .5) / (df + .5)) * tf * 2.2 / (tf + 1.2 * (.25 + .75 * documents[i].length / average));
    }
    const entity = fact.entities.some(name => query.toLowerCase().includes(name.toLowerCase()));
    return { fact, lexical: score + (entity ? 5 : 0), entity };
  }).sort((a, b) => b.lexical - a.lexical || a.fact.id.localeCompare(b.fact.id));
  const dense = semantic ? new Map(semantic.rankings.map((r, i) => [r.id, { score: r.score, rank: i + 1 }])) : null;
  const maximum = lexical[0]?.lexical || 1;
  return lexical.map(item => ({ ...item, score: dense ? .8 * Math.max(0, dense.get(item.fact.id).score) + .2 * item.lexical / maximum : item.lexical,
    reason: dense ? `Hybrid BM25 + ${semantic.model}; cosine ${dense.get(item.fact.id).score.toFixed(3)}.` : item.entity ? 'Relevant entity and BM25 term weighting.' : item.lexical ? 'BM25 term weighting.' : 'Approved background fact.' }));
}
export const cosine = (a, b) => {
  if (!Array.isArray(a) || !Array.isArray(b) || !a.length || a.length !== b.length || ![...a, ...b].every(Number.isFinite)) throw new Error('Invalid embedding response.');
  let dot = 0, aa = 0, bb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; aa += a[i] ** 2; bb += b[i] ** 2; }
  if (!aa || !bb) throw new Error('Invalid zero embedding.');
  return Math.max(-1, Math.min(1, dot / Math.sqrt(aa * bb)));
};
export function validateSemanticResult(result, items) {
  const keys = ['model', 'query', 'rankings', 'inputTokens', 'durationMs', 'estimatedCostUsd', 'pricingCheckedAt', 'inputPerMillion', 'pricingSource'];
  if (!result || Object.keys(result).length !== keys.length || !keys.every(k => Object.hasOwn(result, k)) || result.model !== 'text-embedding-3-small' || typeof result.query !== 'string' || !result.query.trim() || result.query.length > 500 || !Array.isArray(result.rankings) || result.rankings.length !== items.length ||
      !(result.inputTokens === null || Number.isSafeInteger(result.inputTokens) && result.inputTokens >= 0 && result.inputTokens <= 300000) || !Number.isSafeInteger(result.durationMs) || result.durationMs < 0 || result.durationMs > 100000 || !/^\d{4}-\d{2}-\d{2}$/.test(result.pricingCheckedAt) || result.pricingSource !== 'https://developers.openai.com/api/docs/models/text-embedding-3-small' || !Number.isFinite(result.inputPerMillion) || result.inputPerMillion <= 0 || result.inputPerMillion > 100 ||
      (result.inputTokens === null ? result.estimatedCostUsd !== null : !Number.isFinite(result.estimatedCostUsd) || Math.abs(result.estimatedCostUsd - result.inputTokens * result.inputPerMillion / 1e6) > 1e-12)) throw new Error('Invalid semantic lookup receipt.');
  const ids = new Set(items.map(i => i.id));
  for (let i = 0; i < result.rankings.length; i++) {
    const r = result.rankings[i];
    if (!r || Object.keys(r).length !== 2 || !ids.delete(r.id) || !Number.isFinite(r.score) || r.score < -1 || r.score > 1 || i && result.rankings[i - 1].score < r.score) throw new Error('Invalid semantic ranking.');
  }
  return structuredClone(result);
}
