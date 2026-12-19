/** WR-03: a stored predicate filter resets when the predicate leaves the document, and never returns. */
import { describe, expect, it } from "vitest";
import { buildHospitalitySampleDocument } from "../../src/ingest/hospitalitySample";
import {
  extractDistinctPredicates,
  filterSceneEntities,
} from "../../src/model/searchFilter";
import {
  createInitialVisualizerState,
  visualizerReducer,
  type VisualizerState,
} from "../../src/ui/useVisualizerStore";

const PREDICATE = "ex:wr03UniquePredicate";

function filterOf(state: VisualizerState) {
  return {
    query: state.searchQuery,
    tier: state.searchTierFilter,
    predicate: state.searchPredicateFilter,
  };
}

function withLink() {
  let state = createInitialVisualizerState(buildHospitalitySampleDocument());
  const [a, b] = state.document.nodes.filter((node) => node.tier === 4);
  expect(a && b).toBeTruthy();
  const before = state.document.edges.length;
  state = visualizerReducer(state, {
    type: "LINK_NODES",
    input: { id: "wr03-edge", source: a!.id, target: b!.id, predicate: PREDICATE },
  });
  expect(state.document.edges.length).toBe(before + 1);
  expect(extractDistinctPredicates(state.document)).toContain(PREDICATE);
  return state;
}

describe("stale predicate filter (WR-03)", () => {
  it("resets on Undo of the link and stays reset on Redo", () => {
    let state = withLink();
    state = visualizerReducer(state, { type: "SET_SEARCH_PREDICATE_FILTER", predicate: PREDICATE });
    expect(state.searchPredicateFilter).toBe(PREDICATE);

    state = visualizerReducer(state, { type: "UNDO" });
    expect(state.searchPredicateFilter).toBe("all");
    state = visualizerReducer(state, { type: "REDO" });
    expect(state.document.edges.some((edge) => edge.id === "wr03-edge")).toBe(true);
    expect(state.searchPredicateFilter).toBe("all");
    expect(filterSceneEntities(state.document, filterOf(state)).jumpTargets).toEqual([]);
  });

  it("resets when the only edge with the predicate is unlinked", () => {
    let state = withLink();
    state = visualizerReducer(state, { type: "SET_SEARCH_PREDICATE_FILTER", predicate: PREDICATE });
    state = visualizerReducer(state, { type: "UNLINK_EDGE", edgeId: "wr03-edge" });
    expect(state.searchPredicateFilter).toBe("all");
    state = visualizerReducer(state, { type: "UNDO" });
    expect(state.searchPredicateFilter).toBe("all");
  });

  it("keeps a predicate that is still present, and never resets query or tier", () => {
    let state = withLink();
    state = visualizerReducer(state, { type: "SET_SEARCH_QUERY", query: "room" });
    state = visualizerReducer(state, { type: "SET_SEARCH_TIER_FILTER", tier: 4 });
    state = visualizerReducer(state, { type: "SET_SEARCH_PREDICATE_FILTER", predicate: PREDICATE });
    const moduleId = state.stack.tier4Graphs[0]!.id;
    state = visualizerReducer(state, {
      type: "REORDER_MODULE",
      tier: 4,
      moduleId,
      direction: "down",
    });
    expect(state.searchPredicateFilter).toBe(PREDICATE);

    state = visualizerReducer(state, { type: "UNDO" });
    state = visualizerReducer(state, { type: "UNDO" });
    expect(state.searchPredicateFilter).toBe("all");
    expect(state.searchQuery).toBe("room");
    expect(state.searchTierFilter).toBe(4);
  });

  it("LOAD_STACK still clears all search fields", () => {
    let state = withLink();
    state = visualizerReducer(state, { type: "SET_SEARCH_QUERY", query: "room" });
    state = visualizerReducer(state, { type: "SET_SEARCH_TIER_FILTER", tier: 3 });
    state = visualizerReducer(state, { type: "SET_SEARCH_PREDICATE_FILTER", predicate: PREDICATE });
    state = visualizerReducer(state, { type: "LOAD_STACK", stack: state.stack });
    expect(filterOf(state)).toEqual({ query: "", tier: "all", predicate: "all" });
  });
});
