---
phase: OGV-08-search-filter-bar-module-reordering-automated-webgl-smoke
verified: 2026-12-16T20:43:53Z
status: gaps_found
score: 29/31 must-haves verified
covered_files:
  - ".planning/phases/OGV-08-search-filter-bar-module-reordering-automated-webgl-smoke/08-01-PLAN.md"
  - ".planning/phases/OGV-08-search-filter-bar-module-reordering-automated-webgl-smoke/08-01-SUMMARY.md"
  - ".planning/phases/OGV-08-search-filter-bar-module-reordering-automated-webgl-smoke/08-02-PLAN.md"
  - ".planning/phases/OGV-08-search-filter-bar-module-reordering-automated-webgl-smoke/08-02-SUMMARY.md"
  - ".planning/phases/OGV-08-search-filter-bar-module-reordering-automated-webgl-smoke/08-03-PLAN.md"
  - ".planning/phases/OGV-08-search-filter-bar-module-reordering-automated-webgl-smoke/08-03-SUMMARY.md"
  - "docs/usermanual/02-3d-navigation-and-themes.md"
  - "docs/usermanual/03-stacks-and-bfo2020-ontologies.md"
  - "docs/usermanual/06-security-and-verification.md"
  - "eslint.config.js"
  - "package.json"
  - "scripts/smoke-webgl-pages.mjs"
  - "scripts/verify.sh"
  - "src/index.ts"
  - "src/layout/plateTreeLayout.ts"
  - "src/model/searchFilter.ts"
  - "src/model/stackComposer.ts"
  - "src/scene/OntologySceneRenderer.ts"
  - "src/scene/cameraContract.ts"
  - "src/ui/SearchFilterBar.tsx"
  - "src/ui/StackManagerPanel.tsx"
  - "src/ui/VisualizerShell.tsx"
  - "src/ui/useVisualizerStore.ts"
  - "tests/integration/inspector-ui.test.tsx"
  - "tests/integration/search-reorder-wiring.test.tsx"
  - "tests/system/visualizer-e2e.test.ts"
  - "tests/torture/webgl-lifecycle.test.ts"
  - "tests/unit/plate-layout.test.ts"
  - "tests/unit/search-filter.test.ts"
  - "tests/unit/stack-composer.test.ts"
covered_digest: "v3:sha256:4a861136d128b0d28e9d3ec8551d728b075f98b40f6783a5d2bf36f3a60a7fd4"
behavior_unverified: 0
overrides_applied: 0
gaps:
  - truth: "Nodes and edges missing an optional uri or label fall back to id or predicate, never a blank row (and ROADMAP SC1: the user can search and jump in the viewport)"
    status: failed
    reason: "A stack-1.0.0 bundle with a null node uri or null edge label loads and renders, then the first search keystroke throws during render and unmounts the whole app (blank page, unsaved edits lost). Reproduced in the built app (REVIEW CR-01)."
    artifacts:
      - path: "src/model/searchFilter.ts"
        issue: "matchesQuery (lines 44-46) excludes only undefined, then calls value.toLowerCase(); null or a number throws"
      - path: "src/ingest/stackIo.ts"
        issue: "The stack-1.0.0 branch of loadStackFromString does not validate node or edge field types (pre-existing; reachable as a crash because of the new search code)"
    missing:
      - "matchesQuery matches only values with typeof 'string'"
      - "Validate node and edge shapes in the stack-1.0.0 load branch (isValidNodeShape / isValidEdgeShape from loader.ts), or normalise null optional fields to absent"
      - "Regression test: load a bundle with uri null and edge label null, then search a non-matching query"
---

# Phase 8: Search/Filter Bar, Module Reordering & Automated WebGL Smoke Verification Report

**Phase Goal:** Enable fast node/edge discovery in large stacks (127+ nodes), explicit subgraph/module ordering, and automated headless Chromium WebGL E2E checks.
**Verified:** 2026-12-16T20:43:53Z
**Status:** gaps_found
**Re-verification:** No, initial verification

The three features exist, are wired and work on well-formed data. One defect blocks: the new search code crashes the app on a class of stack files the loader accepts.

## Goal Achievement

### Observable Truths

"Probe" means a throwaway headless Chromium script run by this verification against a fresh `dist/` (kept outside the repo).

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| SC1 | Search by label, ID or tier in the viewport and jump camera focus to matches | FAILED | Works on built-in data (probe: camera moved on jump). Crashes the app for bundles with null optional fields; see gap |
| SC2 | Reorder Tier 2-4 modules with deterministic layout and Undo/Redo | VERIFIED | `reorderTierModule` -> `REORDER_MODULE` -> `applyStackUpdate`; e2e and wiring tests pass |
| SC3 | Repeatable Playwright smoke verifies `dist/` and `docs/` with 0 console/page errors | VERIFIED | `verify.sh --browser` PASS 26/26, `SMOKE PASS 23 checks` |
| 1 | Typing a label, ID or predicate dims non-matches and lists matches | VERIFIED | `filterSceneEntities` -> shell -> `setSelection`; e2e colour counts; probe screenshot differs |
| 2 | Enter or Jump to Match moves the camera, selects the node, reveals a hidden tier | VERIFIED | `handleSearchJump`. Probe: canvas changed on re-jump from a fixed preset, also for a hidden tier; a click at canvas centre hit the target. No committed test covers the shell's `focusNode` call |
| 3 | Placeholder copy; 0-match heading, body and clear button | VERIFIED | SSR test with exact strings |
| 4 | Empty result dims without unloading canvas; empty document gives zero matches and empty plates | VERIFIED | e2e and smoke; probe with a 0-node document: empty state, canvas present, no errors |
| 5 | Loading fallback shows until the renderer mounts | VERIFIED | SSR test shows it; probe found it gone after mount |
| 6 | Regex metacharacters never throw and match literally | VERIFIED | `includes` only; unit test |
| 7 | Ordered rows, nodes before edges, tier badge, label, ID, jump action | VERIFIED | Unit and SSR tests; row click covered by wiring test |
| 8 | Tier or predicate alone filters | VERIFIED | Unit tests |
| 9 | Missing optional uri or label falls back, never a blank row | FAILED | Absent fields fall back; `null` crashes (gap) |
| 10 | At most 50 rows with true total, scrolling list | VERIFIED | SSR test; smoke |
| 11 | Zero, one and many match behaviour with wrapping | VERIFIED | Unit `stepMatchIndex`; smoke cycling on query "a" |
| 12 | (backstop) Search visibly dims in WebGL and keeps the jumped-to match highlighted | VERIFIED | Observed in probe screenshot. The result list can occlude it, see warning W1 |
| 13 | (backstop) Long queries and labels wrap or truncate without overlapping tier labels or move-xz banner | VERIFIED | Smoke 200-character query; probe with 400-character label and URI |
| 14 | Move a Tier 2/3/4 module; 3D positions follow | VERIFIED | e2e positions; smoke canvas change; wiring test per tier |
| 15 | Undo restores order and positions, Redo reapplies | VERIFIED | e2e `DATA-02 module reorder` |
| 16 | Empty tier shows a hint and no enabled control | VERIFIED | SSR test |
| 17 | Up and down buttons with accessible names; deterministic layout | VERIFIED | SSR test; `collectBucketsByTier` keeps declared order |
| 18 | 0/1 module disables both; first and last boundaries | VERIFIED | SSR test |
| 19 | Empty module name falls back to id | VERIFIED | SSR test |
| 20 | Invalid reorder shows the `Action failed:` copy | VERIFIED | Reducer test; `errorMessage` renders in `visualizer-alert-banner` |
| 21 | Order survives stack-1.0.0 save and load | VERIFIED | Unit test `reordered stacks` |
| 22 | (backstop) Long module lists scroll without clipping buttons | VERIFIED | Smoke `checkLongModuleList` |
| 23 | (backstop) Long module names truncate, buttons stay clickable | VERIFIED | Smoke, 300-character name |
| 24 | `smoke:webgl` exits 0 only with 0 console, page and request errors | VERIFIED | Final `problems.length === 0` check; collector self-check |
| 25 | Run proves live WebGL, 127-node load, search jump, reorder with Undo, flip | VERIFIED | All present in the run. The jump is proven for selection only, see W4 |
| 26 | Missing WebGL shows the alert banner; smoke asserts it absent | VERIFIED | `assertNoAlert`; probe with WebGL disabled showed the banner |
| 27 | Docs pass covers index, chapter, Mermaid, traversal | VERIFIED | Smoke output |
| 28 | `verify.sh --browser` builds then smokes; default and `--quick` stay Node-only | VERIFIED | Ran; `--list` has 25 stages and no `browser:` entry |

**Score:** 29/31 truths verified (0 present, behavior-unverified). Both failures share one root cause.

### Required Artifacts and Key Links

| Check | Result |
|-------|--------|
| `verify.artifacts` 08-01 | 4/4 pass |
| `verify.artifacts` 08-02 | 3/4; `StackManagerPanel.tsx` "Missing pattern: module-move-up" is a false negative (test id is the template `module-move-${direction}-${mod.id}`; the smoke clicks it) |
| `verify.artifacts` 08-03 | 3/3 pass |
| `verify.key-links` | 8/8 verified |

All artifacts are substantive, imported and used. Rendered data flows from `state.document` and `state.stack`; no hollow or static sources.

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| Full suite | `bash scripts/verify.sh` | PASS 25/25 | PASS |
| Build and browser smoke | `bash scripts/verify.sh --browser` | `SMOKE PASS 23 checks` | PASS |
| Missing browser fails | `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/nonexistent/chrome node scripts/smoke-webgl-pages.mjs` | `SMOKE FAIL`, exit 1 | PASS |
| Bad module override fails | `PLAYWRIGHT_MODULE_PATH=/nonexistent/index.mjs pnpm run smoke:webgl` | `SMOKE PASS` | FAIL (W5) |
| Search on bundle with null `uri` / null edge `label` | Probe: load, type `zzz` | `Cannot read properties of null (reading 'toLowerCase')`, page blank | FAIL (gap) |

### Probe Execution

No `scripts/*/tests/probe-*.sh` declared or present.

### Requirements Coverage

| Requirement | Source Plan | Status | Evidence |
|-------------|-------------|--------|----------|
| UX-01 | 08-01 | BLOCKED (partial) | Feature delivered; crash in the gap. `REQUIREMENTS.md` marks it Complete, which is premature |
| DATA-02 | 08-02 | SATISFIED | Truths 14-23 |
| TEST-01 | 08-03 | SATISFIED | Truths 24-28; weaknesses W4, W5 |

No orphaned requirements: `REQUIREMENTS.md` maps exactly these three to Phase 8, and each is claimed by a plan.

### Test Quality Audit

No skipped or todo tests and no circular fixtures found. Insufficient assertion: the smoke and Node tests never assert that a UI jump moves the camera. No CONTEXT.md, so the decision coverage gate was not evaluated.

### Anti-Patterns and Warnings

No TBD, FIXME, XXX, TODO or placeholder markers in the phase's source, script or test files.

| ID | Source | Finding | Severity | Effect on must-haves |
|----|--------|---------|----------|----------------------|
| CR-01 | REVIEW | Null or non-string field crashes search | Blocker | Fails truth 9 and SC1 |
| W1 | REVIEW WR-01, UI blocker | Result list stays open over the jump target. Reproduced at 1280x720 (canvas centre y=489, list 262-583); not at 1440x900 | Warning | None strictly: camera, selection and highlight happen, and Escape reveals the node. It does weaken "fast discovery"; developer decision below |
| W2 | REVIEW WR-02 | Active match index is positional and goes stale after reorder or edit (code read) | Warning | None |
| W3 | REVIEW WR-03 | Removed predicate stays stored and can reactivate (code read: the shell derives, never dispatches) | Warning | None |
| W4 | REVIEW WR-04 | Smoke jump check would pass without the `focusNode` call; next/prev on a single match is vacuous | Warning | Truth 25 only partly covers the jump |
| W5 | REVIEW WR-05 | Bad `PLAYWRIGHT_MODULE_PATH` silently ignored (reproduced) | Warning | Bears on the smoke prohibition |
| W6 | UI fix 2 | Keyboard focus drops to body when a reorder button becomes disabled (code read) | Warning | None |
| I1 | This verification | A node with no `label` in a stack bundle crashes on load (`node.label.trim()` in the renderer, code the phase did not change) | Info | Same loader-validation fix covers it |

### Human Verification Required

These do not change the status; resolve them alongside the gap. The six prohibitions are judgment-tier, so each needs explicit sign-off.

1. **Jump target occlusion (W1).** At 1280x720, search `a`, press Enter. Decide whether the list covering the focused node until Escape is acceptable. Why human: UX judgement.
2. **Search, filter and jump change no ontology data.** Verifier view: holds (search actions set only search fields; jump toggles view state and selection).
3. **No partial list presented as complete.** Verifier view: holds (`Showing 50 of N matches`).
4. **Reorder changes no ontology content; Tier 1 never reorders.** Verifier view: holds; with duplicate ids across modules the composed definition changes (DATA-02-A1, documented).
5. **Reorder keeps offsets, unsaved drafts and selection.** Verifier view: holds by code read (`applyStackUpdate` keeps dirty drafts and existing selection); no test targets drafts.
6. **Smoke never reports success with something missing or skipped.** Verifier view: holds for browser, build and WebGL; decide whether W5 violates it.
7. **Smoke downloads nothing and contacts no non-loopback host.** Verifier view: holds by code read (non-loopback requests are aborted and fail the run).

### Gaps Summary

One gap. `matchesQuery` trusts field types that the `stack-1.0.0` load path does not check, so a loadable file with `null` for an absent URI or edge label blanks the app on the first search. The same file is usable until the user types. The fix is small: a `typeof value === "string"` guard, shape validation on load, and a regression test.

---

_Verified: 2026-12-16T20:43:53Z_
_Verifier: Claude (gsd-verifier)_
