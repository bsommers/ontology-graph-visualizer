# Codebase Concerns

**Analysis Date:** 2026-12-13

## Tech Debt

**Monolithic UI, Renderer, and Command Modules:**
- Issue: Core modules exceed 1,000–3,000 LOC in single files, coupling rendering, layout, state transitions, and sub-forms together.
- Files: `src/scene/OntologySceneRenderer.ts` (3,272 lines), `src/ui/EditorPanel.tsx` (2,133 lines), `src/model/editorCommands.ts` (1,932 lines), `src/ui/VisualizerShell.tsx` (1,517 lines), `src/layout/plateTreeLayout.ts` (1,508 lines), `src/ingest/turtleLoader.ts` (1,473 lines), `src/ui/useVisualizerStore.ts` (1,233 lines), plus large inline datasets in `src/ingest/saasDevOpsStack.ts` (1,559 lines) and `src/ingest/hospitalitySample.ts` (1,153 lines).
- Why: Rapid phased delivery (initial 3D renderer, Phase 1–3 editor, and BFO SaaS/DevSecOps stack) extended existing modules rather than splitting sub-modules.
- Impact: Increases diff surface, merge-conflict risk, and cognitive load when modifying pointer interaction, backdrop/label rendering, or editor sub-tabs.
- Fix approach: Extract cohesive helpers into sub-modules (e.g., split `src/scene/OntologySceneRenderer.ts` into label/texture cache, backdrop, and pointer-interaction modules; split `src/ui/EditorPanel.tsx` by sub-tab: node/edge form, axioms/constraints, and inline source editor).

**Dual Build & Committed Bundle Pipeline for Pages Viewer:**
- Issue: App build uses Vite (`pnpm run build`), Pages Markdown viewer uses a separate `esbuild` CLI script (`pnpm run build:pages` outputting committed bundles to `docs/assets/js/`), and CLI IR export uses Vite SSR (`scripts/run-export-ir.mjs` loading `scripts/export-ir.ts`).
- Files: `package.json`, `vite.config.ts`, `site-src/md-viewer.ts`, `scripts/run-export-ir.mjs`, `scripts/export-ir.ts`, `eslint.config.js` (ignores `docs/assets/js/**`).
- Why: Avoids shipping Markdown/Mermaid/KaTeX dependencies inside the main 3D app bundle and avoids shadowing extensionless TS imports in Node CLI execution.
- Impact: Editing `site-src/md-viewer.ts` without running `pnpm run build:pages` silently leaves stale compiled JS in `docs/assets/js/`; `scripts/export-ir.ts` depends on spinning up a Vite middleware server in `scripts/run-export-ir.mjs`.
- Fix approach: Add a freshness check in `tests/integration/pages-site.test.ts` or `scripts/verify.sh` comparing `site-src/md-viewer.ts` mtime/hash against `docs/assets/js/md-viewer.js`.

**Deferred Optional Dependencies (Intentional Scope Gaps):**
- Issue: Several capabilities rely on custom bounded implementations or placeholder seams while third-party packages remain deferred per `docs/adr/0001-toolchain-and-architecture.md` and `docs/adr/0002-editor-architecture.md`.
- Files: `docs/adr/0001-toolchain-and-architecture.md`, `docs/adr/0002-editor-architecture.md`, `src/scene/rendererAdapter.ts`, `src/ingest/turtleLoader.ts`, `src/ui/EditorPanel.tsx`.
- Why: Minimize bundle size and dependency surface during Phases 1–3.
- Impact: Inline source editor uses a plain `<textarea>` without syntax highlighting or structural folding (CodeMirror 6 deferred); Turtle parsing/serialization is a bounded subset (`n3` deferred); `reagraph`, `@tanstack/react-router`, `@tanstack/react-query`, and Three.js `TransformControls` are not installed.
- Fix approach: Adopt deferred packages selectively behind existing seams (`RendererAdapter`, `OntologyLoaderContract`) only when user requirements outgrow the bounded implementations.

## Known Bugs

**WebGL Context Restoration Does Not Rebuild GPU Scene Buffers:**
- Symptoms: After a browser `webglcontextlost` → `webglcontextrestored` cycle, `OntologySceneRenderer` clears `isContextLost` and calls `renderFrame()` against existing `InstancedMesh`, `BufferGeometry`, `Material`, and `CanvasTexture` instances without re-building or re-uploading GPU resources.
- Trigger: Browser GPU driver reset or tab resource eviction firing `webglcontextlost` followed by `webglcontextrestored` on the `<canvas>`.
- Files: `src/scene/OntologySceneRenderer.ts` (lines 2998–3011), `src/ui/VisualizerShell.tsx` (lines 366–373).
- Workaround: Reloading the page or switching datasets re-invokes `setDocument(...)` and rebuilds the scene graph; `VisualizerShell.tsx` preserves in-memory `VisualizerState` across `webglcontextlost`.
- Root cause: `webglcontextrestored` listener only resets `this.isContextLost = false` and invokes `this.renderFrame()`, assuming Three.js buffers remain valid on the new WebGL context.
- Fix: Rebuild scene objects from `this.currentDoc` / `this.currentLayout` (or invalidate `labelTextureCache`, backdrop, and `contentGroup` meshes) inside the `webglcontextrestored` handler before calling `renderFrame()`.

## Security Considerations

**Untrusted Ontology Payloads & URI Schemes:**
- Risk: Imported JSON-IR, `stack-1.0.0` bundles, and Turtle (`.ttl`) payloads can carry oversized inputs, deeply nested blank nodes `[ ... ]`, or dangerous URI schemes (`javascript:`, `data:`, `file:`) and HTML/XSS strings in labels/descriptions.
- Files: `src/ingest/loader.ts`, `src/ingest/stackIo.ts`, `src/ingest/turtleLoader.ts`, `src/model/ontologyGraph.ts`, `src/model/editorCommands.ts`, `src/ui/NodeInspectorPanel.tsx`.
- Current mitigation: `DEFAULT_INGEST_LIMITS` (`10 MiB` `maxPayloadBytes`, `10_000` `maxNodes`, `40_000` `maxEdges`) enforced in UTF-8 bytes prior to `JSON.parse` / parsing; `DEFAULT_MAX_BLANK_NODE_DEPTH = 8` in `src/ingest/turtleLoader.ts`; `sanitizeExternalUri` restricts clickable links to `http:` / `https:`; React JSX renders labels/descriptions as inert text (`tests/security/ingest-bounds.test.ts`, `tests/security/model-bounds.test.ts`).
- Recommendations: Keep all new UI rendering strictly declarative JSX (never `dangerouslySetInnerHTML`) and pass `limits` consistently through any future loader entrypoints.

**Static GitHub Pages Markdown Viewer XSS & Path Traversal Surface:**
- Risk: `site-src/md-viewer.ts` fetches `.md` paths from `?doc=` query/hash params, renders raw HTML + Mermaid + KaTeX + highlight.js output into `#md-body`, and rewrites relative links/images.
- Files: `site-src/md-viewer.ts` (lines 54–76, 132–195, 212–223, 254–287), `docs/index.html`.
- Current mitigation: `normalizeDocPath` rejects leading `/`, `://`, non-`.md`/`.markdown` extensions, and `..` segments; `DOMPurify.sanitize` strips `<style>`, `<form>`, `<iframe>`, `<object>`, `<embed>` while permitting KaTeX MathML/SVG; Mermaid runs with `securityLevel: "strict"`.
- Recommendations: Preserve `DOMPurify` forbidden tags and `normalizeDocPath` guards whenever upgrading `marked`, `dompurify`, or `mermaid` in `package.json`, and run the headless Chromium XSS smoke check (`docs/CHECKPOINT.md`) after Pages viewer edits.

## Performance Bottlenecks

**Full Immutable Stack Snapshots in Undo/Redo History:**
- Problem: Every non-coalesced editor operation clones and stores an entire `OntologyStackState` snapshot in `EditorHistoryState` up to `DEFAULT_HISTORY_MAX_DEPTH = 100`.
- Files: `src/model/editorHistory.ts` (line 3), `src/ui/useVisualizerStore.ts`.
- Measurement: Budgeted under `tests/perf/editor-budget.test.ts` for normal stacks, but memory scales linearly (`O(depth * stackSize)`) near the 10,000-node / 40,000-edge limit.
- Cause: Snapshots were chosen over inverse-patch logs to avoid cascading-delete and module-normalization edge cases (`docs/adr/0002-editor-architecture.md`).
- Improvement path: Monitor heap retention on large stacks and consider structural sharing or capping `maxDepth` dynamically when `nodeCount > 2,000`.

**Full Scene Rebuild on Non-Drag Stack Mutations:**
- Problem: Editing nodes, edges, or layout options dispatches `setDocument(ctx.document, ctx.activeLayout)` and rebuilds Three.js plates, `InstancedMesh` batches, curves, and `CanvasTexture` sprites; only `move-xz` pointer dragging updates GPU buffers in place.
- Files: `src/scene/OntologySceneRenderer.ts` (lines 1077–1125, 1696–1727), `src/ui/VisualizerShell.tsx`.
- Measurement: Budgeted in `tests/perf/layout-budget.test.ts` and `tests/perf/editor-budget.test.ts`; sprite creation is hard-capped at `MAX_NODE_LABELS = 500` and `MAX_EDGE_LABELS = 800` (`src/scene/OntologySceneRenderer.ts` lines 69–70).
- Cause: Simpler lifecycle and deterministic resource disposal via `clearSceneObjects()` before `buildSceneGraph()`.
- Improvement path: Extend incremental in-place updates (similar to XZ drag) to selection/label/property edits that do not alter topology.

## Fragile Areas

**Bounded Turtle (`.ttl`) Subset & Lossy Round-Trip:**
- File: `src/ingest/turtleLoader.ts`, `src/ingest/stackIo.ts`.
- Why fragile: Custom tokenizer/parser supports a bounded Turtle subset (`[ ... ]` blank-node property lists up to depth 8, prefixes, `;`/`,`, `ogv:*` hints), intentionally omitting RDF `(...)` collections, `GRAPH` blocks, and arbitrary multi-file imports. Exporting without `"Include OGV tier/graph metadata"` (`includeOgvMetadata`) drops tier/graph partitioning and typed node kinds.
- Common failures: Pasting external W3C Turtle files using `(...)` lists or nested blank-node constructs fails syntax parsing or drops tier/graph structure on re-import.
- Safe modification: Add failing fixture tests in `tests/unit/turtle-roundtrip.test.ts` and `tests/security/ingest-bounds.test.ts` before expanding grammar tokens; keep `"stack-1.0.0"` JSON as canonical lossless authoring format (`docs/adr/0002-editor-architecture.md`).
- Test coverage: Covered by `tests/unit/turtle-roundtrip.test.ts` and `tests/security/ingest-bounds.test.ts` for supported constructs and depth bounds.

**Keyboard Shortcut Guard vs. Editable Inputs:**
- File: `src/ui/VisualizerShell.tsx`, `src/ui/useVisualizerStore.ts`.
- Why fragile: Global keydown listeners handle camera/flip/theme/undo hotkeys and must inspect `target` (`INPUT`, `TEXTAREA`, `SELECT`, `isContentEditable`) so typing in forms or the inline source editor does not mutate camera or stack state.
- Common failures: Adding new interactive controls or `contenteditable` surfaces without verifying `handleVisualizerKeyDown` suppression.
- Safe modification: Route all keyboard bindings through `handleVisualizerKeyDown` and add assertions in `tests/integration/editor-ui.test.tsx`.
- Test coverage: Tested via `handleVisualizerKeyDown` unit/integration calls in `tests/integration/editor-ui.test.tsx`.

## Scaling Limits

**Graph Validation & Ingest Capacity:**
- Current capacity: `DEFAULT_INGEST_LIMITS` (`10 MiB` payload, `10_000` nodes, `40_000` edges) in `src/ingest/loader.ts` and `DEFAULT_MODEL_LIMITS` (`10_000` nodes, `40_000` edges) in `src/model/ontologyGraph.ts`.
- Limit: Exceeding `maxNodes` or `maxEdges` triggers `NODE_LIMIT_EXCEEDED` / `EDGE_LIMIT_EXCEEDED` in `parseJsonIr`, `loadStackFromString`, `parseTurtleSubset`, `validateSceneDocument`, and `editorCommands`.
- Symptoms at limit: Loads and editor mutations reject with `ValidationIssue` errors; above `MAX_NODE_LABELS = 500` / `MAX_EDGE_LABELS = 800` (`src/scene/OntologySceneRenderer.ts` lines 69–70, 2150, 2204), node and edge 3D label sprites stop being generated silently.
- Scaling path: Implement LOD / viewport-frustum label culling for >500 labeled nodes instead of static creation-order truncation.

**In-Memory Draft Persistence Only:**
- Current capacity: Active `OntologyStackState`, `editorDraft`, `manualOffsets`, and `EditorHistoryState` (`maxDepth = 100`) live strictly in browser memory (`src/ui/useVisualizerStore.ts`, `docs/adr/0002-editor-architecture.md`).
- Limit: Zero `localStorage` / IndexedDB persistence; a hard page refresh or tab crash discards unsaved edits.
- Symptoms at limit: Users lose edited stacks unless explicitly exported via JSON (`stack-1.0.0`) or Turtle.
- Scaling path: Add explicit opt-in draft export/download prompts on `beforeunload` when `history` is dirty or optional bounded IndexedDB persistence.

## Dependencies at Risk

**`typescript` (`5.9.3`) & `typescript-eslint` (`8.74.0`) Version Pin:**
- Risk: `typescript` is pinned to `5.9.3` in `package.json` because `typescript-eslint@8.74.0` requires `typescript < 6.1.0`; upgrading TypeScript to 7.x breaks linting under `--max-warnings 0`.
- Impact: `scripts/verify.sh` `lint` stage (`tsc --noEmit && eslint . --max-warnings 0`) fails if `typescript` is bumped independently.
- Migration plan: Upgrade `typescript` and `typescript-eslint` in lockstep and verify `bash scripts/verify.sh --only lint`.

**`lumagrid` (`0.1.1`) Optional Peer Dependencies:**
- Risk: `lumagrid` declares optional peer dependencies (`d3`, `recharts`, `@nivo/bar`) that are not installed in `package.json`, and `lumagrid` full package import pulls React/browser-oriented modules.
- Impact: Importing root `lumagrid` in headless Node scripts or tests can trigger missing-peer or DOM assumptions if chart plugins are touched.
- Migration plan: Keep pure logic and Node tests importing `lumagrid/transforms` (`AGENTS.md`, `src/ui/TierAnalyticsPanel.tsx`).

**`three` (`0.187.0`) & `@types/three` (`0.187.0`) Exact Pin:**
- Risk: Rapid minor releases in `three` frequently alter `WebGLRenderer` internals, `InstancedMesh` behaviors, and `BufferGeometry` typing.
- Impact: `src/scene/OntologySceneRenderer.ts` and `tests/torture/webgl-lifecycle.test.ts` depend directly on Three.js geometry/material/dispose APIs.
- Migration plan: Keep `three` and `@types/three` pinned to identical versions and run `bash scripts/verify.sh --tier torture,system` on any upgrade.

## Missing Critical Features

**Visual Warning When 3D Label Caps (`500` Nodes / `800` Edges) Are Hit:**
- Problem: When a graph exceeds `MAX_NODE_LABELS = 500` or `MAX_EDGE_LABELS = 800` (`src/scene/OntologySceneRenderer.ts` lines 69–70), remaining labels are silently omitted.
- Current workaround: Users must click individual nodes or toggle labels off/on; no UI indicator reports truncated labels.
- Blocks: Confusing inspection on medium-to-large ontologies (>500 nodes) where labels disappear arbitrarily by iteration order.
- Implementation complexity: Low (expose label-truncation counts in `RendererMetrics` and surface a subtle status pill, or prioritize selected/hovered/nearby nodes).

## Test Coverage Gaps

**Headless Browser WebGL & Interactive DOM Event Testing:**
- What's not tested: `vitest.config.ts` runs all suites in `environment: "node"`. UI tests (`tests/integration/editor-ui.test.tsx`, `tests/integration/inspector-ui.test.tsx`) use React `renderToStaticMarkup` and direct reducer dispatch, while WebGL tests (`tests/torture/webgl-lifecycle.test.ts`, `tests/system/visualizer-e2e.test.ts`) use mock `CanvasLike` and `WebGLBackendLike` harnesses rather than real browser DOM/WebGL/ResizeObserver.
- Risk: Real browser regressions in `THREE.WebGLRenderer` shaders, `ResizeObserver` loops, `pointermove`/`setPointerCapture` XZ dragging, or `md-viewer.js` DOM behavior are only caught by manual builds or ad-hoc Playwright runs (noted in `docs/CHECKPOINT.md`).
- Priority: Medium
- Difficulty to test: Medium (requires Playwright/Chromium in CI or a dedicated `tests/browser/` harness without slowing `--quick`).

**`scripts/export-ir.ts` & `scripts/render-brand-kit.py` CLI Regression Coverage:**
- What's not tested: `scripts/run-export-ir.mjs` / `scripts/export-ir.ts` CLI flags (`--stack`, `--format`, stdout/file output) and `scripts/render-brand-kit.py` have no automated stage in `scripts/verify.sh` (only generated SVG/PNG presence is checked in `tests/integration/brand-assets.test.ts`).
- Risk: Regressions in Vite SSR module loading (`scripts/run-export-ir.mjs`) or CLI argument handling could go undetected across `vite` upgrades.
- Priority: Low
- Difficulty to test: Low (spawn `node scripts/run-export-ir.mjs` in an integration test).

---

*Concerns audit: 2026-12-13*
*Update as issues are fixed or new ones discovered*
