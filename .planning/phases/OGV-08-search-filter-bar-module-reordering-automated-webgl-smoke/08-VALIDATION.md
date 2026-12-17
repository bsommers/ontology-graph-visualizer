---
phase: "8"
slug: "search-filter-bar-module-reordering-automated-webgl-smoke"
status: validated
nyquist_compliant: true
wave_0_complete: true
created: "2026-12-15"
---

# Phase 8 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest `5.1.1` (`environment: "node"`) + `scripts/verify.sh` + `scripts/smoke-webgl-pages.mjs` (`playwright-core` `1.38.0`) |
| **Config file** | `vitest.config.ts` |
| **Quick run command** | `bash scripts/verify.sh --quick` |
| **Full suite command** | `bash scripts/verify.sh && pnpm run build && pnpm run smoke:webgl` |
| **Estimated runtime** | ~17 seconds (`--quick`), ~35 seconds (full + WebGL smoke) |

---

## Sampling Rate

- **After every task commit:** Run `bash scripts/verify.sh --quick`
- **After every plan wave:** Run `bash scripts/verify.sh --tier lint,unit,integration,system`
- **Before `/gsd-verify-work`:** `bash scripts/verify.sh && pnpm run build && pnpm run smoke:webgl` must be green
- **Max feedback latency:** 60 seconds (full verify plus build or smoke)

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command (core; see the plan's `<automated>` for extra guards) | Status |
|---|---|---|---|---|---|---|
| 08-01-01 | 01 | 1 | UX-01 | system | `bash scripts/verify.sh --only lint system:visualizer-e2e` | ✅ green |
| 08-01-02 | 01 | 1 | UX-01 | unit+integration | `bash scripts/verify.sh --only lint unit:search-filter system:visualizer-e2e integration:inspector-ui` | ✅ green |
| 08-01-03 | 01 | 1 | UX-01 | full | `bash scripts/verify.sh && pnpm run build` | ✅ green |
| 08-02-01 | 02 | 2 | DATA-02 | full | `bash scripts/verify.sh` | ✅ green |
| 08-02-02 | 02 | 2 | DATA-02 | unit+integration | `bash scripts/verify.sh --only lint unit:stack-composer integration:inspector-ui system:visualizer-e2e` | ✅ green |
| 08-02-03 | 02 | 2 | DATA-02 | full | `bash scripts/verify.sh && pnpm run build` | ✅ green |
| 08-03-01 | 03 | 3 | TEST-01 | browser e2e | `pnpm run build && pnpm run smoke:webgl` | ✅ green |
| 08-03-02 | 03 | 3 | TEST-01 | browser e2e | `pnpm run build && pnpm run smoke:webgl` | ✅ green |
| 08-03-03 | 03 | 3 | TEST-01 | full+browser | `bash scripts/verify.sh --browser` | ✅ green |
| 08-04-01 | 04 | 1 | UX-01 | unit+integration | `bash scripts/verify.sh --only lint unit:search-filter integration:stack-load-search` | ✅ green |
| 08-04-02 | 04 | 1 | UX-01 | security+integration | `bash scripts/verify.sh --only lint security:stack-load-shapes security:ingest-bounds unit:stack-composer unit:saas-devops-stack unit:turtle-roundtrip integration:ingest-pipeline integration:stack-load-search unit:search-filter` | ✅ green |
| 08-04-03 | 04 | 1 | UX-01 | full+browser | `bash scripts/verify.sh && bash scripts/verify.sh --browser` | ✅ green |
| 08-05-01 | 05 | 2 | UX-01 | integration+browser | `bash scripts/verify.sh --only lint integration:search-jump integration:search-reorder-wiring && pnpm run build && pnpm run smoke:webgl` | ✅ green |
| 08-05-02 | 05 | 2 | UX-01 | unit+integration+browser | `bash scripts/verify.sh --only lint unit:search-filter integration:search-reorder-wiring integration:search-jump && pnpm run build && pnpm run smoke:webgl` | ✅ green |
| 08-05-03 | 05 | 2 | UX-01, TEST-01 | full+browser | `bash scripts/verify.sh && bash scripts/verify.sh --browser` | ✅ green |

| gap | - | - | UX-01 (row click, Jump, Enter, arrows call the jump with the right target) | integration | `bash scripts/verify.sh --only integration:search-reorder-wiring` | ✅ green |
| gap | - | - | DATA-02 (move buttons reorder their own tier; Undo/Redo) | integration | `bash scripts/verify.sh --only integration:search-reorder-wiring` | ✅ green |

Threat mitigations are listed in each plan's `<threat_model>`.

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [x] `tests/unit/search-filter.test.ts` — covers `UX-01` pure search/filter logic (label/ID/tier/predicate matching, special-char safety, jump target ordering)
- [x] `scripts/smoke-webgl-pages.mjs` — covers `TEST-01` repeatable headless Chromium WebGL + Pages smoke runner

*(Existing files `tests/unit/plate-layout.test.ts`, `tests/unit/stack-composer.test.ts`, `tests/integration/inspector-ui.test.tsx`, `tests/system/visualizer-e2e.test.ts`, and `tests/torture/webgl-lifecycle.test.ts` exist and will be extended in their respective plans.)*

---

## Manual-Only Verifications

| Behavior | Requirement | Why manual | Instructions |
|----------|-------------|------------|--------------|
| _None_ | - | - | Every behaviour in this phase now has an automated check. |

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or Wave 0 dependencies
- [x] Sampling continuity: no 3 consecutive tasks without automated verify
- [x] Wave 0 covers all MISSING references
- [x] No watch-mode flags
- [x] Feedback latency < 60s
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** validated 2026-12-16 (`verify.sh` 25/25; `verify.sh --browser` passed)

## Known Defects (from 08-REVIEW.md, no tests added)

IN-01 to IN-06 remain open, including W6 (IN-04, keyboard focus lost at a move boundary). CR-01 was fixed by plan 08-04 and WR-01 to WR-05 by plan 08-05. Passing status does not cover the open items.
