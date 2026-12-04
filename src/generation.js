import { validateContext } from './memory.js';

const normalizeProse = text => text.toLocaleLowerCase('en').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export class Generation {
  constructor(editor) { this.editor = editor; this.operation = null; }
  begin(context = null) {
    if (context) {
      validateContext(context, this.editor.workspace, this.editor.project.branchId);
      if (context.status !== 'ready' || context.baseRevisionId !== this.editor.project.revision) throw new Error('Context is blocked or out of date. Prepare it again before generation.');
    }
    this.cancel();
    const p = this.editor.project;
    return this.operation = { id: crypto.randomUUID(), projectId: p.id, branchId: p.branchId,
      revision: p.revision, epoch: this.editor.epoch, status: 'running', text: '', context: structuredClone(context), draft: structuredClone(p) };
  }
  cancel() { if (this.operation?.status === 'running') this.operation.status = 'canceled'; }
  finish(operation) {
    const p = this.editor.project;
    if (operation !== this.operation || operation.status !== 'running') return false;
    if (p.id !== operation.projectId || p.branchId !== operation.branchId ||
        p.revision !== operation.revision || this.editor.epoch !== operation.epoch) {
      operation.status = 'stale'; return false;
    }
    if (!operation.text.trim()) { operation.status = 'failed'; return false; }
    if (p.paragraphs.some(paragraph => normalizeProse(paragraph.text) === normalizeProse(operation.text))) {
      operation.status = 'failed'; throw new Error('This output repeats an existing passage. Nothing was added to your story.');
    }
    this.editor.append(operation.text, 'offline', operation.id, operation.context);
    operation.status = 'complete'; return true;
  }
}

export function offlineSample(context = null, draft = null) {
  const prose = draft ? draft.paragraphs.map(p => p.text).join('\n') : (context?.included || []).map(f => f.claim).join('\n');
  if (!prose.trim()) throw new Error('Write an opening passage first. Offline samples cannot turn instructions into a story; a live AI provider is not connected.');
  // Demo prose uses a fixed role, never guessed names from the writer or earlier samples.
  const name = '{actor}';
  const candidates = [
    `${name} paused at the threshold. Beyond it, footsteps stopped just as suddenly. Someone on the other side was waiting for the first word.`,
    `${name} unfolded the note a second time. Between the ordinary lines was a mark that had not been there before. Leaving now would mean never learning who had put it there.`,
    `A faint knock interrupted the silence. ${name} set the unfinished work aside and listened. The knock came again, more urgently this time.`,
    `${name} chose the narrow path. Behind the next turn stood an empty chair and a cup still warm enough to steam. Whoever had been waiting could not have gone far.`,
    `The door opened before ${name} could reach it. A stranger stepped back to make room, offering neither a greeting nor an explanation. On the table lay a familiar photograph.`,
    `${name} stopped halfway through the sentence. Saying the rest would change what everyone in the room believed. For a moment, even the clock seemed too loud.`,
    `By morning, the message had disappeared. ${name} searched the place where it had been left, finding only a torn corner caught beneath a loose board. There was still one word to read.`,
    `${name} placed the sealed envelope on the table. Nobody reached for it. Outside, a departing engine gave them a reason to hurry, but opening it meant accepting what came next.`
  ];
  const existing = normalizeProse(prose);
  // Match the invariant parts so older Mara/Beyond/name variants also count as used.
  const template = candidates.find(candidate => !candidate.split('{actor}').filter(Boolean).every(part => existing.includes(normalizeProse(part))));
  const text = template?.replaceAll('{actor}', 'The traveler');
  if (!text) throw new Error('All local sample templates have been used in this draft. Continue writing manually. A live AI provider is needed for open-ended generation.');
  return text;
}

export async function* offlineContinuation(context = null, draft = null) {
  const text = offlineSample(context, draft);
  for (const word of text.split(' ')) {
    await new Promise(resolve => setTimeout(resolve, 65));
    yield word + ' ';
  }
}
