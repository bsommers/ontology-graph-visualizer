import { describe, expect, it } from "vitest";
import {
  createEditorHistory,
  pushHistory,
  redoHistory,
  undoHistory,
  updateNode,
  type OntologyEdge,
  type OntologyLayerModule,
  type OntologyNode,
  type OntologyStackState,
  type OntologyTier,
} from "../../src/index";

function buildScaleStack(nodeCount: number, edgeCount: number): OntologyStackState {
  const tiers: readonly OntologyTier[] = [1, 2, 3, 4];
  const makeModule = (
    id: string,
    tier: OntologyTier,
    count: number,
    offset: number,
  ): OntologyLayerModule => {
    const nodes: OntologyNode[] = new Array(count);
    for (let i = 0; i < count; i += 1) {
      nodes[i] = {
        id: `n_${offset + i}`,
        label: `Node ${offset + i}`,
        tier,
        graphId: id,
        kind: tier === 4 ? "instance" : "class",
        properties: {},
      };
    }
    return {
      id,
      name: id,
      tier,
      graphs: [{ id, label: id, tier }],
      nodes,
      edges: [],
    };
  };

  const perModule = Math.floor(nodeCount / 10);
  const tier1Foundation = makeModule("m-t1", 1, perModule, 0);
  const tier2Middle = [
    makeModule("m-t2-a", 2, perModule, perModule),
    makeModule("m-t2-b", 2, perModule, perModule * 2),
  ];
  const tier3Domains = [
    makeModule("m-t3-a", 3, perModule, perModule * 3),
    makeModule("m-t3-b", 3, perModule, perModule * 4),
    makeModule("m-t3-c", 3, perModule, perModule * 5),
  ];
  const tier4Graphs = [
    makeModule("m-t4-a", 4, perModule, perModule * 6),
    makeModule("m-t4-b", 4, perModule, perModule * 7),
    makeModule("m-t4-c", 4, perModule, perModule * 8),
    makeModule(
      "m-t4-d",
      4,
      nodeCount - perModule * 9,
      perModule * 9,
    ),
  ];

  const crossLayerLinks: OntologyEdge[] = new Array(edgeCount);
  for (let i = 0; i < edgeCount; i += 1) {
    const src = i % nodeCount;
    const dst = (i * 13 + 1) % nodeCount;
    const t = tiers[i % tiers.length];
    crossLayerLinks[i] = {
      id: `e_${i}`,
      source: `n_${src}`,
      target: `n_${dst}`,
      predicate: `rel:p${t}`,
      directed: true,
    };
  }

  return {
    id: "perf-stack-10k",
    title: "Perf 10k Stack",
    tier1Foundation,
    tier2Middle,
    tier3Domains,
    tier4Graphs,
    crossLayerLinks,
  };
}

describe("editor performance budget: 10k nodes / 40k edges", () => {
  it("executes 100 bounded history transactions with structural sharing within budget", () => {
    const baseStack = buildScaleStack(10_000, 40_000);
    let history = createEditorHistory(baseStack, "Initial 10k");
    const unchangedTier2Ref = baseStack.tier2Middle;
    const unchangedCrossLinksRef = baseStack.crossLayerLinks;

    const start = performance.now();
    for (let i = 0; i < 100; i += 1) {
      const res = updateNode(history.present.stack, "n_9000", {
        label: `Edited ${i}`,
      });
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      history = pushHistory(history, res.stack, `Edit ${i}`, {
        timestampMs: 1000 + i * 1000,
      });
    }
    const elapsedMs = performance.now() - start;

    expect(history.past).toHaveLength(100);
    expect(history.present.stack.tier2Middle).toBe(unchangedTier2Ref);
    expect(history.present.stack.crossLayerLinks).toBe(unchangedCrossLinksRef);
    expect(elapsedMs).toBeLessThan(3500);

    // Undo / Redo across 10k stack stays instantaneous
    const undoStart = performance.now();
    for (let i = 0; i < 100; i += 1) {
      history = undoHistory(history);
    }
    for (let i = 0; i < 100; i += 1) {
      history = redoHistory(history);
    }
    expect(performance.now() - undoStart).toBeLessThan(50);
  });
});
