/** WR-04: a search jump reveals hidden tiers, selects the node, then focuses the renderer. */
import { describe, expect, it } from "vitest";
import { buildHospitalitySampleDocument } from "../../src/ingest/hospitalitySample";
import type { OntologyTier } from "../../src/model/ontologyGraph";
import { filterSceneEntities, type SearchJumpTarget } from "../../src/model/searchFilter";
import { jumpToSearchTarget, type SearchJumpDeps } from "../../src/ui/searchJump";

const ALL_VISIBLE: Record<OntologyTier, boolean> = { 1: true, 2: true, 3: true, 4: true };

function recorder(
  visibleTiers: Record<OntologyTier, boolean> = ALL_VISIBLE,
  focusResult: unknown = true,
) {
  const calls: string[] = [];
  const deps: SearchJumpDeps = {
    visibleTiers,
    toggleTier: (tier) => calls.push(`toggle:${tier}`),
    selectNode: (id) => calls.push(`select:${id}`),
    focusNode: (id) => {
      calls.push(`focus:${id}`);
      return focusResult;
    },
  };
  return { calls, deps };
}

const nodeTarget = (overrides: Partial<SearchJumpTarget> = {}): SearchJumpTarget => ({
  kind: "node",
  id: "n1",
  nodeId: "n1",
  tier: 4,
  revealTiers: [4],
  label: "One",
  ...overrides,
});

describe("jumpToSearchTarget", () => {
  it("selects then focuses a node on a visible tier without toggling", () => {
    const { calls, deps } = recorder();
    jumpToSearchTarget(nodeTarget(), deps);
    expect(calls).toEqual(["select:n1", "focus:n1"]);
  });

  it("toggles exactly the hidden tiers, once each, before select and focus", () => {
    const { calls, deps } = recorder({ 1: true, 2: false, 3: false, 4: true });
    jumpToSearchTarget(nodeTarget({ tier: 3, revealTiers: [3, 2] }), deps);
    expect(calls).toEqual(["toggle:3", "toggle:2", "select:n1", "focus:n1"]);
  });

  it("toggles only the hidden tier of an edge and focuses the source node", () => {
    const { calls, deps } = recorder({ 1: true, 2: true, 3: true, 4: false });
    jumpToSearchTarget(
      nodeTarget({ kind: "edge", id: "e1", nodeId: "src", tier: 3, revealTiers: [3, 4] }),
      deps,
    );
    expect(calls).toEqual(["toggle:4", "select:src", "focus:src"]);
  });

  it("focuses the nodeId of every real target for the query room", () => {
    const doc = buildHospitalitySampleDocument();
    const { jumpTargets } = filterSceneEntities(doc, { query: "room", tier: "all", predicate: "all" });
    expect(jumpTargets.length).toBeGreaterThan(0);
    for (const target of jumpTargets) {
      const { calls, deps } = recorder();
      jumpToSearchTarget(target, deps);
      expect(calls.at(-1)).toBe(`focus:${target.nodeId}`);
      expect(calls.at(-2)).toBe(`select:${target.nodeId}`);
    }
  });

  it("does not throw or skip selection when focusNode reports false", () => {
    const { calls, deps } = recorder(ALL_VISIBLE, false);
    expect(() => jumpToSearchTarget(nodeTarget(), deps)).not.toThrow();
    expect(calls).toContain("select:n1");
  });
});
