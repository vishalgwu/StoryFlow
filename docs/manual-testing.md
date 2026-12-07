# Browser and manual inspection record

Date: December 6, 2026. Environment: Windows; Playwright 1.65.1. These are agent-operated checks, not a human accessibility certification.

## Browser matrix

`npm run test:matrix` runs 9 release/study scenarios in each of Chrome, installed Edge, Playwright Firefox 159 and Playwright WebKit 27.2: **36/36 pass**. The scenarios cover initial/memory/review/evidence axe states, keyboard save/cancel/status focus, 320px enlarged-text reflow, branch/memory/repair/export/reimport recovery, study consent, request/credential export boundaries, unconfigured AI and comparison-page reflow/axe. Inference is mocked; no credits are spent.

WebKit here is a Windows testing port, **not Safari on macOS/iOS**. No VoiceOver compatibility follows from this result. Exact versions and execution method are recorded in [the matrix manifest](../evaluation/browser-matrix.json). Screenshots/axe JSON are retained in the local Playwright report; CI's ordinary Chrome suite is separate from this locally installed matrix.

The first matrix run exposed pale text on a pale comparison-panel background. The new study stylesheet now uses the studio's dark panel/input palette. Native Chrome inspection confirmed the repair. WebKit also exposed a skipped first link (fixed by explicitly making the skip link a tab stop) and inconsistent focus after memory decisions (fixed by moving focus to the decision status after mutations). The release import test now waits for story activation before manipulating the hidden import input; the prior timing assumption could bypass a disabled in-progress UI in WebKit.

The separate full Chrome regression's 5,000-revision boundary initially exceeded its ordinary 30-second test timeout while waiting to edit. Its isolated rerun passed in 2.8 seconds; this is not evidence of a reliably slow import. The test now explicitly waits for import completion and unlocked controls rather than accepting the previous story's Saved status, and has a dedicated 120-second maximum-capacity allowance. Every export/recovery assertion remains. Representative long-history performance still needs measurement; the nine-scenario matrix does not include that stress case.

Linux CI subsequently caught a genuine deletion refresh race: both the editor and viewer reloaded, and the viewer could acquire the Web Lock first. Automatic viewer refreshes now start explicitly read-only without competing for that lock. Their transient URL marker is removed immediately, preserving the existing manual-reload-to-edit behavior. The regression keeps a viewer open through two deletions and asserts that the original editor remains writable while the viewer remains read-only.

## Native visible-browser inspection

Using the preinstalled Chrome window via Windows Computer Use, the agent opened a separate localhost comparison tab, visually inspected the initial setup/disclosure, then used actual browser zoom shortcuts. The browser reported 200% and 400%; headings/body text reflowed, and the export/discard controls remained visible and readable when scrolled into view at 400%. This is native browser zoom, not CSS font doubling. It covers the comparison setup page, not every expanded studio panel. Zoom was restored to 100% and only the test tab was closed. Screenshots containing unrelated personal browser tabs are not committed.

No study session was submitted and no API credential was entered during native inspection. The purpose was visible layout/focus inspection, not a scored participant task.

## Still requires a human/device check

| Combination or task | Status | Evidence to collect |
| --- | --- | --- |
| NVDA + Chrome/Firefox | Not performed; NVDA was not available at the checked installation path | Landmark/order reading, labels, live status verbosity, streaming/Stop, decision focus, export/recovery |
| VoiceOver + actual Safari | Not available in this Windows environment | Full keyboard navigation, rotor, anchor alternative, study controls, native zoom, file import/export |
| OS high contrast, speech input, mobile touch | Not performed | Focus visibility, text/control names, selection/scrolling, accidental activation |
| All studio states at native 200%/400% | Partially covered | Repeat with expanded steering/history/recaps/review on a real browser/device; automated 320px reflow remains separate |
| First-time writer, no coaching | Not collected | Task success, misunderstandings, time, recovery mistakes and interview notes |

For each human session record date, browser/OS/AT version, pseudonym, task, expected behavior, observed behavior and severity (blocker/major/minor), plus a reproduction. Do not mark a row passed from an accessibility tree or axe output alone. No unsupported WCAG, Safari, screen-reader or broad quality claim is made.
