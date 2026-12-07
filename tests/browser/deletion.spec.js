import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
const saved = page => expect(page.locator('#save-status')).toHaveText('Saved in this browser');
async function ready(page) { await page.goto('/'); await saved(page); }
async function records(page) {
  return page.evaluate(async () => {
    const { openStorage } = await import('/src/storage.js'), db = await openStorage();
    return new Promise((resolve, reject) => {
      const result = {}, tx = db.transaction('projects'), request = tx.objectStore('projects').openCursor();
      request.onsuccess = () => { const row = request.result; if (row) { result[row.key] = row.value; row.continue(); } };
      tx.oncomplete = () => { db.close(); resolve(result); }; tx.onerror = () => reject(tx.error);
    });
  });
}
async function newStory(page, title) {
  await page.locator('#new-story').click(); await saved(page);
  await page.locator('#title').fill(title); await saved(page);
  return (await records(page)).active.workspace.id;
}
async function remove(page, id) {
  await page.locator('#story-select').selectOption(id);
  page.once('dialog', dialog => dialog.accept());
  await page.locator('#delete-story').click();
  await page.waitForEvent('load'); await saved(page);
}

test('deletion confirmation names the selected story; cancel preserves data; last deletion creates a clean blank', async ({ page }) => {
  await ready(page); const before = await records(page), id = before.active.workspace.id;
  page.once('dialog', async dialog => { expect(dialog.message()).toContain(id); expect(dialog.message()).toContain('cannot be undone'); await dialog.dismiss(); });
  await page.locator('#delete-story').click(); expect(await records(page)).toEqual(before);
  await remove(page, id);
  const after = await records(page);
  expect(after[`story:${id}`]).toBeUndefined(); expect(after[`deleted:${id}`]).toBe(true);
  expect(after['story-library']).toHaveLength(1); expect(after.active.workspace.id).not.toBe(id);
  expect(after.active.importBackup).toBeNull(); expect(after.active.proposal).toBeNull();
  expect(after.active.workspace.aiRuns).toEqual([]); expect(after.active.workspace.memoryFacts).toEqual([]);
  expect(after.active.workspace.memorySummaries).toEqual([]); expect(after.active.workspace.reviewRuns).toEqual([]);
  await expect(page.getByRole('textbox', { name: 'PASSAGE 1', exact: true })).toHaveValue('');
  await expect(page.locator('#undo')).toBeDisabled();
});

test('inactive deletion scrubs recovery backups and rejects stale saves without touching current prose', async ({ page }) => {
  await ready(page); const original = (await records(page)).active, id = original.workspace.id;
  await page.locator('#new-story').click(); await saved(page);
  const current = (await records(page)).active.workspace.id;
  expect((await records(page)).active.importBackup.workspace.id).toBe(id);
  await remove(page, id); const after = await records(page);
  expect(after.active.workspace.id).toBe(current); expect(after.active.importBackup).toBeNull();
  await expect(page.getByRole('textbox', { name: 'PASSAGE 1', exact: true })).toHaveValue('');
  const error = await page.evaluate(async old => {
    const { openStorage, saveSession } = await import('/src/storage.js'), db = await openStorage();
    try { await saveSession(db, old); return null; } catch (error) { return error.message; } finally { db.close(); }
  }, original);
  expect(error).toContain('was deleted'); expect((await records(page))[`story:${id}`]).toBeUndefined();
});

test('active deletion opens the most recently saved survivor and cleans references in every story', async ({ page }) => {
  await ready(page); const original = (await records(page)).active.workspace.id;
  const second = await newStory(page, 'Second'); const third = await newStory(page, 'Third');
  await remove(page, third); await expect(page.locator('#title')).toHaveValue('Second');
  await remove(page, original); const after = await records(page);
  expect(after.active.workspace.id).toBe(second); expect(after.active.importBackup).toBeNull();
  expect(after[`story:${second}`].importBackup).toBeNull(); expect(after['story-library']).toHaveLength(1);
  await page.reload(); await saved(page);
  // The surviving story keeps its own title-edit history, but cannot restore a deleted story.
  await page.locator('#undo').click(); await saved(page);
  expect((await records(page)).active.workspace.id).toBe(second);
});

test('failed deletion rolls back the story, library, recovery and marker together', async ({ page }) => {
  await ready(page); const before = await records(page), id = before.active.workspace.id;
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function(value, key) {
      if (key === 'story-library' && value.length === 1 && value[0].id !== window.deletionOriginalId) throw new DOMException('Injected deletion failure', 'QuotaExceededError');
      return put.call(this, value, key);
    };
  });
  await page.evaluate(id => { window.deletionOriginalId = id; }, id);
  page.once('dialog', dialog => dialog.accept()); await page.locator('#delete-story').click();
  await expect(page.locator('#error')).toContainText('Injected deletion failure');
  const after = await records(page);
  expect(after[`story:${id}`]).toEqual(before[`story:${id}`]);
  expect(after.active).toEqual(before.active); expect(after[`deleted:${id}`]).toBeUndefined();
  expect(after['story-library'].map(s => s.id)).toEqual([id]);
  await expect(page.locator('#delete-story')).toBeEnabled();
});

test('editing and read-only tabs cannot delete; read-only views refresh after deletion', async ({ page, context }) => {
  await ready(page); const id = (await records(page)).active.workspace.id;
  await page.getByRole('button', { name: 'Edit passage 1', exact: true }).click();
  await expect(page.locator('#delete-story')).toBeDisabled();
  await page.getByRole('button', { name: 'Cancel edit', exact: true }).click(); await saved(page);
  const other = await context.newPage(); await other.goto('/');
  await expect(other.locator('#save-status')).toContainText('Read-only'); await expect(other.locator('#delete-story')).toBeDisabled();
  const reloaded = other.waitForEvent('load'); await remove(page, id); await reloaded;
  await expect(other.locator('#save-status')).toContainText('Read-only');
  await expect(page.locator('#delete-story')).toBeEnabled();
  expect(other.url()).not.toContain('storyflow-readonly-refresh');
  await expect(other.getByRole('textbox', { name: 'PASSAGE 1', exact: true })).toHaveValue('');
  // Repeat with the same viewer alive: the original editor must keep ownership.
  const nextId = (await records(page)).active.workspace.id;
  const refreshedAgain = other.waitForEvent('load'); await remove(page, nextId); await refreshedAgain;
  await expect(other.locator('#save-status')).toContainText('Read-only');
  await expect(other.locator('#delete-story')).toBeDisabled();
  await expect(page.locator('#delete-story')).toBeEnabled();
});

test('only an explicit confirmed backup import restores a deleted story', async ({ page }) => {
  await ready(page); const original = (await records(page)).active.workspace;
  await remove(page, original.id);
  page.once('dialog', dialog => dialog.accept());
  await page.locator('#file').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(original)) });
  await saved(page); await expect(page.locator('#run-status')).toContainText('Project imported');
  const after = await records(page); expect(after.active.workspace.id).toBe(original.id);
  expect(after[`deleted:${original.id}`]).toBeUndefined();
  await page.reload(); await saved(page); expect((await records(page)).active.workspace.id).toBe(original.id);
});

test('cleanup removes foreign proposals and legacy Undo/Redo copies while preserving unrelated history', async ({ page }) => {
  await ready(page);
  const outcome = await page.evaluate(async () => {
    const { openStorage, saveSession, deleteStory } = await import('/src/storage.js');
    const { BranchEditor, createWorkspace } = await import('/src/history.js');
    const { snapshot } = await import('/src/session.js');
    const { createProject } = await import('/src/domain.js');
    const db = await openStorage(), victim = new BranchEditor(), keeper = new BranchEditor(createWorkspace({ blank: true }));
    await saveSession(db, snapshot(victim));
    const legacyVictim = { ...createProject(), id: victim.project.id };
    const legacy = { formatVersion: 1, project: createProject(), undo: [legacyVictim, createProject()], redo: [legacyVictim], working: null, proposal: { id: crypto.randomUUID(), projectId: victim.project.id, branchId: victim.project.branchId, text: 'Deleted proposal text', status: 'complete' } };
    await saveSession(db, legacy); await saveSession(db, snapshot(keeper));
    await deleteStory(db, victim.project.id, { expectedActiveId: keeper.project.id, fallbackSession: snapshot(new BranchEditor(createWorkspace({ blank: true }))) });
    return new Promise((resolve, reject) => {
      const tx = db.transaction('projects'), r = tx.objectStore('projects').get(`story:${legacy.project.id}`);
      r.onsuccess = () => resolve(r.result); tx.onerror = () => reject(tx.error); tx.oncomplete = () => db.close();
    });
  });
  expect(outcome.undo).toHaveLength(1); expect(outcome.redo).toEqual([]); expect(outcome.proposal).toBeNull();
});

test('deletion controls fit mobile and retain accessible names', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 }); await ready(page);
  await expect(page.getByRole('button', { name: 'Delete story', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('deletion removes populated AI, memory, recap, review and branch graphs including import recovery copies', async ({ page }) => {
  await ready(page);
  const workspace = await page.evaluate(async () => {
    const { BranchEditor } = await import('/src/history.js');
    const { newAIRun } = await import('/src/ai-history.js');
    const { defaultSteering, wireSteering } = await import('/src/steering.js');
    const e = new BranchEditor();
    e.edit('Private deletion fixture', [{ id: 'private-one', text: 'Mara lost the private key.' }, { id: 'private-two', text: 'Mara knows the private password.' }]);
    for (const id of e.workspace.revisions.at(-1).paragraphVersionIds) {
      const p = e.workspace.paragraphVersions.find(p => p.id === id);
      e.updateFact(e.proposeFact({ paragraphVersionId: id, start: 0, end: p.text.length, claim: p.text, entities: ['Mara'] }), {}, 'accepted');
    }
    e.decideSummary(e.createSummary(), 'accepted'); e.startReview();
    const steering = defaultSteering();
    const run = newAIRun({ id: crypto.randomUUID(), branchId: e.branch.id, baseRevisionId: e.project.revision, model: 'test-model', request: { mode: 'continue', draft: e.project.paragraphs.map(p => p.text).join('\n\n'), context: '', instructions: 'Private generation directions', passage: '', steering: wireSteering(steering) }, steering, context: null });
    e.addAIRun(run); e.updateAIRun(run.id, { status: 'ready', output: 'Private model output.', endedAt: new Date().toISOString() });
    return e.workspace;
  });
  page.once('dialog', dialog => dialog.accept());
  await page.locator('#file').setInputFiles({ name: 'populated.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(workspace)) });
  await expect(page.locator('#title')).toHaveValue('Private deletion fixture'); await saved(page);
  await page.locator('#new-story').click(); await saved(page);
  expect((await records(page)).active.importBackup.workspace.aiRuns).toHaveLength(1);
  await remove(page, workspace.id);
  const after = await records(page), content = JSON.stringify(after);
  expect(after[`story:${workspace.id}`]).toBeUndefined(); expect(after.active.importBackup).toBeNull();
  for (const text of ['Private deletion fixture', 'Private model output.', 'Private generation directions', 'private password']) expect(content).not.toContain(text);
});

test('an unreadable replacement aborts deletion without discarding either story', async ({ page }) => {
  await ready(page); const original = (await records(page)).active.workspace.id;
  const current = await newStory(page, 'Keep both on failure');
  await page.evaluate(async id => {
    const { openStorage } = await import('/src/storage.js'), db = await openStorage();
    await new Promise((resolve, reject) => { const tx = db.transaction('projects', 'readwrite'); tx.objectStore('projects').put({ workspace: { id } }, `story:${id}`); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); }); db.close();
  }, original);
  page.once('dialog', dialog => dialog.accept()); await page.locator('#delete-story').click();
  await expect(page.locator('#error')).toBeVisible();
  const after = await records(page);
  expect(after.active.workspace.id).toBe(current); expect(after[`story:${current}`]).toBeDefined();
  expect(after[`deleted:${current}`]).toBeUndefined(); expect(after['story-library']).toHaveLength(2);
});
