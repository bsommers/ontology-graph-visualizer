import { describe, expect, it } from "vitest";
import { buildDefaultOntologyStack } from "../../src/ingest/ontologyCatalog";
import { buildSaasDevOpsStack } from "../../src/ingest/saasDevOpsStack";
import { loadStackFromString, saveStackToJson } from "../../src/ingest/stackIo";

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

function baseBundle(): Json {
  return {
    schemaVersion: "stack-1.0.0",
    stack: {
      id: "shapes",
      title: "Shapes",
      tier1Foundation: {
        id: "t1",
        name: "T1",
        tier: 1,
        graphs: [{ id: "g1", label: "G1", tier: 1 }],
        nodes: [
          { id: "n1", label: "One", tier: 1, graphId: "g1" },
          { id: "n2", label: "Two", tier: 1, graphId: "g1" },
        ],
        edges: [{ id: "e1", source: "n1", target: "n2", predicate: "ex:rel" }],
      },
      tier2Middle: [],
      tier3Domains: [],
      tier4Graphs: [
        {
          id: "t4",
          name: "T4",
          tier: 4,
          graphs: [{ id: "g4", label: "G4", tier: 4 }],
          nodes: [{ id: "n4", label: "Four", tier: 4, graphId: "g4" }],
          edges: [],
        },
      ],
      crossLayerLinks: [{ id: "x1", source: "n4", target: "n1", predicate: "ex:x" }],
    },
  };
}

function load(mutate: (bundle: Json) => void) {
  const bundle = baseBundle();
  mutate(bundle);
  return loadStackFromString(JSON.stringify(bundle));
}

describe("CR-01 null optionals become absent on stack-1.0.0 load", () => {
  it("drops null optional keys and leaves no null in the composed document", () => {
    const result = load((b) => {
      Object.assign(b.stack.tier1Foundation.nodes[0], {
        uri: null,
        kind: null,
        description: null,
        sourceRef: null,
        properties: null,
        constraints: null,
      });
      Object.assign(b.stack.tier1Foundation.edges[0], {
        label: null,
        directed: null,
        metadata: null,
      });
      Object.assign(b.stack.crossLayerLinks[0], { label: null, directed: null, metadata: null });
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const node = result.value.tier1Foundation.nodes[0]!;
    for (const key of ["uri", "kind", "description", "sourceRef", "properties", "constraints"]) {
      expect(key in node).toBe(false);
    }
    const edge = result.value.tier1Foundation.edges[0]!;
    const link = result.value.crossLayerLinks[0]!;
    for (const key of ["label", "directed", "metadata"]) {
      expect(key in edge).toBe(false);
      expect(key in link).toBe(false);
    }
    expect(JSON.stringify(result.value)).not.toContain("null");
  });

  it("still loads a node whose label is the empty string", () => {
    const result = load((b) => {
      b.stack.tier1Foundation.nodes[0].label = "";
    });
    expect(result.ok).toBe(true);
  });
});

describe("CR-01 wrong-typed entities are refused with a located error", () => {
  const cases: ReadonlyArray<[string, (b: Json) => void, string]> = [
    ["node uri 42", (b) => (b.stack.tier1Foundation.nodes[0].uri = 42), 'module "t1" at nodes[0]'],
    ["node label missing", (b) => delete b.stack.tier1Foundation.nodes[1].label, 'module "t1" at nodes[1]'],
    ["node label 5", (b) => (b.stack.tier1Foundation.nodes[0].label = 5), "nodes[0]"],
    ["node tier string", (b) => (b.stack.tier1Foundation.nodes[0].tier = "1"), "nodes[0]"],
    ["node kind bogus", (b) => (b.stack.tier1Foundation.nodes[0].kind = "bogus"), "nodes[0]"],
    [
      "node property null value",
      (b) => (b.stack.tier1Foundation.nodes[0].properties = { a: null }),
      "nodes[0]",
    ],
    ["node entry null", (b) => (b.stack.tier1Foundation.nodes[1] = null), 'module "t1" at nodes[1]'],
    ["node entry array", (b) => (b.stack.tier1Foundation.nodes[0] = []), "nodes[0]"],
    ["edge label 7", (b) => (b.stack.tier1Foundation.edges[0].label = 7), 'module "t1" at edges[0]'],
    ["edge predicate missing", (b) => delete b.stack.tier1Foundation.edges[0].predicate, "edges[0]"],
    ["edge source number", (b) => (b.stack.tier1Foundation.edges[0].source = 3), "edges[0]"],
    ["link null", (b) => (b.stack.crossLayerLinks[0] = null), "crossLayerLinks[0]"],
    ["link label 7", (b) => (b.stack.crossLayerLinks[0].label = 7), "crossLayerLinks[0]"],
    ["link id missing", (b) => delete b.stack.crossLayerLinks[0].id, "crossLayerLinks[0]"],
    ["tier4 node uri 42", (b) => (b.stack.tier4Graphs[0].nodes[0].uri = 42), 'module "t4" at nodes[0]'],
  ];

  it.each(cases)("%s", (_name, mutate, located) => {
    const result = load(mutate);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain(located);
  });

  it("names the node id when the id is a string", () => {
    const result = load((b) => (b.stack.tier1Foundation.nodes[0].uri = 42));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain("n1");
    expect(result.error).toContain("Invalid node in module");
  });

  it("uses the documented prefixes for edges and links", () => {
    const edge = load((b) => (b.stack.tier1Foundation.edges[0].label = 7));
    const link = load((b) => (b.stack.crossLayerLinks[0].label = 7));
    expect(!edge.ok && edge.error).toContain("Invalid edge in module");
    expect(!link.ok && link.error).toContain("Invalid cross-layer link at");
  });
});

describe("CR-01 round trip and Scene-IR path", () => {
  it("re-saves the default and SaaS preset stacks byte-identically", () => {
    for (const stack of [buildDefaultOntologyStack(), buildSaasDevOpsStack()]) {
      const saved = saveStackToJson(stack);
      const loaded = loadStackFromString(saved);
      expect(loaded.ok).toBe(true);
      if (!loaded.ok) return;
      expect(saveStackToJson(loaded.value)).toBe(saved);
    }
  });

  it("keeps rejecting null optionals in Scene-IR JSON", () => {
    const doc = {
      schemaVersion: "1.0.0",
      id: "d",
      title: "D",
      graphs: [{ id: "g1", label: "G1", tier: 1 }],
      nodes: [{ id: "n1", label: "One", tier: 1, graphId: "g1", uri: null }],
      edges: [],
    };
    expect(loadStackFromString(JSON.stringify(doc)).ok).toBe(false);
  });
});
