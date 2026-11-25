# Rebuild Specification: 3D Four-Tier Ontology Multi-Graph Visualizer

> **Audience:** Zero-context autonomous coding agent.
> **Contract:** Everything required to continue from the existing scaffold or rebuild this repository from scratch is specified below. Do not invent competing schemas, bypass verification gates, or modify files under `spec/`.

---

## 1. Executive Mission & Scope

Build a general-purpose, interactive 3D web visualizer for **multiple interconnected graphs organized across a 4-tier ontology**:

1. **Tier 1 — Upper Foundation (BFO):** Basic Formal Ontology (ISO/IEC 21838-2) separating physical continuants, generically dependent continuants, qualities/roles, processes, and temporal regions.
2. **Tier 2 — Middle Tier (CCO):** Common Core Ontologies bridging enterprise, IT infrastructure, and cybersecurity concepts (`Person`, `Facility`, `Artifact`, `NetworkNode`, `IoTDevice`, `AuthenticationToken`, `AuditLog`, `AccessControlPolicy`).
3. **Tier 3 — Domain Ontology:** Industry-specific OWL/SHACL classes, properties, and rules (grouped into domain subgraphs).
4. **Tier 4 — Instance Knowledge Graphs:** Live operational multi-graph instances and events governed by the upper tiers.

### Core Visual & Interactive Capabilities

- **Stacked Planar Tier Plates Along a Vertical Tree Axis:** Each tier renders as a horizontal translucent plate in the `XZ` plane stacked vertically along `Y`. Multiple interconnected subgraphs sit as distinct non-overlapping regions on their tier plate, connected by both intra-tier (`intra-graph`, `inter-graph`) and `cross-tier` 3D Bézier edges.
- **Reversible Tree Orientation (Crown ↔ Roots Flip):** Users can flip the vertical tree axis cleanly at any time between:
  - `"tier4-crown"`: Tier 4 instance graphs sit at the **top** (crown); Tier 1 BFO sits at the **bottom** (trunk base).
  - `"tier4-roots"`: Tier 4 instance graphs sit at the **bottom** (roots); Tier 1 BFO sits at the **top** (apex).
- **Free 3-Space Navigation:** Smooth, bounded 3-space camera controls supporting **rotate/orbit**, **zoom**, **pan**, and **horizon roll/tilt**, plus quick camera presets and node focus framing.
- **Click-to-Inspect Node Details:** Clicking any 3D node (distinguished from drag by `<= 4 px` pointer travel) opens a structured detail panel (`lumagrid` `WidgetContainer`) displaying properties, constraints, incoming/outgoing edges grouped by relation kind, and cross-tier ontological lineage.

### Scope Boundary

- **In scope:** General-purpose 4-tier ontology 3D visualizer (`src/`, `tests/`, `scripts/`, `docs/`, `raw_inputs/`, `output/`), using the Hospitality, IT & Security 4-tier ontology in `spec/` as the first built-in dataset and ingestion target.
- **Out of scope:** Building the FastAPI, Apache Jena Fuseki, Redis Streams, or `pyshacl` backend server described in `spec/hospitality-ontology-spec.md`.

---

## 2. Operating Modes for the Receiving Agent

Choose the mode matching the workspace state you inherit:

### Mode A: Continue From Existing Scaffold (Default)

1. Run `pnpm install` (if `node_modules/` is absent) and `bash scripts/verify.sh --quick`.
2. Confirm `PASS 3/3` (`lint`, `smoke:scaffold`, `unit:graph-model`) and `pnpm run build` succeed.
3. Read `docs/CHECKPOINT.md` and begin at **Task 1** in Section 8.

### Mode B: Clean-Room Rebuild From Scratch

1. Preserve `spec/` untouched if present.
2. Execute **Phase 0 (Scaffold)** in Section 8 to create the directory tree, toolchain configs, `.gitignore`, `scripts/verify.sh`, and day-one smoke/unit tests.
3. Run `pnpm install && bash scripts/verify.sh --quick && pnpm run build` until green, then execute **Tasks 1–8**.

---

## 3. Verified Stack, Pinned Dependencies & Known Pitfalls

### Pinned Toolchain (`package.json`)

- **Runtime / Package Manager:** Node `>=22.0.0`, `pnpm` (`12.21.0`), ESM (`"type": "module"`).
- **Dependencies (exact pins):**
  - `lumagrid`: `"0.1.1"` (`https://github.com/bsommers/lumagrid`)
  - `react`: `"19.3.1"`
  - `react-dom`: `"19.3.0"`
  - `three`: `"0.187.0"`
- **DevDependencies (exact pins):**
  - `@eslint/js`: `"10.0.1"`
  - `@types/react`: `"19.3.1"`
  - `@types/react-dom`: `"19.3.0"`
  - `@types/three`: `"0.187.0"`
  - `@vitejs/plugin-react`: `"6.3.0"`
  - `@vitest/coverage-v8`: `"5.1.1"`
  - `eslint`: `"10.15.0"`
  - `eslint-plugin-react-hooks`: `"7.1.1"`
  - `globals`: `"17.14.0"`
  - `typescript`: `"5.9.3"`
  - `typescript-eslint`: `"8.74.0"`
  - `vite`: `"8.3.8"`
  - `vitest`: `"5.1.1"`

### Deferred Optional Dependencies (Do Not Install Speculatively)

- `reagraph` (`reagraph.dev`): Deferred behind the `RendererAdapter` interface in `src/scene/rendererAdapter.ts`.
- TanStack (`@tanstack/react-router`, `@tanstack/react-query`): Deferred until multi-route views or live SPARQL endpoint polling are added.

### Verified Pitfalls (Already Observed & Resolved)

1. **`typescript` pinned to `5.9.3`:** `typescript-eslint@8.74.0` requires `typescript >=4.8.4 <6.1.0`. Do not bump `typescript` to `7.x` without upgrading `typescript-eslint`.
2. **Extensionless relative imports (`TS5097`):** `tsconfig.json` uses `"moduleResolution": "bundler"` and `"noEmit": true` without `allowImportingTsExtensions`. Always write extensionless relative imports (`from "./model/ontologyGraph"`, `from "./App"`, `from "../../src/index"`), never `.ts`/`.tsx` extensions in static imports.
3. **`lumagrid` in headless Node tests:** `lumagrid@0.1.1` lists optional peer dependencies (`d3`, `recharts`, `@nivo/bar`) that are not installed. In Node Vitest suites (`environment: "node"`), import pure helpers from `"lumagrid/transforms"` (`TransformPipeline`, `aggregate`, `flatten`, `geoNormalize`, `groupBy`, `pivot`). Use React/UI exports (`ThemeProvider`, `WidgetContainer`, `ViewSwitcher`, `registerPlugin`) in browser/jsdom tests or `src/ui/`.
4. **Ignore rules & empty directories:** `raw_inputs/*` and `output/*` must be gitignored except `!raw_inputs/README.md` and `!output/README.md`. Empty `tests/<tier>/` directories require `.gitkeep` until populated with test files.
5. **Repo-relative paths only:** Never hardcode machine-specific paths in code, scripts, configs, or docs.

---

## 4. Repository Layout & Unidirectional Architecture

### Directory Contract

| Path | Purpose | Git Policy |
|---|---|---|
| `src/model/` | Pure 4-tier ontology IR, validation, edge classification, node detail snapshots | Tracked |
| `src/ingest/` | Bounded JSON-IR & Turtle (`.ttl`) loaders + built-in Hospitality sample dataset | Tracked |
| `src/layout/` | Deterministic vertical-plate geometry, crown↔roots flip math, subgraph XZ packing, 3D Bézier edge routing | Tracked |
| `src/scene/` | Pure 3-space `CameraController` math + Three.js `OntologySceneRenderer` + `RendererAdapter` seam | Tracked |
| `src/ui/` | React + `lumagrid` shell, toolbar, Tier Analytics, Node Detail Inspector, store | Tracked |
| `src/App.tsx`, `src/main.tsx`, `src/index.ts` | Thin entry points and public barrel exports | Tracked |
| `tests/<tier>/` | Auto-discovered suites: `smoke/`, `unit/`, `integration/`, `system/`, `perf/`, `stress/`, `torture/`, `security/`, plus `fixtures/` | Tracked |
| `scripts/` | `verify.sh` verification runner + `export-ir.ts` pipeline script | Tracked |
| `docs/` | `SPEC.md`, `CHECKPOINT.md`, `adr/0001-toolchain-and-architecture.md` | Tracked |
| `spec/` | Read-only Hospitality 4-tier reference specs (`hospitality-ontology-spec.md`, `hospitality-ontology-build-spec.md`) | Tracked (read-only) |
| `raw_inputs/` | Read-only source ontologies (`.ttl`, `.owl`, `.shacl.ttl`, `.json`) | Ignored except `README.md` |
| `output/` | Reproducible generated IRs, scene exports, snapshots | Ignored except `README.md` |
| `target/verify/` | Verification `STATUS`, `summary.tsv`, `report.md`, `junit.xml`, and per-stage logs | Ignored (`target/`) |

### Unidirectional Dependency Graph

```text
raw_inputs/ (.ttl / .json)
      │
      ▼
src/ingest/   ──► imports only: src/model/
      │
      ▼
src/model/    ──► imports nothing internal (zero DOM/WebGL)
      ▲
      │
src/layout/   ──► imports only: src/model/ (zero DOM/WebGL)
      ▲
      │
src/scene/    ──► cameraContract.ts (zero DOM/WebGL) + OntologySceneRenderer.ts (Three.js)
      ▲           imports: src/model/, src/layout/
      │
src/ui/       ──► React + lumagrid (ThemeProvider, WidgetContainer, lumagrid/transforms)
      │           imports: src/model/, src/ingest/, src/layout/, src/scene/, lumagrid
      ▼
output/       ──► deterministic JSON IR / scene artifacts
```

---

## 5. Exact TypeScript & Geometry Contracts

### 5.1 Core Ontology Graph IR (`src/model/ontologyGraph.ts`)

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

export const ONTOLOGY_TIERS: readonly TierSpec[] = [
  { tier: 1, id: "bfo", label: "Tier 1 — Upper Foundation (BFO)" },
  { tier: 2, id: "middle", label: "Tier 2 — Middle Tier (CCO)" },
  { tier: 3, id: "domain", label: "Tier 3 — Domain Ontology" },
  { tier: 4, id: "instance", label: "Tier 4 — Instance Knowledge Graph" },
];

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

**Edge Classification Rules (`classifyEdge`):**
- Return `null` if either `edge.source` or `edge.target` is missing from `doc.nodes`.
- Return `"cross-tier"` if `source.tier !== target.tier`.
- Return `"inter-graph"` if `source.tier === target.tier && source.graphId !== target.graphId`.
- Return `"intra-graph"` if `source.tier === target.tier && source.graphId === target.graphId`.

**Lineage Extraction Rules (`getNodeDetail`):**
- Traverse undirected/directed adjacency across cross-tier edges reachable from `nodeId` (using BFS with visited set to handle cycles safely), grouping discovered ancestor/descendant nodes into `tierLineage[1..4]`. Exclude `node` itself from `tierLineage` or document clearly; deterministic sort by `id`.

### 5.2 Ingestion Seam & Hospitality Reference Dataset (`src/ingest/`)

```ts
export interface IngestLimits {
  readonly maxNodes: number;        // default: 10_000
  readonly maxEdges: number;        // default: 40_000
  readonly maxPayloadBytes: number; // default: 10 * 1024 * 1024 (10 MiB)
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

**Required Hospitality 4-Tier Multi-Graph Dataset (`buildHospitalitySampleDocument()`):**
Derived directly from `spec/hospitality-ontology-build-spec.md`:

| Tier | Subgraph (`graphId`) | Nodes (`id` / `kind`) | Key Interconnections & Constraints |
|---|---|---|---|
| **1 (BFO)** | `bfo-core` | `bfo:Continuant` (`class`), `bfo:MaterialEntity` (`class`), `bfo:GenericallyDependentContinuant` (`class`), `bfo:InformationContentEntity` (`class`), `bfo:Role` (`class`), `bfo:Process` (`class`), `bfo:TemporalRegion` (`class`) | Root taxonomy (`rdfs:subClassOf`) separating physical hardware/people from digital artifacts, roles, processes, and intervals |
| **2 (CCO)** | `cco-bridge` | `cco:Person` (`class`), `cco:Facility` (`class`), `cco:Artifact` (`class`), `cco:NetworkNode` (`class`), `cco:IoTDevice` (`class`), `cco:AuthenticationToken` (`class`), `cco:AuditLog` (`class`), `cco:AccessControlPolicy` (`class`) | Subclasses of Tier 1 BFO (`cco:Person -> bfo:MaterialEntity`, `cco:IoTDevice -> cco:Artifact`, `cco:AuthenticationToken -> bfo:InformationContentEntity`) |
| **3 (Domain)** | `hosp-domain` | `hosp:Guest` (`class`), `hosp:Room` (`class`), `hosp:Reservation` (`class`), `hosp:CheckInEvent` (`class`), `hosp:CheckOutEvent` (`class`) | `hosp:Room -> cco:Facility`, `hosp:Guest -> cco:Person`, `hosp:Reservation -> bfo:InformationContentEntity`, `hosp:CheckInEvent -> bfo:Process` |
| **3 (Domain)** | `iot-sec-domain` | `hosp:SmartLock` (`class`), `hosp:HVACController` (`class`), `hosp:LightingSystem` (`class`), `hosp:MobileKey` (`class`), `hosp:GuestVLAN` (`class`), `shacl:HospitalityRules` (`shape`) | `hosp:SmartLock -> cco:IoTDevice`, `hosp:MobileKey -> cco:AuthenticationToken`, `hosp:GuestVLAN -> cco:NetworkNode`; SHACL rules: `Occupied ⊕ OutOfOrder`, active key requires `CheckInEvent`, VLAN isolation from POS/BackOffice, post-checkout purge |
| **4 (Instance)** | `hotel-ops` | `guest_jane_doe` (`instance`, Gold Tier), `res_8841` (`instance`), `Room_204` (`instance`, Deluxe King, `Occupied`), `Room_205` (`instance`, Double Queen, `Available`), `Room_206` (`instance`, `OutOfOrder`), `CheckIn_8841` (`event`, `2026-11-24T15:15:00Z`) | `Room_204 hosp:adjoinsRoom Room_205`; `res_8841` links `guest_jane_doe` + `Room_204`; cross-tier `rdf:type` to `hosp-domain` |
| **4 (Instance)** | `smart-building-iot` | `Door_Lock_204` (`instance`), `Thermostat_204` (`instance`, `Comfort`, `21.0°C`), `Lighting_204` (`instance`, `Welcome`), `MobileKey_441` (`instance`, `isActive: true`) | Inter-graph links to `hotel-ops`: `Door_Lock_204 hosp:installedOnRoom Room_204`, `MobileKey_441 hosp:unlocksDevice Door_Lock_204`, `MobileKey_441 hosp:issuedTo guest_jane_doe`; cross-tier `rdf:type` to `iot-sec-domain` |
| **4 (Instance)** | `security-network` | `Guest_VLAN_204` (`instance`, `vlanID: 204`), `POS_VLAN` (`instance`, `vlanID: 10`), `BackOffice_VLAN` (`instance`, `vlanID: 20`), `AuditLog_99204` (`event`) | `Guest_VLAN_204 hosp:isolatedFrom POS_VLAN` & `BackOffice_VLAN`; inter-graph links `guest_jane_doe hosp:assignedToVLAN Guest_VLAN_204` and `AuditLog_99204` recording `CheckIn_8841` + `MobileKey_441` |

### 5.3 Vertical-Plate Tree Layout & Flip Math (`src/layout/plateTreeLayout.ts`)

Coordinate frame: Right-handed Y-up (`X` width, `Y` vertical tree axis, `Z` depth). Each tier renders on a horizontal `XZ` plate at height `Y`.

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

**Mathematical Rules:**
1. **Plate Elevations (`computePlateElevations`):**
   - `"tier4-roots"` (`1` at top, `4` at bottom): `{ 1: +1.5*s, 2: +0.5*s, 3: -0.5*s, 4: -1.5*s }`
   - `"tier4-crown"` (`4` at top, `1` at bottom): `{ 4: +1.5*s, 3: +0.5*s, 2: -0.5*s, 1: -1.5*s }`
2. **Flip Interpolation (`interpolatePlateElevations`):**
   - Clamp `t` to `[0, 1]`. Apply cubic ease-in-out `e = t < 0.5 ? 4*t*t*t : 1 - Math.pow(-2*t + 2, 3) / 2`.
   - Linearly interpolate between `computePlateElevations(from, s)` and `computePlateElevations(to, s)` using `e`.
   - When `from !== to`: `t <= 0` matches `from`, `t >= 1` matches `to`, and `t === 0.5` yields `y === 0` for all 4 tiers.
3. **Deterministic Subgraph Packing & Node Layout:**
   - Sort subgraphs per tier by `id`; sort nodes per subgraph by `id`.
   - Pack subgraph bounding pads onto the tier's `XZ` plate in deterministic grid/row order separated by `subgraphGap`, guaranteeing zero AABB overlap between subgraphs on the same plate.
   - Place nodes inside their subgraph pad using a deterministic layout (seeded Mulberry32 PRNG + golden-angle spiral or grid relaxation), ensuring every node stays inside `[center ± width/2, center ± depth/2]` and `[plate ± platePadding]`.
   - Empty tier plates (0 nodes) still receive a valid minimal `PlateGeometry` (`width >= 2 * platePadding`, `depth >= 2 * platePadding`, `nodeCount: 0`).
4. **3D Cubic Bézier Edge Routing:**
   - **Intra-tier (`intra-graph`, `inter-graph`):** Arch control points `P1`, `P2` smoothly offset in `+Y` (above the plate away from center, or scaled by chord distance) so edges never clip flat through node spheres.
   - **Cross-tier (`cross-tier`):** Vertical S-curve cubic Bézier (`P0` at source, `P1 = P0 + (0, dy * 0.45, 0)`, `P2 = P3 - (0, dy * 0.45, 0)`, `P3` at target) forming clear vertical tree trunks/branches between plates.

### 5.4 3-Space Camera, Navigation & Picking (`src/scene/cameraContract.ts`)

```ts
export const CLICK_DRAG_THRESHOLD_PX = 4;

export interface CameraPose {
  readonly target: Vec3;
  readonly distance: number;
  readonly azimuthRad: number;
  readonly polarRad: number;
  readonly tiltRad: number; // roll / horizon tilt around view axis
  readonly fovDeg: number;
}

export interface CameraBounds {
  readonly minDistance: number; // default: 40
  readonly maxDistance: number; // default: 3000
  readonly minPolarRad: number; // default: 0.05 (prevents pole singularity)
  readonly maxPolarRad: number; // default: Math.PI - 0.05
  readonly minTiltRad: number;  // default: -Math.PI / 2
  readonly maxTiltRad: number;  // default: +Math.PI / 2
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
  applyPreset(
    preset: CameraPreset,
    boundsBox: { min: Vec3; max: Vec3 },
    orientation: TreeOrientation,
  ): CameraPose;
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

**Camera Math Rules:**
- `position = target + distance * (sin(polar) * sin(azimuth), cos(polar), sin(polar) * cos(azimuth))`.
- Forward vector `f = normalize(target - position)`. Base right `r0 = normalize(cross(f, (0, 1, 0)))` (guaranteed safe because `polarRad` is clamped away from `0` and `PI`). Base up `u0 = cross(r0, f)`.
- Apply `tiltRad` via Rodrigues rotation of `u0` around `f` to compute `WorldCameraTransform.up`.
- `pan(deltaRight, deltaUp)` translates `target` along the tilted right (`normalize(cross(f, up))`) and tilted `up` vectors so panning matches screen orientation even when tilted.
- Every output component in `toWorldTransform()` must be finite (`Number.isFinite`); reject/sanitize `NaN`/`Infinity` inputs without corrupting pose.
- `isPointerClick` returns `Math.hypot(upX - downX, upY - downY) <= (thresholdPx ?? CLICK_DRAG_THRESHOLD_PX)`.

### 5.5 Three.js Renderer & Adapter Seam (`src/scene/`)

- `RendererAdapter` interface (`src/scene/rendererAdapter.ts`) decouples React UI from WebGL implementation (allowing future `reagraph` plugin integration if needed).
- `OntologySceneRenderer` (`src/scene/OntologySceneRenderer.ts`):
  - Renders 4 translucent vertical tier plates (colored per tier + `lumagrid` theme), subgraph zone pads, instanced node spheres/shapes by `NodeKind`, and curved `Line`/`Tube` Bézier edges (`intra-graph`, `inter-graph`, `cross-tier`).
  - Animates `Y` plate/node/edge elevations smoothly on flip (`450 ms` cubic ease-in-out, or instant `0 ms` when `reducedMotion` is enabled).
  - Performs raycast picking on pointer up when `isPointerClick(...)` is true; highlights selected node, 1-hop neighbors, and cross-tier lineage while dimming unrelated elements.
  - Tracks every created `BufferGeometry`, `Material`, and `WebGLRenderer`, calling `.dispose()` on dataset reload and unmount.
  - Listens for `webglcontextlost` / missing WebGL support and notifies React UI via callback so the app degrades cleanly without throwing.

### 5.6 Uniform Interaction Surfaces

| Capability | Pointer / Mouse | Keyboard | UI Controls (`lumagrid` / React) | Programmatic API |
|---|---|---|---|---|
| **Free 3-space rotate** | Left-drag | `W`/`A`/`S`/`D` or `Shift+Arrows` | Orbit reset button | `camera.rotate(dAz, dPol)` |
| **Zoom** | Wheel / Pinch | `+` / `-` | `+` / `-` zoom buttons | `camera.zoom(factor)` |
| **Pan** | Right-drag / Middle-drag / `Shift+Left-drag` | Arrow keys | Center view button | `camera.pan(dx, dy)` |
| **Tilt (horizon roll)** | `Alt+Left-drag` | `Q` / `E` (`0` resets) | Tilt slider + Reset Tilt | `camera.tilt(dTilt)` |
| **Flip tree (Crown ↔ Roots)** | — | `F` | Orientation toggle (`Tier 4 Crown` / `Tier 4 Roots`) | `store.toggleOrientation()` |
| **Inspect node detail** | Left-click node (`travel <= 4 px`) | `Enter` on focused item | Click neighbor/lineage item in Inspector | `store.selectNode(nodeId)` |
| **Clear selection** | Left-click empty background | `Escape` | Inspector Close button | `store.selectNode(null)` |
| **Camera presets** | Double-click background (iso) | `R` (iso), `1`–`4` presets | Preset pills (`Iso`, `Top`, `Side`, `Roots-Up`) | `camera.applyPreset(...)` |
| **Filter tier plate** | — | `Shift+1`..`Shift+4` | Tier visibility chips (`T1`..`T4`) | `store.toggleTier(tier)` |

---

## 6. Global Invariants, Security & Failure Model

1. **Pure Headless Core:** `src/model/`, `src/ingest/`, `src/layout/`, and `src/scene/cameraContract.ts` contain zero DOM, React, or WebGL imports and run cleanly in Node Vitest.
2. **Deterministic Output:** Equal `OntologySceneDocument` + `LayoutConfig.seed` yields bit-identical coordinates across runs and platforms.
3. **Bounded Untrusted Input:** Check `Buffer.byteLength(raw)` / `new TextEncoder().encode(raw).length <= limits.maxPayloadBytes`, `nodes.length <= limits.maxNodes`, and `edges.length <= limits.maxEdges` before layout allocation.
4. **XSS-Safe Text Rendering:** Render all ontology labels, descriptions, predicates, and URIs exclusively as React text nodes (never `dangerouslySetInnerHTML`, never raw HTML string interpolation). Reject `javascript:` and `data:` schemes if rendering external URI anchors.
5. **WebGL & GPU Resilience:** Zero GPU leaks on reload/unmount; graceful fallback banner on `webglcontextlost` or headless environments without WebGL; corrupt file loads preserve the last valid scene and display a typed error message.
6. **Zero-Warning Quality Gate:** `tsc --noEmit` and `eslint . --max-warnings 0` must remain clean at every step.

---

## 7. Pre-Build Exhaustive Test Matrix

| ID | Dimension | Scenario & Input | Expected Outcome | Tier | Target Test File |
|---|---|---|---|---|---|
| `TC-01` | Happy Path | Boot `src/index`, `three`, `lumagrid/transforms`; verify `ONTOLOGY_TIERS` | 4 sequential tiers `[1, 2, 3, 4]`, core symbols defined | `smoke` | `tests/smoke/scaffold.test.ts` |
| `TC-02` | Happy Path | Validate 4-tier graph & `buildHospitalitySampleDocument()` | `ok: true`, all 4 tiers populated, all 3 Tier-4 subgraphs connected | `unit` | `tests/unit/hospitality-sample.test.ts` |
| `TC-03` | Happy Path | `computePlateElevations` for `"tier4-roots"` vs `"tier4-crown"` | Strictly monotonic inverted elevations; `t=0`, `t=0.5` (`y=0`), `t=1` exact | `unit` | `tests/unit/plate-layout.test.ts` |
| `TC-04` | Happy Path | `computeSceneLayout` on multi-subgraph 4-tier document | Nodes stay inside subgraph & plate bounds; zero subgraph AABB overlap | `unit` | `tests/unit/plate-layout.test.ts` |
| `TC-05` | Happy Path | `CameraController` `rotate`, `zoom`, `pan`, `tilt`, `applyPreset`, `focusNode` | World transform finite, `tiltRad` rotates `up` vector, `focusNode` updates target | `unit` | `tests/unit/camera-contract.test.ts` |
| `TC-06` | Happy Path | `getNodeDetail(doc, "MobileKey_441")` | Returns node, parent graph, grouped edges by `EdgeRelationKind`, tier lineage | `unit` | `tests/unit/graph-model.test.ts` |
| `TC-07` | Boundary | `0` nodes, `1` node, empty Tier-3 plate, self-loop edge, Unicode labels | Valid minimal plate geometry; zero `NaN` or division by zero | `unit` | `tests/unit/plate-layout.test.ts` |
| `TC-08` | Boundary | Pointer travel `3.9 px`, `4.0 px`, `4.1 px`; polar/zoom/tilt at bounds | `<= 4 px` is click, `4.1 px` is drag; camera clamps without singularity | `unit` | `tests/unit/camera-contract.test.ts` |
| `TC-09` | Negative / Malformed | Invalid `schemaVersion`, duplicate/empty IDs, tier `0`/`5`/`NaN`, unknown `graphId`, dangling edge | `ok: false` with exact `ValidationErrorCode` and `entityId` | `unit` | `tests/unit/graph-model.test.ts` |
| `TC-10` | Security / Bounds | Oversized payload (`> maxPayloadBytes`), node/edge count over limits, `<script>`/`javascript:` labels | Rejects with `NODE_LIMIT_EXCEEDED`/`EDGE_LIMIT_EXCEEDED`; XSS strings remain inert | `security` | `tests/security/ingest-bounds.test.ts` |
| `TC-11` | Idempotency | Flip `"tier4-roots"` → `"tier4-crown"` → `"tier4-roots"`; repeat layout twice | Exact bit-identical node/plate coordinates | `unit` | `tests/unit/plate-layout.test.ts` |
| `TC-12` | Integration | `lumagrid/transforms` aggregation + React Inspector rendering on selected node | `WidgetContainer` displays metadata, properties, and clickable neighbor edges | `integration` | `tests/integration/inspector-ui.test.tsx` |
| `TC-13` | Integration | `raw_inputs/` `.ttl`/`.json` ingestion → `output/` normalized JSON IR round-trip | Round-tripped JSON passes `validateSceneDocument` and yields identical layout | `integration` | `tests/integration/ingest-pipeline.test.ts` |
| `TC-14` | Performance | `computeSceneLayout` on `1,000` nodes / `3,000` edges and `2,500` nodes / `6,000` edges | `< 100 ms` (1k) and `< 300 ms` (2.5k); all coordinates finite | `perf` | `tests/perf/layout-budget.test.ts` |
| `TC-15` | Stress | `100` rapid flips + `500` interleaved `rotate`/`zoom`/`pan`/`tilt` calls | Zero `NaN`/`Infinity`; camera bounds strictly preserved | `stress` | `tests/stress/navigation-flip.test.ts` |
| `TC-16` | Torture / Fault | WebGL unavailable / `webglcontextlost`; bad dataset after valid load; 20x reload/unmount | Fallback UI shown; prior scene intact on bad load; `0` undisposed GPU resources | `torture` | `tests/torture/webgl-lifecycle.test.ts` |
| `TC-17` | System E2E | Load Hospitality ontology → orbit/tilt → click `Room_204` → inspect → press `F` flip | Inspector renders `Room_204`, tree flips crown↔roots, zero console/page errors | `system` | `tests/system/visualizer-e2e.test.ts` |

---

## 8. Step-by-Step Build Roadmap (RED → GREEN → Verify)

### Phase 0: Scaffold (Skip if Continuing From Existing Repo)
- Initialize git on `main` (`git init -b main`).
- Create `.gitignore`, `raw_inputs/README.md`, `output/README.md`, `tests/README.md`, `tests/<tier>/.gitkeep`, `package.json` (exact pins from Section 3), `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `eslint.config.js`, `index.html`, `scripts/verify.sh`, minimal `src/model/ontologyGraph.ts`, `src/index.ts`, `src/App.tsx`, `src/main.tsx`, `tests/smoke/scaffold.test.ts`, `tests/unit/graph-model.test.ts`.
- Verify: `pnpm install && bash scripts/verify.sh --quick && pnpm run build` → `PASS 3/3`.

### Task 1: Core Ontology Scene Model & Detail Snapshots
- **Files:** `src/model/ontologyGraph.ts`, `src/index.ts`, `tests/unit/graph-model.test.ts`, `tests/security/ingest-bounds.test.ts`
- **Produces:** `OntologySceneDocument`, `SubgraphDescriptor`, `ValidationIssue`, `NodeDetailSnapshot`, `validateSceneDocument`, `classifyEdge`, `getNodeDetail`
- **Procedure:** Write failing tests (`TC-06`, `TC-09`, `TC-10` model checks) → implement contracts → run `bash scripts/verify.sh --only unit:graph-model security:ingest-bounds`.

### Task 2: Ingestion Seam & Hospitality 4-Tier Sample Dataset
- **Files:** `src/ingest/loader.ts`, `src/ingest/hospitalitySample.ts`, `tests/unit/hospitality-sample.test.ts`, `tests/security/ingest-bounds.test.ts`
- **Produces:** `IngestLimits`, `ParseResult`, `OntologyLoaderContract`, `parseJsonIr`, `buildHospitalitySampleDocument`
- **Procedure:** Write failing tests (`TC-02`, `TC-10` payload/byte limits) → implement loader and Hospitality multi-graph dataset → run `bash scripts/verify.sh --only unit:hospitality-sample security:ingest-bounds`.

### Task 3: Deterministic Vertical-Plate Tree Layout & Flip Math
- **Files:** `src/layout/plateTreeLayout.ts`, `tests/unit/plate-layout.test.ts`, `tests/perf/layout-budget.test.ts`
- **Produces:** `computePlateElevations`, `interpolatePlateElevations`, `computeSceneLayout`
- **Procedure:** Write failing tests (`TC-03`, `TC-04`, `TC-07`, `TC-11`, `TC-14`) → implement elevation math, flip easing, deterministic XZ subgraph packing, and 3D cubic Bézier edge routing → run `bash scripts/verify.sh --only unit:plate-layout perf:layout-budget`.

### Task 4: 3-Space Camera Controller & Pointer Click Disambiguation
- **Files:** `src/scene/cameraContract.ts`, `tests/unit/camera-contract.test.ts`, `tests/stress/navigation-flip.test.ts`
- **Produces:** `CameraController`, `CLICK_DRAG_THRESHOLD_PX`, `isPointerClick`, `CameraPose`, `SelectionState`
- **Procedure:** Write failing tests (`TC-05`, `TC-08`, `TC-15`) → implement DOM-free spherical orbit + Rodrigues tilt + basis pan + bounded zoom + presets + focus → run `bash scripts/verify.sh --only unit:camera-contract stress:navigation-flip`.

### Task 5: Three.js 3D Renderer (`OntologySceneRenderer`) & Lifecycle Guards
- **Files:** `src/scene/rendererAdapter.ts`, `src/scene/OntologySceneRenderer.ts`, `tests/torture/webgl-lifecycle.test.ts`
- **Produces:** `RendererAdapter`, `OntologySceneRenderer` (plates, subgraph pads, instanced nodes, Bézier edges, flip transition, raycast picking, `.dispose()`, `webglcontextlost` recovery)
- **Procedure:** Write failing torture/lifecycle tests (`TC-16`) against a testable WebGL/Three seam → implement renderer with tracked resource disposal → run `bash scripts/verify.sh --only torture:webgl-lifecycle`.

### Task 6: React + `lumagrid` Interactive Viewport, Flip Toolbar & Node Detail Inspector
- **Files:** `src/ui/useVisualizerStore.ts`, `src/ui/VisualizerShell.tsx`, `src/ui/NodeInspectorPanel.tsx`, `src/ui/TierAnalyticsPanel.tsx`, `src/App.tsx`, `tests/integration/inspector-ui.test.tsx`
- **Produces:** Interactive `lumagrid` `ThemeProvider` + `WidgetContainer` inspector + `lumagrid/transforms` tier analytics + keyboard/mouse bindings (Section 5.6)
- **Procedure:** Write failing integration tests (`TC-12`) → implement UI and event wiring → run `bash scripts/verify.sh --only integration:inspector-ui`.

### Task 7: Turtle (`.ttl`) Subset Adapter & `raw_inputs/` → `output/` Export Pipeline
- **Files:** `src/ingest/turtleLoader.ts`, `scripts/export-ir.ts`, `tests/integration/ingest-pipeline.test.ts`
- **Produces:** Bounded `.ttl` subset parser + reproducible export CLI writing normalized JSON IR into `output/`
- **Procedure:** Write failing integration tests (`TC-13`) → implement `.ttl` adapter and export script → run `bash scripts/verify.sh --only integration:ingest-pipeline`.

### Task 8: End-to-End System Verification & Full Pre-Release Gate
- **Files:** `tests/system/visualizer-e2e.test.ts`
- **Produces:** Full E2E verification (`TC-17`) and green full-tier gate
- **Procedure:** Write `tests/system/visualizer-e2e.test.ts` → run `bash scripts/verify.sh && pnpm run build`.

---

## 9. Verification Harness & Definition of Done

### `scripts/verify.sh` CLI Contract

`scripts/verify.sh` auto-discovers `lint` (`pnpm run typecheck && pnpm run lint`) and all `tests/<tier>/*.test.{ts,tsx}` / `*.spec.{ts,tsx}` files across `smoke`, `unit`, `integration`, `system`, `perf`, `stress`, `torture`, and `security`.

```bash
bash scripts/verify.sh --list                         # stage<TAB>tier inventory
bash scripts/verify.sh --quick                        # lint + smoke + unit
bash scripts/verify.sh --tier smoke,unit,integration  # specific tiers
bash scripts/verify.sh --only unit:graph-model --match "cross-tier"
bash scripts/verify.sh --failed                       # re-run only failed stages
bash scripts/verify.sh --status                       # print last summary line
bash scripts/verify.sh --report                       # print markdown report
bash scripts/verify.sh                                # full suite across all tiers
```

- **One-line contract:** Prints `PASS <p>/<n> <secs>s` (exit `0`) or `FAIL <f>/<n>: <stages> -> target/verify/<stage>/fail.txt` (exit `1`). On failure, inspect only the named `target/verify/<stage>/fail.txt`.
- **Generated reports (`target/verify/`, gitignored):** `STATUS`, `summary.tsv`, `report.md`, `junit.xml`, and per-stage `<stage>/{status,fail.txt,log}`.

### Final Acceptance Checklist

- [ ] `bash scripts/verify.sh` exits `0` (`PASS <N>/<N>`) across all 8 test tiers (`TC-01`–`TC-17`) with zero skipped or weakened assertions.
- [ ] `pnpm run build` (`tsc --noEmit && vite build`) exits `0` with zero TypeScript or ESLint warnings.
- [ ] `>= 90%` line and `>= 85%` branch coverage on `src/model/`, `src/ingest/`, `src/layout/`, and `src/scene/cameraContract.ts`.
- [ ] `spec/` remains unmodified; `raw_inputs/` and `output/` remain clean/gitignored except `README.md`.
- [ ] `docs/CHECKPOINT.md` refreshed with verified results.
