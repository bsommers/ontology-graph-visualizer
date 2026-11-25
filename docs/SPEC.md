# Implementation Specification: 3D Four-Tier Ontology Multi-Graph Visualizer

## 1. Goal

Deliver an interactive 3D web visualizer for multiple interconnected graphs organized across a 4-tier ontology (Tier 1 BFO, Tier 2 Middle/CCO, Tier 3 Domain, Tier 4 Instance Knowledge Graphs). Each tier renders as a planar horizontal plate stacked along a vertical tree axis that flips smoothly so Tier 4 sits either as the **crown** (top) or the **roots** (bottom) of the tree. Users navigate freely in 3-space (rotate/orbit, zoom, pan, tilt) and click any node to inspect its full ontological properties, relationships, and cross-tier lineage inside a `lumagrid` detail panel.

## 2. Motivation (Measured)

- **Baseline (current state):** Greenfield scaffold (`0` layout/rendering modules). Existing specifications in `spec/hospitality-ontology-spec.md` and `spec/hospitality-ontology-build-spec.md` define a 4-tier Hospitality, IT & Security ontology spanning 4 tiers, 20+ domain/bridge/BFO classes, SHACL rules, and multi-domain instance subgraphs (`hotel-ops`, `smart-building-iot`, `security-network`) that cannot be inspected spatially or cross-traversed in raw Turtle/Markdown files.
- **Targets:**
  - **Determinism:** `0` coordinate drift across repeated layout runs with identical `OntologySceneDocument` + `LayoutConfig.seed`.
  - **Layout latency:** `< 100 ms` for `<= 1,000` nodes / `3,000` edges; `< 300 ms` for `<= 2,500` nodes / `6,000` edges in Node.
  - **Render frame budget:** `<= 16.6 ms` (60 FPS target) for `<= 2,500` nodes / `6,000` edges via instanced meshes.
  - **Flip transition:** `< 50 ms` state-to-animation start; deterministic cubic ease-in-out completing in `450 ms` (`0 ms` when `reducedMotion: true`).
  - **Pointer precision:** `<= 4 px` travel threshold (`CLICK_DRAG_THRESHOLD_PX = 4`) to separate node clicks from orbit/pan/tilt drags.
  - **Test coverage ratchet:** `>= 90%` line and `>= 85%` branch coverage on pure logic (`src/model/`, `src/ingest/`, `src/layout/`, `src/scene/cameraContract.ts`).

## 3. Current → Proposed Architecture

```text
Current:
  spec/ (markdown specs) ──► src/model/ontologyGraph.ts (tier contract + validator) ──► minimal App.tsx

Proposed:
  raw_inputs/ (.ttl/.json)
        │
        ▼
  src/ingest/       (parse + validate bounds + hospitality sample dataset)
        │
        ▼
  src/model/        (OntologySceneDocument, validation, lineage & edge classification)
        │
        ▼
  src/layout/       (4 vertical tier plates, crown↔roots flip, seeded subgraph XZ packing, 3D Bézier edges)
        │
        ▼
  src/scene/        (cameraContract.ts math + Three.js OntologySceneRenderer + optional RendererAdapter seam)
        │
        ▼
  src/ui/           (React + lumagrid ThemeProvider, WidgetContainer inspector, lumagrid/transforms analytics)
        │
        ▼
  output/           (deterministic exported JSON IR / snapshot artifacts)
```

### `lumagrid` and Optional `reagraph` Integration

- **`lumagrid` (`0.1.1`):**
  - `ThemeProvider` (`"dark" | "light" | "neon"`) wraps the application shell and drives plate/tier color tokens.
  - `WidgetContainer` hosts the **Node Detail Inspector** (properties, constraints, grouped incoming/outgoing edges, cross-tier lineage) and **Tier & Subgraph Summary** panel.
  - `lumagrid/transforms` (`aggregate`, `groupBy`) computes per-tier and per-subgraph node/edge counts with zero React coupling.
  - A `ChartPlugin` wrapper (`registerPlugin`) allows embedding the Three.js viewport inside `lumagrid`'s `ViewSwitcher` contract without coupling core 3D rendering to chart plugins.
- **`reagraph` (`reagraph.dev`, deferred):**
  - Not installed in the scaffold. `src/scene/` defines a `RendererAdapter` seam so a `reagraph` layout/renderer plugin can be added later without changing `src/model/`, `src/ingest/`, or `src/ui/`.

## 4. Contracts & Schemas

### 4.1 Core Ontology Graph IR (`src/model/ontologyGraph.ts`)

```ts
export type OntologyTier = 1 | 2 | 3 | 4;
export type TreeOrientation = "tier4-crown" | "tier4-roots";
export type NodeKind = "class" | "property" | "shape" | "instance" | "event" | "subgraph";
export type EdgeRelationKind = "intra-graph" | "inter-graph" | "cross-tier";

export interface TierSpec {
  readonly tier: OntologyTier;
  readonly id: "bfo" | "middle" | "domain" | "instance";
  readonly label: string;
}

export interface SubgraphDescriptor {
  readonly id: string;
  readonly label: string;
  readonly tier: OntologyTier;
  readonly domain?: string;
  readonly colorToken?: string;
  readonly description?: string;
}

export interface OntologyNode {
  readonly id: string;
  readonly uri?: string;
  readonly label: string;
  readonly tier: OntologyTier;
  readonly graphId: string;
  readonly kind: NodeKind;
  readonly description?: string;
  readonly properties: Readonly<Record<string, string | number | boolean | readonly string[]>>;
  readonly constraints?: readonly string[];
  readonly sourceRef?: string;
}

export interface OntologyEdge {
  readonly id: string;
  readonly source: string;
  readonly target: string;
  readonly predicate: string;
  readonly label?: string;
  readonly directed: boolean;
  readonly metadata?: Readonly<Record<string, string | number | boolean>>;
}

export interface OntologySceneDocument {
  readonly schemaVersion: "1.0.0";
  readonly id: string;
  readonly title: string;
  readonly graphs: readonly SubgraphDescriptor[];
  readonly nodes: readonly OntologyNode[];
  readonly edges: readonly OntologyEdge[];
}

export type ValidationErrorCode =
  | "INVALID_SCHEMA_VERSION"
  | "EMPTY_NODE_ID"
  | "DUPLICATE_NODE_ID"
  | "INVALID_TIER"
  | "UNKNOWN_GRAPH_ID"
  | "EMPTY_EDGE_ID"
  | "DUPLICATE_EDGE_ID"
  | "DANGLING_SOURCE"
  | "DANGLING_TARGET"
  | "NODE_LIMIT_EXCEEDED"
  | "EDGE_LIMIT_EXCEEDED";

export interface ValidationIssue {
  readonly code: ValidationErrorCode;
  readonly message: string;
  readonly entityId?: string;
}

export interface ValidationResult {
  readonly ok: boolean;
  readonly issues: readonly ValidationIssue[];
}

export interface NodeDetailSnapshot {
  readonly node: OntologyNode;
  readonly graph: SubgraphDescriptor | null;
  readonly incoming: Readonly<Record<EdgeRelationKind, readonly OntologyEdge[]>>;
  readonly outgoing: Readonly<Record<EdgeRelationKind, readonly OntologyEdge[]>>;
  readonly tierLineage: Readonly<Record<OntologyTier, readonly OntologyNode[]>>;
}

export function validateSceneDocument(
  doc: OntologySceneDocument,
  limits?: IngestLimits,
): ValidationResult;

export function classifyEdge(
  doc: Pick<OntologySceneDocument, "nodes">,
  edge: OntologyEdge,
): EdgeRelationKind | null;

export function getNodeDetail(
  doc: OntologySceneDocument,
  nodeId: string,
): NodeDetailSnapshot | null;
```

### 4.2 Ingestion Seam (`src/ingest/loader.ts`)

```ts
export interface IngestLimits {
  readonly maxNodes: number;        // default: 10_000
  readonly maxEdges: number;        // default: 40_000
  readonly maxPayloadBytes: number; // default: 10 * 1024 * 1024
}

export type ParseResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: string; readonly issues: readonly ValidationIssue[] };

export interface OntologyLoaderContract {
  readonly format: "json-ir" | "turtle-ttl";
  parse(raw: string, limits?: IngestLimits): ParseResult<OntologySceneDocument>;
}

export function buildHospitalitySampleDocument(): OntologySceneDocument;
```

`buildHospitalitySampleDocument()` encodes the 4-tier Hospitality, IT & Security ontology from `spec/hospitality-ontology-build-spec.md`:
- **Tier 1 (BFO):** `bfo:Continuant`, `bfo:MaterialEntity`, `bfo:GenericallyDependentContinuant`, `bfo:InformationContentEntity`, `bfo:Role`, `bfo:Process`, `bfo:TemporalRegion`.
- **Tier 2 (CCO):** `cco:Person`, `cco:Facility`, `cco:Artifact`, `cco:NetworkNode`, `cco:IoTDevice`, `cco:AuthenticationToken`, `cco:AuditLog`, `cco:AccessControlPolicy`.
- **Tier 3 (Domain subgraphs):** `hosp-domain` (`hosp:Guest`, `hosp:Room`, `hosp:Reservation`, `hosp:CheckInEvent`, `hosp:CheckOutEvent`) and `iot-sec-domain` (`hosp:SmartLock`, `hosp:HVACController`, `hosp:LightingSystem`, `hosp:MobileKey`, `hosp:GuestVLAN`, `shacl:HospitalityRules`).
- **Tier 4 (Interconnected Instance Graphs):**
  - `hotel-ops`: `guest_jane_doe`, `res_8841`, `Room_204`, `Room_205`, `Room_206`, `CheckIn_8841`.
  - `smart-building-iot`: `Door_Lock_204`, `Thermostat_204`, `Lighting_204`, `MobileKey_441`.
  - `security-network`: `Guest_VLAN_204`, `POS_VLAN`, `BackOffice_VLAN`, `AuditLog_99204`.

### 4.3 Vertical-Plate Tree Layout & Crown/Roots Flip (`src/layout/plateTreeLayout.ts`)

Coordinate frame: right-handed Y-up (`X` width, `Y` vertical tree axis, `Z` depth). Each ontology tier sits on a horizontal planar plate in the `XZ` plane stacked along `Y`.

```ts
export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface LayoutConfig {
  readonly orientation: TreeOrientation;
  readonly plateSpacingY: number;  // default: 120
  readonly platePadding: number;   // default: 40
  readonly subgraphGap: number;    // default: 36
  readonly seed: number;           // default: 42
  readonly reducedMotion: boolean; // default: false
}

export interface PlateGeometry {
  readonly tier: OntologyTier;
  readonly y: number;
  readonly width: number;
  readonly depth: number;
  readonly nodeCount: number;
  readonly graphIds: readonly string[];
}

export interface SubgraphRegionGeometry {
  readonly graphId: string;
  readonly tier: OntologyTier;
  readonly center: Vec3;
  readonly width: number;
  readonly depth: number;
}

export interface PositionedNode {
  readonly id: string;
  readonly tier: OntologyTier;
  readonly graphId: string;
  readonly position: Vec3;
  readonly radius: number;
}

export interface RoutedEdge {
  readonly id: string;
  readonly source: string;
  readonly target: string;
  readonly relationKind: EdgeRelationKind;
  readonly controlPoints: readonly [Vec3, Vec3, Vec3, Vec3];
}

export interface SceneLayoutResult {
  readonly orientation: TreeOrientation;
  readonly plates: Readonly<Record<OntologyTier, PlateGeometry>>;
  readonly subgraphs: readonly SubgraphRegionGeometry[];
  readonly nodes: Readonly<Record<string, PositionedNode>>;
  readonly edges: readonly RoutedEdge[];
  readonly bounds: { readonly min: Vec3; readonly max: Vec3 };
}

export function computePlateElevations(
  orientation: TreeOrientation,
  plateSpacingY: number,
): Readonly<Record<OntologyTier, number>>;

export function interpolatePlateElevations(
  from: TreeOrientation,
  to: TreeOrientation,
  t: number,
  plateSpacingY: number,
): Readonly<Record<OntologyTier, number>>;

export function computeSceneLayout(
  doc: OntologySceneDocument,
  config: LayoutConfig,
): SceneLayoutResult;
```

**Plate Elevation Rules:**
- `"tier4-roots"` (Tier 4 at bottom / roots; Tier 1 at top):
  - Tier 1 = `+1.5 * plateSpacingY`
  - Tier 2 = `+0.5 * plateSpacingY`
  - Tier 3 = `-0.5 * plateSpacingY`
  - Tier 4 = `-1.5 * plateSpacingY`
- `"tier4-crown"` (Tier 4 at top / crown; Tier 1 at bottom / trunk base):
  - Tier 4 = `+1.5 * plateSpacingY`
  - Tier 3 = `+0.5 * plateSpacingY`
  - Tier 2 = `-0.5 * plateSpacingY`
  - Tier 1 = `-1.5 * plateSpacingY`
- `interpolatePlateElevations(from, to, t, plateSpacingY)` clamps `t` to `[0, 1]`, applies cubic ease-in-out, returns exact `computePlateElevations(from, ...)` at `t <= 0` and exact `computePlateElevations(to, ...)` at `t >= 1`, and is symmetric at `t = 0.5` (`y === 0` for all tiers).

### 4.4 3-Space Camera, Navigation & Picking (`src/scene/cameraContract.ts`)

```ts
export const CLICK_DRAG_THRESHOLD_PX = 4;

export interface CameraPose {
  readonly target: Vec3;
  readonly distance: number;
  readonly azimuthRad: number;
  readonly polarRad: number;
  readonly tiltRad: number; // camera roll / horizon tilt around view axis
  readonly fovDeg: number;
}

export interface CameraBounds {
  readonly minDistance: number;
  readonly maxDistance: number;
  readonly minPolarRad: number; // > 0 (e.g. 0.05) to prevent pole singularity
  readonly maxPolarRad: number; // < Math.PI (e.g. Math.PI - 0.05)
  readonly minTiltRad: number;  // -Math.PI / 2
  readonly maxTiltRad: number;  // +Math.PI / 2
}

export type CameraPreset =
  | "isometric"
  | "top-plate"
  | "side-tree"
  | "roots-up"
  | "focus-selection";

export interface WorldCameraTransform {
  readonly position: Vec3;
  readonly target: Vec3;
  readonly up: Vec3;
}

export type HitResult =
  | { readonly kind: "node"; readonly nodeId: string; readonly distance: number }
  | { readonly kind: "plate"; readonly tier: OntologyTier; readonly distance: number }
  | { readonly kind: "none" };

export interface SelectionState {
  readonly selectedNodeId: string | null;
  readonly hoveredNodeId: string | null;
  readonly visibleTiers: Readonly<Record<OntologyTier, boolean>>;
  readonly visibleGraphIds: readonly string[] | "all";
  readonly orientation: TreeOrientation;
}

export class CameraController {
  constructor(initialPose?: Partial<CameraPose>, bounds?: Partial<CameraBounds>);
  getPose(): CameraPose;
  rotate(deltaAzimuthRad: number, deltaPolarRad: number): CameraPose;
  zoom(factor: number): CameraPose;
  pan(deltaRight: number, deltaUp: number): CameraPose;
  tilt(deltaTiltRad: number): CameraPose;
  resetTilt(): CameraPose;
  applyPreset(preset: CameraPreset, boundsBox: { min: Vec3; max: Vec3 }, orientation: TreeOrientation): CameraPose;
  focusNode(position: Vec3, distance?: number): CameraPose;
  toWorldTransform(): WorldCameraTransform;
}

export function isPointerClick(
  downX: number,
  downY: number,
  upX: number,
  upY: number,
  thresholdPx?: number,
): boolean;
```

### 4.5 Uniform Interaction Surfaces

| Capability | Pointer / Mouse | Keyboard | UI Controls | Programmatic API |
|---|---|---|---|---|
| **Free 3-space rotate** | Left-drag | `W`/`A`/`S`/`D` or `Shift+Arrows` | Orbit reset button | `camera.rotate(dAz, dPol)` |
| **Zoom** | Scroll wheel / pinch | `+` / `-` | `+` / `-` toolbar buttons | `camera.zoom(factor)` |
| **Pan** | Right-drag / Middle-drag / `Shift+Left-drag` | Arrow keys | Center view button | `camera.pan(dx, dy)` |
| **Tilt (horizon roll)** | `Alt+Left-drag` | `Q` / `E` (`0` resets) | Tilt slider + Reset | `camera.tilt(dTilt)` |
| **Flip tree (Crown ↔ Roots)** | — | `F` | Orientation toggle (`Tier 4 Crown` / `Tier 4 Roots`) | `store.toggleOrientation()` |
| **Inspect node detail** | Left-click node (`travel <= 4 px`) | `Enter` on focused item | Click neighbor/lineage link in Inspector | `store.selectNode(nodeId)` |
| **Clear selection** | Left-click empty background | `Escape` | Close button on Inspector | `store.selectNode(null)` |
| **Camera presets** | Double-click background (reset) | `R` (iso), `1`–`4` presets | Preset pills (`Iso`, `Top`, `Side`, `Roots-Up`) | `camera.applyPreset(...)` |
| **Filter tier plate** | — | `Shift+1`..`Shift+4` | Tier chips (`T1`..`T4`) | `store.toggleTier(tier)` |

## 5. Global Constraints

1. **Unidirectional module graph:** `model` imports nothing internal; `ingest` imports `model`; `layout` imports `model`; `scene` imports `model` and `layout`; `ui` imports `model`, `ingest`, `layout`, `scene`, and `lumagrid`.
2. **Headless pure core:** `src/model/`, `src/ingest/`, `src/layout/`, and `src/scene/cameraContract.ts` must execute in Node (`vitest` `environment: "node"`) with zero `window`/`document`/WebGL references.
3. **Deterministic geometry:** Given equal `OntologySceneDocument` and `LayoutConfig.seed`, `computeSceneLayout` emits identical floating-point coordinates.
4. **Untrusted input safety:** Enforce `IngestLimits` before graph allocation; reject invalid inputs with typed `ValidationIssue` entries; render all node labels, descriptions, and URIs strictly as React text nodes (never `dangerouslySetInnerHTML` or raw HTML templates).
5. **GPU lifecycle & graceful degradation:** `OntologySceneRenderer` must track and `dispose()` every `BufferGeometry`, `Material`, and `WebGLRenderer` on reload/unmount, and surface a non-crashing fallback notice on `webglcontextlost` or missing WebGL context.
6. **Zero-warning gate:** `tsc --noEmit` and `eslint . --max-warnings 0` must pass cleanly.
7. **Read-only reference specs:** Never modify files under `spec/`. Keep `raw_inputs/` and `output/` gitignored except `README.md`.

## 6. Pre-Build Exhaustive Test Matrix

| ID | Dimension | Scenario & Input | Expected Outcome | Tier | Target Test File |
|---|---|---|---|---|---|
| `TC-01` | Happy Path | Boot `src/index.ts`, `three`, and `lumagrid/transforms`; verify `ONTOLOGY_TIERS` | 4 sequential tiers `[1, 2, 3, 4]`, core symbols defined | `smoke` | `tests/smoke/scaffold.test.ts` |
| `TC-02` | Happy Path | Validate 4-tier graph & `buildHospitalitySampleDocument()` | `ok: true`, all 4 tiers populated, all 3 Tier-4 subgraphs connected | `unit` | `tests/unit/hospitality-sample.test.ts` |
| `TC-03` | Happy Path | `computePlateElevations` for `"tier4-roots"` vs `"tier4-crown"` | Strictly monotonic ordering inverted between modes; `t=0`, `t=0.5`, `t=1` exact | `unit` | `tests/unit/plate-layout.test.ts` |
| `TC-04` | Happy Path | `computeSceneLayout` on multi-subgraph 4-tier document | All nodes inside their subgraph/tier plate bounds; zero subgraph AABB overlap | `unit` | `tests/unit/plate-layout.test.ts` |
| `TC-05` | Happy Path | `CameraController` `rotate`, `zoom`, `pan`, `tilt`, `applyPreset`, `focusNode` | World transform finite, `tiltRad` rotates `up` vector, `focusNode` centers target | `unit` | `tests/unit/camera-contract.test.ts` |
| `TC-06` | Happy Path | `getNodeDetail(doc, "MobileKey_441")` | Returns node, parent graph, grouped `intra-graph`/`inter-graph`/`cross-tier` edges, tier lineage | `unit` | `tests/unit/graph-model.test.ts` |
| `TC-07` | Boundary | `0` nodes, `1` node, empty Tier-3 plate, self-loop edge, Unicode labels | Valid empty/minimal plate geometry; no `NaN` or division by zero | `unit` | `tests/unit/plate-layout.test.ts` |
| `TC-08` | Boundary | Pointer travel at `3.9 px`, `4.0 px`, `4.1 px`; camera polar/zoom/tilt at bounds | `<= 4 px` is click, `4.1 px` is drag; polar/zoom/tilt clamp without singularity | `unit` | `tests/unit/camera-contract.test.ts` |
| `TC-09` | Negative / Adversarial | Invalid `schemaVersion`, duplicate/empty IDs, tier `0`/`5`/`NaN`, unknown `graphId`, dangling edge | `ok: false` with exact `ValidationErrorCode` and `entityId` | `unit` | `tests/unit/graph-model.test.ts` |
| `TC-10` | Security / Bounds | Oversized payload (`> maxPayloadBytes`), node/edge count over limits, `<script>`/`javascript:` labels | Parser rejects limit breaches with `NODE_LIMIT_EXCEEDED`/`EDGE_LIMIT_EXCEEDED`; XSS strings stay inert | `security` | `tests/security/ingest-bounds.test.ts` |
| `TC-11` | Idempotency | Flip `"tier4-roots"` → `"tier4-crown"` → `"tier4-roots"`; repeat layout twice | Exact bit-identical node/plate coordinates | `unit` | `tests/unit/plate-layout.test.ts` |
| `TC-12` | Integration | `lumagrid/transforms` aggregation + React inspector rendering on clicked node | `WidgetContainer` renders node metadata, properties, and clickable neighbor edges | `integration` | `tests/integration/inspector-ui.test.tsx` |
| `TC-13` | Integration | `raw_inputs/` sample `.ttl` / `.json` ingestion → `output/` normalized JSON IR round-trip | Round-tripped JSON passes `validateSceneDocument` and yields identical layout | `integration` | `tests/integration/ingest-pipeline.test.ts` |
| `TC-14` | Performance | `computeSceneLayout` on `1,000` nodes / `3,000` edges and `2,500` nodes / `6,000` edges | `< 100 ms` (1k) and `< 300 ms` (2.5k); all coordinates finite | `perf` | `tests/perf/layout-budget.test.ts` |
| `TC-15` | Stress | `100` rapid orientation flips + `500` interleaved `rotate`/`zoom`/`pan`/`tilt` steps | Zero `NaN`/`Infinity`; camera distance/polar/tilt remain within bounds | `stress` | `tests/stress/navigation-flip.test.ts` |
| `TC-16` | Torture / Fault | WebGL unavailable / `webglcontextlost`; corrupt dataset load after valid scene; 20x reload/unmount | Graceful fallback rendered; prior scene preserved on bad load; `0` undisposed GPU geometries | `torture` | `tests/torture/webgl-lifecycle.test.ts` |
| `TC-17` | System E2E | Full app flow: load Hospitality ontology → orbit/tilt → click `Room_204` → inspect → press `F` flip | Inspector updates to `Room_204`, tree inverts crown↔roots, zero console/page errors | `system` | `tests/system/visualizer-e2e.test.ts` |

## 7. Tasks

### Task 1: Expand Core Ontology Scene Model & Detail Query Contracts
**Files:** modify `src/model/ontologyGraph.ts`, `src/index.ts`; test `tests/unit/graph-model.test.ts`, `tests/security/ingest-bounds.test.ts`
**Produces:** `OntologySceneDocument`, `ValidationIssue`, `validateSceneDocument`, `classifyEdge`, `getNodeDetail`
- [ ] Write failing unit and security test cases (`TC-06`, `TC-09`, `TC-10` model checks) before editing `src/model/`.
- [ ] Implement full `OntologySceneDocument`, `ValidationIssue`, edge classification, and lineage extraction in `src/model/ontologyGraph.ts`.
- [ ] Verify: `scripts/verify.sh --only unit:graph-model security:ingest-bounds`

### Task 2: Implement Ingestion Seam & Hospitality 4-Tier Sample Dataset
**Files:** create `src/ingest/loader.ts`, `src/ingest/hospitalitySample.ts`; test `tests/unit/hospitality-sample.test.ts`, `tests/security/ingest-bounds.test.ts`
**Produces:** `OntologyLoaderContract`, `IngestLimits`, `parseJsonIr`, `buildHospitalitySampleDocument`
- [ ] Write failing tests (`TC-02`, `TC-10` payload/limit checks) referencing `src/ingest/` contracts.
- [ ] Implement size-bounded JSON-IR parser and the Hospitality, IT & Security 4-tier interconnected multi-graph dataset grounded in `spec/hospitality-ontology-build-spec.md`.
- [ ] Verify: `scripts/verify.sh --only unit:hospitality-sample security:ingest-bounds`

### Task 3: Implement Deterministic 3D Vertical-Plate Tree Layout & Flip Math
**Files:** create `src/layout/plateTreeLayout.ts`; test `tests/unit/plate-layout.test.ts`, `tests/perf/layout-budget.test.ts`
**Produces:** `computePlateElevations`, `interpolatePlateElevations`, `computeSceneLayout`
- [ ] Write failing tests (`TC-03`, `TC-04`, `TC-07`, `TC-11`, `TC-14`) before implementing layout math.
- [ ] Implement deterministic seeded subgraph packing on XZ tier plates, vertical Y elevation mapping for `"tier4-crown"` / `"tier4-roots"`, cubic flip interpolation, and 3D Bézier edge routing.
- [ ] Verify: `scripts/verify.sh --only unit:plate-layout perf:layout-budget`

### Task 4: Implement 3-Space Camera Controller & Pointer Click Disambiguation
**Files:** create `src/scene/cameraContract.ts`; test `tests/unit/camera-contract.test.ts`, `tests/stress/navigation-flip.test.ts`
**Produces:** `CameraController`, `CLICK_DRAG_THRESHOLD_PX`, `isPointerClick`, `CameraPose`, `SelectionState`
- [ ] Write failing tests (`TC-05`, `TC-08`, `TC-15`) covering orbit, zoom, pan, tilt, presets, focus, clamping, and click threshold.
- [ ] Implement `CameraController` using quaternion/basis-vector math free of DOM dependencies.
- [ ] Verify: `scripts/verify.sh --only unit:camera-contract stress:navigation-flip`

### Task 5: Build Three.js 3D Renderer (`OntologySceneRenderer`) & Lifecycle Guards
**Files:** create `src/scene/OntologySceneRenderer.ts`, `src/scene/rendererAdapter.ts`; test `tests/torture/webgl-lifecycle.test.ts`
**Produces:** `RendererAdapter` seam, `OntologySceneRenderer` (tier plates, subgraph pads, instanced nodes, curved edges, flip animation loop, raycast picking, `dispose()`, `webglcontextlost` handler)
- [ ] Write failing torture/lifecycle tests (`TC-16`) using an injected Three.js/WebGL seam (`designing-testable-seams`).
- [ ] Implement `OntologySceneRenderer` with explicit geometry/material/renderer tracking and clean disposal.
- [ ] Verify: `scripts/verify.sh --only torture:webgl-lifecycle`

### Task 6: Build React + `lumagrid` Interactive Viewport, Flip Toolbar & Node Detail Inspector
**Files:** create `src/ui/VisualizerShell.tsx`, `src/ui/NodeInspectorPanel.tsx`, `src/ui/TierAnalyticsPanel.tsx`, `src/ui/useVisualizerStore.ts`; update `src/App.tsx`; test `tests/integration/inspector-ui.test.tsx`
**Produces:** Complete interactive UI with `lumagrid` `ThemeProvider` + `WidgetContainer` + `lumagrid/transforms`, flip toggle (`F`), 3-space controls/presets, tier filters, and click-to-inspect node details
- [ ] Write failing integration tests (`TC-12`) verifying `lumagrid` inspector rendering, neighbor traversal clicks, and XSS-safe text rendering.
- [ ] Implement UI components and keyboard bindings matching Section 4.5.
- [ ] Verify: `scripts/verify.sh --only integration:inspector-ui`

### Task 7: Add Turtle (`.ttl`) Subset Adapter & `raw_inputs/` → `output/` Export Pipeline
**Files:** create `src/ingest/turtleLoader.ts`, `scripts/export-ir.ts`; test `tests/integration/ingest-pipeline.test.ts`
**Produces:** Minimal safe `.ttl` ontology parser for 4-tier RDF graphs and reproducible export script writing normalized JSON IR into `output/`
- [ ] Write failing integration tests (`TC-13`) for `.ttl` → JSON IR → `output/` round-trip determinism.
- [ ] Implement `.ttl` subset loader (with `IngestLimits`) and export CLI script.
- [ ] Verify: `scripts/verify.sh --only integration:ingest-pipeline`

### Task 8: End-to-End System Verification & Full Pre-Release Gate
**Files:** create `tests/system/visualizer-e2e.test.ts`
**Produces:** Verified end-to-end user journey (`TC-17`) and full green `scripts/verify.sh`
- [ ] Write system test `tests/system/visualizer-e2e.test.ts` covering load, rotate/tilt, node click detail, and crown↔roots flip.
- [ ] Run full verification gate and production build: `scripts/verify.sh && pnpm run build`.

## 8. Threat & Failure Model

| Threat / Failure Mode | Likelihood | Impact | Mitigation |
|---|---|---|---|
| **Oversized or cyclic ontology payload causes OOM / hang** | Med | High | Enforce `IngestLimits` (`maxPayloadBytes`, `maxNodes`, `maxEdges`) upfront before graph/layout allocation; reject cleanly with `ValidationIssue`. |
| **Untrusted labels or URIs inject HTML/JS (XSS)** | Med | High | Render all labels, predicates, descriptions, and URIs strictly as React text nodes; reject `javascript:`/`data:` schemes in clickable external URI links. |
| **WebGL unsupported or `webglcontextlost` mid-session** | Med | High | Detect context availability/loss in `OntologySceneRenderer`, keep React store intact, and show accessible fallback/recovery UI instead of throwing. |
| **Polar gimbal singularity or `NaN` in 3-space orbit/tilt** | Med | Med | Clamp `polarRad` strictly inside `(0, PI)`, `tiltRad` inside `[-PI/2, PI/2]`, `distance` inside `[min, max]`, and assert finiteness in `toWorldTransform()`. |
| **GPU memory leak across dataset reloads or tree flips** | High | Med | Track all allocated `BufferGeometry` and `Material` instances and invoke `.dispose()` deterministically on reload and component unmount. |

## 9. Verification Plan

After each task and before completion, run:
```bash
scripts/verify.sh --quick       # Fast gate: lint (typecheck + eslint) + smoke + unit
scripts/verify.sh               # Full gate: all discovered tiers (smoke..security)
pnpm run build                  # Typecheck + Vite production bundle
```

Expected output contract:
- `scripts/verify.sh --quick` prints `PASS <N>/<N> <secs>s` (exit `0`).
- `scripts/verify.sh` prints `PASS <N>/<N> <secs>s` (exit `0`) and updates `target/verify/{STATUS,summary.tsv,report.md,junit.xml}`.
