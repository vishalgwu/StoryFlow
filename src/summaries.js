const copy = v => structuredClone(v);
const id = () => crypto.randomUUID();
const fail = message => { throw new Error(`Memory summary: ${message}`); };
const shape = (v, keys) => v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v, k));
const str = (v, max) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;
const ancestors = (w, revisionId) => { const revisions = new Map(w.revisions.map(r => [r.id, r])), result = new Set(); while (revisionId !== null) { if (result.has(revisionId) || !revisions.has(revisionId)) fail('invalid ancestry.'); result.add(revisionId); revisionId = revisions.get(revisionId).parentId; } return result; };
const textFor = facts => facts.map(f => `- ${f.claim}`).join('\n');
export function visibleSummaries(w, branchId = w.activeBranchId) {
  return w.branches.find(b => b.id === branchId).summaryIds.map(id => copy(w.memorySummaries.find(s => s.id === id)));
}
export function summaryState(w, summary, branchId = w.activeBranchId) {
  const branch = w.branches.find(b => b.id === branchId), head = w.revisions.find(r => r.id === branch.headRevisionId);
  const stale = summary.factIds.some(id => {
    const fact = w.memoryFacts.find(f => f.id === id);
    return !fact || !branch.memoryFactIds.includes(id) || fact.status !== 'accepted' || fact.kind !== 'fact' || !head.paragraphVersionIds.includes(fact.evidence.paragraphVersionId);
  });
  return { stale, reason: stale ? 'Source facts or their evidence changed. Build and approve a fresh recap.' : 'All approved source facts and passage versions are unchanged.' };
}
export function createSummary(w, { factIds, narrativeTime = 0, viewpoint = '', title = 'Approved memory recap' }) {
  const branch = w.branches.find(b => b.id === w.activeBranchId);
  if (branch.summaryIds.length >= 50 || w.memorySummaries.length >= 200) fail('summary history is full; export a backup before starting a new project.');
  if (!Array.isArray(factIds) || factIds.length < 2 || factIds.length > 20 || new Set(factIds).size !== factIds.length) fail('select 2–20 approved facts for a recap.');
  const facts = factIds.map(id => w.memoryFacts.find(f => f.id === id));
  if (facts.some(f => !f || !branch.memoryFactIds.includes(f.id) || f.status !== 'accepted' || f.kind !== 'fact' || f.locked || narrativeTime < f.validFrom || f.validUntil !== null && narrativeTime > f.validUntil ||
      (viewpoint ? !f.knowledge.some(k => k.character.toLowerCase() === viewpoint.toLowerCase() && k.state === 'knows') : !f.readerKnows))) fail('use eligible, unlocked, approved facts for this time/viewpoint.');
  const summaryId = id(), summary = { id: summaryId, rootId: summaryId, previousId: null, scopeBranchId: branch.id, createdAtRevisionId: branch.headRevisionId, sourceRevisionId: branch.headRevisionId,
    title, text: textFor(facts), factIds: [...factIds], narrativeTime, viewpoint, status: 'pending' };
  if (summaryState(w, summary).stale) fail('source evidence is stale.');
  w.memorySummaries.push(summary); branch.summaryIds.push(summary.id); return summary.id;
}
export function decideSummary(w, summaryId, status) {
  const branch = w.branches.find(b => b.id === w.activeBranchId), previous = w.memorySummaries.find(s => s.id === summaryId);
  if (!previous || !branch.summaryIds.includes(summaryId) || !['accepted', 'dismissed'].includes(status)) fail('select a recap on this branch.');
  if (status === 'accepted' && summaryState(w, previous).stale) fail('source facts changed; build a fresh recap.');
  if (previous.status === status) return previous.id;
  if (w.memorySummaries.length >= 200) fail('summary history is full.');
  const summary = { ...copy(previous), id: id(), previousId: previous.id, scopeBranchId: branch.id, createdAtRevisionId: branch.headRevisionId, status };
  w.memorySummaries.push(summary); branch.summaryIds = branch.summaryIds.map(id => id === summaryId ? summary.id : id); return summary.id;
}
export function inheritedSummaryIds(w, revisionId) {
  const allowed = ancestors(w, revisionId), records = new Map(w.memorySummaries.map(s => [s.id, s]));
  return visibleSummaries(w).flatMap(s => { while (s && !allowed.has(s.createdAtRevisionId)) s = records.get(s.previousId); return s ? [s.id] : []; });
}
export function summaryBlock(w, s) {
  return `\nAPPROVED EXTRACTIVE RECAP ${s.id} (time ${s.narrativeTime}; viewpoint ${s.viewpoint || 'reader'}):\n` + s.factIds.map(id => {
    const f = w.memoryFacts.find(f => f.id === id); return `${f.claim} [source ${f.evidence.paragraphVersionId}:${f.evidence.start}-${f.evidence.end}]`;
  }).join('\n') + '\n';
}
export function eligibleSummaries(w, options, facts) {
  const ids = new Set(facts.filter(f => !f.locked).map(f => f.id));
  return visibleSummaries(w).filter(s => s.status === 'accepted' && !summaryState(w, s).stale && s.narrativeTime === options.narrativeTime && s.viewpoint.toLowerCase() === options.viewpoint.toLowerCase() && s.factIds.every(id => ids.has(id)));
}
export function validateSummaries(w) {
  if (!Array.isArray(w.memorySummaries) || w.memorySummaries.length > 200) fail('invalid record count.');
  if (!w.memorySummaries.length) {
    if (w.branches.some(b => !Array.isArray(b.summaryIds) || b.summaryIds.length)) fail('invalid empty recap index.');
    return;
  }
  const records = new Map(), facts = new Map(w.memoryFacts.map(f => [f.id, f]));
  for (const s of w.memorySummaries) {
    if (!shape(s, ['id', 'rootId', 'previousId', 'scopeBranchId', 'createdAtRevisionId', 'sourceRevisionId', 'title', 'text', 'factIds', 'narrativeTime', 'viewpoint', 'status']) || ![s.id, s.rootId, s.scopeBranchId, s.createdAtRevisionId, s.sourceRevisionId].every(v => str(v, 100)) || records.has(s.id) ||
        !w.branches.some(b => b.id === s.scopeBranchId) || !str(s.title, 120) || !str(s.text, 3000) || !Array.isArray(s.factIds) || s.factIds.length < 2 || s.factIds.length > 20 || new Set(s.factIds).size !== s.factIds.length ||
        !Number.isSafeInteger(s.narrativeTime) || s.narrativeTime < 0 || s.narrativeTime > 1000000 || typeof s.viewpoint !== 'string' || s.viewpoint.length > 80 || !['pending', 'accepted', 'dismissed'].includes(s.status)) fail('invalid recap record.');
    const source = w.revisions.find(r => r.id === s.sourceRevisionId), past = ancestors(w, s.sourceRevisionId);
    const allowedFacts = new Set();
    const owner = w.branches.find(b => b.id === s.scopeBranchId);
    for (const id of owner.memoryFactIds) { let fact = facts.get(id); while (fact && !allowedFacts.has(fact.id)) { allowedFacts.add(fact.id); fact = facts.get(fact.previousId); } }
    if (s.factIds.some(id => !allowedFacts.has(id))) fail('recap facts are outside its branch decisions.');
    if (!ancestors(w, s.createdAtRevisionId).has(s.sourceRevisionId) || !source || s.factIds.some(id => { const f = facts.get(id); return !f || f.status !== 'accepted' || f.kind !== 'fact' || f.locked || !past.has(f.createdAtRevisionId) || !source.paragraphVersionIds.includes(f.evidence.paragraphVersionId) || s.narrativeTime < f.validFrom || f.validUntil !== null && s.narrativeTime > f.validUntil || (s.viewpoint ? !f.knowledge.some(k => k.character.toLowerCase() === s.viewpoint.toLowerCase() && k.state === 'knows') : !f.readerKnows); }) || s.text !== textFor(s.factIds.map(id => facts.get(id)))) fail('recap must be an exact extract of eligible immutable facts.');
    records.set(s.id, s);
  }
  for (const s of records.values()) {
    const previous = records.get(s.previousId);
    if (s.previousId === null ? s.rootId !== s.id : !previous || previous.rootId !== s.rootId || previous.text !== s.text || JSON.stringify(previous.factIds) !== JSON.stringify(s.factIds) || previous.sourceRevisionId !== s.sourceRevisionId || previous.narrativeTime !== s.narrativeTime || previous.viewpoint !== s.viewpoint) fail('invalid recap decision history.');
    let cursor = s; const seen = new Set(); while (cursor) { if (seen.has(cursor.id)) fail('cyclic recap history.'); seen.add(cursor.id); cursor = records.get(cursor.previousId); }
  }
  const reachable = new Set();
  for (const b of w.branches) {
    if (!Array.isArray(b.summaryIds) || b.summaryIds.length > 50 || new Set(b.summaryIds).size !== b.summaryIds.length) fail('invalid branch recap index.');
    const past = ancestors(w, b.headRevisionId), roots = new Set(), branchIds = new Set(); let owner = b;
    while (owner) { branchIds.add(owner.id); owner = w.branches.find(p => p.id === owner.parentBranchId); }
    for (const id of b.summaryIds) {
      let s = records.get(id); if (!s || roots.has(s.rootId) || !past.has(s.createdAtRevisionId) || !branchIds.has(s.scopeBranchId)) fail('recap is outside branch ancestry.'); roots.add(s.rootId);
      while (s) { if (!past.has(s.createdAtRevisionId) || !branchIds.has(s.scopeBranchId)) fail('invalid recap ancestor.'); reachable.add(s.id); s = records.get(s.previousId); }
    }
  }
  if (reachable.size !== records.size) fail('unreachable recap history.');
}
