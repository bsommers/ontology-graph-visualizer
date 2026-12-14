# System Architecture

The application follows a strict **5-layer unidirectional architecture** with a hard boundary between the **Node-pure core** (zero DOM or WebGL imports) and the **Browser / WebGL UI boundary**.

![4-Tier Ontology Architecture and Crown/Roots Elevation](assets/examples/four-tier-saas-architecture.svg)
*Four-tier plate architecture, Crown ↔ Roots flip elevations, and runtime bounds.*

## 1. Five-Layer Unidirectional Module Graph

Allowed internal imports flow strictly downward toward `src/model/`:

| Layer | Directory | Allowed Internal Imports | Responsibility |
| --- | --- | --- | --- |
| **Model** | `src/model/` | *(none)* | Core 4-tier graph IR (`OntologySceneDocument`), validation (`validateSceneDocument`), edge classification (`classifyEdge`), lineage extraction (`getNodeDetail`), modular stack composition (`stackComposer.ts`), transactional CRUD (`editorCommands.ts`), and bounded undo/redo history (`editorHistory.ts`) |
| **Ingest** | `src/ingest/` | `model` | Bounded JSON-IR (`parseJsonIr`) & Turtle (`parseTurtleSubset`) loaders, `parseOntologyModule`, `ontologyCatalog`, `hospitalitySample`, `exportIr`, and `stackIo` |
| **Layout** | `src/layout/` | `model` | Deterministic 4-tier plate elevations (`computePlateElevations`), cubic flip interpolation (`interpolatePlateElevations`), Mulberry32 subgraph XZ packing, and 3D cubic Bézier edge routing (`computeSceneLayout`) |
| **Scene** | `src/scene/` | `model`, `layout` | Pure 3-space quaternion `CameraController` (`cameraContract.ts`), `RendererAdapter` seam (`rendererAdapter.ts`), and Three.js WebGL backend (`OntologySceneRenderer.ts`) |
| **UI** | `src/ui/` & `src/App.tsx` | `model`, `ingest`, `layout`, `scene`, `lumagrid` | React state store (`useVisualizerStore.ts`), `VisualizerShell.tsx`, `NodeInspectorPanel.tsx`, `TierAnalyticsPanel.tsx`, `StackManagerPanel.tsx`, and `EditorPanel.tsx` |

External I/O directories:
- `raw_inputs/`: read-only source ontologies (`.ttl`, `.json`; gitignored except `README.md`).
- `output/`: deterministic generated JSON-IR or stack exports (gitignored except `README.md`).

```mermaid
flowchart LR
    RAW["raw_inputs/<br/>.ttl / .json payloads"]
    OUT["output/<br/>stack-json / scene-ir / turtle / summary"]

    subgraph NODE_PURE["Node-Pure Core (Zero DOM / WebGL Imports)"]
        direction LR
        subgraph INGEST["src/ingest/"]
            LOADER["loader.ts<br/>parseJsonIr, sanitizeExternalUri"]
            TTL["turtleLoader.ts<br/>parseTurtleSubset"]
            MOD["moduleLoader.ts<br/>parseOntologyModule"]
            CAT["ontologyCatalog.ts<br/>buildDefaultOntologyStack"]
            SAMPLE["hospitalitySample.ts<br/>buildHospitalitySampleDocument"]
            IO["stackIo.ts<br/>loadStackFromString, saveStackToJson, dumpStack"]
        end

        subgraph MODEL["src/model/"]
            OG["ontologyGraph.ts<br/>validateSceneDocument, classifyEdge, getNodeDetail"]
            SC["stackComposer.ts<br/>composeStack, extractStackFromDocument, manualOffsets"]
            CMD["editorCommands.ts<br/>applyEditorOp, applyTransaction, delete impact"]
            HIST["editorHistory.ts<br/>bounded undo/redo snapshots (depth 100)"]
        end

        subgraph LAYOUT["src/layout/"]
            PTL["plateTreeLayout.ts<br/>computeSceneLayout, computePlateElevations, interpolatePlateElevations"]
        end

        subgraph SCENE_PURE["src/scene/ (Pure Contracts & Math)"]
            CAM["cameraContract.ts<br/>CameraController, isPointerClick"]
            ADAPT["rendererAdapter.ts<br/>RendererAdapter, RendererThemeTokens"]
        end
    end

    subgraph BROWSER["Browser / DOM / WebGL Boundary"]
        direction LR
        subgraph SCENE_WEBGL["src/scene/ (Three.js Dynamic Chunk)"]
            RENDERER["OntologySceneRenderer.ts<br/>InstancedMesh, soft-cloud GLSL + halo, move-xz drag"]
        end

        subgraph UI["src/ui/ + lumagrid"]
            APP["App.tsx<br/>lazy import() of Three.js chunk"]
            STORE["useVisualizerStore.ts<br/>visualizerReducer, history, handleVisualizerKeyDown"]
            SHELL["VisualizerShell.tsx<br/>ThemeProvider, Toolbar, Viewport"]
            INSP["NodeInspectorPanel.tsx<br/>WidgetContainer, lineage & edges"]
            MGR["StackManagerPanel.tsx<br/>Tier module swap & KG editing"]
            ANA["TierAnalyticsPanel.tsx<br/>lumagrid/transforms summaries"]
            EDIT["EditorPanel.tsx<br/>4-tier CRUD, axioms, Click-to-Link, Source tab"]
        end
    end

    RAW --> LOADER
    RAW --> TTL
    RAW --> IO
    IO --> OUT

    LOADER --> OG
    TTL --> OG
    MOD --> SC
    CAT --> SC
    SAMPLE --> OG
    IO --> SC
    IO --> OG

    OG --> PTL
    SC --> OG
    CMD --> SC
    CMD --> OG
    HIST --> SC

    PTL --> RENDERER
    OG --> RENDERER
    CAM --> RENDERER
    ADAPT -.implements.-> RENDERER

    OG --> STORE
    SC --> STORE
    CMD --> STORE
    HIST --> STORE
    CAT --> STORE
    PTL --> SHELL
    ADAPT --> SHELL
    APP --> SHELL
    APP -.async chunk.-> RENDERER
    STORE --> SHELL
    SHELL --> INSP
    SHELL --> MGR
    SHELL --> ANA
    SHELL --> EDIT
    SHELL -->|RendererAdapter| RENDERER
```

## 2. Node-Headless vs. Browser Boundary

Keeping `src/model/`, `src/ingest/`, `src/layout/`, `src/scene/cameraContract.ts`, and `src/scene/rendererAdapter.ts` completely free of `window`, `document`, and WebGL globals enables:

- **Sub-second Node verification:** Smoke, unit, security, performance, and stress suites execute in Vitest's `node` environment without DOM/WebGL mocks.
- **Deterministic CLI tooling:** `scripts/export-ir.ts` parses `.ttl`, Scene IR `.json`, or `stack-1.0.0` bundle `.json` inputs (plus `--sample` and `--sample-stack`) and emits canonical `scene-ir`, `stack-json`, `turtle` (with optional `--include-ogv-metadata`), or `summary` outputs directly in Node.
- **Dynamic WebGL bundle splitting:** `src/App.tsx` loads `OntologySceneRenderer` via async `import()` and `vite.config.ts` splits `three-core`, `three-engine`, and `vendor-react` chunks so initial UI hydration avoids bundling Three.js upfront.
- **Clean testing seam for WebGL:** `OntologySceneRenderer` accepts an injected `BackendFactory`, `now`, and `requestAnimationFrameFn`, allowing full lifecycle/torture tests (`tests/torture/webgl-lifecycle.test.ts`) to run in Node without a real GPU.

## 3. `lumagrid` & `RendererAdapter` Seams

### `lumagrid` Integration (`0.1.1`)
- **`ThemeProvider`:** `VisualizerShell.tsx` resolves `"dark"` (`darkTheme`), `"light"` (`lightTheme`), or `"neon"` (`NEON_THEME`) and translates the active mode, `backdropMode`, and `neonGlow` flag into `RendererThemeTokens` via `getRendererThemeTokens()`.
- **`WidgetContainer`:** Hosts `NodeInspectorPanel`, `TierAnalyticsPanel` (`Tier Distribution` and `Subgraph Breakdown`), `StackManagerPanel`, and `EditorPanel`.
- **`lumagrid/transforms`:** `TierAnalyticsPanel.tsx` uses pure `groupBy` and `aggregate` transforms on `buildTierAnalyticsData(document)` without browser dependencies (safe in headless Node tests via `lumagrid/transforms`).

### `RendererAdapter` Seam (`src/scene/rendererAdapter.ts`)
`VisualizerShell` interacts with 3D rendering exclusively through the `RendererAdapter` interface (`mount`, `setDocument`, `setOrientation`, `setSelection`, `setTheme`, `applyCameraPreset`, `focusNode`, `getCameraController`, `pickAtScreenPoint`, `resize`, `render`, `getMetrics`, `dispose`). This decouples the React UI from Three.js so alternative backends (such as the deferred `reagraph` integration noted in [ADR 0001](adr/0001-toolchain-and-architecture.md)) can be swapped without modifying `src/model/`, `src/ingest/`, or `src/ui/`.

## 4. Runtime Data Flow, Picking & Flip Sequence

1. **Startup / Upload:** `buildHospitalitySampleDocument()` (or `loadStackFromString()` / `parseJsonIr()` / `parseTurtleSubset()`) initializes `useVisualizerStore` with an `OntologyStackState` and composed `OntologySceneDocument`.
2. **Layout & Upload to GPU:** `OntologySceneRenderer.setDocument(doc)` validates the document, calls `computeSceneLayout(doc, layoutConfig)` (applying persisted `manualOffsets` XZ shifts), builds 4 horizontal tier plates (or lenticular soft-cloud GLSL plates + `plateHalo` meshes), subgraph clouds, instanced meshes grouped by `NodeKind`, and cubic Bézier edges + tubular glow sheaths.
3. **Click vs. Drag vs. `move-xz` Disambiguation:** In `"orbit"` mode, `isPointerClick(downX, downY, upX, upY, 4)` separates clicks from camera drags. In `"move-xz"` mode (or `"pick-link"` mode), clicking/dragging a node either populates `Click-to-Link` source/target or projects pointer motion onto the node's horizontal XZ plane (`THREE.Plane`), updating `InstancedMesh` matrices and incident Bézier edges in place and dispatching `COMMIT_NODE_OFFSET` on `pointerup`.
4. **Inspection & Authoring:** `VisualizerShell` dispatches `SELECT_NODE`, updating `NodeInspectorPanel` (`getNodeDetail`) and `EditorPanel` (`applyEditorOp` via `editorCommands.ts` + bounded `editorHistory.ts` Undo/Redo, plus inline `Source` editor round-tripping through `stackIo.ts`).
5. **Crown ↔ Roots Flip:** Pressing `F` (or clicking the header toggle) dispatches `TOGGLE_ORIENTATION`, driving `setOrientation(next, reducedMotion)`. Unless `reducedMotion` is enabled, `stepAnimation()` interpolates plate Y coordinates over `450 ms` (`FLIP_ANIMATION_DURATION_MS`) via `interpolatePlateElevations()` and updates nodes and edges in place while preserving `manualOffsets` XZ positions.

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant UI as VisualizerShell & Store
    participant Model as editorCommands / editorHistory
    participant Ingest as stackIo / stackComposer
    participant Layout as plateTreeLayout
    participant Renderer as OntologySceneRenderer
    participant Camera as CameraController
    participant Inspector as NodeInspector & EditorPanel

    User->>UI: Upload file or select default stack
    UI->>Ingest: loadStackFromString(raw) / buildDefaultOntologyStack()
    Ingest->>Ingest: composeStack(stack) & validateSceneDocument(doc)
    Ingest-->>UI: ComposedStackResult (OntologySceneDocument)
    UI->>Renderer: setDocument(document, activeLayout)
    Renderer->>Layout: computeSceneLayout(doc, layoutConfig)
    Layout-->>Renderer: SceneLayoutResult (plates, subgraphs, nodes, edges)
    Renderer->>Renderer: buildSceneGraph() & renderFrame()

    User->>Renderer: pointerdown + pointerup (travel <= 4px, orbit mode)
    Renderer->>Camera: isPointerClick(downX, downY, upX, upY, 4)
    Camera-->>Renderer: true (click, not drag)
    Renderer->>Renderer: pickAtScreenPoint(clientX, clientY)
    Renderer-->>UI: callbacks.onSelectNode(nodeId)
    UI->>UI: dispatch(SELECT_NODE) & setSelection()
    UI->>Inspector: render NodeInspectorPanel + EditorPanel

    User->>Renderer: Drag node in move-xz mode
    Renderer->>Renderer: Project onto node XZ plane & update InstancedMesh + edges
    Renderer-->>UI: callbacks.onNodeDragEnd(nodeId, { dx, dz })
    UI->>Model: pushHistory(COMMIT_NODE_OFFSET) & composeStack()

    User->>UI: Edit node / edge / axiom or press Ctrl+Z
    UI->>Model: applyEditorOp() / undoHistory()
    Model-->>UI: Updated stack + composed document
    UI->>Renderer: setDocument(document, activeLayout)

    User->>UI: Press "F" key
    UI->>UI: handleVisualizerKeyDown("f") -> TOGGLE_ORIENTATION
    UI->>Renderer: setOrientation(nextOrientation, reducedMotion)
    loop Flip transition (450ms unless reducedMotion)
        Renderer->>Layout: stepAnimation() -> interpolatePlateElevations(from, to, t)
        Layout-->>Renderer: Interpolated tier Y elevations (XZ offsets preserved)
        Renderer->>Renderer: applyCurrentElevationsToScene() & renderFrame()
    end
```

## 5. Renderer Lifecycle & Fault States

`OntologySceneRenderer` enforces an explicit finite-state lifecycle so WebGL loss, invalid documents, mid-flight flip reversals, and component unmounts never leak GPU objects or crash the UI.

```mermaid
stateDiagram-v2
    [*] --> Unmounted : new OntologySceneRenderer()

    Unmounted --> Mounted : mount(options) == true<br/>(WebGL backend + listeners attached)
    Unmounted --> MountFailed : mount(options) == false<br/>(WebGL error / disposed)

    MountFailed --> Disposed : dispose()
    Mounted --> SceneLoaded : setDocument(doc, layout?)<br/>(validate + buildSceneGraph)

    SceneLoaded --> SceneLoaded : setDocument() / setTheme() / setSelection()
    SceneLoaded --> FlipAnimating : setOrientation(next, false)<br/>(FLIP_ANIMATION_DURATION_MS = 450ms)
    FlipAnimating --> SceneLoaded : stepAnimation(nowMs)<br/>(t >= 1 or reducedMotion)
    FlipAnimating --> FlipAnimating : setOrientation() reversal<br/>(continuous mid-flight reversal)

    SceneLoaded --> ContextLost : webglcontextlost<br/>(isContextLost = true, onContextLost)
    FlipAnimating --> ContextLost : webglcontextlost<br/>(isContextLost = true, onContextLost)
    ContextLost --> SceneLoaded : webglcontextrestored<br/>(isContextLost = false, renderFrame, onContextRestored)

    Mounted --> Disposed : dispose()
    SceneLoaded --> Disposed : dispose()
    FlipAnimating --> Disposed : dispose()
    ContextLost --> Disposed : dispose()

    Disposed --> [*] : clearSceneObjects + clearBackdropObjects + backend.dispose()
```

See [Visual Diagram Suite](diagrams/README.md) for standalone `.mmd`, ASCII (`ascii_architecture.txt`), and native `.drawio` architecture diagrams.
