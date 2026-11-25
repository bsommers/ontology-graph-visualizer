import * as THREE from "three";
import {
  DEFAULT_LAYOUT_CONFIG,
  computePlateElevations,
  computeSceneLayout,
  interpolatePlateElevations,
  type LayoutConfig,
  type PlateGeometry,
  type RoutedEdge,
  type SceneLayoutResult,
  type SubgraphRegionGeometry,
  type Vec3,
} from "../layout/plateTreeLayout";
import {
  getNodeDetail,
  validateSceneDocument,
  type EdgeRelationKind,
  type NodeKind,
  type OntologyNode,
  type OntologySceneDocument,
  type OntologyTier,
  type TreeOrientation,
} from "../model/ontologyGraph";
import {
  CLICK_DRAG_THRESHOLD_PX,
  CameraController,
  isPointerClick,
  type CameraPreset,
  type HitResult,
  type SelectionState,
} from "./cameraContract";
import type {
  RendererAdapter,
  RendererCallbacks,
  RendererMetrics,
  RendererMountOptions,
  RendererThemeTokens,
} from "./rendererAdapter";

export const FLIP_ANIMATION_DURATION_MS = 450;

const TIERS: readonly OntologyTier[] = [1, 2, 3, 4];
const EDGE_RELATION_KINDS: readonly EdgeRelationKind[] = [
  "intra-graph",
  "inter-graph",
  "cross-tier",
];
const NODE_KIND_ORDER: readonly NodeKind[] = [
  "class",
  "property",
  "shape",
  "instance",
  "event",
  "subgraph",
];

const PLATE_THICKNESS = 2;
const PLATE_OFFSET_Y = 2.5;
const SUBGRAPH_THICKNESS = 0.8;
const SUBGRAPH_OFFSET_Y = 1.0;
const EDGE_SEGMENTS = 20;

export const DEFAULT_DARK_RENDERER_THEME: RendererThemeTokens = {
  mode: "dark",
  backgroundColor: "#111827",
  plateColors: {
    1: "#4e9af7",
    2: "#4dc4be",
    3: "#f5a442",
    4: "#6dbd64",
  },
  edgeColors: {
    intraGraph: "#94a3b8",
    interGraph: "#38bdf8",
    crossTier: "#f59e0b",
  },
  highlightColor: "#facc15",
};

export const DEFAULT_LIGHT_RENDERER_THEME: RendererThemeTokens = {
  mode: "light",
  backgroundColor: "#f8fafc",
  plateColors: {
    1: "#2171b5",
    2: "#3b9b96",
    3: "#d97706",
    4: "#3d8b40",
  },
  edgeColors: {
    intraGraph: "#64748b",
    interGraph: "#0284c7",
    crossTier: "#d97706",
  },
  highlightColor: "#ef4444",
};

export const DEFAULT_NEON_RENDERER_THEME: RendererThemeTokens = {
  mode: "neon",
  backgroundColor: "#050714",
  plateColors: {
    1: "#00e5ff",
    2: "#7c4dff",
    3: "#ff4081",
    4: "#00e676",
  },
  edgeColors: {
    intraGraph: "#5c6bc0",
    interGraph: "#00e5ff",
    crossTier: "#ffea00",
  },
  highlightColor: "#ffffff",
};

/** Returns a fresh RendererThemeTokens preset for the requested lumagrid mode. */
export function createRendererThemeTokens(
  mode: RendererThemeTokens["mode"],
): RendererThemeTokens {
  const source =
    mode === "light"
      ? DEFAULT_LIGHT_RENDERER_THEME
      : mode === "neon"
        ? DEFAULT_NEON_RENDERER_THEME
        : DEFAULT_DARK_RENDERER_THEME;
  return {
    mode: source.mode,
    backgroundColor: source.backgroundColor,
    plateColors: { ...source.plateColors },
    edgeColors: { ...source.edgeColors },
    highlightColor: source.highlightColor,
  };
}

export interface CanvasLike {
  readonly style?: { width?: string; height?: string; display?: string };
  readonly parentNode?: unknown;
  addEventListener?: (type: string, listener: EventListenerOrEventListenerObject) => void;
  removeEventListener?: (type: string, listener: EventListenerOrEventListenerObject) => void;
  getBoundingClientRect?: () => {
    readonly left: number;
    readonly top: number;
    readonly width: number;
    readonly height: number;
  };
  setPointerCapture?: (pointerId: number) => void;
  releasePointerCapture?: (pointerId: number) => void;
  remove?: () => void;
}

export interface WebGLBackendLike {
  readonly domElement: CanvasLike;
  setSize(width: number, height: number, updateStyle?: boolean): void;
  setPixelRatio?(value: number): void;
  setClearColor(color: THREE.ColorRepresentation, alpha?: number): void;
  render(scene: THREE.Scene, camera: THREE.Camera): void;
  dispose(): void;
}

export type BackendFactory = (options: {
  readonly container: HTMLElement;
  readonly width: number;
  readonly height: number;
}) => WebGLBackendLike;

export interface OntologySceneRendererOptions {
  readonly backendFactory?: BackendFactory;
  readonly layoutConfig?: Partial<LayoutConfig>;
  readonly cameraController?: CameraController;
  readonly now?: () => number;
  readonly requestAnimationFrameFn?: (callback: (timeMs: number) => void) => number;
  readonly cancelAnimationFrameFn?: (handle: number) => void;
}

interface PlateRenderEntry {
  readonly geometry: PlateGeometry;
  readonly mesh: THREE.Mesh;
  readonly material: THREE.MeshPhongMaterial;
  readonly borderMaterial: THREE.LineBasicMaterial;
}

interface SubgraphRenderEntry {
  readonly geometry: SubgraphRegionGeometry;
  readonly mesh: THREE.Mesh;
  readonly material: THREE.MeshPhongMaterial;
  readonly borderMaterial: THREE.LineBasicMaterial;
}

interface NodeRenderEntry {
  readonly node: OntologyNode;
  readonly kind: NodeKind;
  readonly radius: number;
  readonly basePos: Vec3;
  readonly currentPos: { x: number; y: number; z: number };
  readonly mesh: THREE.InstancedMesh;
  readonly instanceId: number;
}

interface EdgeMaterialGroup {
  readonly normal: THREE.LineBasicMaterial;
  readonly highlighted: THREE.LineBasicMaterial;
  readonly dimmed: THREE.LineBasicMaterial;
}

interface EdgeRenderEntry {
  readonly routed: RoutedEdge;
  readonly sourceTier: OntologyTier;
  readonly targetTier: OntologyTier;
  readonly line: THREE.Line;
  readonly geometry: THREE.BufferGeometry;
  readonly positions: Float32Array;
  readonly posAttr: THREE.BufferAttribute;
}

interface FlipTransitionState {
  readonly fromOrientation: TreeOrientation;
  readonly toOrientation: TreeOrientation;
  readonly startTimeMs: number;
  readonly durationMs: number;
  lastProgress: number;
}

interface PointerInteractionState {
  readonly pointerId: number;
  readonly button: number;
  readonly mode: "rotate" | "pan" | "tilt" | "none";
  readonly downX: number;
  readonly downY: number;
  lastX: number;
  lastY: number;
  isDragging: boolean;
}

interface ListenerRegistration {
  readonly target: Pick<CanvasLike, "removeEventListener">;
  readonly type: string;
  readonly listener: EventListenerOrEventListenerObject;
}

function createDefaultBackendFactory(): BackendFactory {
  return ({ width, height }) => {
    if (typeof document === "undefined") {
      throw new Error("WebGL renderer requires a browser DOM environment.");
    }
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
    const gl = renderer.getContext();
    if (!gl) {
      renderer.dispose();
      throw new Error("WebGL context is unavailable.");
    }
    renderer.setSize(width, height, false);
    return renderer;
  };
}

function createNodeGeometry(kind: NodeKind): THREE.BufferGeometry {
  switch (kind) {
    case "class":
      return new THREE.SphereGeometry(1, 16, 12);
    case "property":
      return new THREE.OctahedronGeometry(1, 0);
    case "shape":
      return new THREE.BoxGeometry(1.6, 1.6, 1.6);
    case "event":
      return new THREE.ConeGeometry(1, 1.8, 8);
    case "subgraph":
      return new THREE.CylinderGeometry(1, 1, 1.4, 8);
    case "instance":
    default:
      return new THREE.IcosahedronGeometry(1, 0);
  }
}

function createDefaultSelection(orientation: TreeOrientation): SelectionState {
  return {
    selectedNodeId: null,
    hoveredNodeId: null,
    visibleTiers: { 1: true, 2: true, 3: true, 4: true },
    visibleGraphIds: "all",
    orientation,
  };
}

function getEdgeColorHex(
  theme: RendererThemeTokens,
  kind: EdgeRelationKind,
): string {
  switch (kind) {
    case "intra-graph":
      return theme.edgeColors.intraGraph;
    case "inter-graph":
      return theme.edgeColors.interGraph;
    case "cross-tier":
      return theme.edgeColors.crossTier;
  }
}

function hasValidDocumentShape(doc: unknown): doc is OntologySceneDocument {
  if (!doc || typeof doc !== "object") {
    return false;
  }
  const candidate = doc as Partial<OntologySceneDocument>;
  return (
    Array.isArray(candidate.graphs) &&
    Array.isArray(candidate.nodes) &&
    Array.isArray(candidate.edges)
  );
}

/** Three.js 3D renderer implementing RendererAdapter for 4-tier vertical-plate ontology trees. */
export class OntologySceneRenderer implements RendererAdapter {
  private readonly backendFactory: BackendFactory;
  private readonly layoutConfig: LayoutConfig;
  private readonly cameraController: CameraController;
  private readonly now: () => number;
  private readonly requestAnimationFrameFn: ((callback: (timeMs: number) => void) => number) | null;
  private readonly cancelAnimationFrameFn: ((handle: number) => void) | null;

  private readonly scene = new THREE.Scene();
  private readonly contentGroup = new THREE.Group();
  private readonly camera = new THREE.PerspectiveCamera(45, 800 / 600, 0.5, 10_000);
  private readonly raycaster = new THREE.Raycaster();
  private readonly ndcVec = new THREE.Vector2();
  private readonly tempMatrix = new THREE.Matrix4();
  private readonly tempPos = new THREE.Vector3();
  private readonly tempQuat = new THREE.Quaternion();
  private readonly tempScale = new THREE.Vector3();
  private readonly tempColor = new THREE.Color();
  private readonly bgColor = new THREE.Color();
  private readonly highlightColor = new THREE.Color();
  private readonly baseColor = new THREE.Color();
  private readonly curveV0 = new THREE.Vector3();
  private readonly curveV1 = new THREE.Vector3();
  private readonly curveV2 = new THREE.Vector3();
  private readonly curveV3 = new THREE.Vector3();
  private readonly bezierCurve = new THREE.CubicBezierCurve3(
    this.curveV0,
    this.curveV1,
    this.curveV2,
    this.curveV3,
  );
  private readonly sampledPt = new THREE.Vector3();

  private readonly ambientLight = new THREE.AmbientLight(0xffffff, 0.78);
  private readonly topLight = new THREE.DirectionalLight(0xffffff, 0.85);
  private readonly bottomLight = new THREE.DirectionalLight(0xdbeafe, 0.48);

  private readonly trackedGeometries = new Set<THREE.BufferGeometry>();
  private readonly trackedMaterials = new Set<THREE.Material>();
  private readonly registeredListeners: ListenerRegistration[] = [];

  private backend: WebGLBackendLike | null = null;
  private container: HTMLElement | null = null;
  private canvasElement: CanvasLike | null = null;
  private theme: RendererThemeTokens = createRendererThemeTokens("dark");
  private callbacks: RendererCallbacks = {};
  private mountReducedMotion = false;
  private viewportWidth = 800;
  private viewportHeight = 600;
  private isDisposed = false;
  private isContextLost = false;
  private rafHandle: number | null = null;

  private currentDoc: OntologySceneDocument | null = null;
  private currentLayout: SceneLayoutResult | null = null;
  private currentOrientation: TreeOrientation;
  private targetOrientation: TreeOrientation;
  private currentElevations: Record<OntologyTier, number>;
  private selection: SelectionState;
  private visibleGraphIdSet: Set<string> | null = null;
  private activeTransition: FlipTransitionState | null = null;

  private plateEntries = new Map<OntologyTier, PlateRenderEntry>();
  private subgraphEntries: SubgraphRenderEntry[] = [];
  private nodeMeshes: THREE.InstancedMesh[] = [];
  private nodeLookupByMesh = new Map<THREE.Object3D, readonly string[]>();
  private nodeEntryMap = new Map<string, NodeRenderEntry>();
  private edgeEntries: EdgeRenderEntry[] = [];
  private edgeMaterials: Record<EdgeRelationKind, EdgeMaterialGroup> | null = null;

  private activePointer: PointerInteractionState | null = null;
  private lastHoveredNodeId: string | null = null;

  constructor(factoryOrOptions?: BackendFactory | OntologySceneRendererOptions) {
    const options: OntologySceneRendererOptions =
      typeof factoryOrOptions === "function"
        ? { backendFactory: factoryOrOptions }
        : (factoryOrOptions ?? {});

    this.backendFactory = options.backendFactory ?? createDefaultBackendFactory();
    this.layoutConfig = {
      ...DEFAULT_LAYOUT_CONFIG,
      ...options.layoutConfig,
    };
    this.cameraController = options.cameraController ?? new CameraController();
    this.now =
      options.now ??
      (() => (typeof performance !== "undefined" ? performance.now() : Date.now()));
    this.requestAnimationFrameFn =
      options.requestAnimationFrameFn ??
      (typeof globalThis.requestAnimationFrame === "function"
        ? (cb) => globalThis.requestAnimationFrame(cb)
        : null);
    this.cancelAnimationFrameFn =
      options.cancelAnimationFrameFn ??
      (typeof globalThis.cancelAnimationFrame === "function"
        ? (id) => globalThis.cancelAnimationFrame(id)
        : null);

    this.currentOrientation = this.layoutConfig.orientation;
    this.targetOrientation = this.layoutConfig.orientation;
    this.currentElevations = {
      ...computePlateElevations(this.currentOrientation, this.layoutConfig.plateSpacingY),
    };
    this.selection = createDefaultSelection(this.currentOrientation);

    this.topLight.position.set(240, 480, 320);
    this.bottomLight.position.set(-240, -420, -240);
    this.scene.add(this.ambientLight, this.topLight, this.bottomLight, this.contentGroup);
    this.scene.background = new THREE.Color(this.theme.backgroundColor);
  }

  mount(options: RendererMountOptions): boolean {
    this.callbacks = options.callbacks ?? {};
    this.mountReducedMotion = options.reducedMotion ?? false;
    if (options.theme) {
      this.setTheme(options.theme);
    }

    if (this.isDisposed) {
      this.callbacks.onError?.("Cannot mount a disposed OntologySceneRenderer.");
      return false;
    }

    this.unmountBackendOnly();

    const container = options.container;
    const width = Math.max(1, container.clientWidth || 800);
    const height = Math.max(1, container.clientHeight || 600);
    this.viewportWidth = width;
    this.viewportHeight = height;
    this.container = container;

    try {
      const backend = this.backendFactory({ container, width, height });
      if (!backend) {
        throw new Error("WebGL backend factory returned an empty renderer.");
      }
      this.backend = backend;
      this.canvasElement = backend.domElement ?? null;

      backend.setPixelRatio?.(
        typeof window !== "undefined" ? Math.min(window.devicePixelRatio || 1, 2) : 1,
      );
      backend.setSize(width, height, false);
      backend.setClearColor(this.theme.backgroundColor, 1);

      if (this.canvasElement?.style) {
        this.canvasElement.style.display = "block";
        this.canvasElement.style.width = "100%";
        this.canvasElement.style.height = "100%";
      }
      if (
        this.canvasElement &&
        typeof container.appendChild === "function" &&
        this.canvasElement.parentNode !== container
      ) {
        container.appendChild(this.canvasElement as unknown as Node);
      }

      this.attachEventListeners();
      this.isContextLost = false;
      this.renderFrame();
      return true;
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Failed to initialize WebGL renderer.";
      this.detachEventListeners();
      try {
        this.backend?.dispose?.();
      } catch {
        // Best-effort cleanup on partial mount failure.
      }
      this.backend = null;
      this.canvasElement = null;
      this.callbacks.onError?.(message);
      return false;
    }
  }

  setDocument(doc: OntologySceneDocument, layout?: SceneLayoutResult): void {
    if (this.isDisposed) {
      this.callbacks.onError?.("Cannot load document into a disposed renderer.");
      return;
    }
    if (!hasValidDocumentShape(doc)) {
      this.callbacks.onError?.("Invalid ontology scene document structure.");
      return;
    }
    const validation = validateSceneDocument(doc);
    if (!validation.ok) {
      const message =
        validation.issues.map((issue) => issue.message).join("; ") ||
        "Ontology scene document failed validation.";
      this.callbacks.onError?.(message);
      return;
    }

    const nextLayout =
      layout ??
      computeSceneLayout(doc, {
        ...this.layoutConfig,
        orientation: this.targetOrientation,
      });

    this.stopAnimationLoop();
    this.activeTransition = null;
    this.clearSceneObjects();

    this.currentDoc = doc;
    this.currentLayout = nextLayout;
    this.currentOrientation = nextLayout.orientation;
    this.targetOrientation = nextLayout.orientation;
    this.currentElevations = {
      1: nextLayout.plates[1].y,
      2: nextLayout.plates[2].y,
      3: nextLayout.plates[3].y,
      4: nextLayout.plates[4].y,
    };
    this.selection = {
      ...this.selection,
      orientation: nextLayout.orientation,
    };

    this.buildSceneGraph(doc, nextLayout);
    this.applySelectionStyles();
    this.renderFrame();
  }

  setOrientation(orientation: TreeOrientation, reducedMotion?: boolean): void {
    if (this.isDisposed) {
      return;
    }
    const prevTarget = this.targetOrientation;
    this.targetOrientation = orientation;
    this.selection = {
      ...this.selection,
      orientation,
    };

    const instant =
      reducedMotion ?? (this.mountReducedMotion || this.layoutConfig.reducedMotion);

    if (instant || (orientation === this.currentOrientation && !this.activeTransition)) {
      this.stopAnimationLoop();
      this.activeTransition = null;
      this.currentOrientation = orientation;
      this.currentElevations = {
        ...computePlateElevations(orientation, this.layoutConfig.plateSpacingY),
      };
      this.applyCurrentElevationsToScene();
      this.renderFrame();
    } else {
      const nowMs = this.now();
      let startTimeMs = nowMs;
      let fromOrientation = this.currentOrientation;

      if (
        this.activeTransition &&
        this.activeTransition.fromOrientation === orientation &&
        this.activeTransition.lastProgress > 0 &&
        this.activeTransition.lastProgress < 1
      ) {
        // Reversing mid-flight preserves continuity without snapping back to start.
        fromOrientation = this.activeTransition.toOrientation;
        startTimeMs =
          nowMs - (1 - this.activeTransition.lastProgress) * FLIP_ANIMATION_DURATION_MS;
      }

      this.activeTransition = {
        fromOrientation,
        toOrientation: orientation,
        startTimeMs,
        durationMs: FLIP_ANIMATION_DURATION_MS,
        lastProgress: 0,
      };
      this.startAnimationLoopIfSupported();
    }

    if (prevTarget !== orientation) {
      this.callbacks.onOrientationChange?.(orientation);
    }
  }

  /** Advances active flip animation to `nowMs`; returns true while animation remains active. */
  stepAnimation(nowMs: number = this.now()): boolean {
    if (this.isDisposed || !this.activeTransition) {
      return false;
    }

    const safeNow = Number.isFinite(nowMs) ? nowMs : this.activeTransition.startTimeMs;
    const elapsed = Math.max(0, safeNow - this.activeTransition.startTimeMs);
    const t = Math.min(1, elapsed / this.activeTransition.durationMs);
    this.activeTransition.lastProgress = t;

    const interpolated = interpolatePlateElevations(
      this.activeTransition.fromOrientation,
      this.activeTransition.toOrientation,
      t,
      this.layoutConfig.plateSpacingY,
    );
    this.currentElevations = {
      1: interpolated[1],
      2: interpolated[2],
      3: interpolated[3],
      4: interpolated[4],
    };

    this.applyCurrentElevationsToScene();
    this.renderFrame();

    if (t >= 1) {
      this.currentOrientation = this.activeTransition.toOrientation;
      this.activeTransition = null;
      this.stopAnimationLoop();
      return false;
    }
    return true;
  }

  /** Returns current visual Y elevation per tier for deterministic inspection/testing. */
  getPlateElevationsSnapshot(): Readonly<Record<OntologyTier, number>> {
    return { ...this.currentElevations };
  }

  setSelection(selection: SelectionState): void {
    if (this.isDisposed) {
      return;
    }
    this.selection = {
      ...selection,
      visibleTiers: { ...selection.visibleTiers },
      visibleGraphIds:
        selection.visibleGraphIds === "all" ? "all" : [...selection.visibleGraphIds],
      orientation: this.targetOrientation,
    };
    this.visibleGraphIdSet =
      selection.visibleGraphIds === "all" ? null : new Set(selection.visibleGraphIds);

    this.applySelectionStyles();
    this.renderFrame();
  }

  setTheme(theme: RendererThemeTokens): void {
    this.theme = {
      mode: theme.mode,
      backgroundColor: theme.backgroundColor,
      plateColors: { ...theme.plateColors },
      edgeColors: { ...theme.edgeColors },
      highlightColor: theme.highlightColor,
    };

    this.scene.background = new THREE.Color(this.theme.backgroundColor);
    if (this.backend && !this.isContextLost) {
      this.backend.setClearColor(this.theme.backgroundColor, 1);
    }

    for (const [tier, plate] of this.plateEntries.entries()) {
      const hex = this.theme.plateColors[tier];
      plate.material.color.set(hex);
      plate.borderMaterial.color.set(hex);
    }
    for (const sg of this.subgraphEntries) {
      const hex = this.theme.plateColors[sg.geometry.tier];
      sg.material.color.set(hex);
      sg.borderMaterial.color.set(hex);
    }

    if (this.edgeMaterials) {
      for (const kind of EDGE_RELATION_KINDS) {
        const hex = getEdgeColorHex(this.theme, kind);
        const group = this.edgeMaterials[kind];
        group.normal.color.set(hex);
        group.dimmed.color.set(hex);
        group.highlighted.color.set(
          kind === "cross-tier" ? this.theme.highlightColor : hex,
        );
      }
    }

    this.applySelectionStyles();
    this.renderFrame();
  }

  applyCameraPreset(preset: CameraPreset): void {
    if (this.isDisposed) {
      return;
    }
    const bounds = this.getActiveWorldBounds();
    this.cameraController.applyPreset(preset, bounds, this.targetOrientation);
    this.renderFrame();
  }

  focusNode(nodeId: string): boolean {
    if (this.isDisposed) {
      return false;
    }
    const entry = this.nodeEntryMap.get(nodeId);
    if (!entry) {
      return false;
    }
    const currentDist = this.cameraController.getPose().distance;
    const focusDist = Math.min(currentDist, 220);
    this.cameraController.focusNode(entry.currentPos, focusDist);
    this.renderFrame();
    return true;
  }

  getCameraController(): CameraController {
    return this.cameraController;
  }

  pickAtScreenPoint(clientX: number, clientY: number): HitResult {
    if (
      this.isDisposed ||
      !this.currentLayout ||
      !Number.isFinite(clientX) ||
      !Number.isFinite(clientY)
    ) {
      return { kind: "none" };
    }

    const rect = this.getViewportRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return { kind: "none" };
    }

    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;
    if (!Number.isFinite(ndcX) || !Number.isFinite(ndcY)) {
      return { kind: "none" };
    }

    this.syncThreeCamera();
    this.scene.updateMatrixWorld(true);
    this.raycaster.setFromCamera(this.ndcVec.set(ndcX, ndcY), this.camera);

    if (this.nodeMeshes.length > 0) {
      const nodeHits = this.raycaster.intersectObjects(this.nodeMeshes, false);
      for (const hit of nodeHits) {
        if (hit.instanceId === undefined) {
          continue;
        }
        const ids = this.nodeLookupByMesh.get(hit.object);
        const nodeId = ids?.[hit.instanceId];
        if (!nodeId) {
          continue;
        }
        const entry = this.nodeEntryMap.get(nodeId);
        if (!entry || !this.isNodeVisible(entry.node)) {
          continue;
        }
        return { kind: "node", nodeId, distance: hit.distance };
      }
    }

    const visiblePlates: THREE.Object3D[] = [];
    for (const [tier, plate] of this.plateEntries.entries()) {
      if (this.selection.visibleTiers[tier]) {
        visiblePlates.push(plate.mesh);
      }
    }
    if (visiblePlates.length > 0) {
      const plateHits = this.raycaster.intersectObjects(visiblePlates, false);
      for (const hit of plateHits) {
        const tier = hit.object.userData.tier as OntologyTier | undefined;
        if (tier !== undefined) {
          return { kind: "plate", tier, distance: hit.distance };
        }
      }
    }

    return { kind: "none" };
  }

  resize(width: number, height: number): void {
    if (this.isDisposed) {
      return;
    }
    const safeWidth = Number.isFinite(width) && width > 0 ? Math.round(width) : 1;
    const safeHeight = Number.isFinite(height) && height > 0 ? Math.round(height) : 1;
    this.viewportWidth = safeWidth;
    this.viewportHeight = safeHeight;
    this.camera.aspect = safeWidth / safeHeight;
    this.camera.updateProjectionMatrix();
    this.backend?.setSize(safeWidth, safeHeight, false);
    this.renderFrame();
  }

  getMetrics(): RendererMetrics {
    return {
      activeGeometries: this.trackedGeometries.size,
      activeMaterials: this.trackedMaterials.size,
      nodeCount: this.nodeEntryMap.size,
      edgeCount: this.edgeEntries.length,
      isDisposed: this.isDisposed,
      isContextLost: this.isContextLost,
    };
  }

  dispose(): void {
    if (this.isDisposed) {
      return;
    }
    this.isDisposed = true;
    this.isContextLost = false;
    this.activeTransition = null;
    this.activePointer = null;

    this.stopAnimationLoop();
    this.clearSceneObjects();
    this.unmountBackendOnly();

    this.ambientLight.dispose();
    this.topLight.dispose();
    this.bottomLight.dispose();

    this.currentDoc = null;
    this.currentLayout = null;
  }

  private unmountBackendOnly(): void {
    this.detachEventListeners();
    if (this.backend) {
      try {
        this.backend.dispose();
      } catch {
        // Ignore backend dispose errors during teardown.
      }
    }
    if (this.canvasElement?.remove) {
      try {
        this.canvasElement.remove();
      } catch {
        // Ignore DOM detach errors in headless environments.
      }
    }
    this.backend = null;
    this.canvasElement = null;
    this.container = null;
  }

  private trackGeometry<T extends THREE.BufferGeometry>(geom: T): T {
    this.trackedGeometries.add(geom);
    return geom;
  }

  private trackMaterial<T extends THREE.Material>(mat: T): T {
    this.trackedMaterials.add(mat);
    return mat;
  }

  private clearSceneObjects(): void {
    for (const mesh of this.nodeMeshes) {
      mesh.dispose();
    }
    for (const obj of [...this.contentGroup.children]) {
      this.contentGroup.remove(obj);
    }

    for (const geom of Array.from(this.trackedGeometries)) {
      geom.dispose();
      this.trackedGeometries.delete(geom);
    }
    for (const mat of Array.from(this.trackedMaterials)) {
      mat.dispose();
      this.trackedMaterials.delete(mat);
    }

    this.plateEntries.clear();
    this.subgraphEntries = [];
    this.nodeMeshes = [];
    this.nodeLookupByMesh.clear();
    this.nodeEntryMap.clear();
    this.edgeEntries = [];
    this.edgeMaterials = null;
  }

  private buildSceneGraph(doc: OntologySceneDocument, layout: SceneLayoutResult): void {
    // 1) Horizontal tier plates (Tier 1..4)
    for (const tier of TIERS) {
      const plate = layout.plates[tier];
      const hex = this.theme.plateColors[tier];
      const plateGeom = this.trackGeometry(
        new THREE.BoxGeometry(plate.width, PLATE_THICKNESS, plate.depth),
      );
      const plateMat = this.trackMaterial(
        new THREE.MeshPhongMaterial({
          color: hex,
          transparent: true,
          opacity: 0.14,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      const plateMesh = new THREE.Mesh(plateGeom, plateMat);
      plateMesh.position.set(0, plate.y - PLATE_OFFSET_Y, 0);
      plateMesh.userData = { hitKind: "plate", tier };

      const borderGeom = this.trackGeometry(new THREE.EdgesGeometry(plateGeom));
      const borderMat = this.trackMaterial(
        new THREE.LineBasicMaterial({
          color: hex,
          transparent: true,
          opacity: 0.45,
        }),
      );
      const border = new THREE.LineSegments(borderGeom, borderMat);
      plateMesh.add(border);

      this.contentGroup.add(plateMesh);
      this.plateEntries.set(tier, {
        geometry: plate,
        mesh: plateMesh,
        material: plateMat,
        borderMaterial: borderMat,
      });
    }

    // 2) Subgraph region pads
    for (const sg of layout.subgraphs) {
      const hex = this.theme.plateColors[sg.tier];
      const sgGeom = this.trackGeometry(
        new THREE.BoxGeometry(sg.width, SUBGRAPH_THICKNESS, sg.depth),
      );
      const sgMat = this.trackMaterial(
        new THREE.MeshPhongMaterial({
          color: hex,
          transparent: true,
          opacity: 0.22,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      const sgMesh = new THREE.Mesh(sgGeom, sgMat);
      sgMesh.position.set(sg.center.x, sg.center.y - SUBGRAPH_OFFSET_Y, sg.center.z);
      sgMesh.userData = { hitKind: "subgraph", graphId: sg.graphId, tier: sg.tier };

      const sgBorderGeom = this.trackGeometry(new THREE.EdgesGeometry(sgGeom));
      const sgBorderMat = this.trackMaterial(
        new THREE.LineBasicMaterial({
          color: hex,
          transparent: true,
          opacity: 0.6,
        }),
      );
      const sgBorder = new THREE.LineSegments(sgBorderGeom, sgBorderMat);
      sgMesh.add(sgBorder);

      this.contentGroup.add(sgMesh);
      this.subgraphEntries.push({
        geometry: sg,
        mesh: sgMesh,
        material: sgMat,
        borderMaterial: sgBorderMat,
      });
    }

    // 3) Instanced nodes grouped by NodeKind
    const nodesByKind = new Map<NodeKind, OntologyNode[]>();
    for (const kind of NODE_KIND_ORDER) {
      nodesByKind.set(kind, []);
    }
    for (const node of doc.nodes) {
      const kind: NodeKind = node.kind ?? "instance";
      const bucket = nodesByKind.get(kind);
      if (bucket) {
        bucket.push(node);
      } else {
        nodesByKind.get("instance")?.push(node);
      }
    }

    for (const kind of NODE_KIND_ORDER) {
      const nodes = nodesByKind.get(kind);
      if (!nodes || nodes.length === 0) {
        continue;
      }

      const geom = this.trackGeometry(createNodeGeometry(kind));
      const mat = this.trackMaterial(
        new THREE.MeshPhongMaterial({
          color: 0xffffff,
          shininess: 48,
        }),
      );
      const mesh = new THREE.InstancedMesh(geom, mat, nodes.length);
      mesh.userData = { hitKind: "nodeGroup", kind };

      const idList: string[] = [];
      for (let idx = 0; idx < nodes.length; idx += 1) {
        const node = nodes[idx];
        const positioned = layout.nodes[node.id];
        if (!positioned) {
          continue;
        }
        const instanceId = idList.length;
        idList.push(node.id);
        this.nodeEntryMap.set(node.id, {
          node,
          kind,
          radius: positioned.radius,
          basePos: positioned.position,
          currentPos: {
            x: positioned.position.x,
            y: positioned.position.y,
            z: positioned.position.z,
          },
          mesh,
          instanceId,
        });
      }

      mesh.count = idList.length;
      if (idList.length > 0) {
        this.nodeMeshes.push(mesh);
        this.nodeLookupByMesh.set(mesh, idList);
        this.contentGroup.add(mesh);
      } else {
        mesh.dispose();
      }
    }

    // 4) Curved 3D Cubic Bézier edges
    this.edgeMaterials = this.createEdgeMaterials();
    const vertexCount = EDGE_SEGMENTS + 1;

    for (const routed of layout.edges) {
      const sourceNode = layout.nodes[routed.source];
      const targetNode = layout.nodes[routed.target];
      if (!sourceNode || !targetNode) {
        continue;
      }

      const positions = new Float32Array(vertexCount * 3);
      const geom = this.trackGeometry(new THREE.BufferGeometry());
      const posAttr = new THREE.BufferAttribute(positions, 3);
      geom.setAttribute("position", posAttr);

      const entry: EdgeRenderEntry = {
        routed,
        sourceTier: sourceNode.tier,
        targetTier: targetNode.tier,
        line: new THREE.Line(geom, this.edgeMaterials[routed.relationKind].normal),
        geometry: geom,
        positions,
        posAttr,
      };
      entry.line.userData = {
        hitKind: "edge",
        edgeId: routed.id,
        relationKind: routed.relationKind,
      };

      this.sampleEdgeGeometry(entry, layout.plates, this.currentElevations);
      this.contentGroup.add(entry.line);
      this.edgeEntries.push(entry);
    }
  }

  private createEdgeMaterials(): Record<EdgeRelationKind, EdgeMaterialGroup> {
    const intraHex = getEdgeColorHex(this.theme, "intra-graph");
    const interHex = getEdgeColorHex(this.theme, "inter-graph");
    const crossHex = getEdgeColorHex(this.theme, "cross-tier");

    return {
      "intra-graph": {
        normal: this.trackMaterial(
          new THREE.LineBasicMaterial({ color: intraHex, transparent: true, opacity: 0.5 }),
        ),
        highlighted: this.trackMaterial(
          new THREE.LineBasicMaterial({ color: intraHex, transparent: true, opacity: 1.0 }),
        ),
        dimmed: this.trackMaterial(
          new THREE.LineBasicMaterial({ color: intraHex, transparent: true, opacity: 0.12 }),
        ),
      },
      "inter-graph": {
        normal: this.trackMaterial(
          new THREE.LineDashedMaterial({
            color: interHex,
            dashSize: 5,
            gapSize: 3,
            transparent: true,
            opacity: 0.78,
          }),
        ),
        highlighted: this.trackMaterial(
          new THREE.LineDashedMaterial({
            color: interHex,
            dashSize: 5,
            gapSize: 3,
            transparent: true,
            opacity: 1.0,
          }),
        ),
        dimmed: this.trackMaterial(
          new THREE.LineDashedMaterial({
            color: interHex,
            dashSize: 5,
            gapSize: 3,
            transparent: true,
            opacity: 0.14,
          }),
        ),
      },
      "cross-tier": {
        normal: this.trackMaterial(
          new THREE.LineBasicMaterial({ color: crossHex, transparent: true, opacity: 0.85 }),
        ),
        highlighted: this.trackMaterial(
          new THREE.LineBasicMaterial({
            color: this.theme.highlightColor,
            transparent: true,
            opacity: 1.0,
          }),
        ),
        dimmed: this.trackMaterial(
          new THREE.LineBasicMaterial({ color: crossHex, transparent: true, opacity: 0.15 }),
        ),
      },
    };
  }

  private sampleEdgeGeometry(
    entry: EdgeRenderEntry,
    basePlates: Readonly<Record<OntologyTier, PlateGeometry>>,
    elevations: Readonly<Record<OntologyTier, number>>,
  ): void {
    const [c0, c1, c2, c3] = entry.routed.controlPoints;
    const srcY = elevations[entry.sourceTier];
    const dstY = elevations[entry.targetTier];

    if (entry.routed.relationKind === "cross-tier") {
      const dy = dstY - srcY;
      this.curveV0.set(c0.x, srcY, c0.z);
      this.curveV1.set(c1.x, srcY + dy * 0.45, c1.z);
      this.curveV2.set(c2.x, dstY - dy * 0.45, c2.z);
      this.curveV3.set(c3.x, dstY, c3.z);
    } else {
      const deltaY = srcY - basePlates[entry.sourceTier].y;
      this.curveV0.set(c0.x, c0.y + deltaY, c0.z);
      this.curveV1.set(c1.x, c1.y + deltaY, c1.z);
      this.curveV2.set(c2.x, c2.y + deltaY, c2.z);
      this.curveV3.set(c3.x, c3.y + deltaY, c3.z);
    }

    const vertexCount = EDGE_SEGMENTS + 1;
    for (let i = 0; i < vertexCount; i += 1) {
      this.bezierCurve.getPoint(i / EDGE_SEGMENTS, this.sampledPt);
      const offset = i * 3;
      entry.positions[offset] = this.sampledPt.x;
      entry.positions[offset + 1] = this.sampledPt.y;
      entry.positions[offset + 2] = this.sampledPt.z;
    }

    entry.posAttr.needsUpdate = true;
    entry.geometry.computeBoundingSphere();
    if (entry.routed.relationKind === "inter-graph") {
      entry.line.computeLineDistances();
    }
  }

  private applyCurrentElevationsToScene(): void {
    if (!this.currentLayout) {
      return;
    }

    for (const [tier, plate] of this.plateEntries.entries()) {
      plate.mesh.position.y = this.currentElevations[tier] - PLATE_OFFSET_Y;
    }

    for (const sg of this.subgraphEntries) {
      const basePlateY = this.currentLayout.plates[sg.geometry.tier].y;
      const deltaY = this.currentElevations[sg.geometry.tier] - basePlateY;
      sg.mesh.position.y = sg.geometry.center.y + deltaY - SUBGRAPH_OFFSET_Y;
    }

    for (const entry of this.nodeEntryMap.values()) {
      const basePlateY = this.currentLayout.plates[entry.node.tier].y;
      const deltaY = this.currentElevations[entry.node.tier] - basePlateY;
      entry.currentPos.y = entry.basePos.y + deltaY;
    }

    for (const edgeEntry of this.edgeEntries) {
      this.sampleEdgeGeometry(edgeEntry, this.currentLayout.plates, this.currentElevations);
    }

    this.applySelectionStyles();
  }

  private applySelectionStyles(): void {
    for (const [tier, plate] of this.plateEntries.entries()) {
      plate.mesh.visible = this.selection.visibleTiers[tier];
    }

    for (const sg of this.subgraphEntries) {
      sg.mesh.visible =
        this.selection.visibleTiers[sg.geometry.tier] &&
        this.isGraphVisible(sg.geometry.graphId);
    }

    const highlightedNodes = new Set<string>();
    const highlightedEdges = new Set<string>();
    let hasActiveSelection = false;

    if (this.currentDoc && this.selection.selectedNodeId) {
      const detail = getNodeDetail(this.currentDoc, this.selection.selectedNodeId);
      if (detail) {
        hasActiveSelection = true;
        highlightedNodes.add(detail.node.id);
        for (const kind of EDGE_RELATION_KINDS) {
          for (const edge of detail.incoming[kind]) {
            highlightedNodes.add(edge.source);
            highlightedEdges.add(edge.id);
          }
          for (const edge of detail.outgoing[kind]) {
            highlightedNodes.add(edge.target);
            highlightedEdges.add(edge.id);
          }
        }
        for (const tier of TIERS) {
          for (const lineageNode of detail.tierLineage[tier]) {
            highlightedNodes.add(lineageNode.id);
          }
        }
        for (const edgeEntry of this.edgeEntries) {
          if (
            edgeEntry.routed.relationKind === "cross-tier" &&
            highlightedNodes.has(edgeEntry.routed.source) &&
            highlightedNodes.has(edgeEntry.routed.target)
          ) {
            highlightedEdges.add(edgeEntry.routed.id);
          }
        }
      }
    }

    this.bgColor.set(this.theme.backgroundColor);
    this.highlightColor.set(this.theme.highlightColor);

    for (const entry of this.nodeEntryMap.values()) {
      const visible = this.isNodeVisible(entry.node);
      if (!visible) {
        this.tempPos.set(entry.currentPos.x, entry.currentPos.y, entry.currentPos.z);
        this.tempScale.set(0, 0, 0);
        this.tempMatrix.compose(this.tempPos, this.tempQuat, this.tempScale);
        entry.mesh.setMatrixAt(entry.instanceId, this.tempMatrix);
        continue;
      }

      const isSelected = entry.node.id === this.selection.selectedNodeId;
      const isHovered = entry.node.id === this.selection.hoveredNodeId;
      const isRelated = highlightedNodes.has(entry.node.id);

      let scaleFactor = entry.radius;
      if (isSelected) {
        scaleFactor = entry.radius * 1.4;
      } else if (isHovered) {
        scaleFactor = entry.radius * 1.25;
      } else if (isRelated) {
        scaleFactor = entry.radius * 1.15;
      }

      this.tempPos.set(entry.currentPos.x, entry.currentPos.y, entry.currentPos.z);
      this.tempScale.set(scaleFactor, scaleFactor, scaleFactor);
      this.tempMatrix.compose(this.tempPos, this.tempQuat, this.tempScale);
      entry.mesh.setMatrixAt(entry.instanceId, this.tempMatrix);

      this.baseColor.set(this.theme.plateColors[entry.node.tier]);
      if (isSelected) {
        this.tempColor.copy(this.highlightColor);
      } else if (isHovered) {
        this.tempColor.copy(this.baseColor).lerp(this.highlightColor, 0.5);
      } else if (hasActiveSelection && !isRelated) {
        this.tempColor.copy(this.baseColor).lerp(this.bgColor, 0.72);
      } else {
        this.tempColor.copy(this.baseColor);
      }
      entry.mesh.setColorAt(entry.instanceId, this.tempColor);
    }

    for (const mesh of this.nodeMeshes) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) {
        mesh.instanceColor.needsUpdate = true;
      }
      mesh.computeBoundingBox();
      mesh.computeBoundingSphere();
    }

    if (this.edgeMaterials) {
      for (const edgeEntry of this.edgeEntries) {
        const srcEntry = this.nodeEntryMap.get(edgeEntry.routed.source);
        const dstEntry = this.nodeEntryMap.get(edgeEntry.routed.target);
        const visible =
          Boolean(srcEntry && this.isNodeVisible(srcEntry.node)) &&
          Boolean(dstEntry && this.isNodeVisible(dstEntry.node));
        edgeEntry.line.visible = visible;

        if (!visible) {
          continue;
        }
        const group = this.edgeMaterials[edgeEntry.routed.relationKind];
        if (!hasActiveSelection) {
          edgeEntry.line.material = group.normal;
        } else if (highlightedEdges.has(edgeEntry.routed.id)) {
          edgeEntry.line.material = group.highlighted;
        } else {
          edgeEntry.line.material = group.dimmed;
        }
      }
    }
  }

  private isGraphVisible(graphId: string): boolean {
    return this.visibleGraphIdSet === null || this.visibleGraphIdSet.has(graphId);
  }

  private isNodeVisible(node: OntologyNode): boolean {
    return this.selection.visibleTiers[node.tier] && this.isGraphVisible(node.graphId);
  }

  private getActiveWorldBounds(): { readonly min: Vec3; readonly max: Vec3 } {
    if (!this.currentLayout) {
      return {
        min: { x: -240, y: -180, z: -240 },
        max: { x: 240, y: 180, z: 240 },
      };
    }
    const minY = Math.min(
      this.currentElevations[1],
      this.currentElevations[2],
      this.currentElevations[3],
      this.currentElevations[4],
    );
    const maxY = Math.max(
      this.currentElevations[1],
      this.currentElevations[2],
      this.currentElevations[3],
      this.currentElevations[4],
    );
    return {
      min: {
        x: this.currentLayout.bounds.min.x,
        y: Math.min(minY - 10, this.currentLayout.bounds.min.y),
        z: this.currentLayout.bounds.min.z,
      },
      max: {
        x: this.currentLayout.bounds.max.x,
        y: Math.max(maxY + 10, this.currentLayout.bounds.max.y),
        z: this.currentLayout.bounds.max.z,
      },
    };
  }

  private syncThreeCamera(): void {
    const pose = this.cameraController.getPose();
    const world = this.cameraController.toWorldTransform();
    this.camera.fov = pose.fovDeg;
    this.camera.aspect = this.viewportWidth / Math.max(1, this.viewportHeight);
    this.camera.position.set(world.position.x, world.position.y, world.position.z);
    this.camera.up.set(world.up.x, world.up.y, world.up.z);
    this.camera.lookAt(world.target.x, world.target.y, world.target.z);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
  }

  /** Renders a single frame immediately (used after external camera mutations). */
  render(): void {
    this.renderFrame();
  }

  private renderFrame(): void {
    if (!this.backend || this.isDisposed || this.isContextLost) {
      return;
    }
    this.syncThreeCamera();
    this.backend.render(this.scene, this.camera);
  }

  private startAnimationLoopIfSupported(): void {
    this.stopAnimationLoop();
    if (!this.requestAnimationFrameFn || !this.activeTransition) {
      return;
    }
    const tick = (frameTimeMs: number) => {
      if (this.isDisposed || !this.activeTransition) {
        this.rafHandle = null;
        return;
      }
      const keepGoing = this.stepAnimation(frameTimeMs);
      if (keepGoing && this.requestAnimationFrameFn) {
        this.rafHandle = this.requestAnimationFrameFn(tick);
      } else {
        this.rafHandle = null;
      }
    };
    this.rafHandle = this.requestAnimationFrameFn(tick);
  }

  private stopAnimationLoop(): void {
    if (this.rafHandle !== null && this.cancelAnimationFrameFn) {
      this.cancelAnimationFrameFn(this.rafHandle);
    }
    this.rafHandle = null;
  }

  private getViewportRect(): {
    readonly left: number;
    readonly top: number;
    readonly width: number;
    readonly height: number;
  } {
    const rect =
      this.canvasElement?.getBoundingClientRect?.() ??
      this.container?.getBoundingClientRect?.();
    if (rect && rect.width > 0 && rect.height > 0) {
      return rect;
    }
    return {
      left: 0,
      top: 0,
      width: this.viewportWidth,
      height: this.viewportHeight,
    };
  }

  private addListener(
    target: CanvasLike,
    type: string,
    listener: EventListenerOrEventListenerObject,
  ): void {
    if (!target.addEventListener || !target.removeEventListener) {
      return;
    }
    target.addEventListener(type, listener);
    this.registeredListeners.push({
      target: target as Pick<CanvasLike, "removeEventListener">,
      type,
      listener,
    });
  }

  private detachEventListeners(): void {
    for (const reg of this.registeredListeners) {
      reg.target.removeEventListener?.(reg.type, reg.listener);
    }
    this.registeredListeners.length = 0;
  }

  private attachEventListeners(): void {
    const target = this.canvasElement;
    if (!target) {
      return;
    }

    this.addListener(target, "webglcontextlost", (event: Event) => {
      event.preventDefault?.();
      this.isContextLost = true;
      const reason =
        (event as { readonly statusMessage?: string }).statusMessage ||
        "WebGL context lost";
      this.callbacks.onContextLost?.(reason);
    });

    this.addListener(target, "webglcontextrestored", () => {
      this.isContextLost = false;
      this.renderFrame();
      this.callbacks.onContextRestored?.();
    });

    this.addListener(target, "contextmenu", (event: Event) => {
      event.preventDefault?.();
    });

    this.addListener(target, "pointerdown", (event: Event) => {
      const ptr = event as PointerEvent;
      if (!Number.isFinite(ptr.clientX) || !Number.isFinite(ptr.clientY)) {
        return;
      }
      let mode: PointerInteractionState["mode"] = "none";
      if (ptr.button === 1 || ptr.button === 2 || (ptr.button === 0 && ptr.shiftKey)) {
        mode = "pan";
      } else if (ptr.button === 0 && ptr.altKey) {
        mode = "tilt";
      } else if (ptr.button === 0) {
        mode = "rotate";
      }

      this.activePointer = {
        pointerId: ptr.pointerId,
        button: ptr.button,
        mode,
        downX: ptr.clientX,
        downY: ptr.clientY,
        lastX: ptr.clientX,
        lastY: ptr.clientY,
        isDragging: false,
      };

      try {
        target.setPointerCapture?.(ptr.pointerId);
      } catch {
        // Synthetic pointer events in tests may not map to live browser pointers.
      }
    });

    this.addListener(target, "pointermove", (event: Event) => {
      const ptr = event as PointerEvent;
      if (!Number.isFinite(ptr.clientX) || !Number.isFinite(ptr.clientY)) {
        return;
      }

      if (this.activePointer && this.activePointer.pointerId === ptr.pointerId) {
        const dx = ptr.clientX - this.activePointer.lastX;
        const dy = ptr.clientY - this.activePointer.lastY;
        this.activePointer.lastX = ptr.clientX;
        this.activePointer.lastY = ptr.clientY;

        if (
          !this.activePointer.isDragging &&
          !isPointerClick(
            this.activePointer.downX,
            this.activePointer.downY,
            ptr.clientX,
            ptr.clientY,
            CLICK_DRAG_THRESHOLD_PX,
          )
        ) {
          this.activePointer.isDragging = true;
        }

        if (this.activePointer.isDragging) {
          switch (this.activePointer.mode) {
            case "rotate":
              this.cameraController.rotate(-dx * 0.008, -dy * 0.008);
              this.renderFrame();
              break;
            case "pan": {
              const panScale = this.cameraController.getPose().distance * 0.0018;
              this.cameraController.pan(-dx * panScale, dy * panScale);
              this.renderFrame();
              break;
            }
            case "tilt":
              this.cameraController.tilt(dx * 0.006);
              this.renderFrame();
              break;
            case "none":
              break;
          }
        }
        return;
      }

      if (!this.activePointer && this.callbacks.onHoverNode) {
        const hit = this.pickAtScreenPoint(ptr.clientX, ptr.clientY);
        const hoveredId = hit.kind === "node" ? hit.nodeId : null;
        if (hoveredId !== this.lastHoveredNodeId) {
          this.lastHoveredNodeId = hoveredId;
          this.callbacks.onHoverNode(hoveredId);
        }
      }
    });

    const endPointer = (event: Event, allowClick: boolean) => {
      const ptr = event as PointerEvent;
      if (!this.activePointer || this.activePointer.pointerId !== ptr.pointerId) {
        return;
      }
      const interaction = this.activePointer;
      this.activePointer = null;

      try {
        target.releasePointerCapture?.(ptr.pointerId);
      } catch {
        // Ignore release errors for synthetic events.
      }

      if (
        allowClick &&
        interaction.button === 0 &&
        interaction.mode === "rotate" &&
        isPointerClick(
          interaction.downX,
          interaction.downY,
          ptr.clientX,
          ptr.clientY,
          CLICK_DRAG_THRESHOLD_PX,
        )
      ) {
        const hit = this.pickAtScreenPoint(ptr.clientX, ptr.clientY);
        this.callbacks.onSelectNode?.(hit.kind === "node" ? hit.nodeId : null);
      }
    };

    this.addListener(target, "pointerup", (event: Event) => endPointer(event, true));
    this.addListener(target, "pointercancel", (event: Event) => endPointer(event, false));

    this.addListener(target, "wheel", (event: Event) => {
      const wheel = event as WheelEvent;
      wheel.preventDefault?.();
      if (!Number.isFinite(wheel.deltaY) || wheel.deltaY === 0) {
        return;
      }
      const clampedDelta = Math.sign(wheel.deltaY) * Math.min(Math.abs(wheel.deltaY), 240);
      const factor = Math.pow(1.0015, clampedDelta);
      this.cameraController.zoom(factor);
      this.renderFrame();
    });

    this.addListener(target, "dblclick", (event: Event) => {
      const mouse = event as MouseEvent;
      const hit = this.pickAtScreenPoint(mouse.clientX, mouse.clientY);
      if (hit.kind === "node") {
        this.focusNode(hit.nodeId);
      } else {
        this.applyCameraPreset("isometric");
      }
    });
  }
}
