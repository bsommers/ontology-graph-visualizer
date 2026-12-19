# Roadmap: Ontology Graph Visualizer

## Milestones

- ✅ **v1.0 MVP** — Phases 1–4 (shipped 2026-11-25)
- ✅ **v1.1 Editor, BFO 2020 SaaS Stack & GitHub Pages** — Phases 5–7 (shipped 2026-12-14)
- ✅ **v1.2 Platform & UX Expansion** — Phase 8 (shipped 2026-12-18)

## Phases

<details>
<summary>✅ v1.0 MVP (Phases 1–4) — SHIPPED 2026-11-25</summary>

### Phase 1: Core 4-Tier IR & Validation

**Goal**: Validated 4-tier ontology graph IR, edge classification, and cycle-safe `getNodeDetail`.
**Requirements**: CORE-01
**Plans**: Complete

### Phase 2: Bounded Ingest & Stack Composition

**Goal**: Bounded JSON-IR, Turtle subset, `stackComposer`, `stackIo`, and CLI export.
**Requirements**: INGEST-01
**Plans**: Complete

### Phase 3: Deterministic Vertical-Plate Layout

**Goal**: Seeded plate/subgraph XZ packing, 450 ms cubic Crown ↔ Roots flip, and 3D Bézier edge routing.
**Requirements**: LAYOUT-01
**Plans**: Complete

### Phase 4: 3D WebGL Renderer & React/lumagrid Shell

**Goal**: Quaternion `CameraController`, `OntologySceneRenderer`, Node Inspector, Tier Analytics, and 8-tier verification.
**Requirements**: SCENE-01
**Plans**: Complete

</details>

<details>
<summary>✅ v1.1 Editor, BFO 2020 SaaS Stack & GitHub Pages (Phases 5–7) — SHIPPED 2026-12-14</summary>

### Phase 5: Interactive Ontology & Graph Editor (Editor Phases 1–3)

**Goal**: Pure `editorCommands`, 100-step `editorHistory`, `EditorPanel`, Click-to-Link, Source editor, and `move-xz` plate dragging.
**Requirements**: UI-01
**Plans**: Complete (commits `82dbdea`, `0cb358b`, `76f39d7`)

### Phase 6: Soft-Cloud Shaders, CLI Bundles, Chunk Splitting & BFO 2020 SaaS Stack

**Goal**: Soft-cloud GLSL + `plateHalo` shaders, `export-ir` stack-bundle CLI, Vite Three.js chunking, and BFO 2020 SaaS/DevSecOps/AI stack.
**Requirements**: BUILD-01, DATA-01
**Plans**: Complete (PRs `#1`, `#2`, `#3`)

### Phase 7: GitHub Pages Showcase, Offline Markdown Viewer & 7-Chapter User Manual

**Goal**: Neon-grid `docs/index.html`, `esbuild` `md-viewer`, 7-chapter `docs/usermanual/`, and neon-grid SVG examples.
**Requirements**: DOCS-01
**Plans**: Complete (PR `#4`, Pages live on `main /docs`)

</details>

<details>
<summary>✅ v1.2 Platform & UX Expansion (Phase 8) — SHIPPED 2026-12-18</summary>

### Phase 8: Search/Filter Bar, Module Reordering & Automated WebGL Smoke

**Goal**: Fast node/edge discovery in large stacks, explicit module ordering, and automated headless Chromium WebGL E2E checks.
**Requirements**: UX-01, DATA-02, TEST-01
**Plans**: 5/5 complete (3 plans plus 2 gap-closure plans) — PR `#6`

Full details: `.planning/milestones/v1.2-ROADMAP.md`

</details>

## Progress

| Phase | Milestone | Plans Complete | Status | Completed |
| --- | --- | --- | --- | --- |
| 1. Core 4-Tier IR & Validation | v1.0 | 1/1 | Complete | 2026-11-24 |
| 2. Bounded Ingest & Stack Composition | v1.0 | 1/1 | Complete | 2026-11-25 |
| 3. Deterministic Vertical-Plate Layout | v1.0 | 1/1 | Complete | 2026-11-25 |
| 4. 3D WebGL Renderer & React Shell | v1.0 | 1/1 | Complete | 2026-11-25 |
| 5. Interactive Editor & XZ Dragging | v1.1 | 3/3 | Complete | 2026-11-30 |
| 6. Shaders, Chunking & BFO 2020 Stack | v1.1 | 3/3 | Complete | 2026-12-13 |
| 7. GitHub Pages, Viewer & User Manual | v1.1 | 1/1 | Complete | 2026-12-14 |
| 8. Search/Filter, Reorder & WebGL Smoke | v1.2 | 5/5 | Complete | 2026-12-18 |
