# 3D Rendering & Stack Subsystems Deep Dive

## 1. 360° Quaternion `CameraController` (`src/scene/cameraContract.ts`)

`CameraController` is a pure, DOM-free 3-space camera state machine backing both pointer gestures and keyboard navigation.

### State & Bounds
- **`CameraPose`:** `{ target: Vec3, distance: number, azimuthRad: number, polarRad: number, tiltRad: number, fovDeg: number }` (defaults: `distance: 520`, `azimuthRad: π/4`, `polarRad: π/3`, `tiltRad: 0`, `fovDeg: 45`).
- **`DEFAULT_CAMERA_BOUNDS`:**
  - `minDistance: 40`, `maxDistance: 3000`
  - `minPolarRad: 0`, `maxPolarRad: 2π` (full `360°` polar freedom)
  - `minTiltRad: -π`, `maxTiltRad: +π` (full `-180°..+180°` horizon roll)
- **`orientationQuat`:** Internal unit quaternion (`{ x, y, z, w }`) initialized via `quatFromSpherical(azimuthRad, polarRad, tiltRad)` (`qYaw * qPitch * qRoll`).

### Operations
- **`rotate(deltaAzimuthRad, deltaPolarRad)`:** When full polar freedom is active, composes local yaw around `AXIS_Y` and local pitch around `AXIS_X` directly onto `orientationQuat` (`normalizeQuat(mulQuat(this.orientationQuat, qStep))`), avoiding gimbal lock when crossing zenith or nadir.
- **`tilt(deltaTiltRad)`:** Rolls the camera around its view axis by post-multiplying `quatFromAxisAngle(AXIS_Z, -deltaTiltRad)` and wrapping `tiltRad` into `[-π, +π]`.
- **`resetTilt()`:** Projects the current view `back` vector against world `AXIS_Y` (`right = normalize(cross(AXIS_Y, back), prevRight)`, `up = normalize(cross(back, right), AXIS_Y)`) and reconstructs `orientationQuat` via `quatFromBasis(right, up, back)` so horizon roll returns cleanly to `0` while keeping the viewing direction intact.
- **`pan(deltaRight, deltaUp)`:** Extracts camera-local `right` (`rotateVecByQuat(AXIS_X, orientationQuat)`) and `up` (`rotateVecByQuat(AXIS_Y, orientationQuat)`) and translates `pose.target` in the camera plane.
- **`toWorldTransform()`:** Computes `back = rotateVecByQuat(AXIS_Z, orientationQuat)`, `up = rotateVecByQuat(AXIS_Y, orientationQuat)`, and `position = target + back * distance`.
- **`applyPreset(preset, boundsBox, orientation)` / `focusNode(position, distance?)`:** Fits camera distance (`Math.max(span * 1.35, 360)`) to scene bounds for `"isometric"`, `"top-plate"`, `"side-tree"`, `"crown-up"`, `"roots-up"`, and `"focus-selection"`.
- **`isPointerClick(downX, downY, upX, upY, thresholdPx?)`:** Returns `true` when Euclidean travel is `<= CLICK_DRAG_THRESHOLD_PX` (`4 px`) and all inputs are finite.

---

## 2. Deterministic Vertical-Plate Layout (`src/layout/plateTreeLayout.ts`)

Given identical `OntologySceneDocument` and `LayoutConfig` (`orientation: "tier4-roots"`, `plateSpacingY: 120`, `platePadding: 40`, `subgraphGap: 36`, `seed: 42`), `computeSceneLayout()` emits bit-identical coordinates.

### Plate Elevation & Flip Interpolation
- **`computePlateElevations(orientation, plateSpacingY)`:**
  - `"tier4-roots"`: Tier 1 = `+1.5s`, Tier 2 = `+0.5s`, Tier 3 = `-0.5s`, Tier 4 = `-1.5s`.
  - `"tier4-crown"`: Tier 4 = `+1.5s`, Tier 3 = `+0.5s`, Tier 2 = `-0.5s`, Tier 1 = `-1.5s`.
- **`interpolatePlateElevations(from, to, t, plateSpacingY)`:** Clamps `t` to `[0, 1]` and applies cubic ease-in-out (`4t³` for `t < 0.5`, `1 - (-2t + 2)³ / 2` for `t >= 0.5`), converging symmetrically at `y = 0` when `t = 0.5`.

### Subgraph Packing & Node Placement
- **`collectBucketsByTier(doc)`:** Groups nodes by `(tier, graphId)`, sorts subgraphs and nodes lexicographically by ID, and computes rectangular subgraph extents (`NODE_CELL_SIZE = 26`, `SUBGRAPH_INNER_MARGIN = 16`, `MIN_SUBGRAPH_EXTENT = 48`).
- **`packTierSubgraphs(...)`:** Arranges subgraph pads in a `ceil(sqrt(N))`-column grid on each tier's `XZ` plate and places nodes inside each subgraph pad using **`createMulberry32(seed)`** jitter clamped strictly inside the subgraph pad (`±radius`), stored in a null-prototype map (`Object.create(null)`).
- **Node Radii:** `subgraph -> 6`, `class -> 5`, all other `NodeKind` values -> `4`.

### 3D Cubic Bézier Edge Routing (`routeEdgeBezier`)
- **Self-loops (`source === target`):** Elevated arch (`archHeight = Math.max(12, radius * 3)`).
- **`cross-tier` edges:** Vertical S-curve between plates with control points at `p0.y + dy * 0.45` and `p3.y - dy * 0.45`.
- **Same-tier edges (`intra-graph` / `inter-graph`):** Horizontal chord-proportional arch (`inter-graph`: `clamp(chord * 0.22, 12, 48)`; `intra-graph`: `clamp(chord * 0.16, 8, 32)`).

---

## 3. Three.js Renderer (`src/scene/OntologySceneRenderer.ts`)

`OntologySceneRenderer` implements `RendererAdapter` and builds the interactive 3D scene graph inside `contentGroup` and `backdropGroup`.

### Scene Primitives
- **Tier Plates & Labels:** Translucent `BoxGeometry` slabs (`PLATE_THICKNESS = 2`, `opacity: 0.14`) in rectangular mode, or radial/Fresnel soft-cloud GLSL `ShaderMaterial` lenticular plates (`SOFT_CLOUD_VERTEX_SHADER`, `SOFT_CLOUD_FRAGMENT_SHADER`, plus outer `plateHalo` ring via `SOFT_CLOUD_HALO_FRAGMENT_SHADER`) with `EdgesGeometry` / `LineLoop` borders and `CanvasTexture` `Sprite` labels (`768x112`).
- **Subgraph Pads:** Recessed rectangular pads or elliptical soft-cloud `ShaderMaterial` regions (`SOFT_SUBGRAPH_FRAGMENT_SHADER`) showing `graphId` regions per tier.
- **Instanced Nodes & `move-xz` Dragging:** Grouped into one `THREE.InstancedMesh` per `NodeKind` (`class` -> `SphereGeometry`, `property` -> `OctahedronGeometry`, `shape` -> `BoxGeometry`, `event` -> `ConeGeometry`, `subgraph` -> `CylinderGeometry`, `instance` -> `IcosahedronGeometry`), updated in place via `setMatrixAt` and `setColorAt` for selection (`1.4x`), hover (`1.25x`), related (`1.15x`), dimmed states, and `"move-xz"` horizontal `THREE.Plane` ray-projected dragging (`manualOffsets` + `computeBoundingBox()`/`computeBoundingSphere()`).
- **Curved Edges & Tubular Neon Filament Glow:**
  - Each edge creates a 21-vertex (`EDGE_SEGMENTS = 20`) `THREE.Line` (`LineDashedMaterial` for `inter-graph`, `LineBasicMaterial` for `intra-graph` and `cross-tier`) plus a `GLOW_RADIAL_SEGMENTS = 6` tubular `THREE.Mesh` sheath (`glowRadius = 2.4` for `cross-tier`, `1.75` otherwise).
  - The custom GLSL `FILAMENT_GLOW_FRAGMENT_SHADER` computes view-facing rim falloff:
    ```glsl
    float facing = abs(dot(normalize(vNormalView), normalize(vViewDir)));
    float emanation = pow(facing, 2.35) * uOpacity;
    gl_FragColor = vec4(uColor, emanation);
    ```
  - Blending switches dynamically between `THREE.AdditiveBlending` (`space` / dark) and `THREE.NormalBlending` (`sky` / `light`) across both filament glow and soft-cloud shaders.

### Procedural Backdrops & GPU Lifecycle
- **Procedural Domes (`BACKDROP_DOME_RADIUS = 2600`):** `"space"` generates a `1024x512` seeded nebula `CanvasTexture` plus `420` `THREE.Points` stars; `"sky"` generates a blue sky gradient with `42` layered diffuse cloud puffs. Both domes disable raycasting (`raycast = () => {}`).
- **Animated Flip Loop:** `setOrientation()` animates over `FLIP_ANIMATION_DURATION_MS = 450` ms (or `0` ms if `reducedMotion: true`) and supports continuous mid-flight reversal without snapping.
- **Tracked GPU Disposal:** All allocations register in `trackedGeometries`, `trackedMaterials`, `trackedTextures`, and `backdropGeometries`/`backdropMaterials`/`backdropTextures`, disposed on `setDocument()`, `rebuildBackdrop()`, and `dispose()`. `getMetrics()` reports live counts and context/disposal flags.

---

## 4. Modular Stack Composition & I/O (`stackComposer.ts`, `moduleLoader.ts`, `stackIo.ts`)

### `OntologyStackState` & Composition (`src/model/stackComposer.ts`)
- **`OntologyStackState`:** Separates a 4-tier architecture into `tier1Foundation: OntologyLayerModule`, `tier2Middle: readonly OntologyLayerModule[]`, `tier3Domains: readonly OntologyLayerModule[]`, `tier4Graphs: readonly OntologyLayerModule[]`, and `crossLayerLinks: readonly OntologyEdge[]`.
- **`composeStack(stack)`:** Normalizes module tiers, deduplicates subgraph/node/edge IDs, prunes dangling cross-layer edges whose endpoints disappeared after a module swap (`prunedEdges`), validates the resulting `OntologySceneDocument` (`schemaVersion: "1.0.0"`), and emits diagnostics in `warnings`.
- **`extractStackFromDocument(doc)`:** Inverse operation splitting any flat `OntologySceneDocument` into per-tier `OntologyLayerModule` entries and `crossLayerLinks`.
- **Mutations:** `swapFoundationModule()`, `addOrReplaceTierModule()` (`"append"` | `"replace"`), `removeTierModule()`, `createKnowledgeGraph()`, `addNodeToKnowledgeGraph()` (with optional `rdf:type` link), `linkStackNodes()`, and `unlinkStackEdge()`.

### Module Parsing (`src/ingest/moduleLoader.ts`)
- **`parseOntologyModule(raw, targetTier, options?)`:** Auto-detects JSON-IR vs Turtle `.ttl`, validates under `DEFAULT_INGEST_LIMITS`, separates stub ancestor references (`node.tier < targetTier` with no outgoing edges, properties, description, or constraints) into `externalLinks`, and promotes remaining entities to `targetTier` inside a clean `OntologyLayerModule`.

### Stack Serialization, Editor Commands & Multi-Format Export (`stackIo.ts`, `editorCommands.ts`, `editorHistory.ts`)
- **Schema Versions:**
  - **`OntologySceneDocument` (`schemaVersion: "1.0.0"`):** Flat scene document consumed by `parseJsonIr`, `serializeSceneDocument`, `computeSceneLayout`, and `OntologySceneRenderer`.
  - **`OntologyStackBundle` (`schemaVersion: "stack-1.0.0"`):** Modular wrapper `{ schemaVersion: "stack-1.0.0", stack: OntologyStackState }` emitted by `saveStackToJson(stack)`, preserving `manualOffsets?: Record<string, NodeOffsetXZ>`.
- **`loadStackFromString(raw, limits?)`:** Enforces UTF-8 `maxPayloadBytes` upfront, then loads `"stack-1.0.0"` bundles directly (shape-checking every module node, module edge and cross-layer link with the Scene-IR validators `isValidNodeShape` and `isValidEdgeShape` before limits and composition; `null` in an optional field is treated as absent, and any other wrong type is refused with an error naming the module, the array and the index; then composing and validating under `maxNodes`/`maxEdges`), falls back to `parseJsonIr` + `extractStackFromDocument` for `"1.0.0"` Scene IR JSON, or parses `.ttl` via `parseTurtleSubset` + `extractStackFromDocument`.
- **`dumpStack(stack, format, options?)`:** Emits `"stack-json"`, `"scene-ir"`, `"turtle"` (canonical `@prefix` headers + optional `ogv:tier` / `ogv:graphId` / `ogv:nodeKind` metadata when `includeOgvMetadata: true`), or `"summary"` (human-readable tier & module breakdown).
- **`editorCommands.ts` & `editorHistory.ts`:** Pure transactional CRUD (`applyEditorOp`, `applyTransaction`, `previewDeleteNodeImpact`, `previewDeleteSubgraphImpact`) backed by an immutable snapshot stack (`DEFAULT_HISTORY_MAX_DEPTH = 100`, `DEFAULT_COALESCE_WINDOW_MS = 600`).
