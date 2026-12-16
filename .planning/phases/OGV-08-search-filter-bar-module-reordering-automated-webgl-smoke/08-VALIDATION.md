---
phase: "8"
slug: "search-filter-bar-module-reordering-automated-webgl-smoke"
status: draft
nyquist_compliant: false
wave_0_complete: false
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
| 08-01-01 | 01 | 1 | UX-01 | system | `bash scripts/verify.sh --only lint system:visualizer-e2e` | ⬜ pending |
| 08-01-02 | 01 | 1 | UX-01 | unit+integration | `bash scripts/verify.sh --only lint unit:search-filter system:visualizer-e2e integration:inspector-ui` | ⬜ pending |
| 08-01-03 | 01 | 1 | UX-01 | full | `bash scripts/verify.sh && pnpm run build` | ⬜ pending |
| 08-02-01 | 02 | 2 | DATA-02 | full | `bash scripts/verify.sh` | ⬜ pending |
| 08-02-02 | 02 | 2 | DATA-02 | unit+integration | `bash scripts/verify.sh --only lint unit:stack-composer integration:inspector-ui system:visualizer-e2e` | ⬜ pending |
| 08-02-03 | 02 | 2 | DATA-02 | full | `bash scripts/verify.sh && pnpm run build` | ⬜ pending |
| 08-03-01 | 03 | 3 | TEST-01 | browser e2e | `pnpm run build && pnpm run smoke:webgl` | ⬜ pending |
| 08-03-02 | 03 | 3 | TEST-01 | browser e2e | `pnpm run build && pnpm run smoke:webgl` | ⬜ pending |
| 08-03-03 | 03 | 3 | TEST-01 | full+browser | `bash scripts/verify.sh --browser` | ⬜ pending |

Threat mitigations are listed in each plan's `<threat_model>`.

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `tests/unit/search-filter.test.ts` — covers `UX-01` pure search/filter logic (label/ID/tier/predicate matching, special-char safety, jump target ordering)
- [ ] `scripts/smoke-webgl-pages.mjs` — covers `TEST-01` repeatable headless Chromium WebGL + Pages smoke runner

*(Existing files `tests/unit/plate-layout.test.ts`, `tests/unit/stack-composer.test.ts`, `tests/integration/inspector-ui.test.tsx`, `tests/system/visualizer-e2e.test.ts`, and `tests/torture/webgl-lifecycle.test.ts` exist and will be extended in their respective plans.)*

---

## Manual-Only Verifications

*All phase behaviors have automated verification.*

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 60s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
