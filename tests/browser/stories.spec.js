import { test, expect } from '@playwright/test';

const saved = page => expect(page.locator('#save-status')).toHaveText('Saved in this browser');
const passage = page => page.getByRole('textbox', { name: 'PASSAGE 1', exact: true });

test('visible New story starts blank, preserves the previous story, and switches after reload', async ({ page }) => {
  await page.goto('/'); await saved(page);
  const original = await passage(page).inputValue();
  const originalId = await page.locator('#story-select').inputValue();
  await expect(page.locator('#new-story')).toBeInViewport();
  await page.locator('#new-story').click();
  await expect(page.locator('#title')).toHaveValue('Untitled story');
  await expect(passage(page)).toHaveValue(''); await saved(page);
  const newId = await page.locator('#story-select').inputValue();
  expect(newId).not.toBe(originalId);
  await page.locator('#title').fill('A different adventure');
  await page.getByRole('button', { name: 'Edit passage 1', exact: true }).click();
  await passage(page).fill('Nora crossed the desert to find a missing map.');
  await expect(page.locator('#new-story')).toBeDisabled();
  await page.getByRole('button', { name: 'Save changes', exact: true }).click(); await saved(page);
  await page.reload(); await saved(page);
  await expect(page.locator('#title')).toHaveValue('A different adventure');
  await page.locator('#story-select').selectOption(originalId); await page.locator('#open-story').click();
  await expect(passage(page)).toHaveValue(original); await saved(page);
  await page.locator('#story-select').selectOption(newId); await page.locator('#open-story').click();
  await expect(passage(page)).toHaveValue('Nora crossed the desert to find a missing map.');
  await expect(page.locator('#title')).toHaveValue('A different adventure');
});

test('samples use the changed story and never repeat the same paragraph', async ({ page }) => {
  await page.goto('/'); await saved(page);
  await page.locator('#new-story').click(); await saved(page);
  await page.locator('#generate').click();
  await expect(page.getByRole('alert')).toContainText('Write an opening passage first');
  await page.getByRole('button', { name: 'Edit passage 1', exact: true }).click();
  await passage(page).fill('Nora crossed the desert to find a missing map.');
  await page.getByRole('button', { name: 'Save changes', exact: true }).click(); await saved(page);
  await page.locator('#generate').click();
  await expect(page.locator('#run-status')).toContainText('Sample added'); await saved(page);
  const first = await page.locator('#paragraphs textarea').nth(1).inputValue();
  expect(first).toContain('The traveler'); expect(first).not.toContain('Mara');
  await page.locator('#generate').click();
  await expect(page.locator('#paragraphs textarea')).toHaveCount(3); await saved(page);
  expect(await page.locator('#paragraphs textarea').nth(2).inputValue()).not.toBe(first);
  await page.reload(); await saved(page);
  await expect(page.locator('#paragraphs textarea')).toHaveCount(3);
});

test('lowercase rescue story and old renamed samples cannot replay the threshold template', async ({ page }) => {
  await page.goto('/'); await saved(page);
  await expect(page.getByRole('button', { name: 'Demo sample (not AI)', exact: true })).toBeVisible();
  await expect(page.locator('#generation-mode')).toContainText('AI continuation unavailable');
  const opening = 'one man at night was dropn by helicopter to rescuse a boy who lost in the junglee. and after the half hour he found lion is infornt of him';
  await page.getByRole('button', { name: 'Edit passage 1', exact: true }).click();
  await passage(page).fill(opening);
  await page.getByRole('button', { name: 'Save changes', exact: true }).click(); await saved(page);
  await page.locator('#add').click();
  await page.getByRole('textbox', { name: 'PASSAGE 2', exact: true }).fill('Beyond paused at the threshold. Beyond it, footsteps stopped just as suddenly. Someone on the other side was waiting for the first word.');
  await page.getByRole('button', { name: 'Save changes', exact: true }).click(); await saved(page);
  await page.locator('#generate').click();
  await expect(page.locator('#paragraphs textarea')).toHaveCount(3); await saved(page);
  await expect(page.getByRole('textbox', { name: 'PASSAGE 3', exact: true })).toHaveValue(/^The traveler unfolded/);
  await expect(passage(page)).toHaveValue(opening);
  // The canvas supplies one visual copy; the native field remains accessible but clipped.
  expect(await page.locator('#paragraphs .canvas-prose').first().innerText()).toBe(opening);
  const bounds = await passage(page).boundingBox();
  expect(bounds.width).toBeLessThanOrEqual(1); expect(bounds.height).toBeLessThanOrEqual(1);
  const copied = await page.evaluate(() => {
    const range = document.createRange(); range.selectNodeContents(document.getElementById('paragraphs'));
    const selection = getSelection(); selection.removeAllRanges(); selection.addRange(range);
    const text = selection.toString(); selection.removeAllRanges(); return text;
  });
  expect(copied.split(opening).length - 1).toBe(1);
});

test('a failed save cannot replace the current story', async ({ page }) => {
  await page.goto('/'); await saved(page);
  const original = await passage(page).inputValue();
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = function () { throw new DOMException('Test quota', 'QuotaExceededError'); };
  });
  await page.locator('#new-story').click();
  await expect(page.getByRole('alert')).toContainText('current story could not be saved');
  await expect(passage(page)).toHaveValue(original);
  await page.reload(); await saved(page);
  await expect(passage(page)).toHaveValue(original);
  await expect(page.locator('#story-select option')).toHaveCount(1);
});

test('failed new-story activation rolls back the library and active session together', async ({ page }) => {
  await page.goto('/'); await saved(page);
  const original = await passage(page).inputValue();
  const id = await page.locator('#story-select').inputValue();
  await page.evaluate(id => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) {
      if (typeof key === 'string' && key.startsWith('story:') && key !== `story:${id}`) throw new DOMException('Activation quota', 'QuotaExceededError');
      return put.call(this, value, key);
    };
  }, id);
  await page.locator('#new-story').click();
  await expect(page.getByRole('alert')).toContainText('Activation quota');
  await expect(passage(page)).toHaveValue(original);
  await page.reload(); await saved(page);
  await expect(passage(page)).toHaveValue(original);
  await expect(page.locator('#story-select option')).toHaveCount(1);
});
