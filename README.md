# StoryFlow

A local-first writing studio for individual fiction writers: edit safely, explore alternative branches, inspect evidence-linked story memory, and review optional OpenAI writing before accepting it.

[Live studio](https://storyflow-virid.vercel.app/) · [Verification](VERIFICATION.md) · [Release notes](RELEASE_NOTES.md) · [Original project blueprint](Story-Steer-Project-Handoff.pdf)

## Project status

**Version: 0.14.1. Goal audit: December 6, 2026.**

The editor and local recovery workflows are implemented. The full explainable AI-writing product described in the blueprint is **not finished**. Visual steering controls and a counterbalanced comparison workflow are implemented; an original-story technical pilot is recorded, but live-model and independent-writer outcomes are uncollected, and memory now includes optional embedding retrieval and approved extractive recaps; continuity review remains a conservative local rules engine. There is no measured whole-project completion percentage.

OpenAI continuation and passage rewriting are implemented behind a server-side API, but a real account/model writing test has not been completed. At this audit, the production API reported:

```text
STORYFLOW_ACCESS_CODE must contain 24–512 characters.
```

This is a dated deployment finding, not a permanent feature limitation. Fix the Production variable and redeploy; use **AI writing → Check connection** to see the current status. A configured status establishes the presence of required settings, not valid OpenAI credits, model access, or writing quality.

Earlier releases described Phases 0–5 as complete **for their narrowed local-preview scopes**. That does not mean the original Phase 5 steering experiment, writer study, or full product release gate is complete. Historical evidence remains in RELEASE_NOTES and VERIFICATION; this README describes the current implementation.

## What works, and what does not

| Area | Implemented now | Remaining against the project goal |
| --- | --- | --- |
| Editor and saved stories | Blank new stories; saved-story selector; individual-story deletion and recovery cleanup; title/passage editing; explicit save/cancel; IndexedDB autosave; recovery and undo/redo | Broader real-writer usability checks |
| Story cursor | Movable ⊕ cursor; keyboard/pointer control; manual, demo and OpenAI continuation at an earlier word; safe prefix branches | Real-writer cursor/anchor usability checks |
| Branches and history | Immutable revisions, named/archived branches, nested explorer, prose and saved-steering comparison, restore, versioned export/import | Broader human usability checks |
| OpenAI writing | Continuation at the selected cursor; selected-passage rewriting; directions/references; prepared memory context; streaming proposals; approval before saving; cancellation and stale-output checks | Production setup and a genuine end-to-end model/account test; real-story quality evaluation |
| Story memory | Approved facts, exact evidence, branch/time/character scope, BM25 search, optional OpenAI embedding lookup, source-versioned extractive recaps, stale handling, locks and inspectable context | Real-account retrieval quality measurement, broader extraction and held-out story evaluation |
| Continuity review | Bounded cited checks for possession, ability, explicit knowledge, eye/hair color and birthplace; limited title/pocket paraphrases; approval before repairs | Pronouns, general aliases/world rules, ambiguous chronology and held-out evaluation; general narrative understanding is not implemented |
| Visual steering | Exact text anchors, weights 1–5, pins, six tones, three pace choices, conservative edit remapping, branch settings, immutable request snapshots and revision comparison | Measured effects on real model output; prompt-box-versus-steering experiment |
| Generation records and cost | Durable AI attempts with exact prompts/version, context, settings, output/errors and revision links; provider-reported tokens, server/browser timing, recorded-rate cost calculation, per-run/project export | Genuine account acceptance; invoice reconciliation, broader pricing coverage and service-wide spending controls |
| Privacy and release evidence | Server-side API key, private studio code, safe text rendering, validated imports, local backups, automated checks | Manual accessibility/browser checks, representative performance measurements, writer study and final demo materials |

The ⊕ cursor selects **where to write**. It does not change a model's internal attention. The **Demo sample** action inserts generic local practice text; it is not a plot-aware AI engine and is separate from OpenAI writing.

## Run locally

Use Node.js **22 or newer**; CI uses Node.js 24. Install dependencies from the committed lockfile:

```bash
npm ci
npm start
```

Open <http://127.0.0.1:4173>. Basic editing, branching, memory and local review work without an OpenAI key. The Node server is needed to load the app and to proxy optional AI requests; there is no service-worker guarantee that the hosted page reloads without a network connection.

For AI writing, copy `.env.example` to **`.env.local` in the project root**, then fill in your own values:

```dotenv
OPENAI_API_KEY=
STORYFLOW_ACCESS_CODE=
OPENAI_MODEL=gpt-6.2-sol
```

On PowerShell, `Copy-Item .env.example .env.local` creates the template; edit it privately. Restart `npm start` after changing values. Existing process environment variables take priority; `.env.local` is loaded before the fallback `.env`. Secret environment files are gitignored. Do not commit credentials or put them in a public/client-prefixed variable.

## Configure and deploy on Vercel

The existing deployment is connected to [vishalgwu/StoryFlow](https://github.com/vishalgwu/StoryFlow), production branch `main`. The hosted editor stores stories in your browser, not in a Vercel database.

In **Vercel → StoryFlow → Settings → Environment Variables**, configure these for **Production**:

| Variable | Required | Value |
| --- | --- | --- |
| `OPENAI_API_KEY` | Yes, for AI writing | Your OpenAI API key; store as Secret |
| `STORYFLOW_ACCESS_CODE` | Yes, for AI writing | Your own random private code, 24–512 characters; store as Secret |
| `OPENAI_MODEL` | No | Exact OpenAI model ID; defaults to `gpt-6.2-sol` |

Use the exact names. A duplicated or misspelled model-variable name is ignored. Add separate Preview configuration only if you need AI on previews; do not expose production credentials to untrusted preview code.

**Save the variables and redeploy.** Existing deployments do not acquire changed settings automatically. In the app, expand **AI writing · Continue or rewrite**, choose **Check connection**, then enter only your private **studio access code**. Never paste the OpenAI API key into the app or chat. The default model is documented by [OpenAI](https://developers.openai.com/api/docs/models/gpt-6.2-sol); actual permissions and billing depend on your account.

The build/deployment settings are defined in `vercel.json`:

| Setting | Value |
| --- | --- |
| Framework | Other / `null` |
| Install | `npm ci` |
| Build | `npm run build` |
| Public output | `dist/` |
| Server function | `api/story.js`, maximum duration 60 seconds |

`build.mjs` copies 17 explicitly allowlisted public assets. Server implementation, environment files, tests and repository documents are excluded from static output. Vercel separately bundles the AI function and its server-only dependencies. The localhost HTTP server is not deployed. API configuration, errors and streams use `no-store` caching.

### Setup troubleshooting

| Symptom | Check |
| --- | --- |
| Missing/empty key diagnostic | Save a non-empty `OPENAI_API_KEY` for Production, then redeploy |
| Access-code length diagnostic | Edit the **value** of `STORYFLOW_ACCESS_CODE` to 24–512 characters, save for Production and redeploy |
| Unauthorized request | Enter the studio code matching that deployment, not the OpenAI key |
| OpenAI credits/rate-limit error | Check OpenAI project billing and limits; changing Vercel variables does not add OpenAI credits |
| Model/key error | Check `OPENAI_MODEL`, account access and API-key permissions |
| AI action disabled | Check connection and finish/cancel the active paragraph edit or running operation |
| Story missing on another URL/device | Browser storage is origin-specific; export from the original origin and import the project backup |

The public setup diagnostic reports failing requirements without showing secret values. It is not an authenticated model-health or billing probe.

## Writing workflow

### Start, edit and preserve stories

1. Choose **+ New story** above the editor to start a blank draft. Your previous story stays in **Your stories**.
2. Name the story, write through **⊕ Write here**, or choose **Edit passage**. Select **Save changes** to commit or **Cancel edit** to discard the working edit.
3. Wait for the saved indicator. Unapplied paragraph edits are checkpointed for recovery but are not silently accepted.
4. Use **Your stories → Open story** to switch. Finish/cancel an active paragraph edit first.
5. Export each project regularly. A project export contains that story's history, not the whole saved-story library.

### Use the circle and branches

Move ⊕ by dragging, clicking a word, or using arrow keys and Home/End. Return it to the end with the dedicated control or double-click. Manual writing or the local demo at an earlier position creates a prefix branch and preserves the original ending.

Name, open, compare, rename, archive/reopen and restore branches through the explorer. Restore creates a recovery revision rather than erasing later work. OpenAI continuation now uses the selected circle position too. An earlier point creates a saved alternative branch before the request; only the prefix and its eligible memory context are sent. The original ending remains on the source branch. A failure or cancellation keeps the prefix branch available, and you can return to the original in Branches.

### Continue or adjust with OpenAI

**Quick continuation:** apply your edit with **Save changes**, then choose **Continue with AI** in the writing bar. It opens setup details if the server needs attention, or focuses the private studio code if missing. Once ready, it generates from the current ⊕ cursor; leave the circle at the end to advance the story. Saving an edit does not itself make a paid request.

For directions, references or rewriting, use the expanded controls instead:

1. Move ⊕ to the desired word, or leave it at the end. Open **AI writing · Continue or rewrite** and enter the studio access code. The circle menu also has **AI writing from here**, which opens the panel without generating yet.
2. Choose **Continue from story cursor**, or **Rewrite a selected passage** and select the target.
3. Add directions/references. An empty story can start from a premise in this field; rewriting requires a non-empty passage and directions.
4. Choose **Generate with OpenAI**. The current draft, prepared branch memory, directions and selected passage are sent to the server and OpenAI.
5. Read the streamed proposal in the AI panel. If the cursor cut through a passage, reviewing joins the new text to its prefix; at a paragraph boundary it opens a new passage. At the beginning, supply a premise in Directions and references. Rewriting ignores the cursor and uses the selected passage. **Review AI text in editor** opens it as an unapplied edit. Adjust it, then choose **Save changes** or **Cancel edit**.

Stop attempts to abort the provider request. Failed, interrupted or stale output stays separate and can be exported; it is not automatically saved over your story or replaced by an offline template. A changed prose revision/branch blocks applying a completed stale proposal, including switching away and back while the request runs. The original cursor and join target recover with the proposal; retrying an unchanged cut branch preserves the join target. For an appended continuation, cancel can leave an empty new passage; undo can recover the previous draft.

**A useful live acceptance case:** start `Man and Wild` with a rescuer entering the jungle at night to find a missing boy and encountering a lion. Ask for a new tense scene that continues the search without repeating the opening. Verify that the proposal is relevant, does not become a generic traveler sample, preserves the saved draft until approval, and can be rewritten/cancelled. This is a test to perform with the configured account, not a claimed paid-test result.

### Inspect memory and review continuity

Propose or extract saved evidence, inspect its exact source, then approve/edit/dismiss it. Facts, inferences and author plans remain separate. Set narrative time, character knowledge and relevant entities; **Prepare context** shows included/omitted facts and reasons. Eligible locked facts cannot be silently dropped to fit the local context budget.

Memory extraction uses sentence/keyword rules. Retrieval uses entities, keywords and a small synonym list, not learned embeddings. Character-knowledge filtering applies to memory eligibility; it does not redact the full source draft sent to OpenAI or guarantee the model's adherence.

Choose a passage range for **Continuity review**. Inspect both citations, edit a proposed repair, then apply, dismiss or mark an intentional exception. Supported patterns cover explicit possession, can/cannot, knowledge, eye/hair color and birthplace statements for named characters, plus limited titles and pocket/hand/bag paraphrases. Dialogue, possible state changes, revelations and chronology cues lead to abstention. Pronouns, general aliases and broader world logic remain limited. No findings does not prove consistency. The reviewer is local and does not call OpenAI.

## Architecture and data boundaries

```mermaid
flowchart LR
    Writer[Writer] --> UI[Browser writing studio]
    UI <--> Store[IndexedDB stories and history]
    UI <--> Backup[Project JSON backups]
    UI -->|Explicit AI request and studio code| API[Authenticated Node.js API]
    API -->|Server-held API key| OpenAI[OpenAI Responses API]
    OpenAI -->|Streamed text| API
    API -->|Unapplied proposal| UI
```

The frontend uses native JavaScript modules, HTML/CSS, IndexedDB and Web Locks. The server uses AI SDK **7.1.1** and OpenAI provider **4.0.130**, pinned in the lockfile. Requests go directly to OpenAI; there is no AI Gateway billing dependency or hosted story database.

| Location | Responsibility |
| --- | --- |
| `src/app.js` | UI coordination, working edits, AI proposals and serialized saving |
| `src/domain.js`, `src/history.js` | Validation, immutable revisions, branch rules and migrations |
| `src/cursor.js`, `src/canvas.js`, `src/navigation.js` | Word cursor, writing surface and navigation |
| `src/explorer.js` | Branch/revision inspection and prose comparison |
| `src/memory.js`, `src/memoryui.js` | Evidence, approval, scoped retrieval and context inspection |
| `src/review.js`, `src/reviewui.js` | Bounded local review, citations, decisions and safe patches |
| `src/session.js`, `src/storage.js` | Validated recovery envelopes and transactional story storage |
| `src/generation.js` | Local demo and operation ownership |
| `src/live-ai.js` | Browser decoding of the bounded AI stream |
| `api/story.js`, `server/story-ai.js` | Authenticated OpenAI endpoint, validation and server-side streaming |
| `server.mjs` | Loopback development server and local environment loading |
| `build.mjs`, `deployment.mjs`, `vercel.json` | Public asset packaging, headers and hosting configuration |
| `tests/`, `evaluation/` | Regression checks and reproducible synthetic evaluation |

See [architecture decisions](docs/architecture.md). Its dated milestone sections describe historical local-only versions; the v0.8.0 addendum and current code describe the AI backend.

### Semantic lookup and approved recaps

Memory preparation works locally by default. BM25 term weighting, entity matches and the existing synonym lexicon rank eligible approved facts. Approval, branch, evidence freshness, narrative time and character knowledge are checked before ranking. Locked facts retain priority and block a request when their required budget cannot fit.

For meaning-based lookup, enter a topic in **Memory → Relevant entities or topic**, then choose **Semantic lookup with OpenAI**. This explicit action sends the query and eligible fact claims/entities to the authenticated `/api/memory` endpoint, using the studio code entered in AI writing. It uses `text-embedding-3-small` at 256 dimensions, then combines 80% nonnegative cosine similarity with 20% normalized BM25 relevance. Embeddings are not returned to or stored by the browser. Scores, model, token usage, measured lookup time and a dated cost estimate are shown; [OpenAI lists this embedding model’s pricing](https://developers.openai.com/api/docs/models/text-embedding-3-small). This action uses API credits separately from writing generation.

The lookup snapshot is reused without another request while the project, branch, revision, query, eligible facts, time and viewpoint stay unchanged. Changed scope invalidates it; late results are discarded. Failure or Stop leaves local retrieval usable, and Stop may still incur charges. The cache is for the current open page, not a permanent vector index. A subsequent writing run captures the applied lookup receipt/rankings in its permanent context record. No semantic request runs automatically when preparing context or writing.

Choose **Build recap from prepared facts** to create a pending extract of 2–20 eligible, unlocked approved facts (up to 3,000 characters). Inspect each original source, then **Approve recap**. Check **Use approved recaps to compact context** and prepare again. Recaps are exact extracts of approved claims, not model-written chapter summaries; they introduce no new statements. They replace repeated per-fact boilerplate with compact source-linked lines. Locked facts are always included explicitly and are not compacted away.

Recap records/decisions survive branch changes and export/import. Each has fixed source fact versions, source revision, narrative time and viewpoint. Source edits or changed fact decisions make a recap stale; build a fresh one rather than silently relinking it. Parent decisions after a fork do not rewrite the child’s snapshot. A recap is used only at its captured time/viewpoint and only while every source remains eligible. At most one approved recap is used in a context; the manifest still lists each represented fact and its inclusion reason.

### Steer the next AI proposal

1. Select words in the visible story and choose **Steer selected text**. You can also open **AI writing → Visual steering** and select exact text in its source passage box using the keyboard or mouse.
2. Choose a weight from **1–5** and optionally **Pin reference**, then **Add selected anchor**. Up to 12 anchors are saved per branch, with at most 300 characters each. Highlights identify active references; pinned references have a double underline.
3. Set **Tone** (neutral, warm, dark, hopeful, tense or lyrical) and **Pace** (slow, balanced or fast). Settings autosave in this browser, survive project export/import, and are inherited when forking. Reset affects the active branch only.
4. Inspect the prompt mapping before generating. Weights rank reference emphasis, not repetition frequency. Pins ask the model to respect a detail and preserve the exact phrase when rewriting a passage containing it; the server rejects a rewrite that loses that phrase. Pins do not lock manual edits or guarantee semantic consistency.
5. Generate normally. Each proposal stores the exact settings used. Changes made while it streams affect the next request. Review the captured settings in the proposal, and inspect saved settings in revision history or the before/after comparison.

Safe edits outside an anchor move it with its text. Edits through a reference, deletion or ambiguous repeated matches mark it **Needs review**. Select fresh source text and use **Relink to selection**, or remove the anchor. A stale pinned reference blocks generation; a stale unpinned reference is omitted. A pin beyond an earlier story cursor also blocks before a branch or request is created, so discarded future text is not sent as steering.

These controls shape the prompt. They do not directly manipulate model attention, and no measured writing-quality improvement is claimed. The local **Demo sample** does not interpret steering settings. Restoring or undoing prose restores the target revision’s saved steering snapshot; settings-only changes do not create prose revisions.

### Inspect AI history, tokens, cost and timing

Open **Branches → AI run history** (the history panel is just below branches/revision comparison), or scroll to **AI run history**. Filter by all/current branches, select a run, inspect its output and complete provenance, or choose **Export selected AI run**. A full project export includes every saved run.

- Each validated writing request is saved before it is sent. Records retain the provider, requested/configured/reported model, exact prompt and prompt version, directions, draft, selected passage, cursor, steering, prepared memory context, original output, errors, finish reason and accepted revision IDs. Replacing a proposal, editing accepted text, undoing or switching branches does not erase previous runs. The original model output stays separate from the writer’s accepted revision.
- Input/output/total, cached-input, cache-write and reasoning counts come from the provider through the installed SDK. Cached input is part of input; reasoning is part of output. Missing fields show **unavailable**, not guessed counts. Server duration and first-text latency use a monotonic clock; browser elapsed/first-text timing is measured separately and includes local preparation, network and checkpoint delays.
- **Calculated cost** uses actual reported token counts and the stored pricing model/rates/date, with cached-input discounts, separately priced 30-minute/12-hour cache writes when reported, and reasoning counted once. Standard short-context rates for `gpt-6.2-sol`, `gpt-6.2-astra` and `gpt-6.1-sol` were checked on December 5, 2026 against [OpenAI’s pricing table](https://developers.openai.com/api/docs/pricing). These estimates are not invoice charges and do not include account discounts, taxes or other services. Unknown models, missing billing inputs, cache writes without a complete 30-minute/12-hour split, long contexts or an unexpected service tier show unavailable cost. The app requests the default service tier explicitly. Existing records keep their original rates after code/pricing changes.
- Failed or rejected output can still incur charges; its reported usage is retained when received. Stop, disconnect and reload can prevent a final receipt from reaching the browser. Those runs retain available checkpointed output and mark missing usage/cost unavailable. Totals show the known subtotal and counts of unavailable runs. Import and reload mark unfinished runs interrupted; it never silently resumes or accepts them.

History is durable browser/project data, not a cloud billing ledger. Browser data can be cleared or lost, so export backups. History is capped at 500 runs and 20 MB per project, with space reserved for pending output; limits block a new request rather than silently deleting earlier evidence. The feature applies to new requests after this release. The offline demo has its existing fixture provenance and makes no paid model calls.

### Persistence and privacy

- IndexedDB is scoped to the browser profile and origin. Localhost, production, preview URLs and custom domains have separate data. Browser storage can be cleared or evicted; it is not cloud backup.
- A Web Lock permits one editing tab per origin. Other tabs can inspect/export and must reload after the owner closes to gain editing access. Browsers without Web Locks open read-only.
- Portable project format is schema 7; schemas 1–6 migrate on import. Older projects retain their prose, settings and run history; no recaps, historical runs or token counts are invented. It preserves committed prose, branches, immutable history, memory evidence, review decisions, steering settings, permanent AI run records and source-linked recap decisions. Internal recovery format 2 also retains a working edit and the current proposal.
- Accepted AI text is a writer-approved **manual revision**, linked to its AI run and captured steering snapshot. New runs retain their original requests, prompts, settings, outputs and usage receipts independently of the replaceable proposal panel. Project JSON includes these records even if a proposal was never accepted; it excludes the studio code and API credentials. Older untracked proposals remain recoverable in the current session but cannot be backfilled into trustworthy historical usage records.
- The app does not persist the studio code in its own storage. It remains in the current tab's input; browser password-manager behavior is separate. Only the server receives the code; it is not sent to OpenAI.
- The writing server sends `store: false` to OpenAI Responses. This requests no stored Responses object; it is not a promise of zero provider retention. Embedding lookup uses the normal embeddings API and provider data policies. Ordinary application errors omit API credentials and provider traces.
- Story/model content is rendered as text, and imports are validated before replacement. No arbitrary provider endpoints, review shell tools or automatic publishing actions are exposed.
- Select a story in **Your stories**, then choose **Delete story** and confirm its title and ID. Deletion permanently removes its local passages, branches, revision/Undo history, AI run records, memory, recaps and continuity reviews. Recovery/import backups, foreign proposals and legacy Undo/Redo copies referencing it are removed from other saved stories in the same transaction. There is no trash or Undo for deletion; export a backup first if needed.
- Deleting an inactive story keeps the current one open. Deleting the active story opens the most recently saved survivor; deleting the last story creates a clean blank. Pending saves finish first; storage/validation failures roll back the deletion. Editing, generation, semantic lookup, running reviews and read-only tabs block deletion. The editor reloads after success to discard old previews/caches; connected read-only tabs refresh too.
- A content-free deleted-ID marker blocks stale checkpoints from resurrecting a story. Explicitly confirming an exported-backup import can restore that ID. The marker retains no prose, title or model output. Deletion affects this browser origin only: downloaded exports, independent copies on other origins/devices and provider-held data are outside its scope. It is not a forensic disk-erasure guarantee.

### Current limits

| Boundary | Limit |
| --- | --- |
| Saved library | 50 stories per browser origin |
| Project history/export | 20 MB; 50 branches; 5,000 revisions; 20,000 paragraph versions |
| Each prose revision | 2 MB; 200 paragraphs; 20,000 characters per paragraph |
| Branch undo/redo pointers | Up to 50 action pointers; immutable history is not pruned |
| Memory | 2,000 fact versions; 500 current facts per branch; 200 recap versions total / 50 current recaps per branch |
| Semantic lookup | 500 eligible facts; 2,000 characters per item; 200,000 UTF-8 input bytes; 20-second timeout; no retries; one parallel SDK call |
| Review history | 100 runs; 200 intentional exceptions |
| AI request text | Draft 40,000 characters; context 20,000; directions 2,000; selected passage 20,000 |
| AI run history | 500 runs per project; the shared 20 MB project limit still applies; no silent pruning |
| Steering | 12 anchors per branch; 300 characters per quote; integer weights 1–5 |
| AI HTTP body / output | 256,000 request bytes; 20,000 output characters |
| AI output budget / timeout | 2,000 tokens including reasoning; 45 seconds; no automatic retries |

GPT-5/6 model IDs currently receive low reasoning effort. Model permissions, behavior and charges depend on the configured OpenAI account. Stopping a request does not undo charges for already processed tokens. The repetition guard rejects unchanged rewrites and continuations repeating substantial saved sentences; it is not a semantic quality guarantee.

The shared studio code, one-active-request guard and ten-second cooldown protect the private-studio workflow. The guard is **per function instance**, not distributed rate limiting or an account-level spending cap. Configure OpenAI project spend controls; add stronger service-wide controls and per-user authorization before supporting a broader multi-user service. The app reports provider token counts and measured timing when available. Cost is calculated from recorded Standard list prices and is not an invoice amount; service-wide spending enforcement remains unimplemented.

## Verification and supported scope

| Evidence | Current result | What it does not establish |
| --- | --- | --- |
| `npm run check` | Syntax/build-integrity checks, 117 Node tests, 46 development fixtures and a three-story technical pilot | Real account permissions, model quality or whole-product completion |
| Browser regression suite | 100 scenarios in the Chrome regression suite; 36 release/study checks across four Windows browser engines | Every browser/device or a human usability study |
| Continuity development fixtures | 36 cases: 13 TP, 0 FP, 2 FN, 21 TN; precision 100%, recall 86.7%; emitted citations exact | General continuity accuracy; cases are synthetic and known during development |
| Memory development fixtures | 10/10 expected inclusion decisions | Semantic ranking quality or retrieval performance on real fiction |
| OpenAI transport/UI tests | Mock responses, including the real SDK decoding OpenAI Responses events | A successful billed request with the owner's key |
| Accessibility | Axe audits, keyboard paths, 320px reflow, enlarged CSS fonts and reduced-motion checks | WCAG certification or completed screen-reader/browser-zoom studies |

Browser evidence covers Chrome/Edge, Playwright Firefox and the Windows WebKit port, plus Chrome in Linux CI. WebKit is not actual Safari. Native Chrome inspection covers comparison-page setup at 200%/400% zoom. VoiceOver/NVDA, actual Safari and representative long-project performance still need dedicated verification; see [manual-testing evidence](docs/manual-testing.md). OpenAI is the only implemented live provider; the local Demo sample is not another model provider.

Run checks with no paid inference:

```bash
npm run check
npm run build
```

Stop any already-running localhost server before browser tests; Playwright starts its own isolated server. On Windows with Chrome installed:

```powershell
$env:STORYFLOW_BROWSER_CHANNEL='chrome'
$env:STORYFLOW_SERVE_DIST='1'
npm run test:browser
```

Alternatively, install Playwright Chromium with `npx playwright install --with-deps chromium` and run `STORYFLOW_SERVE_DIST=1 npm run test:browser` on a compatible Unix shell. CI uses the runner's installed Chrome to avoid an unnecessary browser-package download. Browser test servers clear AI credentials; regression tests do not spend real API credits. Reports are ignored locally and retained by CI for seven days.

Try the [release walkthrough](https://storyflow-virid.vercel.app/walkthrough.html) and [comparison pilot](https://storyflow-virid.vercel.app/study.html). The [Phase 5 protocol and results](docs/phase5-study.md) separate collected technical observations from uncollected human/model outcomes. Private study exports belong in ignored `evaluation/private/`.

Details: [verification](VERIFICATION.md), [evaluation methods/results](docs/evaluation.md), [accessibility evidence](docs/accessibility.md), and [release history](RELEASE_NOTES.md).

## Remaining work, in delivery order

This is the gap list against the [original blueprint](Story-Steer-Project-Handoff.pdf), particularly pages 4–11 and 14–17, rather than a claim that every reference-prototype option is mandatory.

| Priority | Work | Owner and completion evidence |
| --- | --- | --- |
| P0 | Correct Production configuration and complete real OpenAI acceptance | Owner sets secrets; owner/Codex verify continuation, rewrite, stop, recovery, ownership and relevance on a real request. Never share keys in chat |
| P2 | Evaluate and extend memory/continuity | Codex plus owner/testers: measure live embedding retrieval and false positives on a separately labelled held-out set; improve unsupported categories while preserving source, approval and abstention boundaries |
| P2 | Finish privacy and operational controls | Codex: provider-aware input budgeting, invoice reconciliation and appropriate service-wide spending limits |
| P3 | Complete the original Phase 5 experiment and release evidence | Comparison mode, protocol, analysis, blind-rating tools and original-story technical pilot implemented. Owner configures live access; collect model samples and independent writer/reader observations before claiming an interface benefit |
| P3 | Finish manual usability/accessibility and release materials | Walkthrough and annotated downloadable example implemented; four-engine checks and native comparison-page zoom inspected. Owner/testers plus Codex: screen readers, actual Safari, all-state native zoom and realistic long projects |

### Original phase gates

| Phase | Assessment |
| --- | --- |
| 0 — independent scaffold | Foundation implemented |
| 1 — editor integrity | Local editor/recovery gate implemented and tested |
| 2 — visible branches | Immutable branch/prose-comparison gate implemented; saved-steering comparison implemented; durable AI run metadata and revision linkage implemented |
| 3 — evidence-backed memory | Local approval/evidence/scope baseline implemented; full semantic/summary capability and broader evaluation incomplete |
| 4 — bounded review | Safe local reviewer baseline implemented; general narrative coverage not established |
| 5 — experiments and release | **Internal technical pilot complete; original study gate remains open**: comparison workflow and reproducible demo implemented; live-model observations, independent writers/readers and human assistive-technology checks remain |
| 6 — evidence-driven expansion | Deferred; not a prerequisite for the initial individual-writer release |

Cross-device sync, collaboration, per-user accounts, additional/local model providers, narrative-arc planning and cache optimisation are possible later choices. A vector database, multi-agent framework or queue is not required merely to complete the current single-writer workflow. No explicit KV-cache control or measured cache savings are claimed.

Cursor integration, steering, comparison tooling, original-story technical evaluation and the release walkthrough are implemented. The next milestone is a genuine OpenAI acceptance run followed by collected comparison/reader results and human assistive-technology checks. No participant results or quality improvements are invented.

## License

[MIT](LICENSE).
