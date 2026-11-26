# Research Spike: Interactive Ontology & Graph Editor Architecture

- **Status:** Draft for Architectural Sign-Off
- **Date:** 2026-11-26
- **Scope:** Authoring & editing subsystem replacing [EditorStubPanel.tsx](src/ui/EditorStubPanel.tsx) across `src/model/`, `src/ingest/`, `src/layout/`, `src/scene/`, and `src/ui/`
- **Reference Baseline:** [AGENTS.md](AGENTS.md), [docs/SPEC.md](docs/SPEC.md), [docs/adr/0001-toolchain-and-architecture.md](docs/adr/0001-toolchain-and-architecture.md)

---

## 1. Executive Summary & Architectural Invariants

### Goal & Recommendation Summary
Upgrade `ontology-graph-visualizer` from a read-mostly 4-tier 3D viewer (with basic Tier 4 KG/node creation in [StackManagerPanel.tsx](src/ui/StackManagerPanel.tsx)) into a full-fidelity, undoable, validation-safe ontology and multi-graph authoring environment without violating GPU lifecycle, determinism, or zero-dependency constraints.

Key architectural decisions recommended in this spike:
1. **Pure Command & History Core (`src/model/`):** Consolidate all graph, subgraph, module, property, constraint, and edge mutations into pure transactional functions (`src/model/editorCommands.ts`) backed by a bounded immutable `OntologyStackState` history stack (`maxDepth = 100`, `src/model/editorHistory.ts`).
2. **Phased Hybrid Authoring Surface:**
   - **Phase 1:** Structured forms in `EditorPanel.tsx` (replacing `EditorStubPanel.tsx`) + stateful **Click-to-Link** viewport pick mode (avoids all 8 pointer/transform hazards in `OntologySceneRenderer.ts`).
   - **Phase 2:** Zero-dependency inline source editor (`<textarea>` + line numbers + diagnostic gutter) supporting `stack-json`, `scene-ir`, and hardened `turtle` round-trips.
   - **Phase 3 (optional):** XZ-only plate-constrained node drag with persisted `manualOffsets` in `LayoutConfig` and in-place `InstancedMesh` / `EdgeRenderEntry` updates.
3. **Draft Isolation:** Separate uncommitted UI/source draft buffers from the last-known-valid committed `OntologyStackState` / `OntologySceneDocument` so live edits never tear down the Three.js scene on transient validation errors or lose user edits during `webglcontextlost`.

### Non-Negotiable Repository Invariants

| Invariant | Source Contract | Editor Design Requirement |
|---|---|---|
| **Unidirectional module graph** | [AGENTS.md](AGENTS.md), [docs/SPEC.md](docs/SPEC.md) (`§5.1`) | `model` -> none; `ingest`/`layout` -> `model`; `scene` -> `model, layout`; `ui` -> `model, ingest, layout, scene, lumagrid`. Editor commands and history live in `src/model/`; serializers/parsers in `src/ingest/`; UI state/forms in `src/ui/`. |
| **Headless Node-compatible core** | [AGENTS.md](AGENTS.md), [docs/adr/0001-toolchain-and-architecture.md](docs/adr/0001-toolchain-and-architecture.md) | `src/model/`, `src/ingest/`, `src/layout/`, and `src/scene/cameraContract.ts` must have zero `window`, `document`, DOM, or WebGL imports so `vitest` (`environment: "node"`) runs all command, history, validation, and layout tests in milliseconds. |
| **Zero speculative runtime dependencies** | [docs/adr/0001-toolchain-and-architecture.md](docs/adr/0001-toolchain-and-architecture.md), [package.json](package.json) | Runtime deps stay pinned to `lumagrid`, `react`, `react-dom`, and `three`. Defer CodeMirror 6, `n3`, `reagraph`, and TanStack. |
| **XSS & untrusted-input safety** | [docs/SPEC.md](docs/SPEC.md) (`§5.4`), [src/ingest/loader.ts](src/ingest/loader.ts#L167-L184) | Render all edited labels, predicates, descriptions, constraints, properties, and URIs strictly as React text nodes (zero `dangerouslySetInnerHTML`). Validate external links via `sanitizeExternalUri()` (`http:`/`https:` only, no control chars). |
| **Horizontal tier-plate elevation invariant** | [docs/SPEC.md](docs/SPEC.md) (`§4.3`), [src/layout/plateTreeLayout.ts](src/layout/plateTreeLayout.ts#L137-L156) | Every tier (`1..4`) occupies a fixed planar `XZ` plate along `Y` (`±1.5s`, `±0.5s` flipped by `tier4-crown` vs `tier4-roots`). Node editing or dragging must **never** arbitrarily translate nodes off their tier plate `Y`. |
| **Read-only `spec/` & clean `output/`** | [AGENTS.md](AGENTS.md), [docs/SPEC.md](docs/SPEC.md) (`§5.7`) | Never mutate `spec/`. Zero-warning gate (`tsc --noEmit` and `eslint . --max-warnings 0`). |

---

## 2. Editing Data Model & Transactional Mutations

### Audit of Current Mutators (`src/model/stackComposer.ts`)
Currently, `src/model/stackComposer.ts` exposes 7 mutators with an inconsistent contract:

| Function | Current Signature / Lines | Return Type | Current Gaps |
|---|---|---|---|
| `createKnowledgeGraph` | [stackComposer.ts](src/model/stackComposer.ts#L394-L440) | `StackMutationResult` | Hardcodes `tier: 4`, `colorToken: "tier-4"`; no Tier 1–3 subgraph creation or rename/edit. |
| `addNodeToKnowledgeGraph` | [stackComposer.ts](src/model/stackComposer.ts#L443-L518) | `StackMutationResult` | Hardcodes `tier: 4` (`L476`); searches only `stack.tier4Graphs` (`L452`); omits `constraints` and `sourceRef`; forces `properties: input.properties ?? {}`. |
| `linkStackNodes` | [stackComposer.ts](src/model/stackComposer.ts#L521-L561) | `StackMutationResult` | Forces `directed: true` (`L551`); omits `metadata`; always pushes into `stack.crossLayerLinks` even for intra-module edges; no self-loop or duplicate `(source, predicate, target)` checks. |
| `swapFoundationModule` | [stackComposer.ts](src/model/stackComposer.ts#L306-L314) | Raw `OntologyStackState` | Silent return; no `StackMutationResult` or dangling-edge preview; no `ValidationIssue[]`. |
| `addOrReplaceTierModule` | [stackComposer.ts](src/model/stackComposer.ts#L317-L367) | Raw `OntologyStackState` | Silent return; no limit check against `DEFAULT_MODEL_LIMITS`. |
| `removeTierModule` | [stackComposer.ts](src/model/stackComposer.ts#L370-L391) | Raw `OntologyStackState` | Leaves stale `crossLayerLinks` in `stack.crossLayerLinks` until `composeStack` (`L273-277`) silently drops them into `prunedEdges`. |
| `unlinkStackEdge` | [stackComposer.ts](src/model/stackComposer.ts#L564-L581) | Raw `OntologyStackState` | Silent no-op if `edgeId` does not exist; no error reporting. |

Additionally, `StackMutationResult` ([stackComposer.ts:63-65](src/model/stackComposer.ts#L63-L65)) only returns `{ ok: false; error: string }`, losing structured `ValidationIssue[]` (`code`, `message`, `entityId`) needed for field-level form highlighting and source-editor diagnostics.

### Proposed `src/model/editorCommands.ts` & Unified Mutation Contract

Introduce `src/model/editorCommands.ts` (and unify `StackMutationResult` in `stackComposer.ts` with optional backwards-compatible `issues` + `warnings` fields):

```ts
export interface StackMutationSuccess {
  readonly ok: true;
  readonly stack: OntologyStackState;
  readonly document: OntologySceneDocument;
  readonly warnings: readonly ValidationIssue[];
  readonly affectedNodeIds: readonly string[];
  readonly affectedEdgeIds: readonly string[];
  readonly removedEdges?: readonly OntologyEdge[];
}

export interface StackMutationFailure {
  readonly ok: false;
  readonly error: string;
  readonly issues: readonly ValidationIssue[];
}

export type EditorMutationResult = StackMutationSuccess | StackMutationFailure;
```

#### Full CRUD Gap Analysis & Proposed Command Surface

| Domain | Operation | Proposed Command / Input | Key Behavior & Edge Cases |
|---|---|---|---|
| **Nodes (Tiers 1–4)** | Create | `createNode(stack, input)` (`tier: 1\|2\|3\|4`, `graphId`, `label`, `kind`, `uri?`, `description?`, `sourceRef?`, `properties?`, `constraints?`, `typeTargetId?`) | Fixes `addNodeToKnowledgeGraph` Tier 4 lock-in. Resolves target module across all 4 tiers (`tier1Foundation`, `tier2Middle`, `tier3Domains`, `tier4Graphs`), enforces `node.tier === graph.tier`, and inserts optional `rdf:type` link. |
| **Nodes (Tiers 1–4)** | Update | `updateNode(stack, nodeId, patch)` | Updates `label`, `kind`, `description`, `uri`, `sourceRef`, `properties`, `constraints`, or moves node to another `graphId`/`tier` (migrating the node between `OntologyLayerModule.nodes` arrays and reclassifying incident module-local edges vs `crossLayerLinks`). |
| **Nodes (Tiers 1–4)** | Delete | `deleteNode(stack, nodeId, policy)` | Supports `policy: "preview" \| "cascade"` (see Dangling-Edge Policy below). Removes incident edges across all modules + `crossLayerLinks`. |
| **Edges** | Create | `createEdge(stack, input)` (`source`, `target`, `predicate`, `label?`, `directed?`, `metadata?`, `id?`) | Fixes `linkStackNodes` hardcoded `directed: true` and dropped `metadata`. Places intra-graph/same-module edges inside the owning `OntologyLayerModule.edges`, and cross-module/cross-tier edges in `stack.crossLayerLinks`. |
| **Edges** | Update | `updateEdge(stack, edgeId, patch)` | Edits `predicate`, `label`, `directed`, `metadata`, `source`, `target`; automatically moves edge between module `edges` and `crossLayerLinks` if endpoints change modules. |
| **Edges** | Delete | `deleteEdge(stack, edgeId)` | Returns structured failure (`EDGE_NOT_FOUND`) if missing rather than silent no-op. |
| **Properties / Constraints / Metadata** | Upsert / Remove | `setNodeProperty`, `removeNodeProperty`, `setNodeConstraints`, `setEdgeMetadata`, `removeEdgeMetadata` | Pure immutable helpers preserving `Record<string, string \| number \| boolean \| readonly string[]>` on nodes and `Record<string, string \| number \| boolean>` on edges. |
| **Subgraphs / Modules / Stack** | Rename / Edit / Delete | `updateStackMeta`, `updateModuleMeta`, `createSubgraph`, `updateSubgraph`, `deleteSubgraph(stack, graphId, policy)` | Enables renaming stack title/id, editing `SubgraphDescriptor` (`label`, `domain`, `colorToken`, `description`), and deleting a single subgraph within a multi-graph module without wiping the whole module. |
| **Atomic Batch** | Multi-op Transaction | `applyTransaction(stack, ops: readonly EditorOp[], options?)` | Executes operations sequentially against a candidate `OntologyStackState`; validates composed document once at commit. If any op or validation fails, rolls back to input `stack` and returns `StackMutationFailure`. |

#### Cascade Delete & Dangling-Edge Preview/Repair Policy
Currently, `removeTierModule` ([stackComposer.ts:370-391](src/model/stackComposer.ts#L370-L391)) filters the module array without pruning `crossLayerLinks`, deferring cleanup to `composeStack` (`L273-277`) which silently moves orphans to `prunedEdges`.

Proposed two-phase deletion contract:
1. **`previewImpact(stack, target)`** (pure query): Returns `{ removedNodes, incidentEdges, impactedSubgraphs }` before mutating state so the UI can show a confirmation badge (`"Deleting Room_204 will remove 6 edges"`).
2. **`"cascade"` vs `"reject-if-referenced"`**:
   - Interactive node/subgraph/module deletion defaults to `"cascade"` after confirmation, explicitly stripping affected `crossLayerLinks` and module `edges` and returning `removedEdges` in `StackMutationSuccess` (preserving exact undo restoration).
   - `"reject-if-referenced"` mode can be passed by strict automated callers to fail with `DANGLING_SOURCE` / `DANGLING_TARGET` instead of cascading.

#### Validation Tightening (`src/model/ontologyGraph.ts`)
Review of `validateSceneDocument` ([ontologyGraph.ts:218-362](src/model/ontologyGraph.ts#L218-L362)) reveals three gaps to tighten:
1. **Tier-Graph Mismatch (`NODE_GRAPH_TIER_MISMATCH`):** Currently `L317-323` checks only that `graphIds.has(node.graphId)`, not that `node.tier === graph.tier`. A node with `tier: 1` and `graphId: "hotel-ops"` (`tier: 4`) passes `validateSceneDocument` silently (`computeSceneLayout` then creates a duplicate Tier-1 bucket for `"hotel-ops"` at [plateTreeLayout.ts:211-228](src/layout/plateTreeLayout.ts#L211-L228)). Add `NODE_GRAPH_TIER_MISMATCH` error when `graph.tier !== node.tier`.
2. **Interactive Limit Pre-checks:** Pre-check `DEFAULT_MODEL_LIMITS` (`maxNodes: 10_000`, `maxEdges: 40_000` at [ontologyGraph.ts:81-84](src/model/ontologyGraph.ts#L81-L84)) before allocating new nodes/edges inside `editorCommands.ts` and inside `composeStack` (or via `validateSceneDocument`).
3. **Warning-Severity Issues:** Extend `ValidationIssue` with `readonly severity?: "error" | "warning"` (default `"error"` so `validation.ok` remains `issues.every(i => i.severity === "warning")` or `errors.length === 0`):
   - `SELF_LOOP_EDGE` (`warning`): when `edge.source === edge.target` (permitted by `plateTreeLayout.ts:419-434`, surfaced as a warning in the editor).
   - `DUPLICATE_TRIPLE_EDGE` (`warning`): when two distinct edges share `(source, predicate, target)` (critical for Turtle export fidelity; see Section 5).

---

## 3. Undo / Redo Architecture

### Trade-Off Matrix

| Criterion | (a) Inverse Command Patches | (b) Bounded Immutable Snapshot Stack (`maxDepth = 100`) | (c) Event-Sourced Command Log |
|---|---|---|---|
| **Code complexity** | High — every mutator (`deleteNode` cascade, `updateNode` tier migration, `swapFoundationModule`, `loadStack`) must maintain an exact inverse patch generator. | **Low** — all state in `OntologyStackState` is already `readonly` and replaced immutably via spread/map/filter. | Medium-High — requires deterministic replay engine + periodic snapshots to bound replay cost. |
| **Correctness under complex mutations** | Fragile — cascade deletes, ID deduplication (`makeUniqueId`), and source-buffer replacements risk inverse-drift bugs. | **Exact** — undo/redo restores bit-identical `OntologyStackState` references (including removed edges and original IDs). | High if all mutations go through pure serializable commands; awkward for whole-document source/file imports. |
| **Memory at `10,000` nodes / `40,000` edges** | Lowest (~1–5 KB per delta). | **Low with structural sharing** (~2–8 MB across 100 edits; see estimate below). | Grows unboundedly unless compacted with snapshots. |
| **Headless testability** | Requires round-trip inversion tests per op. | Trivial pure state-machine tests in Node. | Moderate. |
| **Recommended?** | No (over-engineered for immutable `readonly` stacks). | **Yes — Recommended.** | Future extension only if collaborative CRDT/audit log is needed. |

### Recommended Design: `src/model/editorHistory.ts`

Implement a pure, DOM-free history manager operating on `OntologyStackState`:

```ts
export interface HistoryEntry {
  readonly stack: OntologyStackState;
  readonly label: string;
  readonly timestampMs: number;
  readonly coalesceKey?: string;
}

export interface EditorHistoryState {
  readonly past: readonly HistoryEntry[];     // capped at maxDepth (default: 100)
  readonly present: HistoryEntry;
  readonly future: readonly HistoryEntry[];   // cleared on new committed edit
  readonly maxDepth: number;                  // default: 100
}
```

#### Memory Estimate at Scale (`10,000` nodes / `40,000` edges)
- **Full deep clone (baseline):** 10k `OntologyNode` objects (~300 B each ≈ 3 MB) + 40k `OntologyEdge` objects (~220 B each ≈ 8.8 MB) + JS object overhead ≈ **15–20 MB per snapshot** → `100` deep snapshots would consume **1.5–2.0 GB** (unacceptable).
- **Structural sharing (actual behavior of `stackComposer.ts`):** Notice `OntologyStackState` stores nodes/edges partitioned across `tier1Foundation`, `tier2Middle[]`, `tier3Domains[]`, `tier4Graphs[]`, and `crossLayerLinks[]`. Editing one node creates a new `OntologyNode`, a new `nodes` array for **that one module** (~1 array copy of pointer refs), and a new top-level `OntologyStackState` wrapper; all unchanged `OntologyNode`, `OntologyEdge`, and other module references are shared.
  - At 10k nodes spread across ~10 modules (1k nodes/module), one node edit allocates `1` node + `1` array of 1k pointers (~8 KB) = **~9 KB per history entry** (< **1 MB** for `100` edits).
  - Worst case (all 40k edges in `crossLayerLinks`, editing cross-layer edges 100 times): `100 × 40,000 × 8 B` pointer array = **~32 MB** total, bounded by `maxDepth = 100`.
  - Whole-stack replacements (`loadStack`, source-buffer apply) replace all references once; `100` consecutive full reloads at max limits would still be bounded and garbage-collected past `maxDepth = 100`.

#### Transaction Labels & Rapid-Keystroke Coalescing
- **Labels:** Every `pushHistory` records a human-readable label for UI tooltips (`Undo: Rename "Room_204"`, `Undo: Delete 3 edges`, `Undo: Apply Turtle source`).
- **Coalescing window (`500 ms` + field-focus boundary):**
  - Rapid edits sharing the same `coalesceKey` (e.g., `"node:Room_204:label"`, `"node:Room_204:description"`) within `400–600 ms` (default **`500 ms`**) replace `present` in place while keeping the previous snapshot in `past`, avoiding 20 undo steps for typing one label.
  - Coalescing breaks immediately on: (1) elapsed time `> 500 ms`, (2) different `coalesceKey`, (3) `onBlur` / focus-out commit, or (4) explicit structural action (add/delete node/edge, source apply).
- **Collision-Free Keyboard Bindings:**
  - `Ctrl+Z` / `Cmd+Z` (without `Shift`): Undo (when `past.length > 0`).
  - `Ctrl+Shift+Z` / `Cmd+Shift+Z` / `Ctrl+Y`: Redo (when `future.length > 0`).
  - Note: Inside native `<input>` / `<textarea>`, let browser native text undo handle active typing unless the control is blurred or the user triggers the panel Undo/Redo buttons (or intercept only when `document.activeElement` is not a text input).

---

## 4. 3D Direct Manipulation (Gizmos / Drag-to-Link) vs Form & Graph Panel Editing

### Analysis of All 8 Renderer & Layout Hazards

Inspection of [src/scene/OntologySceneRenderer.ts](src/scene/OntologySceneRenderer.ts) and [src/layout/plateTreeLayout.ts](src/layout/plateTreeLayout.ts) identifies 8 concrete hazards that make naive 3D gizmos or node dragging unsafe without targeted renderer refactoring:

1. **Unconditional camera grab on `pointerdown` ([OntologySceneRenderer.ts:2122-2152](src/scene/OntologySceneRenderer.ts#L2122-L2152)):**
   `pointerdown` immediately assigns `this.activePointer` (`pan`, `tilt`, or `rotate`) and invokes `target.setPointerCapture?.(ptr.pointerId)` (`L2148`) **without** running `pickAtScreenPoint` or any gizmo/handle hit-test first. Adding drag-to-move or drag-to-link requires intercepting `pointerdown` before camera capture.
2. **Hover raycasting suppressed during active pointer ([OntologySceneRenderer.ts:2202-2209](src/scene/OntologySceneRenderer.ts#L2202-L2209)):**
   `pointermove` returns early at `L2199` whenever `this.activePointer` is set, and `L2202` explicitly gates hover picking on `if (!this.activePointer && this.callbacks.onHoverNode)`. Drag-to-link cannot highlight candidate target nodes under the cursor while dragging unless a distinct `"link-drag"` pointer mode runs raycasting during `pointermove`.
3. **Click selection tightly coupled to `"rotate"` `endPointer` ([OntologySceneRenderer.ts:2226-2240](src/scene/OntologySceneRenderer.ts#L2226-L2240)):**
   `endPointer` fires `onSelectNode` only when `allowClick && interaction.button === 0 && interaction.mode === "rotate" && isPointerClick(..., CLICK_DRAG_THRESHOLD_PX)` (`4 px`). Any new pointer interaction mode must carefully avoid triggering spurious `onSelectNode(null)` deselections or double-firing selection on `pointerup`.
4. **Pointer modifiers & `dblclick` already claimed ([OntologySceneRenderer.ts:2118-2135, 2258-2266](src/scene/OntologySceneRenderer.ts#L2118-L2135)):**
   - `Left-drag` = `rotate`
   - `Shift+Left-drag`, `Middle-drag`, `Right-drag` = `pan` (with `contextmenu` prevented at `L2118-2120`)
   - `Alt+Left-drag` = `tilt`
   - `dblclick` (`L2258-2266`) = `focusNode` on node hit, or `applyCameraPreset("isometric")` on miss.
   There are zero unallocated modifier-drag chords left for node dragging without an explicit editor tool mode toggle.
5. **Transform overwrites & horizontal plate elevation invariant ([OntologySceneRenderer.ts:1812-1816, 1875-1901](src/scene/OntologySceneRenderer.ts#L1875-L1901)):**
   - `applyCurrentElevationsToScene()` (`L1812-1816`) overwrites `entry.currentPos.y = entry.basePos.y + deltaY`.
   - `applySelectionStyles()` (`L1875-1901`) recomposes every `InstancedMesh` matrix from `entry.currentPos` on every hover/selection/theme change.
   - Free 3D Y-axis node dragging violates the core 4-tier horizontal plate invariant ([plateTreeLayout.ts:137-156](src/layout/plateTreeLayout.ts#L137-L156)). Only `XZ` offsets on the node's tier plane are semantically valid.
6. **`InstancedMesh` bounding volumes required for picking & culling ([OntologySceneRenderer.ts:1916-1923](src/scene/OntologySceneRenderer.ts#L1916-L1923)):**
   Three.js `InstancedMesh` raycasting (`pickAtScreenPoint`, `L1187`) relies on up-to-date `boundingBox` / `boundingSphere`. Currently `applySelectionStyles` calls `mesh.computeBoundingBox(); mesh.computeBoundingSphere();` (`L1921-1922`). Any future fast-path drag loop that updates `setMatrixAt` directly without calling `applySelectionStyles` will break picking and frustum culling unless it recomputes both bounding volumes.
7. **Static layout bounds in `getActiveWorldBounds()` ([OntologySceneRenderer.ts:1969-2000](src/scene/OntologySceneRenderer.ts#L1969-L2000)):**
   `getActiveWorldBounds()` reads `this.currentLayout.bounds.min/max.{x,z}` directly, ignoring any runtime `entry.currentPos` changes. Camera presets (`Iso`, `Top`, `Side`) would misframe dragged nodes unless `manualOffsets` are fed into `computeSceneLayout` (`plateTreeLayout.ts`) or bounds are recomputed.
8. **Heavy full-rebuild cost & flip cancellation in `setDocument()` ([OntologySceneRenderer.ts:773-820, 1307-1572](src/scene/OntologySceneRenderer.ts#L773-L820)):**
   Every `setDocument()` call executes `stopAnimationLoop()`, sets `this.activeTransition = null` (`L798-799`, snapping/cancelling any in-progress crown↔roots flip), calls `clearSceneObjects()` (`L800`), and rebuilds from scratch:
   - 4 tier plates + `EdgesGeometry` + **4× `768×112` `CanvasTexture`s** (`createPlateLabelTexture`, `L285-336`, `L1372`).
   - All subgraph pad meshes + borders (`L1408-1444`).
   - All `InstancedMesh` geometries/materials by `NodeKind` (`L1461-1509`).
   - Per-edge `BufferGeometry` (`EDGE_SEGMENTS = 20`, 21 vertices) + tubular glow `BufferGeometry` (`GLOW_RADIAL_SEGMENTS = 6`, 126 vertices) (`L63-64, L1514-1571`).
   While `setDocument` is completely fine for discrete form commits (add/edit/delete node/edge), calling it at 60 FPS during a live pointer drag would thrash WebGL buffers and drop frames.

### Recommendation: Phased Hybrid Strategy

| Phase | Interaction Model | Rationale |
|---|---|---|
| **Phase 1 (Core MVP)** | **Structured Form & Inspector Editing + Click-to-Link Pick Mode** | Zero gizmo conflicts. User clicks `"Link from Selected"` in `EditorPanel` (or `NodeInspectorPanel`) -> enters `linkingFromNodeId` state -> next normal node click in 3D viewport (`onSelectNode`) completes the link target (pre-filling the predicate form or committing immediately). Uses existing `pickAtScreenPoint` and `CLICK_DRAG_THRESHOLD_PX`. |
| **Phase 2 (Power Authoring)** | **Inline Source Editor (`stack-json` / `scene-ir` / `turtle`)** | Enables bulk editing, copy-paste of OWL/SHACL blocks, and text-level inspection alongside live validation diagnostics. |
| **Phase 3 (Optional Spatial Polish)** | **XZ-Only Plate-Constrained Node Drag** | Adds an explicit `"Move Nodes"` tool mode (`pointerMode = "move"`), persists `manualOffsets?: Readonly<Record<string, { dx: number; dz: number }>>` in `LayoutConfig` (`plateTreeLayout.ts`), patches `InstancedMesh` + incident `EdgeRenderEntry` buffers in-place during drag, calls `computeBoundingBox()`/`computeBoundingSphere()`, and commits offsets on `pointerup`. |

---

## 5. Turtle (`.ttl`) & JSON-IR Round-Tripping & Source Editor

### Format Fidelity Matrix

| Dimension | `"stack-1.0.0"` JSON (`stackIo.ts`) | `"1.0.0"` Scene-IR JSON (`exportIr.ts` / `loader.ts`) | Turtle `.ttl` (`stackIo.ts` + `turtleLoader.ts`) |
|---|---|---|---|
| **Writer / Reader** | `saveStackToJson` / `loadStackFromString` ([stackIo.ts:206-291](src/ingest/stackIo.ts#L206-L291)) | `serializeSceneDocument` / `parseJsonIr` ([exportIr.ts:57-76](src/ingest/exportIr.ts#L57-L76), [loader.ts:187-290](src/ingest/loader.ts#L187-L290)) | `dumpStack(stack, "turtle")` / `parseTurtleSubset` ([stackIo.ts:133-203, 336-356](src/ingest/stackIo.ts#L133-L203), [turtleLoader.ts:863-1053](src/ingest/turtleLoader.ts#L863-L1053)) |
| **Round-trip fidelity** | **Lossless** for `OntologyStackState` (all 4 tiers, modules, subgraphs, `crossLayerLinks`, `prunedEdges`-cleanable structure). | **Lossless for `OntologySceneDocument`**, **lossy for `OntologyLayerModule` boundaries**: `extractStackFromDocument` ([stackComposer.ts:151-231](src/model/stackComposer.ts#L151-L231)) creates 1 module per `SubgraphDescriptor`, flattening multi-graph modules and module `description`/`id` differences. | **Lossy** (semantic & structural loss; see 6 verified bugs/gaps below). |
| **Bounds enforcement** | Checks `maxPayloadBytes` (`L231-240`), then calls `composeStack(parsed.stack)` **before** `validateSceneDocument(..., { maxNodes, maxEdges })` (`L264-268`). | Checks `maxPayloadBytes` (`L195-201`), then checks `nodes.length > maxNodes` and `edges.length > maxEdges` **before** element scanning (`L237-254`). | Checks `maxPayloadBytes` (`L871-877`), plus early O(1) bailout in `parseStatements` (`L696-711`). |

### Verified Bugs & Gaps in `stackIo.ts` and `turtleLoader.ts`

1. **Target QName prefix bug ([src/ingest/stackIo.ts:197-198](src/ingest/stackIo.ts#L197-L198)):**
   In `formatNodeAsTurtle`, outgoing edges resolve the target QName via:
   ```ts
   const targetPrefix = defaultPrefix;
   const obj = toTurtleQName(edge.target, targetPrefix, usedPrefixes);
   ```
   Because `defaultPrefix` belongs to the **source** node's tier (`bfo`/`cco`/`hosp`/`inst`), any unprefixed Tier-4 node ID linking to a Tier-3 node (or vice versa) with an unprefixed ID is silently emitted under the source's prefix (e.g., `inst:Room_204` instead of `hosp:Room`), corrupting cross-tier edges on re-import.
2. **Unsupported `[ ... ]` blank-node property lists & `( ... )` RDF collections ([src/ingest/turtleLoader.ts:383-385](src/ingest/turtleLoader.ts#L383-L385)):**
   `tokenizeTurtle` immediately throws `Unsupported Turtle construct "${ch}"` on `(`, `)`, `[`, or `]`. This blocks standard SHACL `sh:property [ sh:path ... ; sh:minCount 1 ]` and OWL `rdfs:subClassOf [ a owl:Restriction ; ... ]` blocks that users expect to author in Turtle.
3. **Hardcoded prefix-based tier/graph inference ([src/ingest/turtleLoader.ts:768-835](src/ingest/turtleLoader.ts#L768-L835)):**
   `inferTierAndGraph` routes nodes using hardcoded prefixes (`bfo:`, `cco:`, `shacl:`/`sh:`, `inst:`, `hosp:`, `iot:`, `sec:`) and `IOT_SEC_NAME_RE` (`L100-101`). Custom catalog modules from [src/ingest/ontologyCatalog.ts](src/ingest/ontologyCatalog.ts) (`dolce:`, `prov:`, `sosa:`, `med:`, `scm:`) lose their true tier/graph on `.ttl` round-trip: `dolce:*`, `prov:*`, `sosa:*`, `med:*`, and `scm:*` classes collapse into Tier 3 `hosp-domain` (`L818-827`) or Tier 4 `instance-kg` (`L830-834`).
4. **Edge ID regeneration, metadata/direction loss, & silent parallel-edge deduplication ([src/ingest/turtleLoader.ts:1015-1031](src/ingest/turtleLoader.ts#L1015-L1031)):**
   `parseTurtleSubset` drops `edge.id`, `edge.label`, `edge.directed` (forces `directed: true`), and `edge.metadata`, synthesizing `id = e-<src>-<pred>-<tgt>` and skipping any subsequent edge with the same `${source}\0${predicate}\0${target}` key (`L1015-1019`).
5. **Blank-node export hazard & dropped fields ([src/ingest/stackIo.ts:102-131, 149-161](src/ingest/stackIo.ts#L102-L131)):**
   - If a node ID is a Turtle blank node `_:b1`, `toTurtleQName` (`L112-122`) sees `colonIdx === 1`, treats `"_"` as a prefix name, and emits `@prefix _: <https://example.org/ontology/_#> .` — invalid/corrupted Turtle prefixing. Other special characters are rewritten by `sanitizeLocalName` (`L102-105`).
   - `dumpStack(..., "turtle")` drops `doc.id`, `doc.title`, `graphs` metadata (`label`, `domain`, `colorToken`, `description`), `node.tier`, `node.graphId`, `node.uri`, `node.sourceRef`, literal `@lang` tags, and explicit `^^xsd:*` datatypes (plain numbers/booleans emit unquoted literals).
   - `formatNodeAsTurtle` (`L149-161`) collapses `"event"` and `"subgraph"` `NodeKind`s into `a owl:NamedIndividual`, and emits `"property"` as `a owl:ObjectProperty` (losing `owl:DatatypeProperty`).
6. **First-wins `rdfs:label`/`rdfs:comment` & property type coercion ([src/ingest/turtleLoader.ts:847-851, 921-931](src/ingest/turtleLoader.ts#L921-L931)):**
   - Only the first `rdfs:label` and first `rdfs:comment`/`dcterms:description` per subject are kept; later triples (including `@en` vs `@fr` variants) are ignored.
   - Multi-valued properties coerce scalar numbers/booleans into `string[]` via `appendProperty` (`L847-851`: `[String(existing), String(value)]`).

### Concrete Remediation Plan

1. **Fix `stackIo.ts:197-198`:** Pass a `nodeTierMap: ReadonlyMap<string, OntologyTier>` (or `nodeMap`) into `formatNodeAsTurtle` so unprefixed `edge.target` resolves `targetPrefix` from the **target** node's tier, not the source node's `defaultPrefix`. Preserve `_:id` blank nodes directly without adding `@prefix _:`.
2. **Enforce `maxNodes`/`maxEdges` early in `loadStackFromString` ([stackIo.ts:256-268](src/ingest/stackIo.ts#L256-L268)):** Sum node/edge counts across `parsed.stack` modules + `crossLayerLinks` and reject over-limit bundles **before** calling `composeStack(parsed.stack)`.
3. **Bounded `[ ... ]` Blank-Node Property Lists in `turtleLoader.ts`:**
   - Add `"["` and `"]"` tokens to `tokenizeTurtle` and recursive blank-node parsing in `parseStatements` with an explicit nesting depth cap (e.g., `maxBlankNodeDepth = 8`) and shared `seenSubjects`/`objectEdgeCount` limit checks to prevent stack overflow / DoS.
   - Flatten SHACL `sh:property [ sh:path ... ; sh:minCount ... ; sh:message "..." ]` into `node.constraints` (and optionally synthetic child `sh:PropertyShape` nodes if referenced) so SHACL editing works natively in Turtle.
4. **Tier/Graph Preservation & Explicit Lossiness Banner:**
   - **Option A (Lossless-ish `.ttl`):** Emit optional visualizer annotation predicates (e.g., `@prefix ogv: <https://ontology-graph-visualizer.local/ns#> .` with `ogv:tier`, `ogv:graphId`, `ogv:nodeKind`) toggled by `"Include OGV tier metadata"` checkbox, or
   - **Option B (Strict standard `.ttl`):** Keep standard RDF/OWL/SHACL output and display a non-blocking **Lossiness Diff Banner** whenever switching to or applying Turtle source (`"Turtle export omits Stack module boundaries, edge metadata/labels, undirected flags, and non-default tier assignments."`), recommending `"stack-json"` as the canonical lossless save format.
5. **Source Editor Component (Phase 2):**
   - Use a **zero-dependency `<textarea>`** paired with a synchronized line-number gutter and clickable `ValidationIssue` / syntax-error diagnostic list (highlighting exact line/offset from `turtleLoader.ts` error messages). Defer CodeMirror 6 (`@codemirror/*`) to keep dependencies zero-speculative per [ADR 0001](docs/adr/0001-toolchain-and-architecture.md).
   - **Critical Input Guard Fix ([VisualizerShell.tsx:334-337](src/ui/VisualizerShell.tsx#L334-L337)):** Current global `keydown` handler checks only `tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT"`. Add `if (target?.isContentEditable) return;` so any future `contentEditable` widgets never trigger camera hotkeys (`W/A/S/D/F/R/1-5`).

---

## 6. Validation, Draft Isolation & Security Constraints

### Draft Buffer vs. Committed Scene Document
Interactive editing must **never** pass partially typed or invalid documents straight to `OntologySceneRenderer.setDocument()`:
- `OntologySceneRenderer.setDocument()` ([OntologySceneRenderer.ts:782-789](src/scene/OntologySceneRenderer.ts#L782-L789)) validates via `validateSceneDocument` and fires `onError`, while valid-but-incomplete edits would trigger full GPU rebuilds on every keystroke.
- **Architecture:**
  1. **Committed State (`state.stack` + `state.document`):** Always satisfies `validateSceneDocument(state.document).ok === true` and stays within `DEFAULT_MODEL_LIMITS`. Only committed updates trigger `renderer.setDocument(state.document)`.
  2. **Draft State (local to `EditorPanel` or `state.editorDraft`):** Holds in-progress form fields or raw source editor text (`sourceText`, `sourceFormat`, `dirty`, `draftIssues`).
  3. **Live Debounced Validation (`~150–250 ms`):** Runs pure `loadStackFromString` / `parseTurtleSubset` / `validateSceneDocument` in memory against the draft text without touching `state.document`. Diagnostics render inline; `"Apply to Scene"` is disabled until `ok === true`.
  4. **Explicit `"Discard"` / `"Revert"`:** Resets draft text/form from committed `state.stack`.

### `IngestLimits` & `ModelLimits` Enforcement
- Enforce `DEFAULT_INGEST_LIMITS` (`maxPayloadBytes: 10 MiB`, `maxNodes: 10_000`, `maxEdges: 40_000` at [loader.ts:16-20](src/ingest/loader.ts#L16-L20)) and `DEFAULT_MODEL_LIMITS` ([ontologyGraph.ts:81-84](src/model/ontologyGraph.ts#L81-L84)) identically on:
  - Source editor live validation & apply (`new TextEncoder().encode(draftText).length <= maxPayloadBytes` before parsing).
  - Interactive node/edge/module creation commands in `editorCommands.ts`.
  - Stack bundle JSON loading in `loadStackFromString` (`stackIo.ts`).

### XSS & URI Sanitization
- **Form & Inspector inputs:** Never interpret node labels, descriptions, predicates, constraint strings, or property values as HTML or Markdown-HTML. Render strictly via React text children (`{node.label}`).
- **URI field validation:** Any user-edited `node.uri` must be validated with `sanitizeExternalUri()` ([loader.ts:167-184](src/ingest/loader.ts#L167-L184)) before rendering as an `<a href>` in [NodeInspectorPanel.tsx:191, 264-275](src/ui/NodeInspectorPanel.tsx#L191). Note: Semantic ontology IRIs using non-HTTP schemes (e.g. `urn:...`) or CURIEs are permitted as stored string data, but `sanitizeExternalUri()` renders them as inert non-clickable `<span>` text (`data-testid="unsafe-uri-text"`), blocking `javascript:`, `data:`, and control-character payloads.
- **Turtle/JSON export safety:** `escapeTurtleString` ([stackIo.ts:93-100](src/ingest/stackIo.ts#L93-L100)) escapes `\`, `"`, `\r`, `\n`, `\t`; ensure `turtleLoader.ts` decode/encode round-trips do not introduce unescaped `>` inside `<IRI>` literals.

### Preserving Drafts Across `webglcontextlost`
- Currently, `VisualizerShell.tsx` keeps `leftTab` and `EditorStubPanel` mounted even when `state.contextLost === true` (`VisualizerShell.tsx:674-712, 845-850`), because `rendererRef` only affects the `<div ref={viewportRef}>` viewport.
- Ensure the editor draft state (`editorDraft`, `history` in `useVisualizerStore` or lifted above tab switches) is **never** reset on `SET_CONTEXT_LOST` or on switching between `Analytics`, `Stack & KGs`, and `Editor` tabs (`leftTab` unmount would lose local component `useState`!). **Store `editorDraft` and `history` in `VisualizerState` (`useVisualizerStore.ts`)** so switching left tabs or recovering from `webglcontextlost` preserves all unsaved edits and undo history.

---

## 7. UI Integration & Phased Implementation Roadmap

### Replacing `EditorStubPanel.tsx` Inside `VisualizerShell.tsx`
- [VisualizerShell.tsx:718](src/ui/VisualizerShell.tsx#L718) allocates a `310px` left sidebar (`gridTemplateColumns: "310px 1fr 340px"`), with `leftTab === "editor"` at [VisualizerShell.tsx:725-850](src/ui/VisualizerShell.tsx#L725-L850).
- Replace `<EditorStubPanel />` (`L845-849`) with `<EditorPanel />` built with `lumagrid` `WidgetContainer` + `useTheme()`, organized into 3 compact sub-tabs to fit cleanly inside `310px`:
  1. **`Node / Edge`:**
     - Context-aware selection editor (all fields across Tiers 1–4: `label`, `tier`, `graphId`, `kind`, `uri`, `description`, `sourceRef`, key/value `properties` table CRUD).
     - `"Create Node"` (any Tier 1–4) & `"Delete Node"` (with `previewImpact` confirmation).
     - `"Link from Selected"` button -> activates viewport Click-to-Link pick mode -> click target node in 3D -> create/edit edge (`predicate`, `label`, `directed`, `metadata` CRUD, delete edge).
     - Subgraph / Module rename & metadata editor.
  2. **`Axioms / SHACL`:**
     - `constraints: string[]` editor (`sh:message` / `hosp:constraint` rules), `rdfs:subClassOf` / `rdf:type` quick-wiring, and validation warning/error list (`ValidationIssue[]`).
  3. **`Source` (Phase 2):**
     - Format selector (`stack-json` | `scene-ir` | `turtle`), editable `<textarea>` with line numbers, live byte/node/edge meter, lossiness banner (for Turtle), clickable diagnostic jump-to-line, `"Apply"` / `"Revert"` buttons.
- **Toolbar / Header & Inspector Integration:**
  - Compact `Undo (Ctrl+Z)` / `Redo (Ctrl+Shift+Z)` buttons + dirty/history badge in the Editor header (or shell toolbar).
  - Optional `"Edit in Editor"` button in [NodeInspectorPanel.tsx](src/ui/NodeInspectorPanel.tsx) header (adjacent to `Close` at `L230-245`) that switches `leftTab` to `"editor"`.
  - Note: Phase 1 should also de-duplicate or migrate the basic `"Create KG"` / `"Add Node"` / `"Link Nodes"` forms currently in [StackManagerPanel.tsx:560-684](src/ui/StackManagerPanel.tsx#L560-L684) or route them through `editorCommands.ts` + `editorHistory.ts` so **all** stack edits enter the same undo stack.

### Exact `VisualizerAction` Additions (`src/ui/useVisualizerStore.ts`)

Add to `VisualizerState` and `VisualizerAction` ([useVisualizerStore.ts:29-80](src/ui/useVisualizerStore.ts#L29-L80)):

```ts
// Additions to VisualizerState:
readonly history: EditorHistoryState;
readonly editorMode: "select" | "pick-link-target" | "move-xz";
readonly linkOriginNodeId: string | null;
readonly validationWarnings: readonly ValidationIssue[];
readonly editorDraft: {
  readonly format: "stack-json" | "scene-ir" | "turtle";
  readonly sourceText: string;
  readonly dirty: boolean;
  readonly issues: readonly ValidationIssue[];
} | null;

// Additions to VisualizerAction:
| { readonly type: "APPLY_EDITOR_OP"; readonly op: EditorOp; readonly label: string; readonly coalesceKey?: string }
| { readonly type: "APPLY_EDITOR_TRANSACTION"; readonly ops: readonly EditorOp[]; readonly label: string }
| { readonly type: "UNDO" }
| { readonly type: "REDO" }
| { readonly type: "START_LINK_PICK"; readonly sourceNodeId: string }
| { readonly type: "COMPLETE_LINK_PICK"; readonly targetNodeId: string; readonly predicate: string; readonly directed?: boolean }
| { readonly type: "CANCEL_LINK_PICK" }
| { readonly type: "SET_EDITOR_MODE"; readonly mode: "select" | "pick-link-target" | "move-xz" }
| { readonly type: "UPDATE_SOURCE_DRAFT"; readonly format: "stack-json" | "scene-ir" | "turtle"; readonly sourceText: string; readonly issues: readonly ValidationIssue[] }
| { readonly type: "COMMIT_SOURCE_DRAFT"; readonly stack: OntologyStackState; readonly label?: string }
| { readonly type: "DISCARD_SOURCE_DRAFT" }
```

In `SELECT_NODE` ([useVisualizerStore.ts:191-195](src/ui/useVisualizerStore.ts#L191-L195)) or a viewport click handler in `VisualizerShell.tsx`: when `state.editorMode === "pick-link-target"` and `state.linkOriginNodeId !== null` and the user clicks a node, intercept the click to populate/dispatch `COMPLETE_LINK_PICK` instead of changing inspection selection (`Escape` dispatches `CANCEL_LINK_PICK` before clearing selection).

### Keyboard Shortcut Conflict Matrix

Verified against [VisualizerShell.tsx:328-361](src/ui/VisualizerShell.tsx#L328-L361) and [useVisualizerStore.ts:323-440](src/ui/useVisualizerStore.ts#L323-L440):

| Binding | Current Owner | Conflict Risk | Editor Policy / Resolution |
|---|---|---|---|
| `W` `A` `S` `D`, `Q` `E`, `R`, `F`, `0`, `1`–`5`, `+`/`=`, `-`/`_`, Arrows | `handleVisualizerKeyDown` (camera & orientation) | **High** if typed into editable fields | Keep `INPUT` / `TEXTAREA` / `SELECT` guard AND add `target?.isContentEditable` check in `VisualizerShell.tsx:335`. |
| `Shift+1`..`Shift+4`, `! @ # $`, `Shift+Arrows` | `handleVisualizerKeyDown` (tier toggle & rotate) | **High** if typed into editable fields | Same focus guard; never bind editor shortcuts to unshifted or `Shift+` letters/digits. |
| `Escape` | `handleVisualizerKeyDown` (`SELECT_NODE(null)`) | **Medium** during Pick-Link mode | When `editorMode === "pick-link-target"`, `Escape` cancels pick mode first (preserving selection); second `Escape` clears selection. |
| `Ctrl/Cmd+Z` | **Unclaimed** (`L329` returns `false` on `ctrlKey`/`metaKey`/`altKey`) | None outside text inputs | Bind globally when focus is not inside `INPUT`/`TEXTAREA`/`isContentEditable`; dispatches `UNDO`. |
| `Ctrl/Cmd+Shift+Z`, `Ctrl+Y` | **Unclaimed** (`L329`) | None outside text inputs | Bind globally when focus is not inside `INPUT`/`TEXTAREA`/`isContentEditable`; dispatches `REDO`. |
| `Delete` / `Backspace` | **Unclaimed** | **High** (accidental node deletion if user expects browser back or editing text) | Bind **only** inside Editor panel buttons or require `Ctrl/Cmd+Backspace` with confirmation on cascade delete. |
| `Ctrl/Cmd+S` | **Unclaimed** (browser save-page default) | Low | Optional: `preventDefault()` to apply Source Draft or trigger `.stack.json` download. |

### 4-Phase Delivery Roadmap

| Phase | Deliverables | Target Files | Verification Tiers (`scripts/verify.sh`) |
|---|---|---|---|
| **Phase 1: Core Commands, History & Form/Pick Editor** | `editorCommands.ts` (full Tier 1–4 CRUD, `applyTransaction`, cascade preview), `validateSceneDocument` `NODE_GRAPH_TIER_MISMATCH` + warnings, `editorHistory.ts` (`maxDepth=100`, 500 ms coalescing), `EditorPanel.tsx` (`Node/Edge` + `Axioms/SHACL` tabs), Click-to-Link pick mode, `Undo`/`Redo` wiring in `useVisualizerStore.ts`. | `src/model/ontologyGraph.ts`, `src/model/stackComposer.ts`, `src/model/editorCommands.ts` (new), `src/model/editorHistory.ts` (new), `src/index.ts`, `src/ui/useVisualizerStore.ts`, `src/ui/EditorPanel.tsx` (new, replacing `EditorStubPanel.tsx`), `src/ui/VisualizerShell.tsx`, `src/ui/NodeInspectorPanel.tsx` | `unit`: `editor-commands.test.ts`, `editor-history.test.ts`, `graph-model.test.ts`; `integration`: `editor-ui.test.tsx`; `security`: `model-bounds.test.ts`; `perf`: 10k-node/40k-edge history & transaction benchmark; `system`: `visualizer-e2e.test.ts`. |
| **Phase 2: Round-Trip Hardening & Source Editor** | Fix `stackIo.ts:197-198` target prefix bug & blank-node QName bug; early `maxNodes`/`maxEdges` check in `loadStackFromString`; bounded `[ ... ]` blank-node property lists in `turtleLoader.ts`; `Source` sub-tab in `EditorPanel.tsx` with debounced validation, diagnostics, and Turtle lossiness banner; `isContentEditable` keyguard. | `src/ingest/stackIo.ts`, `src/ingest/turtleLoader.ts`, `src/ui/EditorPanel.tsx`, `src/ui/VisualizerShell.tsx` | `unit`: `turtle-roundtrip.test.ts`; `integration`: `ingest-pipeline.test.ts`; `security`: `ingest-bounds.test.ts` (deeply nested `[ ... ]` DoS & XSS payloads). |
| **Phase 3: XZ Spatial Dragging (Optional)** | Add `manualOffsets` to `LayoutConfig` (`plateTreeLayout.ts`); add `pointerMode: "move"` + hit-first `pointerdown` priority + in-place `InstancedMesh`/`EdgeRenderEntry` updates + bounding-box recompute in `OntologySceneRenderer.ts`. | `src/layout/plateTreeLayout.ts`, `src/scene/rendererAdapter.ts`, `src/scene/OntologySceneRenderer.ts` | `unit`: `plate-layout.test.ts`; `torture`: `webgl-lifecycle.test.ts` (0 undisposed geometries after 20x drag/edit/reload); `stress`: rapid drag + flip interleaving. |
| **Phase 4: Polish & Export Integration** | Subgraph/module reorder, `StackManagerPanel` consolidation onto `editorCommands.ts` + undo history, `scripts/export-ir.ts` stack-bundle support, documentation refresh. | `src/ui/StackManagerPanel.tsx`, `scripts/export-ir.ts`, `docs/` | Full `bash scripts/verify.sh && pnpm run build`. |

---

## 8. Open Decisions for Sign-Off

Confirm these 6 product/architectural choices before Phase 1 implementation begins:

1. **Turtle Metadata Annotation vs Strict RDF:** Should `dumpStack(stack, "turtle")` default to strict standard OWL/RDFS/SHACL (with an explicit UI lossiness warning banner) and offer an opt-in `"Include OGV tier/graph metadata"` toggle (`ogv:tier`, `ogv:graphId`), or always emit `ogv:*` predicates?
2. **Tier 1–3 Authoring Guardrails:** Should editing Tier 1 (`BFO`) and Tier 2 (`CCO`) nodes be enabled unconditionally in the `Node / Edge` tab, or gated behind an `"Unlock Upper Tiers (T1–T2)"` toggle (defaulting new-node creation to Tier 3–4) to prevent accidental foundation edits?
3. **Node Deletion Policy Default:** On deleting a node with `K > 0` incident edges, should the UI require a lightweight inline confirmation showing the `previewImpact` edge count (`"Delete node + K edges"`), or cascade immediately relying on `Ctrl+Z` Undo?
4. **`StackManagerPanel` Consolidation:** Should the existing `"Create Knowledge Graph"`, `"Add Node to KG"`, and `"Link Nodes"` forms in [StackManagerPanel.tsx:560-684](src/ui/StackManagerPanel.tsx#L560-L684) remain in `Stack & KGs` (wired to the new `editorCommands` + undo history) or move exclusively into `EditorPanel` so `Stack & KGs` focuses on module/file/catalog swaps?
5. **Phase 3 Scope:** Confirm whether XZ-only node dragging is deferred behind Phase 1–2 sign-off or required in the initial editor milestone.
6. **Persistent Draft Storage:** Should unsaved editor drafts live strictly in in-memory `VisualizerState` (surviving tab switches and `webglcontextlost`, cleared on browser refresh), or also opt into `localStorage` auto-save (noting `maxPayloadBytes = 10 MiB` exceeds typical `~5 MiB` `localStorage` quotas)?
