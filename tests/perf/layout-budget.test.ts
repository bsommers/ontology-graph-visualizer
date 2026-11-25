import { describe, expect, it } from "vitest";
import { computeSceneLayout } from "../../src/layout/plateTreeLayout";
import type {
  OntologyEdge,
  OntologyNode,
  OntologySceneDocument,
  OntologyTier,
  SubgraphDescriptor,
} from "../../src/model/ontologyGraph";

function buildSyntheticDocument(nodeCount: number, edgeCount: number): OntologySceneDocument {
  const tiers: readonly OntologyTier[] = [1, 2, 3, 4];
  const graphs: SubgraphDescriptor[] = [
    { id: "g-t1-a", label: "T1 A", tier: 1 },
    { id: "g-t2-a", label: "T2 A", tier: 2 },
    { id: "g-t3-a", label: "T3 A", tier: 3 },
    { id: "g-t3-b", label: "T3 B", tier: 3 },
    { id: "g-t4-a", label: "T4 A", tier: 4 },
    { id: "g-t4-b", label: "T4 B", tier: 4 },
    { id: "g-t4-c", label: "T4 C", tier: 4 },
  ];

  const graphsByTier: Record<OntologyTier, readonly string[]> = {
    1: ["g-t1-a"],
    2: ["g-t2-a"],
    3: ["g-t3-a", "g-t3-b"],
    4: ["g-t4-a", "g-t4-b", "g-t4-c"],
  };

  const nodes: OntologyNode[] = new Array(nodeCount);
  for (let i = 0; i < nodeCount; i += 1) {
    const tier = tiers[i % tiers.length];
    const tierGraphs = graphsByTier[tier];
    const graphId = tierGraphs[i % tierGraphs.length];
    nodes[i] = {
      id: `n_${i}`,
      label: `Node ${i}`,
      tier,
      graphId,
      kind: tier === 4 ? "instance" : "class",
    };
  }

  const edges: OntologyEdge[] = new Array(edgeCount);
  for (let i = 0; i < edgeCount; i += 1) {
    const srcIdx = i % nodeCount;
    const dstIdx = (i * 7 + 1) % nodeCount;
    edges[i] = {
      id: `e_${i}`,
      source: `n_${srcIdx}`,
      target: `n_${dstIdx}`,
      predicate: "rel:linksTo",
    };
  }

  return {
    schemaVersion: "1.0.0",
    id: `perf-${nodeCount}-${edgeCount}`,
    title: "Perf Synthetic Graph",
    graphs,
    nodes,
    edges,
  };
}

function assertAllCoordinatesFinite(layout: ReturnType<typeof computeSceneLayout>): void {
  for (const node of Object.values(layout.nodes)) {
    expect(Number.isFinite(node.position.x)).toBe(true);
    expect(Number.isFinite(node.position.y)).toBe(true);
    expect(Number.isFinite(node.position.z)).toBe(true);
  }
  for (const edge of layout.edges) {
    for (const pt of edge.controlPoints) {
      expect(Number.isFinite(pt.x)).toBe(true);
      expect(Number.isFinite(pt.y)).toBe(true);
      expect(Number.isFinite(pt.z)).toBe(true);
    }
  }
  expect(Number.isFinite(layout.bounds.min.x)).toBe(true);
  expect(Number.isFinite(layout.bounds.max.z)).toBe(true);
}

describe("TC-14: layout performance budgets", () => {
  it("lays out 1,000 nodes and 3,000 edges in under 100 ms", () => {
    const doc = buildSyntheticDocument(1000, 3000);
    const start = performance.now();
    const layout = computeSceneLayout(doc);
    const elapsedMs = performance.now() - start;

    expect(Object.keys(layout.nodes)).toHaveLength(1000);
    expect(layout.edges).toHaveLength(3000);
    assertAllCoordinatesFinite(layout);
    expect(elapsedMs).toBeLessThan(100);
  });

  it("lays out 2,500 nodes and 6,000 edges in under 300 ms", () => {
    const doc = buildSyntheticDocument(2500, 6000);
    const start = performance.now();
    const layout = computeSceneLayout(doc);
    const elapsedMs = performance.now() - start;

    expect(Object.keys(layout.nodes)).toHaveLength(2500);
    expect(layout.edges).toHaveLength(6000);
    assertAllCoordinatesFinite(layout);
    expect(elapsedMs).toBeLessThan(300);
  });
});
