---
status: IN PROGRESS — Phase 1 committed (82dbdea); Phase 2 (Turtle/Stack round-trip hardening & inline Source editor) complete and verified (PASS 21/21, clean build); uncommitted in working tree
next: `bash scripts/verify.sh --quick`
---

# Checkpoint — Ontology Graph Visualizer — 2026-11-28

**Status:** IN PROGRESS — Phase 1 committed (`82dbdea`); Phase 2 complete and verified (`PASS 21/21`, clean Vite production build), uncommitted in working tree  
**Branch / Sync:** `main` (`82dbdea`, 1 commit ahead of `origin/main`, unpushed; Phase 2 edits uncommitted in working tree)

## Done (with evidence)
- **Doc Sync & Phase 1 Commit (`82dbdea`):**
  - Replaced stale `EditorStubPanel.tsx` references across [docs/architecture.md](docs/architecture.md), [docs/diagrams/architecture.mmd](docs/diagrams/architecture.mmd), [docs/diagrams/architecture.drawio](docs/diagrams/architecture.drawio), and [docs/diagrams/renderer_and_ui_lifecycle.drawio](docs/diagrams/renderer_and_ui_lifecycle.drawio).
  - Verified (`bash scripts/verify.sh --quick` -> `PASS 20/20 33s`) and committed locally as `82dbdea` (`feat(editor): implement Phase 1 interactive 4-tier ontology editor`).
- **Phase 2 Ingest & Round-Trip Hardening (`src/ingest/`, `src/index.ts`):**
  - `src/ingest/loader.ts`: Added optional `maxBlankNodeDepth?: number` to `IngestLimits`.
  - `src/ingest/turtleLoader.ts`: Exported `OGV_NAMESPACE` and `DEFAULT_MAX_BLANK_NODE_DEPTH` (`8`); added bounded `[ ... ]` anonymous blank-node property list tokenization and recursive parsing (depth-capped via `maxBlankNodeDepth` and `IngestLimits.maxNodes`/`maxEdges`); flattened SHACL `sh:property [ ... ]` and OWL `owl:Restriction` blank nodes into `node.constraints`; honored `ogv:tier`, `ogv:graphId`, `ogv:nodeKind` on import without leaking into `node.properties` while preserving `NODE_GRAPH_TIER_MISMATCH` checks.
  - `src/ingest/stackIo.ts`: Fixed `formatNodeAsTurtle` to resolve `edge.target` prefix from target node tier (`nodeTierMap`), preserved `_:id` blank nodes in `toTurtleQName` without emitting invalid `@prefix _:`, added opt-in `DumpStackOptions` (`includeOgvMetadata?: boolean`, default `false`) for Turtle export, and enforced `maxNodes`/`maxEdges` before `composeStack` in `loadStackFromString`.
  - `src/index.ts`: Re-exported `DumpStackOptions`, `DEFAULT_MAX_BLANK_NODE_DEPTH`, `OGV_NAMESPACE`, `parseTurtleSubset`, and `turtleLoader`.
- **Phase 2 Store & Inline Source Editor (`src/ui/`):**
  - `src/ui/useVisualizerStore.ts`: Added in-memory `editorDraft` (`EditorSourceDraft`) plus `UPDATE_SOURCE_DRAFT`, `COMMIT_SOURCE_DRAFT`, and `DISCARD_SOURCE_DRAFT` (survives tab switches and `SET_CONTEXT_LOST`, zero `localStorage`, integrated with `Undo`/`Redo`).
  - `src/ui/EditorPanel.tsx` & `src/ui/VisualizerShell.tsx`: Added 3rd `Source` sub-tab (`stack-json` | `scene-ir` | `turtle`) with synchronized line-number gutter, opt-in `"Include OGV tier/graph metadata"` toggle, explicit `turtle-lossiness-banner`, debounced `~200 ms` live validation against `DEFAULT_INGEST_LIMITS`, UTF-8 byte/node/edge budget meter, clickable diagnostics focusing the source range, and `"Apply to Scene"` / `"Revert"`.
- **Verification (`bash scripts/verify.sh && pnpm run build` after final edit):**
  - `bash scripts/verify.sh` -> `PASS 21/21 13s` (including new `tests/unit/turtle-roundtrip.test.ts`, plus expanded `tests/security/ingest-bounds.test.ts`, `tests/integration/ingest-pipeline.test.ts`, and `tests/integration/editor-ui.test.tsx`; zero TypeScript/ESLint warnings).
  - `pnpm run build` -> clean (`tsc --noEmit && vite build`, `dist/assets/index-BHmD6CKN.js` `1,062.08 kB`, built in `209ms`).

## Signed-Off Decisions & Constraints (verbatim intent)
1. **Turtle Metadata Export:** Strict standard RDF/OWL/SHACL by default + opt-in `"Include OGV tier/graph metadata"` toggle (`ogv:tier`, `ogv:graphId`, `ogv:nodeKind`) + UI lossiness banner.
2. **Tier 1–2 Guardrails:** Gate Tier 1–2 edits behind `"Unlock Upper Tiers (T1–T2)"` (default `false`); default new-node creation to Tier 3–4 (Tier 4 default).
3. **Node Deletion Policy:** Lightweight inline confirmation showing `previewDeleteNodeImpact` edge count (`"Delete <label> + K incident edge(s)?"`) before cascade when `K > 0`.
4. **`StackManagerPanel` Forms:** Kept in `Stack & KGs`, wired into shared `EditorHistoryState` Undo/Redo stack.
5. **Phase 3 Scope:** XZ-only plate-constrained 3D node dragging deferred behind Phase 1–2 sign-off.
6. **Draft/History Persistence:** In-memory `VisualizerState` only (survives tab switches and `webglcontextlost`; clears on browser refresh; no `localStorage`).

## Pitfalls & Gotchas (do not reintroduce)
- Keep `SELF_LOOP_EDGE` / `DUPLICATE_TRIPLE_EDGE` in `collectSceneWarnings(doc)` rather than `validateSceneDocument` so `tests/security/model-bounds.test.ts` stays valid.
- React 19 ESLint rule `react-hooks/set-state-in-effect` is active under `eslint . --max-warnings 0`; derive state overrides during render and run debounced source validation from event handlers only.
- `createKnowledgeGraph` always targets Tier 4 (`CreateKnowledgeGraphInput` does not accept `tier`).
- `gh` CLI multi-account: push private remote `bsommers/ontology-graph-visualizer` only if asked via `GH_TOKEN="$(gh auth token --user bsommers)" git push origin main`.

## Working Tree & Background Processes
- Modified (`M`): `src/index.ts`, `src/ingest/loader.ts`, `src/ingest/stackIo.ts`, `src/ingest/turtleLoader.ts`, `src/ui/EditorPanel.tsx`, `src/ui/VisualizerShell.tsx`, `src/ui/useVisualizerStore.ts`, `tests/integration/editor-ui.test.tsx`, `tests/integration/ingest-pipeline.test.ts`, `tests/security/ingest-bounds.test.ts`, `docs/CHECKPOINT.md`.
- Untracked (`??`): `tests/unit/turtle-roundtrip.test.ts`.
- Unpushed local commit on `main`: `82dbdea`.
- No background servers or daemons running.

## Next steps (exact commands, in order)
1. `bash scripts/verify.sh --quick` (confirm green baseline in fresh session)
2. Commit Phase 2 changes locally (`git add -A && git commit -m "feat(editor): complete Phase 2 round-trip hardening and inline Source editor"`)
3. Optionally inspect UI interactively with `pnpm run dev`, and confirm sign-off before starting **Phase 3** (XZ-only plate-constrained 3D node dragging in `OntologySceneRenderer.ts` / `plateTreeLayout.ts` per [docs/adr/0002-editor-architecture.md](docs/adr/0002-editor-architecture.md)).
