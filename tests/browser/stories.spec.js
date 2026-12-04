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
  expect(first).toContain('Nora'); expect(first).not.toContain('Mara');
  await page.locator('#generate').click();
  await expect(page.locator('#paragraphs textarea')).toHaveCount(3); await saved(page);
  expect(await page.locator('#paragraphs textarea').nth(2).inputValue()).not.toBe(first);
  await page.reload(); await saved(page);
  await expect(page.locator('#paragraphs textarea')).toHaveCount(3);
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
