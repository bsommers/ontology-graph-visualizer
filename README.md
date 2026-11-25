# Ontology Graph Visualizer

Interactive 3D visualization of multiple interconnected graphs organized across a 4-tier ontology (BFO, Middle/CCO, Domain, and Instance Knowledge Graphs), rendered as stacked vertical tier plates that flip between Tier-4 crown and Tier-4 roots with full 3-space navigation and node-click inspection.

## Repository Layout

| Path | Purpose | Git |
|---|---|---|
| `src/` | Importable TypeScript model, scene, layout, UI, and thin entry point | tracked |
| `tests/` | Hierarchical test suites (`smoke/`, `unit/`, `integration/`, `system/`, `perf/`, `stress/`, `torture/`, `security/`, `fixtures/`) | tracked |
| `scripts/` | Composable verification runner (`scripts/verify.sh`) | tracked |
| `docs/` | Specifications ([docs/SPEC.md](docs/SPEC.md)), ADRs ([docs/adr/0001-toolchain-and-architecture.md](docs/adr/0001-toolchain-and-architecture.md)), and checkpoints | tracked |
| `spec/` | Reference 4-tier Hospitality, IT & Security ontology specifications (first dataset) | tracked |
| `raw_inputs/` | Read-only source ontologies and datasets | ignored except `README.md` |
| `output/` | Reproducible generated artifacts derived from `raw_inputs/` | ignored except `README.md` |

## Quickstart

```bash
pnpm install
bash scripts/verify.sh --quick
pnpm run build
pnpm run dev
```

**Status:** MVP implemented — all 8 verification tiers passing (`scripts/verify.sh`).
