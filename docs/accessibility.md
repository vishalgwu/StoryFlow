# v0.14.0 browser/manual evidence

See [the dated inspection record](manual-testing.md). Release/study checks now run in Chrome, Edge, Firefox and the Windows WebKit port. Comparison-page contrast, explicit skip-link focusability and decision-status focus were corrected from actual failures. Native Chrome comparison-page setup was visually inspected at browser zoom 200% and 400%, then restored to 100%. This is agent-operated inspection, not screen-reader validation or a human first-use study. Actual Safari/VoiceOver, NVDA and all-state native zoom remain open.

The earlier accessibility history below is retained as release-specific evidence.

---

# Accessibility evidence and remaining checks

The local preview includes a skip link, named section navigation and landmarks, one page heading, labelled controls, visible keyboard focus, polite status messages, error alerts, and keyboard access to scrolling prose/context/trace panels. Dynamic memory and continuity decisions move focus to their status when the activated control is replaced. Branch-tree actions return focus to the active branch selector when their button is replaced. Passage save/cancel returns focus to its Edit passage button.

`tests/browser/release.spec.js` runs axe-core through Playwright against the initial editor, expanded memory form, continuity findings/evidence, and a 320px layout with CSS font sizes doubled. It checks WCAG 2 A/AA, 2.1 A/AA, available 2.2 AA rules, and best-practice rules without exclusions. Passing means zero violations detected in those states, not complete standards conformance. The narrow test also asserts no horizontal document overflow and applies/undoes a repair. It doubles explicit CSS pixel font sizes through a test stylesheet response; it is not an OS magnifier or browser-zoom certification.

The keyboard scenario activates the skip link, enters a passage, saves with Ctrl/Cmd+Enter, cancels with Escape, and checks focus after memory approval and continuity dismissal. Existing editor checks cover shortcuts and a narrow layout. Buttons have a minimum 44px height, long headings wrap at narrow widths, and forced-colors focus has an explicit outline. Native controls use browser behavior. No custom animation is introduced.

Each audited state attaches its full axe JSON result. Desktop/narrow continuity screenshots are also attached. The HTML Playwright report retains these attachments. GitHub Actions retains browser evidence for seven days on successful and failed runs. Local artifacts are under ignored `playwright-report/` and `test-results/`; use `npx playwright show-report` to inspect the HTML report.

## Visual steering (v0.10.0)

The visual canvas selection path has a native readonly source-textarea alternative: choose a passage, select text using Shift+Arrow, then Add selected anchor. Anchors expose their quote, active/needs-review state, weight and pin in ordinary labeled controls. Relinking requires a new explicit selection. Replacing an anchor card returns focus to the same control when it still exists. Active/pinned highlights are supplementary to these textual states; color is not the only signal.

`tests/browser/steering.spec.js` audits the expanded panel with an anchor at 320px using axe WCAG 2 A/AA and 2.1 A/AA rules, and checks document reflow. It also covers direct canvas selection, native source selection, branch/reload persistence and guarded generation. A mobile screenshot is attached to the report. Manual assistive-technology checks remain open.

## AI run history (v0.11.0)

History offers labeled native branch/run selectors, textual status/usage/cost/timing summaries, and keyboard-scrollable output/provenance regions. Unknown usage and cost are written explicitly, and the known subtotal lists how many runs are excluded. `tests/browser/ai-history.spec.js` checks expanded output/provenance at 320px with axe and document reflow, with a report screenshot. Existing manual follow-up requirements still apply.

## Semantic memory and recaps (v0.12.0)

Semantic lookup has separate named start/stop actions, an explicit cost/data-use disclosure and status text. It is optional; local context preparation remains available. Recaps expose textual approval/stale state, a 44px disclosure target, original-source buttons and explicit approve/dismiss actions. Decisions return focus to memory status. New browser tests audit expanded recap/source controls at 320px with WCAG 2/2.1/2.2 A/AA and best-practice axe checks, including document reflow. These do not replace manual screen-reader testing.

## Manual release follow-up

These checks have **not** been performed with a human screen-reader user or across all browser/assistive technology combinations. Before a broader product release, verify NVDA with Chrome/Firefox and VoiceOver with Safari; status announcement frequency during streamed output/review; reading order and keyboard discovery with realistic long projects; browser zoom to 200% and 400%; OS high contrast; and speech input. Perform a writer usability study and document any barriers. Automated checks and fixture coverage do not substitute for these checks. Current verified runtime targets are Chrome on Windows and Chromium in Linux CI.
