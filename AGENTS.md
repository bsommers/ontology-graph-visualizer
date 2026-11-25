# AGENTS.md

## What This Is
Interactive 3D visualizer for multiple interconnected graphs organized across a 4-tier ontology (Tier 1 BFO -> Tier 2 Middle/CCO -> Tier 3 Domain -> Tier 4 Instance Knowledge Graphs). Each tier sits on a horizontal plate along a vertical tree axis that flips so Tier 4 is either the **crown** or the **roots**, with free 3-space orbit/zoom/pan/tilt and click-to-inspect node details via React + `lumagrid` + Three.js.

- **In scope:** General-purpose 4-tier ontology 3D visualizer, using the Hospitality, IT & Security ontology in `spec/` as the first dataset.
- **Out of scope:** Building the FastAPI/Fuseki backend described in `spec/hospitality-ontology-spec.md`.

## Commands
Run `scripts/verify.sh` first. **Contract:** `PASS` = done; on `FAIL`, read only the named `target/verify/<stage>/fail.txt`.

```bash
pnpm install
bash scripts/verify.sh --quick                       # lint (tsc + eslint) + smoke + unit
bash scripts/verify.sh --list                        # list stage<TAB>tier inventory
bash scripts/verify.sh --only unit:graph-model --match "cross-tier"
bash scripts/verify.sh                               # full suite across all tiers
pnpm run build                                       # tsc --noEmit && vite build
pnpm run dev                                         # Vite dev server
```

## Architecture Map
- `raw_inputs/` -> read-only source ontologies (`.ttl`, `.json`, etc.; gitignored except `README.md`).
- `src/model/` -> pure 4-tier ontology graph IR, validation, edge classification, detail snapshots.
- `src/ingest/` -> bounded ontology loaders & built-in Hospitality sample dataset (see `docs/SPEC.md`).
- `src/layout/` -> deterministic vertical-plate tree layout, crown/roots flip math, 3D Bézier edge routing.
- `src/scene/` -> pure 3-space `CameraController` math + Three.js renderer + lifecycle management.
- `src/ui/` & `src/App.tsx` -> React + `lumagrid` (`ThemeProvider`, `WidgetContainer`, `lumagrid/transforms`).
- `output/` -> reproducible generated artifacts (gitignored except `README.md`).
- `tests/<tier>/` -> hierarchical test suites auto-discovered by `scripts/verify.sh`.

## Invariants & Contracts
- Unidirectional imports: `model` -> none; `ingest`/`layout` -> `model`; `scene` -> `model, layout`; `ui` -> `model, ingest, layout, scene, lumagrid`.
- Keep `src/model/`, `src/ingest/`, `src/layout/`, and camera math Node-compatible (zero DOM/WebGL imports).
- Never modify files under `spec/`. Never commit large data to `raw_inputs/` or generated artifacts to `output/`.
- Zero-warning gate: `tsc --noEmit` and `eslint . --max-warnings 0` must stay clean.
- No speculative dependencies (`reagraph`, TanStack, etc. are deferred per `docs/adr/0001-toolchain-and-architecture.md`).
- Use repo-relative paths only (no absolute machine paths).

## Pitfalls
- **`typescript` pin (`5.9.3`):** `typescript-eslint@8.74.0` requires `typescript < 6.1.0`; do not upgrade TypeScript to 7.x without updating `typescript-eslint`.
- **`lumagrid` in Node tests:** `lumagrid` has optional peer dependencies (`d3`, `recharts`, `@nivo/bar`) not installed here; use `lumagrid/transforms` in headless Node tests.

## Verification & Checkpoints
- Run `bash scripts/verify.sh --quick` before every commit and `bash scripts/verify.sh && pnpm run build` before finishing a milestone.
- Active specification: [docs/SPEC.md](docs/SPEC.md). Refresh [docs/CHECKPOINT.md](docs/CHECKPOINT.md) at phase/commit boundaries.
