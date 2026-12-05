import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFile } from 'node:fs/promises';
const story = 'Before dawn, Mara held the brass key near the gate.';
const saved = page => expect(page.locator('#save-status')).toHaveText('Saved in this browser');
async function edit(page, text) {
  await page.getByRole('button', { name: 'Edit passage 1', exact: true }).click();
  await page.getByRole('textbox', { name: 'PASSAGE 1', exact: true }).fill(text);
  await page.getByRole('button', { name: 'Save changes', exact: true }).click(); await saved(page);
}
async function setup(page, handler = route => route.abort()) {
  await page.route('**/api/story', route => route.request().method() === 'GET' ? route.fulfill({ json: { configured: true, model: 'test-model', maxOutputTokens: 2000 } }) : handler(route));
  await page.goto('/'); await saved(page); await edit(page, story);
  await page.locator('#steer-selection').click();
}
async function select(page, quote) {
  await page.locator('#anchor-source').evaluate((source, quote) => {
    const start = source.value.indexOf(quote); source.focus(); source.setSelectionRange(start, start + quote.length); source.dispatchEvent(new Event('select'));
  }, quote);
  await expect(page.locator('#anchor-selection')).toContainText(quote);
}
async function anchor(page, quote = 'brass key', pinned = true) {
  await select(page, quote); await page.locator('#anchor-pin').setChecked(pinned); await page.locator('#anchor-add').click(); await saved(page);
}
async function exported(page) {
  const waiting = page.waitForEvent('download'); await page.locator('#export').click(); const file = await waiting;
  return JSON.parse(await readFile(await file.path(), 'utf8'));
}
const response = route => route.fulfill({ contentType: 'application/x-ndjson', body: [{ type: 'start', model: 'test-model' }, { type: 'text', text: 'She heard the gate creak and stepped into the shadows.' }, { type: 'done' }].map(JSON.stringify).join('\n') + '\n' });
test('anchors, weights, pins, tone and pace persist separately on each branch', async ({ page }) => {
  await setup(page); await anchor(page);
  await page.locator('#steering-tone').selectOption('tense'); await page.locator('#steering-pace').selectOption('slow');
  await page.locator('.anchor-card input[type=range]').fill('5'); await page.locator('.anchor-card input[type=range]').dispatchEvent('change'); await saved(page);
  await expect(page.locator('.pinned-word')).toHaveCount(2);
  const main = await page.locator('#branch-select').inputValue(); await page.locator('#fork').click(); await saved(page);
  await page.locator('#steering-tone').selectOption('warm'); await page.locator('.anchor-card input[type=checkbox]').uncheck(); await saved(page);
  const child = await page.locator('#branch-select').inputValue(); await page.locator('#branch-select').selectOption(main); await saved(page);
  await expect(page.locator('#steering-tone')).toHaveValue('tense'); await expect(page.locator('.anchor-card input[type=checkbox]')).toBeChecked();
  await page.reload(); await saved(page); await expect(page.locator('#steering-pace')).toHaveValue('slow');
  await page.locator('#branch-select').selectOption(child); await saved(page); await expect(page.locator('#steering-tone')).toHaveValue('warm');
  const w = await exported(page); expect(w.schemaVersion).toBe(6); expect(w.branches.find(b => b.id === main).steering.anchors[0].weight).toBe(5);
});
test('selecting visual story words creates an exact source anchor without moving the cursor', async ({ page }) => {
  await setup(page);
  await page.locator('.canvas-prose').evaluate(prose => {
    const words = [...prose.querySelectorAll('.story-word')], start = words.find(w => w.textContent === 'brass'), end = words.find(w => w.textContent === 'key');
    const range = document.createRange(); range.setStart(start.firstChild, 0); range.setEnd(end.firstChild, 3); const selection = getSelection(); selection.removeAllRanges(); selection.addRange(range); document.dispatchEvent(new Event('selectionchange'));
  });
  await page.locator('#steer-selection').click(); await expect(page.locator('#anchor-selection')).toContainText('brass key'); await page.locator('#anchor-add').click(); await saved(page);
  await expect(page.locator('#cursor-position')).toContainText('At the end'); await expect(page.locator('.anchor-card blockquote')).toHaveText('brass key');
});
test('edits remap safe anchors, block stale pins before requests, and allow explicit relinking', async ({ page }) => {
  let calls = 0; await setup(page, route => { calls++; return response(route); }); await anchor(page);
  await edit(page, 'At night. ' + story); await expect(page.locator('.anchor-card')).toContainText('Active reference');
  await edit(page, story.replace('brass key', 'silver key')); await expect(page.locator('.anchor-card')).toContainText('Needs review');
  await page.locator('#ai-access').fill('test-studio-code-with-32-characters'); await page.locator('#ai-generate').click();
  await expect(page.locator('#error')).toContainText('pinned anchor'); expect(calls).toBe(0);
  await select(page, 'silver key'); await page.getByRole('button', { name: 'Relink to selection' }).click(); await saved(page);
  await expect(page.locator('.anchor-card')).toContainText('Active reference'); await expect(page.locator('.pinned-word')).toHaveCount(2);
  await page.locator('#ai-generate').click(); await expect(page.locator('#run-status')).toContainText('AI proposal ready'); expect(calls).toBe(1);
});
test('request snapshots stay immutable when controls change, and accepted history saves that snapshot', async ({ page }) => {
  let request, release; const held = new Promise(resolve => { release = resolve; });
  await setup(page, async route => { request = route.request().postDataJSON(); await held; await response(route); }); await anchor(page);
  await page.locator('#steering-tone').selectOption('tense'); await page.locator('#steering-pace').selectOption('slow');
  await page.locator('#ai-access').fill('test-studio-code-with-32-characters'); await page.locator('#ai-generate').click();
  await expect(page.locator('#run-status')).toContainText('OpenAI is writing'); await page.locator('#steering-tone').selectOption('warm'); await saved(page);
  expect(request.steering).toEqual({ tone: 'tense', pace: 'slow', anchors: [{ quote: 'brass key', weight: 3, pinned: true }] });
  release(); await expect(page.locator('#run-status')).toContainText('AI proposal ready');
  await expect(page.locator('#proposal-steering-value')).toContainText('"tone": "tense"');
  await page.locator('#ai-apply').click(); await page.getByRole('button', { name: 'Save changes', exact: true }).click(); await saved(page);
  const w = await exported(page); expect(w.revisions.at(-1).steering.tone).toBe('tense'); expect(w.branches[0].steering.tone).toBe('warm');
  await page.reload(); await saved(page); await expect(page.locator('#steering-tone')).toHaveValue('warm');
});
test('a pin beyond the cursor blocks without creating a branch or sending future text', async ({ page }) => {
  let calls = 0; await setup(page, route => { calls++; return response(route); }); await anchor(page);
  await page.locator('#story-cursor').focus(); await page.keyboard.press('Home'); await page.keyboard.press('ArrowRight');
  await page.locator('#ai-access').fill('test-studio-code-with-32-characters'); await page.locator('#ai-generate').click();
  await expect(page.locator('#error')).toContainText('beyond the story cursor'); expect(calls).toBe(0); await expect(page.locator('#branch-select option')).toHaveCount(1);
  // Even a phrase inside the prefix can become ambiguous during remapping.
  await edit(page, 'brass key beside brass key');
  await select(page, 'brass key'); await page.getByRole('button', { name: 'Relink to selection' }).click(); await saved(page);
  await page.locator('#story-cursor').focus(); await page.keyboard.press('Home'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight');
  await page.locator('#ai-generate').click();
  await expect(page.locator('#error')).toContainText('pinned anchor'); expect(calls).toBe(0); await expect(page.locator('#branch-select option')).toHaveCount(1);
});
test('open steering controls are accessible and fit a narrow screen', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 320, height: 800 }); await setup(page); await anchor(page);
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(results.violations.map(v => ({ id: v.id, nodes: v.nodes.map(n => n.target) }))).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await testInfo.attach('steering-mobile', { body: await page.locator('#steering-panel').screenshot(), contentType: 'image/png' });
});
