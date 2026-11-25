# Visual Diagram Suite

Multi-format visual documentation for the 4-tier Ontology Graph Visualizer across terminal ASCII, standalone Mermaid, and native draw.io XML formats.

## Diagram Catalog

| File | Format | Scope |
| --- | --- | --- |
| [`ascii_architecture.txt`](ascii_architecture.txt) | ASCII (`<= 100` cols) | 5-layer unidirectional pipeline, 4-tier vertical plates (`tier4-roots` vs `tier4-crown`), pointer/keyboard -> `CameraController` & `OntologySceneRenderer` -> `NodeInspectorPanel` |
| [`architecture.mmd`](architecture.mmd) | Mermaid (`flowchart LR`) | 5-layer import boundary (`raw_inputs/` -> `ingest` -> `model` -> `layout` -> `scene` -> `ui` + `lumagrid` -> `output/`), Node-pure vs Browser/WebGL boundary |
| [`interaction_sequence.mmd`](interaction_sequence.mmd) | Mermaid (`sequenceDiagram`) | `loadStackFromString` / `composeStack` -> `computeSceneLayout` -> `OntologySceneRenderer.setDocument` -> pointer click (`<= 4px`) -> `getNodeDetail` -> `NodeInspectorPanel` -> `F` key flip (`450ms`) |
| [`renderer_lifecycle.mmd`](renderer_lifecycle.mmd) | Mermaid (`stateDiagram-v2`) | `OntologySceneRenderer` lifecycle: `Unmounted`, `MountFailed`, `Mounted`, `SceneLoaded`, `FlipAnimating`, `ContextLost`, `Disposed` |
| [`stack_schema.mmd`](stack_schema.mmd) | Mermaid (`classDiagram`) | Core IR & stack schemas: `OntologyStackState`, `OntologyLayerModule`, `OntologySceneDocument`, `SubgraphDescriptor`, `OntologyNode`, `OntologyEdge` |
| [`architecture.drawio`](architecture.drawio) | draw.io XML | Color-coded 5-layer swimlanes (`#dae8fc`, `#d5e8d4`, `#ffe6cc`, `#e1d5e7`, `#f8cecc`) and unidirectional orthogonal connectors |
| [`four_tier_stack_flow.drawio`](four_tier_stack_flow.drawio) | draw.io XML | 4-tier ontology plates, `tier4-roots` <-> `tier4-crown` flip math, and `loadStackFromString` / `saveStackToJson` / `dumpStack` I/O pipeline |
| [`renderer_and_ui_lifecycle.drawio`](renderer_and_ui_lifecycle.drawio) | draw.io XML | React + `lumagrid` store, `RendererAdapter` seam, 360-deg quaternion `CameraController`, WebGL resource tracking (`trackedGeometries`, `trackedMaterials`, `trackedTextures`) & `dispose()` |

## Viewing Instructions

### Terminal ASCII
```bash
cat docs/diagrams/ascii_architecture.txt
```

### Mermaid (`.mmd`)
- **GitHub / GitLab:** Open any `.mmd` file directly in the repository web UI for automatic rendering.
- **VS Code:** Install *Markdown Preview Mermaid Support* or *Mermaid Editor* and preview the `.mmd` file.
- **CLI export (optional):** Render SVG/PNG locally with `@mermaid-js/mermaid-cli`:
  ```bash
  npx -y @mermaid-js/mermaid-cli -i docs/diagrams/architecture.mmd -o output/architecture.svg
  ```

### Native draw.io (`.drawio`)
- **Web:** Open [diagrams.net](https://app.diagrams.net/) -> *File* -> *Open from* -> *Device* and select any `.drawio` file under `docs/diagrams/`.
- **Desktop:** Open directly with the draw.io Desktop application.
- **VS Code:** Install the *Draw.io Integration* (`hediet.vscode-drawio`) extension and click any `.drawio` file to view and edit inline.
