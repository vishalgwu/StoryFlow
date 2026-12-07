# Release walkthrough

Open `/walkthrough.html` for the public step-by-step version. The downloadable `/demo/storyflow-demo.json` contains original synthetic fiction, two branches, a pinned steering reference, one approved memory and one intentionally seeded conflict. There is no real-model output in this example.

1. Export your current project, then import the demo and confirm replacement. Previous stories remain in Your stories.
2. Edit/cancel a passage, then edit/save and Undo. Reload to check persistence.
3. Switch Main → Alternative and compare the preserved futures. Inspect the tense/fast settings and pinned red-flare reference in AI writing → Visual steering.
4. In Memory, inspect the approved source “Arun lost the flare.” In Continuity, choose Inspect both passages. The target “Arun carries the flare.” is deliberately inconsistent and labelled as a possible conflict. Confirm exact source quotes.
5. Change Proposed replacement to “Arun searched for the missing flare.” Apply it, Undo, export, create a blank story and reimport. Verify the branch graph, memory, steering and review survive.
6. Open the comparison pilot from Help. Explain both interfaces and the consent/usage disclosure. Visitors can generate without sign-in, codes or personal keys using the owner-funded server integration; the walkthrough itself uses no model calls. Keep all trial attempts and export privately.

Regenerate the portable example with `node evaluation/walkthrough.mjs`. With `npm start` running in another terminal, `node evaluation/walkthrough.mjs --screenshots` regenerates the screenshots below in a fresh browser context and intercepts AI requests. It must not be run against an untrusted URL; leave `STORYFLOW_DEMO_URL` unset for localhost.

For these panel screenshots only, persistent navigation/writing controls are positioned in normal document flow so they do not obscure the captured prose or branch labels. The underlying story and evidence are unchanged.

![Original story and alternative branch](walkthrough/01-editor.png)

![Branch history](walkthrough/02-branches.png)

![Exact supporting passages for the seeded conflict](walkthrough/03-evidence.png)

The release regression verifies the same edit/branch/memory/review/export/recovery journey. A passing walkthrough does not establish first-time-user success or genuine AI writing quality; those require the study described in [Phase 5](phase5-study.md).
