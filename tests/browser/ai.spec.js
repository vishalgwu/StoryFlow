import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
const code = 'test-studio-code-with-32-characters';
const original = 'A rescuer faced a lion while searching for a boy in the jungle.';
const fresh = 'He lowered his torch and backed toward the trees, keeping the animal in sight.';
const saved = page => expect(page.locator('#save-status')).toHaveText('Saved in this browser');
const passage = (page, number = 1) => page.getByRole('textbox', { name: `PASSAGE ${number}`, exact: true });
async function setup(page, postHandler) {
  await page.route('**/api/story', async route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { configured: true, model: 'test-model', maxOutputTokens: 2000 } });
    return postHandler(route);
  });
  await page.goto('/'); await saved(page);
  await page.getByRole('button', { name: 'Edit passage 1', exact: true }).click(); await passage(page).fill(original);
  await page.getByRole('button', { name: 'Save changes', exact: true }).click(); await saved(page);
  await page.locator('#ai-writing > summary').click();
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
  await expect(page.locator('#branch-select option')).toHaveCount(1);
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
  let request;
  await setup(page, async route => { request = route.request().postDataJSON(); await respond(route); });
  await chooseCursor(page, 5); await page.locator('#ai-mode').selectOption('rewrite');
  await page.locator('#ai-instructions').fill('Make the lion encounter more tense. Keep the missing boy.');
  await page.locator('#ai-generate').click(); await expect(page.locator('#run-status')).toContainText('AI proposal ready'); await saved(page);
  expect(request.draft).toBe(original); expect(request.passage).toBe(original);
  await expect(page.locator('#branch-select option')).toHaveCount(1);
  await page.reload(); await saved(page); await expect(page.locator('#preview')).toHaveText(fresh);
  await page.locator('#ai-apply').click(); await expect(passage(page)).toHaveValue(fresh);
  await page.getByRole('button', { name: 'Cancel edit', exact: true }).click(); await saved(page);
  await expect(passage(page)).toHaveValue(original); await expect(page.locator('#paragraphs textarea')).toHaveCount(1);
});

async function chooseCursor(page, index) {
  await page.locator('#story-cursor').focus(); await page.keyboard.press('Home');
  for (let i = 0; i < index; i++) await page.keyboard.press('ArrowRight');
}
const prefix = 'A rescuer faced a lion';
const continuation = '. The animal watched him in silence.';
const cursorResponse = route => route.fulfill({ contentType: 'application/x-ndjson', body: [{ type: 'start', model: 'test-model' }, { type: 'text', text: continuation }, { type: 'done' }].map(JSON.stringify).join('\n') + '\n' });

test('OpenAI uses the earlier cursor prefix, joins a cut passage after approval, and preserves both branches on reload', async ({ page }) => {
  let request;
  await setup(page, async route => { request = route.request().postDataJSON(); await cursorResponse(route); });
  const main = await page.locator('#branch-select').inputValue();
  await chooseCursor(page, 5);
  await expect(page.locator('#ai-cursor-target')).toContainText('after word 5');
  await page.keyboard.press('Enter'); await page.locator('#cursor-ai').click();
  await expect(page.locator('#ai-instructions')).toBeFocused();
  await expect(page.locator('#cursor-position')).toContainText('word 5');
  await page.locator('#ai-generate').click(); await expect(page.locator('#run-status')).toContainText('AI proposal ready'); await saved(page);
  const child = await page.locator('#branch-select').inputValue(); expect(child).not.toBe(main);
  expect(request.draft).toBe(prefix); expect(request.context).toContain(prefix);
  expect(request.context).not.toContain('searching for a boy');
  await expect(passage(page)).toHaveValue(prefix); await expect(page.locator('#branch-select option')).toHaveCount(2);
  await page.reload(); await saved(page); await expect(page.locator('#proposal-origin')).toContainText('source cursor 5/13');
  await page.locator('#ai-apply').click(); await expect(passage(page)).toHaveValue(prefix + continuation);
  await page.getByRole('button', { name: 'Save changes', exact: true }).click(); await saved(page);
  await expect(page.locator('#paragraphs textarea')).toHaveCount(1);
  await page.locator('#branch-select').selectOption(main); await saved(page); await expect(passage(page)).toHaveValue(original);
  await page.reload(); await saved(page); await page.locator('#branch-select').selectOption(child); await saved(page);
  await expect(passage(page)).toHaveValue(prefix + continuation);
  await page.locator('#undo').click(); await saved(page); await expect(passage(page)).toHaveValue(prefix);
  await page.locator('#branch-select').selectOption(main); await expect(passage(page)).toHaveValue(original);
});

test('switching away and back while a cursor continuation runs makes the proposal stale', async ({ page }) => {
  let release;
  const held = new Promise(resolve => { release = resolve; });
  await setup(page, async route => { await held; await cursorResponse(route); });
  const main = await page.locator('#branch-select').inputValue();
  await chooseCursor(page, 5); await page.locator('#ai-generate').click();
  await expect(page.locator('#run-status')).toContainText('OpenAI is writing from the cursor');
  const child = await page.locator('#branch-select').inputValue();
  await page.locator('#branch-select').selectOption(main); await saved(page);
  await page.locator('#branch-select').selectOption(child); await saved(page);
  release(); await expect(page.locator('#run-status')).toContainText('Draft changed');
  await expect(page.locator('#ai-apply')).toBeDisabled(); await expect(passage(page)).toHaveValue(prefix);
  await page.locator('#branch-select').selectOption(main); await expect(passage(page)).toHaveValue(original);
});

test('cancelled cursor generation recovers safely and retry still joins the same cut passage', async ({ page }) => {
  let release, started, count = 0;
  const held = new Promise(resolve => { release = resolve; }), received = new Promise(resolve => { started = resolve; });
  await setup(page, async route => {
    if (++count === 1) { started(); await held; await cursorResponse(route).catch(() => {}); }
    else await cursorResponse(route);
  });
  const main = await page.locator('#branch-select').inputValue();
  await chooseCursor(page, 5); await page.locator('#ai-generate').click(); await received;
  await page.locator('#stop').click(); release();
  await expect(page.locator('#run-status')).toContainText('AI output was not applied'); await saved(page);
  await page.reload(); await saved(page); await expect(passage(page)).toHaveValue(prefix);
  await expect(page.locator('#ai-apply')).toBeDisabled();
  await page.locator('#ai-access').fill(code); await page.locator('#ai-generate').click();
  await expect(page.locator('#run-status')).toContainText('AI proposal ready');
  await expect(page.locator('#branch-select option')).toHaveCount(2);
  await page.locator('#ai-apply').click(); await expect(passage(page)).toHaveValue(prefix + continuation);
  await page.getByRole('button', { name: 'Save changes', exact: true }).click(); await saved(page);
  await page.locator('#branch-select').selectOption(main); await expect(passage(page)).toHaveValue(original);
});

test('OpenAI can start from the beginning with a premise while preserving the original story', async ({ page }) => {
  let request;
  await setup(page, async route => { request = route.request().postDataJSON(); await respond(route); });
  const main = await page.locator('#branch-select').inputValue();
  await chooseCursor(page, 0); await page.locator('#ai-instructions').fill('A rescuer searches a jungle at night. Write a different opening.');
  await page.locator('#ai-generate').click(); await expect(page.locator('#run-status')).toContainText('AI proposal ready'); await saved(page);
  expect(request.draft).toBe(''); expect(request.context).not.toContain(original);
  await expect(page.locator('#paragraphs textarea')).toHaveCount(0);
  await page.locator('#ai-apply').click(); await expect(passage(page)).toHaveValue(fresh);
  await page.getByRole('button', { name: 'Save changes', exact: true }).click(); await saved(page);
  await page.locator('#branch-select').selectOption(main); await expect(passage(page)).toHaveValue(original);
});

test('invalid access code or an empty beginning request never forks or calls OpenAI', async ({ page }) => {
  let calls = 0;
  await setup(page, route => { calls++; return respond(route); });
  await chooseCursor(page, 0); await page.locator('#ai-instructions').fill('');
  await page.locator('#ai-access').fill('short'); await page.locator('#ai-generate').click();
  await expect(page.getByRole('alert')).toContainText('private studio access code');
  await page.locator('#ai-access').fill(code); await page.locator('#ai-generate').click();
  await expect(page.getByRole('alert')).toContainText('opening or premise');
  await expect(page.locator('#branch-select option')).toHaveCount(1); await expect(passage(page)).toHaveValue(original);
  expect(calls).toBe(0);
});

test('an earlier paragraph boundary appends a new passage and keeps the old later passages on the source branch', async ({ page }) => {
  let request;
  await setup(page, async route => { request = route.request().postDataJSON(); await respond(route); });
  await page.locator('#add').click(); await passage(page, 2).fill('The original later scene must not enter the new prompt.');
  await page.getByRole('button', { name: 'Save changes', exact: true }).click(); await saved(page);
  const main = await page.locator('#branch-select').inputValue();
  await chooseCursor(page, 13); await page.locator('#ai-generate').click();
  await expect(page.locator('#run-status')).toContainText('AI proposal ready');
  expect(request.draft).toBe(original); expect(request.context).not.toContain('original later scene');
  await page.locator('#ai-apply').click(); await expect(passage(page, 2)).toHaveValue(fresh);
  await expect(passage(page)).toHaveValue(original);
  await page.getByRole('button', { name: 'Save changes', exact: true }).click(); await saved(page);
  await page.locator('#branch-select').selectOption(main); await expect(passage(page, 2)).toHaveValue('The original later scene must not enter the new prompt.');
});

test('an oversized joined continuation keeps the proposal and never opens an invalid edit', async ({ page }) => {
  const long = 'x'.repeat(19990);
  await setup(page, route => route.fulfill({ contentType: 'application/x-ndjson', body: [{ type: 'start', model: 'test-model' }, { type: 'text', text: long }, { type: 'done' }].map(JSON.stringify).join('\n') + '\n' }));
  await chooseCursor(page, 5); await page.locator('#ai-generate').click();
  await expect(page.locator('#run-status')).toContainText('AI proposal ready'); await saved(page);
  await page.locator('#ai-apply').click();
  await expect(page.getByRole('alert')).toContainText('joined passage exceeds 20,000');
  await expect(passage(page)).toHaveValue(prefix); await expect(passage(page)).toHaveAttribute('readonly', '');
  await expect(page.locator('#preview')).toHaveText(long); await expect(page.locator('#ai-apply')).toBeEnabled();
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
  await page.goto('/'); await saved(page); await page.locator('#ai-writing > summary').click();
  await expect(page.locator('#ai-connection')).toContainText('Setup needed'); await expect(page.locator('#ai-generate')).toBeDisabled();
  let calls = 0; await setup(page, route => { calls++; return respond(route); });
  await page.locator('#ai-access').fill('sk-not-a-real-key-never-send-this'); await page.locator('#ai-generate').click();
  await expect(page.getByRole('alert')).toContainText('API key belongs only in Vercel'); expect(calls).toBe(0);
});
