/**
 * Event wiring for the search bar (UX-01) and module move buttons (DATA-02).
 * The suite has no DOM, so each component is rendered once on the server inside a
 * probe that keeps its element tree, and the handlers in that tree are invoked.
 */
import { describe, expect, it } from "vitest";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ThemeProvider, darkTheme } from "lumagrid";
import { buildHospitalitySampleDocument } from "../../src/ingest/hospitalitySample";
import { ONTOLOGY_STACK_PRESETS } from "../../src/ingest/ontologyCatalog";
import {
  DEFAULT_SEARCH_FILTER,
  extractDistinctPredicates,
  filterSceneEntities,
  findActiveIndex,
  searchTargetKey,
  type SearchJumpTarget,
  type SceneSearchFilter,
} from "../../src/model/searchFilter";
import { composeStack } from "../../src/model/stackComposer";
import { SearchFilterBar } from "../../src/ui/SearchFilterBar";
import { StackManagerPanel } from "../../src/ui/StackManagerPanel";
import {
  createInitialVisualizerState,
  visualizerReducer,
  type VisualizerState,
} from "../../src/ui/useVisualizerStore";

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
      // WidgetContainer takes its body as a zero-argument render prop.
      const body = node.props.children as unknown;
      if (typeof body === "function" && body.length === 0) {
        walk((body as () => ReactNode)());
      }
      Object.values(node.props).forEach((value) => walk(value as ReactNode));
    }
  };
  walk(tree);
  return found;
}

const byTestId = (tree: ReactElement<Props>[], id: string) =>
  tree.filter((element) => element.props["data-testid"] === id);

const fire = (element: ReactElement<Props> | undefined, handler: string, event?: unknown) => {
  expect(element).toBeDefined();
  (element?.props[handler] as (arg?: unknown) => void)(event);
};

describe("UX-01 search bar jump wiring", () => {
  const doc = buildHospitalitySampleDocument();
  const predicate = extractDistinctPredicates(doc)[0]!;

  function renderBar(filter: SceneSearchFilter) {
    const jumps: SearchJumpTarget[] = [];
    const result = filterSceneEntities(doc, filter);
    const tree = renderTree(() =>
      SearchFilterBar({
        filter,
        result,
        predicates: [predicate],
        onQueryChange: () => {},
        onTierChange: () => {},
        onPredicateChange: () => {},
        onClear: () => {},
        onJump: (target) => jumps.push(target),
        onEscapeWhenClosed: () => {},
      }),
    );
    return { tree, result, jumps };
  }

  it("jumps from a clicked result row, Jump to Match, Enter and the arrows", () => {
    const { tree, result, jumps } = renderBar({ ...DEFAULT_SEARCH_FILTER, query: "room" });
    const targets = result.jumpTargets;
    expect(targets.length).toBeGreaterThan(2);

    fire(byTestId(tree, "viewport-search-result")[2], "onClick");
    fire(byTestId(tree, "viewport-search-jump")[0], "onClick");
    fire(byTestId(tree, "viewport-search-next")[0], "onClick");
    fire(byTestId(tree, "viewport-search-prev")[0], "onClick");
    const root = tree.find((element) => element.props.onKeyDown !== undefined);
    fire(root, "onKeyDown", { key: "Enter", target: { tagName: "INPUT" }, preventDefault() {} });

    expect(jumps).toEqual([targets[2], targets[0], targets[0], targets.at(-1), targets[0]]);
  });

  it("jumps to the source node of an edge row under a predicate filter", () => {
    const { tree, jumps } = renderBar({ ...DEFAULT_SEARCH_FILTER, predicate });
    const edge = doc.edges.find((candidate) => candidate.predicate === predicate)!;

    fire(byTestId(tree, "viewport-search-result")[0], "onClick");

    expect(jumps).toHaveLength(1);
    expect(jumps[0]).toMatchObject({ kind: "edge", id: edge.id, nodeId: edge.source });
  });
});

describe("DATA-02 module move buttons", () => {
  function clickMove(state: VisualizerState, moduleId: string, direction: "up" | "down") {
    let next = state;
    const tree = renderTree(() =>
      StackManagerPanel({
        stack: state.stack,
        document: composeStack(state.stack).document,
        prunedEdgeCount: 0,
        onSwapFoundation: () => {},
        onLoadTierModule: () => {},
        onRemoveTierModule: () => {},
        onReorderTierModule: (tier, id, dir) => {
          next = visualizerReducer(state, {
            type: "REORDER_MODULE",
            tier,
            moduleId: id,
            direction: dir,
          });
        },
        onCreateKnowledgeGraph: () => {},
        onAddKnowledgeGraphNode: () => {},
        onLinkNodes: () => {},
        onLoadStack: () => {},
        onResetDefaultStack: () => {},
        onError: () => {},
      }),
    );
    fire(byTestId(tree, `module-move-${direction}-${moduleId}`)[0], "onClick");
    return next;
  }

  const ids = (state: VisualizerState) => ({
    2: state.stack.tier2Middle.map((module) => module.id),
    3: state.stack.tier3Domains.map((module) => module.id),
    4: state.stack.tier4Graphs.map((module) => module.id),
  });

  it("moves the clicked module in its own tier only, with Undo and Redo", () => {
    const initial = createInitialVisualizerState(buildHospitalitySampleDocument());
    let exercised = 0;
    for (const tier of [2, 3, 4] as const) {
      const before = ids(initial);
      const [first, second, ...rest] = before[tier];
      if (first === undefined || second === undefined) {
        continue;
      }
      exercised += 1;
      const expected = { ...before, [tier]: [second, first, ...rest] };

      for (const [moduleId, direction] of [
        [first, "down"],
        [second, "up"],
      ] as const) {
        const moved = clickMove(initial, moduleId, direction);
        expect(ids(moved)).toEqual(expected);
        const undone = visualizerReducer(moved, { type: "UNDO" });
        expect(ids(undone)).toEqual(before);
        expect(ids(visualizerReducer(undone, { type: "REDO" }))).toEqual(expected);
      }
    }
    expect(exercised).toBeGreaterThanOrEqual(2);
  });
});

describe("WR-01 result list docking", () => {
  it("docks the result list to the right edge with a width instead of spanning the bar", () => {
    const doc = buildHospitalitySampleDocument();
    const filter: SceneSearchFilter = { ...DEFAULT_SEARCH_FILTER, query: "room" };
    const tree = renderTree(() =>
      SearchFilterBar({
        filter,
        result: filterSceneEntities(doc, filter),
        predicates: [],
        onQueryChange: () => {},
        onTierChange: () => {},
        onPredicateChange: () => {},
        onClear: () => {},
        onJump: () => {},
        onEscapeWhenClosed: () => {},
      }),
    );
    const style = byTestId(tree, "viewport-search-results")[0]?.props.style as Record<string, unknown>;
    expect(style.right).toBe(0);
    expect(style).not.toHaveProperty("left");
    expect(style.width).toBe("min(320px, 40%)");
  });
});

describe("WR-02 active match survives reorder and Undo", () => {
  it("keeps the entity identity when the result order changes", () => {
    const saas = ONTOLOGY_STACK_PRESETS.find((p) => p.id === "saas-cloud-devsecops-4tier")!;
    let state = createInitialVisualizerState(buildHospitalitySampleDocument());
    state = visualizerReducer(state, { type: "LOAD_STACK", stack: saas.buildStack() });
    state = visualizerReducer(state, { type: "SET_SEARCH_QUERY", query: "prod" });
    const search = (s: VisualizerState) =>
      filterSceneEntities(composeStack(s.stack).document, {
        query: s.searchQuery,
        tier: s.searchTierFilter,
        predicate: s.searchPredicateFilter,
      }).jumpTargets;

    const before = search(state);
    const original = before[0]!;
    const key = searchTargetKey(original);

    const firstModule = state.stack.tier4Graphs[0]!.id;
    const moved = visualizerReducer(state, {
      type: "REORDER_MODULE",
      tier: 4,
      moduleId: firstModule,
      direction: "down",
    });
    const after = search(moved);
    expect(searchTargetKey(after[0]!)).not.toBe(key);
    expect(findActiveIndex(after, key)).toBeGreaterThan(0);
    // Indexing by the old position would highlight a different entity: the WR-02 bug.
    expect(searchTargetKey(after[0]!)).not.toBe(searchTargetKey(original));

    const undone = visualizerReducer(moved, { type: "UNDO" });
    expect(findActiveIndex(search(undone), key)).toBe(0);
  });
});
