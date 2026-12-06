import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFile } from 'node:fs/promises';
const code = 'fake-studio-code-for-browser-tests-1234567';
const saved = page => expect(page.locator('#save-status')).toHaveText('Saved in this browser');
async function edit(page, n, text) {
  await page.getByRole('button', { name: `Edit passage ${n}`, exact: true }).click();
  await page.getByRole('textbox', { name: `PASSAGE ${n}`, exact: true }).fill(text); await page.getByRole('button', { name: 'Save changes', exact: true }).click(); await saved(page);
}
async function setup(page) {
  await page.route('**/api/story', route => route.request().method() === 'GET' ? route.fulfill({ json: { configured: true, model: 'test-model', maxOutputTokens: 2000 } }) : route.fulfill({ contentType: 'application/x-ndjson', body: [{ type: 'start', model: 'test-model' }, { type: 'text', text: 'Mara crossed the bridge and waited for a signal.' }, { type: 'done' }].map(JSON.stringify).join('\n') + '\n' }));
  await page.goto('/'); await saved(page); await edit(page, 1, 'Mara lost the brass key.');
  await page.locator('#memory-propose').click(); await page.getByRole('button', { name: 'Approve memory', exact: true }).click(); await saved(page);
  await page.locator('#add').click(); await page.getByRole('textbox', { name: 'PASSAGE 2', exact: true }).fill('Mara knows the password.'); await page.getByRole('button', { name: 'Save changes', exact: true }).click(); await saved(page);
  await page.locator('#memory-passage').selectOption({ label: 'Passage 2' }); await page.locator('#memory-propose').click();
  await page.locator('.memory-card').filter({ hasText: 'Mara knows the password.' }).getByRole('button', { name: 'Approve memory', exact: true }).click(); await saved(page);
}
async function exported(page) { const pending = page.waitForEvent('download'); await page.locator('#export').click(); const f = await pending; return { path: await f.path(), data: JSON.parse(await readFile(await f.path(), 'utf8')) }; }
async function allowAI(page) { await page.locator('#ai-writing > summary').click(); await page.locator('#ai-access').fill(code); }
function semanticResponse(request) {
  return { model: 'text-embedding-3-small', query: request.query, rankings: request.items.map(i => ({ id: i.id, score: i.text.includes('key') ? .95 : .05 })).sort((a, b) => b.score - a.score), inputTokens: 30, durationMs: 5, estimatedCostUsd: 30 * .02 / 1e6, inputPerMillion: .02, pricingSource: 'https://developers.openai.com/api/docs/models/text-embedding-3-small', pricingCheckedAt: '2026-12-05' };
}
async function recap(page) { await page.locator('#summary-create').click(); await saved(page); await page.getByRole('button', { name: 'Approve recap', exact: true }).click(); await saved(page); }
test('recaps require approval, compact cited context, survive reload/export and reject stale evidence', async ({ page }) => {
  await setup(page); await page.locator('#summary-create').click(); await saved(page);
  await expect(page.locator('.summary-card')).toContainText('pending'); await page.locator('#memory-summaries').check(); await page.locator('#memory-prepare').click(); await expect(page.locator('#memory-context-text')).not.toContainText('APPROVED EXTRACTIVE RECAP');
  await page.getByRole('button', { name: 'Approve recap', exact: true }).click(); await saved(page); await page.locator('#memory-prepare').click(); await expect(page.locator('#memory-context-text')).toContainText('APPROVED EXTRACTIVE RECAP');
  const backup = await exported(page); expect(backup.data.schemaVersion).toBe(7); expect(backup.data.memorySummaries).toHaveLength(2);
  await page.reload(); await saved(page); await expect(page.locator('.summary-card')).toContainText('accepted');
  page.once('dialog', d => d.accept()); await page.locator('#file').setInputFiles(backup.path); await saved(page);
  await page.locator('.summary-card summary').click(); await page.getByRole('button', { name: 'Inspect recap source' }).first().click(); await expect(page.locator('#memory-evidence mark')).toHaveText('Mara lost the brass key.');
  await edit(page, 1, 'Mara lost the brass key. Rain began.'); await expect(page.locator('.summary-card')).toContainText('stale'); await page.locator('#memory-summaries').check(); await page.locator('#memory-prepare').click(); await expect(page.locator('#memory-context-text')).not.toContainText('APPROVED EXTRACTIVE RECAP');
});
test('summary decisions stay on their branch and parent snapshots remain available', async ({ page }) => {
  await setup(page); await recap(page); const parent = await page.locator('#branch-select').inputValue(); await page.locator('#fork').click(); await saved(page);
  await page.getByRole('button', { name: 'Dismiss recap', exact: true }).click(); await saved(page); await expect(page.locator('.summary-card')).toContainText('dismissed');
  await page.locator('#branch-select').selectOption(parent); await saved(page); await expect(page.locator('.summary-card')).toContainText('accepted');
});
test('semantic lookup filters approved scope, reuses its snapshot and captures provenance in AI history', async ({ page }) => {
  let requests = 0, sent;
  await page.route('**/api/memory', route => { requests++; sent = route.request().postDataJSON(); return route.fulfill({ json: semanticResponse(sent) }); });
  await setup(page); await allowAI(page); await page.locator('#memory-query').fill('missing lock opener'); await page.locator('#memory-semantic').click();
  await expect(page.locator('#memory-semantic-status')).toContainText('text-embedding-3-small'); expect(sent.items).toHaveLength(2); await expect(page.locator('#memory-included')).toContainText('Hybrid');
  await page.locator('#memory-semantic').click(); await expect(page.locator('#memory-semantic-status')).toContainText('No new model request'); expect(requests).toBe(1);
  await page.locator('#ai-generate').click(); await expect(page.locator('#run-status')).toContainText('AI proposal ready'); await saved(page);
  const { data } = await exported(page); expect(data.aiRuns[0].context.retrieval.model).toBe('text-embedding-3-small'); expect(data.aiRuns[0].context.retrieval.inputTokens).toBe(30);
  await page.locator('#memory-query').fill('different topic'); await page.locator('#memory-prepare').click(); await expect(page.locator('#memory-included')).not.toContainText('Hybrid');
});
test('a late semantic result cannot replace context after the draft changes', async ({ page }) => {
  let release; const held = new Promise(resolve => { release = resolve; });
  await page.route('**/api/memory', async route => { const sent = route.request().postDataJSON(); await held; await route.fulfill({ json: semanticResponse(sent) }); });
  await setup(page); await allowAI(page); await page.locator('#memory-query').fill('key'); await page.locator('#memory-semantic').click(); await expect(page.locator('#memory-semantic-stop')).toBeEnabled();
  await edit(page, 1, 'Mara left the room.'); release(); await expect(page.locator('#error')).toContainText('results were discarded'); await page.locator('#memory-prepare').click(); await expect(page.locator('#memory-included')).not.toContainText('Hybrid');
});
test('local preparation needs no semantic request and canceled lookup keeps local memory usable', async ({ page }) => {
  let calls = 0, release; const held = new Promise(resolve => { release = resolve; });
  await page.route('**/api/memory', async route => { calls++; await held; await route.fulfill({ json: semanticResponse(route.request().postDataJSON()) }).catch(() => {}); });
  await setup(page); await page.locator('#memory-prepare').click(); expect(calls).toBe(0); await allowAI(page); await page.locator('#memory-semantic').click(); await page.locator('#memory-semantic-stop').click();
  await expect(page.locator('#memory-semantic-status')).toContainText('stopped'); release(); await page.locator('#memory-prepare').click(); await expect(page.locator('#memory-context-status')).toContainText('2 approved facts');
});
test('appearance review shows exact citations and waits for explicit patch approval', async ({ page }) => {
  await page.goto('/'); await saved(page); await edit(page, 1, 'Mara has green eyes.'); await page.locator('#memory-propose').click(); await page.getByRole('button', { name: 'Approve memory', exact: true }).click(); await saved(page);
  await page.locator('#add').click(); await page.getByRole('textbox', { name: 'PASSAGE 2', exact: true }).fill('Mara has blue eyes.'); await page.getByRole('button', { name: 'Save changes', exact: true }).click(); await saved(page);
  await page.locator('#review-start').click(); await expect(page.locator('#review-status')).toContainText('findings_ready');
  await expect(page.locator('.review-finding')).toContainText('Possible attribute conflict'); await expect(page.getByRole('textbox', { name: 'PASSAGE 2', exact: true })).toHaveValue('Mara has blue eyes.');
  await page.getByRole('button', { name: 'Inspect both passages', exact: true }).click(); await expect(page.locator('#review-evidence mark')).toHaveText(['Mara has green eyes.', 'Mara has blue eyes.']);
  await page.getByRole('button', { name: 'Apply patch', exact: true }).click(); await saved(page); await expect(page.getByRole('textbox', { name: 'PASSAGE 2', exact: true })).toHaveValue('Mara has green eyes.');
});
test('expanded recap and retrieval controls pass narrow-screen accessibility checks', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 320, height: 800 }); await setup(page); await recap(page); await page.locator('.summary-card summary').click();
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
  expect(result.violations.map(v => ({ id: v.id, nodes: v.nodes.map(n => n.target) }))).toEqual([]); expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await testInfo.attach('memory-v2-mobile', { body: await page.locator('.summary-panel').screenshot(), contentType: 'image/png' });
});
