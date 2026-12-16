# Requirements: Ontology Graph Visualizer

**Defined:** 2026-12-13
**Core Value:** Project all four ontological abstraction tiers in deterministic, inspectable 3D space without breaking formal tier provenance, GPU resource safety, or untrusted-input security bounds.

## v1.0 & v1.1 Requirements (Shipped & Verified)

### Core IR, Ingest & CLI

- [x] **CORE-01**: 4-tier `OntologySceneDocument` IR, `validateSceneDocument` bounds, `classifyEdge`, and cycle-safe `getNodeDetail`
- [x] **INGEST-01**: Bounded JSON-IR (`parseJsonIr`), Turtle subset (`parseTurtleSubset` with `[...]` blank nodes & `ogv:` metadata), `stack-1.0.0` bundle I/O, and `scripts/export-ir.ts` + `scripts/run-export-ir.mjs`

### 3D Layout, Camera & WebGL Renderer

- [x] **LAYOUT-01**: Deterministic seeded layout, 450 ms cubic Crown ↔ Roots flip, 3D Bézier edge routing, and `manualOffsets` XZ shifts
- [x] **SCENE-01**: 360° quaternion `CameraController`, `RendererAdapter`, `InstancedMesh` picking (`<= 4 px`), soft-cloud GLSL + `plateHalo` shaders, `move-xz` drag, and zero-leak disposal
- [x] **BUILD-01**: Dynamic `OntologySceneRenderer` import in `src/App.tsx` with Vite Rolldown chunking (`three-core`, `three-engine`, `vendor-react`) and 0 warnings

### Interactive Editor, Ontology Stacks & Docs

- [x] **UI-01**: React + `lumagrid` shell, Node Inspector, Tier Analytics, Stack Manager, and Interactive Editor (`editorCommands`, 100-step `editorHistory`, Click-to-Link, Source editor)
- [x] **DATA-01**: Built-in Hospitality IoT/Security default stack and BFO 2020 SaaS/Cloud/DevSecOps/AI stack (`15` graphs, `127` nodes, `218` edges)
- [x] **DOCS-01**: GitHub Pages neon-grid showcase (`docs/index.html`), offline `esbuild` `md-viewer`, 7-chapter User Manual (`docs/usermanual/`), and neon-grid SVG examples

## v1.2 Requirements (Planned Next Milestone)

### Viewport & Authoring UX

- [ ] **UX-01**: Live node/edge search and tier/predicate filter bar in the viewport header with focus jump
- [ ] **DATA-02**: Subgraph/module ordering controls in `StackManagerPanel`
- [ ] **TEST-01**: Repeatable Playwright headless WebGL E2E smoke test script integrated with `scripts/`

## v2+ Deferred Requirements

- **EXT-01**: Optional `reagraph` backend behind `RendererAdapter` (`ADR 0001`)
- **EXT-02**: Optional `CodeMirror 6` syntax-highlighted source editor (`ADR 0002`)
- **EXT-03**: Optional `n3` full W3C Turtle/TriG parser and live SPARQL endpoint fetch (`ADR 0001`, `ADR 0002`)

## Out of Scope

| Feature | Reason |
| --- | --- |
| FastAPI / Fuseki / Redis / `pyshacl` backend server | Explicitly out of scope per `ADR 0001` & `docs/SPEC.md`; `spec/` is read-only |
| Free Y-axis 3D node translation gizmo | Violates 4-tier plate elevation invariant (`ADR 0002`) |
| `localStorage` auto-persistence of unsaved drafts | Excluded by `ADR 0002`; explicit `stack-1.0.0` / `.ttl` save/load used instead |

## Traceability

| Requirement | Phase | Status |
| --- | --- | --- |
| CORE-01 | Phase 1 | Complete |
| INGEST-01 | Phase 2 | Complete |
| LAYOUT-01 | Phase 3 | Complete |
| SCENE-01 | Phase 4 | Complete |
| BUILD-01 | Phase 6 | Complete |
| UI-01 | Phase 5 | Complete |
| DATA-01 | Phase 6 | Complete |
| DOCS-01 | Phase 7 | Complete |
| UX-01 | Phase 8 | Gaps Found |
| DATA-02 | Phase 8 | Gaps Found |
| TEST-01 | Phase 8 | Gaps Found |

**Coverage:**
- v1.0 / v1.1 requirements: 8 total (8 complete, 0 unmapped ✓)
- v1.2 active requirements: 3 total (3 mapped to Phase 8, 0 unmapped ✓)

---
*Requirements defined: 2026-12-13*
*Last updated: 2026-12-13 after GSD onboarding (`ingest-docs`)*
