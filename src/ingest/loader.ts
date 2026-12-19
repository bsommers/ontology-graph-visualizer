import {
  validateSceneDocument,
  type OntologyEdge,
  type OntologyNode,
  type OntologySceneDocument,
  type SubgraphDescriptor,
  type ValidationIssue,
} from "../model/ontologyGraph";

export interface IngestLimits {
  readonly maxNodes: number;
  readonly maxEdges: number;
  readonly maxPayloadBytes: number;
  readonly maxBlankNodeDepth?: number;
}

export const DEFAULT_INGEST_LIMITS: IngestLimits = {
  maxNodes: 10_000,
  maxEdges: 40_000,
  maxPayloadBytes: 10 * 1024 * 1024,
};

export type ParseResult<T> =
  | { readonly ok: true; readonly value: T }
  | {
      readonly ok: false;
      readonly error: string;
      readonly issues: readonly ValidationIssue[];
    };

export interface OntologyLoaderContract {
  readonly format: "json-ir" | "turtle-ttl";
  parse(raw: string, limits?: Partial<IngestLimits>): ParseResult<OntologySceneDocument>;
}

const CONTROL_CHAR_PATTERN = /[\u0000-\u001f\u007f]/; // eslint-disable-line no-control-regex

function resolveLimits(limits?: Partial<IngestLimits>): IngestLimits {
  const maxNodes = limits?.maxNodes;
  const maxEdges = limits?.maxEdges;
  const maxPayloadBytes = limits?.maxPayloadBytes;

  return {
    maxNodes:
      typeof maxNodes === "number" && Number.isFinite(maxNodes) && maxNodes >= 0
        ? Math.floor(maxNodes)
        : DEFAULT_INGEST_LIMITS.maxNodes,
    maxEdges:
      typeof maxEdges === "number" && Number.isFinite(maxEdges) && maxEdges >= 0
        ? Math.floor(maxEdges)
        : DEFAULT_INGEST_LIMITS.maxEdges,
    maxPayloadBytes:
      typeof maxPayloadBytes === "number" &&
      Number.isFinite(maxPayloadBytes) &&
      maxPayloadBytes >= 0
        ? Math.floor(maxPayloadBytes)
        : DEFAULT_INGEST_LIMITS.maxPayloadBytes,
  };
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const VALID_NODE_KINDS = new Set<string>([
  "class",
  "property",
  "shape",
  "instance",
  "event",
  "subgraph",
]);

function isOptionalString(value: unknown): boolean {
  return value === undefined || typeof value === "string";
}

function isValidPropertiesRecord(value: unknown): boolean {
  if (value === undefined) {
    return true;
  }
  if (!isPlainRecord(value)) {
    return false;
  }
  for (const entryValue of Object.values(value)) {
    if (
      typeof entryValue === "string" ||
      typeof entryValue === "number" ||
      typeof entryValue === "boolean"
    ) {
      continue;
    }
    if (Array.isArray(entryValue) && entryValue.every((item) => typeof item === "string")) {
      continue;
    }
    return false;
  }
  return true;
}

function isValidMetadataRecord(value: unknown): boolean {
  if (value === undefined) {
    return true;
  }
  if (!isPlainRecord(value)) {
    return false;
  }
  return Object.values(value).every(
    (entryValue) =>
      typeof entryValue === "string" ||
      typeof entryValue === "number" ||
      typeof entryValue === "boolean",
  );
}

function isValidGraphShape(item: unknown): item is SubgraphDescriptor {
  return (
    isPlainRecord(item) &&
    typeof item.id === "string" &&
    typeof item.label === "string" &&
    typeof item.tier === "number" &&
    isOptionalString(item.domain) &&
    isOptionalString(item.colorToken) &&
    isOptionalString(item.description)
  );
}

export function isValidNodeShape(item: unknown): item is OntologyNode {
  return (
    isPlainRecord(item) &&
    typeof item.id === "string" &&
    typeof item.label === "string" &&
    typeof item.tier === "number" &&
    typeof item.graphId === "string" &&
    isOptionalString(item.uri) &&
    (item.kind === undefined ||
      (typeof item.kind === "string" && VALID_NODE_KINDS.has(item.kind))) &&
    isOptionalString(item.description) &&
    isOptionalString(item.sourceRef) &&
    isValidPropertiesRecord(item.properties) &&
    (item.constraints === undefined ||
      (Array.isArray(item.constraints) &&
        item.constraints.every((c) => typeof c === "string")))
  );
}

export function isValidEdgeShape(item: unknown): item is OntologyEdge {
  return (
    isPlainRecord(item) &&
    typeof item.id === "string" &&
    typeof item.source === "string" &&
    typeof item.target === "string" &&
    typeof item.predicate === "string" &&
    isOptionalString(item.label) &&
    (item.directed === undefined || typeof item.directed === "boolean") &&
    isValidMetadataRecord(item.metadata)
  );
}

function failParse(
  error: string,
  issues: readonly ValidationIssue[] = [],
): ParseResult<OntologySceneDocument> {
  return { ok: false, error, issues };
}

/** Sanitizes an external URI, allowing only http: and https: schemes. */
export function sanitizeExternalUri(uri: string | undefined): string | null {
  if (typeof uri !== "string") {
    return null;
  }
  const trimmed = uri.trim();
  if (trimmed.length === 0 || CONTROL_CHAR_PATTERN.test(trimmed)) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return trimmed;
  } catch {
    return null;
  }
}

/** Parses and validates a JSON-IR OntologySceneDocument under bounded payload, node, and edge limits. */
export function parseJsonIr(
  raw: string,
  limits?: Partial<IngestLimits>,
): ParseResult<OntologySceneDocument> {
  if (typeof raw !== "string") {
    return failParse("JSON-IR payload must be a string.");
  }

  const effectiveLimits = resolveLimits(limits);
  const byteLength = new TextEncoder().encode(raw).length;
  if (byteLength > effectiveLimits.maxPayloadBytes) {
    return failParse(
      `Payload size ${byteLength} bytes exceeds limit ${effectiveLimits.maxPayloadBytes} bytes.`,
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    const detail = err instanceof Error ? err.message : "Syntax error";
    return failParse(`Malformed JSON payload: ${detail}.`);
  }

  if (!isPlainRecord(parsed)) {
    return failParse("JSON-IR root value must be a JSON object.");
  }

  if (typeof parsed.id !== "string" || typeof parsed.title !== "string") {
    return failParse('JSON-IR document must include string "id" and "title" fields.');
  }

  if (
    !Array.isArray(parsed.graphs) ||
    !Array.isArray(parsed.nodes) ||
    !Array.isArray(parsed.edges)
  ) {
    return failParse('JSON-IR document must contain "graphs", "nodes", and "edges" arrays.');
  }

  if (parsed.schemaVersion !== "1.0.0") {
    const issue: ValidationIssue = {
      code: "INVALID_SCHEMA_VERSION",
      message: `Unsupported schemaVersion: "${String(parsed.schemaVersion)}". Expected "1.0.0".`,
      entityId: parsed.id,
    };
    return failParse(issue.message, [issue]);
  }

  // Enforce node/edge count limits before scanning individual elements.
  if (
    parsed.nodes.length > effectiveLimits.maxNodes ||
    parsed.edges.length > effectiveLimits.maxEdges
  ) {
    const boundCheckDoc: OntologySceneDocument = {
      schemaVersion: "1.0.0",
      id: parsed.id,
      title: parsed.title,
      graphs: [],
      nodes: parsed.nodes as OntologyNode[],
      edges: parsed.edges as OntologyEdge[],
    };
    const boundRes = validateSceneDocument(boundCheckDoc, effectiveLimits);
    return failParse(
      boundRes.issues.map((i) => i.message).join("; "),
      boundRes.issues,
    );
  }

  for (let i = 0; i < parsed.graphs.length; i += 1) {
    if (!isValidGraphShape(parsed.graphs[i])) {
      return failParse(`Invalid subgraph descriptor at graphs[${i}].`);
    }
  }
  for (let i = 0; i < parsed.nodes.length; i += 1) {
    if (!isValidNodeShape(parsed.nodes[i])) {
      return failParse(`Invalid node object at nodes[${i}].`);
    }
  }
  for (let i = 0; i < parsed.edges.length; i += 1) {
    if (!isValidEdgeShape(parsed.edges[i])) {
      return failParse(`Invalid edge object at edges[${i}].`);
    }
  }

  const doc: OntologySceneDocument = {
    schemaVersion: "1.0.0",
    id: parsed.id,
    title: parsed.title,
    graphs: parsed.graphs as SubgraphDescriptor[],
    nodes: parsed.nodes as OntologyNode[],
    edges: parsed.edges as OntologyEdge[],
  };

  const validation = validateSceneDocument(doc, effectiveLimits);
  if (!validation.ok) {
    return failParse(
      validation.issues.map((i) => i.message).join("; "),
      validation.issues,
    );
  }

  return { ok: true, value: doc };
}

export const jsonIrLoader: OntologyLoaderContract = {
  format: "json-ir",
  parse: parseJsonIr,
};
