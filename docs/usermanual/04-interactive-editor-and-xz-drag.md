# Chapter 4: Interactive Editor, Click-to-Link & XZ Dragging

[← User Manual Index](README.md) · [← Back to Project README](../../README.md)

## Table of Contents
- [Authoring Architecture](#authoring-architecture)
- [Structured CRUD & Tier 1–2 Guardrails](#structured-crud--tier-12-guardrails)
- [Click-to-Link & Source Editor](#click-to-link--source-editor)
- [XZ Plate-Constrained 3D Dragging (`move-xz`)](#xz-plate-constrained-3d-dragging-move-xz)

![Interactive Editor, Click-to-Link & XZ Drag Workflow](../assets/examples/editor-and-drag-workflow.svg)
*Transactional editor pipeline from `EditorPanel.tsx` through `editorCommands.ts`, `editorHistory.ts` (100-step snapshots), in-place `OntologySceneRenderer` updates, and `stackIo.ts` persistence.*

## Authoring Architecture

All authoring mutations execute through pure functions in `src/model/editorCommands.ts` and record immutable snapshots in `src/model/editorHistory.ts` (`maxDepth = 100`, `600 ms` coalescing window). Use **`Ctrl+Z`** (`Cmd+Z`) to undo and **`Ctrl+Shift+Z`** (`Ctrl+Y`) to redo.

## Structured CRUD & Tier 1–2 Guardrails

1. Open the **`Editor`** tab in the left sidebar (`EditorPanel.tsx`).
2. New nodes default to **Tier 4** (or Tier 3). Mutations targeting **Tier 1–2** require enabling **`Unlock Upper Tiers (T1–T2)`** (`unlockUpperTiers`, `false` by default).
3. Deleting a node with `K > 0` incident edges prompts an inline confirmation showing `previewDeleteNodeImpact` edge counts before cascading and pruning any `manualOffsets`.

## Click-to-Link & Source Editor

- **Click-to-Link:** Click **`Pick Source -> Target in 3D`**, click the source node in the viewport, enter or select a predicate (`rdf:type`, `rdfs:subClassOf`, etc.), and click the target node to create the edge cleanly.
- **Inline `Source` Tab:** Inspect or edit the live stack as lossless **`stack-1.0.0`** JSON or bounded **Turtle (`.ttl`)** with live validation diagnostics. Toggle **`Include OGV tier/graph metadata`** (`ogv:tier`, `ogv:graphId`, `ogv:nodeKind`) for lossless Turtle tier/subgraph round-tripping; a lossiness banner warns when exporting standard RDF without `ogv:` annotations.

## XZ Plate-Constrained 3D Dragging (`move-xz`)

1. Click **`Move XZ`** in the toolbar or Editor panel to switch pointer mode from `"orbit"` to `"move-xz"`.
2. Drag any node horizontally across its tier plate. `OntologySceneRenderer` projects the pointer onto the node's horizontal `THREE.Plane`, updating the `InstancedMesh` transform and incident cubic Bézier edges in place while locking `Y` to the tier plate.
3. On release (`pointerup`), `COMMIT_NODE_OFFSET` saves `{ dx, dz }` into `stack.manualOffsets` (persisted in `stack-1.0.0` JSON and preserved across `F` Crown ↔ Roots flips).
4. Press **`Escape`** to exit `"move-xz"` mode, or click **`Reset XZ`** / **`Reset Positions`** to clear manual offsets (also undoable via `Ctrl+Z`).
