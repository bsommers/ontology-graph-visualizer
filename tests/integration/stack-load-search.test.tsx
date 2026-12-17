/**
 * CR-01 regression: a loadable stack-1.0.0 bundle that carries `null` optional fields must
 * survive load, the reducer, search and the search bar without throwing.
 */
import { describe, expect, it } from "vitest";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ThemeProvider, darkTheme } from "lumagrid";
import { loadStackFromString } from "../../src/ingest/stackIo";
import {
  DEFAULT_SEARCH_FILTER,
  extractDistinctPredicates,
  filterSceneEntities,
  type SceneSearchFilter,
} from "../../src/model/searchFilter";
import { SearchFilterBar } from "../../src/ui/SearchFilterBar";
import {
  createInitialVisualizerState,
  visualizerReducer,
  type VisualizerState,
} from "../../src/ui/useVisualizerStore";
import { buildHospitalitySampleDocument } from "../../src/ingest/hospitalitySample";

type Props = Record<string, unknown> & { children?: ReactNode };

function renderTree(build: () => ReactNode): ReactElement<Props>[] {
  let tree: ReactNode = null;
  const Probe = () => {
    tree = build();
    return null;
  };
  renderToStaticMarkup(
    <ThemeProvider theme={darkTheme}>
      <Probe />
    </ThemeProvider>,
  );
  const found: ReactElement<Props>[] = [];
  const walk = (node: ReactNode) => {
    if (Array.isArray(node)) {
      node.forEach(walk);
    } else if (isValidElement<Props>(node)) {
      found.push(node);
      Object.values(node.props).forEach((value) => walk(value as ReactNode));
    }
  };
  walk(tree);
  return found;
}


function nullFieldBundle(): string {
  return JSON.stringify({
    schemaVersion: "stack-1.0.0",
    stack: {
      id: "null-fields",
      title: "Null fields",
      tier1Foundation: {
        id: "t1",
        name: "T1",
        tier: 1,
        graphs: [{ id: "g1", label: "G1", tier: 1 }],
        nodes: [
          { id: "n1", label: "One", tier: 1, graphId: "g1", uri: null },
          { id: "n2", label: "Two", tier: 1, graphId: "g1" },
        ],
        edges: [{ id: "e1", source: "n1", target: "n2", predicate: "ex:rel", label: null }],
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
      crossLayerLinks: [
        { id: "x1", source: "n4", target: "n1", predicate: "ex:x", label: null },
      ],
    },
  });
}

function loadedState(): VisualizerState {
  const loaded = loadStackFromString(nullFieldBundle());
  expect(loaded.ok).toBe(true);
  if (!loaded.ok) {
    throw new Error(loaded.error);
  }
  const base = createInitialVisualizerState(buildHospitalitySampleDocument());
  return visualizerReducer(base, { type: "LOAD_STACK", stack: loaded.value });
}

function searchState(state: VisualizerState, query: string): VisualizerState {
  return visualizerReducer(state, { type: "SET_SEARCH_QUERY", query });
}

function filterOf(state: VisualizerState): SceneSearchFilter {
  return { ...DEFAULT_SEARCH_FILTER, query: state.searchQuery };
}

describe("CR-01 stack with null optional fields: load, search, render", () => {
  it("shows the empty state for a non-matching query instead of throwing", () => {
    const state = searchState(loadedState(), "zzz-no-such-entity");
    const filter = filterOf(state);
    const result = filterSceneEntities(state.document, filter);
    expect(result.jumpTargets).toEqual([]);

    const tree = renderTree(() =>
      SearchFilterBar({
        filter,
        result,
        predicates: extractDistinctPredicates(state.document),
        onQueryChange: () => {},
        onTierChange: () => {},
        onPredicateChange: () => {},
        onClear: () => {},
        onJump: () => {},
        onEscapeWhenClosed: () => {},
      }),
    );
    expect(tree.some((el) => el.props["data-testid"] === "viewport-search-empty")).toBe(true);
  });

  it("finds the node by id and falls back to the predicate for a missing edge label", () => {
    const state = loadedState();
    const byId = filterSceneEntities(state.document, {
      ...DEFAULT_SEARCH_FILTER,
      query: "n1",
    });
    expect(byId.jumpTargets[0]).toMatchObject({ kind: "node", id: "n1", label: "One" });

    const byPredicate = filterSceneEntities(state.document, {
      ...DEFAULT_SEARCH_FILTER,
      query: "ex:rel",
    });
    expect(byPredicate.jumpTargets.map((t) => t.id)).toContain("e1");
    const edgeRow = byPredicate.jumpTargets.find((t) => t.id === "e1");
    expect(edgeRow?.label).toBe("ex:rel");
  });
});

