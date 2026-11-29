---
status: IN PROGRESS — Phase 1 Editor (ADR 0002 Accepted, Commands, History, EditorPanel & Click-to-Link) complete; Phase 2 (Turtle/JSON hardening & Source Editor) next
next: `bash scripts/verify.sh --quick`
---

# Checkpoint — Ontology Graph Visualizer — 2026-11-28

**Status:** IN PROGRESS — Phase 1 Editor complete (`PASS 20/20`, clean build); Phase 2 (Turtle/JSON round-trip hardening & inline Source Editor) next  
**Branch / Sync:** `main` (uncommitted Phase 1 changes ready for review/commit on top of `de93eaa`)

## Done (with evidence)
- **ADR 0002 & Research Spike Signed Off:**
  - [docs/adr/0002-editor-architecture.md](docs/adr/0002-editor-architecture.md) updated to `Accepted` with all 6 signed-off product decisions recorded.
  - [docs/research/editor-spike.md](docs/research/editor-spike.md) updated to `Signed Off (Accepted via ADR 0002)` with §8 items resolved.
- **Model Validation Tightening & Editor Core (`src/model/`):**
  - `src/model/ontologyGraph.ts`: Added `NODE_GRAPH_TIER_MISMATCH` error check in `validateSceneDocument`, extended `ValidationErrorCode`/`ValidationIssue` (`severity?: "error" | "warning"`), and added `collectSceneWarnings(doc)` (`SELF_LOOP_EDGE`, `DUPLICATE_TRIPLE_EDGE`) without breaking `validateSceneDocument` error contracts.
  - `src/model/stackComposer.ts`: Added optional `issues?: readonly ValidationIssue[]` on failure in `StackMutationResult` and exported `slugifyId` / `makeUniqueId`.
  - `src/model/editorCommands.ts`: Implemented pure transactional 4-tier CRUD (`createNode`, `updateNode` with tier/graph migration & edge reclassification, `deleteNode` cascade vs `reject-if-referenced`, `previewDeleteNodeImpact`, `createEdge`, `updateEdge`, `deleteEdge`, `setNodeProperty`/`removeNodeProperty`, `setNodeConstraints`, `setEdgeMetadata`/`removeEdgeMetadata`, `updateStackMeta`, `updateModuleMeta`, `createSubgraph`, `updateSubgraph`, `deleteSubgraph`, `previewDeleteSubgraphImpact`, `applyEditorOp`, `applyTransaction`) with `allowUpperTierMutations` guardrails and `ModelLimits` pre-checks.
  - `src/model/editorHistory.ts`: Implemented bounded immutable `EditorHistoryState` (`maxDepth = 100`, `500 ms` `coalesceKey` coalescing, `breakHistoryCoalesce`, `undoHistory`, `redoHistory`, `canUndo`, `canRedo`).
  - `src/index.ts`: Re-exported `collectSceneWarnings` plus all `editorCommands` and `editorHistory` contracts.
- **Store, Keyboard & Editor UI (`src/ui/`):**
  - `src/ui/useVisualizerStore.ts`: Added shared `history`, `editorMode` (`"select" | "pick-link-target"`), `linkOriginNodeId`, `linkPredicateDraft`, `unlockUpperTiers` (default `false`), `validationWarnings`, `APPLY_EDITOR_OP`/`APPLY_EDITOR_TRANSACTION`/`UNDO`/`REDO`/`VIEWPORT_CLICK_NODE`/`START_LINK_PICK`/`COMPLETE_LINK_PICK`/`CANCEL_LINK_PICK`, wired `StackManagerPanel` actions into shared Undo/Redo history, and added `Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z`, `Ctrl+Y`, and pick-cancelling `Escape` bindings.
  - `src/ui/EditorPanel.tsx` (replacing removed `src/ui/EditorStubPanel.tsx`): Built `Node / Edge` + `Axioms / SHACL` editor with `Undo`/`Redo`, `"Unlock Upper Tiers (T1–T2)"` toggle, inline delete-impact confirmation, property/constraint/edge-metadata CRUD, Click-to-Link trigger, and diagnostics list using React 19 state derivation (zero `set-state-in-effect` warnings).
  - `src/ui/NodeInspectorPanel.tsx` & `src/ui/VisualizerShell.tsx`: Added `"Edit"` button in Inspector, toolbar `Undo`/`Redo` buttons, floating `link-pick-banner`, `isContentEditable` keyguard, and `VIEWPORT_CLICK_NODE` wiring.
- **Verification (`bash scripts/verify.sh && pnpm run build`):**
  - `bash scripts/verify.sh` → `PASS 20/20 13s` (new/updated suites: `unit:graph-model`, `unit:editor-commands`, `unit:editor-history`, `security:model-bounds`, `integration:inspector-ui`, `integration:editor-ui`, `perf:editor-budget`, `system:visualizer-e2e`).
  - `pnpm run build` → clean (`dist/assets/index-DdrT4sJH.js` `1,048.42 kB`, built in `227ms`).

## Signed-Off Decisions & Constraints (verbatim intent)
1. **Turtle Metadata Export (Phase 2):** Strict standard RDF/OWL/SHACL by default + opt-in `"Include OGV tier/graph metadata"` toggle (`ogv:tier`, `ogv:graphId`, `ogv:nodeKind`) + UI lossiness banner.
2. **Tier 1–2 Guardrails:** Gate Tier 1–2 edits behind `"Unlock Upper Tiers (T1–T2)"` (default `false`); default new-node creation to Tier 3–4 (Tier 4 default).
3. **Node Deletion Policy:** Lightweight inline confirmation showing `previewDeleteNodeImpact` edge count (`"Delete <label> + K incident edge(s)?"`) before cascade when `K > 0`.
4. **`StackManagerPanel` Forms:** Kept in `Stack & KGs`, wired into shared `EditorHistoryState` Undo/Redo stack.
5. **Phase 3 Scope:** XZ-only 3D node dragging deferred behind Phase 1–2 sign-off.
6. **Draft/History Persistence:** In-memory `VisualizerState` only (survives tab switches and `webglcontextlost`; clears on browser refresh; no `localStorage`).

## Pitfalls & Gotchas (do not reintroduce)
- Keep `SELF_LOOP_EDGE` / `DUPLICATE_TRIPLE_EDGE` in `collectSceneWarnings(doc)` rather than `validateSceneDocument` so `tests/security/model-bounds.test.ts` stays valid.
- React 19 ESLint rule `react-hooks/set-state-in-effect` is active under `eslint . --max-warnings 0`; derive synchronized draft overrides during render rather than calling `setState` in `useEffect`.
- `gh` CLI multi-account: push private remote `bsommers/ontology-graph-visualizer` via `GH_TOKEN="$(gh auth token --user bsommers)" git push origin main`.

## Working Tree & Background Processes
- Modified/created files for Phase 1 editor in working tree (`src/model/`, `src/ui/`, `src/index.ts`, `docs/`, `tests/`); `src/ui/EditorStubPanel.tsx` deleted.
- No background servers or daemons running.

## Next steps (exact commands, in order)
1. `bash scripts/verify.sh --quick` (confirm green baseline in fresh session)
2. Commit Phase 1 editor changes (if desired) and refresh `docs/` architecture diagram/references mentioning `EditorStubPanel.tsx`.
3. Implement **Phase 2** per [docs/adr/0002-editor-architecture.md](docs/adr/0002-editor-architecture.md) & [docs/research/editor-spike.md](docs/research/editor-spike.md): fix `stackIo.ts` target prefix & blank-node QName bugs, enforce early `maxNodes`/`maxEdges` in `loadStackFromString`, add bounded `[ ... ]` blank-node property lists in `turtleLoader.ts`, add opt-in `ogv:*` metadata toggle + lossiness banner, and add inline `Source` sub-tab to `EditorPanel.tsx`.
