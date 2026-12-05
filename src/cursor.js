// Cursor offsets use the same UTF-16 character positions as textarea selections.
export function storyWords(project) {
  return project.paragraphs.flatMap(paragraph => [...paragraph.text.matchAll(/\S+/gu)].map(match => ({
    paragraphId: paragraph.id, start: match.index, end: match.index + match[0].length, text: match[0]
  })));
}
export function cursorPrefix(project, position) {
  if (!position || position.projectId !== project.id || position.branchId !== project.branchId || position.baseRevisionId !== project.revision) throw new Error('The story changed. Choose the writing cursor again.');
  const words = storyWords(project);
  if (!Number.isSafeInteger(position.wordIndex) || position.wordIndex < 0 || position.wordIndex > words.length) throw new Error('Choose a valid word boundary.');
  if (position.wordIndex === words.length) return { paragraphs: structuredClone(project.paragraphs), atEnd: true };
  if (position.wordIndex === 0) return { paragraphs: [], atEnd: false };
  const word = words[position.wordIndex - 1], index = project.paragraphs.findIndex(p => p.id === word.paragraphId);
  return { paragraphs: project.paragraphs.slice(0, index + 1).map((p, i) => ({ ...p, text: i === index ? p.text.slice(0, word.end) : p.text })), atEnd: false };
}

export function planContinuation(project, position) {
  const prefix = cursorPrefix(project, position), last = prefix.paragraphs.at(-1);
  const original = last && project.paragraphs.find(p => p.id === last.id);
  return { ...prefix, cursor: {
    branchId: project.branchId, revisionId: project.revision, wordIndex: position.wordIndex,
    wordCount: storyWords(project).length,
    joinParagraphId: !prefix.atEnd && last && original.text.slice(last.text.length).trim() ? last.id : null
  } };
}

export function joinContinuation(prefix, output) {
  const text = output.trimStart();
  if (!text) return prefix;
  if (!prefix) return text;
  const separator = /\s$/u.test(prefix) || ',.;:!?…)]}'.includes(text[0]) ? '' : ' ';
  return prefix + separator + text;
}
