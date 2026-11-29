import { describe, expect, it } from "vitest";
import { buildHospitalitySampleDocument } from "../../src/ingest/hospitalitySample";
import {
  DEFAULT_INGEST_LIMITS,
  jsonIrLoader,
  parseJsonIr,
  sanitizeExternalUri,
} from "../../src/ingest/loader";
import { loadStackFromString, saveStackToJson } from "../../src/ingest/stackIo";
import { parseTurtleSubset } from "../../src/ingest/turtleLoader";
import { buildDefaultOntologyStack } from "../../src/ingest/ontologyCatalog";

describe("ingest bounds, validation, and URI sanitization (TC-10)", () => {
  it("parses a valid JSON-IR document via parseJsonIr and jsonIrLoader", () => {
    const sample = buildHospitalitySampleDocument();
    const raw = JSON.stringify(sample);

    const parsed = parseJsonIr(raw);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.value.id).toBe(sample.id);
      expect(parsed.value.nodes.length).toBe(sample.nodes.length);
    }

    const viaLoader = jsonIrLoader.parse(raw);
    expect(viaLoader.ok).toBe(true);
    expect(jsonIrLoader.format).toBe("json-ir");
    expect(DEFAULT_INGEST_LIMITS.maxPayloadBytes).toBe(10 * 1024 * 1024);
  });

  it("rejects payloads exceeding maxPayloadBytes before JSON.parse", () => {
    const invalidOversizedJson = "{".repeat(600);
    const result = parseJsonIr(invalidOversizedJson, { maxPayloadBytes: 256 });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.toLowerCase()).toContain("bytes");
      expect(result.error.toLowerCase()).not.toContain("unexpected");
    }

    // Multi-byte UTF-8 characters must be measured in bytes, not UTF-16 code units.
    const multiBytePayload = JSON.stringify({
      schemaVersion: "1.0.0",
      id: "utf8",
      title: "€".repeat(30),
      graphs: [],
      nodes: [],
      edges: [],
    });
    const byteLength = new TextEncoder().encode(multiBytePayload).length;
    expect(parseJsonIr(multiBytePayload, { maxPayloadBytes: byteLength - 1 }).ok).toBe(false);
    expect(parseJsonIr(multiBytePayload, { maxPayloadBytes: byteLength }).ok).toBe(true);
  });

  it("rejects documents exceeding maxNodes or maxEdges with typed ValidationIssues", () => {
    const sample = buildHospitalitySampleDocument();
    const raw = JSON.stringify(sample);

    const nodeLimitRes = parseJsonIr(raw, { maxNodes: 5 });
    expect(nodeLimitRes.ok).toBe(false);
    if (!nodeLimitRes.ok) {
      expect(nodeLimitRes.issues.map((i) => i.code)).toContain("NODE_LIMIT_EXCEEDED");
    }

    const edgeLimitRes = parseJsonIr(raw, { maxEdges: 3 });
    expect(edgeLimitRes.ok).toBe(false);
    if (!edgeLimitRes.ok) {
      expect(edgeLimitRes.issues.map((i) => i.code)).toContain("EDGE_LIMIT_EXCEEDED");
    }
  });

  it("rejects malformed JSON, non-object JSON, and invalid schema/structure without throwing", () => {
    const malformed = parseJsonIr("{bad json");
    expect(malformed.ok).toBe(false);

    for (const nonObject of ["null", "[]", '"string"', "42", "true"]) {
      const res = parseJsonIr(nonObject);
      expect(res.ok).toBe(false);
    }

    const wrongSchema = parseJsonIr(
      JSON.stringify({
        schemaVersion: "2.0.0",
        id: "bad-ver",
        title: "Bad Version",
        graphs: [],
        nodes: [],
        edges: [],
      }),
    );
    expect(wrongSchema.ok).toBe(false);
    if (!wrongSchema.ok) {
      expect(wrongSchema.issues.map((i) => i.code)).toContain("INVALID_SCHEMA_VERSION");
    }

    const missingArrays = parseJsonIr(
      JSON.stringify({
        schemaVersion: "1.0.0",
        id: "missing",
        title: "Missing Arrays",
        graphs: "not-an-array",
        nodes: [],
        edges: [],
      }),
    );
    expect(missingArrays.ok).toBe(false);

    const danglingEdge = parseJsonIr(
      JSON.stringify({
        schemaVersion: "1.0.0",
        id: "dangling",
        title: "Dangling Edge",
        graphs: [{ id: "g1", label: "G1", tier: 1 }],
        nodes: [{ id: "n1", label: "N1", tier: 1, graphId: "g1" }],
        edges: [{ id: "e1", source: "n1", target: "missing", predicate: "ex:rel" }],
      }),
    );
    expect(danglingEdge.ok).toBe(false);
    if (!danglingEdge.ok) {
      expect(danglingEdge.issues.map((i) => i.code)).toContain("DANGLING_TARGET");
    }
  });

  it("sanitizes external URIs to http/https only and rejects dangerous schemes", () => {
    expect(sanitizeExternalUri("https://example.org/ontology/Room_204")).toBe(
      "https://example.org/ontology/Room_204",
    );
    expect(sanitizeExternalUri("  http://example.org/resource?id=1  ")).toBe(
      "http://example.org/resource?id=1",
    );

    expect(sanitizeExternalUri("javascript:alert(1)")).toBeNull();
    expect(sanitizeExternalUri("  JaVaScRiPt:alert(1) ")).toBeNull();
    expect(sanitizeExternalUri("data:text/html,<script>alert(1)</script>")).toBeNull();
    expect(sanitizeExternalUri("vbscript:msgbox(1)")).toBeNull();
    expect(sanitizeExternalUri("file:///etc/passwd")).toBeNull();
    expect(sanitizeExternalUri("ftp://example.org/file")).toBeNull();
    expect(sanitizeExternalUri("/relative/path")).toBeNull();
    expect(sanitizeExternalUri("")).toBeNull();
    expect(sanitizeExternalUri("   ")).toBeNull();
    expect(sanitizeExternalUri(undefined)).toBeNull();
  });

  it("preserves XSS-like strings as inert text data during JSON-IR parsing", () => {
    const xssLabel = '<script>alert("xss")</script>';
    const jsUri = "javascript:alert(1)";
    const raw = JSON.stringify({
      schemaVersion: "1.0.0",
      id: "xss-json-ir",
      title: xssLabel,
      graphs: [{ id: "g1", label: xssLabel, tier: 4 }],
      nodes: [
        {
          id: "n-xss",
          uri: jsUri,
          label: xssLabel,
          tier: 4,
          graphId: "g1",
          kind: "instance",
          description: "<img src=x onerror=alert(1)>",
          properties: { payload: xssLabel },
        },
      ],
      edges: [],
    });

    const parsed = parseJsonIr(raw);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.value.nodes[0]?.label).toBe(xssLabel);
      expect(parsed.value.nodes[0]?.uri).toBe(jsUri);
      expect(sanitizeExternalUri(parsed.value.nodes[0]?.uri)).toBeNull();
    }
  });

  it("rejects malformed optional node fields (constraints, properties, description, kind)", () => {
    const badConstraints = JSON.stringify({
      schemaVersion: "1.0.0",
      id: "bad-opt",
      title: "Bad Optional Fields",
      graphs: [{ id: "g1", label: "G1", tier: 1 }],
      nodes: [
        {
          id: "n1",
          label: "Node 1",
          tier: 1,
          graphId: "g1",
          constraints: "not-an-array",
        },
      ],
      edges: [],
    });
    expect(parseJsonIr(badConstraints).ok).toBe(false);

    const badProperties = JSON.stringify({
      schemaVersion: "1.0.0",
      id: "bad-props",
      title: "Bad Props",
      graphs: [{ id: "g1", label: "G1", tier: 1 }],
      nodes: [
        {
          id: "n1",
          label: "Node 1",
          tier: 1,
          graphId: "g1",
          properties: { nested: { illegal: true } },
        },
      ],
      edges: [],
    });
    expect(parseJsonIr(badProperties).ok).toBe(false);
  });

  it("rejects deeply nested [ ... ] blank nodes, unterminated brackets, and excessive stack bundles safely", () => {
    const deepNested = `@prefix ex: <https://example.org/ex/> .\nex:root ex:p ${"[ ex:q ".repeat(10)}ex:leaf${" ]".repeat(10)} .\n`;
    const defaultDepthRes = parseTurtleSubset(deepNested);
    expect(defaultDepthRes.ok).toBe(false);
    if (!defaultDepthRes.ok) {
      expect(defaultDepthRes.error.toLowerCase()).toContain("depth");
    }

    const customDepthRes = parseTurtleSubset(
      `@prefix ex: <https://example.org/ex/> .\nex:root ex:p [ ex:q [ ex:r [ ex:s ex:leaf ] ] ] .`,
      { maxBlankNodeDepth: 2 },
    );
    expect(customDepthRes.ok).toBe(false);

    const malformedDeepBrackets = `@prefix ex: <https://example.org/ex/> .\nex:root ex:p ${"[ ".repeat(12)}${"] ".repeat(12)} .`;
    expect(parseTurtleSubset(malformedDeepBrackets).ok).toBe(false);

    const unterminatedBracket = `@prefix ex: <https://example.org/ex/> .\nex:root ex:p [ ex:q ex:leaf .`;
    expect(parseTurtleSubset(unterminatedBracket).ok).toBe(false);

    // Pre-check stack-1.0.0 bundle limits before composeStack
    const defaultJson = saveStackToJson(buildDefaultOntologyStack());
    const nodeCap = loadStackFromString(defaultJson, { maxNodes: 3 });
    expect(nodeCap.ok).toBe(false);
    if (!nodeCap.ok) {
      expect(nodeCap.issues.map((i) => i.code)).toContain("NODE_LIMIT_EXCEEDED");
    }

    const edgeCap = loadStackFromString(defaultJson, { maxEdges: 2 });
    expect(edgeCap.ok).toBe(false);
    if (!edgeCap.ok) {
      expect(edgeCap.issues.map((i) => i.code)).toContain("EDGE_LIMIT_EXCEEDED");
    }
  });

  it("treats XSS payloads in SHACL [ ... ] messages and ogv:graphId as inert text", () => {
    const ttl = `
@prefix sh: <http://www.w3.org/ns/shacl#> .
@prefix shacl: <https://example.org/shacl/> .
@prefix ogv: <https://ontology-graph-visualizer.local/ns#> .
@prefix hosp: <https://example.org/hosp/> .

shacl:XssShape a sh:NodeShape ;
  ogv:tier 3 ;
  ogv:graphId "<script>alert(1)</script>" ;
  sh:property [
    sh:path hosp:code ;
    sh:message "<img src=x onerror=alert(1)>"
  ] .
`;
    const parsed = parseTurtleSubset(ttl);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.value.nodes[0]?.graphId).toBe("<script>alert(1)</script>");
      expect(parsed.value.nodes[0]?.constraints?.[0]).toContain(
        "<img src=x onerror=alert(1)>",
      );
    }
  });
});
