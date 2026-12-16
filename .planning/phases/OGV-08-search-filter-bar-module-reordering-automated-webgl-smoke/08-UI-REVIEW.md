# Phase 08 — UI Review

**Audited:** 2026-12-16
**Baseline:** 08-UI-SPEC.md (approved), diff `cfa325c..HEAD`
**Screenshots:** captured (1440x900, 1280x720, 768x1024, 375x812) in `.planning/ui-reviews/08-20261216-153428/`, Chromium with SwiftShader, Vite dev server on port 5391 (stopped afterwards). Port 8080 serves an unrelated app and was not captured.
**Interaction captures:** off (`workflow.ui_interaction_capture` not set). Post-interaction states were captured separately with a scratch Playwright script (`interaction/` subfolder).

---

## Pillar Scores

| Pillar | Score | Key Finding |
|--------|-------|-------------|
| 1. Copywriting | 3/4 | Contract strings are exact, but the shortcut hint is cut off and "1 matches" is possible |
| 2. Visuals | 2/4 | The result list covers the node that Jump to Match focuses |
| 3. Color | 3/4 | Search bar follows the accent contract; shell accent use is diffuse |
| 4. Typography | 3/4 | Search bar mostly conforms; panels use 11px, 13px and weight 700 |
| 5. Spacing | 3/4 | New search bar is on the 4px scale; panels and shell keep 6px and 10px |
| 6. Experience Design | 2/4 | Focus jump is obscured; keyboard focus is lost after a reorder |

**Overall: 16/24**

---

## Top 3 Priority Fixes

1. **BLOCKER: Result list stays open over the jump target** — at 1280x720 with a long list, the focused node is completely hidden (`interaction/jump-1280-long.png`); at 1440x900 it sits at the list's lower edge and is clipped (`interaction/enter-jump.png`). — Close the list after a jump and keep cycling on Enter and the arrows, with an "n of total" counter; or cap the list well above the canvas centre or offset the camera.
2. **Keyboard focus drops to `<body>` when a reorder reaches a boundary** — the pressed button becomes `disabled` (`StackManagerPanel.tsx:170`), so a keyboard user must Tab from the start. — Move focus to the module's opposite arrow after the reorder, or use `aria-disabled`.
3. **Search input too narrow for its placeholder** — at 1440 it is 242px and reads "Search nodes, IDs, predicates... (/", hiding the Ctrl+K hint; long predicate options size the selects. — Give the input `flex: 1 1 320px` and cap the selects (about 160px).

---

## Detailed Findings

### Pillar 1: Copywriting (3/4)
- Verified exact: `Jump to Match`, empty heading and body, both select defaults, the clear-button label, boundary tooltips, and the reorder error (`useVisualizerStore.ts:600`).
- WARNING: placeholder truncated at 1440 and 1280 (`SearchFilterBar.tsx:181,194`).
- WARNING: `${total} matches` gives "1 matches" (`SearchFilterBar.tsx:78`). This follows the contract template literally.
- Minor: module names truncate and take the node count with them ("CCO Enterprise & Security ..."), `StackManagerPanel.tsx:200`. The full name is in `title`, the count is not.

### Pillar 2: Visuals (2/4)
- BLOCKER: list overlay over the focal point (fix 1). It is `position:absolute`, `zIndex 4`, `maxHeight min(320px,50vh)` (`SearchFilterBar.tsx:301-307`). It also covers the tier legend and the link-pick and move-XZ banners, including their Exit/Cancel buttons (`q-1280.png`).
- WARNING: the search bar wraps to two rows at 1440 and three at 1280 once the count shows, taking canvas height. The viewport also shifts 15px at 1280 when the count wraps.
- WARNING (pre-existing grid, `310px 1fr 340px`): at 768px the viewport is 52px wide and the search input 20px; at 375px the viewport is 0px wide. Search is unusable there. The spec declares no breakpoints, so this does not lower the score further.
- Minor (pre-existing positions): at 1280 the move-XZ banner overlaps the tier legend by about 87px.
- Good: icon-only controls have the specified `aria-label`s; the active row has a border and left bar.

### Pillar 3: Color (3/4)
- Search bar: accent only on Jump to Match, focused input, active selects and the active row, as declared. Light and neon resolve correctly.
- WARNING: the empty-state "Clear search and filters" button has an accent border (`SearchFilterBar.tsx:322`), which is not in the reserved list.
- Minor (shell, largely pre-existing): the toolbar fills toggles with six categorical colors (`VisualizerShell.tsx:781-1165`), which weakens the accent signal. Neon Glow uses hardcoded `#00f5d4`/rgba (`:925-928`).
- Minor: the dark viewport background is `#0f172a`, not the contract's `#111827` (`VisualizerShell.tsx:207`).

### Pillar 4: Typography (3/4)
- Search bar uses 12/14/16px and 400/600. Result rows are 12px, below the 14px body role (`SearchFilterBar.tsx:349`).
- WARNING: `StackManagerPanel.tsx` uses 11px (`:152,479,501,507`) and weight 700 (`:507,548,589`), including the new empty-tier hint. The alert banner is 13px. All fall outside the contract's sizes and weights.

### Pillar 5: Spacing (3/4)
- Search bar matches the contract: `8px 16px`, `8px` gap, `4px 8px` controls, `48px 16px` empty state.
- WARNING: off-scale values remain: `4px 6px` (`StackManagerPanel.tsx:126`), `gap: 6px` (`:402,454`), `marginBottom: 6px` (`:510`), `10px 12px` legend and `5px 10px` / `4px 10px` toolbar buttons (`VisualizerShell.tsx:753,920`).

### Pillar 6: Experience Design (2/4)
- Observed working: `/` focuses search, Escape closes the list, empty state, 50-row cap, non-matches dimmed, boundary buttons disabled, 24x24 reorder buttons, no console errors.
- BLOCKER: fix 1. WARNING: fix 2 (reproduced by pressing Enter on "Move CCO bridge down"; `activeElement` became `BODY`).
- WARNING: after Escape, Enter still jumps and changes the selection, but the list stays closed and nothing shows the position among matches (`SearchFilterBar.tsx:118-121`).
- WARNING: result rows have no hover style and no arrow-key navigation, so up to 50 rows are individual Tab stops.
- WARNING (from code): only the reorder path uses the contract's `Action failed: ...` copy; other stack actions show the raw error (`useVisualizerStore.ts:621-684`).
- Minor: with 0 matches the previously selected node stays highlighted while everything else dims (`empty.png`).
- Not exercised: long-list sidebar scrolling, WebGL-unavailable state, renderer loading fallback, edge-result rows, Ctrl+K.

Registry audit: skipped (no shadcn).

---

## Files Audited
- `src/ui/SearchFilterBar.tsx`, `src/ui/VisualizerShell.tsx`, `src/ui/StackManagerPanel.tsx`, `src/ui/useVisualizerStore.ts` (parts)
- `src/model/searchFilter.ts`; diffs of `src/model/stackComposer.ts`, `src/scene/`, `src/layout/plateTreeLayout.ts`, `src/index.ts`
- `08-UI-SPEC.md`
