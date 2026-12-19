---
phase: OGV-08-search-filter-bar-module-reordering-automated-webgl-smoke
plan: 05
subsystem: ui
tags: [search, smoke, gap-closure, review-warnings]
status: complete

requires:
  - phase: 08-04
    provides: string-only search, checkNullFieldBundle as the last smoke check
provides:
  - jumpToSearchTarget helper (reveal tiers, select, focus) used by the shell
  - searchTargetKey and findActiveIndex identity helpers; identity-keyed active match
  - result list docked to the right of the bar (min(320px, 40%))
  - reducer-level reset of a stored predicate filter that left the document
  - fail-loud PLAYWRIGHT_MODULE_PATH handling, first step of the smoke main()
  - smoke checks: camera move on re-jump, match cycling, reorder identity, list clearance
affects: [phase-8-verification]

actuals:
  tokens: 11000
  tasks: 3
  commits: 3
commits: 3
plan_head_before: fa34b91d9e75790b76d661b633458ede77f19515
plan_head_after: da760142400985fe0d1525a5cc733925c594560e

key-files:
  created:
    - src/ui/searchJump.ts
    - tests/integration/search-jump.test.ts
    - tests/integration/search-state.test.ts
    - tests/integration/smoke-module-override.test.ts
  modified:
    - src/model/searchFilter.ts
    - src/ui/SearchFilterBar.tsx
    - src/ui/VisualizerShell.tsx
    - src/ui/useVisualizerStore.ts
    - scripts/smoke-webgl-pages.mjs
    - tests/unit/search-filter.test.ts
    - tests/integration/search-reorder-wiring.test.tsx
    - docs/usermanual/02-3d-navigation-and-themes.md
    - docs/usermanual/06-security-and-verification.md
    - .planning/phases/OGV-08-search-filter-bar-module-reordering-automated-webgl-smoke/08-VALIDATION.md
    - .planning/phases/OGV-08-search-filter-bar-module-reordering-automated-webgl-smoke/08-REVIEW-DISPOSITION.md

key-decisions:
  - "Active match is stored as the key kind:id, and its index is derived on every render"
  - "A stale predicate filter is reset in applyStackUpdate, so Undo, Redo and every edit share one rule"
  - "A non-empty PLAYWRIGHT_MODULE_PATH must load; no fallback to another Playwright"

requirements-completed: [UX-01, TEST-01]
---

# Phase 8 Plan 05: Review warning closure (WR-01 to WR-05) Summary

Closes the five review warnings of Phase 8, each with a test that failed before the fix: the result list no longer covers the jump target, the highlighted match follows its entity, a stale predicate filter resets and cannot return on Redo, the smoke proves a UI jump moves the camera and that cycling follows the inspector, and a bad `PLAYWRIGHT_MODULE_PATH` fails the smoke.

## Tasks

| Task | Commit | Result |
|------|--------|--------|
| 1 (tracer) UI jump proven to move the camera (WR-04) | d87a432 | `jumpToSearchTarget` + Node call-order tests; smoke re-jump from the Iso preset and `checkMatchCycling` |
| 2 List clearance and identity-keyed match (WR-01, WR-02) | a19d277 | `searchTargetKey`/`findActiveIndex`, `activeKey` in the bar, list docked right; two new smoke checks |
| 3 Predicate reset and fail-loud override (WR-03, WR-05) | da76014 | `applyStackUpdate` reset, `loadOverrideChromium`, spawn tests, docs, bookkeeping |

## Evidence

- Red runs before each fix:
  - Task 1: the helper test file could not import `searchJump` (module absent). Smoke checks pass on the unmodified app by design.
  - Task 2: unit tests for `searchTargetKey`/`findActiveIndex` failed (missing exports); the docking test failed (`left` present); the reorder-identity test failed (no export). Smoke: `SMOKE FAIL: the current row no longer follows its entity after reorder` against the build without the fix.
  - Task 3: `search-state` tests 1 to 3 failed (predicate stayed `ex:wr03UniquePredicate`); all three override cases failed (exit 0, ran the full smoke and printed SMOKE PASS). LOAD_STACK control already passed.
- Mutation proof (Task 1): removing the `focusNode` call from `searchJump.ts`, rebuilding and running the smoke gave `SMOKE FAIL: re-jumping from a fixed camera preset did not move the camera`. The file was restored with `git checkout`; `git status --short src` was empty.
- Gates at HEAD: `bash scripts/verify.sh` -> `PASS 30/30`; `bash scripts/verify.sh --browser` -> `PASS 31/31` (smoke 29 checks); `PLAYWRIGHT_MODULE_PATH=/nonexistent/index.mjs pnpm run smoke:webgl` exits 1 with `SMOKE FAIL: PLAYWRIGHT_MODULE_PATH=...`. A valid override (`dirname(readlink -f playwright)/index.mjs`) gives `SMOKE PASS 29 checks`.
- `verify.sh --list` shows `integration:search-jump`, `integration:search-state`, `integration:smoke-module-override` and no `browser:` stage. `pnpm run build` and `eslint . --max-warnings 0` are clean. No dependency files changed.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] tsc has no Node type definitions**
- **Found during:** Task 3
- **Issue:** `smoke-module-override.test.ts` imported `node:child_process` and others; `pnpm run build` (tsc) failed because `@types/node` is not installed and no dependency may be added.
- **Fix:** Declared the few Node interfaces locally and loaded the modules with dynamic `import()`, the pattern `pages-site.test.ts` already uses.
- **Commit:** da76014

**2. [Rule 1 - Bug] eslint `preserve-caught-error` on the override error**
- **Fix:** passed `{ cause: error }` to the thrown `Error`.
- **Commit:** da76014

### Instruction-driven departures

- `docs/CHECKPOINT.md` is listed in the plan's `files_modified` but was NOT updated, because the executor instructions say not to touch it. It still needs the status line (plans 08-04 and 08-05 executed, verification to re-run; open items IN-01 to IN-06, W6/IN-04, graph descriptors unvalidated per 08-04; next `/gsd-verify-work 8`).
- `.planning/milestone.lock`, `.planning/state.json` and `.planning/ui-reviews/` were not touched.
- The plan commit ledger (protocol 0c) was not created before the first commit; `commits: 3` was measured as `git rev-list --count fa34b91..HEAD`, with `fa34b91` the fast-forward base.

## Flagged Assumptions (carried from the plan, unresolved)

- WR-01-A1: list docked to the right `min(320px, 40%)`; clear at 1280x720 and above; not tested below about 900px window width.
- WR-02-A1: identity is `kind:id`; if the active entity leaves the results the index is -1 and the next step starts at the first match.
- WR-03-A1: reset happens in the reducer on every stack update, so Redo does not restore the predicate; query and tier are never reset.
- WR-04-A1: the live shell-to-renderer `focusNode` link is proven only in the browser smoke; the Node test covers the helper and call order.
- WR-05-A1: an empty `PLAYWRIGHT_MODULE_PATH` counts as unset.
- TEST-01-A5: the new smoke checks depend on SaaS preset data and software WebGL.

## Open residuals

IN-01 to IN-06 (including W6/IN-04, keyboard focus lost at a move boundary) stay open and out of scope. Graph descriptors remain unvalidated (plan 08-04 residual). Judgment-tier prohibitions need verifier sign-off.

## Known Stubs

None.

## Threat Flags

None. T-08-14 (override handling) and T-08-15 (stale index and predicate) are mitigated as planned.

## Self-Check: PASSED

Created files exist, commits d87a432, a19d277 and da76014 are ancestors of HEAD, verify gates green as listed.
