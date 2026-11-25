import type {
  EdgeRelationKind,
  NodeKind,
  OntologyNode,
  OntologySceneDocument,
  OntologyTier,
  TreeOrientation,
} from "../model/ontologyGraph";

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
}

export const DEFAULT_LAYOUT_CONFIG: LayoutConfig = {
  orientation: "tier4-roots",
  plateSpacingY: 120,
  platePadding: 40,
  subgraphGap: 36,
  seed: 42,
  reducedMotion: false,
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

const TIERS: readonly OntologyTier[] = [1, 2, 3, 4];
const NODE_CELL_SIZE = 26;
const SUBGRAPH_INNER_MARGIN = 16;
const MIN_SUBGRAPH_EXTENT = 48;
const MIN_EMPTY_PLATE_EXTENT = 80;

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
    const buckets = Array.from(byTier[tier].values()).sort((a, b) =>
      compareStringId(a.graphId, b.graphId),
    );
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

function routeEdgeBezier(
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

  return {
    id,
    source: source.id,
    target: target.id,
    relationKind,
    controlPoints: [
      p0,
      {
        x: normalizeZero(p0.x + dx * 0.33),
        y: normalizeZero(p0.y + arch),
        z: normalizeZero(p0.z + dz * 0.33),
      },
      {
        x: normalizeZero(p0.x + dx * 0.67),
        y: normalizeZero(p3.y + arch),
        z: normalizeZero(p0.z + dz * 0.67),
      },
      p3,
    ],
  };
}

function computeSceneBounds(
  plates: Readonly<Record<OntologyTier, PlateGeometry>>,
  nodes: Readonly<Record<string, PositionedNode>>,
): { readonly min: Vec3; readonly max: Vec3 } {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let minZ = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;

  for (const tier of TIERS) {
    const plate = plates[tier];
    const halfW = plate.width / 2;
    const halfD = plate.depth / 2;
    if (-halfW < minX) minX = -halfW;
    if (halfW > maxX) maxX = halfW;
    if (plate.y < minY) minY = plate.y;
    if (plate.y > maxY) maxY = plate.y;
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

  const elevations = computePlateElevations(orientation, plateSpacingY);
  const rng = createMulberry32(seed);
  const bucketsByTier = collectBucketsByTier(doc);

  const subgraphs: SubgraphRegionGeometry[] = [];
  const nodes = Object.create(null) as Record<string, PositionedNode>;
  const platesMutable: Partial<Record<OntologyTier, PlateGeometry>> = {};

  for (const tier of TIERS) {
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

  const plates = platesMutable as Readonly<Record<OntologyTier, PlateGeometry>>;

  const edges: RoutedEdge[] = [];
  for (const edge of doc.edges) {
    const source = nodes[edge.source];
    const target = nodes[edge.target];
    if (!source || !target) {
      continue;
    }
    edges.push(routeEdgeBezier(edge.id, source, target));
  }

  const bounds = computeSceneBounds(plates, nodes);

  return {
    orientation,
    plates,
    subgraphs,
    nodes,
    edges,
    bounds,
  };
}
