export type OntologyTier = 1 | 2 | 3 | 4;

export type TreeOrientation = "tier4-crown" | "tier4-roots";

export type NodeKind =
  | "class"
  | "property"
  | "shape"
  | "instance"
  | "event"
  | "subgraph";

export type EdgeRelationKind = "intra-graph" | "inter-graph" | "cross-tier";

export interface TierSpec {
  readonly tier: OntologyTier;
  readonly id: "bfo" | "middle" | "domain" | "instance";
  readonly label: string;
}

export const ONTOLOGY_TIERS: readonly TierSpec[] = [
  { tier: 1, id: "bfo", label: "Tier 1 - BFO Ontology" },
  { tier: 2, id: "middle", label: "Tier 2 - Middle Tier" },
  { tier: 3, id: "domain", label: "Tier 3 - Domain Ontologies" },
  { tier: 4, id: "instance", label: "Tier 4 - Graphs, KGs, schemas, etc" },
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
  readonly kind?: NodeKind;
  readonly description?: string;
  readonly properties?: Readonly<
    Record<string, string | number | boolean | readonly string[]>
  >;
  readonly constraints?: readonly string[];
  readonly sourceRef?: string;
}

export interface OntologyEdge {
  readonly id: string;
  readonly source: string;
  readonly target: string;
  readonly predicate: string;
  readonly label?: string;
  readonly directed?: boolean;
  readonly metadata?: Readonly<Record<string, string | number | boolean>>;
}

export interface OntologyGraphModel {
  readonly nodes: readonly OntologyNode[];
  readonly edges: readonly OntologyEdge[];
}

export interface OntologySceneDocument {
  readonly schemaVersion: "1.0.0";
  readonly id: string;
  readonly title: string;
  readonly graphs: readonly SubgraphDescriptor[];
  readonly nodes: readonly OntologyNode[];
  readonly edges: readonly OntologyEdge[];
}

export interface ModelLimits {
  readonly maxNodes: number;
  readonly maxEdges: number;
}

export const DEFAULT_MODEL_LIMITS: ModelLimits = {
  maxNodes: 10_000,
  maxEdges: 40_000,
};

export interface ValidationResult {
  readonly ok: boolean;
  readonly errors: readonly string[];
}

export type ValidationErrorCode =
  | "INVALID_SCHEMA_VERSION"
  | "EMPTY_NODE_ID"
  | "DUPLICATE_NODE_ID"
  | "INVALID_TIER"
  | "UNKNOWN_GRAPH_ID"
  | "NODE_GRAPH_TIER_MISMATCH"
  | "EMPTY_EDGE_ID"
  | "DUPLICATE_EDGE_ID"
  | "DANGLING_SOURCE"
  | "DANGLING_TARGET"
  | "NODE_LIMIT_EXCEEDED"
  | "EDGE_LIMIT_EXCEEDED"
  | "SELF_LOOP_EDGE"
  | "DUPLICATE_TRIPLE_EDGE"
  | "EMPTY_LABEL"
  | "EMPTY_PREDICATE"
  | "NODE_NOT_FOUND"
  | "EDGE_NOT_FOUND"
  | "GRAPH_NOT_FOUND"
  | "MODULE_NOT_FOUND"
  | "UPPER_TIER_LOCKED"
  | "REFERENCED_ENTITY";

export interface ValidationIssue {
  readonly code: ValidationErrorCode;
  readonly message: string;
  readonly entityId?: string;
  readonly severity?: "error" | "warning";
}

export interface SceneValidationResult {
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

const VALID_TIERS = new Set<number>([1, 2, 3, 4]);
const TIER_ORDER: readonly OntologyTier[] = [1, 2, 3, 4];

function compareById(a: { readonly id: string }, b: { readonly id: string }): number {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function classifyEdgeNodes(
  source: OntologyNode,
  target: OntologyNode,
): EdgeRelationKind {
  if (source.tier !== target.tier) {
    return "cross-tier";
  }
  if (source.graphId !== target.graphId) {
    return "inter-graph";
  }
  return "intra-graph";
}

function addUndirectedAdjacency(
  adjacency: Map<string, string[]>,
  a: string,
  b: string,
): void {
  const listA = adjacency.get(a);
  if (listA) {
    listA.push(b);
  } else {
    adjacency.set(a, [b]);
  }
  const listB = adjacency.get(b);
  if (listB) {
    listB.push(a);
  } else {
    adjacency.set(b, [a]);
  }
}

/** Validates node/edge integrity and tier invariants for a 4-tier ontology graph model. */
export function validateGraphModel(model: OntologyGraphModel): ValidationResult {
  const errors: string[] = [];
  const nodeIds = new Set<string>();

  for (const node of model.nodes) {
    if (node.id.trim().length === 0) {
      errors.push("Node has empty id.");
      continue;
    }
    if (nodeIds.has(node.id)) {
      errors.push(`Duplicate node id: "${node.id}".`);
    } else {
      nodeIds.add(node.id);
    }
    if (!VALID_TIERS.has(node.tier)) {
      errors.push(`Node "${node.id}" has invalid tier: ${String(node.tier)}.`);
    }
  }

  const edgeIds = new Set<string>();
  for (const edge of model.edges) {
    if (edge.id.trim().length === 0) {
      errors.push("Edge has empty id.");
      continue;
    }
    if (edgeIds.has(edge.id)) {
      errors.push(`Duplicate edge id: "${edge.id}".`);
    } else {
      edgeIds.add(edge.id);
    }
    if (!nodeIds.has(edge.source)) {
      errors.push(`Edge "${edge.id}" references missing source "${edge.source}".`);
    }
    if (!nodeIds.has(edge.target)) {
      errors.push(`Edge "${edge.id}" references missing target "${edge.target}".`);
    }
  }

  return { ok: errors.length === 0, errors };
}

/** Returns true when both edge endpoints exist in the model and belong to different tiers. */
export function isCrossTierEdge(
  model: OntologyGraphModel,
  edge: OntologyEdge,
): boolean {
  const sourceNode = model.nodes.find((node) => node.id === edge.source);
  const targetNode = model.nodes.find((node) => node.id === edge.target);
  if (!sourceNode || !targetNode) {
    return false;
  }
  return sourceNode.tier !== targetNode.tier;
}

/** Validates a full 4-tier OntologySceneDocument including bounds, schema version, graphs, nodes, and edges. */
export function validateSceneDocument(
  doc: OntologySceneDocument,
  limits?: Partial<ModelLimits>,
): SceneValidationResult {
  const issues: ValidationIssue[] = [];
  const rawMaxNodes = limits?.maxNodes;
  const rawMaxEdges = limits?.maxEdges;
  const maxNodes =
    typeof rawMaxNodes === "number" && Number.isFinite(rawMaxNodes) && rawMaxNodes >= 0
      ? Math.floor(rawMaxNodes)
      : DEFAULT_MODEL_LIMITS.maxNodes;
  const maxEdges =
    typeof rawMaxEdges === "number" && Number.isFinite(rawMaxEdges) && rawMaxEdges >= 0
      ? Math.floor(rawMaxEdges)
      : DEFAULT_MODEL_LIMITS.maxEdges;

  if (doc.schemaVersion !== "1.0.0") {
    issues.push({
      code: "INVALID_SCHEMA_VERSION",
      message: `Unsupported schemaVersion: "${String(doc.schemaVersion)}". Expected "1.0.0".`,
      entityId: doc.id,
    });
  }

  const nodesExceeded = doc.nodes.length > maxNodes;
  const edgesExceeded = doc.edges.length > maxEdges;
  if (nodesExceeded) {
    issues.push({
      code: "NODE_LIMIT_EXCEEDED",
      message: `Node count ${doc.nodes.length} exceeds limit ${maxNodes}.`,
      entityId: doc.id,
    });
  }
  if (edgesExceeded) {
    issues.push({
      code: "EDGE_LIMIT_EXCEEDED",
      message: `Edge count ${doc.edges.length} exceeds limit ${maxEdges}.`,
      entityId: doc.id,
    });
  }
  // Bail out before iterating unbounded arrays.
  if (nodesExceeded || edgesExceeded) {
    return { ok: false, issues };
  }

  const graphIds = new Set<string>();
  const graphTierById = new Map<string, OntologyTier>();
  for (const graph of doc.graphs) {
    if (graph.id.trim().length === 0) {
      issues.push({
        code: "UNKNOWN_GRAPH_ID",
        message: "Subgraph has empty id.",
        entityId: graph.id,
      });
      continue;
    }
    if (graphIds.has(graph.id)) {
      issues.push({
        code: "UNKNOWN_GRAPH_ID",
        message: `Duplicate graph id: "${graph.id}".`,
        entityId: graph.id,
      });
    } else {
      graphIds.add(graph.id);
      graphTierById.set(graph.id, graph.tier);
    }
    if (!VALID_TIERS.has(graph.tier)) {
      issues.push({
        code: "INVALID_TIER",
        message: `Graph "${graph.id}" has invalid tier: ${String(graph.tier)}.`,
        entityId: graph.id,
      });
    }
  }

  const nodeIds = new Set<string>();
  for (const node of doc.nodes) {
    if (node.id.trim().length === 0) {
      issues.push({
        code: "EMPTY_NODE_ID",
        message: "Node has empty id.",
        entityId: node.id,
      });
      continue;
    }
    if (nodeIds.has(node.id)) {
      issues.push({
        code: "DUPLICATE_NODE_ID",
        message: `Duplicate node id: "${node.id}".`,
        entityId: node.id,
      });
    } else {
      nodeIds.add(node.id);
    }
    if (!VALID_TIERS.has(node.tier)) {
      issues.push({
        code: "INVALID_TIER",
        message: `Node "${node.id}" has invalid tier: ${String(node.tier)}.`,
        entityId: node.id,
      });
    }
    if (!graphIds.has(node.graphId)) {
      issues.push({
        code: "UNKNOWN_GRAPH_ID",
        message: `Node "${node.id}" references unknown graphId "${node.graphId}".`,
        entityId: node.id,
      });
    } else {
      const graphTier = graphTierById.get(node.graphId);
      if (
        VALID_TIERS.has(node.tier) &&
        graphTier !== undefined &&
        VALID_TIERS.has(graphTier) &&
        graphTier !== node.tier
      ) {
        issues.push({
          code: "NODE_GRAPH_TIER_MISMATCH",
          severity: "error",
          message: `Node "${node.id}" tier ${String(node.tier)} does not match graph "${node.graphId}" tier ${String(graphTier)}.`,
          entityId: node.id,
        });
      }
    }
  }

  const edgeIds = new Set<string>();
  for (const edge of doc.edges) {
    if (edge.id.trim().length === 0) {
      issues.push({
        code: "EMPTY_EDGE_ID",
        message: "Edge has empty id.",
        entityId: edge.id,
      });
      continue;
    }
    if (edgeIds.has(edge.id)) {
      issues.push({
        code: "DUPLICATE_EDGE_ID",
        message: `Duplicate edge id: "${edge.id}".`,
        entityId: edge.id,
      });
    } else {
      edgeIds.add(edge.id);
    }
    if (!nodeIds.has(edge.source)) {
      issues.push({
        code: "DANGLING_SOURCE",
        message: `Edge "${edge.id}" references missing source "${edge.source}".`,
        entityId: edge.id,
      });
    }
    if (!nodeIds.has(edge.target)) {
      issues.push({
        code: "DANGLING_TARGET",
        message: `Edge "${edge.id}" references missing target "${edge.target}".`,
        entityId: edge.id,
      });
    }
  }

  return { ok: issues.length === 0, issues };
}

/** Collects non-fatal editor warnings (self-loops, duplicate triples) for an OntologySceneDocument. */
export function collectSceneWarnings(
  doc: Pick<OntologySceneDocument, "edges">,
): readonly ValidationIssue[] {
  const warnings: ValidationIssue[] = [];
  const seenTriples = new Set<string>();

  for (const edge of doc.edges) {
    if (edge.source === edge.target) {
      warnings.push({
        code: "SELF_LOOP_EDGE",
        severity: "warning",
        message: `Edge "${edge.id}" is a self-loop on "${edge.source}".`,
        entityId: edge.id,
      });
    }
    const tripleKey = `${edge.source}\0${edge.predicate}\0${edge.target}`;
    if (seenTriples.has(tripleKey)) {
      warnings.push({
        code: "DUPLICATE_TRIPLE_EDGE",
        severity: "warning",
        message: `Edge "${edge.id}" duplicates triple (${edge.source}, ${edge.predicate}, ${edge.target}).`,
        entityId: edge.id,
      });
    } else {
      seenTriples.add(tripleKey);
    }
  }

  return warnings;
}

/** Classifies an edge by tier and subgraph membership, or returns null if an endpoint is missing. */
export function classifyEdge(
  doc: Pick<OntologySceneDocument, "nodes">,
  edge: OntologyEdge,
): EdgeRelationKind | null {
  const sourceNode = doc.nodes.find((node) => node.id === edge.source);
  const targetNode = doc.nodes.find((node) => node.id === edge.target);
  if (!sourceNode || !targetNode) {
    return null;
  }
  return classifyEdgeNodes(sourceNode, targetNode);
}

/** Extracts grouped incoming/outgoing edges and cycle-safe cross-tier lineage for a node. */
export function getNodeDetail(
  doc: OntologySceneDocument,
  nodeId: string,
): NodeDetailSnapshot | null {
  const nodeMap = new Map<string, OntologyNode>();
  for (const candidate of doc.nodes) {
    nodeMap.set(candidate.id, candidate);
  }

  const node = nodeMap.get(nodeId);
  if (!node) {
    return null;
  }

  const graph = doc.graphs.find((g) => g.id === node.graphId) ?? null;

  const incoming: Record<EdgeRelationKind, OntologyEdge[]> = {
    "intra-graph": [],
    "inter-graph": [],
    "cross-tier": [],
  };
  const outgoing: Record<EdgeRelationKind, OntologyEdge[]> = {
    "intra-graph": [],
    "inter-graph": [],
    "cross-tier": [],
  };
  const crossTierAdj = new Map<string, string[]>();

  for (const edge of doc.edges) {
    const sourceNode = nodeMap.get(edge.source);
    const targetNode = nodeMap.get(edge.target);
    if (!sourceNode || !targetNode) {
      continue;
    }
    const kind = classifyEdgeNodes(sourceNode, targetNode);
    if (edge.target === nodeId) {
      incoming[kind].push(edge);
    }
    if (edge.source === nodeId) {
      outgoing[kind].push(edge);
    }
    if (kind === "cross-tier") {
      addUndirectedAdjacency(crossTierAdj, edge.source, edge.target);
    }
  }

  const tierLineage: Record<OntologyTier, OntologyNode[]> = {
    1: [],
    2: [],
    3: [],
    4: [],
  };

  const visited = new Set<string>([nodeId]);
  const queue: string[] = [nodeId];
  for (let head = 0; head < queue.length; head += 1) {
    const currentId = queue[head];
    const neighbors = crossTierAdj.get(currentId);
    if (!neighbors) {
      continue;
    }
    for (const neighborId of neighbors) {
      if (visited.has(neighborId)) {
        continue;
      }
      visited.add(neighborId);
      queue.push(neighborId);
      const neighborNode = nodeMap.get(neighborId);
      if (neighborNode && VALID_TIERS.has(neighborNode.tier)) {
        tierLineage[neighborNode.tier].push(neighborNode);
      }
    }
  }

  for (const tier of TIER_ORDER) {
    tierLineage[tier].sort(compareById);
  }

  return {
    node,
    graph,
    incoming,
    outgoing,
    tierLineage,
  };
}
