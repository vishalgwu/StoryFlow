import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
const saved = page => expect(page.locator('#save-status')).toHaveText('Saved in this browser');
async function ready(page) {
  await page.goto('/'); await saved(page);
  await page.getByRole('button', { name: 'Edit passage 1', exact: true }).click();
  await page.getByRole('textbox', { name: 'PASSAGE 1', exact: true }).fill('Elara found the moonlit gate. The original ending remains.');
  await page.getByRole('button', { name: 'Save changes', exact: true }).click(); await saved(page);
}
const cursor = page => page.locator('#story-cursor');
test('word cursor moves both ways without editing and returns to the end', async ({ page }) => {
  await ready(page);
  await cursor(page).focus(); await page.keyboard.press('Home');
  await expect(page.locator('#cursor-position')).toHaveText('At the beginning');
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight');
  await expect(page.locator('#cursor-position')).toContainText('After “found”');
  await page.keyboard.press('ArrowLeft'); await expect(page.locator('#cursor-position')).toContainText('After “Elara”');
  await expect(page.locator('.future-word')).toHaveCount(8);
  await expect(page.locator('#branch-select option')).toHaveCount(1);
  await cursor(page).dblclick(); await expect(page.locator('#cursor-position')).toContainText('At the end');
  await expect(page.locator('#cursor-composer')).toBeHidden();
  await expect(page.getByRole('textbox', { name: 'PASSAGE 1', exact: true })).toHaveValue('Elara found the moonlit gate. The original ending remains.');
});
test('pointer drag selects an earlier word and retains the existing story', async ({ page }) => {
  await ready(page);
  // Native scrolling and the cursor transition must settle before capturing pointer coordinates.
  await cursor(page).scrollIntoViewIfNeeded(); await cursor(page).hover();
  const start = await cursor(page).boundingBox(), target = await page.locator('.story-word').nth(2).boundingBox();
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2); await page.mouse.down();
  await page.mouse.move(target.x + target.width - 1, target.y + target.height / 2, { steps: 8 }); await page.mouse.up();
  await expect(page.locator('#cursor-position')).toContainText('After “the”');
  await expect(page.locator('#cursor-composer')).toBeHidden();
  await expect(page.locator('#branch-select option')).toHaveCount(1);
});

test('drag handle follows the pointer between words without reflowing the story', async ({ page }, testInfo) => {
  await ready(page); await cursor(page).scrollIntoViewIfNeeded(); await cursor(page).hover();
  const layout = () => page.locator('.story-word').evaluateAll(nodes => nodes.map(n => { const r = n.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; }));
  const before = await layout(), start = await cursor(page).boundingBox(), target = await page.locator('.story-word').nth(2).boundingBox();
  const x = target.x + target.width - 2, y = target.y + target.height / 2;
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2); await page.mouse.down();
  await page.mouse.move(x, y, { steps: 12 });
  await expect(cursor(page)).toHaveClass(/dragging/); await expect(page.locator('#cursor-drop-target')).toBeVisible();
  await expect.poll(async () => { const r = await cursor(page).boundingBox(); return Math.hypot(r.x + r.width / 2 - x, r.y + r.height / 2 - y); }).toBeLessThan(2);
  expect(await layout()).toEqual(before);
  // Move inside the same word: the handle must follow continuously, rather than
  // sitting on the nearest word until the next boundary is crossed.
  await page.mouse.move(x - 5, y + 2);
  await expect.poll(async () => { const r = await cursor(page).boundingBox(); return Math.hypot(r.x + r.width / 2 - (x - 5), r.y + r.height / 2 - (y + 2)); }).toBeLessThan(2);
  expect(await layout()).toEqual(before);
  await testInfo.attach('direct-drag', { body: await page.locator('#story-track').screenshot(), contentType: 'image/png' });
  await page.mouse.up(); await expect(page.locator('#cursor-position')).toContainText('After “the”');
  await expect(page.locator('#cursor-drop-target')).toBeHidden(); await expect(page.locator('#cursor-composer')).toBeHidden();
  await expect(page.locator('#branch-select option')).toHaveCount(1);
});

test('Escape cancels a drag and keyboard activation still opens the writing menu', async ({ page }) => {
  await ready(page); await cursor(page).scrollIntoViewIfNeeded(); await cursor(page).hover();
  const start = await cursor(page).boundingBox(), target = await page.locator('.story-word').first().boundingBox();
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2); await page.mouse.down();
  await page.mouse.move(target.x, target.y + target.height / 2, { steps: 8 }); await expect(cursor(page)).toHaveClass(/dragging/);
  await page.keyboard.press('Escape'); await page.mouse.up();
  await expect(page.locator('#cursor-position')).toContainText('At the end'); await expect(page.locator('#cursor-drop-target')).toBeHidden();
  await expect(page.locator('#cursor-composer')).toBeHidden();
  await cursor(page).press('Enter'); await expect(page.locator('#cursor-submit')).toBeFocused();
});

test('holding a drag at the viewport edge scrolls the story and retains a valid insertion point', async ({ page }) => {
  await ready(page); await page.getByRole('button', { name: 'Edit passage 1', exact: true }).click();
  const text = 'Elara followed the river toward the distant lighthouse. '.repeat(80);
  await page.getByRole('textbox', { name: 'PASSAGE 1', exact: true }).fill(text);
  await page.getByRole('button', { name: 'Save changes', exact: true }).click(); await saved(page);
  await cursor(page).scrollIntoViewIfNeeded(); await cursor(page).hover();
  const start = await cursor(page).boundingBox(), initialScroll = await page.evaluate(() => scrollY);
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2); await page.mouse.down();
  await page.mouse.move(start.x + start.width / 2, 20, { steps: 8 });
  await expect.poll(() => page.evaluate(() => scrollY)).toBeLessThan(initialScroll - 15);
  await page.mouse.up(); await expect(cursor(page)).not.toHaveClass(/dragging/);
  await expect(page.getByRole('textbox', { name: 'PASSAGE 1', exact: true })).toHaveValue(text);
  await expect(page.locator('#branch-select option')).toHaveCount(1);
});
test('write from the circle forks safely and unapplied new writing recovers after reload', async ({ page }) => {
  await ready(page); const main = await page.locator('#branch-select').inputValue();
  await cursor(page).focus(); await page.keyboard.press('Home');
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
  await page.getByRole('button', { name: '⊕ Write here', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'PASSAGE 2', exact: true })).toBeFocused();
  await page.keyboard.insertText('A different ending begins.');
  await expect(page.locator('#save-status')).toContainText('Recovery checkpoint saved');
  await page.reload(); await expect(page.locator('#save-status')).toContainText('Recovery checkpoint saved');
  await expect(page.getByRole('textbox', { name: 'PASSAGE 2', exact: true })).toHaveValue('A different ending begins.');
  await page.getByRole('button', { name: 'Save changes', exact: true }).click(); await saved(page);
  await expect(page.getByRole('textbox', { name: 'PASSAGE 1', exact: true })).toHaveValue('Elara found the');
  await page.locator('#branch-select').selectOption(main); await saved(page);
  await expect(page.getByRole('textbox', { name: 'PASSAGE 1', exact: true })).toHaveValue('Elara found the moonlit gate. The original ending remains.');
  await expect(page.locator('#paragraphs textarea')).toHaveCount(1);
});
test('generating at an earlier cursor preserves the original branch and supports undo', async ({ page }) => {
  await ready(page); const main = await page.locator('#branch-select').inputValue();
  await cursor(page).focus(); await page.keyboard.press('Home'); await page.keyboard.press('ArrowRight');
  await page.getByRole('button', { name: 'Demo sample (not AI)', exact: true }).click();
  await expect(page.locator('#run-status')).toContainText('Sample added'); await saved(page);
  await expect(page.getByRole('textbox', { name: 'PASSAGE 1', exact: true })).toHaveValue('Elara');
  await expect(page.locator('#paragraphs textarea')).toHaveCount(2);
  await page.getByRole('button', { name: 'Undo', exact: true }).click(); await saved(page);
  await expect(page.locator('#paragraphs textarea')).toHaveCount(1);
  await page.locator('#branch-select').selectOption(main); await saved(page);
  await expect(page.getByRole('textbox', { name: 'PASSAGE 1', exact: true })).toHaveValue('Elara found the moonlit gate. The original ending remains.');
});
test('cursor menu is keyboard accessible and cursor actions block during an unapplied edit', async ({ page }) => {
  await ready(page); await cursor(page).focus(); await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Write a passage here', exact: true })).toBeFocused();
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'best-practice']).analyze();
  expect(results.violations.map(v => v.id)).toEqual([]);
  await page.keyboard.press('Escape'); await expect(cursor(page)).toBeFocused();
  await page.getByRole('button', { name: 'Edit passage 1', exact: true }).click();
  await expect(cursor(page)).toBeDisabled(); await expect(page.locator('#cursor-write')).toBeDisabled();
});
