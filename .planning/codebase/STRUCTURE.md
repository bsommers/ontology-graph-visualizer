# Codebase Structure

**Analysis Date:** 2026-12-13

## Directory Layout

```
ontology-graph-visualizer/
├── .planning/                  # GSD planning, intel, onboarding, and codebase maps
├── assets/                     # Root brand logos (SVG and PNG)
├── docs/                       # GitHub Pages hub, SPEC, ADR, diagrams, user manual, built docs JS/CSS
│   ├── adr/                    # Architecture Decision Records
│   ├── assets/                 # Pages JS bundle, CSS, examples, icons, media-kit, stickers, wallpapers
│   ├── diagrams/               # Mermaid (.mmd), ASCII, and .drawio architecture diagrams
│   ├── research/               # Design spikes (e.g., editor-spike.md)
│   └── usermanual/             # Multi-chapter end-user manual
├── output/                     # Reproducible CLI/export artifacts (gitignored except README.md)
├── public/                     # Static Vite public assets (favicon.svg)
├── raw_inputs/                 # Read-only source ontologies (gitignored except README.md)
├── scripts/                    # Verification runner, CLI IR exporter, and brand-kit renderer
├── site-src/                   # Source for GitHub Pages Markdown viewer bundle
├── spec/                       # Read-only reference specifications (never modify)
├── src/                        # Application source organized in 5 unidirectional layers
│   ├── ingest/                 # Bounded loaders, serializers, catalogs, and sample datasets
│   ├── layout/                 # Deterministic 4-tier plate layout and 3D Bézier routing
│   ├── model/                  # Pure 4-tier graph IR, validation, stack composition, editor commands/history
│   ├── scene/                  # Pure camera math, RendererAdapter seam, and Three.js renderer
│   └── ui/                     # React + lumagrid state store, shell, inspector, analytics, and editor panels
└── tests/                      # Hierarchical verification suites auto-discovered by scripts/verify.sh
    ├── fixtures/               # Shared deterministic test fixtures
    ├── integration/            # Ingest pipeline, UI, brand assets, and Pages site tests
    ├── perf/                   # Layout and editor latency/memory budget tests
    ├── security/               # Payload bounds, blank-node depth, and URI sanitization tests
    ├── smoke/                  # Fast scaffold and dependency sanity tests
    ├── stress/                 # Rapid navigation and Crown <-> Roots flip stress tests
    ├── system/                 # End-to-end visualizer workflow tests
    ├── torture/                # WebGL context loss and lifecycle disposal tests
    └── unit/                   # Isolated model, layout, camera, command, history, and Turtle tests
```

## Directory Purposes

**`src/model/`:**
- Purpose: Pure 4-tier ontology data model, validation, stack composition, transactional CRUD, and undo/redo history
- Contains: TypeScript modules with zero internal or browser dependencies
- Key files: `src/model/ontologyGraph.ts`, `src/model/stackComposer.ts`, `src/model/editorCommands.ts`, `src/model/editorHistory.ts`
- Subdirectories: None

**`src/ingest/`:**
- Purpose: Bounded ontology parsers, exporters, module catalogs, and built-in sample datasets
- Contains: JSON-IR/Turtle/module loaders, stack I/O, and default Hospitality & SaaS DevSecOps datasets
- Key files: `src/ingest/loader.ts`, `src/ingest/turtleLoader.ts`, `src/ingest/moduleLoader.ts`, `src/ingest/stackIo.ts`, `src/ingest/exportIr.ts`, `src/ingest/ontologyCatalog.ts`, `src/ingest/hospitalitySample.ts`, `src/ingest/saasDevOpsStack.ts`
- Subdirectories: None

**`src/layout/`:**
- Purpose: Deterministic 3D plate tree layout, Crown <-> Roots flip math, and cubic Bézier edge routing
- Contains: Pure math layout engine (zero DOM/WebGL imports)
- Key files: `src/layout/plateTreeLayout.ts`
- Subdirectories: None

**`src/scene/`:**
- Purpose: 3-space quaternion camera math, renderer contract interface, and Three.js WebGL backend
- Contains: Node-pure camera/adapter contracts plus the dynamically imported Three.js renderer
- Key files: `src/scene/cameraContract.ts`, `src/scene/rendererAdapter.ts`, `src/scene/OntologySceneRenderer.ts`
- Subdirectories: None

**`src/ui/`:**
- Purpose: React + `lumagrid` user interface, reducer store, and interactive panels
- Contains: TSX components and reducer state store
- Key files: `src/ui/useVisualizerStore.ts`, `src/ui/VisualizerShell.tsx`, `src/ui/NodeInspectorPanel.tsx`, `src/ui/StackManagerPanel.tsx`, `src/ui/TierAnalyticsPanel.tsx`, `src/ui/EditorPanel.tsx`
- Subdirectories: None

**`site-src/`:**
- Purpose: TypeScript source for the GitHub Pages Markdown documentation viewer
- Contains: `site-src/md-viewer.ts` (compiled by `pnpm run build:pages` into `docs/assets/js/md-viewer.js`)
- Key files: `site-src/md-viewer.ts`
- Subdirectories: None

**`scripts/`:**
- Purpose: Local verification, CLI ontology export, and brand asset generation scripts
- Contains: Bash, ESM/TypeScript, and Python tooling
- Key files: `scripts/verify.sh`, `scripts/run-export-ir.mjs`, `scripts/export-ir.ts`, `scripts/render-brand-kit.py`
- Subdirectories: None

**`tests/`:**
- Purpose: Tiered automated test suites matching `scripts/verify.sh` discovery conventions
- Contains: `*.test.ts` and `*.test.tsx` files executed in Vitest `node` environment
- Key files: `tests/smoke/scaffold.test.ts`, `tests/unit/graph-model.test.ts`, `tests/torture/webgl-lifecycle.test.ts`, `tests/system/visualizer-e2e.test.ts`
- Subdirectories: `smoke/`, `unit/`, `integration/`, `system/`, `perf/`, `stress/`, `torture/`, `security/`, `fixtures/`

**`docs/`:**
- Purpose: Active specification, architecture docs, ADRs, checkpoint log, diagrams, user manual, and GitHub Pages site root
- Contains: Markdown docs, `docs/index.html`, SVG/PNG visual assets, and bundled Pages viewer JS/CSS
- Key files: `docs/SPEC.md`, `docs/architecture.md`, `docs/CHECKPOINT.md`, `docs/subsystems-3d-and-stack.md`, `docs/adr/0001-toolchain-and-architecture.md`, `docs/adr/0002-editor-architecture.md`
- Subdirectories: `adr/`, `assets/`, `diagrams/`, `research/`, `usermanual/`

## Key File Locations

**Entry Points:**
- `index.html`: Browser HTML shell mounting `#root`
- `src/main.tsx`: React root bootstrap
- `src/App.tsx`: Top-level component lazily importing `OntologySceneRenderer`
- `src/index.ts`: Node-pure public barrel export
- `scripts/run-export-ir.mjs` & `scripts/export-ir.ts`: CLI IR/stack export entry point
- `scripts/verify.sh`: Hierarchical verification runner
- `docs/index.html` & `site-src/md-viewer.ts`: GitHub Pages documentation hub

**Configuration:**
- `package.json`: Dependencies, scripts (`dev`, `build`, `build:pages`, `export-ir`, `verify`), Node `>=22.0.0` engine
- `tsconfig.json`: Strict TypeScript config covering `src`, `site-src`, `tests`, `vite.config.ts`, `vitest.config.ts`
- `vite.config.ts`: Vite build and `rolldownOptions` chunk splitting (`three-core`, `three-engine`, `vendor-react`)
- `vitest.config.ts`: Vitest configuration (`environment: "node"`, `include: ["tests/**/*.test.{ts,tsx}"]`)
- `eslint.config.js`: Flat ESLint configuration (enforced with `--max-warnings 0`)

**Core Logic:**
- `src/model/ontologyGraph.ts`: 4-tier IR types, `ONTOLOGY_TIERS`, `validateSceneDocument`, `classifyEdge`, `getNodeDetail`
- `src/model/stackComposer.ts`: `composeStack`, `extractStackFromDocument`, stack mutation helpers
- `src/model/editorCommands.ts`: Transactional CRUD (`applyEditorOp`, `applyTransaction`) and delete-impact preview
- `src/model/editorHistory.ts`: Bounded undo/redo stack (`DEFAULT_HISTORY_MAX_DEPTH = 100`)
- `src/layout/plateTreeLayout.ts`: `computeSceneLayout`, `interpolatePlateElevations`, `routeEdgeBezier`
- `src/scene/OntologySceneRenderer.ts`: Three.js WebGL renderer, soft-cloud GLSL shaders, picking, `move-xz` drag

**Testing:**
- `tests/<tier>/*.test.{ts,tsx}`: Hierarchical test files auto-discovered by `scripts/verify.sh`
- `tests/fixtures/`: Shared deterministic fixture modules

**Documentation:**
- `AGENTS.md` / `CLAUDE.md` / `GEMINI.md`: Repository agent rules, commands, invariants, and pitfalls
- `docs/SPEC.md` & `docs/architecture.md`: Active technical specification and architecture reference
- `spec/`: Read-only domain reference specifications (`spec/hospitality-ontology-spec.md`, `spec/hospitality-ontology-build-spec.md`)

## Naming Conventions

**Files:**
- `camelCase.ts`: Core logic and utility modules (`ontologyGraph.ts`, `plateTreeLayout.ts`, `cameraContract.ts`, `useVisualizerStore.ts`)
- `PascalCase.tsx` / `PascalCase.ts`: React components and WebGL renderer class (`VisualizerShell.tsx`, `EditorPanel.tsx`, `OntologySceneRenderer.ts`)
- `kebab-case.ts` / `kebab-case.tsx`: Test files (`graph-model.test.ts`, `editor-ui.test.tsx`), `site-src/md-viewer.ts`, and `scripts/export-ir.ts`
- `UPPERCASE.md`: Root/hub governance docs (`AGENTS.md`, `README.md`, `docs/SPEC.md`, `docs/CHECKPOINT.md`)

**Directories:**
- Lowercase single-word or `kebab-case` names (`src/model/`, `src/ingest/`, `src/layout/`, `src/scene/`, `src/ui/`, `site-src/`, `raw_inputs/`)
- Verification tiers match `tests/<tier>/` (`smoke`, `unit`, `integration`, `system`, `perf`, `stress`, `torture`, `security`)

**Special Patterns:**
- `scripts/verify.sh` maps `tests/<tier>/<name>.test.{ts,tsx}` to stage ID `<tier>:<name>` (e.g., `unit:graph-model`)
- Unidirectional layer rule: `model` -> none; `ingest`/`layout` -> `model`; `scene` -> `model`, `layout`; `ui` -> `model`, `ingest`, `layout`, `scene`, `lumagrid`

## Where to Add New Code

**New Graph IR / Stack / Undoable Command:**
- Primary code: `src/model/` (zero DOM/WebGL or upper-layer imports)
- Public exports: `src/index.ts`
- Tests: `tests/unit/` and `tests/security/` (if bounds-sensitive)

**New Ontology Format Loader / Exporter / Preset:**
- Primary code: `src/ingest/` (imports from `src/model/` only)
- CLI wiring (if exportable): `scripts/export-ir.ts`
- Tests: `tests/unit/`, `tests/integration/`, and `tests/security/`

**New Layout Geometry / Routing:**
- Primary code: `src/layout/` (Node-pure; imports from `src/model/` only)
- Tests: `tests/unit/` and `tests/perf/`

**New Camera Math / Renderer Contract / WebGL Visual:**
- Pure math & adapter interface: `src/scene/cameraContract.ts` or `src/scene/rendererAdapter.ts`
- Three.js implementation: `src/scene/OntologySceneRenderer.ts`
- Tests: `tests/unit/` (camera/adapter) and `tests/torture/` / `tests/stress/` (lifecycle/flip)

**New UI Panel / Store Action:**
- State & reducer: `src/ui/useVisualizerStore.ts`
- Components: `src/ui/<ComponentName>.tsx` using `lumagrid` `WidgetContainer`
- Tests: `tests/integration/` and `tests/system/`

**GitHub Pages Docs / Viewer Changes:**
- Markdown docs: `docs/` or `docs/usermanual/`
- Viewer logic: `site-src/md-viewer.ts`, then rebuild `docs/assets/js/` via `pnpm run build:pages`
- Tests: `tests/integration/pages-site.test.ts`

## Special Directories

**`spec/`:**
- Purpose: Read-only domain specification inputs (`hospitality-ontology-spec.md`, `hospitality-ontology-build-spec.md`)
- Source: Upstream reference specs
- Committed: Yes (strictly read-only per `AGENTS.md`)

**`raw_inputs/`:**
- Purpose: Local source `.ttl` and `.stack.json` ontology payloads for manual testing and CLI export
- Source: Local input files
- Committed: No (`raw_inputs/*` gitignored except `raw_inputs/README.md`)

**`output/`:**
- Purpose: Reproducible generated JSON-IR, stack, Turtle, and summary exports from `scripts/export-ir.ts`
- Source: Generated by `pnpm run export-ir`
- Committed: No (`output/*` gitignored except `output/README.md`)

**`target/`, `dist/`, `coverage/`:**
- Purpose: Verification outputs (`target/verify/`), Vite production bundle (`dist/`), and Vitest coverage reports (`coverage/`)
- Source: Generated by `scripts/verify.sh`, `pnpm run build`, and `vitest --coverage`
- Committed: No (all in `.gitignore`)

**`docs/assets/js/`:**
- Purpose: Prebuilt esbuild ESM bundle and chunks for the GitHub Pages Markdown viewer
- Source: Generated from `site-src/md-viewer.ts` via `pnpm run build:pages`
- Committed: Yes (served directly by GitHub Pages from `docs/`)

---

*Structure analysis: 2026-12-13*
*Update when directory structure changes*
