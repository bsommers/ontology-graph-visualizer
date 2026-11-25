import type {
  OntologyEdge,
  OntologyNode,
  OntologySceneDocument,
  SubgraphDescriptor,
} from "../model/ontologyGraph";
import { parseJsonIr, type IngestLimits, type ParseResult } from "./loader";

function sortRecordKeys<T>(record: Readonly<Record<string, T>>): Record<string, T> {
  const out: Record<string, T> = {};
  const keys = Object.keys(record).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  for (const key of keys) {
    out[key] = record[key];
  }
  return out;
}

function canonicalizeGraph(graph: SubgraphDescriptor): SubgraphDescriptor {
  return {
    id: graph.id,
    label: graph.label,
    tier: graph.tier,
    ...(graph.domain !== undefined ? { domain: graph.domain } : {}),
    ...(graph.colorToken !== undefined ? { colorToken: graph.colorToken } : {}),
    ...(graph.description !== undefined ? { description: graph.description } : {}),
  };
}

function canonicalizeNode(node: OntologyNode): OntologyNode {
  return {
    id: node.id,
    ...(node.uri !== undefined ? { uri: node.uri } : {}),
    label: node.label,
    tier: node.tier,
    graphId: node.graphId,
    ...(node.kind !== undefined ? { kind: node.kind } : {}),
    ...(node.description !== undefined ? { description: node.description } : {}),
    ...(node.properties !== undefined ? { properties: sortRecordKeys(node.properties) } : {}),
    ...(node.constraints !== undefined ? { constraints: [...node.constraints] } : {}),
    ...(node.sourceRef !== undefined ? { sourceRef: node.sourceRef } : {}),
  };
}

function canonicalizeEdge(edge: OntologyEdge): OntologyEdge {
  return {
    id: edge.id,
    source: edge.source,
    target: edge.target,
    predicate: edge.predicate,
    ...(edge.label !== undefined ? { label: edge.label } : {}),
    ...(edge.directed !== undefined ? { directed: edge.directed } : {}),
    ...(edge.metadata !== undefined ? { metadata: sortRecordKeys(edge.metadata) } : {}),
  };
}

/** Serializes an OntologySceneDocument into deterministic 2-space-indented JSON with a trailing newline. */
export function serializeSceneDocument(doc: OntologySceneDocument): string {
  const canonical: OntologySceneDocument = {
    schemaVersion: doc.schemaVersion,
    id: doc.id,
    title: doc.title,
    graphs: doc.graphs.map(canonicalizeGraph),
    nodes: doc.nodes.map(canonicalizeNode),
    edges: doc.edges.map(canonicalizeEdge),
  };
  return `${JSON.stringify(canonical, null, 2)}\n`;
}

/** Round-trips an OntologySceneDocument through canonical JSON serialization and bounded JSON-IR validation. */
export function roundTripSceneDocument(
  doc: OntologySceneDocument,
  limits?: Partial<IngestLimits>,
): ParseResult<OntologySceneDocument> {
  const serialized = serializeSceneDocument(doc);
  return parseJsonIr(serialized, limits);
}
