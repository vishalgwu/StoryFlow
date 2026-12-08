import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
const opening = 'Arun faced a lion while the missing boy called from behind the shelter.';
const next = 'He lowered his torch and edged toward the shelter, keeping the animal in sight.';
const saved = page => expect(page.locator('#save-status')).toHaveText('Saved in this browser');
async function setup(page, configured = true) {
  const calls = [];
  await page.route('**/api/story', route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { configured, model: 'test-model', setupErrors: configured ? [] : ['OPENAI_API_KEY is missing or empty.'] } });
    expect(route.request().headers().authorization).toBeUndefined();
    calls.push(route.request().postDataJSON());
    return route.fulfill({ contentType: 'application/x-ndjson', body: [{ type: 'start', model: 'test-model' }, { type: 'text', text: next }, { type: 'done' }].map(JSON.stringify).join('\n') + '\n' });
  });
  await page.goto('/'); await saved(page);
  await expect(page.locator('#ai-connection')).toContainText(configured ? 'OpenAI is configured' : 'Setup needed');
  return calls;
}
async function edit(page) {
  await page.getByRole('button', { name: 'Edit passage 1', exact: true }).click();
  await page.getByRole('textbox', { name: 'PASSAGE 1', exact: true }).fill(opening);
}
test('a visitor saves an edit and continues it immediately without credentials', async ({ page }) => {
  const calls = await setup(page); await edit(page);
  await expect(page.locator('#continue-ai')).toBeDisabled();
  await page.getByRole('button', { name: 'Save changes', exact: true }).click(); await saved(page);
  await expect(page.locator('#continue-ai')).toBeVisible(); await expect(page.locator('#continue-ai')).toBeEnabled();
  await expect(page.locator('#run-status')).toContainText('Choose Continue with AI');
  const storyEnd = await page.locator('#paragraphs').boundingBox(), inline = await page.locator('#ai-workspace').boundingBox();
  expect(inline.y).toBeGreaterThan(storyEnd.y + storyEnd.height);
  await expect(page.locator('#ai-generate')).toHaveText('Write next passage');
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
  await page.locator('#ai-writing > summary').click();
  await page.locator('#ai-mode').selectOption('rewrite');
  await page.locator('#ai-writing > summary').click(); await page.locator('#continue-ai').click();
  await expect(page.locator('#run-status')).toContainText('AI proposal ready'); await saved(page);
  await expect(page.locator('#ai-output #preview')).toBeInViewport();
  await expect(page.locator('#proposal-heading')).toHaveText('AI suggestion');
  await expect(page.locator('#ai-writing')).not.toHaveAttribute('open', '');
  expect(calls).toHaveLength(1); expect(calls[0].mode).toBe('continue'); expect(calls[0].draft).toBe(opening);
  await expect(page.getByRole('textbox', { name: 'PASSAGE 1', exact: true })).toHaveValue(opening);
  await page.locator('#ai-apply').click();
  await expect(page.getByRole('textbox', { name: 'PASSAGE 2', exact: true })).toHaveValue(next);
  await page.getByRole('button', { name: 'Save changes', exact: true }).click(); await saved(page);
  await expect(page.locator('#continue-ai')).toBeEnabled();
});
test('visible continuation action exposes the exact setup blocker instead of silently disabling AI', async ({ page }) => {
  const calls = await setup(page, false); await page.locator('#continue-ai').click();
  await expect(page.locator('#ai-connection')).toBeFocused();
  await expect(page.locator('#ai-connection')).toContainText('OPENAI_API_KEY is missing or empty.');
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
  await expect(page.locator('#ai-generate')).toBeDisabled(); expect(calls).toHaveLength(0);
});
test('continuation action fits a narrow writing dock and retains accessible setup controls', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 }); await page.emulateMedia({ reducedMotion: 'reduce' });
  await setup(page); await page.locator('#continue-ai').click();
  await expect(page.locator('#ai-output #preview')).toHaveText(next);
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()).violations).toEqual([]);
});
