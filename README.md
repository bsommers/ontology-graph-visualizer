<p align="center">
  <img src="docs/assets/logo.svg" alt="Ontology Graph Visualizer" width="100%" />
</p>

# Ontology Graph Visualizer

Interactive 3D visualization and authoring studio for interconnected multi-graph knowledge architectures organized across a 4-tier ontology (`Tier 1 - BFO / BFO 2020`, `Tier 2 - Middle / CCO / IAO / SWO / PROV-O / D3FEND`, `Tier 3 - Domain Ontologies & SHACL`, `Tier 4 - Live Operational Knowledge Graphs`), rendered as stacked horizontal tier plates that flip between Tier-4 crown and Tier-4 roots with full 360° quaternion 3-space navigation, soft-cloud GLSL shaders, interactive CRUD + XZ plate dragging, and node-click inspection.

## Visual Architecture & Workflow Showcase

<p align="center">
  <img src="docs/assets/examples/four-tier-saas-architecture.svg" alt="4-Tier BFO 2020 Ontology Architecture and Crown/Roots Flip" width="100%" />
</p>

*Four-tier plate architecture (BFO 2020, software/cyber middle tiers, Cloud/DevSecOps/SOC/SaaS domain ontologies, and live VPC/K8s/Istio/Envoy/MCP/LiteLLM KGs), Crown ↔ Roots 450 ms flip geometry, and safety bounds.*

<p align="center">
  <img src="docs/assets/examples/editor-and-drag-workflow.svg" alt="Interactive Editor, Click-to-Link, and XZ Drag Workflow" width="100%" />
</p>

*Interactive authoring pipeline (`EditorPanel.tsx` → `editorCommands.ts` → 100-step `editorHistory.ts` → in-place `OntologySceneRenderer` updates → lossless `stack-1.0.0` / Turtle round-trips).*

## Features

- **Stacked 4-Tier Vertical Plates & Crown ↔ Roots Flip:** Switch Tier 4 between the **crown** (`tier4-crown`) and **roots** (`tier4-roots`) via `F`, `Crown-Up` (`5`), or toolbar toggle with smooth 450 ms cubic easing.
- **Two Built-in 4-Tier Ontology Stacks:** Boots with the **Hospitality, IT & Security** reference stack (`hospitality-it-sec-4tier`) and includes a one-click **SaaS Cloud, DevSecOps & AI Platform (BFO 2020)** preset (`15` subgraphs, `127` nodes, `218` edges covering BFO 2020, CCO 2.0, IAO/SWO, PROV-O, UCO/D3FEND, Cloud/CI-CD/SecScan/Ops/SOC-CIRT/SaaS domains, and VPC/K8s/Istio/Envoy/Kong/LiteLLM/MCP/PagerDuty/CIRT KGs).
- **Unrestricted 360° 3-Space Navigation:** Gimbal-lock-free quaternion orbit (`Left-drag` / `W,A,S,D` / `Shift+Arrows`), zoom (`Wheel` / `+,-`), pan (`Right/Middle/Shift+Left-drag` / `Arrows`), and `-180°`–`+180°` roll tilt (`Alt+Left-drag` / `Q,E` / `0` reset).
- **Soft-Cloud GLSL Shaders, Backdrops & Neon Glow:** Lenticular plates and elliptical subgraphs render with radial/Fresnel soft-cloud GLSL shaders and `plateHalo` rings, automatically switching between `NormalBlending` (`Blue Sky`/`light`) and `AdditiveBlending` (`Outer Space`/`dark`), plus tubular filament glow.
- **Interactive 4-Tier Editor & XZ Plate-Constrained Dragging:** Full CRUD (`EditorPanel.tsx`), Tier 1–2 lock guard, delete-impact preview, viewport **Click-to-Link**, inline JSON/Turtle `Source` editor, 100-step Undo/Redo, and `"move-xz"` horizontal plate dragging (`manualOffsets`).
- **Dynamic Three.js Bundle Splitting & CLI Export:** Lazy-loads Three.js (`three-core`, `three-engine`, `OntologySceneRenderer`) from `App.tsx` with `0` Vite warnings, and exports `scene-ir`, `stack-json`, `turtle` (`--include-ogv-metadata`), and `summary` via `scripts/run-export-ir.mjs` / `scripts/export-ir.ts`.

## Repository Layout

| Path | Purpose | Git |
|---|---|---|
| `src/` | Pure model, editor commands/history, stack composer, bounded ingest, 3D layout, Three.js renderer, React + `lumagrid` UI | tracked |
| `site-src/` | TypeScript full-fidelity GitHub Pages Markdown viewer (`md-viewer.ts`, bundled via `esbuild` into `docs/assets/js/`) | tracked |
| `tests/` | Hierarchical test suites across 8 tiers (`smoke/`, `unit/`, `integration/`, `system/`, `perf/`, `stress/`, `torture/`, `security/`) | tracked |
| `scripts/` | `verify.sh`, `export-ir.ts`, `run-export-ir.mjs`, and `render-brand-kit.py` | tracked |
| `assets/`, `public/`, `docs/assets/` | Logos, subsystem icons, neon-grid architecture examples, wallpapers, vinyl die-cut stickers, and media kit | tracked |
| `docs/` | GitHub Pages site (`docs/index.html`), 7-chapter User Manual (`docs/usermanual/`), architecture/CLI docs, multi-format diagrams, ADRs | tracked |
| `spec/` | Reference 4-tier Hospitality, IT & Security ontology specifications (first dataset) | tracked (read-only) |
| `raw_inputs/` | Read-only source ontologies and local `.ttl` / `.stack.json` exports | ignored except `README.md` |
| `output/` | Reproducible generated artifacts derived from `raw_inputs/` | ignored except `README.md` |

## Quickstart & CLI Reference

```bash
pnpm install
bash scripts/verify.sh --quick                                        # lint (tsc + eslint) + smoke + unit
bash scripts/verify.sh                                                # full suite across all 23 verification targets
pnpm run build                                                        # tsc --noEmit && vite build (chunked)
pnpm run dev                                                          # Vite dev server (http://localhost:5173/)
pnpm exec vite --host 0.0.0.0 --port 5173                             # LAN-accessible dev server (192.168.1.x)
pnpm run export-ir --sample-stack output/hospitality-stack.json       # export canonical stack-1.0.0 JSON bundle
python3 scripts/render-brand-kit.py                                   # regenerate SVG + PNG brand/media kit
```

## Documentation Hub

| Guide | Covers |
|---|---|
| [GitHub Pages Showcase & Docs Viewer](https://bsommers.github.io/ontology-graph-visualizer/) | Interactive neon-grid showcase, capability explorer, and full-fidelity Markdown hub ([`docs/index.html`](docs/index.html)) |
| [User Manual (Chapters 1–7)](docs/usermanual/README.md) | Step-by-step guide covering Getting Started, 3D Controls, BFO 2020 Stack, Editor/XZ Drag, CLI, Security, and FAQ |
| [docs/README.md](docs/README.md) | Navigational documentation index |
| [docs/purpose.md](docs/purpose.md) | Motivation, 4-tier ontology model, Hospitality & BFO 2020 SaaS stacks, threat model & security controls |
| [docs/architecture.md](docs/architecture.md) | 5-layer unidirectional architecture, data flow, `lumagrid` & `RendererAdapter` seam |
| [docs/running.md](docs/running.md) | Prerequisites, scripts, `scripts/verify.sh` flags, exit codes, `target/verify/`, `export-ir` CLI |
| [docs/how-to.md](docs/how-to.md) | Step-by-step user & developer recipes, controls table, troubleshooting |
| [docs/subsystems-3d-and-stack.md](docs/subsystems-3d-and-stack.md) | 360° quaternion camera, Bézier layout, soft-cloud & glow shaders, `stackComposer`, `editorCommands`, `stackIo` |
| [docs/diagrams/README.md](docs/diagrams/README.md) | Multi-format diagrams (ASCII, Mermaid `.mmd`, native `.drawio` XML) |
| [docs/MEDIA_KIT.md](docs/MEDIA_KIT.md) | Logos, icons, wallpapers, vinyl die-cut stickers, social media kit |

**Status:** Phases 1–4, BFO 2020 SaaS/DevSecOps stack, User Manual, and GitHub Pages showcase complete — all 23 verification targets passing (`scripts/verify.sh`).

## License

[Apache License 2.0](LICENSE).
