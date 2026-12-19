---
phase: OGV-08-search-filter-bar-module-reordering-automated-webgl-smoke
plan: 03
subsystem: testing
tags: [playwright, webgl, swiftshader, smoke, github-pages, docs]

requires:
  - phase: 08-01
    provides: search bar and its DOM test hooks
  - phase: 08-02
    provides: module row reorder controls and layout order
provides:
  - scripts/smoke-webgl-pages.mjs and pnpm run smoke:webgl
  - scripts/verify.sh --browser (stage browser:webgl-pages)
  - user manual coverage of search, reordering and the smoke
affects: [phase-8-verification]

actuals:
  tokens: 10133
  tasks: 3
  commits: 3
commits: 3
plan_head_before: fcf38311d20b88c58db4cc68c697d52ab6b1a923
plan_head_after: 7a83690a0c174d09a02b01af4597db6ed6b4c745

tech-stack:
  added: []
  patterns: [in-process loopback static server, canvas screenshot equality as a render assertion]

key-files:
  created:
    - scripts/smoke-webgl-pages.mjs
  modified:
    - package.json
    - eslint.config.js
    - scripts/verify.sh
    - docs/usermanual/02-3d-navigation-and-themes.md
    - docs/usermanual/03-stacks-and-bfo2020-ontologies.md
    - docs/usermanual/06-security-and-verification.md
    - docs/CHECKPOINT.md

key-decisions:
  - "The browser smoke is opt-in (verify.sh --browser); default and --quick runs stay Node-only"
  - "Playwright and Chromium are discovered from existing installs; the smoke fails rather than download or skip"

requirements-completed: [TEST-01]

coverage:
  - id: D1
    description: "Headless Chromium smoke of the built visualizer in real WebGL and of the Pages docs"
    requirement: TEST-01
    verification:
      - kind: e2e
        ref: "pnpm run smoke:webgl (SMOKE PASS 23 checks, repeated runs)"
        status: pass
    human_judgment: false
  - id: D2
    description: "verify.sh --browser builds then runs the smoke and is absent from --list"
    requirement: TEST-01
    verification:
      - kind: other
        ref: "bash scripts/verify.sh --browser"
        status: pass
    human_judgment: false
  - id: D3
    description: "The smoke does not report success with a missing dependency and contacts no non-loopback host"
    requirement: TEST-01
    verification:
      - kind: other
        ref: "PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/nonexistent run exits 1"
        status: pass
    human_judgment: true
    rationale: "Both prohibitions are marked for judgment review; only the missing-browser path was run"

duration: 5min
completed: 2026-12-16
status: complete
---

# Phase 8 Plan 03: Headless WebGL and Pages smoke Summary

**One command drives headless Chromium (SwiftShader WebGL) through the built visualizer and the Pages docs, with 23 checks, no new packages and no downloads.**

## Performance

- **Duration:** about 5 min
- **Started:** 2026-12-16T20:28:22Z
- **Completed:** 2026-12-16
- **Tasks:** 3 of 3
- **Files modified:** 8

## Accomplishments

- `pnpm run smoke:webgl` passes with 0 console errors, page errors, failed or 4xx requests.
- `bash scripts/verify.sh --browser` passes; `bash scripts/verify.sh` PASS 24/24. `pnpm-lock.yaml` and dependency blocks unchanged.
- No defect was found in the 08-01 or 08-02 work, and no app or docs source needed a fix for the smoke.

## Task Commits

1. **Task 1 (tracer): boot the built app in real WebGL** - `e0e30c0` (feat). Tracer verify re-run passed before expanding.
2. **Task 2: visualizer and docs journeys** - `523fc71` (feat)
3. **Task 3: verify.sh --browser and user docs** - `7a83690` (feat)

## Browser coverage of the behaviour deferred by 08-01 and 08-02

**Exercised:**

- Search: tier filter dims the canvas and clear restores it byte for byte, without moving the canvas; Enter jump to `vpc-prod-core` updates the inspector; next, previous and wrap-around; 50-row cap with counter; scroll to the active row; empty state; hidden-tier reveal on jump; close on focus loss; Escape closing the list; `/` and Ctrl+K; `f` flip.
- Layout at 1280x720 with a 200-character query: the search bar does not overflow or overlap the tier labels or the move-XZ banner.
- Reorder: Tier 4 move-down changes row order and canvas, and Undo restores both exactly; a 300-character module name truncates; move buttons of that row and of the last Tier 3 row are inside the sidebar, clickable and round-trip.

**Not exercised:**

- Search: predicate filter; `Jump to Match` button; clicking a result row; edge result rows and edge jumps; Cmd+K; Escape with the list already closed (leaving move or link mode); the "Loading 3D renderer" fallback; long labels inside result rows; that the camera actually moved on a jump (only selection is asserted); which entities are dimmed.
- Reorder: Tier 2 rows; Redo; stack save and load; force and gravity layouts; disabled boundary buttons; canvas change after a Tier 3 move.
- General: light and neon themes, real GPU drivers, the WebGL-unavailable banner appearing, and the 08-01 and 08-02 judgment prohibitions (no ontology data change).

## Flagged assumptions

- TEST-01-A1: browser discovery covers the Linux Playwright cache layout; other platforms rely on `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`.
- TEST-01-A2: WebGL is verified under SwiftShader software rendering, not real GPU drivers; visual change is proven by screenshot inequality, not by judging colours.
- TEST-01-A3: the script tests whatever is in `dist/`; run alone after source edits it tests a stale build (`verify.sh --browser` builds first).
- TEST-01-A4: screenshot byte-equality assumes deterministic rendering within one browser run; the no-change control check guards this.

Both prohibitions (no success with something missing or skipped; no downloads, installs or non-loopback contact) are flagged-unverified and go to judgment review.

## Deviations from Plan

1. **[Rule 2 - missing verification]** Added checks beyond the planned steps for behaviour 08-01 and 08-02 deferred here: hidden-tier reveal, close on focus loss, wrap and scroll to the active row, search bar overflow and module-name truncation.
2. **[Rule 1 - bug]** `verify.sh` would have reduced a browser failure to the `ELIFECYCLE` line in `fail.txt`; it now keeps the `SMOKE FAIL` block (`7a83690`).
3. **[Rule 1 - bug]** Removed the stale "22 targets" count from manual chapter 06 (`7a83690`).

**Impact:** no scope change.

## Issues Encountered

None.

## Known Stubs

None.

## User Setup Required

None.

## Next Phase Readiness

All three Phase 8 plans are executed. Next is phase verification.

## Self-Check: PASSED

`scripts/smoke-webgl-pages.mjs` exists and commits `e0e30c0`, `523fc71`, `7a83690` are ancestors of HEAD.
