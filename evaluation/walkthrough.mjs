import { mkdir, writeFile } from 'node:fs/promises';
import { BranchEditor } from '../src/history.js';
import { STUDY_TASKS } from '../src/study.js';
import { chromium } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const e = new BranchEditor(), task = STUDY_TASKS[0];
e.edit('Walkthrough: the ridge signal', task.draft.split('\n\n').map((text, i) => ({ id: `demo-${i}`, text })));
e.append('Arun lost the flare.');
let w = e.workspace, v = w.paragraphVersions.find(p => p.id === w.revisions.at(-1).paragraphVersionIds.at(-1));
e.updateFact(e.proposeFact({ paragraphVersionId: v.id, start: 0, end: v.text.length, claim: v.text, entities: ['Arun'] }), {}, 'accepted');
const anchorSource = w.paragraphVersions.find(p => w.revisions.at(-1).paragraphVersionIds.includes(p.id) && p.text.includes(task.anchor));
e.setSteering({ tone: 'tense', pace: 'fast', anchors: [{ id: crypto.randomUUID(), paragraphId: anchorSource.paragraphId, versionId: anchorSource.id, start: anchorSource.text.indexOf(task.anchor), end: anchorSource.text.indexOf(task.anchor) + task.anchor.length, quote: task.anchor, weight: 5, pinned: true, status: 'active' }] });
e.fork('Alternative: seeded continuity conflict'); e.append('Arun carries the flare.');
const review = e.startReview({}, 1000);
for (let n = 1; n <= 100; n++) { e.advanceReview(review, 1000 + n); if (e.workspace.reviewRuns.find(r => r.id === review).status !== 'running') break; }
if (e.workspace.reviewRuns.find(r => r.id === review).findings.length !== 1) throw new Error('Expected the documented seeded conflict.');
await mkdir(new URL('../demo/', import.meta.url), { recursive: true });
await writeFile(new URL('../demo/storyflow-demo.json', import.meta.url), JSON.stringify(e.workspace, null, 2) + '\n');
if (process.argv.includes('--screenshots')) {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    await page.route('**/styles.css', async route => {
      const response = await route.fetch();
      await route.fulfill({ response, body: (await response.text()) + '\n.studio-nav,.writing-dock,.workspace footer{position:static!important}' });
    });
    await page.route('**/api/story', route => route.request().method() === 'GET' ? route.fulfill({ json: { configured: false, model: 'demo-no-inference' } }) : route.abort());
    await page.goto(process.env.STORYFLOW_DEMO_URL || 'http://127.0.0.1:4173/');
    await page.locator('#save-status').filter({ hasText: 'Saved in this browser' }).waitFor();
    page.on('dialog', dialog => dialog.accept());
    await page.locator('#file').setInputFiles({ name: 'demo.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(e.workspace)) });
    await page.waitForFunction(() => document.getElementById('title').value === 'Walkthrough: the ridge signal');
    await mkdir(new URL('../docs/walkthrough/', import.meta.url), { recursive: true });
    for (const [id, name] of [['draft', '01-editor'], ['history', '02-branches']]) await page.locator(`#${id}`).screenshot({ path: fileURLToPath(new URL(`../docs/walkthrough/${name}.png`, import.meta.url)) });
    await page.getByRole('button', { name: 'Inspect both passages', exact: true }).click();
    await page.locator('#review-evidence').screenshot({ path: fileURLToPath(new URL('../docs/walkthrough/03-evidence.png', import.meta.url)) });
    await context.close();
  } finally { await browser.close(); }
}
console.log('Created the original-fiction demo with two branches, pinned steering, approved memory and a seeded review finding. No AI calls.');
