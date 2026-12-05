import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
const model = 'gpt-6.2-sol', code = 'test-studio-code-with-32-characters';
const story = 'Mara waited beside the river. She held the brass key.';
const fresh = 'A lantern flickered behind the old mill, and she followed its light.';
const configuration = { model, maxRetries: 0, timeoutMs: 45000, promptVersion: 'storyflow-fiction-v2', maxOutputTokens: 2000, reasoningEffort: 'low', store: false, serviceTier: 'default' };
const receipt = { model, responseId: 'resp_fake', finishReason: 'stop', usage: { inputTokens: 1000, outputTokens: 200, totalTokens: 1200, cachedInputTokens: 400, reasoningTokens: 50, cacheWriteTokens: null, cacheWrite30mTokens: null, cacheWrite12hTokens: null }, durationMs: 1200, firstTextMs: 300,
  cost: { usd: .00324, inputPerMillion: 2, cachedPerMillion: .1, outputPerMillion: 10, cacheWrite30mPerMillion: 2.5, cacheWrite12hPerMillion: 5, model, source: 'https://developers.openai.com/api/docs/pricing', checkedAt: '2026-12-05', basis: 'standard-list-price' } };
const frames = text => [{ type: 'start', model, configuration }, { type: 'text', text }, { type: 'receipt', receipt }, { type: 'done' }];
const fulfill = (route, events = frames(fresh)) => route.fulfill({ contentType: 'application/x-ndjson', body: events.map(JSON.stringify).join('\n') + '\n' });
const saved = page => expect(page.locator('#save-status')).toHaveText('Saved in this browser');
async function setup(page, handler = route => fulfill(route)) {
  await page.route('**/api/story', route => route.request().method() === 'GET' ? route.fulfill({ json: { configured: true, model, maxOutputTokens: 2000 } }) : handler(route));
  await page.goto('/'); await saved(page); await page.getByRole('button', { name: 'Edit passage 1', exact: true }).click();
  await page.getByRole('textbox', { name: 'PASSAGE 1', exact: true }).fill(story); await page.getByRole('button', { name: 'Save changes', exact: true }).click(); await saved(page);
  await page.locator('#ai-writing > summary').click(); await page.locator('#ai-access').fill(code); await page.locator('#ai-instructions').fill('Advance the scene without repeating it.');
}
async function generate(page) { await page.locator('#ai-generate').click(); await expect(page.locator('#run-status')).toContainText('AI proposal ready'); await saved(page); }
async function exported(page) {
  const pending = page.waitForEvent('download'); await page.locator('#export').click(); const file = await pending; const path = await file.path();
  return { data: JSON.parse(await readFile(path, 'utf8')), path };
}
test('run receipts, original prompts and accepted revision links survive replacement, reload and import', async ({ page }) => {
  let count = 0; await setup(page, route => fulfill(route, frames(++count === 1 ? fresh : 'The mill door opened before she could knock.')));
  await generate(page); await expect(page.locator('#ai-run-info')).toContainText('Input 1,000'); await expect(page.locator('#ai-run-info')).toContainText('$0.003240'); await expect(page.locator('#ai-run-info')).toContainText('Server time 1,200');
  await page.locator('#ai-apply').click(); await page.getByRole('button', { name: 'Save changes', exact: true }).click(); await saved(page);
  await generate(page); await expect(page.locator('#ai-run-select option')).toHaveCount(2);
  const backup = await exported(page), w = backup.data; expect(w.schemaVersion).toBe(6); expect(w.aiRuns).toHaveLength(2);
  const first = w.aiRuns[0]; expect(first.request.draft).toBe(story); expect(first.prompt.system).toContain('fiction-writing'); expect(first.configuration).toEqual(configuration); expect(first.receipt).toEqual(receipt);
  expect(first.acceptedRevisionIds).toHaveLength(1); expect(w.revisions.find(r => r.id === first.acceptedRevisionIds[0]).generation).toEqual({ provider: 'openai', runId: first.id }); expect(JSON.stringify(w)).not.toContain(code);
  await page.reload(); await saved(page); await expect(page.locator('#ai-run-select option')).toHaveCount(2);
  page.once('dialog', d => d.accept()); await page.locator('#file').setInputFiles(backup.path); await saved(page);
  await page.locator('#ai-run-select').selectOption(first.id); await expect(page.locator('#ai-run-output')).toHaveText(fresh); await expect(page.locator('#ai-run-info')).toContainText('accepted in');
  const download = page.waitForEvent('download'); await page.locator('#ai-run-export').click(); const record = JSON.parse(await readFile(await (await download).path(), 'utf8')); expect(record).toEqual(first);
});
test('failed proposals retain reported usage and paid output separately from accepted prose', async ({ page }) => {
  await setup(page, route => fulfill(route, [...frames(fresh).slice(0, -1), { type: 'error', error: 'AI changed a pinned phrase. The proposal was not applied.' }]));
  await page.locator('#ai-generate').click(); await expect(page.locator('#error')).toContainText('pinned phrase'); await saved(page);
  await expect(page.locator('#ai-run-info')).toContainText('failed'); await expect(page.locator('#ai-run-info')).toContainText('$0.003240');
  await expect(page.getByRole('textbox', { name: 'PASSAGE 1', exact: true })).toHaveValue(story); await expect(page.locator('#ai-apply')).toBeDisabled();
  const { data } = await exported(page); expect(data.aiRuns[0].acceptedRevisionIds).toEqual([]); expect(data.aiRuns[0].output).toBe(fresh);
});
test('stopped requests remain in permanent history with unavailable usage, never a fabricated zero charge', async ({ page }) => {
  let release; const held = new Promise(resolve => { release = resolve; }); await setup(page, async route => { await held; await fulfill(route).catch(() => {}); });
  await page.locator('#ai-generate').click(); await expect(page.locator('#run-status')).toContainText('OpenAI is writing'); await page.locator('#stop').click();
  await expect(page.locator('#ai-run-info')).toContainText('canceled'); await expect(page.locator('#ai-run-info')).toContainText('Cost unavailable'); await saved(page);
  release(); const { data } = await exported(page); expect(data.aiRuns[0].receipt).toBeNull(); expect(data.aiRuns[0].elapsedMs).toBeGreaterThanOrEqual(0);
  await page.reload(); await saved(page); await expect(page.locator('#ai-run-select option')).toHaveCount(1); await expect(page.locator('#ai-history-totals')).toContainText('(1 runs unavailable)');
});
test('reload preserves checkpointed partial output and marks its run interrupted without applying it', async ({ page }) => {
  await page.addInitScript(({ model, configuration }) => {
    const original = window.fetch;
    window.fetch = async (url, options) => {
      if (url !== '/api/story' || options?.method !== 'POST') return original(url, options);
      return new Response(new ReadableStream({ start(controller) {
        controller.enqueue(new TextEncoder().encode([{ type: 'start', model, configuration }, ...Array.from({ length: 9 }, () => ({ type: 'text', text: 'Checkpoint fragment. ' }))].map(JSON.stringify).join('\n') + '\n'));
      } }));
    };
  }, { model, configuration });
  await setup(page); await page.locator('#ai-generate').click(); await expect(page.locator('#preview')).toContainText('Checkpoint fragment.'); await saved(page);
  const liveBackup = await exported(page); expect(liveBackup.data.aiRuns[0].status).toBe('running');
  await page.reload(); await saved(page); await expect(page.locator('#ai-run-info')).toContainText('interrupted'); await expect(page.locator('#ai-run-output')).toContainText('Checkpoint fragment.');
  page.once('dialog', d => d.accept()); await page.locator('#file').setInputFiles(liveBackup.path); await saved(page);
  await expect(page.locator('#ai-run-info')).toContainText('interrupted'); await expect(page.locator('#ai-run-output')).toContainText('Checkpoint fragment.');
  const { data } = await exported(page); expect(data.aiRuns[0].receipt).toBeNull(); expect(data.aiRuns[0].acceptedRevisionIds).toEqual([]); expect(data.revisions.at(-1).generation).toBeNull();
});
test('late results stay linked to their original branch and history filtering respects ownership', async ({ page }) => {
  let release; const held = new Promise(resolve => { release = resolve; }); await setup(page, async route => { await held; await fulfill(route); });
  const main = await page.locator('#branch-select').inputValue(); await page.locator('#ai-generate').click(); await expect(page.locator('#run-status')).toContainText('OpenAI is writing');
  await page.locator('#fork').click(); await saved(page); release(); await expect(page.locator('#run-status')).toContainText('Draft changed'); await saved(page);
  await expect(page.locator('#ai-run-info')).toContainText('stale'); await page.locator('#ai-history-filter').selectOption('current'); await expect(page.locator('#ai-run-select option')).toHaveCount(0);
  await page.locator('#branch-select').selectOption(main); await expect(page.locator('#ai-run-select option')).toHaveCount(1); await expect(page.locator('#ai-run-info')).toContainText('$0.003240'); await expect(page.locator('#ai-apply')).toBeDisabled();
});
test('expanded AI history remains accessible and readable at 320px', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 320, height: 800 }); await setup(page); await generate(page);
  for (const summary of await page.locator('#ai-history summary').all()) await summary.click();
  const audit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
  expect(audit.violations.map(v => ({ id: v.id, nodes: v.nodes.map(n => n.target) }))).toEqual([]); expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await testInfo.attach('ai-history-mobile', { body: await page.locator('#ai-history').screenshot(), contentType: 'image/png' });
});
