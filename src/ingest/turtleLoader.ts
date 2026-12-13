import {
  validateSceneDocument,
  type NodeKind,
  type OntologyEdge,
  type OntologyNode,
  type OntologySceneDocument,
  type OntologyTier,
  type SubgraphDescriptor,
  type ValidationIssue,
} from "../model/ontologyGraph";
import {
  DEFAULT_INGEST_LIMITS,
  sanitizeExternalUri,
  type IngestLimits,
  type OntologyLoaderContract,
  type ParseResult,
} from "./loader";

type LiteralValue = string | number | boolean;

interface TermRef {
  readonly kind: "iri";
  readonly id: string;
  readonly uri?: string;
  readonly prefix: string;
  readonly localName: string;
}

interface LiteralTerm {
  readonly kind: "literal";
  readonly value: LiteralValue;
  readonly rawText: string;
}

type ObjectTerm = TermRef | LiteralTerm;

interface RawTriple {
  readonly subject: TermRef;
  readonly predicate: TermRef;
  readonly object: ObjectTerm;
}

type Token =
  | { readonly type: "at-prefix"; readonly pos: number }
  | { readonly type: "at-base"; readonly pos: number }
  | { readonly type: "keyword"; readonly value: string; readonly pos: number }
  | { readonly type: "iri"; readonly value: string; readonly pos: number }
  | { readonly type: "qname"; readonly prefix: string; readonly localName: string; readonly pos: number }
  | { readonly type: "bnode"; readonly id: string; readonly pos: number }
  | { readonly type: "string"; readonly value: string; readonly pos: number }
  | { readonly type: "lang"; readonly tag: string; readonly pos: number }
  | { readonly type: "datatype"; readonly pos: number }
  | { readonly type: "number"; readonly value: number; readonly raw: string; readonly pos: number }
  | { readonly type: "boolean"; readonly value: boolean; readonly raw: string; readonly pos: number }
  | { readonly type: "dot"; readonly pos: number }
  | { readonly type: "semi"; readonly pos: number }
  | { readonly type: "comma"; readonly pos: number }
  | { readonly type: "lbracket"; readonly pos: number }
  | { readonly type: "rbracket"; readonly pos: number };

export const OGV_NAMESPACE = "https://ontology-graph-visualizer.local/ns#";
export const DEFAULT_MAX_BLANK_NODE_DEPTH = 8;

const XSD_NS = "http://www.w3.org/2001/XMLSchema#";
const RDF_TYPE_IRI = "http://www.w3.org/1999/02/22-rdf-syntax-ns#type";
const RDFS_SUBCLASS_IRI = "http://www.w3.org/2000/01/rdf-schema#subClassOf";
const RDFS_LABEL_IRI = "http://www.w3.org/2000/01/rdf-schema#label";
const RDFS_COMMENT_IRI = "http://www.w3.org/2000/01/rdf-schema#comment";
const RDFS_CLASS_IRI = "http://www.w3.org/2000/01/rdf-schema#Class";
const OWL_CLASS_IRI = "http://www.w3.org/2002/07/owl#Class";
const OWL_NAMED_INDIVIDUAL_IRI = "http://www.w3.org/2002/07/owl#NamedIndividual";
const OWL_OBJECT_PROP_IRI = "http://www.w3.org/2002/07/owl#ObjectProperty";
const OWL_DATA_PROP_IRI = "http://www.w3.org/2002/07/owl#DatatypeProperty";
const OWL_ONTOLOGY_IRI = "http://www.w3.org/2002/07/owl#Ontology";
const OWL_RESTRICTION_IRI = "http://www.w3.org/2002/07/owl#Restriction";
const OWL_ON_PROPERTY_IRI = "http://www.w3.org/2002/07/owl#onProperty";
const OWL_SOME_VALUES_FROM_IRI = "http://www.w3.org/2002/07/owl#someValuesFrom";
const OWL_ALL_VALUES_FROM_IRI = "http://www.w3.org/2002/07/owl#allValuesFrom";
const OWL_HAS_VALUE_IRI = "http://www.w3.org/2002/07/owl#hasValue";
const SH_NODE_SHAPE_IRI = "http://www.w3.org/ns/shacl#NodeShape";
const SH_PROP_SHAPE_IRI = "http://www.w3.org/ns/shacl#PropertyShape";
const SH_PROPERTY_IRI = "http://www.w3.org/ns/shacl#property";
const SH_PATH_IRI = "http://www.w3.org/ns/shacl#path";
const SH_MIN_COUNT_IRI = "http://www.w3.org/ns/shacl#minCount";
const SH_MAX_COUNT_IRI = "http://www.w3.org/ns/shacl#maxCount";
const SH_DATATYPE_IRI = "http://www.w3.org/ns/shacl#datatype";
const SH_CLASS_IRI = "http://www.w3.org/ns/shacl#class";
const SH_NODE_KIND_IRI = "http://www.w3.org/ns/shacl#nodeKind";
const SH_PATTERN_IRI = "http://www.w3.org/ns/shacl#pattern";
const SH_MESSAGE_IRI = "http://www.w3.org/ns/shacl#message";

const CANONICAL_BY_IRI: Readonly<Record<string, string>> = {
  [RDF_TYPE_IRI]: "rdf:type",
  [RDFS_SUBCLASS_IRI]: "rdfs:subClassOf",
  [RDFS_LABEL_IRI]: "rdfs:label",
  [RDFS_COMMENT_IRI]: "rdfs:comment",
  [RDFS_CLASS_IRI]: "rdfs:Class",
  [OWL_CLASS_IRI]: "owl:Class",
  [OWL_NAMED_INDIVIDUAL_IRI]: "owl:NamedIndividual",
  [OWL_OBJECT_PROP_IRI]: "owl:ObjectProperty",
  [OWL_DATA_PROP_IRI]: "owl:DatatypeProperty",
  [OWL_ONTOLOGY_IRI]: "owl:Ontology",
  [OWL_RESTRICTION_IRI]: "owl:Restriction",
  [OWL_ON_PROPERTY_IRI]: "owl:onProperty",
  [OWL_SOME_VALUES_FROM_IRI]: "owl:someValuesFrom",
  [OWL_ALL_VALUES_FROM_IRI]: "owl:allValuesFrom",
  [OWL_HAS_VALUE_IRI]: "owl:hasValue",
  [SH_NODE_SHAPE_IRI]: "sh:NodeShape",
  [SH_PROP_SHAPE_IRI]: "sh:PropertyShape",
  [SH_PROPERTY_IRI]: "sh:property",
  [SH_PATH_IRI]: "sh:path",
  [SH_MIN_COUNT_IRI]: "sh:minCount",
  [SH_MAX_COUNT_IRI]: "sh:maxCount",
  [SH_DATATYPE_IRI]: "sh:datatype",
  [SH_CLASS_IRI]: "sh:class",
  [SH_NODE_KIND_IRI]: "sh:nodeKind",
  [SH_PATTERN_IRI]: "sh:pattern",
  [SH_MESSAGE_IRI]: "sh:message",
  [`${OGV_NAMESPACE}tier`]: "ogv:tier",
  [`${OGV_NAMESPACE}graphId`]: "ogv:graphId",
  [`${OGV_NAMESPACE}nodeKind`]: "ogv:nodeKind",
};

const META_TYPE_IDS = new Set<string>([
  "owl:Class",
  "rdfs:Class",
  "owl:NamedIndividual",
  "owl:ObjectProperty",
  "owl:DatatypeProperty",
  "owl:AnnotationProperty",
  "owl:Ontology",
  "owl:Restriction",
  "sh:NodeShape",
  "sh:PropertyShape",
]);

const VALID_NODE_KINDS = new Set<string>([
  "class",
  "property",
  "shape",
  "instance",
  "event",
  "subgraph",
]);

const IOT_SEC_NAME_RE =
  /(?:Lock|HVAC|Lighting|Key|VLAN|IoT|Security|Rule|Policy|Sensor|Device|Token|Firewall|Audit)/i;

const MIDDLE_GRAPH_BY_PREFIX: Readonly<Record<string, string>> = {
  cco: "cco-bridge",
  iao: "iao-swo-middle",
  swo: "iao-swo-middle",
  prov: "provo-sdlc-middle",
  uco: "uco-d3fend-middle",
  d3f: "uco-d3fend-middle",
};

const DOMAIN_GRAPH_BY_PREFIX: Readonly<Record<string, string>> = {
  iot: "iot-sec-domain",
  sec: "iot-sec-domain",
  cloud: "cloud-infra-domain",
  cicd: "cicd-deploy-domain",
  ops: "ops-oncall-domain",
  soc: "soc-cirt-domain",
  saas: "saas-dev-vertical",
};

const NUMERIC_DATATYPES = new Set<string>([
  `${XSD_NS}integer`,
  `${XSD_NS}int`,
  `${XSD_NS}long`,
  `${XSD_NS}short`,
  `${XSD_NS}decimal`,
  `${XSD_NS}double`,
  `${XSD_NS}float`,
  "xsd:integer",
  "xsd:int",
  "xsd:long",
  "xsd:short",
  "xsd:decimal",
  "xsd:double",
  "xsd:float",
]);

const BOOLEAN_DATATYPES = new Set<string>([`${XSD_NS}boolean`, "xsd:boolean"]);

const GRAPH_METADATA: Readonly<
  Record<string, { readonly label: string; readonly domain: string; readonly description: string }>
> = {
  "bfo-core": {
    label: "BFO Core Upper Ontology",
    domain: "foundation",
    description: "Tier 1 Basic Formal Ontology upper taxonomy.",
  },
  "cco-bridge": {
    label: "CCO Enterprise & Security Bridge",
    domain: "middle",
    description: "Tier 2 Common Core Ontologies middle-tier concepts.",
  },
  "hosp-domain": {
    label: "Hospitality Domain Ontology",
    domain: "hospitality",
    description: "Tier 3 hospitality domain classes and relations.",
  },
  "iot-sec-domain": {
    label: "IoT & Security Domain Ontology",
    domain: "iot-security",
    description: "Tier 3 IoT, smart-building, and SHACL security shapes.",
  },
  "instance-kg": {
    label: "Instance Knowledge Graph",
    domain: "instances",
    description: "Tier 4 operational knowledge graph individuals and events.",
  },
};

function resolveLimits(limits?: Partial<IngestLimits>): IngestLimits {
  const maxNodes = limits?.maxNodes;
  const maxEdges = limits?.maxEdges;
  const maxPayloadBytes = limits?.maxPayloadBytes;
  const maxBlankNodeDepth = limits?.maxBlankNodeDepth;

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
    maxBlankNodeDepth:
      typeof maxBlankNodeDepth === "number" &&
      Number.isFinite(maxBlankNodeDepth) &&
      maxBlankNodeDepth >= 0
        ? Math.floor(maxBlankNodeDepth)
        : DEFAULT_MAX_BLANK_NODE_DEPTH,
  };
}

function failTurtle(
  error: string,
  issues: readonly ValidationIssue[] = [],
): ParseResult<OntologySceneDocument> {
  return { ok: false, error, issues };
}

function isWhitespace(ch: string): boolean {
  return ch === " " || ch === "\t" || ch === "\r" || ch === "\n";
}

function isDelimiter(ch: string): boolean {
  return (
    isWhitespace(ch) ||
    ch === ";" ||
    ch === "," ||
    ch === "#" ||
    ch === "<" ||
    ch === '"' ||
    ch === "[" ||
    ch === "]"
  );
}

function decodeEscape(raw: string, index: number): { readonly char: string; readonly nextIndex: number } {
  const esc = raw[index];
  if (esc === "n") return { char: "\n", nextIndex: index + 1 };
  if (esc === "r") return { char: "\r", nextIndex: index + 1 };
  if (esc === "t") return { char: "\t", nextIndex: index + 1 };
  if (esc === "b") return { char: "\b", nextIndex: index + 1 };
  if (esc === "f") return { char: "\f", nextIndex: index + 1 };
  if (esc === '"' || esc === "'" || esc === "\\") {
    return { char: esc, nextIndex: index + 1 };
  }
  if (esc === "u") {
    const hex = raw.slice(index + 1, index + 5);
    if (/^[0-9a-fA-F]{4}$/.test(hex)) {
      return { char: String.fromCharCode(Number.parseInt(hex, 16)), nextIndex: index + 5 };
    }
  }
  if (esc === "U") {
    const hex = raw.slice(index + 1, index + 9);
    if (/^[0-9a-fA-F]{8}$/.test(hex)) {
      return { char: String.fromCodePoint(Number.parseInt(hex, 16)), nextIndex: index + 9 };
    }
  }
  throw new Error(`Invalid escape sequence "\\${esc ?? ""}" at offset ${index}.`);
}

function tokenizeTurtle(raw: string): Token[] {
  const tokens: Token[] = [];
  const len = raw.length;
  let i = 0;

  while (i < len) {
    const ch = raw[i];
    if (isWhitespace(ch)) {
      i += 1;
      continue;
    }

    if (ch === "#") {
      while (i < len && raw[i] !== "\n") {
        i += 1;
      }
      continue;
    }

    if (ch === ".") {
      // Distinguish decimal literal like .5 from statement terminator .
      const next = raw[i + 1] ?? "";
      if (next >= "0" && next <= "9") {
        const start = i;
        i += 1;
        while (i < len && !isDelimiter(raw[i]) && raw[i] !== "." && raw[i] !== ";") {
          i += 1;
        }
        const slice = raw.slice(start, i);
        const num = Number(slice);
        if (!Number.isFinite(num)) {
          throw new Error(`Invalid numeric literal "${slice}" at offset ${start}.`);
        }
        tokens.push({ type: "number", value: num, raw: slice, pos: start });
        continue;
      }
      tokens.push({ type: "dot", pos: i });
      i += 1;
      continue;
    }

    if (ch === ";") {
      tokens.push({ type: "semi", pos: i });
      i += 1;
      continue;
    }

    if (ch === ",") {
      tokens.push({ type: "comma", pos: i });
      i += 1;
      continue;
    }

    if (ch === "<") {
      const start = i;
      i += 1;
      let iri = "";
      let closed = false;
      while (i < len) {
        const c = raw[i];
        if (c === ">") {
          closed = true;
          i += 1;
          break;
        }
        if (c === "\n" || c === "\r" || c === "<" || isWhitespace(c)) {
          throw new Error(`Malformed IRI literal starting at offset ${start}.`);
        }
        iri += c;
        i += 1;
      }
      if (!closed) {
        throw new Error(`Unterminated IRI literal starting at offset ${start}.`);
      }
      tokens.push({ type: "iri", value: iri, pos: start });
      continue;
    }

    if (ch === '"' || ch === "'") {
      const start = i;
      const quote = ch;
      const isTriple = raw[i + 1] === quote && raw[i + 2] === quote;
      i += isTriple ? 3 : 1;
      let value = "";
      let closed = false;

      while (i < len) {
        const c = raw[i];
        if (c === "\\") {
          i += 1;
          if (i >= len) {
            throw new Error(`Unterminated escape inside string literal at offset ${start}.`);
          }
          const decoded = decodeEscape(raw, i);
          value += decoded.char;
          i = decoded.nextIndex;
          continue;
        }
        if (isTriple) {
          if (c === quote && raw[i + 1] === quote && raw[i + 2] === quote) {
            closed = true;
            i += 3;
            break;
          }
        } else {
          if (c === "\n" || c === "\r") {
            throw new Error(`Unterminated string literal at offset ${start}.`);
          }
          if (c === quote) {
            closed = true;
            i += 1;
            break;
          }
        }
        value += c;
        i += 1;
      }

      if (!closed) {
        throw new Error(`Unterminated string literal starting at offset ${start}.`);
      }
      tokens.push({ type: "string", value, pos: start });
      continue;
    }

    if (ch === "@") {
      const start = i;
      i += 1;
      while (i < len && /[A-Za-z0-9-]/.test(raw[i])) {
        i += 1;
      }
      const tag = raw.slice(start + 1, i);
      if (tag.length === 0) {
        throw new Error(`Unexpected "@" at offset ${start}.`);
      }
      if (tag === "prefix") {
        tokens.push({ type: "at-prefix", pos: start });
      } else if (tag === "base") {
        tokens.push({ type: "at-base", pos: start });
      } else {
        tokens.push({ type: "lang", tag, pos: start });
      }
      continue;
    }

    if (ch === "^" && raw[i + 1] === "^") {
      tokens.push({ type: "datatype", pos: i });
      i += 2;
      continue;
    }

    if (ch === "_" && raw[i + 1] === ":") {
      const start = i;
      i += 2;
      while (i < len && /[A-Za-z0-9_.-]/.test(raw[i])) {
        if (raw[i] === "." && (i + 1 >= len || isDelimiter(raw[i + 1]))) {
          break;
        }
        i += 1;
      }
      const bnodeId = raw.slice(start + 2, i);
      if (bnodeId.length === 0) {
        throw new Error(`Empty blank node identifier at offset ${start}.`);
      }
      tokens.push({ type: "bnode", id: bnodeId, pos: start });
      continue;
    }

    if (ch === "[") {
      tokens.push({ type: "lbracket", pos: i });
      i += 1;
      continue;
    }

    if (ch === "]") {
      tokens.push({ type: "rbracket", pos: i });
      i += 1;
      continue;
    }

    if (ch === "(" || ch === ")") {
      throw new Error(`Unsupported Turtle construct "${ch}" at offset ${i}.`);
    }

    // Read word, QName, number, or boolean
    const start = i;
    while (i < len && !isDelimiter(raw[i])) {
      if (raw[i] === "." && (i + 1 >= len || isDelimiter(raw[i + 1]))) {
        break;
      }
      i += 1;
    }
    const word = raw.slice(start, i);
    if (word.length === 0) {
      throw new Error(`Unexpected character "${ch}" at offset ${start}.`);
    }

    const colonIdx = word.indexOf(":");
    if (colonIdx !== -1) {
      const prefix = word.slice(0, colonIdx);
      const localName = word.slice(colonIdx + 1);
      if (localName.includes(":") || !/^[A-Za-z_]?[A-Za-z0-9_-]*$/.test(prefix)) {
        throw new Error(`Malformed prefixed name "${word}" at offset ${start}.`);
      }
      tokens.push({ type: "qname", prefix, localName, pos: start });
      continue;
    }

    if (word === "true" || word === "false") {
      tokens.push({ type: "boolean", value: word === "true", raw: word, pos: start });
      continue;
    }

    if (/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(word)) {
      const num = Number(word);
      if (!Number.isFinite(num)) {
        throw new Error(`Invalid numeric literal "${word}" at offset ${start}.`);
      }
      tokens.push({ type: "number", value: num, raw: word, pos: start });
      continue;
    }

    if (word === "a" || word.toUpperCase() === "PREFIX" || word.toUpperCase() === "BASE") {
      tokens.push({ type: "keyword", value: word, pos: start });
      continue;
    }

    throw new Error(`Unexpected bare token "${word}" at offset ${start}.`);
  }

  return tokens;
}

function extractLocalNameFromIri(iri: string): string {
  const hashIdx = iri.lastIndexOf("#");
  if (hashIdx !== -1 && hashIdx + 1 < iri.length) {
    return iri.slice(hashIdx + 1);
  }
  const trimmed = iri.endsWith("/") ? iri.slice(0, -1) : iri;
  const slashIdx = trimmed.lastIndexOf("/");
  if (slashIdx !== -1 && slashIdx + 1 < trimmed.length) {
    return trimmed.slice(slashIdx + 1);
  }
  return iri;
}

function resolveTerm(
  token: Token,
  prefixes: ReadonlyMap<string, string>,
): TermRef {
  if (token.type === "iri") {
    const canonical = CANONICAL_BY_IRI[token.value];
    if (canonical) {
      const [prefix, localName] = canonical.split(":");
      return {
        kind: "iri",
        id: canonical,
        uri: sanitizeExternalUri(token.value) ?? undefined,
        prefix,
        localName,
      };
    }

    let bestPrefix = "";
    let bestNs = "";
    for (const [prefix, ns] of prefixes.entries()) {
      if (token.value.startsWith(ns) && ns.length > bestNs.length) {
        bestPrefix = prefix;
        bestNs = ns;
      }
    }
    if (bestNs.length > 0) {
      const localName = token.value.slice(bestNs.length);
      if (localName.length > 0) {
        const id = bestPrefix === "" ? localName : `${bestPrefix}:${localName}`;
        return {
          kind: "iri",
          id,
          uri: sanitizeExternalUri(token.value) ?? undefined,
          prefix: bestPrefix,
          localName,
        };
      }
    }

    const localName = extractLocalNameFromIri(token.value);
    return {
      kind: "iri",
      id: token.value,
      uri: sanitizeExternalUri(token.value) ?? undefined,
      prefix: "",
      localName,
    };
  }

  if (token.type === "qname") {
    const ns = prefixes.get(token.prefix);
    if (ns === undefined) {
      throw new Error(`Undeclared prefix "${token.prefix}:" at offset ${token.pos}.`);
    }
    const expanded = `${ns}${token.localName}`;
    const canonical = CANONICAL_BY_IRI[expanded];
    const id = canonical ?? (token.prefix === "" ? token.localName : `${token.prefix}:${token.localName}`);
    return {
      kind: "iri",
      id,
      uri: sanitizeExternalUri(expanded) ?? undefined,
      prefix: token.prefix,
      localName: token.localName,
    };
  }

  if (token.type === "bnode") {
    return {
      kind: "iri",
      id: `_:${token.id}`,
      prefix: "_",
      localName: token.id,
    };
  }

  throw new Error(`Expected IRI or prefixed name at offset ${token.pos}.`);
}

function coerceTypedLiteral(value: string, datatypeId: string, expandedUri?: string): LiteralValue {
  const candidates = expandedUri ? [datatypeId, expandedUri] : [datatypeId];
  for (const candidate of candidates) {
    if (NUMERIC_DATATYPES.has(candidate)) {
      const num = Number(value);
      if (Number.isFinite(num)) {
        return num;
      }
    }
    if (BOOLEAN_DATATYPES.has(candidate)) {
      if (value === "true" || value === "1") {
        return true;
      }
      if (value === "false" || value === "0") {
        return false;
      }
    }
  }
  return value;
}

function parseStatements(
  tokens: readonly Token[],
  limits: IngestLimits,
): {
  readonly triples: RawTriple[];
  readonly anonymousBnodeIds: ReadonlySet<string>;
  readonly error?: string;
  readonly issues?: readonly ValidationIssue[];
} {
  const prefixes = new Map<string, string>();
  const triples: RawTriple[] = [];
  const seenSubjects = new Set<string>();
  const anonymousBnodeIds = new Set<string>();
  const explicitBnodeIds = new Set<string>();
  for (const token of tokens) {
    if (token.type === "bnode") {
      explicitBnodeIds.add(`_:${token.id}`);
    }
  }

  const maxBlankNodeDepth =
    limits.maxBlankNodeDepth ?? DEFAULT_MAX_BLANK_NODE_DEPTH;
  let syntheticBnodeCounter = 0;
  let objectEdgeCount = 0;
  let cursor = 0;

  const peek = (): Token | undefined => tokens[cursor];
  const consume = (): Token => {
    const tok = tokens[cursor];
    cursor += 1;
    return tok;
  };

  type LimitFailure = {
    readonly error: string;
    readonly issues: readonly ValidationIssue[];
  };

  const checkBounds = (): LimitFailure | null => {
    if (seenSubjects.size > limits.maxNodes) {
      const msg = `Node count exceeds limit ${limits.maxNodes}.`;
      return {
        error: msg,
        issues: [{ code: "NODE_LIMIT_EXCEEDED", message: msg, entityId: "turtle-ontology" }],
      };
    }
    if (objectEdgeCount > limits.maxEdges) {
      const msg = `Edge count ${objectEdgeCount} exceeds limit ${limits.maxEdges}.`;
      return {
        error: msg,
        issues: [{ code: "EDGE_LIMIT_EXCEEDED", message: msg, entityId: "turtle-ontology" }],
      };
    }
    return null;
  };

  const allocateBlankNodeRef = (): TermRef => {
    let bnodeId: string;
    let localName: string;
    do {
      syntheticBnodeCounter += 1;
      localName = `b${syntheticBnodeCounter}`;
      bnodeId = `_:${localName}`;
    } while (explicitBnodeIds.has(bnodeId));
    anonymousBnodeIds.add(bnodeId);
    seenSubjects.add(bnodeId);
    return {
      kind: "iri",
      id: bnodeId,
      prefix: "_",
      localName,
    };
  };

  const parseBlankNodeList = (
    depth: number,
  ): { readonly ref: TermRef; readonly limitError?: LimitFailure } => {
    const openTok = consume();
    if (depth + 1 > maxBlankNodeDepth) {
      throw new Error(
        `Blank node nesting depth exceeds limit ${maxBlankNodeDepth} at offset ${openTok.pos}.`,
      );
    }
    const bnodeRef = allocateBlankNodeRef();
    const initialBoundErr = checkBounds();
    if (initialBoundErr) {
      return { ref: bnodeRef, limitError: initialBoundErr };
    }
    if (peek()?.type === "rbracket") {
      consume();
      return { ref: bnodeRef };
    }
    const bodyLimitErr = parsePredicateObjectList(bnodeRef, "rbracket", depth + 1);
    if (bodyLimitErr) {
      return { ref: bnodeRef, limitError: bodyLimitErr };
    }
    const closeTok = peek();
    if (!closeTok || closeTok.type !== "rbracket") {
      throw new Error('Unterminated blank node property list "[ ... ]"; expected "]".');
    }
    consume();
    return { ref: bnodeRef };
  };

  const parsePredicateObjectList = (
    subject: TermRef,
    terminator: "dot" | "rbracket",
    depth: number,
  ): LimitFailure | null => {
    let parsedPredicates = 0;
    while (cursor < tokens.length) {
      const next = peek();
      if (next?.type === terminator && parsedPredicates > 0) {
        break;
      }

      const predTok = peek();
      if (!predTok) {
        throw new Error(`Unterminated statement for "${subject.id}".`);
      }
      let predicate: TermRef;
      if (predTok.type === "keyword" && predTok.value === "a") {
        consume();
        predicate = {
          kind: "iri",
          id: "rdf:type",
          uri: RDF_TYPE_IRI,
          prefix: "rdf",
          localName: "type",
        };
      } else if (predTok.type === "iri" || predTok.type === "qname") {
        consume();
        predicate = resolveTerm(predTok, prefixes);
      } else {
        throw new Error(`Expected predicate after "${subject.id}" at offset ${predTok.pos}.`);
      }

      // Object list (comma-separated)
      while (cursor < tokens.length) {
        const objTok = peek();
        if (!objTok) {
          throw new Error(`Expected object after "${predicate.id}".`);
        }

        let objectTerm: ObjectTerm;
        if (objTok.type === "lbracket") {
          const bnodeRes = parseBlankNodeList(depth);
          if (bnodeRes.limitError) {
            return bnodeRes.limitError;
          }
          objectTerm = bnodeRes.ref;
        } else if (objTok.type === "iri" || objTok.type === "qname" || objTok.type === "bnode") {
          consume();
          objectTerm = resolveTerm(objTok, prefixes);
        } else if (objTok.type === "string") {
          consume();
          let value: LiteralValue = objTok.value;
          const modifier = peek();
          if (modifier?.type === "lang") {
            consume();
          } else if (modifier?.type === "datatype") {
            consume();
            const dtTok = peek();
            if (!dtTok || (dtTok.type !== "iri" && dtTok.type !== "qname")) {
              throw new Error(`Expected datatype IRI after "^^" at offset ${dtTok?.pos ?? modifier.pos}.`);
            }
            consume();
            const dtRef = resolveTerm(dtTok, prefixes);
            value = coerceTypedLiteral(objTok.value, dtRef.id, dtRef.uri);
          }
          objectTerm = { kind: "literal", value, rawText: objTok.value };
        } else if (objTok.type === "number") {
          consume();
          objectTerm = { kind: "literal", value: objTok.value, rawText: objTok.raw };
        } else if (objTok.type === "boolean") {
          consume();
          objectTerm = { kind: "literal", value: objTok.value, rawText: objTok.raw };
        } else {
          throw new Error(`Expected object term at offset ${objTok.pos}.`);
        }

        triples.push({ subject, predicate, object: objectTerm });
        parsedPredicates += 1;

        if (objectTerm.kind === "iri" && !META_TYPE_IDS.has(objectTerm.id)) {
          seenSubjects.add(objectTerm.id);
          objectEdgeCount += 1;
        }

        const limitFailure = checkBounds();
        if (limitFailure) {
          return limitFailure;
        }

        if (peek()?.type === "comma") {
          consume();
          continue;
        }
        break;
      }

      if (peek()?.type === "semi") {
        consume();
        continue;
      }
      break;
    }

    return null;
  };

  while (cursor < tokens.length) {
    const tok = peek()!;

    // @prefix p: <iri> .  or  PREFIX p: <iri>
    if (tok.type === "at-prefix" || (tok.type === "keyword" && tok.value.toUpperCase() === "PREFIX")) {
      const requireDot = tok.type === "at-prefix";
      consume();
      const qnameTok = peek();
      if (!qnameTok || qnameTok.type !== "qname" || qnameTok.localName !== "") {
        throw new Error(`Expected prefix name ending with ":" at offset ${qnameTok?.pos ?? tok.pos}.`);
      }
      consume();
      const iriTok = peek();
      if (!iriTok || iriTok.type !== "iri") {
        throw new Error(`Expected <IRI> for @prefix "${qnameTok.prefix}:" at offset ${iriTok?.pos ?? tok.pos}.`);
      }
      consume();
      if (requireDot) {
        const dotTok = peek();
        if (!dotTok || dotTok.type !== "dot") {
          throw new Error(`Expected "." after @prefix declaration at offset ${dotTok?.pos ?? iriTok.pos}.`);
        }
        consume();
      }
      prefixes.set(qnameTok.prefix, iriTok.value);
      continue;
    }

    // @base <iri> .  or  BASE <iri>
    if (tok.type === "at-base" || (tok.type === "keyword" && tok.value.toUpperCase() === "BASE")) {
      const requireDot = tok.type === "at-base";
      consume();
      const iriTok = peek();
      if (!iriTok || iriTok.type !== "iri") {
        throw new Error(`Expected <IRI> after @base at offset ${iriTok?.pos ?? tok.pos}.`);
      }
      consume();
      if (requireDot) {
        const dotTok = peek();
        if (!dotTok || dotTok.type !== "dot") {
          throw new Error(`Expected "." after @base declaration at offset ${dotTok?.pos ?? iriTok.pos}.`);
        }
        consume();
      }
      continue;
    }

    // Subject
    let subject: TermRef;
    let subjectFromBlankNodeList = false;
    if (tok.type === "lbracket") {
      const bnodeRes = parseBlankNodeList(0);
      if (bnodeRes.limitError) {
        return {
          triples,
          anonymousBnodeIds,
          error: bnodeRes.limitError.error,
          issues: bnodeRes.limitError.issues,
        };
      }
      subject = bnodeRes.ref;
      subjectFromBlankNodeList = true;
    } else {
      const subjTok = consume();
      if (subjTok.type !== "iri" && subjTok.type !== "qname" && subjTok.type !== "bnode") {
        throw new Error(`Expected subject IRI or prefixed name at offset ${subjTok.pos}.`);
      }
      subject = resolveTerm(subjTok, prefixes);
      seenSubjects.add(subject.id);
      const subjBoundErr = checkBounds();
      if (subjBoundErr) {
        return {
          triples,
          anonymousBnodeIds,
          error: subjBoundErr.error,
          issues: subjBoundErr.issues,
        };
      }
    }

    if (subjectFromBlankNodeList && peek()?.type === "dot") {
      consume();
      continue;
    }

    const listLimitErr = parsePredicateObjectList(subject, "dot", 0);
    if (listLimitErr) {
      return {
        triples,
        anonymousBnodeIds,
        error: listLimitErr.error,
        issues: listLimitErr.issues,
      };
    }

    const endTok = peek();
    if (!endTok || endTok.type !== "dot") {
      throw new Error(`Unterminated statement for "${subject.id}"; expected ".".`);
    }
    consume();
  }

  return { triples, anonymousBnodeIds };
}

interface MutableNodeAcc {
  readonly ref: TermRef;
  label?: string;
  description?: string;
  explicitTier?: OntologyTier;
  explicitGraphId?: string;
  explicitKind?: NodeKind;
  readonly rdfTypes: Set<string>;
  hasSubClassOf: boolean;
  isOntologyHeader: boolean;
  readonly properties: Record<string, string | number | boolean | string[]>;
  readonly constraints: string[];
}

function getOrCreateAcc(map: Map<string, MutableNodeAcc>, ref: TermRef): MutableNodeAcc {
  const existing = map.get(ref.id);
  if (existing) {
    return existing;
  }
  const created: MutableNodeAcc = {
    ref,
    rdfTypes: new Set<string>(),
    hasSubClassOf: false,
    isOntologyHeader: false,
    properties: Object.create(null) as Record<
      string,
      string | number | boolean | string[]
    >,
    constraints: [],
  };
  map.set(ref.id, created);
  return created;
}

function defaultGraphIdForTier(tier: OntologyTier): string {
  if (tier === 1) return "bfo-core";
  if (tier === 2) return "cco-bridge";
  if (tier === 3) return "hosp-domain";
  return "instance-kg";
}

function inferHeuristicTierAndGraph(acc: MutableNodeAcc): {
  readonly tier: OntologyTier;
  readonly graphId: string;
  readonly kind: NodeKind;
} {
  const { prefix, localName, id } = acc.ref;
  const isProperty =
    acc.rdfTypes.has("owl:ObjectProperty") || acc.rdfTypes.has("owl:DatatypeProperty");
  const isShape = acc.rdfTypes.has("sh:NodeShape") || acc.rdfTypes.has("sh:PropertyShape");
  const isExplicitClass = acc.rdfTypes.has("owl:Class") || acc.rdfTypes.has("rdfs:Class");
  const hasDomainType = [...acc.rdfTypes].some((t) => !META_TYPE_IDS.has(t));
  const isExplicitIndividual = acc.rdfTypes.has("owl:NamedIndividual") || hasDomainType;

  if (prefix === "bfo" || id.startsWith("bfo:")) {
    return {
      tier: 1,
      graphId: "bfo-core",
      kind: isProperty ? "property" : "class",
    };
  }

  const middleGraphId = MIDDLE_GRAPH_BY_PREFIX[prefix];
  if (middleGraphId) {
    return {
      tier: 2,
      graphId: middleGraphId,
      kind: isProperty ? "property" : "class",
    };
  }

  if (prefix === "shacl" || prefix === "sh" || isShape) {
    return {
      tier: 3,
      graphId: "iot-sec-domain",
      kind: "shape",
    };
  }

  if (prefix === "inst" || (isExplicitIndividual && !isExplicitClass && !acc.hasSubClassOf)) {
    const isEvent = /Event|CheckIn|CheckOut|AuditLog/i.test(localName);
    return {
      tier: 4,
      graphId: "instance-kg",
      kind: isEvent ? "event" : "instance",
    };
  }

  const domainGraphId = DOMAIN_GRAPH_BY_PREFIX[prefix];
  if (
    domainGraphId ||
    prefix === "hosp" ||
    isExplicitClass ||
    isProperty ||
    acc.hasSubClassOf
  ) {
    const graphId =
      domainGraphId ??
      (IOT_SEC_NAME_RE.test(localName) ? "iot-sec-domain" : "hosp-domain");
    const kind: NodeKind = isProperty ? "property" : "class";
    return { tier: 3, graphId, kind };
  }

  return {
    tier: 4,
    graphId: "instance-kg",
    kind: "instance",
  };
}

function inferTierAndGraph(acc: MutableNodeAcc): {
  readonly tier: OntologyTier;
  readonly graphId: string;
  readonly kind: NodeKind;
} {
  const inferred = inferHeuristicTierAndGraph(acc);
  const tier = acc.explicitTier ?? inferred.tier;
  const graphId =
    acc.explicitGraphId ??
    (acc.explicitTier !== undefined ? defaultGraphIdForTier(tier) : inferred.graphId);
  const kind = acc.explicitKind ?? inferred.kind;
  return { tier, graphId, kind };
}

const SHACL_FIELD_ORDER: Readonly<Record<string, number>> = {
  "sh:path": 0,
  "sh:minCount": 1,
  "sh:maxCount": 2,
  "sh:datatype": 3,
  "sh:class": 4,
  "sh:nodeKind": 5,
  "sh:pattern": 6,
  "sh:message": 99,
};

function formatObjectForConstraint(
  obj: ObjectTerm,
  anonTriplesBySubject: ReadonlyMap<string, readonly RawTriple[]>,
  depth: number,
): string {
  if (obj.kind === "literal") {
    return typeof obj.value === "string"
      ? `"${obj.value}"`
      : String(obj.value);
  }
  const nested = anonTriplesBySubject.get(obj.id);
  if (nested && depth < 4) {
    const nestedParts = nested.map(
      (t) =>
        `${t.predicate.id} ${formatObjectForConstraint(t.object, anonTriplesBySubject, depth + 1)}`,
    );
    return `[${nestedParts.join("; ")}]`;
  }
  return obj.id;
}

function formatBlankNodeConstraint(
  predId: string,
  bnodeTriples: readonly RawTriple[],
  anonTriplesBySubject: ReadonlyMap<string, readonly RawTriple[]>,
): string | null {
  if (predId === "sh:property") {
    const ordered = [...bnodeTriples].sort((a, b) => {
      const ra = SHACL_FIELD_ORDER[a.predicate.id] ?? 50;
      const rb = SHACL_FIELD_ORDER[b.predicate.id] ?? 50;
      return ra !== rb ? ra - rb : 0;
    });
    const parts = ordered.map(
      (t) =>
        `${t.predicate.id} ${formatObjectForConstraint(t.object, anonTriplesBySubject, 0)}`,
    );
    return `sh:property [${parts.join("; ")}]`;
  }

  const isRestriction = bnodeTriples.some(
    (t) =>
      (t.predicate.id === "rdf:type" &&
        t.object.kind === "iri" &&
        t.object.id === "owl:Restriction") ||
      t.predicate.id === "owl:onProperty",
  );
  if (isRestriction) {
    const parts = bnodeTriples
      .filter(
        (t) =>
          !(
            t.predicate.id === "rdf:type" &&
            t.object.kind === "iri" &&
            t.object.id === "owl:Restriction"
          ),
      )
      .map(
        (t) =>
          `${t.predicate.id} ${formatObjectForConstraint(t.object, anonTriplesBySubject, 0)}`,
      );
    return `${predId} owl:Restriction(${parts.join("; ")})`;
  }

  return null;
}

function markReachableAnonBnodes(
  rootId: string,
  anonTriplesBySubject: ReadonlyMap<string, readonly RawTriple[]>,
  consumedAnonBnodes: Set<string>,
): void {
  const stack = [rootId];
  while (stack.length > 0) {
    const currentId = stack.pop()!;
    if (consumedAnonBnodes.has(currentId)) {
      continue;
    }
    consumedAnonBnodes.add(currentId);
    const list = anonTriplesBySubject.get(currentId);
    if (!list) {
      continue;
    }
    for (const triple of list) {
      if (triple.object.kind === "iri" && anonTriplesBySubject.has(triple.object.id)) {
        stack.push(triple.object.id);
      }
    }
  }
}

function appendProperty(
  properties: Record<string, string | number | boolean | string[]>,
  key: string,
  value: LiteralValue,
): void {
  const existing = properties[key];
  if (existing === undefined) {
    properties[key] = value;
    return;
  }
  if (Array.isArray(existing)) {
    existing.push(String(value));
    return;
  }
  properties[key] = [String(existing), String(value)];
}

function compareById(a: { readonly id: string }, b: { readonly id: string }): number {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function sanitizeEdgeSegment(value: string): string {
  return value.replace(/[^A-Za-z0-9_-]/g, "_");
}

/** Parses a bounded Turtle (.ttl) subset into a validated 4-tier OntologySceneDocument. */
export function parseTurtleSubset(
  raw: string,
  limits?: Partial<IngestLimits>,
): ParseResult<OntologySceneDocument> {
  if (typeof raw !== "string") {
    return failTurtle("Turtle payload must be a string.");
  }

  const effectiveLimits = resolveLimits(limits);
  const byteLength = new TextEncoder().encode(raw).length;
  if (byteLength > effectiveLimits.maxPayloadBytes) {
    return failTurtle(
      `Payload size ${byteLength} bytes exceeds limit ${effectiveLimits.maxPayloadBytes} bytes.`,
    );
  }

  let tokens: Token[];
  try {
    tokens = tokenizeTurtle(raw);
  } catch (err) {
    const detail = err instanceof Error ? err.message : "Tokenizer syntax error";
    return failTurtle(`Malformed Turtle syntax: ${detail}`);
  }

  if (tokens.length === 0) {
    return failTurtle("Turtle payload is empty.");
  }

  let parseRes: ReturnType<typeof parseStatements>;
  try {
    parseRes = parseStatements(tokens, effectiveLimits);
  } catch (err) {
    const detail = err instanceof Error ? err.message : "Parser syntax error";
    return failTurtle(`Malformed Turtle syntax: ${detail}`);
  }

  if (parseRes.error) {
    return failTurtle(parseRes.error, parseRes.issues ?? []);
  }

  if (parseRes.triples.length === 0) {
    return failTurtle("Turtle payload contains no RDF statements.");
  }

  const anonTriplesBySubject = new Map<string, RawTriple[]>();
  for (const triple of parseRes.triples) {
    if (parseRes.anonymousBnodeIds.has(triple.subject.id)) {
      const list = anonTriplesBySubject.get(triple.subject.id);
      if (list) {
        list.push(triple);
      } else {
        anonTriplesBySubject.set(triple.subject.id, [triple]);
      }
    }
  }

  const nodeAccMap = new Map<string, MutableNodeAcc>();
  const consumedAnonBnodes = new Set<string>();
  for (const triple of parseRes.triples) {
    if (parseRes.anonymousBnodeIds.has(triple.subject.id)) {
      continue;
    }
    if (triple.object.kind !== "iri" || !parseRes.anonymousBnodeIds.has(triple.object.id)) {
      continue;
    }
    const bnodeTriples = anonTriplesBySubject.get(triple.object.id) ?? [];
    const formatted = formatBlankNodeConstraint(
      triple.predicate.id,
      bnodeTriples,
      anonTriplesBySubject,
    );
    if (formatted !== null) {
      markReachableAnonBnodes(triple.object.id, anonTriplesBySubject, consumedAnonBnodes);
      const subjAcc = getOrCreateAcc(nodeAccMap, triple.subject);
      subjAcc.constraints.push(formatted);
    }
  }

  const edgeCandidates: {
    readonly source: string;
    readonly target: string;
    readonly predicate: string;
    readonly label: string;
  }[] = [];
  let ontologyTitle: string | undefined;

  for (const triple of parseRes.triples) {
    if (consumedAnonBnodes.has(triple.subject.id)) {
      continue;
    }
    const subjAcc = getOrCreateAcc(nodeAccMap, triple.subject);
    const predId = triple.predicate.id;

    if (triple.object.kind === "literal") {
      if (predId === "ogv:tier") {
        const parsedTier =
          typeof triple.object.value === "number"
            ? triple.object.value
            : Number(triple.object.value);
        if (
          Number.isInteger(parsedTier) &&
          (parsedTier === 1 || parsedTier === 2 || parsedTier === 3 || parsedTier === 4)
        ) {
          subjAcc.explicitTier = parsedTier;
        }
      } else if (predId === "ogv:graphId") {
        if (typeof triple.object.value === "string") {
          const trimmed = triple.object.value.trim();
          if (trimmed.length > 0) {
            subjAcc.explicitGraphId = trimmed;
          }
        }
      } else if (predId === "ogv:nodeKind") {
        if (
          typeof triple.object.value === "string" &&
          VALID_NODE_KINDS.has(triple.object.value)
        ) {
          subjAcc.explicitKind = triple.object.value as NodeKind;
        }
      } else if (predId === "rdfs:label") {
        if (subjAcc.label === undefined) {
          subjAcc.label = String(triple.object.value);
        }
        if (subjAcc.isOntologyHeader && ontologyTitle === undefined) {
          ontologyTitle = String(triple.object.value);
        }
      } else if (predId === "rdfs:comment" || predId === "dcterms:description") {
        if (subjAcc.description === undefined) {
          subjAcc.description = String(triple.object.value);
        }
      } else if (predId === "sh:message" || predId === "hosp:constraint") {
        subjAcc.constraints.push(String(triple.object.value));
      } else {
        appendProperty(subjAcc.properties, predId, triple.object.value);
      }
      continue;
    }

    const objRef = triple.object;
    if (consumedAnonBnodes.has(objRef.id)) {
      if (predId === "rdfs:subClassOf") {
        subjAcc.hasSubClassOf = true;
      }
      continue;
    }

    if (predId === "rdf:type") {
      subjAcc.rdfTypes.add(objRef.id);
      if (objRef.id === "owl:Ontology") {
        subjAcc.isOntologyHeader = true;
        if (subjAcc.label && ontologyTitle === undefined) {
          ontologyTitle = subjAcc.label;
        }
        continue;
      }
      if (META_TYPE_IDS.has(objRef.id)) {
        continue;
      }
    }

    if (predId === "rdfs:subClassOf") {
      subjAcc.hasSubClassOf = true;
    }

    getOrCreateAcc(nodeAccMap, objRef);
    edgeCandidates.push({
      source: triple.subject.id,
      target: objRef.id,
      predicate: predId,
      label: triple.predicate.localName || predId,
    });
  }

  const nodes: OntologyNode[] = [];
  const usedGraphTiers = new Map<string, OntologyTier>();

  for (const acc of nodeAccMap.values()) {
    if (acc.isOntologyHeader) {
      continue;
    }
    const { tier, graphId, kind } = inferTierAndGraph(acc);
    if (!usedGraphTiers.has(graphId)) {
      usedGraphTiers.set(graphId, tier);
    }

    const hasProps = Object.keys(acc.properties).length > 0;
    nodes.push({
      id: acc.ref.id,
      ...(acc.ref.uri ? { uri: acc.ref.uri } : {}),
      label: acc.label ?? (acc.ref.localName || acc.ref.id),
      tier,
      graphId,
      kind,
      ...(acc.description ? { description: acc.description } : {}),
      ...(hasProps ? { properties: acc.properties } : {}),
      ...(acc.constraints.length > 0 ? { constraints: acc.constraints } : {}),
    });
  }

  nodes.sort(compareById);

  const graphs: SubgraphDescriptor[] = [...usedGraphTiers.entries()]
    .map(([id, tier]) => {
      const meta = GRAPH_METADATA[id];
      return {
        id,
        label: meta?.label ?? id,
        tier,
        ...(meta ? { domain: meta.domain, description: meta.description } : {}),
        colorToken: `tier-${tier}`,
      };
    })
    .sort((a, b) => (a.tier !== b.tier ? a.tier - b.tier : compareById(a, b)));

  const activeNodeIds = new Set(nodes.map((n) => n.id));
  const seenEdgeKeys = new Set<string>();
  const edges: OntologyEdge[] = [];

  for (const candidate of edgeCandidates) {
    if (!activeNodeIds.has(candidate.source) || !activeNodeIds.has(candidate.target)) {
      continue;
    }
    const dedupeKey = `${candidate.source}\u0000${candidate.predicate}\u0000${candidate.target}`;
    if (seenEdgeKeys.has(dedupeKey)) {
      continue;
    }
    seenEdgeKeys.add(dedupeKey);
    const id = `e-${sanitizeEdgeSegment(candidate.source)}-${sanitizeEdgeSegment(
      candidate.predicate,
    )}-${sanitizeEdgeSegment(candidate.target)}`;
    edges.push({
      id,
      source: candidate.source,
      target: candidate.target,
      predicate: candidate.predicate,
      label: candidate.label,
      directed: true,
    });
  }

  edges.sort(compareById);

  const doc: OntologySceneDocument = {
    schemaVersion: "1.0.0",
    id: "turtle-ontology",
    title: ontologyTitle ?? "Turtle 4-Tier Ontology",
    graphs,
    nodes,
    edges,
  };

  const validation = validateSceneDocument(doc, effectiveLimits);
  if (!validation.ok) {
    return failTurtle(
      validation.issues.map((i) => i.message).join("; "),
      validation.issues,
    );
  }

  return { ok: true, value: doc };
}

export const turtleLoader: OntologyLoaderContract = {
  format: "turtle-ttl",
  parse: parseTurtleSubset,
};
