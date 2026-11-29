import { describe, expect, it } from "vitest";
import {
  applyTransaction,
  buildDefaultOntologyStack,
  createEdge,
  createNode,
  getNodeDetail,
  validateSceneDocument,
  type OntologyEdge,
  type OntologyNode,
  type OntologySceneDocument,
} from "../../src/index";

function makeSyntheticDoc(nodeCount: number, edgeCount: number): OntologySceneDocument {
  const nodes: OntologyNode[] = [];
  for (let i = 0; i < nodeCount; i += 1) {
    nodes.push({
      id: `n-${i}`,
      label: `Node ${i}`,
      tier: 1,
      graphId: "g1",
      kind: "class",
      properties: {},
    });
  }
  const edges: OntologyEdge[] = [];
  for (let i = 0; i < edgeCount; i += 1) {
    const src = nodeCount > 0 ? `n-${i % nodeCount}` : "missing";
    const dst = nodeCount > 0 ? `n-${(i + 1) % nodeCount}` : "missing";
    edges.push({
      id: `e-${i}`,
      source: src,
      target: dst,
      predicate: "ex:rel",
      directed: true,
    });
  }
  return {
    schemaVersion: "1.0.0",
    id: "bounds-test",
    title: "Bounds Test",
    graphs: [{ id: "g1", label: "G1", tier: 1 }],
    nodes,
    edges,
  };
}

describe("model bounds and untrusted strings (TC-10)", () => {
  it("accepts documents at the exact node and edge limits", () => {
    const doc = makeSyntheticDoc(5, 8);
    expect(validateSceneDocument(doc, { maxNodes: 5, maxEdges: 8 })).toEqual({
      ok: true,
      issues: [],
    });
  });

  it("rejects documents exceeding custom node or edge limits", () => {
    const overNodes = makeSyntheticDoc(6, 2);
    const nodeRes = validateSceneDocument(overNodes, { maxNodes: 5, maxEdges: 10 });
    expect(nodeRes.ok).toBe(false);
    expect(nodeRes.issues).toEqual([
      expect.objectContaining({ code: "NODE_LIMIT_EXCEEDED" }),
    ]);

    const overEdges = makeSyntheticDoc(3, 11);
    const edgeRes = validateSceneDocument(overEdges, { maxNodes: 10, maxEdges: 10 });
    expect(edgeRes.ok).toBe(false);
    expect(edgeRes.issues).toEqual([
      expect.objectContaining({ code: "EDGE_LIMIT_EXCEEDED" }),
    ]);

    const overBoth = makeSyntheticDoc(6, 11);
    const bothRes = validateSceneDocument(overBoth, { maxNodes: 5, maxEdges: 10 });
    expect(bothRes.ok).toBe(false);
    expect(bothRes.issues.map((i) => i.code)).toEqual([
      "NODE_LIMIT_EXCEEDED",
      "EDGE_LIMIT_EXCEEDED",
    ]);
  });

  it("enforces default 10,000 node and 40,000 edge limits", () => {
    const overDefaultNodes = makeSyntheticDoc(10_001, 0);
    const resNodes = validateSceneDocument(overDefaultNodes);
    expect(resNodes.ok).toBe(false);
    expect(resNodes.issues.map((i) => i.code)).toEqual(["NODE_LIMIT_EXCEEDED"]);

    const overDefaultEdges = makeSyntheticDoc(2, 40_001);
    const resEdges = validateSceneDocument(overDefaultEdges);
    expect(resEdges.ok).toBe(false);
    expect(resEdges.issues.map((i) => i.code)).toEqual(["EDGE_LIMIT_EXCEEDED"]);
  });

  it("preserves potentially malicious HTML/URI strings inertly without executing or stripping", () => {
    const xssLabel = '<script>alert("xss")</script>';
    const jsUri = "javascript:alert(1)";
    const doc: OntologySceneDocument = {
      schemaVersion: "1.0.0",
      id: "xss-test",
      title: "XSS Test",
      graphs: [{ id: "g1", label: xssLabel, tier: 4 }],
      nodes: [
        {
          id: "xss-node",
          uri: jsUri,
          label: xssLabel,
          tier: 4,
          graphId: "g1",
          kind: "instance",
          description: "<img src=x onerror=alert(1)>",
          properties: { raw: jsUri },
        },
      ],
      edges: [],
    };

    expect(validateSceneDocument(doc)).toEqual({ ok: true, issues: [] });
    const detail = getNodeDetail(doc, "xss-node");
    expect(detail?.node.label).toBe(xssLabel);
    expect(detail?.node.uri).toBe(jsUri);
  });

  it("enforces ModelLimits in editorCommands before allocating nodes or edges", () => {
    const stack = buildDefaultOntologyStack();
    const currentNodeCount = stack.tier1Foundation.nodes.length +
      stack.tier2Middle.reduce((acc, m) => acc + m.nodes.length, 0) +
      stack.tier3Domains.reduce((acc, m) => acc + m.nodes.length, 0) +
      stack.tier4Graphs.reduce((acc, m) => acc + m.nodes.length, 0);

    const overNodes = createNode(
      stack,
      { tier: 4, graphId: "hotel-ops", label: "Over Limit Node" },
      { limits: { maxNodes: currentNodeCount } },
    );
    expect(overNodes.ok).toBe(false);
    if (!overNodes.ok) {
      expect(overNodes.issues[0]?.code).toBe("NODE_LIMIT_EXCEEDED");
    }

    const overEdges = createEdge(
      stack,
      { source: "Room_204", target: "Room_205", predicate: "hosp:rel" },
      { limits: { maxEdges: 1 } },
    );
    expect(overEdges.ok).toBe(false);
    if (!overEdges.ok) {
      expect(overEdges.issues[0]?.code).toBe("EDGE_LIMIT_EXCEEDED");
    }

    const overTx = applyTransaction(
      stack,
      [
        {
          type: "create-node",
          input: { tier: 4, graphId: "hotel-ops", label: "<script>alert(1)</script>" },
        },
      ],
      { limits: { maxNodes: currentNodeCount } },
    );
    expect(overTx.ok).toBe(false);
  });
});
