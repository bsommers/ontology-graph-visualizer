<p align="center">
  <img src="docs/assets/logo.svg" alt="Ontology Graph Visualizer" width="100%" />
</p>

# Ontology Graph Visualizer

Interactive 3D visualization of multiple interconnected graphs organized across a 4-tier ontology (`Tier 1 - BFO Ontology`, `Tier 2 - Middle Tier`, `Tier 3 - Domain Ontologies`, `Tier 4 - Graphs, KGs, schemas, etc`), rendered as stacked horizontal tier plates that flip between Tier-4 crown and Tier-4 roots with full 360° quaternion 3-space navigation, diffuse space/sky backdrops, neon filament glow, modular ontology stack composition, and node-click inspection.

## Features

- **Stacked 4-Tier Vertical Plates & Crown ↔ Roots Flip:** Switch Tier 4 between the **crown** (`tier4-crown`) and **roots** (`tier4-roots`) via `F`, `Crown-Up` (`5`), or toolbar toggle with smooth 450 ms cubic easing.
- **Unrestricted 360° 3-Space Navigation:** Gimbal-lock-free quaternion orbit (`Left-drag` / `W,A,S,D` / `Shift+Arrows`), zoom (`Wheel` / `+,-`), pan (`Right/Middle/Shift+Left-drag` / `Arrows`), and `-180°`–`+180°` roll tilt (`Alt+Left-drag` / `Q,E` / `0` reset).
- **Click-to-Inspect & `lumagrid` Analytics:** Click any node (`<= 4 px` travel) to view properties, SHACL constraints, grouped `intra-graph` / `inter-graph` / `cross-tier` edges, and 4-tier lineage.
- **Backdrops & Neon Glow:** Switch between `Solid`, `Outer Space` (black with tiny distant pinpoint stars), and `Blue Sky` (distant wispy white clouds), plus `Neon Glow` color emanation around line filaments.
- **Modular Stack Composer & Knowledge Graph Builder:** Keeps the Hospitality/CCO/BFO stack as the repository default while allowing loading/swapping Middle-Tier (`Tier 2`), Domain (`Tier 3`), and Foundation (`Tier 1`) `.ttl`/`.json` ontologies, creating/linking Tier 4 Knowledge Graphs, and **Load / Save / Dump** (`stack-json`, `scene-ir`, `turtle`, `summary`).

## Repository Layout

| Path | Purpose | Git |
|---|---|---|
| `src/` | Pure model, stack composer, bounded ingest, 3D layout, Three.js renderer, React + `lumagrid` UI | tracked |
| `tests/` | Hierarchical test suites (`smoke/`, `unit/`, `integration/`, `system/`, `perf/`, `stress/`, `torture/`, `security/`, `fixtures/`) | tracked |
| `scripts/` | `verify.sh`, `export-ir.ts`, and `render-brand-kit.py` | tracked |
| `assets/`, `public/`, `docs/assets/` | Logos, subsystem icons, wallpapers, vinyl die-cut stickers, and media kit | tracked |
| `docs/` | Comprehensive user & system docs, multi-format diagrams, ADRs, media kit, checkpoints | tracked |
| `spec/` | Reference 4-tier Hospitality, IT & Security ontology specifications (first dataset) | tracked (read-only) |
| `raw_inputs/` | Read-only source ontologies and datasets | ignored except `README.md` |
| `output/` | Reproducible generated artifacts derived from `raw_inputs/` | ignored except `README.md` |

## Quickstart & CLI Reference

```bash
pnpm install
bash scripts/verify.sh --quick          # lint (tsc + eslint) + smoke + unit
bash scripts/verify.sh                  # full suite across all 8 test tiers
pnpm run build                          # tsc --noEmit && vite build
pnpm run dev                            # Vite dev server (http://localhost:5173/)
python3 scripts/render-brand-kit.py     # regenerate SVG + PNG brand/media kit
```

## Documentation Hub

| Guide | Covers |
|---|---|
| [docs/README.md](docs/README.md) | Navigational documentation index |
| [docs/purpose.md](docs/purpose.md) | Motivation, 4-tier ontology model, threat model & security controls |
| [docs/architecture.md](docs/architecture.md) | 5-layer unidirectional architecture, data flow, `lumagrid` & `RendererAdapter` seam |
| [docs/running.md](docs/running.md) | Prerequisites, scripts, `scripts/verify.sh` flags, exit codes, `target/verify/` |
| [docs/how-to.md](docs/how-to.md) | Step-by-step user & developer recipes, controls table, troubleshooting |
| [docs/subsystems-3d-and-stack.md](docs/subsystems-3d-and-stack.md) | 360° quaternion camera, Bézier layout, glow shader, `stackComposer` & `stackIo` |
| [docs/diagrams/README.md](docs/diagrams/README.md) | Multi-format diagrams (ASCII, Mermaid `.mmd`, native `.drawio` XML) |
| [docs/MEDIA_KIT.md](docs/MEDIA_KIT.md) | Logos, icons, wallpapers, vinyl die-cut stickers, social media kit |

**Status:** MVP + brand kit + comprehensive documentation complete — all 8 verification tiers passing (`scripts/verify.sh`).

## License

[Apache License 2.0](LICENSE).
