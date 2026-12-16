import * as THREE from "three";
import {
  DEFAULT_LAYOUT_CONFIG,
  computePlateElevations,
  computeSceneLayout,
  interpolatePlateElevations,
  routeEdgeBezier,
  type LayoutConfig,
  type PlateGeometry,
  type RoutedEdge,
  type SceneLayoutResult,
  type SubgraphRegionGeometry,
  type Vec3,
} from "../layout/plateTreeLayout";
import {
  ONTOLOGY_TIERS,
  getNodeDetail,
  validateSceneDocument,
  type EdgeRelationKind,
  type NodeKind,
  type OntologyEdge,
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
  BackdropMode,
  PointerToolMode,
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
const GLOW_RADIAL_SEGMENTS = 6;
const BACKDROP_DOME_RADIUS = 2600;
const MAX_NODE_LABELS = 500;
const MAX_EDGE_LABELS = 800;
const NODE_LABEL_OFFSET_Y = 5.2;
const EDGE_LABEL_OFFSET_Y = 2.0;
const NODE_LABEL_HEIGHT = 3.8;
const EDGE_LABEL_HEIGHT = 2.7;

export const DEFAULT_DARK_RENDERER_THEME: RendererThemeTokens = {
  mode: "dark",
  backgroundColor: "#111827",
  showNodeLabels: true,
  showEdgeLabels: true,
  showPlanes: true,
  showGroupings: true,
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
  showNodeLabels: true,
  showEdgeLabels: true,
  showPlanes: true,
  showGroupings: true,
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
  showNodeLabels: true,
  showEdgeLabels: true,
  showPlanes: true,
  showGroupings: true,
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
    showNodeLabels: source.showNodeLabels ?? true,
    showEdgeLabels: source.showEdgeLabels ?? true,
    showPlanes: source.showPlanes ?? true,
    showGroupings: source.showGroupings ?? true,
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
  readonly baseOffsetY: number;
  readonly isLenticular: boolean;
  readonly mesh: THREE.Mesh;
  readonly material: THREE.MeshPhongMaterial | THREE.ShaderMaterial;
  readonly haloMaterial?: THREE.ShaderMaterial;
  readonly borderMaterial: THREE.LineBasicMaterial;
  labelMaterial?: THREE.SpriteMaterial;
  labelTexture?: THREE.Texture;
}

interface SubgraphRenderEntry {
  readonly geometry: SubgraphRegionGeometry;
  readonly isSoftCloud: boolean;
  readonly mesh: THREE.Mesh;
  readonly material: THREE.MeshPhongMaterial | THREE.ShaderMaterial;
  readonly borderMaterial: THREE.LineBasicMaterial;
}

interface NodeRenderEntry {
  readonly node: OntologyNode;
  readonly kind: NodeKind;
  readonly radius: number;
  currentScale: number;
  readonly basePos: Vec3;
  readonly currentPos: { x: number; y: number; z: number };
  readonly mesh: THREE.InstancedMesh;
  readonly instanceId: number;
  labelSprite: THREE.Sprite | null;
  labelMaterial: THREE.SpriteMaterial | null;
  labelAspect: number;
}

interface EdgeMaterialGroup {
  readonly normal: THREE.LineBasicMaterial;
  readonly highlighted: THREE.LineBasicMaterial;
  readonly dimmed: THREE.LineBasicMaterial;
}

interface EdgeGlowMaterialGroup {
  readonly normal: THREE.ShaderMaterial;
  readonly highlighted: THREE.ShaderMaterial;
  readonly dimmed: THREE.ShaderMaterial;
}

interface EdgeRenderEntry {
  readonly edge: OntologyEdge;
  routed: RoutedEdge;
  readonly sourceTier: OntologyTier;
  readonly targetTier: OntologyTier;
  readonly line: THREE.Line;
  readonly geometry: THREE.BufferGeometry;
  readonly positions: Float32Array;
  readonly posAttr: THREE.BufferAttribute;
  readonly glowMesh: THREE.Mesh;
  readonly glowGeometry: THREE.BufferGeometry;
  readonly glowPositions: Float32Array;
  readonly glowNormals: Float32Array;
  readonly glowPosAttr: THREE.BufferAttribute;
  readonly glowNormAttr: THREE.BufferAttribute;
  readonly glowRadius: number;
  labelSprite: THREE.Sprite | null;
  labelMaterial: THREE.SpriteMaterial | null;
  labelAspect: number;
  readonly midpoint: { x: number; y: number; z: number };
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
  readonly mode: "rotate" | "pan" | "tilt" | "drag-node" | "none";
  readonly downX: number;
  readonly downY: number;
  lastX: number;
  lastY: number;
  isDragging: boolean;
  readonly dragNodeId?: string;
  readonly dragPlaneY?: number;
  readonly dragStartWorldX?: number;
  readonly dragStartWorldZ?: number;
  readonly dragGrabOffsetX?: number;
  readonly dragGrabOffsetZ?: number;
  dragDeltaX?: number;
  dragDeltaZ?: number;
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

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function createPlateLabelTexture(
  label: string,
  accentHex: string,
  mode: RendererThemeTokens["mode"],
): THREE.CanvasTexture | null {
  if (typeof document === "undefined") {
    return null;
  }
  const canvas = document.createElement("canvas");
  canvas.width = 768;
  canvas.height = 112;
  const ctx = canvas.getContext?.("2d");
  if (!ctx) {
    return null;
  }

  const isLight = mode === "light";
  const bgFill = isLight ? "rgba(248, 250, 252, 0.92)" : "rgba(15, 23, 42, 0.88)";
  const textFill = isLight ? "#0f172a" : "#f8fafc";

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Rounded pill backdrop
  const r = 18;
  const x = 6;
  const y = 6;
  const w = canvas.width - 12;
  const h = canvas.height - 12;
  drawRoundedRectPath(ctx, x, y, w, h, r);

  ctx.fillStyle = bgFill;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = accentHex;
  ctx.stroke();

  // Left accent bar
  ctx.fillStyle = accentHex;
  ctx.fillRect(x + 16, y + 18, 12, h - 36);

  // Tier label text
  ctx.fillStyle = textFill;
  ctx.font = "700 34px system-ui, -apple-system, Segoe UI, sans-serif";
  ctx.textBaseline = "middle";
  ctx.fillText(label, x + 44, y + h / 2, w - 64);

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

interface EntityLabelTextureResult {
  readonly texture: THREE.CanvasTexture;
  readonly aspect: number;
}

function createEntityLabelTexture(
  text: string,
  accentHex: string,
  mode: RendererThemeTokens["mode"],
  variant: "node" | "edge",
): EntityLabelTextureResult | null {
  if (typeof document === "undefined") {
    return null;
  }
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext?.("2d");
  if (!ctx) {
    return null;
  }

  const isNode = variant === "node";
  const maxChars = isNode ? 28 : 24;
  const trimmed = text.trim() || " ";
  const displayText =
    trimmed.length > maxChars ? `${trimmed.slice(0, maxChars - 1)}…` : trimmed;

  const minWidth = isNode ? 160 : 132;
  const maxWidth = isNode ? 440 : 360;
  const height = isNode ? 56 : 44;
  const font = isNode
    ? "600 22px system-ui, -apple-system, Segoe UI, sans-serif"
    : "600 17px system-ui, -apple-system, Segoe UI, sans-serif";
  const fallbackCharWidth = isNode ? 12.5 : 9.5;
  const horizontalPadding = isNode ? 44 : 36;

  ctx.font = font;
  const measuredWidth =
    typeof ctx.measureText === "function"
      ? ctx.measureText(displayText).width
      : displayText.length * fallbackCharWidth;
  const safeTextWidth =
    Number.isFinite(measuredWidth) && measuredWidth > 0
      ? measuredWidth
      : displayText.length * fallbackCharWidth;

  canvas.width = Math.round(
    Math.min(maxWidth, Math.max(minWidth, safeTextWidth + horizontalPadding)),
  );
  canvas.height = height;

  const isLight = mode === "light";
  const isNeon = mode === "neon";
  const bgFill = isLight
    ? "rgba(248, 250, 252, 0.94)"
    : isNeon
      ? "rgba(5, 7, 20, 0.92)"
      : "rgba(15, 23, 42, 0.90)";
  const textFill = isLight ? "#0f172a" : "#f8fafc";

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const pad = 3;
  const w = canvas.width - pad * 2;
  const h = canvas.height - pad * 2;
  drawRoundedRectPath(ctx, pad, pad, w, h, isNode ? 12 : 10);

  ctx.fillStyle = bgFill;
  ctx.fill();
  ctx.lineWidth = isNeon ? 2.5 : 2;
  ctx.strokeStyle = accentHex;
  ctx.stroke();

  const barWidth = isNode ? 6 : 5;
  const barInsetY = isNode ? 9 : 7;
  ctx.fillStyle = accentHex;
  ctx.fillRect(pad + 9, pad + barInsetY, barWidth, h - barInsetY * 2);

  const textX = pad + 9 + barWidth + (isNode ? 10 : 8);
  const maxDrawWidth = Math.max(24, canvas.width - textX - pad - 10);
  ctx.fillStyle = textFill;
  ctx.font = font;
  ctx.textBaseline = "middle";
  ctx.fillText(displayText, textX, canvas.height / 2, maxDrawWidth);

  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return {
    texture,
    aspect: canvas.width / canvas.height,
  };
}

const FILAMENT_GLOW_VERTEX_SHADER = `
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vNormalView = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPosition.xyz);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const FILAMENT_GLOW_FRAGMENT_SHADER = `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  void main() {
    float facing = abs(dot(normalize(vNormalView), normalize(vViewDir)));
    float emanation = pow(facing, 2.35) * uOpacity;
    gl_FragColor = vec4(uColor, emanation);
  }
`;

function createFilamentGlowMaterial(
  colorHex: string,
  opacity: number,
  useAdditive: boolean,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: opacity },
    },
    vertexShader: FILAMENT_GLOW_VERTEX_SHADER,
    fragmentShader: FILAMENT_GLOW_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: useAdditive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
}

const SOFT_CLOUD_VERTEX_SHADER = `
  uniform vec3 uRadii;
  varying vec3 vLocalUnit;
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  void main() {
    vLocalUnit = position / max(uRadii, vec3(0.001));
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vNormalView = normalMatrix * normal;
    vViewDir = -mvPosition.xyz;
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const SOFT_CLOUD_FRAGMENT_SHADER = `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uGlowBoost;
  varying vec3 vLocalUnit;
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  void main() {
    float radial = clamp(length(vLocalUnit.xz), 0.0, 1.0);
    float edgeFade = 1.0 - smoothstep(0.55, 1.0, radial);
    vec3 n = length(vNormalView) > 0.0001 ? normalize(vNormalView) : vec3(0.0, 1.0, 0.0);
    vec3 v = length(vViewDir) > 0.0001 ? normalize(vViewDir) : vec3(0.0, 0.0, 1.0);
    float ndotv = abs(dot(n, v));
    float bodyFade = pow(ndotv, 0.72);
    float alpha = uOpacity * edgeFade * bodyFade;
    float glowMix = clamp(0.18 * (1.0 - radial) + 0.16 * uGlowBoost, 0.0, 0.45);
    vec3 litColor = mix(uColor, vec3(1.0), glowMix);
    gl_FragColor = vec4(litColor, alpha);
  }
`;

const SOFT_CLOUD_HALO_FRAGMENT_SHADER = `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec3 vLocalUnit;
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  void main() {
    float radial = clamp(length(vLocalUnit.xz), 0.0, 1.0);
    float ring = smoothstep(0.32, 0.78, radial) * (1.0 - smoothstep(0.74, 1.0, radial));
    vec3 n = length(vNormalView) > 0.0001 ? normalize(vNormalView) : vec3(0.0, 1.0, 0.0);
    vec3 v = length(vViewDir) > 0.0001 ? normalize(vViewDir) : vec3(0.0, 0.0, 1.0);
    float ndotv = abs(dot(n, v));
    float glowAlpha = uOpacity * ring * pow(ndotv, 1.1);
    vec3 haloColor = mix(uColor, vec3(1.0), 0.22);
    gl_FragColor = vec4(haloColor, glowAlpha);
  }
`;

const SOFT_SUBGRAPH_VERTEX_SHADER = `
  varying vec3 vLocalPos;
  void main() {
    vLocalPos = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SOFT_SUBGRAPH_FRAGMENT_SHADER = `
  uniform vec3 uColor;
  uniform vec2 uRadiiXZ;
  uniform float uOpacity;
  uniform float uGlowBoost;
  varying vec3 vLocalPos;
  void main() {
    float radial = clamp(length(vLocalPos.xz / max(uRadiiXZ, vec2(0.001))), 0.0, 1.0);
    float edgeFade = 1.0 - smoothstep(0.52, 1.0, radial);
    float glowMix = clamp(0.16 * (1.0 - radial) + 0.14 * uGlowBoost, 0.0, 0.4);
    vec3 litColor = mix(uColor, vec3(1.0), glowMix);
    gl_FragColor = vec4(litColor, uOpacity * edgeFade);
  }
`;

function createSoftCloudMaterial(
  colorHex: string,
  rx: number,
  ry: number,
  rz: number,
  opacity: number,
  glowBoost: number,
  useAdditive: boolean,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uRadii: { value: new THREE.Vector3(rx, ry, rz) },
      uOpacity: { value: opacity },
      uGlowBoost: { value: glowBoost },
    },
    vertexShader: SOFT_CLOUD_VERTEX_SHADER,
    fragmentShader: SOFT_CLOUD_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: useAdditive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
}

function createSoftCloudHaloMaterial(
  colorHex: string,
  rx: number,
  ry: number,
  rz: number,
  opacity: number,
  useAdditive: boolean,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uRadii: { value: new THREE.Vector3(rx, ry, rz) },
      uOpacity: { value: opacity },
    },
    vertexShader: SOFT_CLOUD_VERTEX_SHADER,
    fragmentShader: SOFT_CLOUD_HALO_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: useAdditive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
}

function createSoftSubgraphCloudMaterial(
  colorHex: string,
  rx: number,
  rz: number,
  opacity: number,
  glowBoost: number,
  useAdditive: boolean,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uRadiiXZ: { value: new THREE.Vector2(rx, rz) },
      uOpacity: { value: opacity },
      uGlowBoost: { value: glowBoost },
    },
    vertexShader: SOFT_SUBGRAPH_VERTEX_SHADER,
    fragmentShader: SOFT_SUBGRAPH_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: useAdditive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
}

function createMulberryPrng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createSpaceBackdropTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") {
    return null;
  }
  const canvas = document.createElement("canvas");
  canvas.width = 2048;
  canvas.height = 1024;
  const ctx = canvas.getContext?.("2d");
  if (!ctx) {
    return null;
  }

  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const rng = createMulberryPrng(202611);
  for (let i = 0; i < 950; i += 1) {
    const sx = rng() * canvas.width;
    const sy = rng() * canvas.height;
    const r = 0.35 + rng() * 0.65;
    const alpha = 0.16 + rng() * 0.72;
    const tint = rng() > 0.18 ? "236, 242, 248" : "186, 230, 253";
    ctx.fillStyle = `rgba(${tint}, ${alpha.toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

function createSkyBackdropTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") {
    return null;
  }
  const canvas = document.createElement("canvas");
  canvas.width = 2048;
  canvas.height = 1024;
  const ctx = canvas.getContext?.("2d");
  if (!ctx) {
    return null;
  }

  const skyGrad = ctx.createLinearGradient(0, 0, 0, canvas.height);
  skyGrad.addColorStop(0, "#1e78d6");
  skyGrad.addColorStop(0.36, "#4ca3ef");
  skyGrad.addColorStop(0.55, "#9fd0f8");
  skyGrad.addColorStop(0.76, "#5ea9ec");
  skyGrad.addColorStop(1, "#2a7fd4");
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Distant wispy white cirrus cloud trails
  const rng = createMulberryPrng(774411);
  for (let i = 0; i < 68; i += 1) {
    const cx = rng() * canvas.width;
    const cy = 90 + rng() * (canvas.height - 180);
    const rx = 120 + rng() * 280;
    const ry = 8 + rng() * 18;
    const tilt = (rng() - 0.5) * 0.16;
    const alpha = 0.06 + rng() * 0.14;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(tilt);
    ctx.scale(1, ry / rx);
    const puff = ctx.createRadialGradient(0, 0, rx * 0.05, 0, 0, rx);
    puff.addColorStop(0, `rgba(255, 255, 255, ${alpha.toFixed(2)})`);
    puff.addColorStop(0.45, `rgba(255, 255, 255, ${(alpha * 0.42).toFixed(2)})`);
    puff.addColorStop(1, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = puff;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

function createSeededStarfieldPositions(count: number): Float32Array {
  const out = new Float32Array(count * 3);
  const rng = createMulberryPrng(991133);
  for (let i = 0; i < count; i += 1) {
    const u = rng();
    const v = rng();
    const theta = u * Math.PI * 2;
    const phi = Math.acos(2 * v - 1);
    const radius = 2000 + rng() * 500;
    const offset = i * 3;
    out[offset] = radius * Math.sin(phi) * Math.cos(theta);
    out[offset + 1] = radius * Math.cos(phi);
    out[offset + 2] = radius * Math.sin(phi) * Math.sin(theta);
  }
  return out;
}

function buildGlowTubeIndices(segments: number, radialSegments: number): Uint16Array {
  const indices = new Uint16Array(segments * radialSegments * 6);
  let ptr = 0;
  for (let i = 0; i < segments; i += 1) {
    const rowA = i * radialSegments;
    const rowB = (i + 1) * radialSegments;
    for (let j = 0; j < radialSegments; j += 1) {
      const nextJ = (j + 1) % radialSegments;
      const a = rowA + j;
      const b = rowB + j;
      const c = rowB + nextJ;
      const d = rowA + nextJ;
      indices[ptr] = a;
      indices[ptr + 1] = b;
      indices[ptr + 2] = d;
      indices[ptr + 3] = b;
      indices[ptr + 4] = c;
      indices[ptr + 5] = d;
      ptr += 6;
    }
  }
  return indices;
}

const SHARED_GLOW_TUBE_INDICES = buildGlowTubeIndices(EDGE_SEGMENTS, GLOW_RADIAL_SEGMENTS);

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
  private readonly backdropGroup = new THREE.Group();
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
  private readonly tubeTangent = new THREE.Vector3();
  private readonly tubeNormal = new THREE.Vector3();
  private readonly tubeBinormal = new THREE.Vector3();
  private readonly tubePrevPt = new THREE.Vector3();
  private readonly tubeCurrPt = new THREE.Vector3();
  private readonly tubeNextPt = new THREE.Vector3();
  private readonly tubeFallbackUp = new THREE.Vector3(0, 1, 0);
  private readonly tubeFallbackRight = new THREE.Vector3(1, 0, 0);

  private readonly ambientLight = new THREE.AmbientLight(0xffffff, 0.78);
  private readonly topLight = new THREE.DirectionalLight(0xffffff, 0.85);
  private readonly bottomLight = new THREE.DirectionalLight(0xdbeafe, 0.48);

  private readonly trackedGeometries = new Set<THREE.BufferGeometry>();
  private readonly trackedMaterials = new Set<THREE.Material>();
  private readonly trackedTextures = new Set<THREE.Texture>();
  private readonly backdropGeometries = new Set<THREE.BufferGeometry>();
  private readonly backdropMaterials = new Set<THREE.Material>();
  private readonly backdropTextures = new Set<THREE.Texture>();
  private readonly registeredListeners: ListenerRegistration[] = [];

  private backend: WebGLBackendLike | null = null;
  private container: HTMLElement | null = null;
  private canvasElement: CanvasLike | null = null;
  private theme: RendererThemeTokens = createRendererThemeTokens("dark");
  private activeBackdropMode: BackdropMode = "solid";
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
  private incidentEdgesByNode = new Map<string, EdgeRenderEntry[]>();
  private edgeMaterials: Record<EdgeRelationKind, EdgeMaterialGroup> | null = null;
  private edgeGlowMaterials: Record<EdgeRelationKind, EdgeGlowMaterialGroup> | null = null;
  private labelTextureCache = new Map<string, EntityLabelTextureResult>();

  private pointerToolMode: PointerToolMode = "orbit";
  private readonly dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly dragIntersectPt = new THREE.Vector3();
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
    this.scene.add(
      this.ambientLight,
      this.topLight,
      this.bottomLight,
      this.backdropGroup,
      this.contentGroup,
    );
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
      highlightedNodeIds: selection.highlightedNodeIds
        ? [...selection.highlightedNodeIds]
        : null,
      highlightedEdgeIds: selection.highlightedEdgeIds
        ? [...selection.highlightedEdgeIds]
        : null,
    };
    this.visibleGraphIdSet =
      selection.visibleGraphIds === "all" ? null : new Set(selection.visibleGraphIds);

    this.applySelectionStyles();
    this.renderFrame();
  }

  private getEffectiveClearColor(): string {
    const mode = this.theme.backdropMode ?? "solid";
    if (mode === "space") {
      return "#000000";
    }
    if (mode === "sky") {
      return "#4ca3ef";
    }
    return this.theme.backgroundColor;
  }

  private usesAdditiveGlow(): boolean {
    const backdrop = this.theme.backdropMode ?? "solid";
    if (backdrop === "sky") {
      return false;
    }
    if (backdrop === "space") {
      return true;
    }
    return this.theme.mode !== "light";
  }

  private clearBackdropObjects(): void {
    for (const obj of [...this.backdropGroup.children]) {
      this.backdropGroup.remove(obj);
    }
    for (const geom of Array.from(this.backdropGeometries)) {
      geom.dispose();
      this.backdropGeometries.delete(geom);
    }
    for (const mat of Array.from(this.backdropMaterials)) {
      mat.dispose();
      this.backdropMaterials.delete(mat);
    }
    for (const tex of Array.from(this.backdropTextures)) {
      tex.dispose();
      this.backdropTextures.delete(tex);
    }
  }

  private rebuildBackdrop(mode: BackdropMode): void {
    this.clearBackdropObjects();
    this.activeBackdropMode = mode;

    if (mode === "solid" || this.isDisposed) {
      return;
    }

    const domeGeom = new THREE.SphereGeometry(BACKDROP_DOME_RADIUS, 32, 24);
    this.backdropGeometries.add(domeGeom);

    const texture =
      mode === "space" ? createSpaceBackdropTexture() : createSkyBackdropTexture();
    if (texture) {
      this.backdropTextures.add(texture);
    }

    const domeMat = new THREE.MeshBasicMaterial({
      color: texture ? 0xffffff : mode === "space" ? "#000000" : "#4ca3ef",
      map: texture ?? null,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    this.backdropMaterials.add(domeMat);

    const domeMesh = new THREE.Mesh(domeGeom, domeMat);
    domeMesh.raycast = () => {};
    this.backdropGroup.add(domeMesh);

    if (mode === "space") {
      const starGeom = new THREE.BufferGeometry();
      starGeom.setAttribute(
        "position",
        new THREE.BufferAttribute(createSeededStarfieldPositions(560), 3),
      );
      this.backdropGeometries.add(starGeom);

      const starMat = new THREE.PointsMaterial({
        color: "#e2e8f0",
        size: 1.5,
        sizeAttenuation: false,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      });
      this.backdropMaterials.add(starMat);

      const stars = new THREE.Points(starGeom, starMat);
      stars.raycast = () => {};
      this.backdropGroup.add(stars);
    }
  }

  setTheme(theme: RendererThemeTokens): void {
    const prevTheme = this.theme;
    const nextBackdrop: BackdropMode = theme.backdropMode ?? "solid";
    const backdropChanged = nextBackdrop !== this.activeBackdropMode;
    const nextShowNodeLabels = theme.showNodeLabels ?? prevTheme.showNodeLabels ?? true;
    const nextShowEdgeLabels = theme.showEdgeLabels ?? prevTheme.showEdgeLabels ?? true;
    const nextShowPlanes = theme.showPlanes ?? prevTheme.showPlanes ?? true;
    const nextShowGroupings = theme.showGroupings ?? prevTheme.showGroupings ?? true;

    const modeChanged = prevTheme.mode !== theme.mode;
    const plateColorsChanged = TIERS.some(
      (tier) => prevTheme.plateColors[tier] !== theme.plateColors[tier],
    );
    const edgeColorsChanged =
      prevTheme.edgeColors.intraGraph !== theme.edgeColors.intraGraph ||
      prevTheme.edgeColors.interGraph !== theme.edgeColors.interGraph ||
      prevTheme.edgeColors.crossTier !== theme.edgeColors.crossTier;

    this.theme = {
      mode: theme.mode,
      backgroundColor: theme.backgroundColor,
      backdropMode: nextBackdrop,
      neonGlow: Boolean(theme.neonGlow),
      showNodeLabels: nextShowNodeLabels,
      showEdgeLabels: nextShowEdgeLabels,
      showPlanes: nextShowPlanes,
      showGroupings: nextShowGroupings,
      plateColors: { ...theme.plateColors },
      edgeColors: { ...theme.edgeColors },
      highlightColor: theme.highlightColor,
    };

    if (backdropChanged || (nextBackdrop !== "solid" && this.backdropGroup.children.length === 0)) {
      this.rebuildBackdrop(nextBackdrop);
    }

    const clearColor = this.getEffectiveClearColor();
    this.scene.background = new THREE.Color(clearColor);
    if (this.backend && !this.isContextLost) {
      this.backend.setClearColor(clearColor, 1);
    }

    const neon = Boolean(this.theme.neonGlow);
    const useAdditive = this.usesAdditiveGlow();
    const targetBlending = useAdditive ? THREE.AdditiveBlending : THREE.NormalBlending;

    for (const [tier, plate] of this.plateEntries.entries()) {
      const hex = this.theme.plateColors[tier];
      if (plate.material instanceof THREE.ShaderMaterial) {
        (plate.material.uniforms.uColor.value as THREE.Color).set(hex);
        plate.material.uniforms.uOpacity.value = neon ? 0.28 : 0.2;
        plate.material.uniforms.uGlowBoost.value = neon ? 1.0 : 0.45;
        if (plate.material.blending !== targetBlending) {
          plate.material.blending = targetBlending;
          plate.material.needsUpdate = true;
        }
      } else {
        plate.material.color.set(hex);
      }
      if (plate.haloMaterial) {
        (plate.haloMaterial.uniforms.uColor.value as THREE.Color).set(hex);
        plate.haloMaterial.uniforms.uOpacity.value = neon ? 0.26 : 0.16;
        if (plate.haloMaterial.blending !== targetBlending) {
          plate.haloMaterial.blending = targetBlending;
          plate.haloMaterial.needsUpdate = true;
        }
      }
      plate.borderMaterial.color.set(hex);
      plate.borderMaterial.opacity = plate.isLenticular
        ? neon
          ? 0.34
          : 0.14
        : neon
          ? 0.88
          : 0.45;

      if (plate.labelMaterial) {
        const tierLabel =
          ONTOLOGY_TIERS.find((spec) => spec.tier === tier)?.label ?? `Tier ${tier}`;
        const nextTexture = createPlateLabelTexture(tierLabel, hex, this.theme.mode);
        if (nextTexture) {
          if (plate.labelTexture) {
            plate.labelTexture.dispose();
            this.trackedTextures.delete(plate.labelTexture);
          }
          this.trackTexture(nextTexture);
          plate.labelMaterial.map = nextTexture;
          plate.labelMaterial.needsUpdate = true;
          plate.labelTexture = nextTexture;
        }
      }
    }
    for (const sg of this.subgraphEntries) {
      const hex = this.theme.plateColors[sg.geometry.tier];
      if (sg.material instanceof THREE.ShaderMaterial) {
        (sg.material.uniforms.uColor.value as THREE.Color).set(hex);
        sg.material.uniforms.uOpacity.value = neon ? 0.34 : 0.24;
        sg.material.uniforms.uGlowBoost.value = neon ? 1.0 : 0.4;
        if (sg.material.blending !== targetBlending) {
          sg.material.blending = targetBlending;
          sg.material.needsUpdate = true;
        }
      } else {
        sg.material.color.set(hex);
      }
      sg.borderMaterial.color.set(hex);
      sg.borderMaterial.opacity = sg.isSoftCloud
        ? neon
          ? 0.32
          : 0.16
        : 0.6;
    }

    const coreMix = neon ? 0.48 : 0;

    if (this.edgeMaterials) {
      for (const kind of EDGE_RELATION_KINDS) {
        const hex = getEdgeColorHex(this.theme, kind);
        const group = this.edgeMaterials[kind];
        group.normal.color.set(hex);
        group.dimmed.color.set(hex);
        group.highlighted.color.set(
          kind === "cross-tier" ? this.theme.highlightColor : hex,
        );
        if (coreMix > 0) {
          this.tempColor.set("#ffffff");
          group.normal.color.lerp(this.tempColor, coreMix);
          group.highlighted.color.lerp(this.tempColor, coreMix);
        }
        group.normal.opacity = neon
          ? 0.96
          : kind === "intra-graph"
            ? 0.5
            : kind === "inter-graph"
              ? 0.78
              : 0.85;
      }
    }

    if (this.edgeGlowMaterials) {
      const targetBlending = useAdditive ? THREE.AdditiveBlending : THREE.NormalBlending;
      for (const kind of EDGE_RELATION_KINDS) {
        const hex = getEdgeColorHex(this.theme, kind);
        const glowGroup = this.edgeGlowMaterials[kind];
        (glowGroup.normal.uniforms.uColor.value as THREE.Color).set(hex);
        (glowGroup.dimmed.uniforms.uColor.value as THREE.Color).set(hex);
        (glowGroup.highlighted.uniforms.uColor.value as THREE.Color).set(
          kind === "cross-tier" ? this.theme.highlightColor : hex,
        );
        for (const mat of [glowGroup.normal, glowGroup.highlighted, glowGroup.dimmed]) {
          if (mat.blending !== targetBlending) {
            mat.blending = targetBlending;
            mat.needsUpdate = true;
          }
        }
      }
    }

    if (modeChanged || plateColorsChanged || edgeColorsChanged) {
      this.refreshEntityLabelTextures();
    }
    if (nextShowNodeLabels) {
      this.ensureNodeLabelSprites();
    }
    if (nextShowEdgeLabels) {
      this.ensureEdgeLabelSprites();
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
    for (const plate of this.plateEntries.values()) {
      if (plate.mesh.visible) {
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

  setPointerToolMode(mode: PointerToolMode): void {
    this.pointerToolMode = mode;
  }

  getNodeWorldPosition(nodeId: string): Vec3 | null {
    const entry = this.nodeEntryMap.get(nodeId);
    if (!entry) {
      return null;
    }
    return {
      x: entry.currentPos.x,
      y: entry.currentPos.y,
      z: entry.currentPos.z,
    };
  }

  getMetrics(): RendererMetrics {
    return {
      activeGeometries: this.trackedGeometries.size + this.backdropGeometries.size,
      activeMaterials: this.trackedMaterials.size + this.backdropMaterials.size,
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
    this.clearBackdropObjects();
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

  private trackTexture<T extends THREE.Texture>(tex: T): T {
    this.trackedTextures.add(tex);
    return tex;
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
    for (const tex of Array.from(this.trackedTextures)) {
      tex.dispose();
      this.trackedTextures.delete(tex);
    }

    this.plateEntries.clear();
    this.subgraphEntries = [];
    this.nodeMeshes = [];
    this.nodeLookupByMesh.clear();
    this.nodeEntryMap.clear();
    this.edgeEntries = [];
    this.incidentEdgesByNode.clear();
    this.edgeMaterials = null;
    this.edgeGlowMaterials = null;
    this.labelTextureCache.clear();
  }

  private buildSceneGraph(doc: OntologySceneDocument, layout: SceneLayoutResult): void {
    const isLenticular = layout.planeShape === "lenticular";
    const plateSlabThickness = Math.max(PLATE_THICKNESS, layout.planeThickness);
    const baseOffsetY = layout.planeThickness > 0 ? 0 : PLATE_OFFSET_Y;
    const useEllipticalSubgraphs = isLenticular || layout.layoutMode !== "grid";
    const neon = Boolean(this.theme.neonGlow);
    const useAdditive = this.usesAdditiveGlow();

    // 1) Horizontal tier plates (Tier 1..4)
    for (const tier of TIERS) {
      const plate = layout.plates[tier];
      const hex = this.theme.plateColors[tier];
      const plateGeom = this.trackGeometry(
        isLenticular
          ? new THREE.SphereGeometry(1, 40, 18)
          : new THREE.BoxGeometry(plate.width, plateSlabThickness, plate.depth),
      );
      if (isLenticular) {
        plateGeom.scale(plate.width / 2, plateSlabThickness / 2, plate.depth / 2);
      }
      const plateMat = this.trackMaterial(
        isLenticular
          ? createSoftCloudMaterial(
              hex,
              plate.width / 2,
              plateSlabThickness / 2,
              plate.depth / 2,
              neon ? 0.28 : 0.2,
              neon ? 1.0 : 0.45,
              useAdditive,
            )
          : new THREE.MeshPhongMaterial({
              color: hex,
              transparent: true,
              opacity: 0.14,
              depthWrite: false,
              side: THREE.DoubleSide,
            }),
      );
      const plateMesh = new THREE.Mesh(plateGeom, plateMat);
      plateMesh.position.set(0, plate.y - baseOffsetY, 0);
      plateMesh.userData = { hitKind: "plate", tier };

      let haloMaterial: THREE.ShaderMaterial | undefined;
      if (isLenticular) {
        const haloRx = plate.width * 0.57;
        const haloRy = Math.max(plateSlabThickness * 0.68, 4);
        const haloRz = plate.depth * 0.57;
        const haloGeom = this.trackGeometry(new THREE.SphereGeometry(1, 40, 16));
        haloGeom.scale(haloRx, haloRy, haloRz);
        haloMaterial = this.trackMaterial(
          createSoftCloudHaloMaterial(
            hex,
            haloRx,
            haloRy,
            haloRz,
            neon ? 0.26 : 0.16,
            useAdditive,
          ),
        );
        const haloMesh = new THREE.Mesh(haloGeom, haloMaterial);
        haloMesh.raycast = () => {};
        haloMesh.userData = { hitKind: "plateHalo", tier };
        plateMesh.add(haloMesh);
      }

      const borderMat = this.trackMaterial(
        new THREE.LineBasicMaterial({
          color: hex,
          transparent: true,
          opacity: isLenticular
            ? neon
              ? 0.34
              : 0.14
            : neon
              ? 0.88
              : 0.45,
        }),
      );
      if (isLenticular) {
        const ringSegments = 64;
        const ringPositions = new Float32Array(ringSegments * 3);
        const rx = plate.width / 2;
        const rz = plate.depth / 2;
        for (let i = 0; i < ringSegments; i += 1) {
          const theta = (i / ringSegments) * Math.PI * 2;
          ringPositions[i * 3] = rx * Math.cos(theta);
          ringPositions[i * 3 + 1] = 0;
          ringPositions[i * 3 + 2] = rz * Math.sin(theta);
        }
        const borderGeom = this.trackGeometry(new THREE.BufferGeometry());
        borderGeom.setAttribute("position", new THREE.BufferAttribute(ringPositions, 3));
        const border = new THREE.LineLoop(borderGeom, borderMat);
        plateMesh.add(border);
      } else {
        const borderGeom = this.trackGeometry(new THREE.EdgesGeometry(plateGeom));
        const border = new THREE.LineSegments(borderGeom, borderMat);
        plateMesh.add(border);
      }

      const tierLabel =
        ONTOLOGY_TIERS.find((spec) => spec.tier === tier)?.label ?? `Tier ${tier}`;
      const labelTexture = createPlateLabelTexture(tierLabel, hex, this.theme.mode);
      let labelMaterial: THREE.SpriteMaterial | undefined;
      if (labelTexture) {
        this.trackTexture(labelTexture);
        labelMaterial = this.trackMaterial(
          new THREE.SpriteMaterial({
            map: labelTexture,
            transparent: true,
            depthWrite: false,
          }),
        );
        const sprite = new THREE.Sprite(labelMaterial);
        const spriteWidth = Math.min(180, Math.max(115, plate.width * 0.55));
        const spriteHeight = spriteWidth * (112 / 768);
        sprite.scale.set(spriteWidth, spriteHeight, 1);
        sprite.position.set(
          -plate.width / 2 + spriteWidth / 2,
          plateSlabThickness / 2 + spriteHeight / 2 + 4,
          plate.depth / 2 + 12,
        );
        sprite.raycast = () => {};
        plateMesh.add(sprite);
      }

      this.contentGroup.add(plateMesh);
      this.plateEntries.set(tier, {
        geometry: plate,
        baseOffsetY,
        isLenticular,
        mesh: plateMesh,
        material: plateMat,
        haloMaterial,
        borderMaterial: borderMat,
        labelMaterial,
        labelTexture: labelTexture ?? undefined,
      });
    }

    // 2) Subgraph region pads
    for (const sg of layout.subgraphs) {
      const hex = this.theme.plateColors[sg.tier];
      const sgGeom = this.trackGeometry(
        useEllipticalSubgraphs
          ? new THREE.CylinderGeometry(1, 1, SUBGRAPH_THICKNESS, 32)
          : new THREE.BoxGeometry(sg.width, SUBGRAPH_THICKNESS, sg.depth),
      );
      if (useEllipticalSubgraphs) {
        sgGeom.scale(sg.width / 2, 1, sg.depth / 2);
      }
      const sgMat = this.trackMaterial(
        useEllipticalSubgraphs
          ? createSoftSubgraphCloudMaterial(
              hex,
              sg.width / 2,
              sg.depth / 2,
              neon ? 0.34 : 0.24,
              neon ? 1.0 : 0.4,
              useAdditive,
            )
          : new THREE.MeshPhongMaterial({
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

      const sgBorderMat = this.trackMaterial(
        new THREE.LineBasicMaterial({
          color: hex,
          transparent: true,
          opacity: useEllipticalSubgraphs ? (neon ? 0.32 : 0.16) : 0.6,
        }),
      );
      if (useEllipticalSubgraphs) {
        const sgRingSegments = 32;
        const sgRingPositions = new Float32Array(sgRingSegments * 3);
        const sgRx = sg.width / 2;
        const sgRz = sg.depth / 2;
        const sgRimY = SUBGRAPH_THICKNESS / 2 + 0.05;
        for (let i = 0; i < sgRingSegments; i += 1) {
          const theta = (i / sgRingSegments) * Math.PI * 2;
          sgRingPositions[i * 3] = sgRx * Math.cos(theta);
          sgRingPositions[i * 3 + 1] = sgRimY;
          sgRingPositions[i * 3 + 2] = sgRz * Math.sin(theta);
        }
        const sgBorderGeom = this.trackGeometry(new THREE.BufferGeometry());
        sgBorderGeom.setAttribute("position", new THREE.BufferAttribute(sgRingPositions, 3));
        const sgBorder = new THREE.LineLoop(sgBorderGeom, sgBorderMat);
        sgMesh.add(sgBorder);
      } else {
        const sgBorderGeom = this.trackGeometry(new THREE.EdgesGeometry(sgGeom));
        const sgBorder = new THREE.LineSegments(sgBorderGeom, sgBorderMat);
        sgMesh.add(sgBorder);
      }

      this.contentGroup.add(sgMesh);
      this.subgraphEntries.push({
        geometry: sg,
        isSoftCloud: useEllipticalSubgraphs,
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
          currentScale: positioned.radius,
          basePos: positioned.position,
          currentPos: {
            x: positioned.position.x,
            y: positioned.position.y,
            z: positioned.position.z,
          },
          mesh,
          instanceId,
          labelSprite: null,
          labelMaterial: null,
          labelAspect: 1,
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

    // 4) Curved 3D Cubic Bézier edges + neon glow filament sheaths
    this.edgeMaterials = this.createEdgeMaterials();
    this.edgeGlowMaterials = this.createEdgeGlowMaterials();
    const vertexCount = EDGE_SEGMENTS + 1;
    const glowVertexCount = vertexCount * GLOW_RADIAL_SEGMENTS;
    const edgeById = new Map<string, OntologyEdge>(
      doc.edges.map((edge) => [edge.id, edge]),
    );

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

      const glowPositions = new Float32Array(glowVertexCount * 3);
      const glowNormals = new Float32Array(glowVertexCount * 3);
      const glowGeom = this.trackGeometry(new THREE.BufferGeometry());
      const glowPosAttr = new THREE.BufferAttribute(glowPositions, 3);
      const glowNormAttr = new THREE.BufferAttribute(glowNormals, 3);
      glowGeom.setAttribute("position", glowPosAttr);
      glowGeom.setAttribute("normal", glowNormAttr);
      glowGeom.setIndex(new THREE.BufferAttribute(SHARED_GLOW_TUBE_INDICES, 1));

      const glowMesh = new THREE.Mesh(
        glowGeom,
        this.edgeGlowMaterials[routed.relationKind].normal,
      );
      glowMesh.visible = Boolean(this.theme.neonGlow);
      glowMesh.raycast = () => {};

      const edge: OntologyEdge = edgeById.get(routed.id) ?? {
        id: routed.id,
        source: routed.source,
        target: routed.target,
        predicate: routed.id,
      };

      const entry: EdgeRenderEntry = {
        edge,
        routed,
        sourceTier: sourceNode.tier,
        targetTier: targetNode.tier,
        line: new THREE.Line(geom, this.edgeMaterials[routed.relationKind].normal),
        geometry: geom,
        positions,
        posAttr,
        glowMesh,
        glowGeometry: glowGeom,
        glowPositions,
        glowNormals,
        glowPosAttr,
        glowNormAttr,
        glowRadius: routed.relationKind === "cross-tier" ? 2.4 : 1.75,
        labelSprite: null,
        labelMaterial: null,
        labelAspect: 1,
        midpoint: { x: 0, y: 0, z: 0 },
      };
      entry.line.userData = {
        hitKind: "edge",
        edgeId: routed.id,
        relationKind: routed.relationKind,
      };

      this.sampleEdgeGeometry(entry, layout.plates, this.currentElevations);
      this.contentGroup.add(entry.line);
      this.contentGroup.add(entry.glowMesh);
      this.edgeEntries.push(entry);

      const registerIncidentEdge = (nodeId: string) => {
        const list = this.incidentEdgesByNode.get(nodeId);
        if (list) {
          list.push(entry);
        } else {
          this.incidentEdgesByNode.set(nodeId, [entry]);
        }
      };
      registerIncidentEdge(routed.source);
      if (routed.target !== routed.source) {
        registerIncidentEdge(routed.target);
      }
    }

    if (this.theme.showNodeLabels ?? true) {
      this.ensureNodeLabelSprites();
    }
    if (this.theme.showEdgeLabels ?? true) {
      this.ensureEdgeLabelSprites();
    }
  }

  private getOrCreateEntityLabelTexture(
    text: string,
    accentHex: string,
    mode: RendererThemeTokens["mode"],
    variant: "node" | "edge",
  ): EntityLabelTextureResult | null {
    const cacheKey = `${variant}\0${mode}\0${accentHex}\0${text}`;
    const cached = this.labelTextureCache.get(cacheKey);
    if (cached) {
      return cached;
    }
    const created = createEntityLabelTexture(text, accentHex, mode, variant);
    if (!created) {
      return null;
    }
    this.trackTexture(created.texture);
    this.labelTextureCache.set(cacheKey, created);
    return created;
  }

  private getNodeLabelText(node: OntologyNode): string {
    return node.label.trim() || node.id;
  }

  private getEdgeLabelText(edge: OntologyEdge): string {
    return edge.label?.trim() || edge.predicate.trim() || edge.id;
  }

  private ensureNodeLabelSprites(): void {
    if (!(this.theme.showNodeLabels ?? true) || this.isDisposed) {
      return;
    }
    let count = 0;
    for (const entry of this.nodeEntryMap.values()) {
      if (entry.labelSprite) {
        count += 1;
      }
    }
    for (const entry of this.nodeEntryMap.values()) {
      if (entry.labelSprite) {
        continue;
      }
      if (count >= MAX_NODE_LABELS) {
        break;
      }
      const labelText = this.getNodeLabelText(entry.node);
      const accentHex = this.theme.plateColors[entry.node.tier];
      const labelRes = this.getOrCreateEntityLabelTexture(
        labelText,
        accentHex,
        this.theme.mode,
        "node",
      );
      if (!labelRes) {
        break;
      }
      const material = this.trackMaterial(
        new THREE.SpriteMaterial({
          map: labelRes.texture,
          transparent: true,
          depthWrite: false,
        }),
      );
      const sprite = new THREE.Sprite(material);
      sprite.renderOrder = 10;
      sprite.scale.set(NODE_LABEL_HEIGHT * labelRes.aspect, NODE_LABEL_HEIGHT, 1);
      sprite.position.set(
        entry.currentPos.x,
        entry.currentPos.y + entry.radius + NODE_LABEL_OFFSET_Y,
        entry.currentPos.z,
      );
      sprite.raycast = () => {};
      sprite.userData = { hitKind: "nodeLabel", nodeId: entry.node.id };
      this.contentGroup.add(sprite);

      entry.labelSprite = sprite;
      entry.labelMaterial = material;
      entry.labelAspect = labelRes.aspect;
      count += 1;
    }
  }

  private ensureEdgeLabelSprites(): void {
    if (!(this.theme.showEdgeLabels ?? true) || this.isDisposed) {
      return;
    }
    let count = 0;
    for (const edgeEntry of this.edgeEntries) {
      if (edgeEntry.labelSprite) {
        count += 1;
      }
    }
    for (const edgeEntry of this.edgeEntries) {
      if (edgeEntry.labelSprite) {
        continue;
      }
      if (count >= MAX_EDGE_LABELS) {
        break;
      }
      const labelText = this.getEdgeLabelText(edgeEntry.edge);
      const accentHex = getEdgeColorHex(this.theme, edgeEntry.routed.relationKind);
      const labelRes = this.getOrCreateEntityLabelTexture(
        labelText,
        accentHex,
        this.theme.mode,
        "edge",
      );
      if (!labelRes) {
        break;
      }
      const material = this.trackMaterial(
        new THREE.SpriteMaterial({
          map: labelRes.texture,
          transparent: true,
          depthWrite: false,
        }),
      );
      const sprite = new THREE.Sprite(material);
      sprite.renderOrder = 9;
      sprite.scale.set(EDGE_LABEL_HEIGHT * labelRes.aspect, EDGE_LABEL_HEIGHT, 1);
      sprite.position.set(
        edgeEntry.midpoint.x,
        edgeEntry.midpoint.y + EDGE_LABEL_OFFSET_Y,
        edgeEntry.midpoint.z,
      );
      sprite.raycast = () => {};
      sprite.userData = { hitKind: "edgeLabel", edgeId: edgeEntry.edge.id };
      this.contentGroup.add(sprite);

      edgeEntry.labelSprite = sprite;
      edgeEntry.labelMaterial = material;
      edgeEntry.labelAspect = labelRes.aspect;
      count += 1;
    }
  }

  private refreshEntityLabelTextures(): void {
    const oldTextures = Array.from(this.labelTextureCache.values(), (entry) => entry.texture);
    this.labelTextureCache.clear();

    for (const entry of this.nodeEntryMap.values()) {
      if (!entry.labelSprite || !entry.labelMaterial) {
        continue;
      }
      const next = this.getOrCreateEntityLabelTexture(
        this.getNodeLabelText(entry.node),
        this.theme.plateColors[entry.node.tier],
        this.theme.mode,
        "node",
      );
      if (next) {
        entry.labelMaterial.map = next.texture;
        entry.labelMaterial.needsUpdate = true;
        entry.labelAspect = next.aspect;
      }
    }

    for (const edgeEntry of this.edgeEntries) {
      if (!edgeEntry.labelSprite || !edgeEntry.labelMaterial) {
        continue;
      }
      const next = this.getOrCreateEntityLabelTexture(
        this.getEdgeLabelText(edgeEntry.edge),
        getEdgeColorHex(this.theme, edgeEntry.routed.relationKind),
        this.theme.mode,
        "edge",
      );
      if (next) {
        edgeEntry.labelMaterial.map = next.texture;
        edgeEntry.labelMaterial.needsUpdate = true;
        edgeEntry.labelAspect = next.aspect;
        edgeEntry.labelSprite.scale.set(
          EDGE_LABEL_HEIGHT * next.aspect,
          EDGE_LABEL_HEIGHT,
          1,
        );
      }
    }

    for (const oldTex of oldTextures) {
      oldTex.dispose();
      this.trackedTextures.delete(oldTex);
    }
  }

  private createEdgeGlowMaterials(): Record<EdgeRelationKind, EdgeGlowMaterialGroup> {
    const intraHex = getEdgeColorHex(this.theme, "intra-graph");
    const interHex = getEdgeColorHex(this.theme, "inter-graph");
    const crossHex = getEdgeColorHex(this.theme, "cross-tier");
    const useAdditive = this.usesAdditiveGlow();

    return {
      "intra-graph": {
        normal: this.trackMaterial(createFilamentGlowMaterial(intraHex, 0.36, useAdditive)),
        highlighted: this.trackMaterial(createFilamentGlowMaterial(intraHex, 0.62, useAdditive)),
        dimmed: this.trackMaterial(createFilamentGlowMaterial(intraHex, 0.08, useAdditive)),
      },
      "inter-graph": {
        normal: this.trackMaterial(createFilamentGlowMaterial(interHex, 0.44, useAdditive)),
        highlighted: this.trackMaterial(createFilamentGlowMaterial(interHex, 0.72, useAdditive)),
        dimmed: this.trackMaterial(createFilamentGlowMaterial(interHex, 0.09, useAdditive)),
      },
      "cross-tier": {
        normal: this.trackMaterial(createFilamentGlowMaterial(crossHex, 0.48, useAdditive)),
        highlighted: this.trackMaterial(
          createFilamentGlowMaterial(this.theme.highlightColor, 0.78, useAdditive),
        ),
        dimmed: this.trackMaterial(createFilamentGlowMaterial(crossHex, 0.1, useAdditive)),
      },
    };
  }

  private createEdgeMaterials(): Record<EdgeRelationKind, EdgeMaterialGroup> {
    const intraHex = getEdgeColorHex(this.theme, "intra-graph");
    const interHex = getEdgeColorHex(this.theme, "inter-graph");
    const crossHex = getEdgeColorHex(this.theme, "cross-tier");
    const neon = Boolean(this.theme.neonGlow);
    const white = new THREE.Color("#ffffff");
    const mixNeon = (hex: string): THREE.Color => {
      const color = new THREE.Color(hex);
      return neon ? color.lerp(white, 0.48) : color;
    };

    return {
      "intra-graph": {
        normal: this.trackMaterial(
          new THREE.LineBasicMaterial({
            color: mixNeon(intraHex),
            transparent: true,
            opacity: neon ? 0.96 : 0.5,
          }),
        ),
        highlighted: this.trackMaterial(
          new THREE.LineBasicMaterial({
            color: mixNeon(intraHex),
            transparent: true,
            opacity: 1.0,
          }),
        ),
        dimmed: this.trackMaterial(
          new THREE.LineBasicMaterial({ color: intraHex, transparent: true, opacity: 0.12 }),
        ),
      },
      "inter-graph": {
        normal: this.trackMaterial(
          new THREE.LineDashedMaterial({
            color: mixNeon(interHex),
            dashSize: 5,
            gapSize: 3,
            transparent: true,
            opacity: neon ? 0.96 : 0.78,
          }),
        ),
        highlighted: this.trackMaterial(
          new THREE.LineDashedMaterial({
            color: mixNeon(interHex),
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
          new THREE.LineBasicMaterial({
            color: mixNeon(crossHex),
            transparent: true,
            opacity: neon ? 0.96 : 0.85,
          }),
        ),
        highlighted: this.trackMaterial(
          new THREE.LineBasicMaterial({
            color: mixNeon(this.theme.highlightColor),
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
    const srcDeltaY = elevations[entry.sourceTier] - basePlates[entry.sourceTier].y;
    const dstDeltaY = elevations[entry.targetTier] - basePlates[entry.targetTier].y;
    const srcY = c0.y + srcDeltaY;
    const dstY = c3.y + dstDeltaY;

    if (entry.routed.relationKind === "cross-tier") {
      const dy = dstY - srcY;
      this.curveV0.set(c0.x, srcY, c0.z);
      this.curveV1.set(c1.x, srcY + dy * 0.45, c1.z);
      this.curveV2.set(c2.x, dstY - dy * 0.45, c2.z);
      this.curveV3.set(c3.x, dstY, c3.z);
    } else {
      this.curveV0.set(c0.x, c0.y + srcDeltaY, c0.z);
      this.curveV1.set(c1.x, c1.y + srcDeltaY, c1.z);
      this.curveV2.set(c2.x, c2.y + srcDeltaY, c2.z);
      this.curveV3.set(c3.x, c3.y + srcDeltaY, c3.z);
    }

    const vertexCount = EDGE_SEGMENTS + 1;
    const midpointIndex = Math.floor(EDGE_SEGMENTS / 2);
    for (let i = 0; i < vertexCount; i += 1) {
      this.bezierCurve.getPoint(i / EDGE_SEGMENTS, this.sampledPt);
      const offset = i * 3;
      entry.positions[offset] = this.sampledPt.x;
      entry.positions[offset + 1] = this.sampledPt.y;
      entry.positions[offset + 2] = this.sampledPt.z;
      if (i === midpointIndex) {
        entry.midpoint.x = this.sampledPt.x;
        entry.midpoint.y = this.sampledPt.y;
        entry.midpoint.z = this.sampledPt.z;
      }
    }

    if (entry.labelSprite) {
      entry.labelSprite.position.set(
        entry.midpoint.x,
        entry.midpoint.y + EDGE_LABEL_OFFSET_Y,
        entry.midpoint.z,
      );
    }

    entry.posAttr.needsUpdate = true;
    entry.geometry.computeBoundingSphere();
    if (entry.routed.relationKind === "inter-graph") {
      entry.line.computeLineDistances();
    }

    // Update tubular neon glow sheath positions & normals in-place
    const radius = entry.glowRadius;
    for (let i = 0; i < vertexCount; i += 1) {
      const currIdx = i * 3;
      this.tubeCurrPt.set(
        entry.positions[currIdx],
        entry.positions[currIdx + 1],
        entry.positions[currIdx + 2],
      );
      if (i === 0) {
        this.tubeNextPt.set(
          entry.positions[3],
          entry.positions[4],
          entry.positions[5],
        );
        this.tubeTangent.subVectors(this.tubeNextPt, this.tubeCurrPt);
      } else if (i === vertexCount - 1) {
        const prevIdx = (i - 1) * 3;
        this.tubePrevPt.set(
          entry.positions[prevIdx],
          entry.positions[prevIdx + 1],
          entry.positions[prevIdx + 2],
        );
        this.tubeTangent.subVectors(this.tubeCurrPt, this.tubePrevPt);
      } else {
        const prevIdx = (i - 1) * 3;
        const nextIdx = (i + 1) * 3;
        this.tubePrevPt.set(
          entry.positions[prevIdx],
          entry.positions[prevIdx + 1],
          entry.positions[prevIdx + 2],
        );
        this.tubeNextPt.set(
          entry.positions[nextIdx],
          entry.positions[nextIdx + 1],
          entry.positions[nextIdx + 2],
        );
        this.tubeTangent.subVectors(this.tubeNextPt, this.tubePrevPt);
      }

      if (this.tubeTangent.lengthSq() <= 1e-10) {
        this.tubeTangent.set(0, 1, 0);
      } else {
        this.tubeTangent.normalize();
      }

      const refAxis =
        Math.abs(this.tubeTangent.y) < 0.9
          ? this.tubeFallbackUp
          : this.tubeFallbackRight;
      this.tubeNormal.crossVectors(this.tubeTangent, refAxis).normalize();
      this.tubeBinormal.crossVectors(this.tubeTangent, this.tubeNormal).normalize();

      for (let j = 0; j < GLOW_RADIAL_SEGMENTS; j += 1) {
        const theta = (j / GLOW_RADIAL_SEGMENTS) * Math.PI * 2;
        const cosT = Math.cos(theta);
        const sinT = Math.sin(theta);
        const nx = this.tubeNormal.x * cosT + this.tubeBinormal.x * sinT;
        const ny = this.tubeNormal.y * cosT + this.tubeBinormal.y * sinT;
        const nz = this.tubeNormal.z * cosT + this.tubeBinormal.z * sinT;

        const outIdx = (i * GLOW_RADIAL_SEGMENTS + j) * 3;
        entry.glowNormals[outIdx] = nx;
        entry.glowNormals[outIdx + 1] = ny;
        entry.glowNormals[outIdx + 2] = nz;
        entry.glowPositions[outIdx] = this.tubeCurrPt.x + nx * radius;
        entry.glowPositions[outIdx + 1] = this.tubeCurrPt.y + ny * radius;
        entry.glowPositions[outIdx + 2] = this.tubeCurrPt.z + nz * radius;
      }
    }

    entry.glowPosAttr.needsUpdate = true;
    entry.glowNormAttr.needsUpdate = true;
    entry.glowGeometry.computeBoundingSphere();
  }

  private applyCurrentElevationsToScene(): void {
    if (!this.currentLayout) {
      return;
    }

    for (const [tier, plate] of this.plateEntries.entries()) {
      plate.mesh.position.y = this.currentElevations[tier] - plate.baseOffsetY;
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
      if (entry.labelSprite) {
        entry.labelSprite.position.y =
          entry.currentPos.y + entry.radius + NODE_LABEL_OFFSET_Y;
      }
    }

    for (const edgeEntry of this.edgeEntries) {
      this.sampleEdgeGeometry(edgeEntry, this.currentLayout.plates, this.currentElevations);
    }

    this.applySelectionStyles();
  }

  private applySelectionStyles(): void {
    const showPlanes = Boolean(this.theme.showPlanes ?? true);
    for (const [tier, plate] of this.plateEntries.entries()) {
      plate.mesh.visible = showPlanes && this.selection.visibleTiers[tier];
    }

    const showGroupings = Boolean(this.theme.showGroupings ?? true);
    for (const sg of this.subgraphEntries) {
      sg.mesh.visible =
        showGroupings &&
        this.selection.visibleTiers[sg.geometry.tier] &&
        this.isGraphVisible(sg.geometry.graphId);
    }

    const highlightedNodes = new Set<string>();
    const highlightedEdges = new Set<string>();
    let hasActiveSelection = false;

    const searchNodeIds = this.selection.highlightedNodeIds ?? null;
    const searchEdgeIds = this.selection.highlightedEdgeIds ?? null;

    if (searchNodeIds !== null || searchEdgeIds !== null) {
      // Search replaces the selection neighbourhood so every non-match dims.
      hasActiveSelection = true;
      for (const id of searchNodeIds ?? []) {
        highlightedNodes.add(id);
      }
      for (const id of searchEdgeIds ?? []) {
        highlightedEdges.add(id);
      }
    } else if (this.currentDoc && this.selection.selectedNodeId) {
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

    const showNodeLabels = Boolean(this.theme.showNodeLabels ?? true);
    const showEdgeLabels = Boolean(this.theme.showEdgeLabels ?? true);

    for (const entry of this.nodeEntryMap.values()) {
      const visible = this.isNodeVisible(entry.node);
      if (!visible) {
        entry.currentScale = 0;
        this.tempPos.set(entry.currentPos.x, entry.currentPos.y, entry.currentPos.z);
        this.tempScale.set(0, 0, 0);
        this.tempMatrix.compose(this.tempPos, this.tempQuat, this.tempScale);
        entry.mesh.setMatrixAt(entry.instanceId, this.tempMatrix);
        if (entry.labelSprite) {
          entry.labelSprite.visible = false;
        }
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
      entry.currentScale = scaleFactor;

      this.tempPos.set(entry.currentPos.x, entry.currentPos.y, entry.currentPos.z);
      this.tempScale.set(scaleFactor, scaleFactor, scaleFactor);
      this.tempMatrix.compose(this.tempPos, this.tempQuat, this.tempScale);
      entry.mesh.setMatrixAt(entry.instanceId, this.tempMatrix);

      if (entry.labelSprite && entry.labelMaterial) {
        entry.labelSprite.visible = showNodeLabels;
        if (showNodeLabels) {
          entry.labelSprite.position.set(
            entry.currentPos.x,
            entry.currentPos.y + scaleFactor + NODE_LABEL_OFFSET_Y,
            entry.currentPos.z,
          );
          const boost = isSelected ? 1.18 : isHovered ? 1.1 : 1.0;
          const labelHeight = NODE_LABEL_HEIGHT * boost;
          entry.labelSprite.scale.set(
            labelHeight * entry.labelAspect,
            labelHeight,
            1,
          );
          entry.labelMaterial.opacity =
            isSelected || isHovered || isRelated
              ? 1.0
              : hasActiveSelection
                ? 0.26
                : 0.94;
        }
      }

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
      const glowEnabled = Boolean(this.theme.neonGlow);
      for (const edgeEntry of this.edgeEntries) {
        const srcEntry = this.nodeEntryMap.get(edgeEntry.routed.source);
        const dstEntry = this.nodeEntryMap.get(edgeEntry.routed.target);
        const visible =
          Boolean(srcEntry && this.isNodeVisible(srcEntry.node)) &&
          Boolean(dstEntry && this.isNodeVisible(dstEntry.node));
        edgeEntry.line.visible = visible;
        edgeEntry.glowMesh.visible = visible && glowEnabled;

        if (edgeEntry.labelSprite && edgeEntry.labelMaterial) {
          edgeEntry.labelSprite.visible = showEdgeLabels && visible;
          if (visible && showEdgeLabels) {
            edgeEntry.labelMaterial.opacity = !hasActiveSelection
              ? 0.84
              : highlightedEdges.has(edgeEntry.routed.id)
                ? 1.0
                : 0.18;
          }
        }

        if (!visible) {
          continue;
        }
        const group = this.edgeMaterials[edgeEntry.routed.relationKind];
        const glowGroup = this.edgeGlowMaterials?.[edgeEntry.routed.relationKind];
        if (!hasActiveSelection) {
          edgeEntry.line.material = group.normal;
          if (glowGroup) {
            edgeEntry.glowMesh.material = glowGroup.normal;
          }
        } else if (highlightedEdges.has(edgeEntry.routed.id)) {
          edgeEntry.line.material = group.highlighted;
          if (glowGroup) {
            edgeEntry.glowMesh.material = glowGroup.highlighted;
          }
        } else {
          edgeEntry.line.material = group.dimmed;
          if (glowGroup) {
            edgeEntry.glowMesh.material = glowGroup.dimmed;
          }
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
    let minX = this.currentLayout.bounds.min.x;
    let maxX = this.currentLayout.bounds.max.x;
    let minZ = this.currentLayout.bounds.min.z;
    let maxZ = this.currentLayout.bounds.max.z;
    for (const entry of this.nodeEntryMap.values()) {
      const { currentPos, radius } = entry;
      if (currentPos.x - radius < minX) minX = currentPos.x - radius;
      if (currentPos.x + radius > maxX) maxX = currentPos.x + radius;
      if (currentPos.z - radius < minZ) minZ = currentPos.z - radius;
      if (currentPos.z + radius > maxZ) maxZ = currentPos.z + radius;
    }
    return {
      min: {
        x: minX,
        y: Math.min(minY - 10, this.currentLayout.bounds.min.y),
        z: minZ,
      },
      max: {
        x: maxX,
        y: Math.max(maxY + 10, this.currentLayout.bounds.max.y),
        z: maxZ,
      },
    };
  }

  private projectScreenToHorizontalPlane(
    clientX: number,
    clientY: number,
    planeY: number,
  ): { readonly x: number; readonly z: number } | null {
    if (this.isDisposed) {
      return null;
    }
    const rect = this.getViewportRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return null;
    }
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.syncThreeCamera();
    this.raycaster.setFromCamera(this.ndcVec.set(ndcX, ndcY), this.camera);
    this.dragPlane.set(this.tubeFallbackUp, -planeY);
    const hit = this.raycaster.ray.intersectPlane(this.dragPlane, this.dragIntersectPt);
    if (!hit || !Number.isFinite(hit.x) || !Number.isFinite(hit.z)) {
      return null;
    }
    return { x: hit.x, z: hit.z };
  }

  private applyNodeDragPositionInPlace(
    nodeId: string,
    nextX: number,
    nextZ: number,
  ): void {
    if (!this.currentLayout) {
      return;
    }
    const entry = this.nodeEntryMap.get(nodeId);
    if (!entry) {
      return;
    }
    entry.currentPos.x = nextX;
    entry.currentPos.z = nextZ;

    if (this.isNodeVisible(entry.node)) {
      const s = entry.currentScale > 0 ? entry.currentScale : entry.radius;
      this.tempPos.set(nextX, entry.currentPos.y, nextZ);
      this.tempScale.set(s, s, s);
      this.tempMatrix.compose(this.tempPos, this.tempQuat, this.tempScale);
      entry.mesh.setMatrixAt(entry.instanceId, this.tempMatrix);
      entry.mesh.instanceMatrix.needsUpdate = true;
      entry.mesh.computeBoundingBox();
      entry.mesh.computeBoundingSphere();

      if (entry.labelSprite) {
        entry.labelSprite.position.set(
          nextX,
          entry.currentPos.y + s + NODE_LABEL_OFFSET_Y,
          nextZ,
        );
      }
    }

    const incidentEdges = this.incidentEdgesByNode.get(nodeId);
    if (incidentEdges) {
      for (const edgeEntry of incidentEdges) {
        const srcEntry = this.nodeEntryMap.get(edgeEntry.routed.source);
        const dstEntry = this.nodeEntryMap.get(edgeEntry.routed.target);
        if (!srcEntry || !dstEntry) {
          continue;
        }
        edgeEntry.routed = routeEdgeBezier(
          edgeEntry.routed.id,
          {
            id: srcEntry.node.id,
            tier: srcEntry.node.tier,
            graphId: srcEntry.node.graphId,
            position: {
              x: srcEntry.currentPos.x,
              y: srcEntry.basePos.y,
              z: srcEntry.currentPos.z,
            },
            radius: srcEntry.radius,
          },
          {
            id: dstEntry.node.id,
            tier: dstEntry.node.tier,
            graphId: dstEntry.node.graphId,
            position: {
              x: dstEntry.currentPos.x,
              y: dstEntry.basePos.y,
              z: dstEntry.currentPos.z,
            },
            radius: dstEntry.radius,
          },
        );
        this.sampleEdgeGeometry(
          edgeEntry,
          this.currentLayout.plates,
          this.currentElevations,
        );
      }
    }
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
      let dragNodeId: string | undefined;
      let dragPlaneY: number | undefined;
      let dragStartWorldX: number | undefined;
      let dragStartWorldZ: number | undefined;
      let dragGrabOffsetX: number | undefined;
      let dragGrabOffsetZ: number | undefined;

      if (ptr.button === 1 || ptr.button === 2 || (ptr.button === 0 && ptr.shiftKey)) {
        mode = "pan";
      } else if (ptr.button === 0 && ptr.altKey) {
        mode = "tilt";
      } else if (ptr.button === 0) {
        if (this.pointerToolMode === "move-xz") {
          const hit = this.pickAtScreenPoint(ptr.clientX, ptr.clientY);
          if (hit.kind === "node") {
            const entry = this.nodeEntryMap.get(hit.nodeId);
            if (entry) {
              const planeHit = this.projectScreenToHorizontalPlane(
                ptr.clientX,
                ptr.clientY,
                entry.currentPos.y,
              );
              mode = "drag-node";
              dragNodeId = entry.node.id;
              dragPlaneY = entry.currentPos.y;
              dragStartWorldX = entry.currentPos.x;
              dragStartWorldZ = entry.currentPos.z;
              dragGrabOffsetX = planeHit ? entry.currentPos.x - planeHit.x : 0;
              dragGrabOffsetZ = planeHit ? entry.currentPos.z - planeHit.z : 0;
            }
          }
        }
        if (mode === "none") {
          mode = "rotate";
        }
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
        dragNodeId,
        dragPlaneY,
        dragStartWorldX,
        dragStartWorldZ,
        dragGrabOffsetX,
        dragGrabOffsetZ,
        dragDeltaX: 0,
        dragDeltaZ: 0,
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
          if (this.activePointer.mode === "drag-node" && this.activePointer.dragNodeId) {
            this.callbacks.onNodeDragStart?.(this.activePointer.dragNodeId);
          }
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
            case "drag-node": {
              const nodeId = this.activePointer.dragNodeId;
              const planeY = this.activePointer.dragPlaneY;
              const startX = this.activePointer.dragStartWorldX;
              const startZ = this.activePointer.dragStartWorldZ;
              if (
                nodeId !== undefined &&
                planeY !== undefined &&
                startX !== undefined &&
                startZ !== undefined
              ) {
                const planeHit = this.projectScreenToHorizontalPlane(
                  ptr.clientX,
                  ptr.clientY,
                  planeY,
                );
                if (planeHit) {
                  const rawX = planeHit.x + (this.activePointer.dragGrabOffsetX ?? 0);
                  const rawZ = planeHit.z + (this.activePointer.dragGrabOffsetZ ?? 0);
                  const nextX = Math.max(-10_000, Math.min(10_000, rawX));
                  const nextZ = Math.max(-10_000, Math.min(10_000, rawZ));
                  const offsetDx = nextX - startX;
                  const offsetDz = nextZ - startZ;
                  this.activePointer.dragDeltaX = offsetDx;
                  this.activePointer.dragDeltaZ = offsetDz;
                  this.applyNodeDragPositionInPlace(nodeId, nextX, nextZ);
                  this.renderFrame();
                  this.callbacks.onNodeDragMove?.(nodeId, {
                    dx: offsetDx,
                    dz: offsetDz,
                  });
                }
              }
              break;
            }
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

      if (interaction.mode === "drag-node" && interaction.dragNodeId) {
        const isClickGesture =
          allowClick &&
          !interaction.isDragging &&
          isPointerClick(
            interaction.downX,
            interaction.downY,
            ptr.clientX,
            ptr.clientY,
            CLICK_DRAG_THRESHOLD_PX,
          );
        if (isClickGesture) {
          this.callbacks.onSelectNode?.(interaction.dragNodeId);
        } else if (interaction.isDragging && allowClick) {
          this.callbacks.onNodeDragEnd?.(interaction.dragNodeId, {
            dx: interaction.dragDeltaX ?? 0,
            dz: interaction.dragDeltaZ ?? 0,
          });
        } else if (
          interaction.isDragging &&
          !allowClick &&
          interaction.dragStartWorldX !== undefined &&
          interaction.dragStartWorldZ !== undefined
        ) {
          this.applyNodeDragPositionInPlace(
            interaction.dragNodeId,
            interaction.dragStartWorldX,
            interaction.dragStartWorldZ,
          );
          this.renderFrame();
        }
        return;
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
