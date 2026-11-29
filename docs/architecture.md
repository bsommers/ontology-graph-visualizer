# System Architecture

The application follows a strict **5-layer unidirectional architecture** with a hard boundary between the **Node-pure core** (zero DOM or WebGL imports) and the **Browser / WebGL UI boundary**.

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
            SC["stackComposer.ts<br/>composeStack, extractStackFromDocument, swapFoundationModule"]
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
        subgraph SCENE_WEBGL["src/scene/ (Three.js Backend)"]
            RENDERER["OntologySceneRenderer.ts<br/>InstancedMesh, Bezier glow, BackdropMode"]
        end

        subgraph UI["src/ui/ + lumagrid"]
            STORE["useVisualizerStore.ts<br/>visualizerReducer, handleVisualizerKeyDown"]
            SHELL["VisualizerShell.tsx<br/>ThemeProvider, Toolbar, Viewport"]
            INSP["NodeInspectorPanel.tsx<br/>WidgetContainer, lineage & edges"]
            MGR["StackManagerPanel.tsx<br/>Tier module swap & KG editing"]
            ANA["TierAnalyticsPanel.tsx<br/>lumagrid/transforms summaries"]
            EDIT["EditorStubPanel.tsx<br/>KG authoring controls"]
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

    PTL --> RENDERER
    OG --> RENDERER
    CAM --> RENDERER
    ADAPT -.implements.-> RENDERER

    OG --> STORE
    SC --> STORE
    CAT --> STORE
    PTL --> SHELL
    ADAPT --> SHELL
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
- **Deterministic CLI tooling:** `scripts/export-ir.ts` parses `.ttl`/`.json` inputs and emits canonical JSON-IR directly in Node.
- **Clean testing seam for WebGL:** `OntologySceneRenderer` accepts an injected `BackendFactory`, `now`, and `requestAnimationFrameFn`, allowing full lifecycle/torture tests (`tests/torture/webgl-lifecycle.test.ts`) to run in Node without a real GPU.

## 3. `lumagrid` & `RendererAdapter` Seams

### `lumagrid` Integration (`0.1.1`)
- **`ThemeProvider`:** `VisualizerShell.tsx` resolves `"dark"` (`darkTheme`), `"light"` (`lightTheme`), or `"neon"` (`NEON_THEME`) and translates the active mode, `backdropMode`, and `neonGlow` flag into `RendererThemeTokens` via `getRendererThemeTokens()`.
- **`WidgetContainer`:** Hosts `NodeInspectorPanel`, `TierAnalyticsPanel` (`Tier Distribution` and `Subgraph Breakdown`), `StackManagerPanel`, and `EditorStubPanel`.
- **`lumagrid/transforms`:** `TierAnalyticsPanel.tsx` uses pure `groupBy` and `aggregate` transforms on `buildTierAnalyticsData(document)` without browser dependencies (safe in headless Node tests via `lumagrid/transforms`).

### `RendererAdapter` Seam (`src/scene/rendererAdapter.ts`)
`VisualizerShell` interacts with 3D rendering exclusively through the `RendererAdapter` interface (`mount`, `setDocument`, `setOrientation`, `setSelection`, `setTheme`, `applyCameraPreset`, `focusNode`, `getCameraController`, `pickAtScreenPoint`, `resize`, `render`, `getMetrics`, `dispose`). This decouples the React UI from Three.js so alternative backends (such as the deferred `reagraph` integration noted in [ADR 0001](adr/0001-toolchain-and-architecture.md)) can be swapped without modifying `src/model/`, `src/ingest/`, or `src/ui/`.

## 4. Runtime Data Flow, Picking & Flip Sequence

1. **Startup / Upload:** `buildHospitalitySampleDocument()` (or `loadStackFromString()` / `parseJsonIr()` / `parseTurtleSubset()`) initializes `useVisualizerStore` with an `OntologyStackState` and composed `OntologySceneDocument`.
2. **Layout & Upload to GPU:** `OntologySceneRenderer.setDocument(doc)` validates the document, calls `computeSceneLayout(doc, layoutConfig)`, builds 4 horizontal tier plates, subgraph pads, instanced meshes grouped by `NodeKind`, and cubic Bézier edges + tubular glow sheaths.
3. **Click vs. Drag Disambiguation:** On `pointerup`, `isPointerClick(downX, downY, upX, upY, CLICK_DRAG_THRESHOLD_PX)` checks whether pointer travel stayed `<= 4 px`. If so, `pickAtScreenPoint()` raycasts instanced nodes first, then tier plates, and invokes `onSelectNode(nodeId)`.
4. **Inspection:** `VisualizerShell` dispatches `SELECT_NODE` and updates `NodeInspectorPanel`, which calls `getNodeDetail(document, selectedNodeId)` to display properties, constraints, sanitized external URI, grouped edges (`cross-tier`, `inter-graph`, `intra-graph`), and cycle-safe `tierLineage`.
5. **Crown ↔ Roots Flip:** Pressing `F` (or clicking the header toggle) dispatches `TOGGLE_ORIENTATION`, driving `setOrientation(next, reducedMotion)`. Unless `reducedMotion` is enabled, `stepAnimation()` interpolates plate Y coordinates over `450 ms` (`FLIP_ANIMATION_DURATION_MS`) via `interpolatePlateElevations()` and updates nodes and edges in place.

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant UI as VisualizerShell & Store
    participant Ingest as stackIo / stackComposer
    participant Layout as plateTreeLayout
    participant Renderer as OntologySceneRenderer
    participant Camera as CameraController
    participant Model as ontologyGraph
    participant Inspector as NodeInspectorPanel

    User->>UI: Upload file or select default stack
    UI->>Ingest: loadStackFromString(raw) / buildDefaultOntologyStack()
    Ingest->>Ingest: composeStack(stack) & validateSceneDocument(doc)
    Ingest-->>UI: ComposedStackResult (OntologySceneDocument)
    UI->>Renderer: setDocument(document)
    Renderer->>Layout: computeSceneLayout(doc, layoutConfig)
    Layout-->>Renderer: SceneLayoutResult (plates, subgraphs, nodes, edges)
    Renderer->>Renderer: buildSceneGraph() & renderFrame()

    User->>Renderer: pointerdown + pointerup (travel <= 4px)
    Renderer->>Camera: isPointerClick(downX, downY, upX, upY, 4)
    Camera-->>Renderer: true (click, not drag)
    Renderer->>Renderer: pickAtScreenPoint(clientX, clientY)
    Renderer-->>UI: callbacks.onSelectNode(nodeId)
    UI->>UI: dispatch(SELECT_NODE) & setSelection()
    UI->>Inspector: render with selectedNodeId
    Inspector->>Model: getNodeDetail(document, selectedNodeId)
    Model-->>Inspector: NodeDetailSnapshot (incoming, outgoing, tierLineage)
    Inspector-->>User: Display node metadata & navigable links

    User->>UI: Press "F" key
    UI->>UI: handleVisualizerKeyDown("f") -> TOGGLE_ORIENTATION
    UI->>Renderer: setOrientation(nextOrientation, reducedMotion)
    loop Flip transition (450ms unless reducedMotion)
        Renderer->>Layout: stepAnimation() -> interpolatePlateElevations(from, to, t)
        Layout-->>Renderer: Interpolated tier Y elevations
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
