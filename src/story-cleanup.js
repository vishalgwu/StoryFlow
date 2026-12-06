// Recovery checkpoints can contain another story after an import or New story.
export const sessionStoryId = record => record?.workspace?.id || record?.project?.id || (record?.schemaVersion === 1 ? record.id : null);
export function referencedStoryIds(record) {
  return [...new Set([sessionStoryId(record), record?.importBackup?.workspace?.id,
    record?.proposal?.projectId, record?.proposal?.context?.projectId,
    ...(record?.undo || []).map(p => p.id), ...(record?.redo || []).map(p => p.id)].filter(Boolean))];
}
export function cleanDeletedStories(record, deleted) {
  if (deleted.has(sessionStoryId(record))) return null;
  const safe = structuredClone(record);
  if (deleted.has(safe?.importBackup?.workspace?.id)) safe.importBackup = null;
  if (deleted.has(safe?.proposal?.projectId) || deleted.has(safe?.proposal?.context?.projectId)) safe.proposal = null;
  for (const key of ['undo', 'redo']) if (Array.isArray(safe?.[key])) safe[key] = safe[key].filter(p => !deleted.has(p.id));
  return safe;
}
