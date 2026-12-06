import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFile } from 'node:fs/promises';
import { parseWorkspace } from '../../src/history.js';
const code = 'fake-study-access-code-not-an-api-key';
async function setup(page, configured = true) {
  const requests = [];
  await page.route('**/api/story', async route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { configured, model: 'test-model', maxOutputTokens: 2000 } });
    requests.push(route.request().postDataJSON());
    await route.fulfill({ contentType: 'application/x-ndjson', body: [{ type: 'start', model: 'test-model' }, { type: 'text', text: 'A new continuation follows the visible directions.' }, { type: 'done' }].map(JSON.stringify).join('\n') + '\n' });
  });
  await page.goto('/study.html'); return requests;
}
async function start(page) { await page.locator('#study-consent').check(); await page.locator('#study-start').click(); await expect(page.locator('#study-task')).toBeVisible(); }
async function exported(page) { const pending = page.waitForEvent('download'); await page.locator('#study-export').click(); const file = await pending; return JSON.parse(await readFile(await file.path(), 'utf8')); }
test('study requires consent and sends no model request on entry or task changes', async ({ page }) => {
  const requests = await setup(page); await page.locator('#study-start').click(); await expect(page.locator('#study-error')).toContainText('Consent');
  await start(page); await expect(page.locator('#task-heading')).toBeFocused();
  await page.locator('#study-next').click(); expect(requests).toHaveLength(0);
  const data = await exported(page); expect(data.records[0].attempts).toEqual([]); expect(data.records[0].rating).toBeNull();
});
test('comparison exports exact requests, condition and retries; credentials stay private', async ({ page }) => {
  const requests = await setup(page); await start(page); await page.locator('#study-code').fill(code);
  for (let i = 0; i < 2; i++) { await page.locator('#study-generate').click(); await expect(page.locator('#study-status')).toContainText('Sample complete'); }
  await page.locator('#study-generate').click(); await expect(page.locator('#study-error')).toContainText('Pilot limit reached'); expect(requests).toHaveLength(2);
  await page.locator('#study-rating').selectOption('6'); await page.locator('#study-accepted').check();
  const data = await exported(page); expect(data.records[0].attempts).toHaveLength(2); expect(data.records[0].rating).toBe(6); expect(data.records[0].accepted).toBe(true);
  expect(data.records[0].attempts[0].request).toEqual(requests[0]); expect(data.summary.conditions[data.records[0].trial.condition].unknownCostAttempts).toBe(2);
  expect(JSON.stringify(data)).not.toContain(code); expect(data.records[0].attempts[0].promptVersion).toBe('storyflow-fiction-v2');
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
});
test('unconfigured model is explicit; study does not fabricate output or actual usage', async ({ page }) => {
  const requests = await setup(page, false); await start(page); await page.locator('#study-generate').click();
  await expect(page.locator('#study-error')).toContainText('Configure'); expect(requests).toHaveLength(0);
  const data = await exported(page); expect(data.records[0].status).toBe('interrupted'); expect(data.records[0].attempts).toEqual([]);
});
test('study is keyboard discoverable, reflows at 320px, and passes automated accessibility checks', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 320, height: 800 }); await setup(page); await start(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
  await testInfo.attach('study-axe', { body: JSON.stringify(results), contentType: 'application/json' }); expect(results.violations).toEqual([]);
  await testInfo.attach('study-mobile', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
});
test('published walkthrough serves a valid annotated project and accessible instructions', async ({ page, request }) => {
  await page.goto('/walkthrough.html');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('One story, two paths, inspectable evidence');
  const response = await request.get('/demo/storyflow-demo.json'); expect(response.ok()).toBe(true);
  const demo = parseWorkspace(await response.text()); expect(demo.branches).toHaveLength(2);
  expect(demo.memoryFacts.some(f => f.claim === 'Arun lost the flare.')).toBe(true);
  expect(demo.reviewRuns[0].findings).toHaveLength(1);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});
