---
phase: OGV-08-search-filter-bar-module-reordering-automated-webgl-smoke
plan: 04
subsystem: ingest
tags: [search, stack-load, validation, security, smoke, gap-closure]

requires:
  - phase: 08-01
    provides: search filter (filterSceneEntities) and the search bar
  - phase: 08-03
    provides: browser smoke (scripts/smoke-webgl-pages.mjs)
provides:
  - string-only search matcher with id/predicate label fallback
  - stack-1.0.0 load path that normalises null optionals and shape-checks nodes, edges and cross-layer links
  - isValidNodeShape and isValidEdgeShape exported from src/ingest/loader.ts
  - built-app proof of CR-01 in the browser smoke (checkNullFieldBundle)
affects: [08-05, phase-8-verification]

actuals:
  tokens: 8500
  tasks: 3
  commits: 3
commits: 3
plan_head_before: 9b281252a3d320ec3333e600f5dbce6d761e3823
plan_head_after: 521be23a6d6d740857ff19142f7772c75d350161

tech-stack:
  added: []
  patterns: [normalise-then-validate on load, string-only matching as defence in depth]

key-files:
  created:
    - tests/integration/stack-load-search.test.tsx
    - tests/security/stack-load-shapes.test.ts
  modified:
    - src/model/searchFilter.ts
    - src/ingest/loader.ts
    - src/ingest/stackIo.ts
    - tests/unit/search-filter.test.ts
    - scripts/smoke-webgl-pages.mjs
    - docs/subsystems-3d-and-stack.md
    - docs/usermanual/03-stacks-and-bfo2020-ontologies.md
    - .planning/phases/OGV-08-search-filter-bar-module-reordering-automated-webgl-smoke/08-VALIDATION.md
    - .planning/phases/OGV-08-search-filter-bar-module-reordering-automated-webgl-smoke/08-REVIEW-DISPOSITION.md

key-decisions:
  - "Only null in an optional field is treated as absent on stack-1.0.0 load; every other wrong type is refused with a located error (nothing coerced or dropped)"
  - "Search matches runtime strings only; numbers are not stringified"

requirements-completed: [UX-01]

coverage:
  - id: D1
    description: "A loadable bundle with null optional fields survives a non-matching search and shows the empty state"
    requirement: UX-01
    verification:
      - kind: integration
        ref: "tests/integration/stack-load-search.test.tsx"
        status: pass
      - kind: e2e
        ref: "bash scripts/verify.sh --browser (SMOKE PASS 25 checks)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Wrong-typed nodes, edges and links are refused at load with module, array and index; null entries no longer throw"
    requirement: UX-01
    verification:
      - kind: security
        ref: "tests/security/stack-load-shapes.test.ts"
        status: pass
    human_judgment: false
  - id: D3
    description: "Default and SaaS preset stacks re-save byte-identically after load"
    requirement: UX-01
    verification:
      - kind: security
        ref: "tests/security/stack-load-shapes.test.ts (round trip)"
        status: pass
    human_judgment: false

duration: 25min
completed: 2026-12-16
status: complete
---

# Phase 8 Plan 04: Stack-load shape validation and string-only search Summary

**A `stack-1.0.0` bundle with null optional fields now loads and searches safely, and wrong-typed nodes, edges and links are refused at load with an error naming the module, array and index (CR-01, I1).**

## Accomplishments

- `matchesQuery` tests only runtime strings; jump-target labels fall back to the node id or edge predicate unless the label is a non-empty string.
- `loadStackFromString` drops null optional keys (node: uri, kind, description, sourceRef, properties, constraints; edge and link: label, directed, metadata), then requires `isValidNodeShape` / `isValidEdgeShape` for every module node, module edge and cross-layer link, before the limit loop and composition. A `null` entry no longer throws a TypeError.
- Browser smoke gained `checkNullFieldBundle` (last check of the visualizer journey): a numeric-uri bundle is refused with the alert banner and loads nothing; a null-field bundle loads, a non-matching query shows the empty state with the canvas intact.
- Docs describe the load rules; CR-01 marked `fixed` in the review disposition; 08-VALIDATION gained the 08-04 rows.

## Task Commits

1. **Task 1 (tracer): string-only search guard** - `f5c6d57` (fix). Red run: `bash scripts/verify.sh --only lint unit:search-filter integration:stack-load-search` failed with `TypeError: Cannot read properties of null (reading 'toLowerCase')`; green after the change. Tracer verify re-run passed before expanding.
2. **Task 2: load-time shape validation and null normalisation** - `0c25eaa` (fix). Red run: `bash scripts/verify.sh --only lint security:stack-load-shapes` failed first with `TypeError: Cannot read properties of null (reading 'id')` (null node entry) plus the missing-error cases; green after the change.
3. **Task 3: smoke proof, docs, bookkeeping** - `521be23` (test)

## Verification

- `bash scripts/verify.sh` PASS 27/27; `bash scripts/verify.sh --browser` PASS 28/28 with `SMOKE PASS 25 checks` (baseline 23, plus 2 `ok -` lines).
- `bash scripts/verify.sh --list` shows no `browser:` stage. `pnpm-lock.yaml` and dependency blocks unchanged.
- Existing limit tests in `tests/security/ingest-bounds.test.ts` pass unchanged.

## Deviations from Plan

None - plan executed as written. Environment note: the agent worktree started at an older commit, so it was fast-forwarded to `gsd/phase-08-search-reorder-smoke` and `pnpm install --frozen-lockfile` was run from the existing lockfile (no new packages).

## Flagged assumptions (carried from the plan, still unresolved)

- CR-01-A1: null-to-absent normalisation applies only to the optional fields of stack-1.0.0 nodes, edges and links; Scene-IR JSON keeps rejecting null (covered by a test).
- CR-01-A2: module `graphs` descriptors are not validated; a null `label` inside a graph descriptor is the same defect class and stays open.
- CR-01-A3: files with partly working wrong-typed fields (for example a numeric `uri`) are now refused, an approved behaviour change.
- CR-01-A4: a numeric `uri` of `42` is not matched by the query `42`; deliberate and tested.

## Open residuals

- Graph descriptors unvalidated (CR-01-A2).
- WR-01 to WR-05 and IN-01 to IN-06 remain open (plan 08-05); W6/IN-04 untouched.

## Known Stubs

None.

## Threat Flags

None. T-08-12 mitigated (shape validation plus string-only matcher, tests at three tiers and a built-app check); T-08-13 accepted as planned; T-08-SC: no packages installed.

## Self-Check: PASSED

Created files exist (`tests/integration/stack-load-search.test.tsx`, `tests/security/stack-load-shapes.test.ts`); commits `f5c6d57`, `0c25eaa`, `521be23` are ancestors of HEAD.
