# Roadmap: Ontology Graph Visualizer

## Milestones

- ✅ **v1.0 MVP** — Phases 1–4 (shipped 2026-11-25)
- ✅ **v1.1 Editor, BFO 2020 SaaS Stack & GitHub Pages** — Phases 5–7 (shipped 2026-12-14)
- 📋 **v1.2 Platform & UX Expansion** — Phase 8 (planned)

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

### 📋 v1.2 Platform & UX Expansion (Planned)

**Milestone Goal:** Add viewport search/filtering, module ordering controls, and repeatable headless WebGL E2E checks.

#### Phase 8: Search/Filter Bar, Module Reordering & Automated WebGL Smoke

**Goal**: Enable fast node/edge discovery in large stacks (127+ nodes), explicit subgraph/module ordering, and automated headless Chromium WebGL E2E checks.
**Depends on**: Phase 7
**Requirements**: UX-01, DATA-02, TEST-01
**Success Criteria** (what must be TRUE):
  1. User can search nodes/edges by label, ID, or tier in the viewport and jump camera focus directly to matches.
  2. User can reorder Tier 2–4 modules/subgraphs in `StackManagerPanel` with deterministic layout updates and Undo/Redo support.
  3. A repeatable Playwright WebGL + Pages smoke script verifies both `dist/` and `docs/` with 0 console/page errors.

**Plans:** 5/5 plans executed in 3 waves (sequential: plans 01 and 02 share files; 03 verifies both in a browser), plus 2 gap-closure plans from 08-VERIFICATION.md

Plans:
**Wave 1**
- [x] 08-01-PLAN.md — Viewport search/filter bar & focus jump (wave 1, UX-01)

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 08-02-PLAN.md — StackManagerPanel module reordering & undo integration (wave 2, DATA-02)

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 08-03-PLAN.md — Automated Playwright WebGL & Pages fidelity smoke target (wave 3, TEST-01)

**Gap closure** *(from 08-VERIFICATION.md and 08-REVIEW.md; run with `--gaps-only`)*
- [x] 08-04-PLAN.md — Stack-load shape validation and string-only search guard, CR-01 and I1 (gap wave 1, UX-01)
- [x] 08-05-PLAN.md — Jump clearance, active-match identity, predicate reset, smoke jump proof and fail-loud module override, WR-01 to WR-05 (gap wave 2, depends on 08-04, UX-01, TEST-01)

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
| 8. Search/Filter, Reorder & WebGL Smoke | v1.2 | 5/5 | In Progress | - |
