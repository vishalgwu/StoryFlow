# Phase 5 internal technical pilot — v0.14.0

The [study protocol](phase5-study.md), [raw technical observations](../evaluation/pilot-results.json), [manual/browser record](manual-testing.md) and [release walkthrough](release-walkthrough.md) are now available. `/study.html` implements counterbalanced prompt/visual tasks, captured settings/usage, all retries, control/acceptance ratings and private exports. Analysis and blind-reader tooling report missing data and disagreement.

The owner selected original test stories for an internal pilot. Three original openings pass distant retrieval, sibling isolation, source invalidation and recovery checks. Twelve seeded memory-on/off review probes produce the expected 3 supported conflicts and 3 safe non-conflicts with memory, and no findings without it. These are author-created grammar checks, not held-out real-world accuracy. The existing 46 development fixtures remain unchanged.

**Collected independent writers: 0. Real-model requests: 0.** Model quality, perceived-control gains, reader preferences and invoice charges remain unmeasured. Local credentials were absent at inspection. The prepared 24-trial plan is not 24 completed generations. No whole-project or original Phase 5 human-study completion is claimed.

---

# Current development evaluation — v0.12.0

`npm run evaluate` exercises the actual domain/context/review code with 36 continuity cases and 10 memory-eligibility cases. The deterministic report is committed in `evaluation/baseline.json`; changed outcomes fail checks until reviewed. The expanded set adds explicit appearance, birthplace, knowledge and negative-possession patterns with learning, contacts, dye, dialogue, revelation and same-state controls. The existing limited title/pocket cases now produce findings. No findings are automatically applied.

| Continuity metric | Result on these development cases |
| --- | --- |
| True positives / false positives | 13 / 0 |
| False negatives / true negatives | 2 / 21 |
| Precision / recall | 100% / 86.7% |
| Exact emitted citations | 13/13 |
| Cases / monetary cost | 36 / $0 |

On the original 20-case subset, detections increase from 6 to 8, with the same 10 safe cases unflagged. The original pronoun and world-rule examples remain misses. The ten memory cases still measure inclusion/eligibility with one fact, not semantic ranking quality.

`tests/memory-v2.test.mjs` additionally tests controlled dense scores/cosine math, query/source invalidation, scope filtering, extractive-summary compaction, decision history and citation-manifest validation. `tests/semantic-api.test.mjs` passes actual-shaped embedding responses through the installed SDK. These are contract/implementation checks with fake vectors and responses. They do not establish learned retrieval accuracy or a real-model improvement.

The expanded cases are synthetic, author-labelled and known while implementing the rules. They are not a held-out study. Real fiction needs an independently labelled set covering chronology, dialogue, aliases, knowledge, state changes and multiple viewpoints; measure false positives, abstention, retrieval quality, source validity, latency and cost separately. A writer study and matched-budget steering comparison remain outstanding.

The original v0.5.0 result below is retained as historical evidence.

---

# Local baseline evaluation — v0.5.0

Run `npm run evaluate` (also included in `npm run check`). The runner uses the real revision, memory, context, and review modules with 30 synthetic, author-labelled cases in `evaluation/cases.json`. The committed per-case result is `evaluation/baseline.json`. A changed outcome fails the check; inspect the cause before intentionally regenerating it with `node evaluation/run.mjs --write`. There are no network calls or paid inference. UUIDs are excluded from the report so it is reproducible.

## Results

| Continuity measure | Result |
| --- | --- |
| Labelled conflicts | 10 |
| Labelled safe cases | 10 |
| True positives / false positives | 6 / 0 |
| False negatives / true negatives | 4 / 10 |
| Precision on this set | 6/6 = 100% |
| Recall on this set | 6/10 = 60% |
| No-finding rate | 14/20 = 70% |
| Exact citations on emitted findings | 6/6 valid |
| Cost | $0 |

The no-finding rate includes both safe negatives and missed conflicts, rather than implying every abstention is correct. The four misses cover pronouns, paraphrases, world rules, and aliases. These are retained as known limitations instead of hiding them by testing only the supported grammar. Positive cases cover possession and can/cannot; safe cases cover recovery, dialogue, time shifts, uncertainty, different subjects/objects/conditions, state-changing events, and unrelated prose. Review never applies a patch during evaluation.

All **10 memory cases** match their expected inclusion decisions: distant entity retrieval after 30 intervening passages, object keyword retrieval, pending/dismissed exclusion, stale evidence, inclusive time bounds, known/unknown character viewpoint, and sibling exclusion. These are eligibility/retrieval fixtures with one candidate fact each; they do not measure ranking quality, semantic relevance precision, or learned retrieval performance. Existing regression tests additionally cover context budgets, locked facts, and branch history.

## Interpretation and outstanding product evaluation

These development fixtures are small, synthetic, and known during implementation. They are not held-out fiction, a user study, or evidence of general continuity accuracy. Zero false positives here does not predict zero false positives in real stories. No claim of latency, model adherence, writing-quality improvement, or WCAG certification follows from this benchmark.

Before a live AI product release, build a separately labelled held-out story set including ambiguous chronology, dialogue, aliases, state changes, and multiple viewpoints. Measure retrieval precision/recall, continuity precision/recall and abstention, citation correctness, branch leakage, latency, and cost separately. Compare visual steering with a prompt-box baseline using the same model and context/cost budget only after both exist. Recruit representative writers for task success, recovery, keyboard/screen-reader usability, and perceived control. Record methods, sample sizes, failures, and uncertainty. Those experiments remain unperformed; v0.5.0 is a local preview release.
