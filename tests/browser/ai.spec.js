import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
const code = 'test-studio-code-with-32-characters';
const original = 'A rescuer faced a lion while searching for a boy in the jungle.';
const fresh = 'He lowered his torch and backed toward the trees, keeping the animal in sight.';
const saved = page => expect(page.locator('#save-status')).toHaveText('Saved in this browser');
const passage = (page, number = 1) => page.getByRole('textbox', { name: `PASSAGE ${number}`, exact: true });
async function setup(page, postHandler) {
  await page.route('**/api/story', async route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { configured: true, model: 'test-model', maxOutputTokens: 900 } });
    return postHandler(route);
  });
  await page.goto('/'); await saved(page);
  await page.getByRole('button', { name: 'Edit passage 1', exact: true }).click(); await passage(page).fill(original);
  await page.getByRole('button', { name: 'Save changes', exact: true }).click(); await saved(page);
  await page.locator('#ai-writing summary').click();
  await expect(page.locator('#ai-connection')).toContainText('OpenAI is configured');
  await page.locator('#ai-access').fill(code);
  await page.locator('#ai-instructions').fill('Continue the rescue without repeating the opening.');
}
const respond = route => route.fulfill({ contentType: 'application/x-ndjson', body: [{ type: 'start', model: 'test-model' }, { type: 'text', text: fresh }, { type: 'done' }].map(JSON.stringify).join('\n') + '\n' });

test('OpenAI continuation previews first, carries actual story/directions, and saves only after review', async ({ page }) => {
  let request;
  await setup(page, async route => { request = route.request(); await respond(route); });
  await page.locator('#ai-generate').click(); await expect(page.locator('#run-status')).toContainText('AI proposal ready'); await saved(page);
  expect(request.postDataJSON().draft).toBe(original); expect(request.postDataJSON().instructions).toContain('rescue');
  expect(request.headers().authorization).toBe(`Bearer ${code}`);
  await expect(passage(page)).toHaveValue(original); await expect(page.locator('#paragraphs textarea')).toHaveCount(1);
  await expect(page.locator('#ai-output #preview')).toHaveText(fresh);
  await page.locator('#ai-apply').click(); await expect(passage(page, 2)).toHaveValue(fresh);
  await expect(page.locator('#ai-generate')).toBeDisabled();
  await passage(page, 2).fill(fresh + ' The boy called from somewhere beyond the ridge.');
  await page.getByRole('button', { name: 'Save changes', exact: true }).click(); await saved(page);
  await page.reload(); await saved(page); await expect(passage(page, 2)).toHaveValue(/boy called/);
  await expect(page.locator('#ai-access')).toHaveValue('');
  const pending = page.waitForEvent('download'); await page.locator('#export').click();
  const backup = await pending; const content = await readFile(await backup.path(), 'utf8'); expect(content).not.toContain(code);
});

test('rewrite recovers after reload, requires review, and Cancel preserves the original passage', async ({ page }) => {
  await setup(page, respond); await page.locator('#ai-mode').selectOption('rewrite');
  await page.locator('#ai-instructions').fill('Make the lion encounter more tense. Keep the missing boy.');
  await page.locator('#ai-generate').click(); await expect(page.locator('#run-status')).toContainText('AI proposal ready'); await saved(page);
  await page.reload(); await saved(page); await expect(page.locator('#preview')).toHaveText(fresh);
  await page.locator('#ai-apply').click(); await expect(passage(page)).toHaveValue(fresh);
  await page.getByRole('button', { name: 'Cancel edit', exact: true }).click(); await saved(page);
  await expect(passage(page)).toHaveValue(original); await expect(page.locator('#paragraphs textarea')).toHaveCount(1);
});

test('new writing makes a delayed AI proposal stale and prevents overwriting it', async ({ page }) => {
  let release;
  const held = new Promise(resolve => { release = resolve; });
  await setup(page, async route => { await held; await respond(route); });
  await page.locator('#ai-generate').click(); await expect(page.locator('#run-status')).toContainText('OpenAI is writing');
  await page.getByRole('button', { name: 'Edit passage 1', exact: true }).click(); await passage(page).fill('My new rescue opening must survive.');
  await page.getByRole('button', { name: 'Save changes', exact: true }).click(); await saved(page);
  release(); await expect(page.locator('#run-status')).toContainText('Draft changed');
  await expect(page.locator('#ai-apply')).toBeDisabled(); await expect(passage(page)).toHaveValue('My new rescue opening must survive.');
});

test('provider failure keeps partial text separate and never falls back to an offline sample', async ({ page }) => {
  await setup(page, route => route.fulfill({ contentType: 'application/x-ndjson', body: [{ type: 'start', model: 'test-model' }, { type: 'text', text: 'Partial rescue' }, { type: 'error', error: 'OpenAI credits are unavailable.' }].map(JSON.stringify).join('\n') + '\n' }));
  await page.locator('#ai-generate').click(); await expect(page.getByRole('alert')).toContainText('credits are unavailable'); await saved(page);
  await expect(page.locator('#preview')).toHaveText('Partial rescue'); await expect(page.locator('#ai-apply')).toBeDisabled();
  await expect(page.locator('#paragraphs textarea')).toHaveCount(1); await expect(passage(page)).toHaveValue(original);
});

test('missing configuration disables AI and an API key is refused in the browser access-code field', async ({ page }) => {
  await page.goto('/'); await saved(page); await page.locator('#ai-writing summary').click();
  await expect(page.locator('#ai-connection')).toContainText('Setup needed'); await expect(page.locator('#ai-generate')).toBeDisabled();
  let calls = 0; await setup(page, route => { calls++; return respond(route); });
  await page.locator('#ai-access').fill('sk-not-a-real-key-never-send-this'); await page.locator('#ai-generate').click();
  await expect(page.getByRole('alert')).toContainText('API key belongs only in Vercel'); expect(calls).toBe(0);
});
