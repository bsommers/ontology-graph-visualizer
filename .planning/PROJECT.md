# Ontology Graph Visualizer

## What This Is

An interactive 3D web visualizer and authoring studio for multiple interconnected graphs organized across a 4-tier ontology (`Tier 1` BFO / BFO 2020 -> `Tier 2` Middle/CCO/IAO/SWO/PROV-O/D3FEND -> `Tier 3` Domain & SHACL -> `Tier 4` Operational Knowledge Graphs). Built with TypeScript, React, `lumagrid`, and Three.js, it renders horizontal tier plates along a reversible Crown ↔ Roots axis with unrestricted 360° quaternion navigation, soft-cloud GLSL shaders, interactive CRUD + XZ dragging, and a self-contained GitHub Pages documentation site.

## Core Value

Project all four ontological abstraction tiers in deterministic, inspectable 3D space without breaking formal tier provenance, GPU resource safety, or untrusted-input security bounds.

## Requirements

### Validated

- ✓ **CORE-01**: 4-tier Ontology Graph IR, validation (`DEFAULT_MODEL_LIMITS`: 10k nodes / 40k edges), edge classification, and cycle-safe `getNodeDetail()` — v1.0
- ✓ **INGEST-01**: Bounded JSON-IR, Turtle subset (`ogv:` metadata + `[...]` blank nodes), `stack-1.0.0` bundle I/O, and CLI export (`scripts/export-ir.ts`, `scripts/run-export-ir.mjs`) — v1.0 / v1.1
- ✓ **LAYOUT-01**: Deterministic seeded plate/subgraph layout, 450 ms cubic Crown ↔ Roots flip, 3D Bézier edge routing, and `manualOffsets` XZ shifts — v1.0 / v1.1
- ✓ **SCENE-01**: Gimbal-lock-free 360° quaternion `CameraController`, `RendererAdapter` seam, `InstancedMesh` rendering, soft-cloud GLSL + `plateHalo` shaders, `move-xz` plate drag, and zero-leak disposal — v1.0 / v1.1
- ✓ **UI-01**: React + `lumagrid` shell, Node Inspector, Tier Analytics, Stack & KGs manager, and Interactive Editor (`editorCommands`, 100-step `editorHistory`, Click-to-Link, Source tab) — v1.0 / v1.1
- ✓ **DATA-01**: Built-in Hospitality IoT/Security default stack and BFO 2020 SaaS Cloud/DevSecOps/AI stack (`15` graphs, `127` nodes, `218` edges) — v1.1
- ✓ **DOCS-01**: GitHub Pages neon-grid showcase (`docs/index.html`), offline `esbuild` Markdown viewer (`site-src/md-viewer.ts`), 7-chapter User Manual, and neon-grid SVG examples — v1.1
- ✓ **UX-01**: Viewport node/edge search with tier and predicate filters, match cycling, and camera focus jump; stack bundles with null optional fields load and search safely — v1.2
- ✓ **DATA-02**: Tier 2–4 module reordering in `StackManagerPanel` with deterministic plate layout and Undo/Redo — v1.2
- ✓ **TEST-01**: Repeatable headless Chromium WebGL + Pages smoke (`scripts/verify.sh --browser`, 29 checks) — v1.2

### Active

(None yet — define with `/gsd-new-milestone`. Known follow-ups: IN-01..06 review items, validation of graph `graphs` descriptors, sample document id mismatch `hospitality-it-sec-4tier`.)

### Out of Scope

- FastAPI, Apache Jena Fuseki, Redis Streams, and `pyshacl` backend server from `spec/hospitality-ontology-spec.md` — explicitly excluded per ADR 0001 and `docs/SPEC.md`
- Unconstrained 3D Y-axis node gizmo — rejected by ADR 0002 to preserve the 4-tier horizontal plate elevation invariant
- `localStorage` persistence of unsaved drafts — excluded per ADR 0002 (in-memory state + explicit `stack-1.0.0` / `.ttl` download/upload)

## Context

- Shipped v1.0 MVP, v1.1, and v1.2 (search/filter bar, module reordering, automated WebGL smoke). v1.0 MVP and v1.1 interactive editor, soft-cloud shaders, Vite chunk splitting (`three-core`, `three-engine`, `vendor-react`), BFO 2020 SaaS/DevSecOps stack, User Manual, and GitHub Pages showcase on `main`.
- All 23 verification stages in `scripts/verify.sh` across 8 test tiers (`smoke`, `unit`, `integration`, `system`, `perf`, `stress`, `torture`, `security`) + `lint` pass cleanly.
- Deferred optional dependencies per ADRs: `reagraph`, `@tanstack/react-router`, `@tanstack/react-query`, `@codemirror/*`, and `n3`.

## Constraints

- **Architecture**: Strict 5-layer unidirectional imports (`model` -> none; `ingest`/`layout` -> `model`; `scene` -> `model, layout`; `ui` -> all + `lumagrid`) — preserves sub-second Node testing
- **Toolchain**: `typescript` pinned at `5.9.3` for `typescript-eslint@8.74.0` compatibility; zero-warning `tsc --noEmit` and `eslint . --max-warnings 0`
- **Security**: `DEFAULT_INGEST_LIMITS` (`10 MiB`, `10k` nodes, `40k` edges), `sanitizeExternalUri()` (`http:`/`https:` only), zero `dangerouslySetInnerHTML`, DOMPurify + `securityLevel: "strict"` in `md-viewer`
- **Repository Hygiene**: Never modify `spec/`; keep `raw_inputs/` and `output/` free of large tracked artifacts

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| TypeScript + Vite + React + lumagrid + Three.js (`ADR 0001`) | Real-time instanced WebGL + composable themeable panels + Node-pure core | ✓ Good |
| `RendererAdapter` seam & deferred `reagraph` (`ADR 0001`) | Decouples React UI from Three.js for testing and future backends | ✓ Good |
| Transactional `editorCommands` + 100-step snapshot `editorHistory` (`ADR 0002`) | Deterministic rollback on cascading deletes and bulk source edits | ✓ Good |
| XZ-only plate-constrained dragging (`ADR 0002` Phase 3) | Preserves 4-tier vertical elevation invariant across Crown ↔ Roots flips | ✓ Good |
| Canonical `stack-1.0.0` JSON + opt-in `ogv:` Turtle metadata (`ADR 0002`) | Honest lossless stack round-trips alongside standard RDF export | ✓ Good |
| Offline `esbuild` `md-viewer.ts` + Vite Rolldown chunking | Zero runtime CDN for GitHub Pages and zero `>500 kB` Vite chunk warnings | ✓ Good |

---
*Last updated: 2026-12-18 after v1.2 milestone*
