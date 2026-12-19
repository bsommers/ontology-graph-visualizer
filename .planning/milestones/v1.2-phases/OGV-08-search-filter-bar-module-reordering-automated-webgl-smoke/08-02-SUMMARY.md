---
phase: OGV-08-search-filter-bar-module-reordering-automated-webgl-smoke
plan: 02
subsystem: ui
tags: [react, layout, stack-composer, undo, accessibility]

requires:
  - phase: 08-01
    provides: updated VisualizerShell, store and test files
provides:
  - reorderTierModule and the REORDER_MODULE store action
  - up and down controls on every Tier 2-4 module row
  - declared module order in grid, force and equal-mass gravity layout
affects: [08-03]

actuals:
  tokens: 5000
  tasks: 3
  commits: 5
commits: 5
plan_head_before: 5facfbd8e4a2fb40f075ca786934220f7b5a2b2b
plan_head_after: 751605e8be466f6f29e60db3521aa949f97b9f57

tech-stack:
  added: []
  patterns: [same-object return from a mutation means no history entry]

key-files:
  created: []
  modified:
    - src/model/stackComposer.ts
    - src/index.ts
    - src/layout/plateTreeLayout.ts
    - src/ui/useVisualizerStore.ts
    - src/ui/StackManagerPanel.tsx
    - src/ui/VisualizerShell.tsx
    - tests/unit/stack-composer.test.ts
    - tests/unit/plate-layout.test.ts
    - tests/integration/inspector-ui.test.tsx
    - tests/system/visualizer-e2e.test.ts

key-decisions:
  - "Layout follows declared doc.graphs order; only subgraphs found solely on nodes are sorted by id"
  - "Module reorder is not gated by the upper-tier editor lock, matching module removal"

requirements-completed: [DATA-02]

coverage:
  - id: D1
    description: "Reordering a Tier 2-4 module changes stack order and 3D positions, with exact Undo and Redo"
    requirement: DATA-02
    verification:
      - kind: e2e
        ref: "tests/system/visualizer-e2e.test.ts#DATA-02 module reorder"
        status: pass
      - kind: unit
        ref: "tests/unit/stack-composer.test.ts#reorderTierModule"
        status: pass
    human_judgment: false
  - id: D2
    description: "Row controls with accessible names, boundary states, empty-tier hint, id fallback and error copy"
    requirement: DATA-02
    verification:
      - kind: integration
        ref: "tests/integration/inspector-ui.test.tsx#DATA-02 module reorder controls"
        status: pass
    human_judgment: false
  - id: D3
    description: "Module order drives grid, force and equal-mass gravity placement and survives save and load"
    requirement: DATA-02
    verification:
      - kind: unit
        ref: "tests/unit/plate-layout.test.ts#DATA-02 declared subgraph order"
        status: pass
      - kind: unit
        ref: "tests/unit/stack-composer.test.ts#reordered stacks"
        status: pass
    human_judgment: false
  - id: D4
    description: "310px sidebar: long lists scroll and long names truncate while the buttons stay clickable"
    requirement: DATA-02
    verification: []
    human_judgment: true
    rationale: "Backstop truths; the node test environment has no layout engine. Plan 08-03 runs the browser smoke"
  - id: D5
    description: "Reorder changes no ontology content and keeps offsets, drafts and selection"
    requirement: DATA-02
    verification: []
    human_judgment: true
    rationale: "Both plan prohibitions are marked for judgment review"

duration: 3min
completed: 2026-12-16
status: complete
---

# Phase 8 Plan 02: Module reordering Summary

**Tier 2-4 modules can be moved up or down in the Stack panel, the 3D plates follow the declared order, and Undo/Redo restore it.**

## Performance

- **Duration:** about 3 min
- **Started:** 2026-12-16T20:23:06Z
- **Completed:** 2026-12-16T20:26:24Z
- **Tasks:** 3 of 3
- **Files modified:** 10, plus `docs/CHECKPOINT.md`

## Accomplishments

- `reorderTierModule` (exported from `src/index.ts`) and `REORDER_MODULE`; boundary moves record no history.
- One `renderModuleRows` helper replaces the three row blocks.
- `bash scripts/verify.sh` (PASS 24/24) and `pnpm run build` pass on the final code commit. No packages installed; `pnpm-lock.yaml` unchanged.
- No existing test expectation depended on alphabetical order, so none were changed.

## Task Commits

1. **Task 1 (tracer): Tier 4 move, layout and Undo** - `2e6f190` (feat). Tracer verify re-run passed before expanding.
2. **Task 2: controls on all tiers** - `58161d6` (test), `d075132` (feat)
3. **Task 3: layout modes and save/load** - `8de5cf8` (test), `751605e` (feat)

## RED evidence

| Task | Target test | Expected / actual | Verdict |
|------|-------------|-------------------|---------|
| 2 | `inspector-ui` "renders up and down controls on every Tier 2 to 4 row" | `tier2-module-row` present / absent | RED_EVIDENCE_OK |
| 3 | `plate-layout` "breaks equal-mass gravity ties by declared order" | centres differ / identical | RED_EVIDENCE_OK |

Both runs used `vitest -t <name> --reporter=tap-flat` with exit 1. Semantic check: each target failed on its planned assertion, not on loading or setup. Records are under `target/verify/` (not committed). The other new tests passed at RED time because Task 1 already implemented the model, reducer and bucket order.

## Flagged assumptions

- DATA-02-A1: when two modules declare the same node or graph id, `composeStack` keeps the first, so swapping them changes which definition is shown. Reorder neither rejects nor merges; each module's own contents are untouched.
- DATA-02-A2: gravity mode places by mass; module order only breaks equal-mass ties, so a move there can leave positions unchanged.
- DATA-02-A3: order persists in `stack-1.0.0` JSON; scene-IR and Turtle exports are not required to preserve it.
- DATA-02-A4: honouring declared order changes the default arrangement of existing stacks (for example Hospitality Tier 4 and SaaS Tier 3) compared with v1.1, before any user action.

Both prohibitions (no ontology content change and Tier 1 never reorders; no loss of offsets, drafts or selection) are flagged-unverified and go to judgment review.

## Deviations from Plan

1. **[Rule 2 - CLAUDE.md/AGENTS.md]** Refreshed `docs/CHECKPOINT.md` at the plan boundary (not in `files_modified`).
2. **[TDD ordering]** The Task 3 RED commit `8de5cf8` was made while `unit:plate-layout` was failing as intended, against the AGENTS.md "verify before every commit" rule.

**Impact:** no scope change.

## Issues Encountered

None.

## Known Stubs

None.

## User Setup Required

None.

## Next Phase Readiness

Plan 08-03 should exercise reorder, Undo and row geometry in a real browser. DOM hooks: `tier{2,3,4}-module-row`, `data-module-id`, `module-move-up-{id}`, `module-move-down-{id}`.

## Self-Check: PASSED

Commits `2e6f190`, `58161d6`, `d075132`, `8de5cf8`, `751605e` are on HEAD; no files were created or deleted by the task commits.
