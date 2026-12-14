# Architecture

**Analysis Date:** 2026-12-13

## Pattern Overview

**Overall:** 5-Layer Unidirectional Client Application with a Node-Pure Core

**Key Characteristics:**
- Strict 5-layer unidirectional import hierarchy (`model` <- `ingest`/`layout` <- `scene` <- `ui`)
- Hard separation between the Node-pure core (zero DOM/WebGL imports) and Browser/WebGL UI boundary
- Dual runtime surface: browser React + `lumagrid` + Three.js visualizer and Node CLI IR/stack exporter
- Deterministic state reducer (`visualizerReducer`) with immutable `OntologyStackState` composition and bounded undo/redo history

## Layers

**Model Layer:**
- Purpose: Core 4-tier ontology IR, structural validation, edge classification, lineage queries, stack composition, transactional CRUD, and undo/redo history
- Contains: `OntologySceneDocument`, `validateSceneDocument`, `classifyEdge`, `getNodeDetail`, `composeStack`, `applyEditorOp`, `applyTransaction`, `pushHistory`
- Location: `src/model/` (`ontologyGraph.ts`, `stackComposer.ts`, `editorCommands.ts`, `editorHistory.ts`)
- Depends on: *(none — zero internal or DOM/WebGL imports)*
- Used by: `src/ingest/`, `src/layout/`, `src/scene/`, `src/ui/`, `scripts/export-ir.ts`

**Ingest Layer:**
- Purpose: Bounded JSON-IR, Turtle subset, and stack bundle parsing, serialization, preset catalogs, and built-in sample datasets
- Contains: `parseJsonIr`, `sanitizeExternalUri`, `parseTurtleSubset`, `parseOntologyModule`, `loadStackFromString`, `dumpStack`, `serializeSceneDocument`, `buildDefaultOntologyStack`, `buildHospitalitySampleDocument`, `buildSaasDevOpsStack`
- Location: `src/ingest/` (`loader.ts`, `turtleLoader.ts`, `moduleLoader.ts`, `stackIo.ts`, `exportIr.ts`, `ontologyCatalog.ts`, `hospitalitySample.ts`, `saasDevOpsStack.ts`)
- Depends on: `src/model/`
- Used by: `src/ui/`, `scripts/export-ir.ts`

**Layout Layer:**
- Purpose: Deterministic 4-tier vertical-plate layout, Crown <-> Roots elevation interpolation, Mulberry32 subgraph XZ packing, and 3D cubic Bézier edge routing
- Contains: `computeSceneLayout`, `computePlateElevations`, `interpolatePlateElevations`, `computePlaneThicknessBounds`, `routeEdgeBezier`
- Location: `src/layout/plateTreeLayout.ts`
- Depends on: `src/model/`
- Used by: `src/scene/`, `src/ui/`

**Scene Layer:**
- Purpose: Pure 3-space quaternion camera math, renderer contract seam, and Three.js WebGL scene rendering/lifecycle
- Contains: `CameraController`, `isPointerClick` (`src/scene/cameraContract.ts`), `RendererAdapter`, `RendererThemeTokens` (`src/scene/rendererAdapter.ts`), `OntologySceneRenderer` (`src/scene/OntologySceneRenderer.ts`)
- Location: `src/scene/`
- Depends on: `src/model/`, `src/layout/` (`cameraContract.ts` and `rendererAdapter.ts` are Node-pure; `OntologySceneRenderer.ts` imports `three`)
- Used by: `src/App.tsx`, `src/ui/`

**UI Layer:**
- Purpose: React application shell, reducer state store, `lumagrid` widget panels, keyboard shortcuts, and interactive 4-tier editor
- Contains: `visualizerReducer`, `useVisualizerStore`, `VisualizerShell`, `NodeInspectorPanel`, `StackManagerPanel`, `TierAnalyticsPanel`, `EditorPanel`
- Location: `src/ui/` and `src/App.tsx`
- Depends on: `src/model/`, `src/ingest/`, `src/layout/`, `src/scene/`, `lumagrid`
- Used by: `src/main.tsx`

## Data Flow

**Browser Visualization & Authoring Flow:**

1. `src/main.tsx` mounts `App` (`src/App.tsx`), which passes a lazy `import("./scene/OntologySceneRenderer")` factory into `VisualizerShell` (`src/ui/VisualizerShell.tsx`)
2. `useVisualizerStore` (`src/ui/useVisualizerStore.ts`) initializes state via `buildDefaultOntologyStack()` and `composeStack()` (or user file load via `loadStackFromString`, `parseJsonIr`, `parseTurtleSubset`)
3. `VisualizerShell` pushes the active `OntologySceneDocument` and layout settings to `OntologySceneRenderer` through the `RendererAdapter` interface (`setDocument`)
4. `OntologySceneRenderer.setDocument()` validates the document, invokes `computeSceneLayout()` (`src/layout/plateTreeLayout.ts`), and builds Three.js plates, subgraph clouds, instanced node meshes, and Bézier edges
5. Pointer/keyboard interactions (`orbit`, `move-xz`, `pick-link-target`, `F` flip key) update `CameraController` or dispatch actions (`SELECT_NODE`, `COMMIT_NODE_OFFSET`, `TOGGLE_ORIENTATION`, `APPLY_EDITOR_OP`) back into `visualizerReducer`
6. `NodeInspectorPanel`, `TierAnalyticsPanel`, `StackManagerPanel`, and `EditorPanel` render derived snapshots (`getNodeDetail`, `lumagrid/transforms`) and dispatch transactional mutations through `applyEditorOp` + `pushHistory`

**CLI Export Flow (`pnpm run export-ir`):**

1. `scripts/run-export-ir.mjs` boots a headless Vite SSR server (`server.ssrLoadModule("/scripts/export-ir.ts")`)
2. `runExportCli` in `scripts/export-ir.ts` parses `--sample`, `--sample-stack`, or file paths (`raw_inputs/`), runs `parseJsonIr` / `parseTurtleSubset` / `loadStackFromString`, and serializes `scene-ir`, `stack-json`, `turtle`, or `summary` output (defaulting to `output/`)

**State Management:**
- Pure reducer (`visualizerReducer` in `src/ui/useVisualizerStore.ts`) holding `OntologyStackState`, composed `OntologySceneDocument`, `EditorHistoryState` (max depth 100), view/theme settings, and `editorDraft`
- No backend database or server persistence; `manualOffsets` XZ positions persist inside `OntologyStackState` and `stack-1.0.0` JSON / OGV-annotated Turtle exports

## Key Abstractions

**4-Tier Ontology IR & Stack:**
- Purpose: Canonical representation of 4-tier graphs (`1` BFO -> `2` Middle -> `3` Domain -> `4` Instance KGs) and composable module stacks
- Examples: `OntologySceneDocument` (`src/model/ontologyGraph.ts`), `OntologyStackState` (`src/model/stackComposer.ts`)
- Pattern: Immutable data model with explicit schema versioning (`"1.0.0"`, `"stack-1.0.0"`) and deterministic composition (`composeStack`)

**Renderer Seam (`RendererAdapter`):**
- Purpose: Decouple React UI and state management from Three.js WebGL implementation details and allow headless test injection
- Examples: `RendererAdapter` (`src/scene/rendererAdapter.ts`), `OntologySceneRenderer` (`src/scene/OntologySceneRenderer.ts`)
- Pattern: Adapter interface with injected `BackendFactory`, `now`, and `requestAnimationFrameFn` dependencies

**Transactional Editor & History:**
- Purpose: Atomic graph CRUD (`createNode`, `deleteNode`, `applyTransaction`) and bounded undo/redo snapshots
- Examples: `applyEditorOp` (`src/model/editorCommands.ts`), `pushHistory` / `undoHistory` / `redoHistory` (`src/model/editorHistory.ts`)
- Pattern: Command union (`EditorOp`) returning discriminated `EditorMutationResult` (`ok: true | false`) with immutable snapshot stacks

**Bounded Ingest Contracts:**
- Purpose: Uniform, size- and depth-capped parsing across formats
- Examples: `OntologyLoaderContract`, `ParseResult<T>`, `DEFAULT_INGEST_LIMITS` (`src/ingest/loader.ts`, `src/ingest/turtleLoader.ts`)
- Pattern: Result-object parser returning `{ ok: true, value }` or `{ ok: false, error, issues }`

## Entry Points

**Browser App Entry:**
- Location: `index.html` -> `src/main.tsx` -> `src/App.tsx`
- Triggers: Vite dev server (`pnpm run dev`) or static production bundle (`pnpm run build`)
- Responsibilities: Mount React `<StrictMode>` tree and lazy-load `OntologySceneRenderer` chunk

**Library Barrel:**
- Location: `src/index.ts`
- Triggers: Programmatic imports and test suites
- Responsibilities: Re-export public Node-pure symbols from `src/model/`, `src/ingest/`, `src/layout/`, `src/scene/cameraContract.ts`, and `src/scene/rendererAdapter.ts` (excludes `OntologySceneRenderer` and React UI)

**CLI Exporter:**
- Location: `scripts/run-export-ir.mjs` -> `scripts/export-ir.ts`
- Triggers: `pnpm run export-ir`
- Responsibilities: Headless conversion between built-in samples, `.ttl`, Scene IR `.json`, and `stack-1.0.0` bundles

**Docs Hub Viewer:**
- Location: `docs/index.html` + `site-src/md-viewer.ts`
- Triggers: Static GitHub Pages hub (`pnpm run build:pages` bundles `site-src/md-viewer.ts` into `docs/assets/js/md-viewer.js`)
- Responsibilities: Client-side GFM/Mermaid/KaTeX rendering of `docs/*.md` with sanitized HTML (`DOMPurify`)

**Verification Runner:**
- Location: `scripts/verify.sh`
- Triggers: `bash scripts/verify.sh [--quick | --tier | --only | --match]`
- Responsibilities: Runs `typecheck`, `lint`, and auto-discovered `tests/<tier>/*.test.{ts,tsx}` stages into `target/verify/`

## Error Handling

**Strategy:** Discriminated result objects in Node-pure layers (`ValidationResult`, `SceneValidationResult`, `ParseResult<T>`, `EditorMutationResult`), UI state error banners/draft issues, and explicit WebGL context-loss recovery states

**Patterns:**
- `validateSceneDocument` (`src/model/ontologyGraph.ts`) and `parseJsonIr`/`parseTurtleSubset` (`src/ingest/`) never throw on malformed user payloads; they return structured `ValidationIssue[]` lists
- `OntologySceneRenderer` (`src/scene/OntologySceneRenderer.ts`) tracks explicit lifecycle states (`Unmounted`, `MountFailed`, `Mounted`, `SceneLoaded`, `FlipAnimating`, `ContextLost`, `Disposed`) and surfaces `webglcontextlost`/`webglcontextrestored` via callbacks
- `scripts/run-export-ir.mjs` catches top-level errors, writes to `stderr`, and sets `process.exitCode = 1`

## Cross-Cutting Concerns

**Security & Input Bounds:**
- `DEFAULT_MODEL_LIMITS` (`10,000` nodes, `40,000` edges) and `DEFAULT_INGEST_LIMITS` (`10 MiB` payload cap, `DEFAULT_MAX_BLANK_NODE_DEPTH`) enforced in `src/model/` and `src/ingest/`
- `sanitizeExternalUri()` (`src/ingest/loader.ts`) restricts external URIs to `http:` / `https:` before rendering clickable links in `NodeInspectorPanel.tsx`
- `site-src/md-viewer.ts` restricts doc paths via `normalizeDocPath()` / `resolveRelative()` and sanitizes rendered HTML via `DOMPurify`

**Validation:**
- Compile-time strict TypeScript (`strict: true`, `noUnusedLocals`, `noUnusedParameters`, `noEmit: true` in `tsconfig.json`) and zero-warning ESLint (`eslint . --max-warnings 0`)
- Runtime schema/tier/reference validation enforced in `validateSceneDocument()` and `composeStack()`

**Chunking & Headless Portability:**
- `vite.config.ts` splits `three-core`, `three-engine`, and `vendor-react` chunks via `rolldownOptions.output.codeSplitting`
- `vitest.config.ts` runs all `tests/**/*.test.{ts,tsx}` in Vitest's `node` environment

---

*Architecture analysis: 2026-12-13*
*Update when major patterns change*
