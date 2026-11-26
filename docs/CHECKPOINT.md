---
status: IN PROGRESS — Selective Tier Toggles, Plane/Grouping Visibility, Cloud Shapes & Bounded Thickness implemented; Editor Spike awaiting sign-off
next: `bash scripts/verify.sh --quick`
---

# Checkpoint — Ontology Graph Visualizer — 2026-11-25

**Status:** IN PROGRESS — Selective Tier Toggles, Plane/Grouping Visibility, Cloud Shapes & Bounded Thickness implemented; Editor Spike awaiting sign-off  
**Branch / Sync:** `main` (synced with `origin/main` at `https://github.com/bsommers/ontology-graph-visualizer.git`, private repo)

## Done (with evidence)
- Root MVP (`2a56d39`) + feature/assets/docs commit (`b0bbc3e`, 87 files changed, +8637/-184) pushed to `origin/main`.
- Exact 4-tier display labels (`"Tier 1 - BFO Ontology"`, `"Tier 2 - Middle Tier"`, `"Tier 3 - Domain Ontologies"`, `"Tier 4 - Graphs, KGs, schemas, etc"`), gimbal-lock-free 360° quaternion orbit + `Crown-Up` flip (`5`), pure `#000000` pinpoint-star outer space & wispy-cloud blue sky backdrops, neon filament glow shader, modular 4-tier stack composer + arbitrary module loader + Load/Save/Dump + `EditorStubPanel.tsx`.
- 46 validated brand/icon/wallpaper/vinyl-sticker/media-kit SVG+PNG assets via `scripts/render-brand-kit.py` (`Generated and validated 46 brand assets.`, `XML_OK: 27 files`).
- Comprehensive user & system docs (`docs/README.md`, `docs/purpose.md`, `docs/architecture.md`, `docs/running.md`, `docs/how-to.md`, `docs/subsystems-3d-and-stack.md`) and multi-format diagrams (`docs/diagrams/`).
- **Editor Research Spike & ADR 0002 completed (awaiting sign-off):**
  - `docs/research/editor-spike.md` + `docs/adr/0002-editor-architecture.md` (`Proposed`) + `docs/README.md` index links.
- **Toggleable 3D Node Labels & Edge Labels implemented:**
  - `src/scene/rendererAdapter.ts`, `src/ui/useVisualizerStore.ts`, `src/ui/VisualizerShell.tsx`, `src/scene/OntologySceneRenderer.ts` (`showNodeLabels` / `showEdgeLabels`, `N` / `L` keys, `Node Labels (N)` / `Edge Labels (L)` toolbar buttons, `createEntityLabelTexture` + `labelTextureCache`).
- **Selective Tier Toggles, Plane/Grouping Visibility, Cloud Shapes & Auto-Bounded Thickness implemented:**
  - `src/layout/plateTreeLayout.ts` & `src/index.ts`: Added `PlaneShape` (`"rectangular" | "lenticular"`), `CloudLayoutMode` (`"grid" | "force" | "gravity"`), `PlaneThicknessBounds`, `computePlaneThicknessBounds(doc, plateSpacingY?)` (`max <= floor(plateSpacingY * 0.65)`), deterministic `"force"` and `"gravity"` cluster packing, `"lenticular"` elliptical envelope + `sqrt(1 - r^2)` vertical lens tapering, and `planeThickness` node Y-offsets.
  - `src/scene/rendererAdapter.ts` & `src/ui/useVisualizerStore.ts`: Added `showPlanes` (`P`), `showGroupings` (`G`), `SHOW_ALL_TIERS` (`Shift+0` / `)`), `SET_PLANE_SHAPE`, `SET_LAYOUT_MODE`, and `SET_PLANE_THICKNESS`.
  - `src/scene/OntologySceneRenderer.ts`: Added lenticular oblate-spheroid + elliptical ring plates, elliptical subgraph pads, `baseOffsetY` & thickness-aware `BoxGeometry`, `showPlanes`/`showGroupings` visibility & raycast plate guard, and fixed `sampleEdgeGeometry` cross-tier endpoints (`c0.y + srcDeltaY`, `c3.y + dstDeltaY`) so edges stay attached across flips.
  - `src/ui/VisualizerShell.tsx`: Added `T1`–`T4` + `All`, `Planes (P)` + `Groupings (G)`, `Rect` + `Lenticular`, `Grid` + `Force` + `Gravity`, and `Thickness` bounded range slider (`data-testid="plane-thickness-slider"`).
- **Full Verification:** `bash scripts/verify.sh` → `PASS 16/16 10s`; `pnpm run build` → clean (`dist/assets/index-BpXnRBMj.js` `1,000.09 kB`, built in `225ms`); live dev server `http://localhost:5173/` → `DEV_HTTP=200`.

## User Decisions & Constraints (verbatim intent)
- Hospitality stack is default, while any BFO / Middle-Tier / Domain ontology and linked Knowledge Graphs can be loaded/swapped.
- Backdrops: outer space = pure black with tiny distant pinpoint stars; blue sky = atmospheric blue with distant wispy white clouds.
- Node labels (`N`) and edge labels (`L`) visible by default and toggleable.
- Tier visibility (`T1`–`T4` + `All`, `Shift+1..4` / `Shift+0`), plane (`P`) and grouping (`G`) visibility, cloud shape (`Rect` / `Lenticular`), cluster layout (`Grid` / `Force` / `Gravity`), and auto-bounded plane thickness slider.
- Editor UI is intentionally stubbed (`src/ui/EditorStubPanel.tsx`) pending sign-off on the Editor Research Spike (`docs/research/editor-spike.md` §8) and ADR 0002 (`docs/adr/0002-editor-architecture.md`) before implementation.
- Never modify `spec/`; keep repo paths relative; run `scripts/verify.sh` locally before pushing.

## Pitfalls & Gotchas (do not reintroduce)
- `gh` CLI multi-account: `nonont1010` is currently the active global `gh` account, while private remote `bsommers/ontology-graph-visualizer` belongs to `bsommers`. Push without changing global auth via `GH_TOKEN="$(gh auth token --user bsommers)" git push origin main`.
- `typescript` pinned to `5.9.3` (`typescript-eslint@8.74.0` requires `< 6.1.0`).
- `@types/node` is not installed; Node-only test helpers (e.g., `tests/integration/brand-assets.test.ts`) use typed dynamic `import("node:fs")`.
- Use `lumagrid/transforms` (not full `lumagrid`) in Node tests due to optional peer deps.
- Unshifted `1`–`5` remain camera presets (`isometric`, `top-plate`, `side-tree`, `roots-up`, `crown-up`), while `Shift+1..4` / `!@#$` toggle tiers and `Shift+0` / `)` shows all tiers.

## Working Tree & Background Processes
- Clean working tree synced to `origin/main` (Editor Research Spike + ADR 0002 + toggleable 3D labels, selective tier toggles, plane/grouping visibility, cloud shapes, and bounded thickness).
- No background servers or daemons running (previous Vite dev server stopped on server restart; restart with `pnpm run dev` when needed).

## Next steps (exact commands, in order)
1. `bash scripts/verify.sh --quick` (confirm green baseline)
2. Review/commit the new label/tier/plane/cloud/thickness features + Editor Research Spike docs (`docs/research/editor-spike.md` §8 & `docs/adr/0002-editor-architecture.md`).
3. Confirm sign-off on the 6 open choices in `docs/research/editor-spike.md` §8, accept ADR 0002, and begin Phase 1 editor implementation (`src/model/editorCommands.ts`, `src/model/editorHistory.ts`, `src/ui/EditorPanel.tsx`, Click-to-Link pick mode).
