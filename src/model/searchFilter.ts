import type { OntologyNode, OntologySceneDocument, OntologyTier } from "./ontologyGraph";

export interface SceneSearchFilter {
  readonly query: string;
  readonly tier: OntologyTier | "all";
  /** "all" means no predicate filter. */
  readonly predicate: string;
}

export interface SearchJumpTarget {
  readonly kind: "node" | "edge";
  readonly id: string;
  readonly nodeId: string;
  readonly tier: OntologyTier;
  readonly revealTiers: readonly OntologyTier[];
  readonly label: string;
}

export interface SceneSearchResult {
  readonly matchedNodeIds: readonly string[];
  readonly matchedEdgeIds: readonly string[];
  readonly highlightNodeIds: readonly string[];
  readonly highlightEdgeIds: readonly string[];
  readonly jumpTargets: readonly SearchJumpTarget[];
}

export const DEFAULT_SEARCH_FILTER: SceneSearchFilter = {
  query: "",
  tier: "all",
  predicate: "all",
};

/** True when the query or either select narrows the scene. */
export function isSearchFilterActive(filter: SceneSearchFilter): boolean {
  return filter.query.trim().length > 0 || filter.tier !== "all" || filter.predicate !== "all";
}

/** Literal, case-insensitive substring test; `needle` must already be lowercase. */
function matchesQuery(values: readonly (string | undefined)[], needle: string): boolean {
  return values.some((value) => value !== undefined && value.toLowerCase().includes(needle));
}

function toNodeTarget(node: OntologyNode): SearchJumpTarget {
  return {
    kind: "node",
    id: node.id,
    nodeId: node.id,
    tier: node.tier,
    revealTiers: [node.tier],
    label: node.label || node.id,
  };
}

/** Pure search over a scene document; an inactive filter matches nothing. */
export function filterSceneEntities(
  doc: OntologySceneDocument,
  filter: SceneSearchFilter,
): SceneSearchResult {
  const nodes: OntologyNode[] = [];
  if (isSearchFilterActive(filter)) {
    const needle = filter.query.trim().toLowerCase();
    for (const node of doc.nodes) {
      if (matchesQuery([node.label, node.id, node.uri, node.graphId, node.kind], needle)) {
        nodes.push(node);
      }
    }
  }
  const matchedNodeIds = nodes.map((node) => node.id);
  return {
    matchedNodeIds,
    matchedEdgeIds: [],
    highlightNodeIds: matchedNodeIds,
    highlightEdgeIds: [],
    jumpTargets: nodes.map(toNodeTarget),
  };
}
