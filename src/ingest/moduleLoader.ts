import type {
  OntologyEdge,
  OntologyNode,
  OntologySceneDocument,
  OntologyTier,
  SubgraphDescriptor,
} from "../model/ontologyGraph";
import type { OntologyLayerModule } from "../model/stackComposer";
import {
  DEFAULT_INGEST_LIMITS,
  parseJsonIr,
  type IngestLimits,
  type ParseResult,
} from "./loader";
import { parseTurtleSubset } from "./turtleLoader";

export interface ParsedModuleBundle {
  readonly module: OntologyLayerModule;
  readonly externalLinks: readonly OntologyEdge[];
}

export interface ParseOntologyModuleOptions {
  readonly format?: "auto" | "json-ir" | "turtle-ttl";
  readonly moduleId?: string;
  readonly moduleName?: string;
  readonly limits?: Partial<IngestLimits>;
}

function slugifyModuleId(value: string, fallback: string): string {
  const cleaned = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned.length > 0 ? cleaned : fallback;
}

function splitModuleAndExternalLinks(
  doc: OntologySceneDocument,
  targetTier: OntologyTier,
  options?: ParseOntologyModuleOptions,
): ParsedModuleBundle {
  // Stub nodes are upper/external targets referenced only by object position (e.g. cco:Facility, bfo:Entity)
  // that have no properties, constraints, description, or outgoing triples of their own.
  const outgoingCount = new Map<string, number>();
  for (const edge of doc.edges) {
    outgoingCount.set(edge.source, (outgoingCount.get(edge.source) ?? 0) + 1);
  }

  const externalNodeIds = new Set<string>();
  for (const node of doc.nodes) {
    const hasOutgoing = (outgoingCount.get(node.id) ?? 0) > 0;
    const hasProps =
      node.properties !== undefined && Object.keys(node.properties).length > 0;
    const hasMeta =
      Boolean(node.description) ||
      Boolean(node.constraints && node.constraints.length > 0);
    if (node.tier !== targetTier && node.tier < targetTier && !hasOutgoing && !hasProps && !hasMeta) {
      externalNodeIds.add(node.id);
    }
  }

  const ownedNodes: OntologyNode[] = [];
  const ownedNodeIds = new Set<string>();
  for (const node of doc.nodes) {
    if (externalNodeIds.has(node.id)) {
      continue;
    }
    ownedNodeIds.add(node.id);
    ownedNodes.push({
      ...node,
      tier: targetTier,
    });
  }

  const usedGraphIds = new Set(ownedNodes.map((n) => n.graphId));
  const fallbackId = slugifyModuleId(
    options?.moduleId ?? options?.moduleName ?? doc.id,
    `tier${targetTier}-module`,
  );
  const filteredGraphs: SubgraphDescriptor[] = doc.graphs
    .filter((g) => usedGraphIds.has(g.id))
    .map((g) => ({
      ...g,
      tier: targetTier,
    }));

  if (filteredGraphs.length === 0) {
    filteredGraphs.push({
      id: fallbackId,
      label: options?.moduleName?.trim() || doc.title || fallbackId,
      tier: targetTier,
    });
  }

  const primaryGraphId = filteredGraphs[0].id;
  const graphIdSet = new Set(filteredGraphs.map((g) => g.id));
  const finalNodes = ownedNodes.map((n) => ({
    ...n,
    graphId: graphIdSet.has(n.graphId) ? n.graphId : primaryGraphId,
  }));

  const internalEdges: OntologyEdge[] = [];
  const externalLinks: OntologyEdge[] = [];
  for (const edge of doc.edges) {
    if (ownedNodeIds.has(edge.source) && ownedNodeIds.has(edge.target)) {
      internalEdges.push(edge);
    } else {
      externalLinks.push(edge);
    }
  }

  const moduleId = options?.moduleId?.trim() || primaryGraphId;
  const moduleName =
    options?.moduleName?.trim() ||
    (doc.title !== "Turtle Ontology Graph" ? doc.title : undefined) ||
    filteredGraphs[0].label;

  return {
    module: {
      id: moduleId,
      name: moduleName,
      tier: targetTier,
      graphs: filteredGraphs,
      nodes: finalNodes,
      edges: internalEdges,
    },
    externalLinks,
  };
}

/** Parses any JSON-IR or Turtle (.ttl) ontology payload into a composable OntologyLayerModule for targetTier. */
export function parseOntologyModule(
  raw: string,
  targetTier: OntologyTier,
  options?: ParseOntologyModuleOptions,
): ParseResult<ParsedModuleBundle> {
  if (typeof raw !== "string") {
    return { ok: false, error: "Ontology module payload must be a string.", issues: [] };
  }

  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return { ok: false, error: "Ontology module payload is empty.", issues: [] };
  }

  const format =
    options?.format && options.format !== "auto"
      ? options.format
      : trimmed.startsWith("{")
        ? "json-ir"
        : "turtle-ttl";

  const limits = {
    maxNodes: options?.limits?.maxNodes ?? DEFAULT_INGEST_LIMITS.maxNodes,
    maxEdges: options?.limits?.maxEdges ?? DEFAULT_INGEST_LIMITS.maxEdges,
    maxPayloadBytes:
      options?.limits?.maxPayloadBytes ?? DEFAULT_INGEST_LIMITS.maxPayloadBytes,
  };

  if (format === "json-ir") {
    const parsed = parseJsonIr(raw, limits);
    if (!parsed.ok) {
      return parsed;
    }
    return {
      ok: true,
      value: splitModuleAndExternalLinks(parsed.value, targetTier, options),
    };
  }

  const parsedTtl = parseTurtleSubset(raw, limits);
  if (!parsedTtl.ok) {
    return parsedTtl;
  }
  return {
    ok: true,
    value: splitModuleAndExternalLinks(parsedTtl.value, targetTier, options),
  };
}
