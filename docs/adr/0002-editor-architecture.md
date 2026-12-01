# ADR 0002: Interactive Ontology & Graph Editor Architecture

- **Status:** Accepted
- **Date:** 2026-11-28

## Decision

Extend `ontology-graph-visualizer` with a phased, pure-command interactive ontology and graph editor (companion to [ADR 0001](./0001-toolchain-and-architecture.md) and the editor architecture spike in [../research/editor-spike.md](../research/editor-spike.md)) built around four architectural decisions:

1. **Pure Transactional Command Core & Bounded Immutable History:**
   - Centralize all editor mutations (node/edge/module CRUD, axiom/constraint/property updates, rename/re-target, bulk/source apply) in pure, Node-compatible `src/model/editorCommands.ts` functions returning unified `StackMutationResult` (`ok`, `stack`, `issues: ValidationIssue[]`), reusing `StackMutationResult` / `composeStack` / `validateSceneDocument` invariants from `src/model/stackComposer.ts` and `src/model/ontologyGraph.ts`.
   - Implement undo/redo in pure, Node-compatible `src/model/editorHistory.ts` as a bounded immutable `OntologyStackState` snapshot stack (`maxDepth = 100`) paired with an active selection snapshot, rather than inverse-patch generators or an event-sourced command log.
2. **Phased Hybrid Interaction Model:**
   - **Phase 1 (Structured Inspector + Click-to-Link):** Replace `src/ui/EditorStubPanel.tsx` with `src/ui/EditorPanel.tsx` inside the existing `310px` left `"editor"` tab (`src/ui/VisualizerShell.tsx`), providing form/inspector CRUD for classes, properties, SHACL shapes, instances, edges, and tier modules, plus a stateful viewport **Click-to-Link** pick mode (selecting source/target nodes directly in the 3D scene).
   - **Phase 2 (Inline Source Editor):** Add a split/tabbed inline source editor supporting `"stack-1.0.0"` JSON and bounded Turtle (`.ttl`) with live validation diagnostics, synchronized with the active `OntologyStackState`.
   - **Phase 3 (Optional Plate-Constrained 3D Dragging):** Optionally add **XZ-only** (horizontal plate-plane) node dragging backed by persisted `manualOffsets` in layout/stack state and in-place `THREE.InstancedMesh` / `EdgeRenderEntry` updates in `src/scene/OntologySceneRenderer.ts`—preserving the 4-tier vertical plate elevation invariant (`Y` locked to tier plate + plate offset).
3. **Canonical Lossless Format & Hardened Turtle Subset:**
   - Designate `"stack-1.0.0"` JSON (`src/ingest/stackIo.ts`) as the **canonical lossless authoring representation** (preserving all 4-tier modules, `graphs`, `nodes`, `edges`, `crossLayerLinks`, `properties`, `constraints`, and optional `manualOffsets`).
   - Support Turtle (`.ttl`) editing as an explicitly bounded RDF subset with targeted hardening:
     - Fix target-prefix assignment in `formatNodeAsTurtle` (`src/ingest/stackIo.ts` lines 197–198, avoiding hardcoding `defaultPrefix` across cross-module/cross-tier targets).
     - Add bounded `[ ... ]` anonymous blank-node property list support for SHACL/OWL patterns in `src/ingest/turtleLoader.ts`.
     - Enforce `maxNodes` / `maxEdges` (via `DEFAULT_INGEST_LIMITS` / `IngestLimits`) consistently across all `loadStackFromString` paths (`src/ingest/stackIo.ts`).
     - Surface an explicit lossiness warning banner in the UI whenever authoring or exporting via Turtle instead of `"stack-1.0.0"` JSON.
4. **Zero New Runtime Dependencies for Phases 1–2:**
   - Build Phase 1 and Phase 2 editor UI exclusively with React (`19.3.1`), `lumagrid` (`WidgetContainer`, `useTheme`), and a native `<textarea>` paired with a diagnostic gutter for inline source editing.
   - Fix the keyboard shortcut guard in `src/ui/VisualizerShell.tsx` (around line 335) to check `target.isContentEditable` alongside `INPUT`, `TEXTAREA`, and `SELECT` so typing in editable surfaces never triggers camera/theme/flip hotkeys.

## Rationale

1. **Testability & Invariant Safety:** Keeping `src/model/editorCommands.ts` and `src/model/editorHistory.ts` free of DOM/WebGL imports preserves ADR 0001's pure-logic boundary, allowing Vitest to verify transactional rollback, cross-tier link validation, and undo/redo history in Node in milliseconds.
2. **Bounded Snapshots Over Inverse Patches:** With `DEFAULT_INGEST_LIMITS` bounding stack size, storing up to `100` immutable `OntologyStackState` snapshots avoids brittle inverse-patch edge cases on cascading node deletions, edge pruning, and module normalization (`normalizeModuleForTier`), while keeping memory bounded and undo/redo deterministic.
3. **Preserving the 4-Tier Plate Architecture:** Constraining Phase 1–2 interactions to structured forms, Click-to-Link picking, and source editing—and restricting optional Phase 3 dragging to the XZ plane—protects the deterministic vertical plate elevations (`computePlateElevations`) and prevents `OntologySceneRenderer.ts` pointer-capture conflicts, raycast ambiguity against `InstancedMesh` batches, and full GPU geometry rebuilds on every pointer move.
4. **Honest Round-Trip Semantics:** Treating `"stack-1.0.0"` JSON as lossless while documenting and warning on Turtle subset lossiness prevents silent metadata drops (e.g., tier/module boundaries or typed properties) from corrupting stacks during source edits.

## Strongest Rejected Alternatives

- **Unconstrained 3D Gizmo (`TransformControls`) on All Axes:** Rejected because free Y-axis translation breaks the 4-tier horizontal plate elevation invariant, introduces pointer-capture conflicts with `CameraController` orbit/pan gestures, and triggers expensive `InstancedMesh` / `EdgeRenderEntry` GPU rebuilds if unthrottled.
- **Inverse-Patch or Event-Sourced Command Log:** Rejected in favor of bounded immutable `OntologyStackState` snapshots (`maxDepth = 100`) because cascading deletes (removing a node and its intra-graph/cross-layer edges) and bulk source replacements make inverse patches error-prone relative to immutable structural sharing.
- **Full Arbitrary RDF/Turtle as Canonical Authoring Format:** Rejected because the visualizer's 4-tier module partitioning (`tier1Foundation`, `tier2Middle`, `tier3Domains`, `tier4Graphs`), `crossLayerLinks`, and UI layout hints do not round-trip natively through arbitrary Turtle graphs without custom annotations.
- **Immediate CodeMirror 6 / N3.js Bundle Adoption:** Rejected for Phases 1–2 to keep bundle weight, dependency surface, and maintenance minimal while validating core authoring workflows with native `<textarea>` + diagnostic gutter and hardened `src/ingest/turtleLoader.ts`.

## Deferred Optional Dependencies

No new runtime dependencies are added for Phases 1–2:

- **CodeMirror 6 (`@codemirror/state`, `@codemirror/view`, `@codemirror/lang-json`):** Deferred until Phase 2+ if inline source authoring requires syntax-highlighted Turtle/JSON editing, structural folding, or inline range markers beyond a native `<textarea>` + diagnostic gutter.
- **`n3` (`N3.js`):** Deferred unless users require full W3C Turtle/TriG/N-Quads spec compliance (arbitrary collections, nested blank-node graphs, full prefix/base resolution) beyond the hardened bounded subset in `src/ingest/turtleLoader.ts`.
- **Three.js `TransformControls` (or custom 3D drag gizmo):** Deferred until Phase 3, and only for constrained XZ plate-plane translation backed by persisted `manualOffsets` and in-place GPU buffer updates.

## Scope Boundary

This ADR governs interactive client-side authoring, validation, undo/redo, and local stack serialization within `ontology-graph-visualizer` (`src/model/`, `src/ingest/`, `src/layout/`, `src/scene/`, `src/ui/`). Consistent with [ADR 0001](./0001-toolchain-and-architecture.md), remote persistence, collaborative multi-user CRDT sync, SPARQL Update (`SPARQL 1.1 Update`) endpoints, and the FastAPI/Fuseki backend described in `spec/` remain out of scope; files under `spec/` remain read-only.

## Signed-Off Product Decisions

1. **Turtle Metadata Export (Phase 2):** Strict standard RDF/OWL/SHACL by default + opt-in `"Include OGV tier/graph metadata"` toggle (`ogv:tier`, `ogv:graphId`, `ogv:nodeKind`) + UI lossiness banner.
2. **Tier 1–2 Guardrails:** Gate Tier 1–2 (`BFO` / `Middle`) node/subgraph mutations behind an explicit `"Unlock Upper Tiers (T1–T2)"` toggle (`unlockUpperTiers`, default `false`); default new-node creation to Tier 3–4 (Tier 4 default).
3. **Node Deletion Policy:** Show lightweight inline confirmation with `previewDeleteNodeImpact` edge count (`"Delete <label> + K incident edge(s)?"`) before cascading when `K > 0`.
4. **`StackManagerPanel` Consolidation:** Keep `"Create KG"`, `"Add Node"`, and `"Link Nodes"` forms in `Stack & KGs`, wired through `editorCommands` and the shared `EditorHistoryState` Undo/Redo stack.
5. **Phase 3 Scope:** XZ-only plate-constrained 3D node dragging was initially deferred behind Phase 1–2 sign-off and was subsequently authorized and implemented after Phase 1–2 verification (`manualOffsets` + `move-xz` pointer tool mode).
6. **Persistent Draft Storage:** In-memory `VisualizerState` only (survives tab switches and `webglcontextlost`; clears on browser refresh; zero `localStorage` usage).
