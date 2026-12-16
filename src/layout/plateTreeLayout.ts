import type {
  EdgeRelationKind,
  NodeKind,
  OntologyNode,
  OntologySceneDocument,
  OntologyTier,
  TreeOrientation,
} from "../model/ontologyGraph";
import type { NodeOffsetXZ } from "../model/stackComposer";

export type { NodeOffsetXZ };

export type PlaneShape = "rectangular" | "lenticular";
export type CloudLayoutMode = "grid" | "force" | "gravity";

export interface PlaneThicknessBounds {
  readonly min: number;
  readonly max: number;
  readonly defaultThickness: number;
  readonly step: number;
}

export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface LayoutConfig {
  readonly orientation: TreeOrientation;
  readonly plateSpacingY: number;
  readonly platePadding: number;
  readonly subgraphGap: number;
  readonly seed: number;
  readonly reducedMotion: boolean;
  readonly planeShape?: PlaneShape;
  readonly layoutMode?: CloudLayoutMode;
  readonly planeThickness?: number;
  readonly manualOffsets?: Readonly<Record<string, NodeOffsetXZ>>;
}

export const DEFAULT_LAYOUT_CONFIG: LayoutConfig = {
  orientation: "tier4-roots",
  plateSpacingY: 120,
  platePadding: 40,
  subgraphGap: 36,
  seed: 42,
  reducedMotion: false,
  planeShape: "rectangular",
  layoutMode: "grid",
  planeThickness: 0,
};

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
  readonly planeShape: PlaneShape;
  readonly layoutMode: CloudLayoutMode;
  readonly planeThickness: number;
  readonly thicknessBounds: PlaneThicknessBounds;
  readonly plates: Readonly<Record<OntologyTier, PlateGeometry>>;
  readonly subgraphs: readonly SubgraphRegionGeometry[];
  readonly nodes: Readonly<Record<string, PositionedNode>>;
  readonly edges: readonly RoutedEdge[];
  readonly bounds: { readonly min: Vec3; readonly max: Vec3 };
}

interface SubgraphBucket {
  readonly graphId: string;
  readonly tier: OntologyTier;
  readonly nodes: OntologyNode[];
  width: number;
  depth: number;
}

interface MutablePointXZ {
  x: number;
  z: number;
}

const TIERS: readonly OntologyTier[] = [1, 2, 3, 4];
const NODE_CELL_SIZE = 26;
const SUBGRAPH_INNER_MARGIN = 16;
const MIN_SUBGRAPH_EXTENT = 48;
const MIN_EMPTY_PLATE_EXTENT = 80;
const GOLDEN_ANGLE = 2.39996323;
const FORCE_ITERATIONS = 36;
const GRAVITY_RELAX_ITERATIONS = 12;
const FORCE_EXACT_PAIRWISE_LIMIT = 120;
const FORCE_REPULSION_WINDOW = 20;
const FORCE_REPULSION_RADIUS = NODE_CELL_SIZE * 2.5;

function normalizeZero(value: number): number {
  return value === 0 ? 0 : value;
}

function sanitizeFinite(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function compareStringId(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function createMulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function getNodeRadius(kind?: NodeKind): number {
  if (kind === "subgraph") {
    return 6;
  }
  if (kind === "class") {
    return 5;
  }
  return 4;
}

function classifyNodes(source: PositionedNode, target: PositionedNode): EdgeRelationKind {
  if (source.tier !== target.tier) {
    return "cross-tier";
  }
  if (source.graphId !== target.graphId) {
    return "inter-graph";
  }
  return "intra-graph";
}

/** Computes auto-bounded plate thickness limits from max tier node count and vertical plate spacing. */
export function computePlaneThicknessBounds(
  doc: OntologySceneDocument,
  plateSpacingY?: number,
): PlaneThicknessBounds {
  const spacing = Math.max(
    20,
    sanitizeFinite(
      plateSpacingY ?? DEFAULT_LAYOUT_CONFIG.plateSpacingY,
      DEFAULT_LAYOUT_CONFIG.plateSpacingY,
    ),
  );
  const spacingCap = Math.max(8, Math.floor(spacing * 0.65));
  const counts: Record<OntologyTier, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
  for (const node of doc.nodes) {
    if (node.tier === 1 || node.tier === 2 || node.tier === 3 || node.tier === 4) {
      counts[node.tier] += 1;
    }
  }
  const maxTierNodes = Math.max(counts[1], counts[2], counts[3], counts[4]);
  const max = Math.round(
    clamp(24 + Math.sqrt(maxTierNodes) * 6, Math.min(spacingCap, 44), spacingCap),
  );
  return {
    min: 0,
    max,
    defaultThickness: Math.round(max * 0.55),
    step: 1,
  };
}

function hashUnitSigned(id: string, seed: number): number {
  let h = (2166136261 ^ (seed >>> 0)) >>> 0;
  for (let i = 0; i < id.length; i += 1) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  const sign = (h & 1) === 0 ? 1 : -1;
  const mag = (h >>> 1) / 2147483648;
  return sign * (0.35 + 0.65 * mag);
}

/** Computes fixed horizontal plate Y elevations for the given tree orientation. */
export function computePlateElevations(
  orientation: TreeOrientation,
  plateSpacingY: number,
): Readonly<Record<OntologyTier, number>> {
  const s = sanitizeFinite(plateSpacingY, DEFAULT_LAYOUT_CONFIG.plateSpacingY);
  if (orientation === "tier4-crown") {
    return {
      1: normalizeZero(-1.5 * s),
      2: normalizeZero(-0.5 * s),
      3: normalizeZero(0.5 * s),
      4: normalizeZero(1.5 * s),
    };
  }
  return {
    1: normalizeZero(1.5 * s),
    2: normalizeZero(0.5 * s),
    3: normalizeZero(-0.5 * s),
    4: normalizeZero(-1.5 * s),
  };
}

/** Smoothly interpolates plate Y elevations during a Crown <-> Roots flip using cubic ease-in-out. */
export function interpolatePlateElevations(
  from: TreeOrientation,
  to: TreeOrientation,
  t: number,
  plateSpacingY: number,
): Readonly<Record<OntologyTier, number>> {
  const clampedT = Number.isNaN(t) ? 0 : clamp(t, 0, 1);
  const fromElev = computePlateElevations(from, plateSpacingY);
  if (clampedT === 0) {
    return fromElev;
  }
  const toElev = computePlateElevations(to, plateSpacingY);
  if (clampedT === 1) {
    return toElev;
  }

  const eased =
    clampedT < 0.5
      ? 4 * clampedT * clampedT * clampedT
      : 1 - Math.pow(-2 * clampedT + 2, 3) / 2;

  return {
    1: normalizeZero(fromElev[1] + (toElev[1] - fromElev[1]) * eased),
    2: normalizeZero(fromElev[2] + (toElev[2] - fromElev[2]) * eased),
    3: normalizeZero(fromElev[3] + (toElev[3] - fromElev[3]) * eased),
    4: normalizeZero(fromElev[4] + (toElev[4] - fromElev[4]) * eased),
  };
}

function collectBucketsByTier(
  doc: OntologySceneDocument,
): Record<OntologyTier, SubgraphBucket[]> {
  const byTier: Record<OntologyTier, Map<string, SubgraphBucket>> = {
    1: new Map(),
    2: new Map(),
    3: new Map(),
    4: new Map(),
  };

  // Maps keep insertion order: declared subgraphs stay in doc.graphs order.
  for (const graph of doc.graphs) {
    const tierMap = byTier[graph.tier];
    if (tierMap && !tierMap.has(graph.id)) {
      tierMap.set(graph.id, {
        graphId: graph.id,
        tier: graph.tier,
        nodes: [],
        width: MIN_SUBGRAPH_EXTENT,
        depth: MIN_SUBGRAPH_EXTENT,
      });
    }
  }

  const declaredCount: Record<OntologyTier, number> = {
    1: byTier[1].size,
    2: byTier[2].size,
    3: byTier[3].size,
    4: byTier[4].size,
  };

  for (const node of doc.nodes) {
    const tierMap = byTier[node.tier];
    if (!tierMap) {
      continue;
    }
    let bucket = tierMap.get(node.graphId);
    if (!bucket) {
      bucket = {
        graphId: node.graphId,
        tier: node.tier,
        nodes: [],
        width: MIN_SUBGRAPH_EXTENT,
        depth: MIN_SUBGRAPH_EXTENT,
      };
      tierMap.set(node.graphId, bucket);
    }
    bucket.nodes.push(node);
  }

  const sortedByTier: Record<OntologyTier, SubgraphBucket[]> = {
    1: [],
    2: [],
    3: [],
    4: [],
  };

  for (const tier of TIERS) {
    const all = Array.from(byTier[tier].values());
    const undeclared = all
      .slice(declaredCount[tier])
      .sort((a, b) => compareStringId(a.graphId, b.graphId));
    const buckets = [...all.slice(0, declaredCount[tier]), ...undeclared];
    for (const bucket of buckets) {
      bucket.nodes.sort((a, b) => compareStringId(a.id, b.id));
      const count = bucket.nodes.length;
      if (count > 1) {
        const cols = Math.ceil(Math.sqrt(count));
        const rows = Math.ceil(count / cols);
        bucket.width = Math.max(
          MIN_SUBGRAPH_EXTENT,
          cols * NODE_CELL_SIZE + 2 * SUBGRAPH_INNER_MARGIN,
        );
        bucket.depth = Math.max(
          MIN_SUBGRAPH_EXTENT,
          rows * NODE_CELL_SIZE + 2 * SUBGRAPH_INNER_MARGIN,
        );
      }
    }
    sortedByTier[tier] = buckets;
  }

  return sortedByTier;
}

function packTierSubgraphs(
  tier: OntologyTier,
  y: number,
  buckets: readonly SubgraphBucket[],
  platePadding: number,
  subgraphGap: number,
  rng: () => number,
  subgraphsOut: SubgraphRegionGeometry[],
  nodesOut: Record<string, PositionedNode>,
): PlateGeometry {
  if (buckets.length === 0) {
    return {
      tier,
      y,
      width: Math.max(MIN_EMPTY_PLATE_EXTENT, 2 * platePadding),
      depth: Math.max(MIN_EMPTY_PLATE_EXTENT, 2 * platePadding),
      nodeCount: 0,
      graphIds: [],
    };
  }

  const gridCols = Math.ceil(Math.sqrt(buckets.length));
  const rows: SubgraphBucket[][] = [];
  for (let i = 0; i < buckets.length; i += gridCols) {
    rows.push(buckets.slice(i, i + gridCols));
  }

  const rowWidths: number[] = [];
  const rowDepths: number[] = [];
  let maxRowWidth = 0;
  let totalDepth = 0;

  for (let r = 0; r < rows.length; r += 1) {
    const row = rows[r];
    let rowWidth = 0;
    let rowDepth = 0;
    for (let c = 0; c < row.length; c += 1) {
      rowWidth += row[c].width;
      if (c > 0) {
        rowWidth += subgraphGap;
      }
      if (row[c].depth > rowDepth) {
        rowDepth = row[c].depth;
      }
    }
    rowWidths.push(rowWidth);
    rowDepths.push(rowDepth);
    if (rowWidth > maxRowWidth) {
      maxRowWidth = rowWidth;
    }
    totalDepth += rowDepth;
    if (r > 0) {
      totalDepth += subgraphGap;
    }
  }

  const plateWidth = Math.max(MIN_EMPTY_PLATE_EXTENT, maxRowWidth + 2 * platePadding);
  const plateDepth = Math.max(MIN_EMPTY_PLATE_EXTENT, totalDepth + 2 * platePadding);

  let zCursor = -totalDepth / 2;
  let tierNodeCount = 0;
  const graphIds: string[] = [];

  for (let r = 0; r < rows.length; r += 1) {
    const row = rows[r];
    const rowWidth = rowWidths[r];
    const rowDepth = rowDepths[r];
    const centerZ = zCursor + rowDepth / 2;
    let xCursor = -rowWidth / 2;

    for (const bucket of row) {
      const centerX = xCursor + bucket.width / 2;
      const center: Vec3 = {
        x: normalizeZero(centerX),
        y,
        z: normalizeZero(centerZ),
      };
      subgraphsOut.push({
        graphId: bucket.graphId,
        tier,
        center,
        width: bucket.width,
        depth: bucket.depth,
      });
      graphIds.push(bucket.graphId);

      const count = bucket.nodes.length;
      tierNodeCount += count;
      if (count === 1) {
        const single = bucket.nodes[0];
        nodesOut[single.id] = {
          id: single.id,
          tier,
          graphId: bucket.graphId,
          position: center,
          radius: getNodeRadius(single.kind),
        };
      } else if (count > 1) {
        const cols = Math.ceil(Math.sqrt(count));
        const nodeRows = Math.ceil(count / cols);
        const startX = centerX - ((cols - 1) * NODE_CELL_SIZE) / 2;
        const startZ = centerZ - ((nodeRows - 1) * NODE_CELL_SIZE) / 2;
        const maxJitter = NODE_CELL_SIZE * 0.35;

        for (let idx = 0; idx < count; idx += 1) {
          const node = bucket.nodes[idx];
          const radius = getNodeRadius(node.kind);
          const col = idx % cols;
          const rowIdx = Math.floor(idx / cols);
          const rawX = startX + col * NODE_CELL_SIZE + (rng() - 0.5) * maxJitter;
          const rawZ = startZ + rowIdx * NODE_CELL_SIZE + (rng() - 0.5) * maxJitter;

          const minX = centerX - bucket.width / 2 + radius;
          const maxX = centerX + bucket.width / 2 - radius;
          const minZ = centerZ - bucket.depth / 2 + radius;
          const maxZ = centerZ + bucket.depth / 2 - radius;

          nodesOut[node.id] = {
            id: node.id,
            tier,
            graphId: bucket.graphId,
            position: {
              x: normalizeZero(clamp(rawX, minX, maxX)),
              y,
              z: normalizeZero(clamp(rawZ, minZ, maxZ)),
            },
            radius,
          };
        }
      }

      xCursor += bucket.width + subgraphGap;
    }

    zCursor += rowDepth + subgraphGap;
  }

  return {
    tier,
    y,
    width: plateWidth,
    depth: plateDepth,
    nodeCount: tierNodeCount,
    graphIds,
  };
}

interface GraphEdgeMetrics {
  readonly globalIndexById: Map<string, number>;
  readonly intraDeg: Int32Array;
  readonly crossDeg: Int32Array;
  readonly intraEdgesByTier: Record<OntologyTier, number[]>;
}

function computeGraphMetrics(doc: OntologySceneDocument): GraphEdgeMetrics {
  const globalIndexById = new Map<string, number>();
  for (let i = 0; i < doc.nodes.length; i += 1) {
    const node = doc.nodes[i];
    if (!globalIndexById.has(node.id)) {
      globalIndexById.set(node.id, i);
    }
  }
  const intraDeg = new Int32Array(doc.nodes.length);
  const crossDeg = new Int32Array(doc.nodes.length);
  const intraEdgesByTier: Record<OntologyTier, number[]> = { 1: [], 2: [], 3: [], 4: [] };

  for (const edge of doc.edges) {
    const u = globalIndexById.get(edge.source);
    const v = globalIndexById.get(edge.target);
    if (u === undefined || v === undefined) {
      continue;
    }
    const srcNode = doc.nodes[u];
    const dstNode = doc.nodes[v];
    if (srcNode.tier === dstNode.tier) {
      intraDeg[u] += 1;
      if (u !== v) {
        intraDeg[v] += 1;
        intraEdgesByTier[srcNode.tier].push(u, v);
      }
    } else {
      crossDeg[u] += 1;
      crossDeg[v] += 1;
    }
  }

  return { globalIndexById, intraDeg, crossDeg, intraEdgesByTier };
}

function computeGridSubgraphAnchors(
  buckets: readonly SubgraphBucket[],
  subgraphGap: number,
): Map<string, MutablePointXZ> {
  const anchors = new Map<string, MutablePointXZ>();
  if (buckets.length === 0) {
    return anchors;
  }

  const gridCols = Math.ceil(Math.sqrt(buckets.length));
  const rows: SubgraphBucket[][] = [];
  for (let i = 0; i < buckets.length; i += gridCols) {
    rows.push(buckets.slice(i, i + gridCols));
  }

  const rowWidths: number[] = [];
  const rowDepths: number[] = [];
  let totalDepth = 0;

  for (let r = 0; r < rows.length; r += 1) {
    const row = rows[r];
    let rowWidth = 0;
    let rowDepth = 0;
    for (let c = 0; c < row.length; c += 1) {
      rowWidth += row[c].width + (c > 0 ? subgraphGap : 0);
      if (row[c].depth > rowDepth) {
        rowDepth = row[c].depth;
      }
    }
    rowWidths.push(rowWidth);
    rowDepths.push(rowDepth);
    totalDepth += rowDepth + (r > 0 ? subgraphGap : 0);
  }

  let zCursor = -totalDepth / 2;
  for (let r = 0; r < rows.length; r += 1) {
    const row = rows[r];
    const centerZ = zCursor + rowDepths[r] / 2;
    let xCursor = -rowWidths[r] / 2;
    for (const bucket of row) {
      anchors.set(bucket.graphId, {
        x: normalizeZero(xCursor + bucket.width / 2),
        z: normalizeZero(centerZ),
      });
      xCursor += bucket.width + subgraphGap;
    }
    zCursor += rowDepths[r] + subgraphGap;
  }

  return anchors;
}

function computeSpiralSubgraphAnchors(
  buckets: readonly SubgraphBucket[],
  subgraphGap: number,
): Map<string, MutablePointXZ> {
  const anchors = new Map<string, MutablePointXZ>();
  if (buckets.length === 0) {
    return anchors;
  }

  const placed: Array<{ x: number; z: number; hw: number; hd: number }> = [];
  for (let k = 0; k < buckets.length; k += 1) {
    const bucket = buckets[k];
    const hw = bucket.width / 2;
    const hd = bucket.depth / 2;
    if (k === 0) {
      placed.push({ x: 0, z: 0, hw, hd });
      anchors.set(bucket.graphId, { x: 0, z: 0 });
      continue;
    }

    const angle = k * GOLDEN_ANGLE;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    let r = Math.hypot(placed[0].hw + hw, placed[0].hd + hd) * 0.55 + subgraphGap * 0.5;
    const step = Math.max(8, NODE_CELL_SIZE * 0.5);
    let cx = 0;
    let cz = 0;
    for (let attempt = 0; attempt < 400; attempt += 1) {
      cx = r * cosA;
      cz = r * sinA;
      let overlaps = false;
      for (const other of placed) {
        const minDx = hw + other.hw + subgraphGap;
        const minDz = hd + other.hd + subgraphGap;
        if (Math.abs(cx - other.x) < minDx && Math.abs(cz - other.z) < minDz) {
          overlaps = true;
          break;
        }
      }
      if (!overlaps) {
        break;
      }
      r += step;
    }
    placed.push({ x: cx, z: cz, hw, hd });
    anchors.set(bucket.graphId, { x: normalizeZero(cx), z: normalizeZero(cz) });
  }

  return anchors;
}

interface RelaxationParams {
  readonly count: number;
  readonly px: Float64Array;
  readonly pz: Float64Array;
  readonly anchorX: Float64Array;
  readonly anchorZ: Float64Array;
  readonly cohesion: Float64Array;
  readonly moveWeight: Float64Array;
  readonly localEdges: readonly number[];
  readonly iterations: number;
  readonly attractionK: number;
  readonly idealEdgeLen: number;
  readonly repulsionStrength: number;
  readonly minSep: number;
}

function applyPairwiseRepulsion(
  i: number,
  j: number,
  px: Float64Array,
  pz: Float64Array,
  fx: Float64Array,
  fz: Float64Array,
  repulsionStrength: number,
  minSep: number,
): void {
  let dx = px[j] - px[i];
  let dz = pz[j] - pz[i];
  let distSq = dx * dx + dz * dz;
  if (distSq >= FORCE_REPULSION_RADIUS * FORCE_REPULSION_RADIUS) {
    return;
  }
  if (distSq < 1e-6) {
    const angle = (i + 1) * GOLDEN_ANGLE;
    dx = Math.cos(angle) * 0.5;
    dz = Math.sin(angle) * 0.5;
    distSq = 0.25;
  }
  const dist = Math.sqrt(distSq);
  const clampedDist = Math.max(dist, minSep * 0.5);
  const overlapPush = dist < minSep ? (minSep - dist) * 0.45 : 0;
  const force = repulsionStrength / (clampedDist * clampedDist) + overlapPush;
  const nx = (dx / dist) * force;
  const nz = (dz / dist) * force;
  fx[i] -= nx;
  fz[i] -= nz;
  fx[j] += nx;
  fz[j] += nz;
}

function relaxTierPositions(params: RelaxationParams): void {
  const {
    count,
    px,
    pz,
    anchorX,
    anchorZ,
    cohesion,
    moveWeight,
    localEdges,
    iterations,
    attractionK,
    idealEdgeLen,
    repulsionStrength,
    minSep,
  } = params;
  if (count <= 1) {
    return;
  }

  const fx = new Float64Array(count);
  const fz = new Float64Array(count);
  const order = new Int32Array(count);
  for (let i = 0; i < count; i += 1) {
    order[i] = i;
  }

  for (let iter = 0; iter < iterations; iter += 1) {
    const cooling = 1 - iter / (iterations + 4);
    fx.fill(0);
    fz.fill(0);

    for (let i = 0; i < count; i += 1) {
      fx[i] += (anchorX[i] - px[i]) * cohesion[i];
      fz[i] += (anchorZ[i] - pz[i]) * cohesion[i];
    }

    for (let e = 0; e < localEdges.length; e += 2) {
      const u = localEdges[e];
      const v = localEdges[e + 1];
      const dx = px[v] - px[u];
      const dz = pz[v] - pz[u];
      const dist = Math.hypot(dx, dz);
      if (dist > 1e-4) {
        const pull = ((dist - idealEdgeLen) / dist) * attractionK;
        const ux = dx * pull;
        const uz = dz * pull;
        fx[u] += ux;
        fz[u] += uz;
        fx[v] -= ux;
        fz[v] -= uz;
      }
    }

    if (count <= FORCE_EXACT_PAIRWISE_LIMIT) {
      for (let i = 0; i < count; i += 1) {
        for (let j = i + 1; j < count; j += 1) {
          applyPairwiseRepulsion(i, j, px, pz, fx, fz, repulsionStrength, minSep);
        }
      }
    } else {
      order.sort((a, b) => px[a] - px[b]);
      for (let a = 0; a < count; a += 1) {
        const i = order[a];
        const limit = Math.min(count, a + 1 + FORCE_REPULSION_WINDOW);
        for (let b = a + 1; b < limit; b += 1) {
          const j = order[b];
          if (px[j] - px[i] > FORCE_REPULSION_RADIUS) {
            break;
          }
          applyPairwiseRepulsion(i, j, px, pz, fx, fz, repulsionStrength, minSep);
        }
      }
    }

    const maxStep = NODE_CELL_SIZE * 0.9 * cooling;
    for (let i = 0; i < count; i += 1) {
      let stepX = fx[i] * moveWeight[i] * cooling;
      let stepZ = fz[i] * moveWeight[i] * cooling;
      const stepLen = Math.hypot(stepX, stepZ);
      if (stepLen > maxStep && stepLen > 1e-6) {
        const scale = maxStep / stepLen;
        stepX *= scale;
        stepZ *= scale;
      }
      px[i] += stepX;
      pz[i] += stepZ;
    }
  }
}

function finalizeTierClusters(
  tier: OntologyTier,
  y: number,
  buckets: readonly SubgraphBucket[],
  anchors: Map<string, MutablePointXZ>,
  px: Float64Array,
  pz: Float64Array,
  localIndexById: Map<string, number>,
  platePadding: number,
  subgraphsOut: SubgraphRegionGeometry[],
  nodesOut: Record<string, PositionedNode>,
): PlateGeometry {
  if (buckets.length === 0) {
    return {
      tier,
      y,
      width: Math.max(MIN_EMPTY_PLATE_EXTENT, 2 * platePadding),
      depth: Math.max(MIN_EMPTY_PLATE_EXTENT, 2 * platePadding),
      nodeCount: 0,
      graphIds: [],
    };
  }

  interface DraftSubgraph {
    readonly bucket: SubgraphBucket;
    cx: number;
    cz: number;
    readonly width: number;
    readonly depth: number;
  }

  const drafts: DraftSubgraph[] = [];
  let tierMinX = Number.POSITIVE_INFINITY;
  let tierMaxX = Number.NEGATIVE_INFINITY;
  let tierMinZ = Number.POSITIVE_INFINITY;
  let tierMaxZ = Number.NEGATIVE_INFINITY;
  let tierNodeCount = 0;

  for (const bucket of buckets) {
    const count = bucket.nodes.length;
    tierNodeCount += count;
    if (count === 0) {
      const anchor = anchors.get(bucket.graphId) ?? { x: 0, z: 0 };
      const draft: DraftSubgraph = {
        bucket,
        cx: anchor.x,
        cz: anchor.z,
        width: MIN_SUBGRAPH_EXTENT,
        depth: MIN_SUBGRAPH_EXTENT,
      };
      drafts.push(draft);
      if (draft.cx - draft.width / 2 < tierMinX) tierMinX = draft.cx - draft.width / 2;
      if (draft.cx + draft.width / 2 > tierMaxX) tierMaxX = draft.cx + draft.width / 2;
      if (draft.cz - draft.depth / 2 < tierMinZ) tierMinZ = draft.cz - draft.depth / 2;
      if (draft.cz + draft.depth / 2 > tierMaxZ) tierMaxZ = draft.cz + draft.depth / 2;
      continue;
    }

    let minX = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let minZ = Number.POSITIVE_INFINITY;
    let maxZ = Number.NEGATIVE_INFINITY;
    for (const node of bucket.nodes) {
      const idx = localIndexById.get(node.id)!;
      const x = px[idx];
      const z = pz[idx];
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }

    const width = Math.max(MIN_SUBGRAPH_EXTENT, maxX - minX + 2 * SUBGRAPH_INNER_MARGIN);
    const depth = Math.max(MIN_SUBGRAPH_EXTENT, maxZ - minZ + 2 * SUBGRAPH_INNER_MARGIN);
    const cx = (minX + maxX) / 2;
    const cz = (minZ + maxZ) / 2;
    drafts.push({ bucket, cx, cz, width, depth });

    if (cx - width / 2 < tierMinX) tierMinX = cx - width / 2;
    if (cx + width / 2 > tierMaxX) tierMaxX = cx + width / 2;
    if (cz - depth / 2 < tierMinZ) tierMinZ = cz - depth / 2;
    if (cz + depth / 2 > tierMaxZ) tierMaxZ = cz + depth / 2;
  }

  const shiftX = -(tierMinX + tierMaxX) / 2;
  const shiftZ = -(tierMinZ + tierMaxZ) / 2;
  const graphIds: string[] = [];

  for (const draft of drafts) {
    const cx = normalizeZero(draft.cx + shiftX);
    const cz = normalizeZero(draft.cz + shiftZ);
    subgraphsOut.push({
      graphId: draft.bucket.graphId,
      tier,
      center: { x: cx, y, z: cz },
      width: draft.width,
      depth: draft.depth,
    });
    graphIds.push(draft.bucket.graphId);

    for (const node of draft.bucket.nodes) {
      const idx = localIndexById.get(node.id)!;
      nodesOut[node.id] = {
        id: node.id,
        tier,
        graphId: draft.bucket.graphId,
        position: {
          x: normalizeZero(px[idx] + shiftX),
          y,
          z: normalizeZero(pz[idx] + shiftZ),
        },
        radius: getNodeRadius(node.kind),
      };
    }
  }

  return {
    tier,
    y,
    width: Math.max(MIN_EMPTY_PLATE_EXTENT, tierMaxX - tierMinX + 2 * platePadding),
    depth: Math.max(MIN_EMPTY_PLATE_EXTENT, tierMaxZ - tierMinZ + 2 * platePadding),
    nodeCount: tierNodeCount,
    graphIds,
  };
}

function packTierForce(
  tier: OntologyTier,
  y: number,
  buckets: readonly SubgraphBucket[],
  platePadding: number,
  subgraphGap: number,
  rng: () => number,
  metrics: GraphEdgeMetrics,
  subgraphsOut: SubgraphRegionGeometry[],
  nodesOut: Record<string, PositionedNode>,
): PlateGeometry {
  if (buckets.length === 0) {
    return finalizeTierClusters(
      tier,
      y,
      buckets,
      new Map(),
      new Float64Array(0),
      new Float64Array(0),
      new Map(),
      platePadding,
      subgraphsOut,
      nodesOut,
    );
  }

  const anchors = computeGridSubgraphAnchors(buckets, subgraphGap);
  const localIndexById = new Map<string, number>();
  const tierNodes: OntologyNode[] = [];
  for (const bucket of buckets) {
    for (const node of bucket.nodes) {
      if (!localIndexById.has(node.id)) {
        localIndexById.set(node.id, tierNodes.length);
        tierNodes.push(node);
      }
    }
  }

  const count = tierNodes.length;
  const px = new Float64Array(count);
  const pz = new Float64Array(count);
  const anchorX = new Float64Array(count);
  const anchorZ = new Float64Array(count);
  const cohesion = new Float64Array(count);
  const moveWeight = new Float64Array(count);

  for (const bucket of buckets) {
    const anchor = anchors.get(bucket.graphId) ?? { x: 0, z: 0 };
    const bCount = bucket.nodes.length;
    const cols = Math.max(1, Math.ceil(Math.sqrt(bCount)));
    const rows = Math.max(1, Math.ceil(bCount / cols));
    const startX = anchor.x - ((cols - 1) * NODE_CELL_SIZE) / 2;
    const startZ = anchor.z - ((rows - 1) * NODE_CELL_SIZE) / 2;
    for (let idx = 0; idx < bCount; idx += 1) {
      const node = bucket.nodes[idx];
      const localIdx = localIndexById.get(node.id)!;
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      px[localIdx] = startX + col * NODE_CELL_SIZE + (rng() - 0.5) * NODE_CELL_SIZE * 0.4;
      pz[localIdx] = startZ + row * NODE_CELL_SIZE + (rng() - 0.5) * NODE_CELL_SIZE * 0.4;
      anchorX[localIdx] = anchor.x;
      anchorZ[localIdx] = anchor.z;
      cohesion[localIdx] = 0.06;
      moveWeight[localIdx] = 1;
    }
  }

  const globalEdges = metrics.intraEdgesByTier[tier];
  const localEdges: number[] = [];
  const localByGlobal = new Map<number, number>();
  for (let i = 0; i < count; i += 1) {
    const gIdx = metrics.globalIndexById.get(tierNodes[i].id);
    if (gIdx !== undefined) {
      localByGlobal.set(gIdx, i);
    }
  }
  for (let i = 0; i < globalEdges.length; i += 2) {
    const lu = localByGlobal.get(globalEdges[i]);
    const lv = localByGlobal.get(globalEdges[i + 1]);
    if (lu !== undefined && lv !== undefined) {
      localEdges.push(lu, lv);
    }
  }

  relaxTierPositions({
    count,
    px,
    pz,
    anchorX,
    anchorZ,
    cohesion,
    moveWeight,
    localEdges,
    iterations: FORCE_ITERATIONS,
    attractionK: 0.08,
    idealEdgeLen: NODE_CELL_SIZE * 1.4,
    repulsionStrength: NODE_CELL_SIZE * NODE_CELL_SIZE * 0.85,
    minSep: NODE_CELL_SIZE * 0.85,
  });

  return finalizeTierClusters(
    tier,
    y,
    buckets,
    anchors,
    px,
    pz,
    localIndexById,
    platePadding,
    subgraphsOut,
    nodesOut,
  );
}

function packTierGravity(
  tier: OntologyTier,
  y: number,
  buckets: readonly SubgraphBucket[],
  platePadding: number,
  subgraphGap: number,
  metrics: GraphEdgeMetrics,
  subgraphsOut: SubgraphRegionGeometry[],
  nodesOut: Record<string, PositionedNode>,
): PlateGeometry {
  if (buckets.length === 0) {
    return finalizeTierClusters(
      tier,
      y,
      buckets,
      new Map(),
      new Float64Array(0),
      new Float64Array(0),
      new Map(),
      platePadding,
      subgraphsOut,
      nodesOut,
    );
  }

  const getNodeMass = (nodeId: string): number => {
    const gIdx = metrics.globalIndexById.get(nodeId);
    if (gIdx === undefined) {
      return 1;
    }
    return 1 + metrics.intraDeg[gIdx] + 2 * metrics.crossDeg[gIdx];
  };

  const bucketMass = new Map<string, number>();
  const declaredIndex = new Map(buckets.map((b, i) => [b.graphId, i]));
  const sortedBuckets = buckets.slice().sort((a, b) => {
    let massA = bucketMass.get(a.graphId);
    if (massA === undefined) {
      massA = 0;
      for (const n of a.nodes) {
        massA += getNodeMass(n.id);
      }
      bucketMass.set(a.graphId, massA);
    }
    let massB = bucketMass.get(b.graphId);
    if (massB === undefined) {
      massB = 0;
      for (const n of b.nodes) {
        massB += getNodeMass(n.id);
      }
      bucketMass.set(b.graphId, massB);
    }
    if (massB !== massA) {
      return massB - massA;
    }
    return declaredIndex.get(a.graphId)! - declaredIndex.get(b.graphId)!;
  });

  const anchors = computeSpiralSubgraphAnchors(sortedBuckets, subgraphGap);
  const localIndexById = new Map<string, number>();
  const tierNodes: OntologyNode[] = [];
  const sortedNodesByBucket = new Map<string, OntologyNode[]>();

  for (const bucket of sortedBuckets) {
    const orderedNodes = bucket.nodes.slice().sort((a, b) => {
      const mDiff = getNodeMass(b.id) - getNodeMass(a.id);
      return mDiff !== 0 ? mDiff : compareStringId(a.id, b.id);
    });
    sortedNodesByBucket.set(bucket.graphId, orderedNodes);
    for (const node of orderedNodes) {
      if (!localIndexById.has(node.id)) {
        localIndexById.set(node.id, tierNodes.length);
        tierNodes.push(node);
      }
    }
  }

  const count = tierNodes.length;
  const px = new Float64Array(count);
  const pz = new Float64Array(count);
  const anchorX = new Float64Array(count);
  const anchorZ = new Float64Array(count);
  const cohesion = new Float64Array(count);
  const moveWeight = new Float64Array(count);

  const spiralSpacing = NODE_CELL_SIZE * 0.78;
  for (const bucket of sortedBuckets) {
    const anchor = anchors.get(bucket.graphId) ?? { x: 0, z: 0 };
    const orderedNodes = sortedNodesByBucket.get(bucket.graphId) ?? [];
    for (let idx = 0; idx < orderedNodes.length; idx += 1) {
      const node = orderedNodes[idx];
      const localIdx = localIndexById.get(node.id)!;
      const mass = getNodeMass(node.id);
      if (idx === 0) {
        px[localIdx] = anchor.x;
        pz[localIdx] = anchor.z;
        cohesion[localIdx] = 0.35;
      } else {
        const theta = idx * GOLDEN_ANGLE;
        const r = spiralSpacing * Math.sqrt(idx);
        px[localIdx] = anchor.x + r * Math.cos(theta);
        pz[localIdx] = anchor.z + r * Math.sin(theta);
        cohesion[localIdx] = 0.05;
      }
      anchorX[localIdx] = anchor.x;
      anchorZ[localIdx] = anchor.z;
      moveWeight[localIdx] = 1 / Math.sqrt(mass);
    }
  }

  const localByGlobal = new Map<number, number>();
  for (let i = 0; i < count; i += 1) {
    const gIdx = metrics.globalIndexById.get(tierNodes[i].id);
    if (gIdx !== undefined) {
      localByGlobal.set(gIdx, i);
    }
  }
  const globalEdges = metrics.intraEdgesByTier[tier];
  const localEdges: number[] = [];
  for (let i = 0; i < globalEdges.length; i += 2) {
    const lu = localByGlobal.get(globalEdges[i]);
    const lv = localByGlobal.get(globalEdges[i + 1]);
    if (lu !== undefined && lv !== undefined) {
      localEdges.push(lu, lv);
    }
  }

  relaxTierPositions({
    count,
    px,
    pz,
    anchorX,
    anchorZ,
    cohesion,
    moveWeight,
    localEdges,
    iterations: GRAVITY_RELAX_ITERATIONS,
    attractionK: 0.045,
    idealEdgeLen: NODE_CELL_SIZE * 1.15,
    repulsionStrength: NODE_CELL_SIZE * NODE_CELL_SIZE * 0.6,
    minSep: NODE_CELL_SIZE * 0.78,
  });

  return finalizeTierClusters(
    tier,
    y,
    sortedBuckets,
    anchors,
    px,
    pz,
    localIndexById,
    platePadding,
    subgraphsOut,
    nodesOut,
  );
}

function applyLenticularEnvelope(
  plates: Record<OntologyTier, PlateGeometry>,
  subgraphs: readonly SubgraphRegionGeometry[],
  nodes: Record<string, PositionedNode>,
): void {
  const maxRByTier: Record<OntologyTier, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };

  for (const sg of subgraphs) {
    const plate = plates[sg.tier];
    const rx = Math.max(1e-6, plate.width / 2);
    const rz = Math.max(1e-6, plate.depth / 2);
    const cornerR = Math.hypot(
      (Math.abs(sg.center.x) + sg.width / 2) / rx,
      (Math.abs(sg.center.z) + sg.depth / 2) / rz,
    );
    if (cornerR > maxRByTier[sg.tier]) {
      maxRByTier[sg.tier] = cornerR;
    }
  }

  for (const node of Object.values(nodes)) {
    const plate = plates[node.tier];
    const rx = Math.max(1e-6, plate.width / 2);
    const rz = Math.max(1e-6, plate.depth / 2);
    const nodeR = Math.hypot(node.position.x / rx, node.position.z / rz);
    if (nodeR > maxRByTier[node.tier]) {
      maxRByTier[node.tier] = nodeR;
    }
  }

  for (const tier of TIERS) {
    const plate = plates[tier];
    const scale = Math.max(1.15, maxRByTier[tier] * 1.02);
    plates[tier] = {
      ...plate,
      width: normalizeZero(plate.width * scale),
      depth: normalizeZero(plate.depth * scale),
    };
  }
}

function applyVerticalThickness(
  plates: Readonly<Record<OntologyTier, PlateGeometry>>,
  nodes: Record<string, PositionedNode>,
  planeShape: PlaneShape,
  effectiveThickness: number,
  seed: number,
): void {
  if (effectiveThickness <= 0) {
    return;
  }
  const halfT = effectiveThickness / 2;
  for (const node of Object.values(nodes)) {
    const plate = plates[node.tier];
    let localHalf = halfT;
    if (planeShape === "lenticular") {
      const rx = Math.max(1e-6, plate.width / 2);
      const rz = Math.max(1e-6, plate.depth / 2);
      const r = Math.min(1, Math.hypot(node.position.x / rx, node.position.z / rz));
      localHalf = halfT * Math.sqrt(Math.max(0, 1 - r * r));
    }
    const dy = hashUnitSigned(node.id, seed) * localHalf;
    nodes[node.id] = {
      ...node,
      position: {
        x: node.position.x,
        y: normalizeZero(plate.y + dy),
        z: node.position.z,
      },
    };
  }
}

/** Routes a deterministic cubic Bézier edge between two positioned nodes. */
export function routeEdgeBezier(
  id: string,
  source: PositionedNode,
  target: PositionedNode,
): RoutedEdge {
  const relationKind = classifyNodes(source, target);
  const p0 = source.position;
  const p3 = target.position;

  if (source.id === target.id) {
    const archHeight = Math.max(12, source.radius * 3);
    const spread = source.radius * 2.5;
    return {
      id,
      source: source.id,
      target: target.id,
      relationKind,
      controlPoints: [
        p0,
        { x: p0.x + spread, y: p0.y + archHeight, z: p0.z },
        { x: p0.x - spread, y: p0.y + archHeight, z: p0.z },
        p3,
      ],
    };
  }

  if (relationKind === "cross-tier") {
    const dy = p3.y - p0.y;
    return {
      id,
      source: source.id,
      target: target.id,
      relationKind,
      controlPoints: [
        p0,
        { x: p0.x, y: normalizeZero(p0.y + dy * 0.45), z: p0.z },
        { x: p3.x, y: normalizeZero(p3.y - dy * 0.45), z: p3.z },
        p3,
      ],
    };
  }

  const dx = p3.x - p0.x;
  const dz = p3.z - p0.z;
  const chord = Math.hypot(dx, dz);
  const arch =
    relationKind === "inter-graph"
      ? Math.min(48, Math.max(12, chord * 0.22))
      : Math.min(32, Math.max(8, chord * 0.16));

  const intraArchY = normalizeZero(Math.max(p0.y, p3.y) + arch);
  return {
    id,
    source: source.id,
    target: target.id,
    relationKind,
    controlPoints: [
      p0,
      {
        x: normalizeZero(p0.x + dx * 0.33),
        y: intraArchY,
        z: normalizeZero(p0.z + dz * 0.33),
      },
      {
        x: normalizeZero(p0.x + dx * 0.67),
        y: intraArchY,
        z: normalizeZero(p0.z + dz * 0.67),
      },
      p3,
    ],
  };
}

function computeSceneBounds(
  plates: Readonly<Record<OntologyTier, PlateGeometry>>,
  nodes: Readonly<Record<string, PositionedNode>>,
  effectiveThickness: number,
): { readonly min: Vec3; readonly max: Vec3 } {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let minZ = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;

  const halfThickness = effectiveThickness / 2;
  for (const tier of TIERS) {
    const plate = plates[tier];
    const halfW = plate.width / 2;
    const halfD = plate.depth / 2;
    if (-halfW < minX) minX = -halfW;
    if (halfW > maxX) maxX = halfW;
    if (plate.y - halfThickness < minY) minY = plate.y - halfThickness;
    if (plate.y + halfThickness > maxY) maxY = plate.y + halfThickness;
    if (-halfD < minZ) minZ = -halfD;
    if (halfD > maxZ) maxZ = halfD;
  }

  for (const node of Object.values(nodes)) {
    const { position, radius } = node;
    if (position.x - radius < minX) minX = position.x - radius;
    if (position.x + radius > maxX) maxX = position.x + radius;
    if (position.y - radius < minY) minY = position.y - radius;
    if (position.y + radius > maxY) maxY = position.y + radius;
    if (position.z - radius < minZ) minZ = position.z - radius;
    if (position.z + radius > maxZ) maxZ = position.z + radius;
  }

  return {
    min: { x: normalizeZero(minX), y: normalizeZero(minY), z: normalizeZero(minZ) },
    max: { x: normalizeZero(maxX), y: normalizeZero(maxY), z: normalizeZero(maxZ) },
  };
}

/** Computes deterministic 4-tier plate geometry, subgraph XZ packing, node positions, and cubic Bézier edges. */
export function computeSceneLayout(
  doc: OntologySceneDocument,
  config?: Partial<LayoutConfig>,
): SceneLayoutResult {
  const orientation = config?.orientation ?? DEFAULT_LAYOUT_CONFIG.orientation;
  const planeShape: PlaneShape =
    config?.planeShape === "lenticular" ? "lenticular" : "rectangular";
  const layoutMode: CloudLayoutMode =
    config?.layoutMode === "force" || config?.layoutMode === "gravity"
      ? config.layoutMode
      : "grid";
  const plateSpacingY = sanitizeFinite(
    config?.plateSpacingY ?? DEFAULT_LAYOUT_CONFIG.plateSpacingY,
    DEFAULT_LAYOUT_CONFIG.plateSpacingY,
  );
  const platePadding = Math.max(
    0,
    sanitizeFinite(
      config?.platePadding ?? DEFAULT_LAYOUT_CONFIG.platePadding,
      DEFAULT_LAYOUT_CONFIG.platePadding,
    ),
  );
  const subgraphGap = Math.max(
    0,
    sanitizeFinite(
      config?.subgraphGap ?? DEFAULT_LAYOUT_CONFIG.subgraphGap,
      DEFAULT_LAYOUT_CONFIG.subgraphGap,
    ),
  );
  const seed = Math.trunc(
    sanitizeFinite(config?.seed ?? DEFAULT_LAYOUT_CONFIG.seed, DEFAULT_LAYOUT_CONFIG.seed),
  );

  const thicknessBounds = computePlaneThicknessBounds(doc, plateSpacingY);
  const rawThickness = sanitizeFinite(
    config?.planeThickness ?? DEFAULT_LAYOUT_CONFIG.planeThickness ?? 0,
    0,
  );
  const effectiveThickness = normalizeZero(
    clamp(rawThickness, thicknessBounds.min, thicknessBounds.max),
  );

  const elevations = computePlateElevations(orientation, plateSpacingY);
  const rng = createMulberry32(seed);
  const bucketsByTier = collectBucketsByTier(doc);
  const metrics = layoutMode === "grid" ? null : computeGraphMetrics(doc);

  const subgraphs: SubgraphRegionGeometry[] = [];
  const nodes = Object.create(null) as Record<string, PositionedNode>;
  const platesMutable: Partial<Record<OntologyTier, PlateGeometry>> = {};

  for (const tier of TIERS) {
    if (layoutMode === "force" && metrics !== null) {
      platesMutable[tier] = packTierForce(
        tier,
        elevations[tier],
        bucketsByTier[tier],
        platePadding,
        subgraphGap,
        rng,
        metrics,
        subgraphs,
        nodes,
      );
    } else if (layoutMode === "gravity" && metrics !== null) {
      platesMutable[tier] = packTierGravity(
        tier,
        elevations[tier],
        bucketsByTier[tier],
        platePadding,
        subgraphGap,
        metrics,
        subgraphs,
        nodes,
      );
    } else {
      platesMutable[tier] = packTierSubgraphs(
        tier,
        elevations[tier],
        bucketsByTier[tier],
        platePadding,
        subgraphGap,
        rng,
        subgraphs,
        nodes,
      );
    }
  }

  const platesRecord = platesMutable as Record<OntologyTier, PlateGeometry>;
  if (planeShape === "lenticular") {
    applyLenticularEnvelope(platesRecord, subgraphs, nodes);
  }
  if (effectiveThickness > 0) {
    applyVerticalThickness(platesRecord, nodes, planeShape, effectiveThickness, seed);
  }

  if (config?.manualOffsets) {
    for (const [nodeId, offset] of Object.entries(config.manualOffsets)) {
      const existing = nodes[nodeId];
      if (!existing) {
        continue;
      }
      const dx = clamp(sanitizeFinite(offset.dx, 0), -10_000, 10_000);
      const dz = clamp(sanitizeFinite(offset.dz, 0), -10_000, 10_000);
      if (dx === 0 && dz === 0) {
        continue;
      }
      nodes[nodeId] = {
        ...existing,
        position: {
          x: normalizeZero(existing.position.x + dx),
          y: existing.position.y,
          z: normalizeZero(existing.position.z + dz),
        },
      };
    }
  }

  const plates = platesRecord as Readonly<Record<OntologyTier, PlateGeometry>>;

  const edges: RoutedEdge[] = [];
  for (const edge of doc.edges) {
    const source = nodes[edge.source];
    const target = nodes[edge.target];
    if (!source || !target) {
      continue;
    }
    edges.push(routeEdgeBezier(edge.id, source, target));
  }

  const bounds = computeSceneBounds(plates, nodes, effectiveThickness);

  return {
    orientation,
    planeShape,
    layoutMode,
    planeThickness: effectiveThickness,
    thicknessBounds,
    plates,
    subgraphs,
    nodes,
    edges,
    bounds,
  };
}
