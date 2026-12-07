# Phase 5: original-story internal pilot

Protocol version: `storyflow-phase5-pilot-v1`. Prepared December 6, 2026 against blueprint pages 14 and 16. The owner chose an original-test-story internal pilot before recruiting writers. This is **not** a completed independent writer study or evidence that visual steering improves prose.

## Research question and conditions

Does a visual interface help a writer express and achieve a narrative intention compared with a prompt box? Secondary measures cover memory eligibility, recovery, continuity findings and usability.

Open `/study.html` from Help. Three original, author-created short openings cover survival, mystery and literary fiction. Each session has 24 trials: 3 stories × 2 emphasis strengths (1 and 5) × 2 repeat samples × 2 interfaces. A pseudonymous ID deterministically reverses task order and alternates the first interface within pairs. This is an order assignment seed, **not** a model seed. Recruit balanced IDs across orders rather than letting writers choose their preferred condition.

The story, approved context, task and server configuration are common within each pair. Both interfaces have a directions box. Prompt-box writers express tone, pace and reference emphasis in text; the visual condition also exposes tone/pace and a pinned, weighted reference. The visible task states the same target in both conditions. This is an interface comparison with potentially different prompts; it does not isolate model attention or guarantee identical input-token counts. Do not claim an exactly matched monetary budget. Record input characters, explicitly estimated input tokens, actual usage receipts and the common 2,000-output-token cap. Server model, prompt version, timeout, retries and reasoning settings are captured on each attempt.

Generate sends **one** request, with no automatic retry or background inference. Keep all attempts, including partial failures and Stop, rather than selecting the best sample. Actual usage may be unavailable after a failure. Final output acceptance, 1–7 perceived-control rating and time since task exposure are recorded; missing ratings remain null. Time includes reading and interruptions. Exclude breaks from a later analysis only with a recorded reason; do not silently edit traces. Requests do not change the writing studio's stories.

## Consent, retention and stop rules

This pilot uses only the bundled original fiction. Do not enter private stories, participant names, email addresses or secrets into directions. Consent precedes task exposure. Content is sent to OpenAI only on Generate; provider policy still applies. The public demo uses the owner’s server-side key; participants enter no credentials, and no key is included in exports.

No study session is persisted to IndexedDB/localStorage or a study server. Export before reload/close. Before-unload prompts are a convenience, not crash recovery. Discard clears session memory; closing loses unexported work. Keep exports in `evaluation/private/` (ignored by Git). Agree a coordinator and deletion date before collecting writer data; the pilot default is 30 days after analysis. Send only reader material to raters, keep the condition key private, and remove all copies when withdrawing consent where feasible. Export files/provider-held data cannot be erased by the app's Discard action.

For the internal model pilot, stop after 24 initial requests; one optional retry per trial is separately recorded. The UI enforces two attempts per trial and 48 requests per session, but restarting a session resets that count. Stay within an owner-agreed spend limit. Before actual inference, check the model's current price and OpenAI project spending controls. Session counts and the server's per-request cap/cooldown are not a service-wide monetary limit. There is no automatic paid pilot command.

## Reproduce and analyze

```powershell
npm run check
npm run study:pilot
npm start
# Open http://127.0.0.1:4173/study.html
```

The owner configures the server key privately before live generation; visitors and study participants need no account, API key or code. Never paste an API key into the browser or chat. Local checks do not require credentials. `node evaluation/pilot.mjs --write` intentionally refreshes committed technical observations; inspect the diff first.

```powershell
npm run study:analyze -- evaluation/private/session.json
npm run study:analyze -- evaluation/private/session.json --blind evaluation/private/blind
npm run study:ratings -- evaluation/private/blind/PRIVATE-condition-key.json evaluation/private/reader-ratings.json
```

The first command reports trials, task times, ratings, acceptance, all attempts, failed attempts, known estimated cost and unknown-cost counts by condition, plus within-participant/task paired differences. A comparable pair requires the same captured model/configuration and story/context. Check completeness before interpreting a difference. Missing observations are not zero. Repeated samples are clustered observations, not extra participants; the output deliberately supplies no significance claim or small-sample p95.

Blind export contains only completed comparable pairs and creates `reader.json` and `PRIVATE-condition-key.json` without overwriting existing files. Give readers **only** `reader.json`. It includes the common story and A/B continuations, with no condition labels, settings or session IDs. Story style may still reveal a condition. Readers submit an array such as:

```json
[{"id":"copy-the-pair-id","rater":"reader-01","preference":"A"}]
```

Allowed preferences are A, B, tie and neither. Ask for a brief reason separately, avoiding identifying details. The ratings script reports decoded preferences, multiple-rater pairs and disagreements, rejecting duplicate reader/pair ratings. Obtain at least two independent readers for a subset; do not count the generator or multiple ratings from one reader as independent judges. A model judge may supplement later work but is not used here.

## Collected technical results

See [machine-readable observations](../evaluation/pilot-results.json). Three original openings contain 156–162 words each. Each memory probe adds 30 intervening passages and tests approval, distant retrieval, sibling exclusion, stale evidence and recovery round-trip: 3/3 stories pass each boundary. These measure correctness on known material, not semantic relevance ranking on independently annotated fiction.

Twelve seeded review ablations use those story openings plus a deliberately added loss/possession event: 3 stories × conflict/safe target × memory on/off. With approved memory, the reviewer detects 3/3 seeded conflicts, leaves 3/3 safe targets unflagged and cites all 3 emitted findings exactly. Without approved memory, all 6 probes emit no findings. This is an expected dependency check using supported rule grammar, not a measured real-world accuracy improvement. The original unmodified openings produce no findings; citation validity there is vacuous, not a scored success.

The pilot report records **0 independent writers and 0 model requests**. Model outcomes, actual billed usage, control ratings and reader preferences remain uncollected. At the time of that original technical observation, local credentials were absent and production readiness was blocked by the former access-code requirement. Release v0.15.0 removes that requirement; those historical observations are not current configuration diagnostics. No secret values were inspected or recorded. Single-run local timings are diagnostic observations only. Do not present the prepared 24-trial plan as 24 completed generations.

## Next gate after this internal pilot

The blueprint proposes 8–12 consenting writers, exploratory rather than population-level evidence. Before recruitment, freeze this protocol/version and define success, exclusions, interview questions and participant withdrawal. Record writing background and assistive technology in coarse, non-identifying categories. Test a first-use journey without coaching, then both interfaces with balanced order and matched settings. Collect control ratings, task completion/time, all retries/acceptance, brief usability interviews and independent blind preferences. Publish aggregate failures, disagreement and missing data alongside successful examples. Use independently annotated, consented fiction for a later held-out memory/continuity evaluation. Neither this technical pilot nor the automated browsers completes those gates.

Use the same interview questions after both conditions: What intention was hardest to express? Which controls or directions changed the output as expected? What did a pin or weight mean to you? Could you find and recover a rejected earlier draft without help? Did the memory evidence change your trust in a continuity finding? Record contrary answers and confusion, not only positive comments. Mark first-use task success only when the participant completes edit → branch → inspect evidence → reject/apply → export/recover without coaching; otherwise record the intervention.
