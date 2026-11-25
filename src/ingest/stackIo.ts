import {
  validateSceneDocument,
  type OntologyEdge,
  type OntologyNode,
  type OntologySceneDocument,
  type OntologyTier,
  type SubgraphDescriptor,
} from "../model/ontologyGraph";
import {
  composeStack,
  extractStackFromDocument,
  type OntologyLayerModule,
  type OntologyStackState,
} from "../model/stackComposer";
import { serializeSceneDocument } from "./exportIr";
import {
  DEFAULT_INGEST_LIMITS,
  parseJsonIr,
  type IngestLimits,
  type ParseResult,
} from "./loader";
import { parseTurtleSubset } from "./turtleLoader";

export type StackDumpFormat = "stack-json" | "scene-ir" | "turtle" | "summary";

export interface OntologyStackBundle {
  readonly schemaVersion: "stack-1.0.0";
  readonly stack: OntologyStackState;
}

const STANDARD_PREFIXES: Readonly<Record<string, string>> = {
  rdf: "http://www.w3.org/1999/02/22-rdf-syntax-ns#",
  rdfs: "http://www.w3.org/2000/01/rdf-schema#",
  owl: "http://www.w3.org/2002/07/owl#",
  xsd: "http://www.w3.org/2001/XMLSchema#",
  sh: "http://www.w3.org/ns/shacl#",
  dcterms: "http://purl.org/dc/terms/",
};

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isValidModuleShape(mod: unknown): mod is OntologyLayerModule {
  return (
    isPlainRecord(mod) &&
    typeof mod.id === "string" &&
    typeof mod.name === "string" &&
    typeof mod.tier === "number" &&
    Array.isArray(mod.graphs) &&
    Array.isArray(mod.nodes) &&
    Array.isArray(mod.edges)
  );
}

function isValidStackShape(raw: unknown): raw is OntologyStackState {
  return (
    isPlainRecord(raw) &&
    typeof raw.id === "string" &&
    typeof raw.title === "string" &&
    isValidModuleShape(raw.tier1Foundation) &&
    Array.isArray(raw.tier2Middle) &&
    raw.tier2Middle.every(isValidModuleShape) &&
    Array.isArray(raw.tier3Domains) &&
    raw.tier3Domains.every(isValidModuleShape) &&
    Array.isArray(raw.tier4Graphs) &&
    raw.tier4Graphs.every(isValidModuleShape) &&
    Array.isArray(raw.crossLayerLinks)
  );
}

function canonicalizeModule(mod: OntologyLayerModule): OntologyLayerModule {
  return {
    id: mod.id,
    name: mod.name,
    tier: mod.tier,
    ...(mod.description !== undefined ? { description: mod.description } : {}),
    graphs: mod.graphs.map(
      (g: SubgraphDescriptor): SubgraphDescriptor => ({
        id: g.id,
        label: g.label,
        tier: g.tier,
        ...(g.domain !== undefined ? { domain: g.domain } : {}),
        ...(g.colorToken !== undefined ? { colorToken: g.colorToken } : {}),
        ...(g.description !== undefined ? { description: g.description } : {}),
      }),
    ),
    nodes: [...mod.nodes],
    edges: [...mod.edges],
  };
}

function escapeTurtleString(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\r/g, "\\r")
    .replace(/\n/g, "\\n")
    .replace(/\t/g, "\\t");
}

function sanitizeLocalName(value: string): string {
  const cleaned = value.replace(/[^A-Za-z0-9_-]/g, "_");
  return /^[A-Za-z_]/.test(cleaned) ? cleaned : `n_${cleaned}`;
}

function toTurtleQName(
  rawId: string,
  defaultPrefix: string,
  usedPrefixes: Map<string, string>,
): string {
  const colonIdx = rawId.indexOf(":");
  if (colonIdx > 0) {
    const prefix = sanitizeLocalName(rawId.slice(0, colonIdx));
    const local = sanitizeLocalName(rawId.slice(colonIdx + 1));
    if (!usedPrefixes.has(prefix)) {
      usedPrefixes.set(
        prefix,
        STANDARD_PREFIXES[prefix] ?? `https://example.org/ontology/${prefix}#`,
      );
    }
    return `${prefix}:${local}`;
  }
  if (!usedPrefixes.has(defaultPrefix)) {
    usedPrefixes.set(
      defaultPrefix,
      STANDARD_PREFIXES[defaultPrefix] ?? `https://example.org/ontology/${defaultPrefix}#`,
    );
  }
  return `${defaultPrefix}:${sanitizeLocalName(rawId)}`;
}

function formatNodeAsTurtle(
  node: OntologyNode,
  outgoingEdges: readonly OntologyEdge[],
  usedPrefixes: Map<string, string>,
): string {
  const defaultPrefix =
    node.tier === 1
      ? "bfo"
      : node.tier === 2
        ? "cco"
        : node.tier === 3
          ? "hosp"
          : "inst";
  const subj = toTurtleQName(node.id, defaultPrefix, usedPrefixes);
  const lines: string[] = [];

  if (node.kind === "class") {
    toTurtleQName("owl:Class", "owl", usedPrefixes);
    lines.push(`  a owl:Class`);
  } else if (node.kind === "shape") {
    toTurtleQName("sh:NodeShape", "sh", usedPrefixes);
    lines.push(`  a sh:NodeShape`);
  } else if (node.kind === "property") {
    toTurtleQName("owl:ObjectProperty", "owl", usedPrefixes);
    lines.push(`  a owl:ObjectProperty`);
  } else {
    toTurtleQName("owl:NamedIndividual", "owl", usedPrefixes);
    lines.push(`  a owl:NamedIndividual`);
  }

  toTurtleQName("rdfs:label", "rdfs", usedPrefixes);
  lines.push(`  rdfs:label "${escapeTurtleString(node.label)}"`);

  if (node.description) {
    toTurtleQName("rdfs:comment", "rdfs", usedPrefixes);
    lines.push(`  rdfs:comment "${escapeTurtleString(node.description)}"`);
  }

  if (node.constraints) {
    toTurtleQName("sh:message", "sh", usedPrefixes);
    for (const constraint of node.constraints) {
      lines.push(`  sh:message "${escapeTurtleString(constraint)}"`);
    }
  }

  if (node.properties) {
    for (const [key, value] of Object.entries(node.properties)) {
      const pred = toTurtleQName(key, "prop", usedPrefixes);
      if (Array.isArray(value)) {
        for (const item of value) {
          lines.push(`  ${pred} "${escapeTurtleString(String(item))}"`);
        }
      } else if (typeof value === "number" && Number.isFinite(value)) {
        lines.push(`  ${pred} ${String(value)}`);
      } else if (typeof value === "boolean") {
        lines.push(`  ${pred} ${value ? "true" : "false"}`);
      } else {
        lines.push(`  ${pred} "${escapeTurtleString(String(value))}"`);
      }
    }
  }

  for (const edge of outgoingEdges) {
    const pred = toTurtleQName(edge.predicate, "rel", usedPrefixes);
    const targetPrefix = defaultPrefix;
    const obj = toTurtleQName(edge.target, targetPrefix, usedPrefixes);
    lines.push(`  ${pred} ${obj}`);
  }

  return `${subj}\n${lines.join(" ;\n")} .`;
}

/** Serializes an OntologyStackState into a deterministic JSON stack bundle. */
export function saveStackToJson(stack: OntologyStackState): string {
  const bundle: OntologyStackBundle = {
    schemaVersion: "stack-1.0.0",
    stack: {
      id: stack.id,
      title: stack.title,
      tier1Foundation: canonicalizeModule(stack.tier1Foundation),
      tier2Middle: stack.tier2Middle.map(canonicalizeModule),
      tier3Domains: stack.tier3Domains.map(canonicalizeModule),
      tier4Graphs: stack.tier4Graphs.map(canonicalizeModule),
      crossLayerLinks: [...stack.crossLayerLinks],
    },
  };
  return `${JSON.stringify(bundle, null, 2)}\n`;
}

/** Loads an OntologyStackState from a stack bundle JSON, Scene IR JSON, or Turtle (.ttl) payload. */
export function loadStackFromString(
  raw: string,
  limits?: Partial<IngestLimits>,
): ParseResult<OntologyStackState> {
  if (typeof raw !== "string") {
    return { ok: false, error: "Stack payload must be a string.", issues: [] };
  }

  const maxBytes =
    limits?.maxPayloadBytes ?? DEFAULT_INGEST_LIMITS.maxPayloadBytes;
  const byteLength = new TextEncoder().encode(raw).length;
  if (byteLength > maxBytes) {
    return {
      ok: false,
      error: `Payload size ${byteLength} bytes exceeds limit ${maxBytes} bytes.`,
      issues: [],
    };
  }

  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return { ok: false, error: "Stack payload is empty.", issues: [] };
  }

  if (trimmed.startsWith("{")) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      const detail = err instanceof Error ? err.message : "Syntax error";
      return { ok: false, error: `Malformed JSON stack: ${detail}.`, issues: [] };
    }

    if (isPlainRecord(parsed) && parsed.schemaVersion === "stack-1.0.0") {
      if (!isValidStackShape(parsed.stack)) {
        return {
          ok: false,
          error: "Invalid stack bundle structure.",
          issues: [],
        };
      }
      const composed = composeStack(parsed.stack);
      const validation = validateSceneDocument(composed.document, {
        maxNodes: limits?.maxNodes ?? DEFAULT_INGEST_LIMITS.maxNodes,
        maxEdges: limits?.maxEdges ?? DEFAULT_INGEST_LIMITS.maxEdges,
      });
      if (!validation.ok) {
        return {
          ok: false,
          error: validation.issues.map((i) => i.message).join("; "),
          issues: validation.issues,
        };
      }
      return { ok: true, value: parsed.stack };
    }

    const sceneParsed = parseJsonIr(raw, limits);
    if (!sceneParsed.ok) {
      return sceneParsed;
    }
    return { ok: true, value: extractStackFromDocument(sceneParsed.value) };
  }

  const ttlParsed = parseTurtleSubset(raw, limits);
  if (!ttlParsed.ok) {
    return ttlParsed;
  }
  return { ok: true, value: extractStackFromDocument(ttlParsed.value) };
}

/** Dumps the active 4-tier stack in Stack JSON, Scene IR JSON, Turtle (.ttl), or human summary form. */
export function dumpStack(
  stack: OntologyStackState,
  format: StackDumpFormat,
): string {
  if (format === "stack-json") {
    return saveStackToJson(stack);
  }

  const composed = composeStack(stack);
  const doc: OntologySceneDocument = composed.document;

  if (format === "scene-ir") {
    return serializeSceneDocument(doc);
  }

  if (format === "summary") {
    const countNodesForTier = (tier: OntologyTier) =>
      doc.nodes.filter((n) => n.tier === tier).length;

    const lines = [
      `Stack: ${stack.title} (${stack.id})`,
      `Totals: ${doc.graphs.length} subgraphs, ${doc.nodes.length} nodes, ${doc.edges.length} edges (${composed.prunedEdges.length} pruned)`,
      "",
      `Tier 1 - BFO / Foundation (${countNodesForTier(1)} nodes):`,
      `  - ${stack.tier1Foundation.name} [${stack.tier1Foundation.id}] (${stack.tier1Foundation.nodes.length} nodes)`,
      `Tier 2 - Middle Tier (${countNodesForTier(2)} nodes):`,
      ...stack.tier2Middle.map(
        (m) => `  - ${m.name} [${m.id}] (${m.nodes.length} nodes)`,
      ),
      `Tier 3 - Domain Ontologies (${countNodesForTier(3)} nodes):`,
      ...stack.tier3Domains.map(
        (m) => `  - ${m.name} [${m.id}] (${m.nodes.length} nodes)`,
      ),
      `Tier 4 - Graphs & KGs (${countNodesForTier(4)} nodes):`,
      ...stack.tier4Graphs.map(
        (m) => `  - ${m.name} [${m.id}] (${m.nodes.length} nodes)`,
      ),
      `Cross-Layer Links: ${stack.crossLayerLinks.length}`,
    ];
    return `${lines.join("\n")}\n`;
  }

  // format === "turtle"
  const usedPrefixes = new Map<string, string>();
  const outgoingByNode = new Map<string, OntologyEdge[]>();
  for (const edge of doc.edges) {
    const list = outgoingByNode.get(edge.source);
    if (list) {
      list.push(edge);
    } else {
      outgoingByNode.set(edge.source, [edge]);
    }
  }

  const blocks = doc.nodes.map((node) =>
    formatNodeAsTurtle(node, outgoingByNode.get(node.id) ?? [], usedPrefixes),
  );
  const prefixLines = [...usedPrefixes.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([prefix, iri]) => `@prefix ${prefix}: <${iri}> .`);

  return `${prefixLines.join("\n")}\n\n${blocks.join("\n\n")}\n`;
}
