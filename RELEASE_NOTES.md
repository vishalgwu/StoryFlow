# v0.16.0 - smoother story cursor and inline AI writing

- The story cursor follows the pointer continuously; a separate insertion marker identifies the selected word. Prose spacing stays fixed until release. Edge scrolling, Escape cancellation, keyboard navigation and reduced-motion behavior remain available.
- AI writing is visible directly below the story. Add an optional direction and choose Write next passage; rewrites, references and steering stay in Writing options.
- AI suggestion cards use plain status messages and Review & add to story, with technical generation details behind a disclosure. Acceptance still requires reviewing the edit and choosing Save changes.
- No storage migration or API credential changes.

Validation: 117 Node tests and existing evaluation/pilot checks; 103 Chrome regression scenarios. The final menu-focus adjustment is covered by targeted cursor/continuation checks: Chrome 11/11, Edge 11/11, WebKit 11/11 and Firefox 10/11. Firefox passed all interaction checks but its full-page narrow-screen axe audit crashed inside frame.evaluate on two attempts; that audit remains unverified in Firefox. Run `npx playwright test --config playwright.cursor.config.js` to reproduce the targeted matrix. No new paid inference was used.

---

# v0.15.0 — public AI demo without visitor credentials

- Removed the private access-code requirement from writing, semantic lookup and the comparison pilot. Visitors can open the live site, save a story opening and choose Continue with AI directly.
- Only OPENAI_API_KEY on the server is required; the owner’s key remains private. Retired STORYFLOW_ACCESS_CODE values no longer block readiness. No browser API-key/code inputs or Authorization headers are used.
- Retained fixed provider/model selection, body/output caps, timeouts, cancellation and per-instance one-active-request/ten-second cooldown guards. Busy public requests include Retry-After. These are not distributed monetary caps.
- Updated anonymous-request, missing-server-key, provider-secret-isolation, visitor-flow and study/memory tests and setup documentation. No changes to stored stories or the workspace schema.

Validation: 117 Node tests, existing evaluation/pilot checks and 100 Chrome browser scenarios. Live provider acceptance is recorded separately from mocked regression evidence.

---

# v0.14.1 — visible AI continuation after editing

- Continue with AI is now a primary action in the persistent writing bar. Saving an edit points to this next step; saving alone does not submit a paid model request.
- The action selects continuation mode and uses the saved story/current circle position through the existing generation, immutable history and proposal-review workflow. Rewrites remain available in the AI panel.
- Missing configuration opens and focuses the exact connection/setup error; missing or API-key-shaped access input focuses the private studio-code field. Users no longer need to discover the collapsed AI panel before learning why generation is blocked. Unapplied edits/running work still block generation.
- Narrow-screen, setup-error and edited-story continuation regression coverage. Production readiness still requires valid server credentials; this UI change does not invent or expose secrets.

Validation: 117 Node tests and existing evaluation/pilot checks; 100 Chrome regression cases including three new continuation cases. Targeted continuation/polish/library checks pass without paid inference. The existing four-engine study/release evidence is retained under v0.14.0.

---

# v0.14.0 — Phase 5 comparison workflow and internal pilot

- Counterbalanced prompt-box/visual comparison page with three original stories, emphasis strengths, repeated samples, opt-in generation, captured requests/settings/usage, failure/retry retention, control/acceptance ratings and private export. No automatic paid experiment.
- Analysis and blind-reader export/rating tools preserve missing costs, paired comparability and reader disagreement. Study records are memory-only; exports are private and Git-ignored by default location.
- Reproducible original-story technical pilot, with memory/recovery probes and seeded review ablations. Zero human participants and zero live model requests; no quality benefit is claimed.
- Public release walkthrough and downloadable annotated branch/memory/steering/review project, plus reproducible local screenshots. Contrast, skip-link tab stops and cross-engine decision focus fixed from observed failures.
- Four-engine release/study matrix and native comparison-page browser zoom inspection. Playwright WebKit on Windows is not Safari; human screen-reader and writer-study gates stay open.
- CI follow-up: deletion-triggered viewer refreshes explicitly reopen read-only, so a viewer cannot acquire the editing lock during the original editor's reload. The transient URL marker is removed on startup; a later manual reload can still acquire editing access when the owner has closed.

Validation: 117 Node tests, 46 existing fixtures, three technical pilot stories, 97 Chrome browser cases and 36 matrix cases. No paid inference. See the protocol and manual-testing record for methods, limitations and remaining owner/tester work.

---

# v0.13.0 -- individual-story deletion and associated-data cleanup

- Visible Delete story action beside the library selector, with confirmation identifying the selected story and explaining permanent local deletion.
- One IndexedDB transaction removes the story graph and its recovery copies, clears foreign proposals and legacy import Undo/Redo references, and updates the library and active checkpoint. Other stories retain their own content/history. Storage or validation failures roll everything back.
- Active deletion opens the most recently saved survivor; deleting the final story creates a blank without a recovery link. Unsaved edits, generation, semantic lookup, active review and read-only tabs prevent deletion. A successful operation reloads the editor and connected read-only views to discard stale previews/caches.
- Content-free deleted-ID markers prevent stale saves from resurrecting deleted stories. Confirmed backup import explicitly permits restoration; exported files and provider-retained data are unaffected.

Validation: 114 Node tests, 46 development fixtures and 92 Chrome browser scenarios, including 10 deletion cases covering cancellation, active/inactive/last-story deletion, populated associated records, legacy/foreign recovery cleanup, failure rollback, stale saves, explicit reimport, read-only refresh, corrupt replacement protection and mobile accessibility. No paid inference is required.

---

# v0.12.0 — semantic memory, approved recaps and broader continuity checks

- Local BM25/entity/synonym ranking, plus explicit opt-in OpenAI embedding lookup. Scoped requests use the same approval/evidence/time/knowledge filters as generation; hybrid cosine/BM25 scores are cached for an unchanged source/query/scope, never silently refreshed. Late results are discarded and failures preserve the local path.
- Bounded authenticated `/api/memory` uses the existing server credentials, fixed `text-embedding-3-small`, 256 dimensions, no retries, a 20-second timeout and per-instance concurrency/cooldown. Only ranking/usage/timing/dated estimated-price metadata is returned, not vectors or credentials. The installed SDK adapter is tested with mocked embedding responses.
- Source-versioned extractive recaps of 2–20 approved unlocked facts. Writer approval is required before optional compaction; locked facts remain explicit. Recap decisions are branch-local and survive export/import; source edits or fact changes make them stale. Workspace schema 7 migrates schemas 1–6 without invented recaps.
- Review adds explicit knowledge, eye/hair color and birthplace conflicts, limited honorific normalization, positive pocket/hand/bag possession paraphrases and negative possession verbs. Learning, contacts/dye/disguise, revelations, dialogue and chronology cues preserve abstention. Repairs still require explicit approval with exact citations.

Validation: 114 Node tests, 46 development fixtures and 82 Chrome browser scenarios. Expanded continuity fixtures: 13 TP, 0 FP, 2 FN, 21 TN; exact citations. The original 20-case subset improves from 6 to 8 detected conflicts; pronouns and general world rules remain unsupported. These author-designed cases are not held-out fiction or proof of general accuracy. No paid inference or real-model retrieval-quality study was performed.

---

# v0.11.0 — permanent AI history and usage reporting

- Every new validated AI request is checkpointed before sending and retained independently of the current proposal. Exact prompt/version, provider/model, directions, draft/passage, context, cursor, steering, settings, original output, errors and acceptance links survive reload and project export/import.
- Accepted manual revisions reference their originating run. Subsequent edits, undo/restore and branch changes preserve earlier evidence. Unfinished runs become interrupted on import or recovery, including import-recovery backups.
- The server sends bounded, validated usage receipts from the SDK’s final provider usage: input/output/total, cached input, reasoning and cache-write counters, plus server duration and first-text latency. Browser elapsed time is recorded separately. No raw provider traces, request headers or credentials are saved.
- Cost calculations snapshot verified Standard short-context rates, source and date. Cached input is discounted, complete 30-minute/12-hour cache-write splits use their own rates, and reasoning is not billed twice. Unsupported/incomplete pricing cases show unavailable cost; unknown runs are excluded from the explicitly labeled known subtotal. This is not an invoice charge or a guarantee that canceled runs were free.
- New AI run history inspection, branch filter and individual JSON export. Project schema 6 migrates schemas 1–5 without inventing older runs/usage. A 500-run limit and the shared 20 MB budget block rather than prune history; pending-output space is reserved.

Validation: 90 Node tests, 30 existing evaluation fixtures and 75 Chrome browser scenarios. New tests cover permanent acceptance links, replacement/reload/import/export, partial failure, Stop, interrupted recovery, original-branch ownership, price math/unknowns, malicious imports, capacity and mobile accessibility. The installed real SDK is exercised with mocked OpenAI usage frames; no paid inference or invoice reconciliation is claimed.

---

# v0.10.0 — visual steering and saved settings

- Select exact story text or use the keyboard-accessible source box to create up to 12 anchors. Add weights 1–5 and pins; active references are highlighted in the canvas.
- Six tone and three pace choices map to inspectable prompt guidance. Settings save per branch, inherit on forks and survive reload/export/import. The offline demo ignores these controls.
- Safe edits remap anchors; deleted, overlapping or ambiguous source text requires explicit relinking. Unavailable pins block before cursor branching or network calls; unavailable unpinned anchors are omitted.
- AI requests and recoverable proposals capture independent settings snapshots. Changing controls while streaming affects the next request. Accepted manual revisions retain captured steering, and revision inspection/comparison shows saved snapshots.
- Workspace schema 5 migrates schemas 1–4 with neutral settings. Strict source/ancestry validation rejects foreign anchor references. Pinned phrases present in a rewritten passage must survive verbatim or the server marks the proposal failed without applying it.

Validation: 84 Node tests, 30 existing evaluation fixtures, and 69 Chrome browser scenarios. New coverage includes branch/reload durability, conservative remapping, stale-pin blocking, cursor boundaries, immutable request snapshots, acceptance/export, transport validation and narrow-screen accessibility. Tests use mocked inference. Real-model effectiveness and the controlled writer study remain unverified.

---

# v0.9.0 — OpenAI continuation from the story cursor

OpenAI continuation now captures the selected ⊕ position. An earlier word forks a prefix branch before context assembly and streaming; the source branch keeps the full original ending. The AI panel shows the current target, and the circle menu opens AI writing directly. Rewriting remains selected-passage based and ignores the cursor.

Output remains a proposal. Review joins text to a cut passage or opens a new passage at a boundary, then uses the existing Save/Cancel edit workflow. Cursor origin and join target survive proposal recovery and retry. Validation failures before branching make no alternative; later preparation/provider/save failures can leave the recoverable prefix branch, with the original ending still preserved. The existing 20,000-character passage limit also applies to joined text.

Validation: 77 Node tests, 30 evaluation cases and 63 browser scenarios, including prefix-only requests/context, source-branch preservation, joined approval/reload/undo, cancellation/retry, switch-away-and-back invalidation, beginning/end behavior and rewrite isolation. Model transport is mocked; genuine account inference still requires valid Production configuration.

---

# v0.8.0 — OpenAI continuation and passage adjustment

- Server-side OpenAI Responses integration with a private studio access code, bounded inputs/output, cancellation, no automatic retries, redacted errors and explicit missing-key setup.
- AI writing panel supports continuation from a saved draft or premise, references/directions, and rewriting a selected passage with approved branch memory context.
- Streamed output is checkpointed as a separate proposal. Review/edit before Save changes; Cancel keeps the saved passage. Stale output cannot replace changed prose. Accepted text uses ordinary manual revision history.
- API key stays in Vercel environment variables or ignored `.env.local`; studio code stays in the browser tab and is excluded from backups and OpenAI requests. Existing stories need no migration.
- Local demo remains explicitly separate. README and `.env.example` document Vercel/localhost setup, model selection, costs/data boundaries and verification limits.

Validation: 75 Node tests, 30 local evaluation cases, and 56 browser scenarios. Model responses and SDK transport are tested with mocks; genuine inference/account verification remains pending owner secret configuration.

---

# v0.7.1 — prevent renamed template repetition

The reported lowercase helicopter-rescue opening exposed two flaws: earlier sample text became input to name guessing (so Beyond became a character), and deduplication compared fully rendered paragraphs (so renamed copies replayed). Samples now use a fixed fictional role and detect used template fragments regardless of actor, case, whitespace, or punctuation. An identical complete passage cannot be automatically appended again. Existing drafts are preserved.

The action is now **Demo sample (not AI)**, with an adjacent **AI continuation unavailable** notice. This removes the misleading Generate next label. The app has no live model provider and this release does not provide intelligent story continuation.

Regression coverage includes the exact reported opening and old Beyond/Mara variants, duplicate-append rejection, and visual/copy checks for one rendered passage.

---

# v0.7.0 — new stories and honest offline samples

- Visible **+ New story** creates a blank draft; **Your stories** opens previously saved stories. Story sessions retain branches, memory, reviews, and partial samples. Existing active drafts enter the library automatically.
- Atomic IndexedDB writes keep the story library, saved story, and active session together. Save failures leave the current story open. The existing single-tab lock remains in effect. Maximum 50 stories per browser; export backups regularly.
- Removed the fixed Mara paragraph and repeated approved-claim output. Eight local templates use a name from the captured draft, skip exact previously used templates, and report exhaustion. Empty stories ask for an opening passage.
- The writing surface explicitly discloses that samples are not AI and cannot follow plot instructions. No model provider or paid service is connected.

Validation details are recorded in VERIFICATION.md. Story export schema remains v4 and recovery format v2.

---

# v0.6.2 — Vercel deployment package

Adds an explicit static asset build, Vercel build/output/header configuration, deployment-integrity checks, and browser regression checks against the packaged app. No runtime dependencies, provider credentials, database, or story schema changes are introduced. Online generation remains the labelled offline fixture. Export/import is required to move browser-local drafts between localhost and the hosted domain.

---

# v0.6.1 — smoother navigation and writing controls

- Native smooth section navigation, persistent section links, and an active-section indicator.
- Dynamic spacing for the bottom writing bar/footer so focused controls and section headings remain clear; a compact bar while working in supporting panels.
- Refined writing typography, title hierarchy, button feedback, panel borders, and scrollbars.
- Cached word spans, fewer duplicate cursor layout operations, transform-based travel, and one cursor drag update per animation frame. Drag-edge scrolling scales with elapsed frame time.
- Long-story keyboard cursor positions scroll into view. Reduced-motion preferences disable animated scrolling and cursor travel. Native wheel/touch scrolling is preserved.

Validation: 64 Node tests, 30 evaluation cases, and 46 browser scenarios, including new checks for bidirectional navigation/wheel input, reduced motion, long-story cursor visibility, and narrow dock clearance. No schema, provider, or story-content changes are introduced. Smoothness varies by browser/hardware; no measured FPS claim is made.

---

# v0.6.0 — the story is the writing surface

A dark, minimal, monospace canvas inspired by the supplied Story Steer Studio reference. Move the ⊕ cursor backward or forward through the words, return to the end, and write a whole story a passage at a time. Writing/generating at an earlier point creates an alternative and preserves the previous ending. New writing uses the existing checkpointed paragraph editor, rather than a separate unprotected draft field.

The circle supports pointer dragging, edge scrolling, keyboard arrows/Home/End, click-to-open writing actions, and double-click-to-end. Read-only/editing/generation guards remain enforced. Existing memory, continuity, revisions, export/import, and offline generation remain available. No live AI or prompt-steering controls are added in this UI release.

Validation: 64 Node tests, 30 evaluation cases, and 43 browser scenarios. Existing schema 4 and storage origin are unchanged; export a backup before clearing browser data. Cursor selection is temporary; committed writing and branches persist. See README and VERIFICATION for controls and limitations.

---

# v0.5.0 — evaluated local preview

Phase 5 completes the documented **local preview** release gate: reproducible baseline evaluation, automated accessibility checks, keyboard/reflow fixes, in-app guidance, and one complete writing-to-backup acceptance journey. The intended live AI and visual-steering product is not yet complete.

- Added Write/Branches/Memory/Continuity/Help navigation and a keyboard skip link.
- Added keyboard/recovery/privacy help and explicit local-preview limitations.
- Preserved focus after dynamic decisions and made scrolling text panels keyboard-accessible.
- Fixed enlarged headings overflowing narrow screens; improved touch targets and forced-colors focus.
- Added a 30-case reproducible evaluation with honest reporting of four unsupported-language misses.
- Added axe audits, keyboard/reflow checks, and an edit → branch → approve memory → offline continuation → continuity repair → reload → export/import → original-branch acceptance scenario.
- CI retains accessibility JSON and browser screenshots as short-lived evidence.

## Validation

`npm run check` runs syntax checks, 59 Node regression tests, and the 30-case evaluation. `npm run test:browser` runs 38 browser scenarios. `npm ci` installs the pinned development tools; the application itself still has no runtime dependencies or build step. See `VERIFICATION.md`, `docs/evaluation.md`, and `docs/accessibility.md` for exact evidence and limits.

## Upgrade and backup

No new project schema is introduced: schema 4 remains current, and schemas 1–3 migrate as before. Export a project backup before clearing browser data or replacing a project. Run the app through `npm start` on the same browser origin to retain existing local data. Unsaved memory/repair form drafts are session-only. Browser storage is not cross-device sync.

## Remaining product work

Live provider adapters, visual steering/attention anchors, learned retrieval, held-out quality evaluation, writer studies, and manual assistive-technology testing remain open. This preview makes no general continuity-accuracy, writing-quality, model-adherence, WCAG-conformance, or production-hosting claim.

When enlarged text or a short window makes fixed bars consume too much of the viewport, navigation and writing controls move into normal document flow so they cannot trap or cover the content. This fallback is recalculated on resize.
