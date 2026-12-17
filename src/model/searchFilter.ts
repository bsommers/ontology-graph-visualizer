import type {
  OntologyEdge,
  OntologyNode,
  OntologySceneDocument,
  OntologyTier,
} from "./ontologyGraph";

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

/**
 * Literal, case-insensitive substring test; `needle` must already be lowercase.
 * Only runtime strings are candidates, so loaded data of any other JSON type never throws.
 */
function matchesQuery(values: readonly unknown[], needle: string): boolean {
  return values.some((value) => typeof value === "string" && value.toLowerCase().includes(needle));
}

/** A label is usable only when it is a non-empty string. */
function labelOr(label: unknown, fallback: string): string {
  return typeof label === "string" && label !== "" ? label : fallback;
}

function toNodeTarget(node: OntologyNode): SearchJumpTarget {
  return {
    kind: "node",
    id: node.id,
    nodeId: node.id,
    tier: node.tier,
    revealTiers: [node.tier],
    label: labelOr(node.label, node.id),
  };
}

function toEdgeTarget(
  edge: OntologyEdge,
  sourceTier: OntologyTier,
  targetTier: OntologyTier,
): SearchJumpTarget {
  return {
    kind: "edge",
    id: edge.id,
    nodeId: edge.source,
    tier: sourceTier,
    revealTiers: sourceTier === targetTier ? [sourceTier] : [sourceTier, targetTier],
    label: labelOr(edge.label, edge.predicate),
  };
}

export const MAX_VISIBLE_SEARCH_MATCHES = 50;

/** Identity of a result row: a node and an edge may share an id, so the kind is part of the key. */
export function searchTargetKey(target: SearchJumpTarget): string {
  return `${target.kind}:${target.id}`;
}

/** Index of the active entity in `targets`, or -1 when there is none or it left the results. */
export function findActiveIndex(
  targets: readonly SearchJumpTarget[],
  activeKey: string | null,
): number {
  if (activeKey === null) {
    return -1;
  }
  return targets.findIndex((target) => searchTargetKey(target) === activeKey);
}

/** Moves the active match by one, wrapping at both ends; -1 when there is none. */
export function stepMatchIndex(current: number, total: number, delta: 1 | -1): number {
  if (total === 0) {
    return -1;
  }
  if (current < 0) {
    return delta === 1 ? 0 : total - 1;
  }
  return (current + delta + total) % total;
}

/** First row of the visible window, chosen so the active match stays inside it. */
export function getMatchWindowStart(activeIndex: number, total: number): number {
  const lastStart = Math.max(0, total - MAX_VISIBLE_SEARCH_MATCHES);
  return Math.min(lastStart, Math.max(0, activeIndex - (MAX_VISIBLE_SEARCH_MATCHES - 1)));
}

/** Sorted unique edge predicates (code-unit order). */
export function extractDistinctPredicates(doc: OntologySceneDocument): readonly string[] {
  return Array.from(new Set(doc.edges.map((edge) => edge.predicate))).sort();
}

/**
 * Pure search over a scene document; an inactive filter matches nothing.
 * Node rows need no predicate filter. Edge rows need a query or a predicate.
 * A tier-only filter lights the edges that lie wholly inside that tier.
 */
export function filterSceneEntities(
  doc: OntologySceneDocument,
  filter: SceneSearchFilter,
): SceneSearchResult {
  const matchedNodeIds: string[] = [];
  const matchedEdgeIds: string[] = [];
  const highlightNodeIds = new Set<string>();
  const highlightEdgeIds: string[] = [];
  const jumpTargets: SearchJumpTarget[] = [];

  if (isSearchFilterActive(filter)) {
    const { tier, predicate } = filter;
    const needle = filter.query.trim().toLowerCase();
    const inTier = (candidate: OntologyTier) => tier === "all" || candidate === tier;
    const listsEdges = needle !== "" || predicate !== "all";
    const nodeById = new Map<string, OntologyNode>();

    for (const node of doc.nodes) {
      nodeById.set(node.id, node);
      if (
        predicate === "all" &&
        inTier(node.tier) &&
        matchesQuery([node.label, node.id, node.uri, node.graphId, node.kind], needle)
      ) {
        matchedNodeIds.push(node.id);
        highlightNodeIds.add(node.id);
        jumpTargets.push(toNodeTarget(node));
      }
    }

    for (const edge of doc.edges) {
      const source = nodeById.get(edge.source);
      const target = nodeById.get(edge.target);
      if (!source || !target) {
        continue;
      }
      if (!listsEdges) {
        if (inTier(source.tier) && inTier(target.tier)) {
          highlightEdgeIds.push(edge.id);
        }
        continue;
      }
      if (
        (predicate !== "all" && edge.predicate !== predicate) ||
        (!inTier(source.tier) && !inTier(target.tier)) ||
        !matchesQuery([edge.predicate, edge.label, edge.id, edge.source, edge.target], needle)
      ) {
        continue;
      }
      matchedEdgeIds.push(edge.id);
      highlightEdgeIds.push(edge.id);
      highlightNodeIds.add(edge.source);
      highlightNodeIds.add(edge.target);
      jumpTargets.push(toEdgeTarget(edge, source.tier, target.tier));
    }
  }

  return {
    matchedNodeIds,
    matchedEdgeIds,
    highlightNodeIds: Array.from(highlightNodeIds),
    highlightEdgeIds,
    jumpTargets,
  };
}
