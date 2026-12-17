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
  type NodeOffsetXZ,
  type OntologyLayerModule,
  type OntologyStackState,
} from "../model/stackComposer";
import { serializeSceneDocument } from "./exportIr";
import {
  DEFAULT_INGEST_LIMITS,
  isValidEdgeShape,
  isValidNodeShape,
  parseJsonIr,
  type IngestLimits,
  type ParseResult,
} from "./loader";
import { parseTurtleSubset, OGV_NAMESPACE } from "./turtleLoader";

export type StackDumpFormat = "stack-json" | "scene-ir" | "turtle" | "summary";

export interface DumpStackOptions {
  readonly includeOgvMetadata?: boolean;
}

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
  bfo: "http://purl.obolibrary.org/obo/",
  iao: "http://purl.obolibrary.org/obo/",
  cco: "https://www.commoncoreontologies.org/",
  swo: "http://www.ebi.ac.uk/swo/",
  prov: "http://www.w3.org/ns/prov#",
  uco: "https://ontology.unifiedcyberontology.org/uco/core/",
  d3f: "http://d3fend.mitre.org/ontologies/d3fend.owl#",
  ogv: OGV_NAMESPACE,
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

function isValidManualOffsetsShape(raw: unknown): boolean {
  if (raw === undefined) {
    return true;
  }
  if (!isPlainRecord(raw)) {
    return false;
  }
  return Object.values(raw).every(
    (entry) =>
      isPlainRecord(entry) &&
      typeof entry.dx === "number" &&
      Number.isFinite(entry.dx) &&
      typeof entry.dz === "number" &&
      Number.isFinite(entry.dz),
  );
}

function canonicalizeManualOffsets(
  offsets: Readonly<Record<string, NodeOffsetXZ>> | undefined,
): Readonly<Record<string, NodeOffsetXZ>> | undefined {
  if (!offsets) {
    return undefined;
  }
  const entries = Object.entries(offsets)
    .filter(
      ([, v]) =>
        Number.isFinite(v.dx) &&
        Number.isFinite(v.dz) &&
        (v.dx !== 0 || v.dz !== 0),
    )
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([id, v]): [string, NodeOffsetXZ] => [
      id,
      { dx: v.dx === 0 ? 0 : v.dx, dz: v.dz === 0 ? 0 : v.dz },
    ]);
  return entries.length > 0 ? Object.fromEntries(entries) : undefined;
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
    Array.isArray(raw.crossLayerLinks) &&
    isValidManualOffsetsShape(raw.manualOffsets)
  );
}

const NODE_OPTIONAL_KEYS = [
  "uri",
  "kind",
  "description",
  "sourceRef",
  "properties",
  "constraints",
] as const;
const EDGE_OPTIONAL_KEYS = ["label", "directed", "metadata"] as const;

/** Copy of a record entry without the listed keys whose value is exactly null; others pass through. */
function dropNullOptionals(entry: unknown, optionalKeys: readonly string[]): unknown {
  if (!isPlainRecord(entry)) {
    return entry;
  }
  const copy: Record<string, unknown> = { ...entry };
  for (const key of optionalKeys) {
    if (copy[key] === null) {
      delete copy[key];
    }
  }
  return copy;
}

function describeEntityId(entry: unknown): string {
  return isPlainRecord(entry) && typeof entry.id === "string" ? ` (id "${entry.id}")` : "";
}

const ENTITY_EXPECTATION =
  "Expected string id, label and graphId, a numeric tier, and optional fields of the right type (null counts as absent).";

type NormalizeResult =
  | { readonly ok: true; readonly stack: OntologyStackState }
  | { readonly ok: false; readonly error: string };

/**
 * Treats null in an optional entity field as absent, then requires every module node, module
 * edge and cross-layer link to pass the Scene-IR shape validators. Builds new objects and
 * never coerces: any other mismatch is refused with a located error.
 */
function normalizeStackEntities(stack: OntologyStackState): NormalizeResult {
  const normalizeModule = (mod: OntologyLayerModule): NormalizeResult | OntologyLayerModule => {
    const nodes = mod.nodes.map((n) => dropNullOptionals(n, NODE_OPTIONAL_KEYS));
    for (let i = 0; i < nodes.length; i++) {
      if (!isValidNodeShape(nodes[i])) {
        return {
          ok: false,
          error: `Invalid node in module "${mod.id}" at nodes[${i}]${describeEntityId(nodes[i])}. ${ENTITY_EXPECTATION}`,
        };
      }
    }
    const edges = mod.edges.map((e) => dropNullOptionals(e, EDGE_OPTIONAL_KEYS));
    for (let i = 0; i < edges.length; i++) {
      if (!isValidEdgeShape(edges[i])) {
        return {
          ok: false,
          error: `Invalid edge in module "${mod.id}" at edges[${i}]${describeEntityId(edges[i])}. ${ENTITY_EXPECTATION}`,
        };
      }
    }
    return { ...mod, nodes: nodes as OntologyNode[], edges: edges as OntologyEdge[] };
  };

  const normalizeAll = (
    mods: readonly OntologyLayerModule[],
  ): NormalizeResult | readonly OntologyLayerModule[] => {
    const out: OntologyLayerModule[] = [];
    for (const mod of mods) {
      const result = normalizeModule(mod);
      if ("ok" in result) {
        return result;
      }
      out.push(result);
    }
    return out;
  };

  const foundation = normalizeModule(stack.tier1Foundation);
  if ("ok" in foundation) return foundation;
  const tier2 = normalizeAll(stack.tier2Middle);
  if ("ok" in tier2) return tier2;
  const tier3 = normalizeAll(stack.tier3Domains);
  if ("ok" in tier3) return tier3;
  const tier4 = normalizeAll(stack.tier4Graphs);
  if ("ok" in tier4) return tier4;

  const links = stack.crossLayerLinks.map((l) => dropNullOptionals(l, EDGE_OPTIONAL_KEYS));
  for (let i = 0; i < links.length; i++) {
    if (!isValidEdgeShape(links[i])) {
      return {
        ok: false,
        error: `Invalid cross-layer link at crossLayerLinks[${i}]${describeEntityId(links[i])}. ${ENTITY_EXPECTATION}`,
      };
    }
  }

  return {
    ok: true,
    stack: {
      ...stack,
      tier1Foundation: foundation,
      tier2Middle: tier2,
      tier3Domains: tier3,
      tier4Graphs: tier4,
      crossLayerLinks: links as OntologyEdge[],
    },
  };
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

function defaultPrefixForTier(tier: OntologyTier): string {
  if (tier === 1) return "bfo";
  if (tier === 2) return "cco";
  if (tier === 3) return "hosp";
  return "inst";
}

function resolveBoundLimit(value: number | undefined, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : fallback;
}

function toTurtleQName(
  rawId: string,
  defaultPrefix: string,
  usedPrefixes: Map<string, string>,
): string {
  if (rawId.startsWith("_:")) {
    return `_:${sanitizeLocalName(rawId.slice(2))}`;
  }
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
  nodeTierMap: ReadonlyMap<string, OntologyTier>,
  includeOgvMetadata: boolean,
): string {
  const defaultPrefix = defaultPrefixForTier(node.tier);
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

  if (includeOgvMetadata) {
    toTurtleQName("ogv:tier", "ogv", usedPrefixes);
    lines.push(`  ogv:tier ${node.tier}`);
    lines.push(`  ogv:graphId "${escapeTurtleString(node.graphId)}"`);
    if (node.kind) {
      lines.push(`  ogv:nodeKind "${escapeTurtleString(node.kind)}"`);
    }
  }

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
    const targetTier = nodeTierMap.get(edge.target);
    const targetPrefix =
      targetTier !== undefined ? defaultPrefixForTier(targetTier) : defaultPrefix;
    const obj = toTurtleQName(edge.target, targetPrefix, usedPrefixes);
    lines.push(`  ${pred} ${obj}`);
  }

  return `${subj}\n${lines.join(" ;\n")} .`;
}

/** Serializes an OntologyStackState into a deterministic JSON stack bundle. */
export function saveStackToJson(stack: OntologyStackState): string {
  const manualOffsets = canonicalizeManualOffsets(stack.manualOffsets);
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
      ...(manualOffsets ? { manualOffsets } : {}),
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
      const normalized = normalizeStackEntities(parsed.stack);
      if (!normalized.ok) {
        return { ok: false, error: normalized.error, issues: [] };
      }
      const stack = normalized.stack;
      const maxNodes = resolveBoundLimit(
        limits?.maxNodes,
        DEFAULT_INGEST_LIMITS.maxNodes,
      );
      const maxEdges = resolveBoundLimit(
        limits?.maxEdges,
        DEFAULT_INGEST_LIMITS.maxEdges,
      );
      const allModules = [
        stack.tier1Foundation,
        ...stack.tier2Middle,
        ...stack.tier3Domains,
        ...stack.tier4Graphs,
      ];
      const seenNodeIds = new Set<string>();
      let rawEdgeCount = stack.crossLayerLinks.length;
      if (rawEdgeCount > maxEdges) {
        const msg = `Edge count ${rawEdgeCount} exceeds limit ${maxEdges}.`;
        return {
          ok: false,
          error: msg,
          issues: [{ code: "EDGE_LIMIT_EXCEEDED", message: msg, entityId: stack.id }],
        };
      }
      for (const mod of allModules) {
        for (const node of mod.nodes) {
          seenNodeIds.add(node.id);
          if (seenNodeIds.size > maxNodes) {
            const msg = `Node count exceeds limit ${maxNodes}.`;
            return {
              ok: false,
              error: msg,
              issues: [{ code: "NODE_LIMIT_EXCEEDED", message: msg, entityId: stack.id }],
            };
          }
        }
        rawEdgeCount += mod.edges.length;
        if (rawEdgeCount > maxEdges) {
          const msg = `Edge count ${rawEdgeCount} exceeds limit ${maxEdges}.`;
          return {
            ok: false,
            error: msg,
            issues: [{ code: "EDGE_LIMIT_EXCEEDED", message: msg, entityId: stack.id }],
          };
        }
      }

      const composed = composeStack(stack);
      const validation = validateSceneDocument(composed.document, {
        maxNodes,
        maxEdges,
      });
      if (!validation.ok) {
        return {
          ok: false,
          error: validation.issues.map((i) => i.message).join("; "),
          issues: validation.issues,
        };
      }
      return { ok: true, value: stack };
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
  options?: DumpStackOptions,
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
  const includeOgvMetadata = options?.includeOgvMetadata === true;
  const usedPrefixes = new Map<string, string>();
  const nodeTierMap = new Map<string, OntologyTier>();
  for (const node of doc.nodes) {
    nodeTierMap.set(node.id, node.tier);
  }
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
    formatNodeAsTurtle(
      node,
      outgoingByNode.get(node.id) ?? [],
      usedPrefixes,
      nodeTierMap,
      includeOgvMetadata,
    ),
  );
  const prefixLines = [...usedPrefixes.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([prefix, iri]) => `@prefix ${prefix}: <${iri}> .`);

  return `${prefixLines.join("\n")}\n\n${blocks.join("\n\n")}\n`;
}
