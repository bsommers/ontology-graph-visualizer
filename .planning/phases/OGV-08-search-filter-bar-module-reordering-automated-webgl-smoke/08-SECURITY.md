---
phase: "08"
slug: "search-filter-bar-module-reordering-automated-webgl-smoke"
status: verified
# threats_open = count of OPEN threats at or above workflow.security_block_on severity (the blocking gate)
threats_open: 0
asvs_level: 1
created: "2026-12-16"
---

# Phase 08 — Security

> Per-phase security contract: threat register, accepted risks, and audit trail.
> Audited range: `cfa325c..HEAD`. Block threshold: high. ASVS level 1 (presence in code); tests and the browser smoke were located, not executed, by this audit.

---

## Trust Boundaries

| Boundary | Description | Data Crossing |
|----------|-------------|---------------|
| loaded ontology file -> search results DOM | untrusted labels, IDs and predicates are rendered | untrusted strings |
| keyboard input -> matching and rendering | query text drives a scan over up to the ingest limit of entities | user text |
| loaded module names and ids -> panel attributes | untrusted strings appear in text, title and aria-label | untrusted strings |
| UI action -> stack state | a reorder mutates the persisted stack | stack state |
| loopback HTTP client -> smoke static server | request paths reach the filesystem | request paths |
| pages under test -> headless browser | page content runs in an unsandboxed Chromium | repo-built content |
| environment variables -> script | caller chooses the module and browser binary executed | local paths |

---

## Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation (evidence) | Status |
|-----------|----------|-----------|----------|-------------|-----------------------|--------|
| T-08-01 | Denial of Service | searchFilter query matching | medium | mitigate | literal `includes` (`src/model/searchFilter.ts:45`), no RegExp; single passes (`:120`, `:133`); metacharacter test (`tests/unit/search-filter.test.ts:77`) | closed |
| T-08-02 | Tampering (XSS) | SearchFilterBar rows and options | high | mitigate | JSX text/attributes only (`src/ui/SearchFilterBar.tsx:230`, `:337`, `:361`); grep of `src/` finds no raw HTML sink; escaped-markup SSR test (`tests/integration/inspector-ui.test.tsx:636`) | closed |
| T-08-03 | Tampering | reorderTierModule | medium | mitigate | tier guard (`src/model/stackComposer.ts:424`), existence check (`:430`), copy-on-write (`:439`); `composeStack` validation via `src/ui/useVisualizerStore.ts:271` -> `stackComposer.ts:308` (reports warnings, does not reject) | closed |
| T-08-04 | Information Disclosure | static server path handling | high | mitigate | `scripts/smoke-webgl-pages.mjs`: single decode (`:61`), NUL reject (`:65`), realpath containment incl. directory index (`:71-80`), raw traversal self-check (`:649-657`) | closed |
| T-08-05 | Denial of Service | results list DOM size | medium | mitigate | 50-row cap (`src/model/searchFilter.ts:74`, `src/ui/SearchFilterBar.tsx:73`); SSR row-count test (`tests/integration/inspector-ui.test.tsx:596`) | closed |
| T-08-06 | Tampering (XSS) | module rows | low | mitigate | React text and attribute escaping only (`src/ui/StackManagerPanel.tsx:168`, `:191`, `:200`) | closed |
| T-08-07 | Repudiation | undo history | low | mitigate | boundary no-op returns same state (`src/ui/useVisualizerStore.ts:604`); effective reorder goes through `applyStackUpdate` with label (`:615`); sole UI entry point dispatches `REORDER_MODULE` | closed |
| T-08-08 | Information Disclosure | server network exposure | medium | mitigate | GET/HEAD only (`scripts/smoke-webgl-pages.mjs:94`), `127.0.0.1` port 0 (`:113`), closed in `finally` (`:676-678`) | closed |
| T-08-09 | Elevation of Privilege | Chromium with `--no-sandbox` | medium | mitigate | non-loopback requests aborted and recorded (`scripts/smoke-webgl-pages.mjs:224-229`), any record fails the run (`:674`); pages navigate only to the local servers | closed |
| T-08-10 | Tampering | PLAYWRIGHT_MODULE_PATH and browser path variables | low | accept | Accepted Risks Log R-08-01 | closed |
| T-08-11 | Tampering (XSS) | md-viewer doc parameter | medium | mitigate | traversal probe: viewer hidden, no passwd request (`scripts/smoke-webgl-pages.mjs:625-635`); page errors fail at `:674` | closed |
| T-08-SC | Tampering | npm/pip/cargo installs (plans 01-03) | high | mitigate | `pnpm-lock.yaml` not in the diff; `package.json` adds only the `smoke:webgl` script; smoke script downloads nothing | closed |

*Status: open · closed · open — below high threshold (non-blocking)*
*Severity: critical > high > medium > low — only open threats at or above workflow.security_block_on count toward threats_open*
*Disposition: mitigate (implementation required) · accept (documented risk) · transfer (third-party)*

---

## Accepted Risks Log

| Risk ID | Threat Ref | Rationale | Accepted By | Date |
|---------|------------|-----------|-------------|------|
| R-08-01 | T-08-10 | The variables are set by the developer who already controls the shell running the script. | Plan 08-03 threat model (no separate human sign-off recorded) | 2026-12-16 (logged) |

*Accepted risks do not resurface in future audit runs.*

---

## Unregistered Flags and Notes

No `## Threat Flags` sections in the three SUMMARY files. Non-blocking notes from verification:

- The smoke script also loads a Playwright module found beside a `playwright` executable on `PATH` (`scripts/smoke-webgl-pages.mjs:145`). T-08-10 names the override variables, not this fallback.
- The T-08-11 probe exercises path traversal only, not a markup payload in `?doc=`.
- The T-08-05 cap covers result rows; the predicate `<select>` options are not capped.

---

## Security Audit Trail

| Audit Date | Threats Total | Closed | Open | Run By |
|------------|---------------|--------|------|--------|
| 2026-12-16 | 12 | 12 | 0 | gsd-security-auditor |

---

## Sign-Off

- [x] All threats have a disposition (mitigate / accept / transfer)
- [x] Accepted risks documented in Accepted Risks Log
- [x] `threats_open: 0` confirmed
- [x] `status: verified` set in frontmatter

**Approval:** verified 2026-12-16
