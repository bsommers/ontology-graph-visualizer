import { describe, expect, it } from "vitest";
import {
  classifyEdge,
  collectSceneWarnings,
  getNodeDetail,
  isCrossTierEdge,
  validateGraphModel,
  validateSceneDocument,
  type OntologyGraphModel,
  type OntologySceneDocument,
  type OntologyTier,
} from "../../src/index";

const VALID_FOUR_TIER_GRAPH: OntologyGraphModel = {
  nodes: [
    { id: "bfo:MaterialEntity", label: "MaterialEntity", tier: 1, graphId: "bfo" },
    { id: "cco:Facility", label: "Facility", tier: 2, graphId: "cco" },
    { id: "hosp:Room", label: "Room", tier: 3, graphId: "hosp-domain" },
    { id: "inst:Room_204", label: "Room 204", tier: 4, graphId: "hotel-ops" },
    { id: "inst:Room_205", label: "Room 205", tier: 4, graphId: "hotel-ops" },
  ],
  edges: [
    {
      id: "e1",
      source: "cco:Facility",
      target: "bfo:MaterialEntity",
      predicate: "rdfs:subClassOf",
    },
    {
      id: "e2",
      source: "hosp:Room",
      target: "cco:Facility",
      predicate: "rdfs:subClassOf",
    },
    {
      id: "e3",
      source: "inst:Room_204",
      target: "hosp:Room",
      predicate: "rdf:type",
    },
    {
      id: "e4",
      source: "inst:Room_204",
      target: "inst:Room_205",
      predicate: "hosp:adjoinsRoom",
    },
  ],
};

const VALID_SCENE_DOCUMENT: OntologySceneDocument = {
  schemaVersion: "1.0.0",
  id: "hospitality-mini",
  title: "Hospitality Mini Scene",
  graphs: [
    { id: "bfo-core", label: "BFO Core", tier: 1 },
    { id: "cco-bridge", label: "CCO Bridge", tier: 2 },
    { id: "iot-sec-domain", label: "IoT & Security Domain", tier: 3 },
    { id: "hotel-ops", label: "Hotel Operations", tier: 4 },
    { id: "smart-building-iot", label: "Smart Building IoT", tier: 4 },
  ],
  nodes: [
    {
      id: "bfo:InformationContentEntity",
      label: "InformationContentEntity",
      tier: 1,
      graphId: "bfo-core",
      kind: "class",
      properties: {},
    },
    {
      id: "cco:AuthenticationToken",
      label: "AuthenticationToken",
      tier: 2,
      graphId: "cco-bridge",
      kind: "class",
      properties: {},
    },
    {
      id: "hosp:MobileKey",
      label: "MobileKey",
      tier: 3,
      graphId: "iot-sec-domain",
      kind: "class",
      properties: {},
    },
    {
      id: "Door_Lock_204",
      label: "Door Lock 204",
      tier: 4,
      graphId: "smart-building-iot",
      kind: "instance",
      properties: { status: "locked" },
    },
    {
      id: "guest_jane_doe",
      label: "Jane Doe",
      tier: 4,
      graphId: "hotel-ops",
      kind: "instance",
      properties: { loyaltyTier: "Gold" },
    },
    {
      id: "MobileKey_441",
      label: "MobileKey 441",
      tier: 4,
      graphId: "smart-building-iot",
      kind: "instance",
      properties: { isActive: true },
    },
  ],
  edges: [
    {
      id: "e-cco-bfo",
      source: "cco:AuthenticationToken",
      target: "bfo:InformationContentEntity",
      predicate: "rdfs:subClassOf",
      directed: true,
    },
    {
      id: "e-dom-cco",
      source: "hosp:MobileKey",
      target: "cco:AuthenticationToken",
      predicate: "rdfs:subClassOf",
      directed: true,
    },
    {
      id: "e-key-type",
      source: "MobileKey_441",
      target: "hosp:MobileKey",
      predicate: "rdf:type",
      directed: true,
    },
    {
      id: "e-key-lock",
      source: "MobileKey_441",
      target: "Door_Lock_204",
      predicate: "hosp:unlocksDevice",
      directed: true,
    },
    {
      id: "e-key-guest",
      source: "MobileKey_441",
      target: "guest_jane_doe",
      predicate: "hosp:issuedTo",
      directed: true,
    },
    {
      id: "e-guest-key",
      source: "guest_jane_doe",
      target: "MobileKey_441",
      predicate: "hosp:holdsCredential",
      directed: true,
    },
  ],
};

describe("ontology graph model", () => {
  it("accepts a valid 4-tier interconnected multi-graph", () => {
    expect(validateGraphModel(VALID_FOUR_TIER_GRAPH)).toEqual({
      ok: true,
      errors: [],
    });
  });

  it("identifies cross-tier vs intra-tier edges accurately", () => {
    expect(
      isCrossTierEdge(VALID_FOUR_TIER_GRAPH, VALID_FOUR_TIER_GRAPH.edges[2]),
    ).toBe(true);
    expect(
      isCrossTierEdge(VALID_FOUR_TIER_GRAPH, VALID_FOUR_TIER_GRAPH.edges[3]),
    ).toBe(false);
    expect(
      isCrossTierEdge(VALID_FOUR_TIER_GRAPH, {
        id: "missing",
        source: "unknown",
        target: "inst:Room_204",
        predicate: "rdf:type",
      }),
    ).toBe(false);
  });

  it("rejects duplicate node IDs, empty IDs, and out-of-range tiers", () => {
    const result = validateGraphModel({
      nodes: [
        { id: "", label: "Blank", tier: 1, graphId: "bfo" },
        { id: "dup", label: "First", tier: 1, graphId: "bfo" },
        { id: "dup", label: "Second", tier: 2, graphId: "cco" },
        {
          id: "bad-tier",
          label: "Bad Tier",
          tier: 5 as unknown as OntologyTier,
          graphId: "unknown",
        },
      ],
      edges: [],
    });

    expect(result.ok).toBe(false);
    expect(result.errors).toEqual([
      "Node has empty id.",
      'Duplicate node id: "dup".',
      'Node "bad-tier" has invalid tier: 5.',
    ]);
  });

  it("rejects duplicate edge IDs and dangling source or target references", () => {
    const result = validateGraphModel({
      nodes: [{ id: "n1", label: "Node 1", tier: 1, graphId: "bfo" }],
      edges: [
        { id: "", source: "n1", target: "n1", predicate: "self" },
        { id: "e1", source: "n1", target: "n1", predicate: "self" },
        { id: "e1", source: "missing-src", target: "missing-dst", predicate: "p" },
      ],
    });

    expect(result.ok).toBe(false);
    expect(result.errors).toEqual([
      "Edge has empty id.",
      'Duplicate edge id: "e1".',
      'Edge "e1" references missing source "missing-src".',
      'Edge "e1" references missing target "missing-dst".',
    ]);
  });
});

describe("ontology scene document (TC-06, TC-09)", () => {
  it("validates a valid OntologySceneDocument", () => {
    expect(validateSceneDocument(VALID_SCENE_DOCUMENT)).toEqual({
      ok: true,
      issues: [],
    });
  });

  it("classifies intra-graph, inter-graph, cross-tier, and missing edges (TC-06)", () => {
    expect(classifyEdge(VALID_SCENE_DOCUMENT, VALID_SCENE_DOCUMENT.edges[2])).toBe(
      "cross-tier",
    );
    expect(classifyEdge(VALID_SCENE_DOCUMENT, VALID_SCENE_DOCUMENT.edges[3])).toBe(
      "intra-graph",
    );
    expect(classifyEdge(VALID_SCENE_DOCUMENT, VALID_SCENE_DOCUMENT.edges[4])).toBe(
      "inter-graph",
    );
    expect(
      classifyEdge(VALID_SCENE_DOCUMENT, {
        id: "missing",
        source: "MobileKey_441",
        target: "nonexistent",
        predicate: "rdf:type",
        directed: true,
      }),
    ).toBeNull();
  });

  it("extracts grouped edges and cross-tier lineage for getNodeDetail (TC-06)", () => {
    const detail = getNodeDetail(VALID_SCENE_DOCUMENT, "MobileKey_441");
    expect(detail).not.toBeNull();
    expect(detail?.node.id).toBe("MobileKey_441");
    expect(detail?.graph?.id).toBe("smart-building-iot");

    expect(detail?.outgoing["intra-graph"].map((e) => e.id)).toEqual(["e-key-lock"]);
    expect(detail?.outgoing["inter-graph"].map((e) => e.id)).toEqual(["e-key-guest"]);
    expect(detail?.outgoing["cross-tier"].map((e) => e.id)).toEqual(["e-key-type"]);

    expect(detail?.incoming["intra-graph"]).toEqual([]);
    expect(detail?.incoming["inter-graph"].map((e) => e.id)).toEqual(["e-guest-key"]);
    expect(detail?.incoming["cross-tier"]).toEqual([]);

    expect(detail?.tierLineage[1].map((n) => n.id)).toEqual([
      "bfo:InformationContentEntity",
    ]);
    expect(detail?.tierLineage[2].map((n) => n.id)).toEqual([
      "cco:AuthenticationToken",
    ]);
    expect(detail?.tierLineage[3].map((n) => n.id)).toEqual(["hosp:MobileKey"]);
    expect(detail?.tierLineage[4]).toEqual([]);

    expect(getNodeDetail(VALID_SCENE_DOCUMENT, "unknown-node")).toBeNull();
  });

  it("handles cyclic cross-tier lineage safely and sorts deterministically (TC-06)", () => {
    const cyclicDoc: OntologySceneDocument = {
      schemaVersion: "1.0.0",
      id: "cyclic-doc",
      title: "Cyclic Cross-Tier Test",
      graphs: [
        { id: "g2", label: "G2", tier: 2 },
        { id: "g3", label: "G3", tier: 3 },
        { id: "g4", label: "G4", tier: 4 },
      ],
      nodes: [
        { id: "n2_b", label: "N2 B", tier: 2, graphId: "g2", kind: "class", properties: {} },
        { id: "n2_a", label: "N2 A", tier: 2, graphId: "g2", kind: "class", properties: {} },
        { id: "n3", label: "N3", tier: 3, graphId: "g3", kind: "class", properties: {} },
        { id: "n4", label: "N4", tier: 4, graphId: "g4", kind: "instance", properties: {} },
      ],
      edges: [
        { id: "c1", source: "n4", target: "n3", predicate: "rdf:type", directed: true },
        { id: "c2", source: "n3", target: "n2_b", predicate: "rdfs:subClassOf", directed: true },
        { id: "c3", source: "n3", target: "n2_a", predicate: "rdfs:subClassOf", directed: true },
        { id: "c4", source: "n2_b", target: "n4", predicate: "cycle:back", directed: true },
      ],
    };

    const detail = getNodeDetail(cyclicDoc, "n4");
    expect(detail).not.toBeNull();
    expect(detail?.tierLineage[1]).toEqual([]);
    expect(detail?.tierLineage[2].map((n) => n.id)).toEqual(["n2_a", "n2_b"]);
    expect(detail?.tierLineage[3].map((n) => n.id)).toEqual(["n3"]);
    expect(detail?.tierLineage[4]).toEqual([]);
  });

  it("rejects invalid schemaVersion, unknown graphId, invalid tiers, duplicate/empty IDs, and dangling edges (TC-09)", () => {
    const invalidDoc: OntologySceneDocument = {
      schemaVersion: "2.0.0" as unknown as "1.0.0",
      id: "bad-doc",
      title: "Bad Doc",
      graphs: [
        { id: "g1", label: "G1", tier: 1 },
        { id: "g-bad-tier", label: "Bad Graph Tier", tier: 0 as unknown as OntologyTier },
      ],
      nodes: [
        { id: "", label: "Empty", tier: 1, graphId: "g1", kind: "class", properties: {} },
        { id: "dup", label: "Dup1", tier: 1, graphId: "g1", kind: "class", properties: {} },
        { id: "dup", label: "Dup2", tier: 1, graphId: "g1", kind: "class", properties: {} },
        {
          id: "nan-tier",
          label: "NaN Tier",
          tier: Number.NaN as unknown as OntologyTier,
          graphId: "g1",
          kind: "class",
          properties: {},
        },
        {
          id: "orphan-graph",
          label: "Orphan",
          tier: 2,
          graphId: "missing-graph",
          kind: "class",
          properties: {},
        },
      ],
      edges: [
        { id: "", source: "dup", target: "dup", predicate: "p", directed: true },
        { id: "e1", source: "dup", target: "dup", predicate: "p", directed: true },
        {
          id: "e1",
          source: "missing-src",
          target: "missing-dst",
          predicate: "p",
          directed: true,
        },
      ],
    };

    const result = validateSceneDocument(invalidDoc);
    expect(result.ok).toBe(false);
    expect(result.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "INVALID_SCHEMA_VERSION" }),
        expect.objectContaining({ code: "INVALID_TIER", entityId: "g-bad-tier" }),
        expect.objectContaining({ code: "EMPTY_NODE_ID", entityId: "" }),
        expect.objectContaining({ code: "DUPLICATE_NODE_ID", entityId: "dup" }),
        expect.objectContaining({ code: "INVALID_TIER", entityId: "nan-tier" }),
        expect.objectContaining({ code: "UNKNOWN_GRAPH_ID", entityId: "orphan-graph" }),
        expect.objectContaining({ code: "EMPTY_EDGE_ID", entityId: "" }),
        expect.objectContaining({ code: "DUPLICATE_EDGE_ID", entityId: "e1" }),
        expect.objectContaining({ code: "DANGLING_SOURCE", entityId: "e1" }),
        expect.objectContaining({ code: "DANGLING_TARGET", entityId: "e1" }),
      ]),
    );
  });

  it("rejects NODE_GRAPH_TIER_MISMATCH and collects self-loop/duplicate-triple warnings", () => {
    const mismatchDoc: OntologySceneDocument = {
      schemaVersion: "1.0.0",
      id: "mismatch-doc",
      title: "Mismatch Doc",
      graphs: [{ id: "g4", label: "Tier 4 Graph", tier: 4 }],
      nodes: [
        {
          id: "n-bad",
          label: "Bad Tier Node",
          tier: 1,
          graphId: "g4",
          kind: "class",
          properties: {},
        },
        {
          id: "n-ok",
          label: "OK Node",
          tier: 4,
          graphId: "g4",
          kind: "instance",
          properties: {},
        },
      ],
      edges: [
        {
          id: "e-self",
          source: "n-ok",
          target: "n-ok",
          predicate: "ex:self",
          directed: true,
        },
        {
          id: "e-dup-1",
          source: "n-bad",
          target: "n-ok",
          predicate: "ex:rel",
          directed: true,
        },
        {
          id: "e-dup-2",
          source: "n-bad",
          target: "n-ok",
          predicate: "ex:rel",
          directed: true,
        },
      ],
    };

    const validation = validateSceneDocument(mismatchDoc);
    expect(validation.ok).toBe(false);
    expect(validation.issues).toEqual([
      expect.objectContaining({
        code: "NODE_GRAPH_TIER_MISMATCH",
        severity: "error",
        entityId: "n-bad",
      }),
    ]);

    const warnings = collectSceneWarnings(mismatchDoc);
    expect(warnings).toEqual([
      expect.objectContaining({
        code: "SELF_LOOP_EDGE",
        severity: "warning",
        entityId: "e-self",
      }),
      expect.objectContaining({
        code: "DUPLICATE_TRIPLE_EDGE",
        severity: "warning",
        entityId: "e-dup-2",
      }),
    ]);
  });
});
