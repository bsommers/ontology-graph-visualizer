import {
  validateSceneDocument,
  type NodeKind,
  type OntologyEdge,
  type OntologyNode,
  type OntologySceneDocument,
  type OntologyTier,
  type SubgraphDescriptor,
  type ValidationIssue,
} from "./ontologyGraph";

export interface NodeOffsetXZ {
  readonly dx: number;
  readonly dz: number;
}

export interface OntologyLayerModule {
  readonly id: string;
  readonly name: string;
  readonly tier: OntologyTier;
  readonly description?: string;
  readonly graphs: readonly SubgraphDescriptor[];
  readonly nodes: readonly OntologyNode[];
  readonly edges: readonly OntologyEdge[];
}

export interface OntologyStackState {
  readonly id: string;
  readonly title: string;
  readonly tier1Foundation: OntologyLayerModule;
  readonly tier2Middle: readonly OntologyLayerModule[];
  readonly tier3Domains: readonly OntologyLayerModule[];
  readonly tier4Graphs: readonly OntologyLayerModule[];
  readonly crossLayerLinks: readonly OntologyEdge[];
  readonly manualOffsets?: Readonly<Record<string, NodeOffsetXZ>>;
}

export interface ComposedStackResult {
  readonly document: OntologySceneDocument;
  readonly prunedEdges: readonly OntologyEdge[];
  readonly warnings: readonly string[];
}

export interface CreateKnowledgeGraphInput {
  readonly id?: string;
  readonly label: string;
  readonly domain?: string;
  readonly description?: string;
}

export interface AddKnowledgeGraphNodeInput {
  readonly graphId: string;
  readonly id?: string;
  readonly label: string;
  readonly kind?: NodeKind;
  readonly description?: string;
  readonly uri?: string;
  readonly properties?: OntologyNode["properties"];
  readonly typeTargetId?: string;
}

export interface LinkStackNodesInput {
  readonly id?: string;
  readonly source: string;
  readonly target: string;
  readonly predicate: string;
  readonly label?: string;
}

export type StackMutationResult =
  | { readonly ok: true; readonly stack: OntologyStackState }
  | {
      readonly ok: false;
      readonly error: string;
      readonly issues?: readonly ValidationIssue[];
    };

/** Converts arbitrary label text into a stable, URL-safe identifier slug. */
export function slugifyId(text: string, fallback: string): string {
  const cleaned = text
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned.length > 0 ? cleaned : fallback;
}

/** Allocates a deterministic unique identifier not present in existing. */
export function makeUniqueId(base: string, existing: ReadonlySet<string>): string {
  if (!existing.has(base)) {
    return base;
  }
  let suffix = 2;
  while (existing.has(`${base}-${suffix}`)) {
    suffix += 1;
  }
  return `${base}-${suffix}`;
}

function collectAllModules(stack: OntologyStackState): readonly OntologyLayerModule[] {
  return [
    stack.tier1Foundation,
    ...stack.tier2Middle,
    ...stack.tier3Domains,
    ...stack.tier4Graphs,
  ];
}

function collectAllNodeIds(stack: OntologyStackState): Set<string> {
  const ids = new Set<string>();
  for (const mod of collectAllModules(stack)) {
    for (const node of mod.nodes) {
      ids.add(node.id);
    }
  }
  return ids;
}

function collectAllEdgeIds(stack: OntologyStackState): Set<string> {
  const ids = new Set<string>();
  for (const mod of collectAllModules(stack)) {
    for (const edge of mod.edges) {
      ids.add(edge.id);
    }
  }
  for (const edge of stack.crossLayerLinks) {
    ids.add(edge.id);
  }
  return ids;
}

function normalizeModuleForTier(
  mod: OntologyLayerModule,
  tier: OntologyTier,
): OntologyLayerModule {
  const graphs = mod.graphs.map((g) => ({
    ...g,
    tier,
  }));
  const fallbackGraphId = graphs[0]?.id ?? mod.id;
  if (graphs.length === 0) {
    graphs.push({
      id: fallbackGraphId,
      label: mod.name,
      tier,
      description: mod.description,
    });
  }
  const graphIds = new Set(graphs.map((g) => g.id));
  const nodes = mod.nodes.map((n) => ({
    ...n,
    tier,
    graphId: graphIds.has(n.graphId) ? n.graphId : fallbackGraphId,
  }));
  return {
    ...mod,
    tier,
    graphs,
    nodes,
  };
}

/** Splits any 4-tier OntologySceneDocument into modular tier layers and cross-layer links. */
export function extractStackFromDocument(doc: OntologySceneDocument): OntologyStackState {
  const graphsByTier: Record<OntologyTier, SubgraphDescriptor[]> = {
    1: [],
    2: [],
    3: [],
    4: [],
  };
  for (const graph of doc.graphs) {
    graphsByTier[graph.tier].push(graph);
  }

  const nodesByGraph = new Map<string, OntologyNode[]>();
  for (const node of doc.nodes) {
    const bucket = nodesByGraph.get(node.graphId);
    if (bucket) {
      bucket.push(node);
    } else {
      nodesByGraph.set(node.graphId, [node]);
    }
  }

  const nodeToTierAndGraph = new Map<string, { tier: OntologyTier; graphId: string }>();
  for (const node of doc.nodes) {
    nodeToTierAndGraph.set(node.id, { tier: node.tier, graphId: node.graphId });
  }

  const edgesByGraph = new Map<string, OntologyEdge[]>();
  const crossLayerLinks: OntologyEdge[] = [];

  for (const edge of doc.edges) {
    const src = nodeToTierAndGraph.get(edge.source);
    const dst = nodeToTierAndGraph.get(edge.target);
    if (src && dst && src.tier === dst.tier && src.graphId === dst.graphId) {
      const bucket = edgesByGraph.get(src.graphId);
      if (bucket) {
        bucket.push(edge);
      } else {
        edgesByGraph.set(src.graphId, [edge]);
      }
    } else {
      crossLayerLinks.push(edge);
    }
  }

  const buildModulesForTier = (tier: OntologyTier): OntologyLayerModule[] =>
    graphsByTier[tier].map((graph) => ({
      id: graph.id,
      name: graph.label,
      tier,
      description: graph.description,
      graphs: [graph],
      nodes: nodesByGraph.get(graph.id) ?? [],
      edges: edgesByGraph.get(graph.id) ?? [],
    }));

  const t1Modules = buildModulesForTier(1);
  const tier1Foundation: OntologyLayerModule =
    t1Modules.length === 1
      ? t1Modules[0]
      : {
          id: t1Modules[0]?.id ?? "tier1-foundation",
          name: t1Modules[0]?.name ?? "Tier 1 Foundation",
          tier: 1,
          description: t1Modules[0]?.description,
          graphs: graphsByTier[1].length > 0
            ? graphsByTier[1]
            : [{ id: "tier1-foundation", label: "Tier 1 Foundation", tier: 1 }],
          nodes: t1Modules.flatMap((m) => m.nodes),
          edges: t1Modules.flatMap((m) => m.edges),
        };

  return {
    id: doc.id,
    title: doc.title,
    tier1Foundation,
    tier2Middle: buildModulesForTier(2),
    tier3Domains: buildModulesForTier(3),
    tier4Graphs: buildModulesForTier(4),
    crossLayerLinks,
  };
}

/** Deterministically composes all 4 ontology tiers and prunes dangling edges from swaps. */
export function composeStack(stack: OntologyStackState): ComposedStackResult {
  const graphs: SubgraphDescriptor[] = [];
  const graphIds = new Set<string>();
  const nodes: OntologyNode[] = [];
  const nodeIds = new Set<string>();
  const rawEdges: OntologyEdge[] = [];
  const warnings: string[] = [];

  for (const mod of collectAllModules(stack)) {
    const normalized = normalizeModuleForTier(mod, mod.tier);
    for (const graph of normalized.graphs) {
      if (graphIds.has(graph.id)) {
        warnings.push(`Duplicate subgraph id "${graph.id}" skipped during composition.`);
        continue;
      }
      graphIds.add(graph.id);
      graphs.push(graph);
    }
    for (const node of normalized.nodes) {
      if (nodeIds.has(node.id)) {
        warnings.push(`Duplicate node id "${node.id}" skipped during composition.`);
        continue;
      }
      nodeIds.add(node.id);
      nodes.push(node);
    }
    for (const edge of normalized.edges) {
      rawEdges.push(edge);
    }
  }

  for (const edge of stack.crossLayerLinks) {
    rawEdges.push(edge);
  }

  const edges: OntologyEdge[] = [];
  const edgeIds = new Set<string>();
  const prunedEdges: OntologyEdge[] = [];

  for (const edge of rawEdges) {
    if (!nodeIds.has(edge.source) || !nodeIds.has(edge.target)) {
      prunedEdges.push(edge);
      continue;
    }
    if (edgeIds.has(edge.id)) {
      warnings.push(`Duplicate edge id "${edge.id}" skipped during composition.`);
      continue;
    }
    edgeIds.add(edge.id);
    edges.push(edge);
  }

  const document: OntologySceneDocument = {
    schemaVersion: "1.0.0",
    id: stack.id,
    title: stack.title,
    graphs,
    nodes,
    edges,
  };

  const validation = validateSceneDocument(document);
  if (!validation.ok) {
    for (const issue of validation.issues) {
      warnings.push(issue.message);
    }
  }

  return { document, prunedEdges, warnings };
}

/** Swaps the Tier 1 upper foundation ontology module (e.g., BFO -> DOLCE-Lite). */
export function swapFoundationModule(
  stack: OntologyStackState,
  foundationModule: OntologyLayerModule,
): OntologyStackState {
  return {
    ...stack,
    tier1Foundation: normalizeModuleForTier(foundationModule, 1),
  };
}

/** Appends or replaces modules in Tier 2 (Middle), Tier 3 (Domain), or Tier 4 (Knowledge Graphs). */
export function addOrReplaceTierModule(
  stack: OntologyStackState,
  tier: 2 | 3 | 4,
  module: OntologyLayerModule,
  mode: "append" | "replace",
  extraCrossLinks: readonly OntologyEdge[] = [],
): OntologyStackState {
  const normalized = normalizeModuleForTier(module, tier);

  const mergeList = (
    current: readonly OntologyLayerModule[],
  ): readonly OntologyLayerModule[] => {
    if (mode === "replace") {
      return [normalized];
    }
    const existingIdx = current.findIndex((m) => m.id === normalized.id);
    if (existingIdx >= 0) {
      return current.map((m, i) => (i === existingIdx ? normalized : m));
    }
    return [...current, normalized];
  };

  const existingEdgeIds = new Set(stack.crossLayerLinks.map((e) => e.id));
  const mergedCrossLinks = [...stack.crossLayerLinks];
  for (const link of extraCrossLinks) {
    if (!existingEdgeIds.has(link.id)) {
      existingEdgeIds.add(link.id);
      mergedCrossLinks.push(link);
    }
  }

  if (tier === 2) {
    return {
      ...stack,
      tier2Middle: mergeList(stack.tier2Middle),
      crossLayerLinks: mergedCrossLinks,
    };
  }
  if (tier === 3) {
    return {
      ...stack,
      tier3Domains: mergeList(stack.tier3Domains),
      crossLayerLinks: mergedCrossLinks,
    };
  }
  return {
    ...stack,
    tier4Graphs: mergeList(stack.tier4Graphs),
    crossLayerLinks: mergedCrossLinks,
  };
}

/** Removes a module by ID from Tier 2, Tier 3, or Tier 4. */
export function removeTierModule(
  stack: OntologyStackState,
  tier: 2 | 3 | 4,
  moduleId: string,
): OntologyStackState {
  if (tier === 2) {
    return {
      ...stack,
      tier2Middle: stack.tier2Middle.filter((m) => m.id !== moduleId),
    };
  }
  if (tier === 3) {
    return {
      ...stack,
      tier3Domains: stack.tier3Domains.filter((m) => m.id !== moduleId),
    };
  }
  return {
    ...stack,
    tier4Graphs: stack.tier4Graphs.filter((m) => m.id !== moduleId),
  };
}

/**
 * Swaps a Tier 2, 3 or 4 module with its neighbour. Module contents are untouched.
 * A move past the first or last position returns the same stack object.
 */
export function reorderTierModule(
  stack: OntologyStackState,
  tier: 2 | 3 | 4,
  moduleId: string,
  direction: "up" | "down",
): StackMutationResult {
  const key =
    tier === 2
      ? "tier2Middle"
      : tier === 3
        ? "tier3Domains"
        : tier === 4
          ? "tier4Graphs"
          : null;
  if (key === null) {
    return { ok: false, error: `Tier ${String(tier)} modules cannot be reordered` };
  }

  const modules = stack[key];
  const index = modules.findIndex((m) => m.id === moduleId);
  if (index < 0) {
    return { ok: false, error: `Module "${moduleId}" does not exist in Tier ${tier}` };
  }

  const target = direction === "up" ? index - 1 : index + 1;
  if (target < 0 || target >= modules.length) {
    return { ok: true, stack };
  }

  const reordered = [...modules];
  reordered[index] = modules[target];
  reordered[target] = modules[index];
  return { ok: true, stack: { ...stack, [key]: reordered } };
}

/** Creates a new Tier 4 Knowledge Graph module with a guaranteed unique ID. */
export function createKnowledgeGraph(
  stack: OntologyStackState,
  input: CreateKnowledgeGraphInput,
): StackMutationResult {
  const trimmedLabel = input.label.trim();
  if (trimmedLabel.length === 0) {
    return { ok: false, error: "Knowledge graph label cannot be empty." };
  }

  const existingIds = new Set<string>();
  for (const mod of collectAllModules(stack)) {
    existingIds.add(mod.id);
    for (const g of mod.graphs) {
      existingIds.add(g.id);
    }
  }

  const baseId = slugifyId(input.id ?? trimmedLabel, "kg");
  const graphId = makeUniqueId(baseId, existingIds);

  const descriptor: SubgraphDescriptor = {
    id: graphId,
    label: trimmedLabel,
    tier: 4,
    domain: input.domain?.trim() || "custom-kg",
    colorToken: "tier-4",
    description: input.description?.trim() || `User knowledge graph: ${trimmedLabel}`,
  };

  const kgModule: OntologyLayerModule = {
    id: graphId,
    name: trimmedLabel,
    tier: 4,
    description: descriptor.description,
    graphs: [descriptor],
    nodes: [],
    edges: [],
  };

  return {
    ok: true,
    stack: {
      ...stack,
      tier4Graphs: [...stack.tier4Graphs, kgModule],
    },
  };
}

/** Adds a node to a Tier 4 Knowledge Graph and optionally wires an rdf:type link to a class node. */
export function addNodeToKnowledgeGraph(
  stack: OntologyStackState,
  input: AddKnowledgeGraphNodeInput,
): StackMutationResult {
  const trimmedLabel = input.label.trim();
  if (trimmedLabel.length === 0) {
    return { ok: false, error: "Node label cannot be empty." };
  }

  const targetIdx = stack.tier4Graphs.findIndex(
    (m) => m.id === input.graphId || m.graphs.some((g) => g.id === input.graphId),
  );
  if (targetIdx < 0) {
    return { ok: false, error: `Knowledge graph "${input.graphId}" does not exist.` };
  }

  const allNodeIds = collectAllNodeIds(stack);
  const typeTarget = input.typeTargetId?.trim();
  if (typeTarget && !allNodeIds.has(typeTarget)) {
    return { ok: false, error: `Target class node "${typeTarget}" does not exist.` };
  }

  const baseNodeId = slugifyId(input.id ?? `${input.graphId}_${trimmedLabel}`, "node");
  const nodeId = makeUniqueId(baseNodeId, allNodeIds);
  const targetMod = stack.tier4Graphs[targetIdx];
  const resolvedGraphId =
    targetMod.graphs.find((g) => g.id === input.graphId)?.id ??
    targetMod.graphs[0]?.id ??
    targetMod.id;

  const newNode: OntologyNode = {
    id: nodeId,
    label: trimmedLabel,
    tier: 4,
    graphId: resolvedGraphId,
    kind: input.kind ?? "instance",
    description: input.description?.trim() || undefined,
    uri: input.uri?.trim() || undefined,
    properties: input.properties ?? {},
  };

  const updatedMod: OntologyLayerModule = {
    ...targetMod,
    nodes: [...targetMod.nodes, newNode],
  };

  const updatedTier4 = stack.tier4Graphs.map((m, idx) =>
    idx === targetIdx ? updatedMod : m,
  );

  let updatedLinks = stack.crossLayerLinks;
  if (typeTarget) {
    const allEdgeIds = collectAllEdgeIds(stack);
    const edgeId = makeUniqueId(`link_${nodeId}_type`, allEdgeIds);
    updatedLinks = [
      ...stack.crossLayerLinks,
      {
        id: edgeId,
        source: nodeId,
        target: typeTarget,
        predicate: "rdf:type",
        label: "instance of",
        directed: true,
      },
    ];
  }

  return {
    ok: true,
    stack: {
      ...stack,
      tier4Graphs: updatedTier4,
      crossLayerLinks: updatedLinks,
    },
  };
}

/** Creates a directed link between any two existing nodes in the 4-tier stack. */
export function linkStackNodes(
  stack: OntologyStackState,
  input: LinkStackNodesInput,
): StackMutationResult {
  const predicate = input.predicate.trim();
  if (predicate.length === 0) {
    return { ok: false, error: "Link predicate cannot be empty." };
  }

  const allNodeIds = collectAllNodeIds(stack);
  if (!allNodeIds.has(input.source)) {
    return { ok: false, error: `Source node "${input.source}" does not exist.` };
  }
  if (!allNodeIds.has(input.target)) {
    return { ok: false, error: `Target node "${input.target}" does not exist.` };
  }

  const allEdgeIds = collectAllEdgeIds(stack);
  const baseEdgeId = slugifyId(
    input.id ?? `link_${input.source}_${predicate}_${input.target}`,
    "link",
  );
  const edgeId = makeUniqueId(baseEdgeId, allEdgeIds);

  const newEdge: OntologyEdge = {
    id: edgeId,
    source: input.source,
    target: input.target,
    predicate,
    label: input.label?.trim() || predicate,
    directed: true,
  };

  return {
    ok: true,
    stack: {
      ...stack,
      crossLayerLinks: [...stack.crossLayerLinks, newEdge],
    },
  };
}

/** Removes an edge by ID from cross-layer links or its owning module. */
export function unlinkStackEdge(
  stack: OntologyStackState,
  edgeId: string,
): OntologyStackState {
  const strip = (mod: OntologyLayerModule): OntologyLayerModule => ({
    ...mod,
    edges: mod.edges.filter((e) => e.id !== edgeId),
  });

  return {
    ...stack,
    tier1Foundation: strip(stack.tier1Foundation),
    tier2Middle: stack.tier2Middle.map(strip),
    tier3Domains: stack.tier3Domains.map(strip),
    tier4Graphs: stack.tier4Graphs.map(strip),
    crossLayerLinks: stack.crossLayerLinks.filter((e) => e.id !== edgeId),
  };
}
