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
  | { readonly type: "comma"; readonly pos: number };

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
const SH_NODE_SHAPE_IRI = "http://www.w3.org/ns/shacl#NodeShape";
const SH_PROP_SHAPE_IRI = "http://www.w3.org/ns/shacl#PropertyShape";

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
  [SH_NODE_SHAPE_IRI]: "sh:NodeShape",
  [SH_PROP_SHAPE_IRI]: "sh:PropertyShape",
};

const META_TYPE_IDS = new Set<string>([
  "owl:Class",
  "rdfs:Class",
  "owl:NamedIndividual",
  "owl:ObjectProperty",
  "owl:DatatypeProperty",
  "owl:AnnotationProperty",
  "owl:Ontology",
  "sh:NodeShape",
  "sh:PropertyShape",
]);

const IOT_SEC_NAME_RE =
  /(?:Lock|HVAC|Lighting|Key|VLAN|IoT|Security|Rule|Policy|Sensor|Device|Token|Firewall|Audit)/i;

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
  return isWhitespace(ch) || ch === ";" || ch === "," || ch === "#" || ch === "<" || ch === '"';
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

    if (ch === "(" || ch === ")" || ch === "[" || ch === "]") {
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
): { readonly triples: RawTriple[]; readonly error?: string; readonly issues?: readonly ValidationIssue[] } {
  const prefixes = new Map<string, string>();
  const triples: RawTriple[] = [];
  const seenSubjects = new Set<string>();
  let objectEdgeCount = 0;
  let cursor = 0;

  const peek = (): Token | undefined => tokens[cursor];
  const consume = (): Token => {
    const tok = tokens[cursor];
    cursor += 1;
    return tok;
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
    const subjTok = consume();
    if (subjTok.type !== "iri" && subjTok.type !== "qname" && subjTok.type !== "bnode") {
      throw new Error(`Expected subject IRI or prefixed name at offset ${subjTok.pos}.`);
    }
    const subject = resolveTerm(subjTok, prefixes);
    seenSubjects.add(subject.id);

    // Predicate-object list
    let parsedPredicates = 0;
    while (cursor < tokens.length) {
      const next = peek();
      if (next?.type === "dot" && parsedPredicates > 0) {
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
        if (objTok.type === "iri" || objTok.type === "qname" || objTok.type === "bnode") {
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

        // O(1) early bailout on huge node/edge counts
        if (seenSubjects.size > limits.maxNodes) {
          const msg = `Node count exceeds limit ${limits.maxNodes}.`;
          return {
            triples,
            error: msg,
            issues: [{ code: "NODE_LIMIT_EXCEEDED", message: msg, entityId: "turtle-ontology" }],
          };
        }
        if (objectEdgeCount > limits.maxEdges) {
          const msg = `Edge count ${objectEdgeCount} exceeds limit ${limits.maxEdges}.`;
          return {
            triples,
            error: msg,
            issues: [{ code: "EDGE_LIMIT_EXCEEDED", message: msg, entityId: "turtle-ontology" }],
          };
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

    const endTok = peek();
    if (!endTok || endTok.type !== "dot") {
      throw new Error(`Unterminated statement for "${subject.id}"; expected ".".`);
    }
    consume();
  }

  return { triples };
}

interface MutableNodeAcc {
  readonly ref: TermRef;
  label?: string;
  description?: string;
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

function inferTierAndGraph(acc: MutableNodeAcc): {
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

  if (prefix === "cco" || id.startsWith("cco:")) {
    return {
      tier: 2,
      graphId: "cco-bridge",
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

  if (
    prefix === "hosp" ||
    prefix === "iot" ||
    prefix === "sec" ||
    isExplicitClass ||
    isProperty ||
    acc.hasSubClassOf
  ) {
    const graphId =
      prefix === "iot" || prefix === "sec" || IOT_SEC_NAME_RE.test(localName)
        ? "iot-sec-domain"
        : "hosp-domain";
    const kind: NodeKind = isProperty ? "property" : "class";
    return { tier: 3, graphId, kind };
  }

  return {
    tier: 4,
    graphId: "instance-kg",
    kind: "instance",
  };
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

  const nodeAccMap = new Map<string, MutableNodeAcc>();
  const edgeCandidates: {
    readonly source: string;
    readonly target: string;
    readonly predicate: string;
    readonly label: string;
  }[] = [];
  let ontologyTitle: string | undefined;

  for (const triple of parseRes.triples) {
    const subjAcc = getOrCreateAcc(nodeAccMap, triple.subject);
    const predId = triple.predicate.id;

    if (triple.object.kind === "literal") {
      if (predId === "rdfs:label") {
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
    usedGraphTiers.set(graphId, tier);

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
