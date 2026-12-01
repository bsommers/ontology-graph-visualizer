---
status: COMPLETE — Phases 1–3 verified (PASS 21/21, clean Vite build, live Chrome WebGL UAT) and committed on main
next: `bash scripts/verify.sh --quick`
---

# Checkpoint — Ontology Graph Visualizer — 2026-11-30

**Status:** COMPLETE — Phases 1, 2, & 3 of the interactive ontology & graph editor verified (`PASS 21/21 17s`, clean production build, headless Chrome SwiftShader WebGL UAT passed with 0 errors) and committed to `main`  
**Branch / Sync:** `main` (pushed to `origin/main` / `bsommers/ontology-graph-visualizer`)

## Done (with evidence)
- **Phase 1 & Phase 2 (`82dbdea`, `0cb358b`):**
  - Interactive 4-tier CRUD commands & bounded immutable Undo/Redo history (`src/model/editorCommands.ts`, `src/model/editorHistory.ts`), `EditorPanel.tsx`, Click-to-Link viewport pick mode, upper-tier T1–T2 lock toggle, delete impact preview, Turtle/Stack I/O round-trip hardening (`src/ingest/stackIo.ts`, `src/ingest/turtleLoader.ts`), and inline `Source` editor tab.
- **Phase 3 — XZ-Only Plate-Constrained 3D Node Dragging:**
  - `src/model/stackComposer.ts`, `src/model/editorCommands.ts`, & `src/ingest/stackIo.ts`: Added `NodeOffsetXZ` / `manualOffsets` on `OntologyStackState`, pruned offsets on `deleteNode`/`deleteSubgraph`, and validated/serialized `manualOffsets` in `saveStackToJson` / `loadStackFromString`.
  - `src/layout/plateTreeLayout.ts`: Added `manualOffsets` to `LayoutConfig` and exported `routeEdgeBezier`, shifting XZ post-thickness while preserving tier plate elevation/thickness Y and updating routed edges & bounds.
  - `src/scene/rendererAdapter.ts` & `src/scene/OntologySceneRenderer.ts`: Added `PointerToolMode` (`"orbit" | "move-xz"`), `setPointerToolMode`, `getNodeWorldPosition`, horizontal-plane ray projection (`THREE.Plane`), zero-allocation in-place `InstancedMesh` + incident edge updates with `computeBoundingBox()`/`computeBoundingSphere()`, dynamic `getActiveWorldBounds()` XZ updates, click selection under `<4 px`, empty-space orbit fallback, and `pointercancel` revert.
  - `src/ui/useVisualizerStore.ts`, `src/ui/VisualizerShell.tsx`, `src/ui/EditorPanel.tsx`, & `src/index.ts`: Added `"move-xz"` mode, `SET_EDITOR_MODE`, `COMMIT_NODE_OFFSET`, `RESET_NODE_OFFSETS` (Undo/Redo + `Escape` exit), toolbar/editor controls (`toggle-move-xz-mode`, `editor-toggle-move-xz`, `move-xz-banner`, reset buttons), and locked root container height (`height: "100vh"`, independent scrollable sidebars) so node selection never jumps the 3D viewport vertically.
- **Verification:**
  - **Live Chrome WebGL UAT (against `vite` at `127.0.0.1:4179` before server shutdown):** Verified zero canvas height shift on node selection (`Check-In #8841`), 10-step XZ drag activating `Reset XZ (1)` / `Reset Positions` / `Undo (1)`, Crown ↔ Roots flip (`f`), `"manualOffsets"` in `Source` `stack-json`, Undo/Redo, `Reset XZ`, and `Escape` exit (`0` console errors, `0` page errors).
  - **`bash scripts/verify.sh && pnpm run build` (after final code edit):** `PASS 21/21 17s` (0 TypeScript errors, 0 ESLint warnings) and clean `vite build` (`dist/assets/index-BbrOStNe.js 1,070.91 kB`, built in `216ms`).

## Signed-Off Decisions & Constraints (verbatim intent)
1. **Turtle Metadata Export:** Strict standard RDF/OWL/SHACL by default + opt-in `"Include OGV tier/graph metadata"` toggle (`ogv:tier`, `ogv:graphId`, `ogv:nodeKind`) + UI lossiness banner.
2. **Tier 1–2 Guardrails:** Gate Tier 1–2 edits behind `"Unlock Upper Tiers (T1–T2)"` (default `false`); default new-node creation to Tier 3–4 (Tier 4 default).
3. **Node Deletion Policy:** Lightweight inline confirmation showing `previewDeleteNodeImpact` edge count (`"Delete <label> + K incident edge(s)?"`) before cascade when `K > 0`.
4. **`StackManagerPanel` Forms:** Kept in `Stack & KGs`, wired into shared `EditorHistoryState` Undo/Redo stack.
5. **Phase 3 Scope:** XZ-only plate-constrained 3D node dragging authorized, implemented, and verified (`manualOffsets` + `"move-xz"` pointer tool mode).
6. **Draft/History Persistence:** In-memory `VisualizerState` only (survives tab switches and `webglcontextlost`; clears on browser refresh; no `localStorage`).

## Pitfalls & Gotchas (do not reintroduce)
- Keep `SELF_LOOP_EDGE` / `DUPLICATE_TRIPLE_EDGE` in `collectSceneWarnings(doc)` rather than `validateSceneDocument` so `tests/security/model-bounds.test.ts` stays valid.
- React 19 ESLint rule `react-hooks/set-state-in-effect` is active under `eslint . --max-warnings 0`; keep effects free of `setState`.
- During `applyVerticalThickness`, per-node thickness offset `dy` is relative to `plate.y` (invariant under `tier4-crown` <-> `tier4-roots` flips); `manualOffsets` preserves `position.y` unchanged.
- `gh` CLI multi-account: push private remote `bsommers/ontology-graph-visualizer` via `GH_TOKEN="$(gh auth token --user bsommers)" git push origin main`.

## Working Tree & Background Processes
- Clean after Phase 3 commit & push; no background servers or daemons running.

## Next steps (exact commands, in order)
1. `bash scripts/verify.sh --quick` (confirm green baseline in fresh session)
2. Optionally proceed to **Phase 4** polish (`scripts/export-ir.ts` stack-bundle support, architecture diagram refresh for Phases 2–3, Three.js dynamic chunk splitting) if desired.
