import {
  DEFAULT_MODEL_LIMITS,
  collectSceneWarnings,
  validateSceneDocument,
  type ModelLimits,
  type NodeKind,
  type OntologyEdge,
  type OntologyNode,
  type OntologySceneDocument,
  type OntologyTier,
  type SubgraphDescriptor,
  type ValidationIssue,
} from "./ontologyGraph";
import {
  composeStack,
  makeUniqueId,
  slugifyId,
  type OntologyLayerModule,
  type OntologyStackState,
} from "./stackComposer";

export type NodePropertyValue = string | number | boolean | readonly string[];
export type EdgeMetadataValue = string | number | boolean;
export type DeletePolicy = "cascade" | "reject-if-referenced";

export interface EditorCommandOptions {
  readonly limits?: Partial<ModelLimits>;
  readonly allowUpperTierMutations?: boolean;
}

export interface DeleteImpactPreview {
  readonly targetKind: "node" | "subgraph";
  readonly targetId: string;
  readonly removedNodeIds: readonly string[];
  readonly incidentEdges: readonly OntologyEdge[];
  readonly impactedSubgraphIds: readonly string[];
}

export interface StackMutationSuccess {
  readonly ok: true;
  readonly stack: OntologyStackState;
  readonly document: OntologySceneDocument;
  readonly warnings: readonly ValidationIssue[];
  readonly affectedNodeIds: readonly string[];
  readonly affectedEdgeIds: readonly string[];
  readonly removedEdges: readonly OntologyEdge[];
}

export interface StackMutationFailure {
  readonly ok: false;
  readonly error: string;
  readonly issues: readonly ValidationIssue[];
}

export type EditorMutationResult = StackMutationSuccess | StackMutationFailure;

export interface CreateNodeInput {
  readonly tier: OntologyTier;
  readonly graphId: string;
  readonly id?: string;
  readonly label: string;
  readonly kind?: NodeKind;
  readonly uri?: string;
  readonly description?: string;
  readonly sourceRef?: string;
  readonly properties?: Readonly<Record<string, NodePropertyValue>>;
  readonly constraints?: readonly string[];
  readonly typeTargetId?: string;
}

export interface UpdateNodePatch {
  readonly label?: string;
  readonly tier?: OntologyTier;
  readonly graphId?: string;
  readonly kind?: NodeKind;
  readonly uri?: string;
  readonly description?: string;
  readonly sourceRef?: string;
  readonly properties?: Readonly<Record<string, NodePropertyValue>>;
  readonly constraints?: readonly string[];
}

export interface CreateEdgeInput {
  readonly id?: string;
  readonly source: string;
  readonly target: string;
  readonly predicate: string;
  readonly label?: string;
  readonly directed?: boolean;
  readonly metadata?: Readonly<Record<string, EdgeMetadataValue>>;
}

export interface UpdateEdgePatch {
  readonly source?: string;
  readonly target?: string;
  readonly predicate?: string;
  readonly label?: string;
  readonly directed?: boolean;
  readonly metadata?: Readonly<Record<string, EdgeMetadataValue>>;
}

export interface UpdateStackMetaPatch {
  readonly id?: string;
  readonly title?: string;
}

export interface UpdateModuleMetaPatch {
  readonly name?: string;
  readonly description?: string;
}

export interface CreateSubgraphInput {
  readonly tier: OntologyTier;
  readonly id?: string;
  readonly moduleId?: string;
  readonly label: string;
  readonly domain?: string;
  readonly colorToken?: string;
  readonly description?: string;
}

export interface UpdateSubgraphPatch {
  readonly label?: string;
  readonly domain?: string;
  readonly colorToken?: string;
  readonly description?: string;
}

export type EditorOp =
  | { readonly type: "create-node"; readonly input: CreateNodeInput }
  | { readonly type: "update-node"; readonly nodeId: string; readonly patch: UpdateNodePatch }
  | { readonly type: "delete-node"; readonly nodeId: string; readonly policy?: DeletePolicy }
  | { readonly type: "create-edge"; readonly input: CreateEdgeInput }
  | { readonly type: "update-edge"; readonly edgeId: string; readonly patch: UpdateEdgePatch }
  | { readonly type: "delete-edge"; readonly edgeId: string }
  | {
      readonly type: "set-node-property";
      readonly nodeId: string;
      readonly key: string;
      readonly value: NodePropertyValue;
    }
  | { readonly type: "remove-node-property"; readonly nodeId: string; readonly key: string }
  | {
      readonly type: "set-node-constraints";
      readonly nodeId: string;
      readonly constraints: readonly string[];
    }
  | {
      readonly type: "set-edge-metadata";
      readonly edgeId: string;
      readonly key: string;
      readonly value: EdgeMetadataValue;
    }
  | { readonly type: "remove-edge-metadata"; readonly edgeId: string; readonly key: string }
  | { readonly type: "update-stack-meta"; readonly patch: UpdateStackMetaPatch }
  | {
      readonly type: "update-module-meta";
      readonly tier: OntologyTier;
      readonly moduleId: string;
      readonly patch: UpdateModuleMetaPatch;
    }
  | { readonly type: "create-subgraph"; readonly input: CreateSubgraphInput }
  | {
      readonly type: "update-subgraph";
      readonly graphId: string;
      readonly patch: UpdateSubgraphPatch;
    }
  | {
      readonly type: "delete-subgraph";
      readonly graphId: string;
      readonly policy?: DeletePolicy;
    };

interface ModuleLocation {
  readonly tier: OntologyTier;
  readonly moduleIndex: number;
  readonly module: OntologyLayerModule;
}

interface NodeLocation extends ModuleLocation {
  readonly node: OntologyNode;
}

interface EdgeLocation {
  readonly edge: OntologyEdge;
  readonly moduleLocation: ModuleLocation | null;
}

interface GraphLocation extends ModuleLocation {
  readonly graph: SubgraphDescriptor;
}

function fail(
  error: string,
  issues: readonly ValidationIssue[],
): StackMutationFailure {
  return { ok: false, error, issues };
}

function resolveLimits(limits?: Partial<ModelLimits>): ModelLimits {
  const maxNodes =
    typeof limits?.maxNodes === "number" &&
    Number.isFinite(limits.maxNodes) &&
    limits.maxNodes >= 0
      ? Math.floor(limits.maxNodes)
      : DEFAULT_MODEL_LIMITS.maxNodes;
  const maxEdges =
    typeof limits?.maxEdges === "number" &&
    Number.isFinite(limits.maxEdges) &&
    limits.maxEdges >= 0
      ? Math.floor(limits.maxEdges)
      : DEFAULT_MODEL_LIMITS.maxEdges;
  return { maxNodes, maxEdges };
}

function isUpperTierAllowed(options?: EditorCommandOptions): boolean {
  return options?.allowUpperTierMutations ?? true;
}

function listAllModules(stack: OntologyStackState): readonly ModuleLocation[] {
  const locations: ModuleLocation[] = [
    { tier: 1, moduleIndex: 0, module: stack.tier1Foundation },
  ];
  stack.tier2Middle.forEach((module, moduleIndex) => {
    locations.push({ tier: 2, moduleIndex, module });
  });
  stack.tier3Domains.forEach((module, moduleIndex) => {
    locations.push({ tier: 3, moduleIndex, module });
  });
  stack.tier4Graphs.forEach((module, moduleIndex) => {
    locations.push({ tier: 4, moduleIndex, module });
  });
  return locations;
}

function countStackEntities(stack: OntologyStackState): {
  readonly nodeCount: number;
  readonly edgeCount: number;
} {
  let nodeCount = stack.tier1Foundation.nodes.length;
  let edgeCount =
    stack.tier1Foundation.edges.length + stack.crossLayerLinks.length;
  for (const mod of stack.tier2Middle) {
    nodeCount += mod.nodes.length;
    edgeCount += mod.edges.length;
  }
  for (const mod of stack.tier3Domains) {
    nodeCount += mod.nodes.length;
    edgeCount += mod.edges.length;
  }
  for (const mod of stack.tier4Graphs) {
    nodeCount += mod.nodes.length;
    edgeCount += mod.edges.length;
  }
  return { nodeCount, edgeCount };
}

function collectNodeIds(stack: OntologyStackState): Set<string> {
  const ids = new Set<string>();
  for (const loc of listAllModules(stack)) {
    for (const node of loc.module.nodes) {
      ids.add(node.id);
    }
  }
  return ids;
}

function collectEdgeIds(stack: OntologyStackState): Set<string> {
  const ids = new Set<string>();
  for (const loc of listAllModules(stack)) {
    for (const edge of loc.module.edges) {
      ids.add(edge.id);
    }
  }
  for (const edge of stack.crossLayerLinks) {
    ids.add(edge.id);
  }
  return ids;
}

function collectGraphIds(stack: OntologyStackState): Set<string> {
  const ids = new Set<string>();
  for (const loc of listAllModules(stack)) {
    ids.add(loc.module.id);
    for (const graph of loc.module.graphs) {
      ids.add(graph.id);
    }
  }
  return ids;
}

function findNodeLocation(
  stack: OntologyStackState,
  nodeId: string,
): NodeLocation | null {
  for (const loc of listAllModules(stack)) {
    const node = loc.module.nodes.find((candidate) => candidate.id === nodeId);
    if (node) {
      return { ...loc, node };
    }
  }
  return null;
}

function findGraphLocation(
  stack: OntologyStackState,
  graphId: string,
): GraphLocation | null {
  for (const loc of listAllModules(stack)) {
    const graph = loc.module.graphs.find((candidate) => candidate.id === graphId);
    if (graph) {
      return { ...loc, graph };
    }
  }
  return null;
}

function findEdgeLocation(
  stack: OntologyStackState,
  edgeId: string,
): EdgeLocation | null {
  for (const loc of listAllModules(stack)) {
    const edge = loc.module.edges.find((candidate) => candidate.id === edgeId);
    if (edge) {
      return { edge, moduleLocation: loc };
    }
  }
  const cross = stack.crossLayerLinks.find((candidate) => candidate.id === edgeId);
  return cross ? { edge: cross, moduleLocation: null } : null;
}

function replaceModuleAt(
  stack: OntologyStackState,
  tier: OntologyTier,
  moduleIndex: number,
  nextModule: OntologyLayerModule,
): OntologyStackState {
  if (tier === 1) {
    return { ...stack, tier1Foundation: nextModule };
  }
  if (tier === 2) {
    return {
      ...stack,
      tier2Middle: stack.tier2Middle.map((m, idx) =>
        idx === moduleIndex ? nextModule : m,
      ),
    };
  }
  if (tier === 3) {
    return {
      ...stack,
      tier3Domains: stack.tier3Domains.map((m, idx) =>
        idx === moduleIndex ? nextModule : m,
      ),
    };
  }
  return {
    ...stack,
    tier4Graphs: stack.tier4Graphs.map((m, idx) =>
      idx === moduleIndex ? nextModule : m,
    ),
  };
}

function mapAllModules(
  stack: OntologyStackState,
  mapper: (loc: ModuleLocation) => OntologyLayerModule,
): OntologyStackState {
  return {
    ...stack,
    tier1Foundation: mapper({
      tier: 1,
      moduleIndex: 0,
      module: stack.tier1Foundation,
    }),
    tier2Middle: stack.tier2Middle.map((module, moduleIndex) =>
      mapper({ tier: 2, moduleIndex, module }),
    ),
    tier3Domains: stack.tier3Domains.map((module, moduleIndex) =>
      mapper({ tier: 3, moduleIndex, module }),
    ),
    tier4Graphs: stack.tier4Graphs.map((module, moduleIndex) =>
      mapper({ tier: 4, moduleIndex, module }),
    ),
  };
}

function collectIncidentEdges(
  stack: OntologyStackState,
  removedNodeIds: ReadonlySet<string>,
): readonly OntologyEdge[] {
  const incident: OntologyEdge[] = [];
  for (const loc of listAllModules(stack)) {
    for (const edge of loc.module.edges) {
      if (removedNodeIds.has(edge.source) || removedNodeIds.has(edge.target)) {
        incident.push(edge);
      }
    }
  }
  for (const edge of stack.crossLayerLinks) {
    if (removedNodeIds.has(edge.source) || removedNodeIds.has(edge.target)) {
      incident.push(edge);
    }
  }
  return incident;
}

function sameModuleLocation(a: ModuleLocation, b: ModuleLocation): boolean {
  return a.tier === b.tier && a.moduleIndex === b.moduleIndex;
}

function placeEdgeByEndpoints(
  stack: OntologyStackState,
  edge: OntologyEdge,
): OntologyStackState {
  const srcLoc = findNodeLocation(stack, edge.source);
  const dstLoc = findNodeLocation(stack, edge.target);
  if (srcLoc && dstLoc && sameModuleLocation(srcLoc, dstLoc)) {
    return replaceModuleAt(stack, srcLoc.tier, srcLoc.moduleIndex, {
      ...srcLoc.module,
      edges: [...srcLoc.module.edges, edge],
    });
  }
  return {
    ...stack,
    crossLayerLinks: [...stack.crossLayerLinks, edge],
  };
}

function removeEdgeFromStack(
  stack: OntologyStackState,
  edgeId: string,
): OntologyStackState {
  const stripped = mapAllModules(stack, ({ module }) => {
    if (!module.edges.some((e) => e.id === edgeId)) {
      return module;
    }
    return {
      ...module,
      edges: module.edges.filter((e) => e.id !== edgeId),
    };
  });
  if (!stripped.crossLayerLinks.some((e) => e.id === edgeId)) {
    return stripped;
  }
  return {
    ...stripped,
    crossLayerLinks: stripped.crossLayerLinks.filter((e) => e.id !== edgeId),
  };
}

function finalizeStackMutation(
  stack: OntologyStackState,
  options: EditorCommandOptions | undefined,
  affectedNodeIds: readonly string[],
  affectedEdgeIds: readonly string[],
  removedEdges: readonly OntologyEdge[],
): EditorMutationResult {
  const limits = resolveLimits(options?.limits);
  const { nodeCount, edgeCount } = countStackEntities(stack);
  if (nodeCount > limits.maxNodes) {
    return fail(
      `Node count ${nodeCount} exceeds limit ${limits.maxNodes}.`,
      [
        {
          code: "NODE_LIMIT_EXCEEDED",
          severity: "error",
          message: `Node count ${nodeCount} exceeds limit ${limits.maxNodes}.`,
          entityId: stack.id,
        },
      ],
    );
  }
  if (edgeCount > limits.maxEdges) {
    return fail(
      `Edge count ${edgeCount} exceeds limit ${limits.maxEdges}.`,
      [
        {
          code: "EDGE_LIMIT_EXCEEDED",
          severity: "error",
          message: `Edge count ${edgeCount} exceeds limit ${limits.maxEdges}.`,
          entityId: stack.id,
        },
      ],
    );
  }

  const composed = composeStack(stack);
  const validation = validateSceneDocument(composed.document, limits);
  if (!validation.ok) {
    return fail(
      validation.issues[0]?.message ?? "Composed ontology scene failed validation.",
      validation.issues,
    );
  }

  return {
    ok: true,
    stack,
    document: composed.document,
    warnings: collectSceneWarnings(composed.document),
    affectedNodeIds,
    affectedEdgeIds,
    removedEdges,
  };
}

function finalizeCandidateOnly(
  stack: OntologyStackState,
  options: EditorCommandOptions | undefined,
  affectedNodeIds: readonly string[],
  affectedEdgeIds: readonly string[],
  removedEdges: readonly OntologyEdge[],
):
  | {
      readonly ok: true;
      readonly stack: OntologyStackState;
      readonly affectedNodeIds: readonly string[];
      readonly affectedEdgeIds: readonly string[];
      readonly removedEdges: readonly OntologyEdge[];
    }
  | StackMutationFailure {
  const limits = resolveLimits(options?.limits);
  const { nodeCount, edgeCount } = countStackEntities(stack);
  if (nodeCount > limits.maxNodes) {
    return fail(
      `Node count ${nodeCount} exceeds limit ${limits.maxNodes}.`,
      [
        {
          code: "NODE_LIMIT_EXCEEDED",
          severity: "error",
          message: `Node count ${nodeCount} exceeds limit ${limits.maxNodes}.`,
          entityId: stack.id,
        },
      ],
    );
  }
  if (edgeCount > limits.maxEdges) {
    return fail(
      `Edge count ${edgeCount} exceeds limit ${limits.maxEdges}.`,
      [
        {
          code: "EDGE_LIMIT_EXCEEDED",
          severity: "error",
          message: `Edge count ${edgeCount} exceeds limit ${limits.maxEdges}.`,
          entityId: stack.id,
        },
      ],
    );
  }
  return { ok: true, stack, affectedNodeIds, affectedEdgeIds, removedEdges };
}

/** Computes a read-only impact preview before deleting a node. */
export function previewDeleteNodeImpact(
  stack: OntologyStackState,
  nodeId: string,
): DeleteImpactPreview | null {
  const loc = findNodeLocation(stack, nodeId);
  if (!loc) {
    return null;
  }
  const removedIds = new Set([nodeId]);
  const incidentEdges = collectIncidentEdges(stack, removedIds);
  const impactedSubgraphs = new Set<string>([loc.node.graphId]);
  for (const edge of incidentEdges) {
    const otherId = edge.source === nodeId ? edge.target : edge.source;
    const otherLoc = findNodeLocation(stack, otherId);
    if (otherLoc) {
      impactedSubgraphs.add(otherLoc.node.graphId);
    }
  }
  return {
    targetKind: "node",
    targetId: nodeId,
    removedNodeIds: [nodeId],
    incidentEdges,
    impactedSubgraphIds: Array.from(impactedSubgraphs),
  };
}

/** Computes a read-only impact preview before deleting a subgraph. */
export function previewDeleteSubgraphImpact(
  stack: OntologyStackState,
  graphId: string,
): DeleteImpactPreview | null {
  const loc = findGraphLocation(stack, graphId);
  if (!loc) {
    return null;
  }
  const removedNodes = loc.module.nodes
    .filter((n) => n.graphId === graphId)
    .map((n) => n.id);
  const removedSet = new Set(removedNodes);
  const incidentEdges = collectIncidentEdges(stack, removedSet);
  const impactedSubgraphs = new Set<string>([graphId]);
  for (const edge of incidentEdges) {
    const srcLoc = findNodeLocation(stack, edge.source);
    const dstLoc = findNodeLocation(stack, edge.target);
    if (srcLoc) {
      impactedSubgraphs.add(srcLoc.node.graphId);
    }
    if (dstLoc) {
      impactedSubgraphs.add(dstLoc.node.graphId);
    }
  }
  return {
    targetKind: "subgraph",
    targetId: graphId,
    removedNodeIds: removedNodes,
    incidentEdges,
    impactedSubgraphIds: Array.from(impactedSubgraphs),
  };
}

function executeCreateNode(
  stack: OntologyStackState,
  input: CreateNodeInput,
  options?: EditorCommandOptions,
) {
  const trimmedLabel = input.label.trim();
  if (trimmedLabel.length === 0) {
    return fail("Node label cannot be empty.", [
      { code: "EMPTY_LABEL", severity: "error", message: "Node label cannot be empty." },
    ]);
  }
  if (input.tier <= 2 && !isUpperTierAllowed(options)) {
    return fail(
      `Upper tier (Tier ${input.tier}) editing is locked.`,
      [
        {
          code: "UPPER_TIER_LOCKED",
          severity: "error",
          message: `Upper tier (Tier ${input.tier}) editing is locked.`,
          entityId: input.graphId,
        },
      ],
    );
  }

  const graphLoc = findGraphLocation(stack, input.graphId);
  if (!graphLoc) {
    return fail(`Target subgraph "${input.graphId}" does not exist.`, [
      {
        code: "UNKNOWN_GRAPH_ID",
        severity: "error",
        message: `Target subgraph "${input.graphId}" does not exist.`,
        entityId: input.graphId,
      },
    ]);
  }
  if (graphLoc.tier !== input.tier) {
    return fail(
      `Subgraph "${input.graphId}" belongs to Tier ${graphLoc.tier}, not Tier ${input.tier}.`,
      [
        {
          code: "NODE_GRAPH_TIER_MISMATCH",
          severity: "error",
          message: `Subgraph "${input.graphId}" belongs to Tier ${graphLoc.tier}, not Tier ${input.tier}.`,
          entityId: input.graphId,
        },
      ],
    );
  }

  const limits = resolveLimits(options?.limits);
  const counts = countStackEntities(stack);
  if (counts.nodeCount + 1 > limits.maxNodes) {
    return fail(
      `Node count ${counts.nodeCount + 1} exceeds limit ${limits.maxNodes}.`,
      [
        {
          code: "NODE_LIMIT_EXCEEDED",
          severity: "error",
          message: `Node count ${counts.nodeCount + 1} exceeds limit ${limits.maxNodes}.`,
          entityId: stack.id,
        },
      ],
    );
  }

  const typeTargetId = input.typeTargetId?.trim();
  if (typeTargetId) {
    if (counts.edgeCount + 1 > limits.maxEdges) {
      return fail(
        `Edge count ${counts.edgeCount + 1} exceeds limit ${limits.maxEdges}.`,
        [
          {
            code: "EDGE_LIMIT_EXCEEDED",
            severity: "error",
            message: `Edge count ${counts.edgeCount + 1} exceeds limit ${limits.maxEdges}.`,
            entityId: stack.id,
          },
        ],
      );
    }
  }

  const allNodeIds = collectNodeIds(stack);
  if (typeTargetId && !allNodeIds.has(typeTargetId)) {
    return fail(`Target class node "${typeTargetId}" does not exist.`, [
      {
        code: "DANGLING_TARGET",
        severity: "error",
        message: `Target class node "${typeTargetId}" does not exist.`,
        entityId: typeTargetId,
      },
    ]);
  }

  const requestedId = input.id?.trim();
  if (requestedId && allNodeIds.has(requestedId)) {
    return fail(`Duplicate node id: "${requestedId}".`, [
      {
        code: "DUPLICATE_NODE_ID",
        severity: "error",
        message: `Duplicate node id: "${requestedId}".`,
        entityId: requestedId,
      },
    ]);
  }

  const nodeId = requestedId
    ? requestedId
    : makeUniqueId(slugifyId(`${input.graphId}_${trimmedLabel}`, "node"), allNodeIds);

  const defaultKind: NodeKind = input.tier === 4 ? "instance" : "class";
  const newNode: OntologyNode = {
    id: nodeId,
    label: trimmedLabel,
    tier: input.tier,
    graphId: graphLoc.graph.id,
    kind: input.kind ?? defaultKind,
    description: input.description?.trim() || undefined,
    uri: input.uri?.trim() || undefined,
    sourceRef: input.sourceRef?.trim() || undefined,
    properties: input.properties ?? {},
    constraints: input.constraints ? [...input.constraints] : undefined,
  };

  let nextStack = replaceModuleAt(stack, graphLoc.tier, graphLoc.moduleIndex, {
    ...graphLoc.module,
    nodes: [...graphLoc.module.nodes, newNode],
  });

  const affectedEdgeIds: string[] = [];
  if (typeTargetId) {
    const allEdgeIds = collectEdgeIds(nextStack);
    const edgeId = makeUniqueId(`link_${nodeId}_type`, allEdgeIds);
    const typeEdge: OntologyEdge = {
      id: edgeId,
      source: nodeId,
      target: typeTargetId,
      predicate: "rdf:type",
      label: "instance of",
      directed: true,
    };
    nextStack = placeEdgeByEndpoints(nextStack, typeEdge);
    affectedEdgeIds.push(edgeId);
  }

  return finalizeCandidateOnly(nextStack, options, [nodeId], affectedEdgeIds, []);
}

function executeUpdateNode(
  stack: OntologyStackState,
  nodeId: string,
  patch: UpdateNodePatch,
  options?: EditorCommandOptions,
) {
  const loc = findNodeLocation(stack, nodeId);
  if (!loc) {
    return fail(`Node "${nodeId}" does not exist.`, [
      {
        code: "NODE_NOT_FOUND",
        severity: "error",
        message: `Node "${nodeId}" does not exist.`,
        entityId: nodeId,
      },
    ]);
  }

  const nextTier = patch.tier ?? loc.node.tier;
  const nextGraphId = patch.graphId ?? loc.node.graphId;

  if ((loc.node.tier <= 2 || nextTier <= 2) && !isUpperTierAllowed(options)) {
    return fail(
      `Upper tier (Tier ${loc.node.tier <= 2 ? loc.node.tier : nextTier}) editing is locked.`,
      [
        {
          code: "UPPER_TIER_LOCKED",
          severity: "error",
          message: "Upper tier (T1-T2) editing is locked.",
          entityId: nodeId,
        },
      ],
    );
  }

  if (patch.label !== undefined && patch.label.trim().length === 0) {
    return fail("Node label cannot be empty.", [
      {
        code: "EMPTY_LABEL",
        severity: "error",
        message: "Node label cannot be empty.",
        entityId: nodeId,
      },
    ]);
  }

  const targetGraphLoc = findGraphLocation(stack, nextGraphId);
  if (!targetGraphLoc) {
    return fail(`Target subgraph "${nextGraphId}" does not exist.`, [
      {
        code: "UNKNOWN_GRAPH_ID",
        severity: "error",
        message: `Target subgraph "${nextGraphId}" does not exist.`,
        entityId: nextGraphId,
      },
    ]);
  }
  if (targetGraphLoc.tier !== nextTier) {
    return fail(
      `Node "${nodeId}" tier ${nextTier} does not match subgraph "${nextGraphId}" tier ${targetGraphLoc.tier}.`,
      [
        {
          code: "NODE_GRAPH_TIER_MISMATCH",
          severity: "error",
          message: `Node "${nodeId}" tier ${nextTier} does not match subgraph "${nextGraphId}" tier ${targetGraphLoc.tier}.`,
          entityId: nodeId,
        },
      ],
    );
  }

  const updatedNode: OntologyNode = {
    ...loc.node,
    label: patch.label !== undefined ? patch.label.trim() : loc.node.label,
    tier: nextTier,
    graphId: nextGraphId,
    kind: patch.kind ?? loc.node.kind,
    uri: patch.uri !== undefined ? patch.uri.trim() || undefined : loc.node.uri,
    description:
      patch.description !== undefined
        ? patch.description.trim() || undefined
        : loc.node.description,
    sourceRef:
      patch.sourceRef !== undefined
        ? patch.sourceRef.trim() || undefined
        : loc.node.sourceRef,
    properties: patch.properties !== undefined ? patch.properties : loc.node.properties,
    constraints:
      patch.constraints !== undefined ? [...patch.constraints] : loc.node.constraints,
  };

  let nextStack = stack;
  const moduleChanged = !sameModuleLocation(loc, targetGraphLoc);
  if (!moduleChanged) {
    nextStack = replaceModuleAt(stack, loc.tier, loc.moduleIndex, {
      ...loc.module,
      nodes: loc.module.nodes.map((n) => (n.id === nodeId ? updatedNode : n)),
    });
  } else {
    nextStack = replaceModuleAt(nextStack, loc.tier, loc.moduleIndex, {
      ...loc.module,
      nodes: loc.module.nodes.filter((n) => n.id !== nodeId),
    });
    const refreshedTarget = findGraphLocation(nextStack, nextGraphId)!;
    nextStack = replaceModuleAt(
      nextStack,
      refreshedTarget.tier,
      refreshedTarget.moduleIndex,
      {
        ...refreshedTarget.module,
        nodes: [...refreshedTarget.module.nodes, updatedNode],
      },
    );

    // Reclassify incident edges between module-local edges and crossLayerLinks.
    const incidentEdges = collectIncidentEdges(nextStack, new Set([nodeId]));
    for (const edge of incidentEdges) {
      nextStack = removeEdgeFromStack(nextStack, edge.id);
      nextStack = placeEdgeByEndpoints(nextStack, edge);
    }
  }

  return finalizeCandidateOnly(nextStack, options, [nodeId], [], []);
}

function executeDeleteNode(
  stack: OntologyStackState,
  nodeId: string,
  policy: DeletePolicy = "cascade",
  options?: EditorCommandOptions,
) {
  const loc = findNodeLocation(stack, nodeId);
  if (!loc) {
    return fail(`Node "${nodeId}" does not exist.`, [
      {
        code: "NODE_NOT_FOUND",
        severity: "error",
        message: `Node "${nodeId}" does not exist.`,
        entityId: nodeId,
      },
    ]);
  }
  if (loc.node.tier <= 2 && !isUpperTierAllowed(options)) {
    return fail(
      `Upper tier (Tier ${loc.node.tier}) editing is locked.`,
      [
        {
          code: "UPPER_TIER_LOCKED",
          severity: "error",
          message: `Upper tier (Tier ${loc.node.tier}) editing is locked.`,
          entityId: nodeId,
        },
      ],
    );
  }

  const removedSet = new Set([nodeId]);
  const incidentEdges = collectIncidentEdges(stack, removedSet);
  if (policy === "reject-if-referenced" && incidentEdges.length > 0) {
    return fail(
      `Cannot delete node "${nodeId}" with ${incidentEdges.length} incident edge(s).`,
      [
        {
          code: "REFERENCED_ENTITY",
          severity: "error",
          message: `Node "${nodeId}" is referenced by ${incidentEdges.length} edge(s).`,
          entityId: nodeId,
        },
      ],
    );
  }

  const nextStack = mapAllModules(stack, ({ module }) => {
    const hasNode = module.nodes.some((n) => n.id === nodeId);
    const hasEdge = module.edges.some(
      (e) => removedSet.has(e.source) || removedSet.has(e.target),
    );
    if (!hasNode && !hasEdge) {
      return module;
    }
    return {
      ...module,
      nodes: hasNode ? module.nodes.filter((n) => n.id !== nodeId) : module.nodes,
      edges: hasEdge
        ? module.edges.filter(
            (e) => !removedSet.has(e.source) && !removedSet.has(e.target),
          )
        : module.edges,
    };
  });

  const filteredCrossLinks = nextStack.crossLayerLinks.filter(
    (e) => !removedSet.has(e.source) && !removedSet.has(e.target),
  );

  return finalizeCandidateOnly(
    withoutRemovedManualOffsets(
      { ...nextStack, crossLayerLinks: filteredCrossLinks },
      removedSet,
    ),
    options,
    [nodeId],
    incidentEdges.map((e) => e.id),
    incidentEdges,
  );
}

function withoutRemovedManualOffsets(
  stack: OntologyStackState,
  removedIds: ReadonlySet<string>,
): OntologyStackState {
  if (!stack.manualOffsets) {
    return stack;
  }
  const kept: [string, NonNullable<OntologyStackState["manualOffsets"]>[string]][] = [];
  let dropped = false;
  for (const [id, offset] of Object.entries(stack.manualOffsets)) {
    if (removedIds.has(id)) {
      dropped = true;
    } else {
      kept.push([id, offset]);
    }
  }
  if (!dropped) {
    return stack;
  }
  const rest = { ...stack };
  delete (rest as { manualOffsets?: unknown }).manualOffsets;
  return kept.length > 0
    ? { ...rest, manualOffsets: Object.fromEntries(kept) }
    : rest;
}

function executeCreateEdge(
  stack: OntologyStackState,
  input: CreateEdgeInput,
  options?: EditorCommandOptions,
) {
  const predicate = input.predicate.trim();
  if (predicate.length === 0) {
    return fail("Edge predicate cannot be empty.", [
      {
        code: "EMPTY_PREDICATE",
        severity: "error",
        message: "Edge predicate cannot be empty.",
      },
    ]);
  }

  const limits = resolveLimits(options?.limits);
  const counts = countStackEntities(stack);
  if (counts.edgeCount + 1 > limits.maxEdges) {
    return fail(
      `Edge count ${counts.edgeCount + 1} exceeds limit ${limits.maxEdges}.`,
      [
        {
          code: "EDGE_LIMIT_EXCEEDED",
          severity: "error",
          message: `Edge count ${counts.edgeCount + 1} exceeds limit ${limits.maxEdges}.`,
          entityId: stack.id,
        },
      ],
    );
  }

  const srcLoc = findNodeLocation(stack, input.source);
  if (!srcLoc) {
    return fail(`Source node "${input.source}" does not exist.`, [
      {
        code: "DANGLING_SOURCE",
        severity: "error",
        message: `Source node "${input.source}" does not exist.`,
        entityId: input.source,
      },
    ]);
  }

  const dstLoc = findNodeLocation(stack, input.target);
  if (!dstLoc) {
    return fail(`Target node "${input.target}" does not exist.`, [
      {
        code: "DANGLING_TARGET",
        severity: "error",
        message: `Target node "${input.target}" does not exist.`,
        entityId: input.target,
      },
    ]);
  }

  const allEdgeIds = collectEdgeIds(stack);
  const requestedId = input.id?.trim();
  if (requestedId && allEdgeIds.has(requestedId)) {
    return fail(`Duplicate edge id: "${requestedId}".`, [
      {
        code: "DUPLICATE_EDGE_ID",
        severity: "error",
        message: `Duplicate edge id: "${requestedId}".`,
        entityId: requestedId,
      },
    ]);
  }

  const edgeId = requestedId
    ? requestedId
    : makeUniqueId(
        slugifyId(`link_${input.source}_${predicate}_${input.target}`, "link"),
        allEdgeIds,
      );

  const newEdge: OntologyEdge = {
    id: edgeId,
    source: input.source,
    target: input.target,
    predicate,
    label: input.label !== undefined ? input.label.trim() || undefined : predicate,
    directed: input.directed ?? true,
    metadata: input.metadata ? { ...input.metadata } : undefined,
  };

  const nextStack = placeEdgeByEndpoints(stack, newEdge);
  return finalizeCandidateOnly(nextStack, options, [], [edgeId], []);
}

function executeUpdateEdge(
  stack: OntologyStackState,
  edgeId: string,
  patch: UpdateEdgePatch,
  options?: EditorCommandOptions,
) {
  const loc = findEdgeLocation(stack, edgeId);
  if (!loc) {
    return fail(`Edge "${edgeId}" does not exist.`, [
      {
        code: "EDGE_NOT_FOUND",
        severity: "error",
        message: `Edge "${edgeId}" does not exist.`,
        entityId: edgeId,
      },
    ]);
  }

  const nextPredicate =
    patch.predicate !== undefined ? patch.predicate.trim() : loc.edge.predicate;
  if (nextPredicate.length === 0) {
    return fail("Edge predicate cannot be empty.", [
      {
        code: "EMPTY_PREDICATE",
        severity: "error",
        message: "Edge predicate cannot be empty.",
        entityId: edgeId,
      },
    ]);
  }

  const nextSource = patch.source ?? loc.edge.source;
  const nextTarget = patch.target ?? loc.edge.target;
  if (!findNodeLocation(stack, nextSource)) {
    return fail(`Source node "${nextSource}" does not exist.`, [
      {
        code: "DANGLING_SOURCE",
        severity: "error",
        message: `Source node "${nextSource}" does not exist.`,
        entityId: edgeId,
      },
    ]);
  }
  if (!findNodeLocation(stack, nextTarget)) {
    return fail(`Target node "${nextTarget}" does not exist.`, [
      {
        code: "DANGLING_TARGET",
        severity: "error",
        message: `Target node "${nextTarget}" does not exist.`,
        entityId: edgeId,
      },
    ]);
  }

  const updatedEdge: OntologyEdge = {
    ...loc.edge,
    source: nextSource,
    target: nextTarget,
    predicate: nextPredicate,
    label:
      patch.label !== undefined ? patch.label.trim() || undefined : loc.edge.label,
    directed: patch.directed ?? loc.edge.directed,
    metadata: patch.metadata !== undefined ? { ...patch.metadata } : loc.edge.metadata,
  };

  const stripped = removeEdgeFromStack(stack, edgeId);
  const nextStack = placeEdgeByEndpoints(stripped, updatedEdge);
  return finalizeCandidateOnly(nextStack, options, [], [edgeId], []);
}

function executeDeleteEdge(
  stack: OntologyStackState,
  edgeId: string,
  options?: EditorCommandOptions,
) {
  const loc = findEdgeLocation(stack, edgeId);
  if (!loc) {
    return fail(`Edge "${edgeId}" does not exist.`, [
      {
        code: "EDGE_NOT_FOUND",
        severity: "error",
        message: `Edge "${edgeId}" does not exist.`,
        entityId: edgeId,
      },
    ]);
  }
  const nextStack = removeEdgeFromStack(stack, edgeId);
  return finalizeCandidateOnly(nextStack, options, [], [edgeId], [loc.edge]);
}

function executeCreateSubgraph(
  stack: OntologyStackState,
  input: CreateSubgraphInput,
  options?: EditorCommandOptions,
) {
  const trimmedLabel = input.label.trim();
  if (trimmedLabel.length === 0) {
    return fail("Subgraph label cannot be empty.", [
      { code: "EMPTY_LABEL", severity: "error", message: "Subgraph label cannot be empty." },
    ]);
  }
  if (input.tier <= 2 && !isUpperTierAllowed(options)) {
    return fail(`Upper tier (Tier ${input.tier}) editing is locked.`, [
      {
        code: "UPPER_TIER_LOCKED",
        severity: "error",
        message: `Upper tier (Tier ${input.tier}) editing is locked.`,
      },
    ]);
  }

  const existingGraphIds = collectGraphIds(stack);
  const requestedId = input.id?.trim();
  if (requestedId && existingGraphIds.has(requestedId)) {
    return fail(`Duplicate subgraph id: "${requestedId}".`, [
      {
        code: "UNKNOWN_GRAPH_ID",
        severity: "error",
        message: `Duplicate subgraph id: "${requestedId}".`,
        entityId: requestedId,
      },
    ]);
  }

  const graphId = requestedId
    ? requestedId
    : makeUniqueId(slugifyId(trimmedLabel, `t${input.tier}-graph`), existingGraphIds);

  const descriptor: SubgraphDescriptor = {
    id: graphId,
    label: trimmedLabel,
    tier: input.tier,
    domain: input.domain?.trim() || undefined,
    colorToken: input.colorToken?.trim() || `tier-${input.tier}`,
    description: input.description?.trim() || undefined,
  };

  if (input.tier === 1) {
    return finalizeCandidateOnly(
      {
        ...stack,
        tier1Foundation: {
          ...stack.tier1Foundation,
          graphs: [...stack.tier1Foundation.graphs, descriptor],
        },
      },
      options,
      [],
      [],
      [],
    );
  }

  if (input.moduleId) {
    const targetModLoc = listAllModules(stack).find(
      (loc) => loc.tier === input.tier && loc.module.id === input.moduleId,
    );
    if (!targetModLoc) {
      return fail(`Module "${input.moduleId}" not found in Tier ${input.tier}.`, [
        {
          code: "MODULE_NOT_FOUND",
          severity: "error",
          message: `Module "${input.moduleId}" not found in Tier ${input.tier}.`,
          entityId: input.moduleId,
        },
      ]);
    }
    const nextStack = replaceModuleAt(
      stack,
      targetModLoc.tier,
      targetModLoc.moduleIndex,
      {
        ...targetModLoc.module,
        graphs: [...targetModLoc.module.graphs, descriptor],
      },
    );
    return finalizeCandidateOnly(nextStack, options, [], [], []);
  }

  const newModule: OntologyLayerModule = {
    id: graphId,
    name: trimmedLabel,
    tier: input.tier,
    description: descriptor.description,
    graphs: [descriptor],
    nodes: [],
    edges: [],
  };

  const nextStack: OntologyStackState =
    input.tier === 2
      ? { ...stack, tier2Middle: [...stack.tier2Middle, newModule] }
      : input.tier === 3
        ? { ...stack, tier3Domains: [...stack.tier3Domains, newModule] }
        : { ...stack, tier4Graphs: [...stack.tier4Graphs, newModule] };

  return finalizeCandidateOnly(nextStack, options, [], [], []);
}

function executeUpdateSubgraph(
  stack: OntologyStackState,
  graphId: string,
  patch: UpdateSubgraphPatch,
  options?: EditorCommandOptions,
) {
  const loc = findGraphLocation(stack, graphId);
  if (!loc) {
    return fail(`Subgraph "${graphId}" does not exist.`, [
      {
        code: "GRAPH_NOT_FOUND",
        severity: "error",
        message: `Subgraph "${graphId}" does not exist.`,
        entityId: graphId,
      },
    ]);
  }
  if (loc.tier <= 2 && !isUpperTierAllowed(options)) {
    return fail(`Upper tier (Tier ${loc.tier}) editing is locked.`, [
      {
        code: "UPPER_TIER_LOCKED",
        severity: "error",
        message: `Upper tier (Tier ${loc.tier}) editing is locked.`,
        entityId: graphId,
      },
    ]);
  }
  if (patch.label !== undefined && patch.label.trim().length === 0) {
    return fail("Subgraph label cannot be empty.", [
      {
        code: "EMPTY_LABEL",
        severity: "error",
        message: "Subgraph label cannot be empty.",
        entityId: graphId,
      },
    ]);
  }

  const updatedGraph: SubgraphDescriptor = {
    ...loc.graph,
    label: patch.label !== undefined ? patch.label.trim() : loc.graph.label,
    domain:
      patch.domain !== undefined
        ? patch.domain.trim() || undefined
        : loc.graph.domain,
    colorToken:
      patch.colorToken !== undefined
        ? patch.colorToken.trim() || undefined
        : loc.graph.colorToken,
    description:
      patch.description !== undefined
        ? patch.description.trim() || undefined
        : loc.graph.description,
  };

  const nextModule: OntologyLayerModule = {
    ...loc.module,
    name:
      loc.module.graphs.length === 1 && patch.label !== undefined
        ? updatedGraph.label
        : loc.module.name,
    graphs: loc.module.graphs.map((g) => (g.id === graphId ? updatedGraph : g)),
  };

  return finalizeCandidateOnly(
    replaceModuleAt(stack, loc.tier, loc.moduleIndex, nextModule),
    options,
    [],
    [],
    [],
  );
}

function executeDeleteSubgraph(
  stack: OntologyStackState,
  graphId: string,
  policy: DeletePolicy = "cascade",
  options?: EditorCommandOptions,
) {
  const loc = findGraphLocation(stack, graphId);
  if (!loc) {
    return fail(`Subgraph "${graphId}" does not exist.`, [
      {
        code: "GRAPH_NOT_FOUND",
        severity: "error",
        message: `Subgraph "${graphId}" does not exist.`,
        entityId: graphId,
      },
    ]);
  }
  if (loc.tier <= 2 && !isUpperTierAllowed(options)) {
    return fail(`Upper tier (Tier ${loc.tier}) editing is locked.`, [
      {
        code: "UPPER_TIER_LOCKED",
        severity: "error",
        message: `Upper tier (Tier ${loc.tier}) editing is locked.`,
        entityId: graphId,
      },
    ]);
  }
  if (loc.tier === 1 && stack.tier1Foundation.graphs.length <= 1) {
    return fail("Cannot delete the last Tier 1 foundation subgraph.", [
      {
        code: "REFERENCED_ENTITY",
        severity: "error",
        message: "Cannot delete the last Tier 1 foundation subgraph.",
        entityId: graphId,
      },
    ]);
  }

  const removedNodeIds = loc.module.nodes
    .filter((n) => n.graphId === graphId)
    .map((n) => n.id);
  const removedSet = new Set(removedNodeIds);
  const incidentEdges = collectIncidentEdges(stack, removedSet);

  if (
    policy === "reject-if-referenced" &&
    (removedNodeIds.length > 0 || incidentEdges.length > 0)
  ) {
    return fail(
      `Subgraph "${graphId}" contains ${removedNodeIds.length} node(s) and ${incidentEdges.length} incident edge(s).`,
      [
        {
          code: "REFERENCED_ENTITY",
          severity: "error",
          message: `Subgraph "${graphId}" is non-empty or referenced.`,
          entityId: graphId,
        },
      ],
    );
  }

  let nextStack = mapAllModules(stack, ({ module }) => ({
    ...module,
    nodes: module.nodes.filter((n) => !removedSet.has(n.id)),
    edges: module.edges.filter(
      (e) => !removedSet.has(e.source) && !removedSet.has(e.target),
    ),
  }));

  nextStack = {
    ...nextStack,
    crossLayerLinks: nextStack.crossLayerLinks.filter(
      (e) => !removedSet.has(e.source) && !removedSet.has(e.target),
    ),
  };

  if (loc.tier >= 2 && loc.module.graphs.length <= 1) {
    if (loc.tier === 2) {
      nextStack = {
        ...nextStack,
        tier2Middle: nextStack.tier2Middle.filter((m) => m.id !== loc.module.id),
      };
    } else if (loc.tier === 3) {
      nextStack = {
        ...nextStack,
        tier3Domains: nextStack.tier3Domains.filter((m) => m.id !== loc.module.id),
      };
    } else {
      nextStack = {
        ...nextStack,
        tier4Graphs: nextStack.tier4Graphs.filter((m) => m.id !== loc.module.id),
      };
    }
  } else {
    const refreshed = findGraphLocation(nextStack, graphId);
    if (refreshed) {
      nextStack = replaceModuleAt(
        nextStack,
        refreshed.tier,
        refreshed.moduleIndex,
        {
          ...refreshed.module,
          graphs: refreshed.module.graphs.filter((g) => g.id !== graphId),
        },
      );
    }
  }

  return finalizeCandidateOnly(
    withoutRemovedManualOffsets(nextStack, removedSet),
    options,
    removedNodeIds,
    incidentEdges.map((e) => e.id),
    incidentEdges,
  );
}

function executeCandidateOp(
  stack: OntologyStackState,
  op: EditorOp,
  options?: EditorCommandOptions,
) {
  switch (op.type) {
    case "create-node":
      return executeCreateNode(stack, op.input, options);
    case "update-node":
      return executeUpdateNode(stack, op.nodeId, op.patch, options);
    case "delete-node":
      return executeDeleteNode(stack, op.nodeId, op.policy, options);
    case "create-edge":
      return executeCreateEdge(stack, op.input, options);
    case "update-edge":
      return executeUpdateEdge(stack, op.edgeId, op.patch, options);
    case "delete-edge":
      return executeDeleteEdge(stack, op.edgeId, options);
    case "set-node-property": {
      const key = op.key.trim();
      if (key.length === 0) {
        return fail("Property key cannot be empty.", [
          { code: "EMPTY_LABEL", severity: "error", message: "Property key cannot be empty." },
        ]);
      }
      const loc = findNodeLocation(stack, op.nodeId);
      if (!loc) {
        return fail(`Node "${op.nodeId}" does not exist.`, [
          {
            code: "NODE_NOT_FOUND",
            severity: "error",
            message: `Node "${op.nodeId}" does not exist.`,
            entityId: op.nodeId,
          },
        ]);
      }
      return executeUpdateNode(
        stack,
        op.nodeId,
        { properties: { ...(loc.node.properties ?? {}), [key]: op.value } },
        options,
      );
    }
    case "remove-node-property": {
      const loc = findNodeLocation(stack, op.nodeId);
      if (!loc) {
        return fail(`Node "${op.nodeId}" does not exist.`, [
          {
            code: "NODE_NOT_FOUND",
            severity: "error",
            message: `Node "${op.nodeId}" does not exist.`,
            entityId: op.nodeId,
          },
        ]);
      }
      const nextProps: Record<string, NodePropertyValue> = {
        ...(loc.node.properties ?? {}),
      };
      delete nextProps[op.key];
      return executeUpdateNode(stack, op.nodeId, { properties: nextProps }, options);
    }
    case "set-node-constraints":
      return executeUpdateNode(
        stack,
        op.nodeId,
        { constraints: op.constraints },
        options,
      );
    case "set-edge-metadata": {
      const key = op.key.trim();
      if (key.length === 0) {
        return fail("Metadata key cannot be empty.", [
          { code: "EMPTY_LABEL", severity: "error", message: "Metadata key cannot be empty." },
        ]);
      }
      const loc = findEdgeLocation(stack, op.edgeId);
      if (!loc) {
        return fail(`Edge "${op.edgeId}" does not exist.`, [
          {
            code: "EDGE_NOT_FOUND",
            severity: "error",
            message: `Edge "${op.edgeId}" does not exist.`,
            entityId: op.edgeId,
          },
        ]);
      }
      return executeUpdateEdge(
        stack,
        op.edgeId,
        { metadata: { ...(loc.edge.metadata ?? {}), [key]: op.value } },
        options,
      );
    }
    case "remove-edge-metadata": {
      const loc = findEdgeLocation(stack, op.edgeId);
      if (!loc) {
        return fail(`Edge "${op.edgeId}" does not exist.`, [
          {
            code: "EDGE_NOT_FOUND",
            severity: "error",
            message: `Edge "${op.edgeId}" does not exist.`,
            entityId: op.edgeId,
          },
        ]);
      }
      const nextMeta: Record<string, EdgeMetadataValue> = {
        ...(loc.edge.metadata ?? {}),
      };
      delete nextMeta[op.key];
      return executeUpdateEdge(stack, op.edgeId, { metadata: nextMeta }, options);
    }
    case "update-stack-meta": {
      const nextTitle =
        op.patch.title !== undefined ? op.patch.title.trim() : stack.title;
      const nextId = op.patch.id !== undefined ? op.patch.id.trim() : stack.id;
      if (nextTitle.length === 0 || nextId.length === 0) {
        return fail("Stack id and title cannot be empty.", [
          {
            code: "EMPTY_LABEL",
            severity: "error",
            message: "Stack id and title cannot be empty.",
            entityId: stack.id,
          },
        ]);
      }
      return finalizeCandidateOnly(
        { ...stack, id: nextId, title: nextTitle },
        options,
        [],
        [],
        [],
      );
    }
    case "update-module-meta": {
      if (op.tier <= 2 && !isUpperTierAllowed(options)) {
        return fail(`Upper tier (Tier ${op.tier}) editing is locked.`, [
          {
            code: "UPPER_TIER_LOCKED",
            severity: "error",
            message: `Upper tier (Tier ${op.tier}) editing is locked.`,
            entityId: op.moduleId,
          },
        ]);
      }
      const target = listAllModules(stack).find(
        (loc) => loc.tier === op.tier && loc.module.id === op.moduleId,
      );
      if (!target) {
        return fail(`Module "${op.moduleId}" not found in Tier ${op.tier}.`, [
          {
            code: "MODULE_NOT_FOUND",
            severity: "error",
            message: `Module "${op.moduleId}" not found in Tier ${op.tier}.`,
            entityId: op.moduleId,
          },
        ]);
      }
      if (op.patch.name !== undefined && op.patch.name.trim().length === 0) {
        return fail("Module name cannot be empty.", [
          {
            code: "EMPTY_LABEL",
            severity: "error",
            message: "Module name cannot be empty.",
            entityId: op.moduleId,
          },
        ]);
      }
      const nextModule: OntologyLayerModule = {
        ...target.module,
        name:
          op.patch.name !== undefined ? op.patch.name.trim() : target.module.name,
        description:
          op.patch.description !== undefined
            ? op.patch.description.trim() || undefined
            : target.module.description,
      };
      return finalizeCandidateOnly(
        replaceModuleAt(stack, target.tier, target.moduleIndex, nextModule),
        options,
        [],
        [],
        [],
      );
    }
    case "create-subgraph":
      return executeCreateSubgraph(stack, op.input, options);
    case "update-subgraph":
      return executeUpdateSubgraph(stack, op.graphId, op.patch, options);
    case "delete-subgraph":
      return executeDeleteSubgraph(stack, op.graphId, op.policy, options);
  }
}

/** Creates a node in any tier (1..4) and optionally wires an rdf:type link. */
export function createNode(
  stack: OntologyStackState,
  input: CreateNodeInput,
  options?: EditorCommandOptions,
): EditorMutationResult {
  const step = executeCreateNode(stack, input, options);
  if (!step.ok) return step;
  return finalizeStackMutation(
    step.stack,
    options,
    step.affectedNodeIds,
    step.affectedEdgeIds,
    step.removedEdges,
  );
}

/** Updates node fields, properties, constraints, or migrates tier/subgraph with edge reclassification. */
export function updateNode(
  stack: OntologyStackState,
  nodeId: string,
  patch: UpdateNodePatch,
  options?: EditorCommandOptions,
): EditorMutationResult {
  const step = executeUpdateNode(stack, nodeId, patch, options);
  if (!step.ok) return step;
  return finalizeStackMutation(
    step.stack,
    options,
    step.affectedNodeIds,
    step.affectedEdgeIds,
    step.removedEdges,
  );
}

/** Deletes a node with cascade edge cleanup or strict reference rejection. */
export function deleteNode(
  stack: OntologyStackState,
  nodeId: string,
  policy: DeletePolicy = "cascade",
  options?: EditorCommandOptions,
): EditorMutationResult {
  const step = executeDeleteNode(stack, nodeId, policy, options);
  if (!step.ok) return step;
  return finalizeStackMutation(
    step.stack,
    options,
    step.affectedNodeIds,
    step.affectedEdgeIds,
    step.removedEdges,
  );
}

/** Creates a directed or undirected edge with optional metadata, placed in owning module or crossLayerLinks. */
export function createEdge(
  stack: OntologyStackState,
  input: CreateEdgeInput,
  options?: EditorCommandOptions,
): EditorMutationResult {
  const step = executeCreateEdge(stack, input, options);
  if (!step.ok) return step;
  return finalizeStackMutation(
    step.stack,
    options,
    step.affectedNodeIds,
    step.affectedEdgeIds,
    step.removedEdges,
  );
}

/** Updates edge predicate, label, direction, endpoints, or metadata, reclassifying module ownership. */
export function updateEdge(
  stack: OntologyStackState,
  edgeId: string,
  patch: UpdateEdgePatch,
  options?: EditorCommandOptions,
): EditorMutationResult {
  const step = executeUpdateEdge(stack, edgeId, patch, options);
  if (!step.ok) return step;
  return finalizeStackMutation(
    step.stack,
    options,
    step.affectedNodeIds,
    step.affectedEdgeIds,
    step.removedEdges,
  );
}

/** Deletes an edge by ID from its owning module or crossLayerLinks. */
export function deleteEdge(
  stack: OntologyStackState,
  edgeId: string,
  options?: EditorCommandOptions,
): EditorMutationResult {
  const step = executeDeleteEdge(stack, edgeId, options);
  if (!step.ok) return step;
  return finalizeStackMutation(
    step.stack,
    options,
    step.affectedNodeIds,
    step.affectedEdgeIds,
    step.removedEdges,
  );
}

/** Upserts a single property key on an existing node. */
export function setNodeProperty(
  stack: OntologyStackState,
  nodeId: string,
  key: string,
  value: NodePropertyValue,
  options?: EditorCommandOptions,
): EditorMutationResult {
  return applyEditorOp(stack, { type: "set-node-property", nodeId, key, value }, options);
}

/** Removes a property key from an existing node. */
export function removeNodeProperty(
  stack: OntologyStackState,
  nodeId: string,
  key: string,
  options?: EditorCommandOptions,
): EditorMutationResult {
  return applyEditorOp(stack, { type: "remove-node-property", nodeId, key }, options);
}

/** Replaces the SHACL/constraint string list on an existing node. */
export function setNodeConstraints(
  stack: OntologyStackState,
  nodeId: string,
  constraints: readonly string[],
  options?: EditorCommandOptions,
): EditorMutationResult {
  return applyEditorOp(
    stack,
    { type: "set-node-constraints", nodeId, constraints },
    options,
  );
}

/** Upserts a metadata key on an existing edge. */
export function setEdgeMetadata(
  stack: OntologyStackState,
  edgeId: string,
  key: string,
  value: EdgeMetadataValue,
  options?: EditorCommandOptions,
): EditorMutationResult {
  return applyEditorOp(stack, { type: "set-edge-metadata", edgeId, key, value }, options);
}

/** Removes a metadata key from an existing edge. */
export function removeEdgeMetadata(
  stack: OntologyStackState,
  edgeId: string,
  key: string,
  options?: EditorCommandOptions,
): EditorMutationResult {
  return applyEditorOp(stack, { type: "remove-edge-metadata", edgeId, key }, options);
}

/** Updates stack-level id and/or title. */
export function updateStackMeta(
  stack: OntologyStackState,
  patch: UpdateStackMetaPatch,
  options?: EditorCommandOptions,
): EditorMutationResult {
  return applyEditorOp(stack, { type: "update-stack-meta", patch }, options);
}

/** Updates a tier module's name and/or description. */
export function updateModuleMeta(
  stack: OntologyStackState,
  tier: OntologyTier,
  moduleId: string,
  patch: UpdateModuleMetaPatch,
  options?: EditorCommandOptions,
): EditorMutationResult {
  return applyEditorOp(
    stack,
    { type: "update-module-meta", tier, moduleId, patch },
    options,
  );
}

/** Creates a subgraph in any tier (1..4). */
export function createSubgraph(
  stack: OntologyStackState,
  input: CreateSubgraphInput,
  options?: EditorCommandOptions,
): EditorMutationResult {
  return applyEditorOp(stack, { type: "create-subgraph", input }, options);
}

/** Updates subgraph descriptor metadata. */
export function updateSubgraph(
  stack: OntologyStackState,
  graphId: string,
  patch: UpdateSubgraphPatch,
  options?: EditorCommandOptions,
): EditorMutationResult {
  return applyEditorOp(stack, { type: "update-subgraph", graphId, patch }, options);
}

/** Deletes a subgraph with cascade node/edge cleanup or strict reference rejection. */
export function deleteSubgraph(
  stack: OntologyStackState,
  graphId: string,
  policy: DeletePolicy = "cascade",
  options?: EditorCommandOptions,
): EditorMutationResult {
  return applyEditorOp(stack, { type: "delete-subgraph", graphId, policy }, options);
}

/** Applies a single EditorOp and validates the resulting composed scene document. */
export function applyEditorOp(
  stack: OntologyStackState,
  op: EditorOp,
  options?: EditorCommandOptions,
): EditorMutationResult {
  const step = executeCandidateOp(stack, op, options);
  if (!step.ok) {
    return step;
  }
  return finalizeStackMutation(
    step.stack,
    options,
    step.affectedNodeIds,
    step.affectedEdgeIds,
    step.removedEdges,
  );
}

/** Executes multiple EditorOps atomically; rolls back completely if any op or final validation fails. */
export function applyTransaction(
  stack: OntologyStackState,
  ops: readonly EditorOp[],
  options?: EditorCommandOptions,
): EditorMutationResult {
  let candidate = stack;
  const affectedNodeSet = new Set<string>();
  const affectedEdgeSet = new Set<string>();
  const removedEdges: OntologyEdge[] = [];

  for (const op of ops) {
    const step = executeCandidateOp(candidate, op, options);
    if (!step.ok) {
      return step;
    }
    candidate = step.stack;
    for (const id of step.affectedNodeIds) affectedNodeSet.add(id);
    for (const id of step.affectedEdgeIds) affectedEdgeSet.add(id);
    for (const edge of step.removedEdges) removedEdges.push(edge);
  }

  return finalizeStackMutation(
    candidate,
    options,
    Array.from(affectedNodeSet),
    Array.from(affectedEdgeSet),
    removedEdges,
  );
}
