# Phase 8: Search/Filter Bar, Module Reordering & Automated WebGL Smoke — Research

**Researched:** 2026-12-15
**Domain:** React + `lumagrid` Viewport Search/Filtering (`UX-01`), Modular 4-Tier Stack Reordering & Deterministic Layout (`DATA-02`), Headless Chromium WebGL + GitHub Pages E2E Smoke (`TEST-01`)
**Confidence:** HIGH (all source modules, layout internals, renderer hooks, test tiers, and local Chromium/Playwright capabilities verified directly in-repo)

---

## Summary

Phase 8 delivers three cohesive capabilities on top of the verified `v1.1` baseline (`PASS 23/23 17s`):

1. **`UX-01` (Viewport Search/Filter Bar & Focus Jump):** The renderer already exposes `RendererAdapter.focusNode(nodeId)` (`src/scene/OntologySceneRenderer.ts:1515`), `CameraController.focusNode(...)`, and an existing dim/highlight pipeline inside `OntologySceneRenderer.applySelectionStyles()` (`src/scene/OntologySceneRenderer.ts:2563`). Extending `SelectionState` (`src/scene/cameraContract.ts`) with optional search-highlighted node/edge ID sets lets live search and tier/predicate filtering dim non-matching scene elements in-place on `InstancedMesh` and edge materials without rebuilding geometries, while a pure Node-compatible search helper in `src/model/` drives the viewport header search bar and match-cycling focus jumps.
2. **`DATA-02` (Tier 2–4 Module/Subgraph Reordering):** Inspection of `src/layout/plateTreeLayout.ts:319-322` revealed a critical blocker: `collectBucketsByTier(doc)` currently discards `doc.graphs` order and sorts every tier's subgraphs alphabetically via `compareStringId(a.graphId, b.graphId)`. Because `composeStack` (`src/model/stackComposer.ts:255-264`) already emits `document.graphs` in `stack.tier2Middle`, `stack.tier3Domains`, `stack.tier4Graphs` order, preserving `doc.graphs` order in `collectBucketsByTier` (with `compareStringId` fallback only for undeclared graph IDs) is required so reordering Tier 2–4 modules in `StackManagerPanel` produces deterministic 3D layout updates (`grid`, `force`, and equal-mass `gravity` tie-breaking). Adding a pure `reorderTierModule` helper in `src/model/stackComposer.ts` and wiring a `REORDER_MODULE` action through `applyStackUpdate` in `src/ui/useVisualizerStore.ts` automatically integrates with the 100-step `EditorHistoryState` Undo/Redo stack and `stack-1.0.0` JSON round-trip.
3. **`TEST-01` (Automated Playwright WebGL + Pages Smoke):** Neither `playwright` nor `@playwright/test` is in `package.json`, and adding speculative npm packages is discouraged by `AGENTS.md` / `docs/adr/0001-toolchain-and-architecture.md`. However, `/usr/share/nodejs/playwright-core` (`1.38.0`) and cached Playwright Chromium binaries (`~/.cache/ms-playwright/chromium_headless_shell-1255` + `chromium-1255`) are already installed locally and verified to initialize a WebGL context (`{"vendor":"WebKit","renderer":"WebKit WebGL"}`) under SwiftShader/ANGLE flags. A self-contained `scripts/smoke-webgl-pages.mjs` script (supporting local `node_modules` `playwright` / `playwright-core` first, falling back to system `playwright-core` and `os.homedir()` `.cache/ms-playwright` discovery) serving `dist/` and `docs/` over an ephemeral `127.0.0.1:0` HTTP server verifies both targets with 0 console/page errors and zero hardcoded paths or port collisions.

**Primary recommendation:** Split Phase 8 into 3 focused plans matching `.planning/ROADMAP.md`: (08-01) pure search/filter model + `SelectionState`/renderer highlight support + viewport header search bar with focus jump; (08-02) `collectBucketsByTier` declared-order preservation + `reorderTierModule` + `REORDER_MODULE` undo/redo + `StackManagerPanel` move up/down controls; (08-03) `scripts/smoke-webgl-pages.mjs` + `package.json` `smoke:webgl` script + optional `scripts/verify.sh --browser` integration.

---

## Project Constraints (from AGENTS.md)

- **Unidirectional imports:** `src/model/` -> none; `src/ingest/` & `src/layout/` -> `src/model/`; `src/scene/` -> `src/model/`, `src/layout/`; `src/ui/` -> `src/model/`, `src/ingest/`, `src/layout/`, `src/scene/`, `lumagrid`.
- **Node-pure core:** `src/model/`, `src/ingest/`, `src/layout/`, and `src/scene/cameraContract.ts` + `src/scene/rendererAdapter.ts` must remain 100% Node-compatible with zero DOM or WebGL imports (`vitest` runs in `environment: "node"`).
- **Read-only & gitignored paths:** Never modify files under `spec/`. Never commit large data to `raw_inputs/` or generated artifacts to `output/`.
- **Zero-warning gate:** `tsc --noEmit` (`pnpm run typecheck`) and `eslint . --max-warnings 0` (`pnpm run lint`) must stay clean.
- **Dependency discipline:** No speculative dependencies (`AGENTS.md`, `docs/adr/0001-toolchain-and-architecture.md`, `docs/adr/0002-editor-architecture.md`); keep `typescript` pinned at `5.9.3` (`typescript-eslint@8.74.0` requires `< 6.1.0`) and `three`/`@types/three` pinned together at `0.187.0`.
- **Headless `lumagrid` rule:** Use `lumagrid/transforms` (not root `lumagrid`) in pure logic/Node tests to avoid missing optional peer dependencies (`d3`, `recharts`, `@nivo/bar`).
- **Portability:** Use repo-relative paths only (no absolute machine paths or hardcoded usernames).
- **Verification gates:** Run `bash scripts/verify.sh --quick` before every commit, and `bash scripts/verify.sh && pnpm run build` before finishing the milestone. Refresh `docs/CHECKPOINT.md` at phase/commit boundaries.

---

## Phase Requirements

<phase_requirements>
| ID | Description | Research Support |
| --- | --- | --- |
| UX-01 | Live node/edge search and tier/predicate filter bar in the viewport header with focus jump | Pure search/filter helper (`src/model/`), optional search-highlight fields on `SelectionState` (`src/scene/cameraContract.ts`) + `applySelectionStyles` (`src/scene/OntologySceneRenderer.ts`), viewport header bar in `src/ui/VisualizerShell.tsx`, `focusNode` + auto-unhide tier on jump, `/` or `Ctrl+K` shortcut guarded from editable inputs. |
| DATA-02 | Subgraph/module ordering controls in `StackManagerPanel` | Fix `collectBucketsByTier` in `src/layout/plateTreeLayout.ts:319-322` to preserve `doc.graphs` order (with `compareStringId` fallback for undeclared IDs and equal-mass `gravity` ties); add `reorderTierModule` in `src/model/stackComposer.ts`; add `REORDER_MODULE` action in `src/ui/useVisualizerStore.ts` via `applyStackUpdate` (100-step Undo/Redo + `stack-1.0.0` persistence); add Move Up / Move Down buttons in Tier 2, 3, and 4 sections of `src/ui/StackManagerPanel.tsx`. |
| TEST-01 | Repeatable Playwright headless WebGL E2E smoke test script integrated with `scripts/` | Add `scripts/smoke-webgl-pages.mjs` + `package.json` `"smoke:webgl"` (and optional `scripts/verify.sh --browser` hook); static `127.0.0.1:0` HTTP server for `dist/` and `docs/`; headless Chromium launched with SwiftShader/ANGLE WebGL flags; asserts 0 `console.error`, 0 `pageerror`, 0 failed requests, WebGL `<canvas>` active, SaaS 127-node load, search jump, module reorder + undo, and `docs/index.html` + `md-viewer` rendering. |
</phase_requirements>

---

## Standard Stack

### Core (Existing — Do Not Churn)

| Library | Version | Purpose | Notes |
| --- | --- | --- | --- |
| TypeScript | `5.9.3` | Strict type checking (`noUnusedLocals`, `noUnusedParameters`) | Pinned for `typescript-eslint@8.74.0` (`< 6.1.0`) |
| React / ReactDOM | `19.3.1` | UI shell, search bar, `StackManagerPanel` | Named exports only; no `dangerouslySetInnerHTML` |
| `lumagrid` | `0.1.1` | `ThemeProvider`, `WidgetContainer`, `lumagrid/transforms` | Import `lumagrid/transforms` in Node-only modules |
| Three.js | `0.187.0` | `InstancedMesh`, `Line`, `ShaderMaterial`, `WebGLRenderer` | Exact pin with `@types/three@0.187.0` |
| Vite | `8.3.8` | Dev server, `build` (`rolldownOptions` chunking), SSR CLI | `dist/` output target for `TEST-01` |
| Vitest | `5.1.1` | `smoke`..`security` Node test tiers | `environment: "node"`, `tests/**/*.test.{ts,tsx}` |
| ESLint | `10.15.0` | `--max-warnings 0` gate | `eslint.config.js` includes `scripts/` — use explicit `node:*` imports |

### Browser Verification Runtime (`TEST-01`)

| Tool | Source / Version | Purpose | Resolution Strategy |
| --- | --- | --- | --- |
| `playwright-core` | System `/usr/share/nodejs/playwright-core` (`1.38.0`) or local `node_modules` | Drive headless Chromium | Try `import("playwright-core")` / `import("playwright")`, then `PLAYWRIGHT_MODULE_PATH`, then `/usr/share/nodejs/playwright-core/index.mjs` |
| Chromium Headless Shell | `~/.cache/ms-playwright/chromium_headless_shell-1255` (verified) | WebGL rendering via SwiftShader | Try `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`, then `chromium.executablePath()`, then scan `path.join(os.homedir(), ".cache/ms-playwright")` |

**Installation:** Zero new `npm` dependencies required for Phase 8.

---

## Architectural Patterns & Key Findings

### 1. `UX-01`: Viewport Search, Tier/Predicate Filter, and Focus Jump

**Current Code State:**
- `VisualizerShell.tsx` (`lines 667-1123`) has a full `<header>` toolbar and a `<section aria-label="3D Ontology Viewport">` (`lines 1344-1492`) containing `data-testid="viewport-tier-labels"` (`top: 12px; left: 12px`), `link-pick-banner` / `move-xz-banner` (`top: 12px; right: 12px`), and `<div ref={viewportRef} data-testid="ontology-viewport" />`.
- `VisualizerShell.tsx:540-550` already guards global hotkeys when `target.tagName` is `INPUT`, `TEXTAREA`, `SELECT`, or `target.isContentEditable`.
- `RendererAdapter.focusNode(nodeId)` (`OntologySceneRenderer.ts:1515-1528`) moves the camera target to `entry.currentPos` at `Math.min(currentDist, 220)` and calls `renderFrame()`.
- `OntologySceneRenderer.applySelectionStyles()` (`lines 2563-2743`) already dims non-highlighted nodes (`baseColor.lerp(bgColor, 0.72)`, label opacity `0.26`) and edges (`group.dimmed` / `glowGroup.dimmed`, label opacity `0.18`) whenever `hasActiveSelection` is true.

**Recommended Design:**
1. **Pure Search/Filter Module (`src/model/searchFilter.ts`, re-exported from `src/index.ts`):**
   - `extractDistinctPredicates(doc: OntologySceneDocument): readonly string[]` — sorted unique `edge.predicate` values.
   - `filterSceneEntities(doc: OntologySceneDocument, filter: SceneSearchFilter): SceneSearchResult`:
     - `SceneSearchFilter`: `{ readonly query: string; readonly tier: OntologyTier | "all"; readonly predicate: string | "all" }`
     - Plain case-insensitive substring matching (`String.prototype.toLowerCase().includes(...)`) — **never `new RegExp(query)`** (avoids ReDoS).
     - Matches **nodes** on `node.label`, `node.id`, `node.uri ?? ""`, `node.graphId`, `node.kind ?? ""` (constrained by `tier` if not `"all"`).
     - Matches **edges** on `edge.predicate`, `edge.label ?? ""`, `edge.id`, `edge.source`, `edge.target` (constrained by `predicate` if not `"all"`, and if `tier !== "all"`, at least one endpoint in that tier).
     - Computes `matchedNodeIds: readonly string[]`, `matchedEdgeIds: readonly string[]`, `highlightNodeIds: readonly string[]` (matched nodes + endpoints of matched edges when a predicate/edge filter is active), `highlightEdgeIds: readonly string[]` (matched edges + edges whose predicate matches when `predicate !== "all"`), and ordered `jumpTargets: readonly SearchJumpTarget[]` (nodes first, plus edge entries targeting `edge.source` so every edge match can jump camera focus!).
   - Keep `DEFAULT_SEARCH_FILTER` (`query: ""`, `tier: "all"`, `predicate: "all"`) and `isSearchFilterActive(filter)`.
2. **Renderer Highlight Integration (`src/scene/cameraContract.ts` & `src/scene/OntologySceneRenderer.ts`):**
   - Extend `SelectionState` in `src/scene/cameraContract.ts:64-70` with optional fields (preserving backwards compatibility with all existing tests/callers):
     ```ts
     readonly highlightedNodeIds?: readonly string[] | null;
     readonly highlightedEdgeIds?: readonly string[] | null;
     ```
   - In `OntologySceneRenderer.applySelectionStyles()` (`lines 2577-2611`):
     - When `selection.highlightedNodeIds` or `selection.highlightedEdgeIds` is provided (non-null), add those IDs to `highlightedNodes` / `highlightedEdges` and set `hasActiveSelection = true` (even if `selectedNodeId` is `null`).
     - Keep `isSelected` (`entry.node.id === this.selection.selectedNodeId`) using `this.highlightColor` + `1.4x` scale so jumping to a specific match still clearly distinguishes the active focused node from sibling matches!
3. **Store & Viewport Header Placement (`src/ui/useVisualizerStore.ts` & `src/ui/VisualizerShell.tsx`):**
   - Add `searchQuery: string`, `searchTierFilter: OntologyTier | "all"`, `searchPredicateFilter: string | "all"` to `VisualizerState` (reset on `SET_DOCUMENT` / `LOAD_STACK` / `RESET_DEFAULT_STACK` / `RESET_VIEW` as appropriate; or reset query/predicate when document changes so stale predicate names don't linger).
   - Add `SET_SEARCH_QUERY`, `SET_SEARCH_TIER_FILTER`, `SET_SEARCH_PREDICATE_FILTER`, `CLEAR_SEARCH_FILTERS` actions.
   - Place the search/filter bar as a dedicated flex header strip inside `<section aria-label="3D Ontology Viewport">` directly above `<div ref={viewportRef} data-testid="ontology-viewport" />` (making `<section>` a flex column with `minHeight: 0`, and `<div ref={viewportRef}>` `flex: 1; minHeight: 0`). Why? It sits literally at the viewport header, never overlaps `viewport-tier-labels` (`top: 12px; left: 12px`) or `link-pick-banner` / `move-xz-banner` (`top: 12px; right: 12px`), and `ResizeObserver` on `viewportRef` (`VisualizerShell.tsx:406-415`) automatically resizes the WebGL canvas!
   - **Focus Jump Behavior:** When jumping to match `nodeId` (via `Enter`, `Prev`/`Next` buttons, or clicking a match item):
     - If `!state.visibleTiers[node.tier]`, dispatch `TOGGLE_TIER` (or ensure tier is visible) before/alongside `SELECT_NODE` + `rendererRef.current?.focusNode(nodeId)` so the jumped-to node is never hidden on an invisible tier plate.
     - Bound the rendered match list dropdown (e.g., max `50` visible items, with `"Showing 50 of N matches"` indicator) so typing `"a"` on 127+ or 2,500+ node stacks stays O(1) DOM size.

### 2. `DATA-02`: Module/Subgraph Ordering in `StackManagerPanel` & Deterministic Layout

**Critical Root-Cause Finding in `src/layout/plateTreeLayout.ts`:**
- In `src/layout/plateTreeLayout.ts:270-343`, `collectBucketsByTier(doc)` populates `byTier[graph.tier]` in `doc.graphs` order (lines 280-291), **and then overwrites that order at lines 320-322**:
  ```ts
  const buckets = Array.from(byTier[tier].values()).sort((a, b) =>
    compareStringId(a.graphId, b.graphId),
  );
  ```
- **Why this matters:** `composeStack(stack)` (`src/model/stackComposer.ts:255-264`) emits `document.graphs` in the exact order of `stack.tier1Foundation`, `stack.tier2Middle`, `stack.tier3Domains`, `stack.tier4Graphs`. If `collectBucketsByTier` keeps sorting by `compareStringId`, reordering modules in `StackManagerPanel` will change `document.graphs` order **without changing any 3D subgraph/node coordinates**.
- **Verified Safe Fix:**
  - Checked all 23 test stages via `grep`: **zero** existing tests depend on alphabetical `graphId` sorting overriding `doc.graphs` order.
  - Update `collectBucketsByTier(doc)` in `src/layout/plateTreeLayout.ts` to:
    1. Keep declared `doc.graphs` in their explicit array order per tier (`declaredIds` set).
    2. Collect any undeclared `graphId` buckets discovered only on `doc.nodes`, sort only those undeclared buckets by `compareStringId`, and append them after declared buckets.
    3. Keep `bucket.nodes.sort((a, b) => compareStringId(a.id, b.id))` unchanged so node positions within each subgraph remain deterministic.
  - Also check `packTierGravity` (`src/layout/plateTreeLayout.ts:1052-1073`): it sorts by `massB - massA` and currently breaks ties with `compareStringId(a.graphId, b.graphId)`. Track original bucket index (`declaredIndexById`) and break equal-mass ties by `indexA - indexB` so equal-mass subgraphs in `gravity` mode also honor explicit module ordering while heavier hubs still gravitate to the center!
- **Pure Stack Reordering + Undo/Redo:**
  - Add `reorderTierModule(stack: OntologyStackState, tier: 2 | 3 | 4, moduleId: string, direction: "up" | "down" | number): StackMutationResult` in `src/model/stackComposer.ts` (and export via `src/index.ts`). Validate `tier` (`2 | 3 | 4`), locate `moduleId`, return `{ ok: true, stack }` cleanly (no-op or failure when out of bounds/missing — wait: returning `{ ok: false, error }` when `moduleId` is missing, and `{ ok: true, stack }` or guarded disabled buttons at boundary `0` / `length - 1` avoids spurious history entries on no-op boundary moves).
  - In `src/ui/useVisualizerStore.ts`, add `REORDER_MODULE` action:
    - If index wouldn't change (already at start/end), return `state` without pushing a redundant history snapshot.
    - Otherwise call `applyStackUpdate(state, res.stack, { label: \`Reorder Tier ${action.tier} "${moduleName}" ${direction}\` })` — this automatically updates `state.stack`, `state.document`, `state.history` (100-step Undo/Redo), and clears non-dirty `editorDraft`.
  - Notice `saveStackToJson` (`src/ingest/stackIo.ts:288-290`) serializes `tier2Middle`, `tier3Domains`, `tier4Graphs` arrays in order, so reordered modules persist losslessly in `stack-1.0.0` JSON!
  - In `src/ui/StackManagerPanel.tsx`, add `onReorderTierModule: (tier: 2 | 3 | 4, moduleId: string, direction: "up" | "down") => void` prop (make optional or pass from `VisualizerShell.tsx`, and update any direct test renders in `tests/integration/inspector-ui.test.tsx` if required!). Render `↑` and `↓` buttons (`disabled={idx === 0}` / `disabled={idx === modules.length - 1}`) on each module row in Tier 2, Tier 3, and Tier 4 sections.

### 3. `TEST-01`: Repeatable Playwright Headless WebGL + GitHub Pages Smoke Script

**Verified Environment Probes:**
- `node`: `v26.8.1`, `pnpm`: `12.21.0`.
- System `playwright-core`: `/usr/share/nodejs/playwright-core` (`1.38.0`), `require('/usr/share/nodejs/playwright-core')` succeeds directly in Node.
- Local browser binary verified: `/home/bill/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`.
- Headless WebGL launch verified in this session with args:
  ```js
  ["--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--no-sandbox"]
  ```
  Returned `{"vendor":"WebKit","renderer":"WebKit WebGL"}` cleanly.

**Script Design (`scripts/smoke-webgl-pages.mjs`):**
1. **Portable Playwright & Browser Resolution (no hardcoded `/home/bill` paths, zero new npm deps):**
   - Resolve Playwright module via: `PLAYWRIGHT_MODULE_PATH` env var -> local `createRequire` `"playwright"` / `"playwright-core"` -> `/usr/share/nodejs/playwright-core/index.mjs` (or `.js`).
   - Resolve Chromium binary via: `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` env var -> `chromium.executablePath()` if `fs.existsSync(...)` -> dynamic scan of `path.join(os.homedir(), ".cache/ms-playwright")` preferring newest `chromium_headless_shell-*` then `chromium-*`.
   - If neither Playwright nor Chromium binary is found, exit non-zero with an actionable remediation message (never silently pass).
2. **Ephemeral Static HTTP Server (`127.0.0.1:0`):**
   - Never use `file://` (breaks ES modules and `fetch()` in `md-viewer.js`). Never bind hardcoded `:5173` (active Vite dev server runs on `:5173`).
   - Serve `/dist/*` mapped to `repoRoot/dist/` and `/docs/*` mapped to `repoRoot/docs/` (with `index.html` directory fallback, safe `path.resolve` containment check `resolved.startsWith(baseDir + path.sep)`, and MIME types for `.html`, `.js`, `.mjs`, `.css`, `.svg`, `.png`, `.json`, `.md`).
   - Pre-flight check: verify `dist/index.html` and `docs/index.html` exist (if `dist/index.html` is missing, exit 1 with `"Run 'pnpm run build' first"`).
3. **End-to-End Assertions (0 console errors, 0 page errors, 0 failed/4xx+ requests):**
   - **Target 1 (`dist/` 3D Visualizer):**
     - Assert WebGL `<canvas>` renders with non-zero size and `[data-testid="visualizer-alert-banner"]` is NOT present.
     - Verify default Hospitality stack renders (`Tier 1 - BFO Ontology`..`Tier 4 - Graphs, KGs, schemas, etc`).
     - Open `Stack & KGs` tab, load SaaS/DevSecOps preset (`[data-testid="load-preset-saas-cloud-devsecops-4tier"]`), wait for 127-node stack to render.
     - Exercise `UX-01` search input (`[data-testid="viewport-search-input"]` or equivalent), filter by tier/predicate, trigger Focus Jump, verify `[data-testid="node-inspector-panel"]` updates to matched node.
     - Exercise `DATA-02` module reorder buttons in `StackManagerPanel` (move a Tier 4/Tier 3/Tier 2 module up/down), verify DOM order updates, click Undo (`[data-testid="toolbar-undo"]`), verify order restores.
     - Toggle Crown/Roots flip (`F` key or flip button) and assert 0 console/page errors.
   - **Target 2 (`docs/` GitHub Pages Showcase & `md-viewer`):**
     - Open `/docs/index.html`, wait for explorer grid (`#explorer-grid` populated), verify all `<img>` assets loaded (`naturalWidth > 0`).
     - Open a manual chapter via `?doc=usermanual/01-getting-started.md` (or click `[data-md="usermanual/01-getting-started.md"]`), wait for `#md-viewer:not([hidden])` and `#md-body h1`/`h2`, verify `#md-toc` populated.
     - Also load a doc containing Mermaid (e.g., `architecture.md`) to confirm Mermaid + highlight.js + DOMPurify execute cleanly with 0 console/page errors.
     - Verify XSS/path-traversal query (`?doc=../../etc/passwd.md`) does not emit `pageerror` or execute script.
4. **ESLint & Verification Integration:**
   - Use explicit `import ... from "node:fs"`, `"node:http"`, `"node:os"`, `"node:path"`, `"node:process"`, `"node:url"` in `scripts/smoke-webgl-pages.mjs` (and consider adding `scripts/**/*.{js,mjs,ts}` to `eslint.config.js` `globals.node` block if needed so `pnpm run lint` passes with 0 warnings).
   - Add `"smoke:webgl": "node scripts/smoke-webgl-pages.mjs"` to `package.json`. Keep `scripts/verify.sh --quick` fast (Node-only); optionally add `--browser` flag in `scripts/verify.sh` so headless WebGL verification runs on demand or after `pnpm run build`.

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
| --- | --- | --- | --- |
| Camera focus & pose math | Custom spherical/quaternion camera jump math | `RendererAdapter.focusNode(nodeId)` + `CameraController.focusNode(...)` (`src/scene/OntologySceneRenderer.ts:1515`, `src/scene/cameraContract.ts`) | Preserves tilt, polar clamping, and world transform invariants |
| Scene dimming/highlighting | Rebuilding `InstancedMesh` or `BufferGeometry` on every keystroke | Extend `SelectionState` + `OntologySceneRenderer.applySelectionStyles()` (`lines 2563-2743`) | Zero GPU buffer reallocation; reuses tracked materials and `instanceColor` |
| Undo/Redo for module reorder | Custom reorder undo stack | `applyStackUpdate(state, nextStack, { label })` in `src/ui/useVisualizerStore.ts:241` | Shares the 100-step `EditorHistoryState` (`Ctrl+Z` / `Ctrl+Shift+Z` / toolbar Undo & Redo) |
| Static server for Playwright | Spawning `vite preview` + external kill logic or hardcoded `:5173` | In-process `node:http` server on `127.0.0.1:0` inside `scripts/smoke-webgl-pages.mjs` | Zero port conflicts with running Vite `:5173` server; guaranteed cleanup in `finally` |
| Search pattern matching | `new RegExp(userInput, "i")` | `haystack.toLowerCase().includes(needle)` | Prevents syntax exceptions on `[` / `(` and eliminates ReDoS |

---

## Common Pitfalls

1. **Alphabetical Graph Sort Silently Nullifies Module Reordering:**
   - `collectBucketsByTier(doc)` in `src/layout/plateTreeLayout.ts:320` currently sorts buckets by `compareStringId(a.graphId, b.graphId)`. Without removing that override for declared `doc.graphs`, `DATA-02` controls would reorder UI labels while leaving the 3D plates completely unchanged.
2. **Jumping to a Hidden Tier Node:**
   - If the user toggled off `T3` in the toolbar (`visibleTiers[3] === false`) and then uses the search bar to jump to a Tier 3 node, `RendererAdapter.focusNode` moves the camera to an invisible node (`scale = 0`). The jump handler should auto-enable `visibleTiers[node.tier]` (or keep search jump targets visible) when jumping.
3. **Global Hotkey Interference While Typing Search Queries:**
   - `VisualizerShell.tsx:540-550` already skips `handleVisualizerKeyDown` when `event.target` is `INPUT` or `SELECT`. However, if a user presses `Escape` or `Enter` inside the search `<input>`, handle those directly on the `<input>` `onKeyDown` (and only dispatch `Ctrl+K` / `/` from the global listener when not already inside an editable control).
4. **No-Op Reorder Creating Junk Undo History Entries:**
   - Dispatching `REORDER_MODULE` `"up"` on index `0` or `"down"` on `length - 1` must return `state` unchanged (and disable the button in UI) so `canUndo(state.history)` isn't polluted by no-op entries.
5. **Headless Chromium Without SwiftShader Flags or Port Conflict:**
   - Launching Chromium headless without `--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist` can fall back to `webglUnavailable` on headless Linux. Always pass those flags and assert `[data-testid="visualizer-alert-banner"]` is absent.
6. **ESLint `scripts/` Globals:**
   - `eslint.config.js` sets `globals.node` only on `tests/**/*.{ts,tsx}` and `*.config.{ts,js}` (`lines 33-37`). In `scripts/smoke-webgl-pages.mjs`, import `node:*` modules explicitly (no bare `process` / `Buffer`) or add `scripts/**/*.{js,mjs,ts}` to `eslint.config.js` so `eslint . --max-warnings 0` stays green.
7. **Stale `StackManagerPanelProps` in Existing Tests:**
   - `tests/integration/inspector-ui.test.tsx` renders `<StackManagerPanel ... />` directly (verify exact props if `onReorderTierModule` is added — either make it optional or update the test fixture). Let's check exact lines in `inspector-ui.test.tsx` during planning.

---

## Environment Availability

| Dependency | Required By | Available | Version / Path | Notes |
| --- | --- | --- | --- | --- |
| Node.js | All scripts & Vitest | Yes | `v26.8.1` | Meets `>=22.0.0` |
| `pnpm` | Build, lint, test | Yes | `12.21.0` | Verified |
| `playwright-core` (system) | `TEST-01` | Yes | `/usr/share/nodejs/playwright-core` (`1.38.0`) | `require(...)` verified in Node |
| Chromium Headless Shell | `TEST-01` | Yes | `~/.cache/ms-playwright/chromium_headless_shell-1255` | WebGL SwiftShader verified (`WebKit WebGL`) |
| `playwright` (npm local) | `TEST-01` (optional) | No | Not in `package.json` | Script resolves local first, falls back to system `playwright-core` |
| `dist/` build artifacts | `TEST-01` | Needs `pnpm run build` | — | Run `pnpm run build` before `smoke:webgl` |
| `docs/` Pages artifacts | `TEST-01` | Yes | `docs/index.html`, `docs/assets/js/md-viewer.js` | Verified by `tests/integration/pages-site.test.ts` |

---

## Security Domain

`security_enforcement` is `true` in `.planning/config.json` (ASVS Level 1).

| Area | Threat | Required Mitigation |
| --- | --- | --- |
| `UX-01` Search & Filter UI | XSS via crafted node/edge labels, IDs, or predicates in search results dropdown | Render all matched labels, IDs, predicates, and counts exclusively as React JSX text nodes; never use `dangerouslySetInnerHTML`. |
| `UX-01` Query Matching | ReDoS or crash on special regex characters (`[`, `(`, `*`) in search input | Use plain `toLowerCase().includes(trimmedQuery)` substring comparison; never construct `RegExp` from user input. |
| `UX-01` DOM Bounds | UI freeze on 10,000-node stacks matching broad queries (`"a"`) | Cap visible dropdown results (e.g., `50` items) while computing total match counts in pure linear pass. |
| `DATA-02` Stack Reordering | Tier/module invariant violation or `tier1Foundation` tampering | Restrict `reorderTierModule` to tiers `2 | 3 | 4`, validate module existence, preserve immutable `OntologyStackState` + `composeStack` validation. |
| `TEST-01` Static HTTP Server | Path traversal or unintended LAN exposure in `scripts/smoke-webgl-pages.mjs` | Bind strictly to `127.0.0.1` (`port: 0`), decode & normalize URL paths, enforce `resolved.startsWith(baseDir + path.sep)`. |
| `TEST-01` Pages XSS Regression | `md-viewer.js` `?doc=` traversal/XSS regression | Include `?doc=../../etc/passwd.md` probe in `smoke-webgl-pages.mjs` asserting 0 `pageerror` and no script execution. |

---

## Validation Architecture

### Test Framework

| Property | Value |
| --- | --- |
| Unit / Integration / System Runner | Vitest `5.1.1` (`vitest.config.ts`, `environment: "node"`) |
| Hierarchical Gate | `scripts/verify.sh` (auto-discovers `lint` + `tests/<tier>/*.test.{ts,tsx}`) |
| Browser E2E Smoke (`TEST-01`) | `node scripts/smoke-webgl-pages.mjs` (`pnpm run smoke:webgl`) against built `dist/` & `docs/` |
| Quick Command | `bash scripts/verify.sh --quick` (`lint` + `smoke` + `unit`) |
| Full Command | `bash scripts/verify.sh && pnpm run build && pnpm run smoke:webgl` |

### Phase Requirements → Test Map

| Req ID | Behavior | Test Type | Automated Command | File Exists? |
| --- | --- | --- | --- | --- |
| `UX-01` | Pure search/filter matching by label, ID, tier, predicate, jump targets, ReDoS/XSS safety | Unit + Security | `bash scripts/verify.sh --only unit:search-filter` | Wave 0 (`tests/unit/search-filter.test.ts`) |
| `UX-01` | Search bar SSR render, reducer filter state, `SelectionState` highlight/dimming + `focusNode` jump | Integration + System | `bash scripts/verify.sh --only integration:inspector-ui system:visualizer-e2e` | Existing files (extend cases) |
| `DATA-02` | `reorderTierModule` immutability, boundary guards, `composeStack` & `stack-1.0.0` round-trip | Unit | `bash scripts/verify.sh --only unit:stack-composer` | Existing file (extend cases) |
| `DATA-02` | `collectBucketsByTier` preserves `doc.graphs` order across `grid`, `force`, equal-mass `gravity` | Unit | `bash scripts/verify.sh --only unit:plate-layout` | Existing file (extend cases) |
| `DATA-02` | `StackManagerPanel` move up/down UI controls + `REORDER_MODULE` Undo/Redo integration | Integration | `bash scripts/verify.sh --only integration:inspector-ui` | Existing file (extend cases) |
| `TEST-01` | Headless Chromium WebGL `dist/` (SaaS 127-node load, search jump, reorder+undo, flip) & `docs/` (`md-viewer`, Mermaid) with 0 errors | Browser E2E Smoke | `pnpm run build && pnpm run smoke:webgl` | Wave 0 (`scripts/smoke-webgl-pages.mjs`) |

### Sampling Rate

- **Per task commit:** `bash scripts/verify.sh --quick`
- **After UI/Renderer/Layout tasks:** `bash scripts/verify.sh --tier lint,unit,integration,system`
- **Phase 8 completion gate:** `bash scripts/verify.sh && pnpm run build && pnpm run smoke:webgl`

### Wave 0 Gaps

- [ ] `tests/unit/search-filter.test.ts` — covers `UX-01` pure search/filter logic (label/ID/tier/predicate matching, special-char safety, jump target ordering)
- [ ] `scripts/smoke-webgl-pages.mjs` — covers `TEST-01` repeatable headless Chromium WebGL + Pages smoke runner

*(Existing files `tests/unit/plate-layout.test.ts`, `tests/unit/stack-composer.test.ts`, `tests/integration/inspector-ui.test.tsx`, `tests/system/visualizer-e2e.test.ts`, and `tests/torture/webgl-lifecycle.test.ts` exist and will be extended in their respective plan waves.)*

---

## Sources

### Primary (Verified In-Repo Files)
- `src/model/ontologyGraph.ts`, `src/model/stackComposer.ts`, `src/model/editorCommands.ts`, `src/model/editorHistory.ts`
- `src/layout/plateTreeLayout.ts` (`collectBucketsByTier`, `packTierSubgraphs`, `packTierForce`, `packTierGravity`)
- `src/scene/cameraContract.ts`, `src/scene/rendererAdapter.ts`, `src/scene/OntologySceneRenderer.ts` (`applySelectionStyles`, `focusNode`, `setSelection`)
- `src/ui/VisualizerShell.tsx`, `src/ui/StackManagerPanel.tsx`, `src/ui/useVisualizerStore.ts`, `src/App.tsx`
- `src/ingest/stackIo.ts`, `src/ingest/saasDevOpsStack.ts`, `site-src/md-viewer.ts`, `docs/index.html`
- `scripts/verify.sh`, `scripts/export-ir.ts`, `scripts/run-export-ir.mjs`, `eslint.config.js`, `tsconfig.json`, `vitest.config.ts`, `package.json`
- `tests/unit/plate-layout.test.ts`, `tests/unit/stack-composer.test.ts`, `tests/integration/inspector-ui.test.tsx`, `tests/integration/pages-site.test.ts`, `tests/system/visualizer-e2e.test.ts`
- `docs/SPEC.md`, `docs/adr/0001-toolchain-and-architecture.md`, `docs/adr/0002-editor-architecture.md`, `docs/CHECKPOINT.md`

### Live Environment Probes
- `bash scripts/verify.sh --quick` -> `PASS 23/23 17s`
- `node -v` -> `v26.8.1`; `pnpm -v` -> `12.21.0`; `playwright --version` -> `Version 1.38.0` (`/usr/share/nodejs/playwright-core`)
- Headless Chromium (`chromium_headless_shell-1255`) WebGL SwiftShader launch probe -> `{"vendor":"WebKit","renderer":"WebKit WebGL"}`

---

## Metadata

**Confidence breakdown:**
- `UX-01` architecture & renderer seam: HIGH — verified `applySelectionStyles`, `focusNode`, and `VisualizerShell` layout/hotkey guards directly.
- `DATA-02` ordering & layout root cause: HIGH — verified `collectBucketsByTier` alphabetical override (`plateTreeLayout.ts:320`) and confirmed zero test regressions via `grep`.
- `TEST-01` Playwright & WebGL runtime: HIGH — verified system `playwright-core` + cached Chromium SwiftShader WebGL context directly in Node.

**Research date:** 2026-12-15
**Valid until:** Next dependency or renderer refactor (`three` / `plateTreeLayout.ts`).
