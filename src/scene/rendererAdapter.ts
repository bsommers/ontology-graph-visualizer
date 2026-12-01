import type { SceneLayoutResult, Vec3 } from "../layout/plateTreeLayout";
import type {
  OntologySceneDocument,
  OntologyTier,
  TreeOrientation,
} from "../model/ontologyGraph";
import type {
  CameraController,
  CameraPreset,
  HitResult,
  SelectionState,
} from "./cameraContract";

export type BackdropMode = "solid" | "space" | "sky";

export type PointerToolMode = "orbit" | "move-xz";

export interface RendererThemeTokens {
  readonly mode: "dark" | "light" | "neon";
  readonly backgroundColor: string;
  readonly backdropMode?: BackdropMode;
  readonly neonGlow?: boolean;
  readonly showNodeLabels?: boolean;
  readonly showEdgeLabels?: boolean;
  readonly showPlanes?: boolean;
  readonly showGroupings?: boolean;
  readonly plateColors: Readonly<Record<OntologyTier, string>>;
  readonly edgeColors: {
    readonly intraGraph: string;
    readonly interGraph: string;
    readonly crossTier: string;
  };
  readonly highlightColor: string;
}

export interface RendererCallbacks {
  readonly onSelectNode?: (nodeId: string | null) => void;
  readonly onHoverNode?: (nodeId: string | null) => void;
  readonly onOrientationChange?: (orientation: TreeOrientation) => void;
  readonly onContextLost?: (reason: string) => void;
  readonly onContextRestored?: () => void;
  readonly onError?: (message: string) => void;
  readonly onNodeDragStart?: (nodeId: string) => void;
  readonly onNodeDragMove?: (
    nodeId: string,
    offset: { readonly dx: number; readonly dz: number },
  ) => void;
  readonly onNodeDragEnd?: (
    nodeId: string,
    offset: { readonly dx: number; readonly dz: number },
  ) => void;
}

export interface RendererMountOptions {
  readonly container: HTMLElement;
  readonly theme?: RendererThemeTokens;
  readonly callbacks?: RendererCallbacks;
  readonly reducedMotion?: boolean;
}

export interface RendererMetrics {
  readonly activeGeometries: number;
  readonly activeMaterials: number;
  readonly nodeCount: number;
  readonly edgeCount: number;
  readonly isDisposed: boolean;
  readonly isContextLost: boolean;
}

/** Renderer seam decoupling React UI from the Three.js (or future reagraph) 3D backend. */
export interface RendererAdapter {
  mount(options: RendererMountOptions): boolean;
  setDocument(doc: OntologySceneDocument, layout?: SceneLayoutResult): void;
  setOrientation(orientation: TreeOrientation, reducedMotion?: boolean): void;
  setSelection(selection: SelectionState): void;
  setTheme(theme: RendererThemeTokens): void;
  applyCameraPreset(preset: CameraPreset): void;
  focusNode(nodeId: string): boolean;
  getCameraController(): CameraController;
  pickAtScreenPoint(clientX: number, clientY: number): HitResult;
  resize(width: number, height: number): void;
  render?(): void;
  setPointerToolMode?(mode: PointerToolMode): void;
  getNodeWorldPosition?(nodeId: string): Vec3 | null;
  getMetrics(): RendererMetrics;
  dispose(): void;
}
