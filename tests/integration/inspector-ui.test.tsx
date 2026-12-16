import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ThemeProvider, darkTheme } from "lumagrid";
import { buildHospitalitySampleDocument } from "../../src/ingest/hospitalitySample";
import {
  TIER1_FOUNDATION_CATALOG,
  TIER3_DOMAIN_CATALOG,
} from "../../src/ingest/ontologyCatalog";
import type { OntologySceneDocument } from "../../src/model/ontologyGraph";
import { composeStack, type OntologyStackState } from "../../src/model/stackComposer";
import {
  DEFAULT_SEARCH_FILTER,
  filterSceneEntities,
  type SceneSearchFilter,
} from "../../src/model/searchFilter";
import { CameraController } from "../../src/scene/cameraContract";
import type {
  RendererAdapter,
  RendererMetrics,
} from "../../src/scene/rendererAdapter";
import { EditorPanel } from "../../src/ui/EditorPanel";
import { NodeInspectorPanel } from "../../src/ui/NodeInspectorPanel";
import { SearchFilterBar } from "../../src/ui/SearchFilterBar";
import { StackManagerPanel } from "../../src/ui/StackManagerPanel";
import {
  TierAnalyticsPanel,
  buildTierAnalyticsData,
} from "../../src/ui/TierAnalyticsPanel";
import { VisualizerShell } from "../../src/ui/VisualizerShell";
import {
  createInitialVisualizerState,
  handleVisualizerKeyDown,
  isSearchFocusShortcut,
  visualizerReducer,
  type VisualizerAction,
} from "../../src/ui/useVisualizerStore";

function createFakeRenderer(): RendererAdapter {
  const camera = new CameraController();
  return {
    mount: () => true,
    setDocument: () => {},
    setOrientation: () => {},
    setSelection: () => {},
    setTheme: () => {},
    applyCameraPreset: () => {},
    focusNode: () => true,
    getCameraController: () => camera,
    pickAtScreenPoint: () => ({ kind: "none" }),
    resize: () => {},
    getMetrics: (): RendererMetrics => ({
      activeGeometries: 0,
      activeMaterials: 0,
      nodeCount: 0,
      edgeCount: 0,
      isDisposed: false,
      isContextLost: false,
    }),
    dispose: () => {},
  };
}

function labelledDocument(labels: readonly string[]): OntologySceneDocument {
  return {
    schemaVersion: "1.0.0",
    id: "search-bar",
    title: "Search bar",
    graphs: [{ id: "g1", label: "G1", tier: 4 }],
    nodes: labels.map((label, index) => ({
      id: `n${index}`,
      label,
      tier: 4 as const,
      graphId: "g1",
    })),
    edges: [],
  };
}

function renderSearchBar(doc: OntologySceneDocument, query: string): string {
  const filter: SceneSearchFilter = { ...DEFAULT_SEARCH_FILTER, query };
  return renderToStaticMarkup(
    <ThemeProvider theme={darkTheme}>
      <SearchFilterBar
        filter={filter}
        result={filterSceneEntities(doc, filter)}
        predicates={[]}
        onQueryChange={() => {}}
        onTierChange={() => {}}
        onPredicateChange={() => {}}
        onClear={() => {}}
        onJump={() => {}}
        onEscapeWhenClosed={() => {}}
      />
    </ThemeProvider>,
  );
}

const countRows = (html: string) => html.split('data-testid="viewport-search-result"').length - 1;

describe("TC-12: Visualizer store, keyboard bindings, lumagrid transforms & inspector UI", () => {
  it("transitions VisualizerState cleanly across reducer actions", () => {
    const doc = buildHospitalitySampleDocument();
    let state = createInitialVisualizerState(doc);

    expect(state.orientation).toBe("tier4-roots");
    expect(state.visibleTiers).toEqual({ 1: true, 2: true, 3: true, 4: true });
    expect(state.showNodeLabels).toBe(true);
    expect(state.showEdgeLabels).toBe(true);
    expect(state.showPlanes).toBe(true);
    expect(state.showGroupings).toBe(true);
    expect(state.planeShape).toBe("rectangular");
    expect(state.layoutMode).toBe("grid");
    expect(state.planeThickness).toBe(0);

    state = visualizerReducer(state, { type: "TOGGLE_NODE_LABELS" });
    expect(state.showNodeLabels).toBe(false);
    state = visualizerReducer(state, { type: "SET_NODE_LABELS", showNodeLabels: true });
    expect(state.showNodeLabels).toBe(true);

    state = visualizerReducer(state, { type: "TOGGLE_EDGE_LABELS" });
    expect(state.showEdgeLabels).toBe(false);
    state = visualizerReducer(state, { type: "SET_EDGE_LABELS", showEdgeLabels: true });
    expect(state.showEdgeLabels).toBe(true);

    state = visualizerReducer(state, { type: "TOGGLE_PLANES" });
    expect(state.showPlanes).toBe(false);
    state = visualizerReducer(state, { type: "TOGGLE_PLANES" });
    expect(state.showPlanes).toBe(true);

    state = visualizerReducer(state, { type: "TOGGLE_GROUPINGS" });
    expect(state.showGroupings).toBe(false);
    state = visualizerReducer(state, { type: "TOGGLE_GROUPINGS" });
    expect(state.showGroupings).toBe(true);

    state = visualizerReducer(state, {
      type: "SET_PLANE_SHAPE",
      planeShape: "lenticular",
      defaultThickness: 24,
    });
    expect(state.planeShape).toBe("lenticular");
    expect(state.planeThickness).toBe(24);

    state = visualizerReducer(state, { type: "SET_PLANE_THICKNESS", planeThickness: 12 });
    expect(state.planeThickness).toBe(12);

    state = visualizerReducer(state, {
      type: "SET_PLANE_SHAPE",
      planeShape: "rectangular",
    });
    expect(state.planeShape).toBe("rectangular");
    expect(state.planeThickness).toBe(12);

    state = visualizerReducer(state, { type: "SET_LAYOUT_MODE", layoutMode: "force" });
    expect(state.layoutMode).toBe("force");
    state = visualizerReducer(state, { type: "SET_LAYOUT_MODE", layoutMode: "gravity" });
    expect(state.layoutMode).toBe("gravity");

    state = visualizerReducer(state, { type: "TOGGLE_ORIENTATION" });
    expect(state.orientation).toBe("tier4-crown");

    state = visualizerReducer(state, { type: "SELECT_NODE", nodeId: "Room_204" });
    expect(state.selectedNodeId).toBe("Room_204");

    state = visualizerReducer(state, { type: "TOGGLE_TIER", tier: 3 });
    expect(state.visibleTiers[3]).toBe(false);
    state = visualizerReducer(state, { type: "SHOW_ALL_TIERS" });
    expect(state.visibleTiers).toEqual({ 1: true, 2: true, 3: true, 4: true });
    state = visualizerReducer(state, { type: "TOGGLE_TIER", tier: 3 });
    expect(state.visibleTiers[3]).toBe(false);

    state = visualizerReducer(state, { type: "SET_THEME", themeMode: "neon" });
    expect(state.themeMode).toBe("neon");

    state = visualizerReducer(state, { type: "SET_BACKDROP", backdropMode: "space" });
    expect(state.backdropMode).toBe("space");

    state = visualizerReducer(state, { type: "SET_BACKDROP", backdropMode: "sky" });
    expect(state.backdropMode).toBe("sky");

    state = visualizerReducer(state, { type: "TOGGLE_NEON_GLOW" });
    expect(state.neonGlow).toBe(true);

    state = visualizerReducer(state, { type: "SET_ERROR", message: "Bad file" });
    expect(state.errorMessage).toBe("Bad file");

    state = visualizerReducer(state, { type: "SET_DOCUMENT", document: doc });
    expect(state.errorMessage).toBeNull();
    expect(state.selectedNodeId).toBeNull();

    state = visualizerReducer(state, { type: "SET_CONTEXT_LOST", contextLost: true });
    expect(state.contextLost).toBe(true);

    state = visualizerReducer(state, { type: "RESET_VIEW" });
    expect(state.cameraPreset).toBe("isometric");
    expect(state.visibleTiers).toEqual({ 1: true, 2: true, 3: true, 4: true });
  });

  it("maps Section 5.6 keyboard bindings to camera operations and store actions", () => {
    const camera = new CameraController();
    const actions: VisualizerAction[] = [];
    const dispatch = (action: VisualizerAction) => actions.push(action);
    const bounds = {
      min: { x: -100, y: -180, z: -100 },
      max: { x: 100, y: 180, z: 100 },
    };

    const initialAz = camera.getPose().azimuthRad;
    expect(handleVisualizerKeyDown({ key: "d" }, dispatch, camera)).toBe(true);
    expect(camera.getPose().azimuthRad).toBeGreaterThan(initialAz);

    const initialDist = camera.getPose().distance;
    expect(handleVisualizerKeyDown({ key: "+" }, dispatch, camera)).toBe(true);
    expect(camera.getPose().distance).toBeLessThan(initialDist);

    expect(handleVisualizerKeyDown({ key: "e" }, dispatch, camera)).toBe(true);
    expect(camera.getPose().tiltRad).toBeGreaterThan(0);

    expect(handleVisualizerKeyDown({ key: "0" }, dispatch, camera)).toBe(true);
    expect(camera.getPose().tiltRad).toBe(0);

    expect(handleVisualizerKeyDown({ key: "ArrowRight" }, dispatch, camera)).toBe(true);
    expect(camera.getPose().target.x).not.toBe(0);

    expect(
      handleVisualizerKeyDown({ key: "ArrowLeft", shiftKey: true }, dispatch, camera),
    ).toBe(true);

    expect(handleVisualizerKeyDown({ key: "f" }, dispatch, camera)).toBe(true);
    expect(handleVisualizerKeyDown({ key: "Escape" }, dispatch, camera)).toBe(true);
    expect(
      handleVisualizerKeyDown({ key: "2" }, dispatch, camera, { bounds }),
    ).toBe(true);
    expect(
      handleVisualizerKeyDown({ key: "5" }, dispatch, camera, { bounds }),
    ).toBe(true);
    expect(
      handleVisualizerKeyDown({ key: "1", shiftKey: true }, dispatch, camera),
    ).toBe(true);
    expect(
      handleVisualizerKeyDown({ key: "@" }, dispatch, camera),
    ).toBe(true);
    expect(handleVisualizerKeyDown({ key: "n" }, dispatch, camera)).toBe(true);
    expect(handleVisualizerKeyDown({ key: "N" }, dispatch, camera)).toBe(true);
    expect(handleVisualizerKeyDown({ key: "l" }, dispatch, camera)).toBe(true);
    expect(handleVisualizerKeyDown({ key: "L" }, dispatch, camera)).toBe(true);
    expect(handleVisualizerKeyDown({ key: "p" }, dispatch, camera)).toBe(true);
    expect(handleVisualizerKeyDown({ key: "g" }, dispatch, camera)).toBe(true);
    expect(handleVisualizerKeyDown({ key: "0", shiftKey: true }, dispatch, camera)).toBe(true);
    expect(handleVisualizerKeyDown({ key: ")" }, dispatch, camera)).toBe(true);
    expect(handleVisualizerKeyDown({ key: "z", ctrlKey: true }, dispatch, camera)).toBe(true);
    expect(
      handleVisualizerKeyDown({ key: "Z", ctrlKey: true, shiftKey: true }, dispatch, camera),
    ).toBe(true);
    expect(handleVisualizerKeyDown({ key: "y", ctrlKey: true }, dispatch, camera)).toBe(true);
    expect(
      handleVisualizerKeyDown({ key: "Escape" }, dispatch, camera, {
        editorMode: "pick-link-target",
      }),
    ).toBe(true);

    expect(actions).toEqual([
      { type: "TOGGLE_ORIENTATION" },
      { type: "SELECT_NODE", nodeId: null },
      { type: "SET_CAMERA_PRESET", preset: "top-plate" },
      { type: "SET_ORIENTATION", orientation: "tier4-crown" },
      { type: "SET_CAMERA_PRESET", preset: "crown-up" },
      { type: "TOGGLE_TIER", tier: 1 },
      { type: "TOGGLE_TIER", tier: 2 },
      { type: "TOGGLE_NODE_LABELS" },
      { type: "TOGGLE_NODE_LABELS" },
      { type: "TOGGLE_EDGE_LABELS" },
      { type: "TOGGLE_EDGE_LABELS" },
      { type: "TOGGLE_PLANES" },
      { type: "TOGGLE_GROUPINGS" },
      { type: "SHOW_ALL_TIERS" },
      { type: "SHOW_ALL_TIERS" },
      { type: "UNDO" },
      { type: "REDO" },
      { type: "REDO" },
      { type: "CANCEL_LINK_PICK" },
    ]);
  });

  it("renders TierAnalyticsPanel using lumagrid WidgetContainer and transforms", () => {
    const doc = buildHospitalitySampleDocument();
    const data = buildTierAnalyticsData(doc);
    expect(data.rows.length).toBe(doc.nodes.length);

    const html = renderToStaticMarkup(
      <ThemeProvider theme={darkTheme}>
        <TierAnalyticsPanel
          document={doc}
          visibleTiers={{ 1: true, 2: true, 3: true, 4: true }}
          onToggleTier={() => {}}
        />
      </ThemeProvider>,
    );

    expect(html).toContain("Tier Distribution");
    expect(html).toContain("Tier 1 - BFO Ontology");
    expect(html).toContain("Tier 2 - Middle Tier");
    expect(html).toContain("Tier 3 - Domain Ontologies");
    expect(html).toContain("Tier 4 - Graphs, KGs, schemas, etc");
    expect(html).toContain("Subgraph Breakdown");
    expect(html).toContain("Hotel Operations Graph");
    expect(html).toContain("T4");
  });

  it("renders NodeInspectorPanel for MobileKey_441 and sanitizes XSS payloads", () => {
    const doc = buildHospitalitySampleDocument();
    const normalHtml = renderToStaticMarkup(
      <ThemeProvider theme={darkTheme}>
        <NodeInspectorPanel
          document={doc}
          selectedNodeId="MobileKey_441"
          onSelectNode={() => {}}
        />
      </ThemeProvider>,
    );

    expect(normalHtml).toContain("Mobile Key #441");
    expect(normalHtml).toContain("Incoming Edges");
    expect(normalHtml).toContain("Outgoing Edges");
    expect(normalHtml).toContain("Cross-Tier Lineage");
    expect(normalHtml).toContain("Door Lock 204");
    expect(normalHtml).toContain("Jane Doe");
    expect(normalHtml).toContain("Audit Log #99204");

    const xssDoc: OntologySceneDocument = {
      schemaVersion: "1.0.0",
      id: "xss-test",
      title: "<script>alert(1)</script>",
      graphs: [
        {
          id: "g1",
          label: "Untrusted <script>alert(1)</script>",
          tier: 4,
        },
      ],
      nodes: [
        {
          id: "xss-node",
          uri: "javascript:alert(1)",
          label: "<script>alert(1)</script>",
          tier: 4,
          graphId: "g1",
          kind: "instance",
          description: "<img src=x onerror=alert(1)>",
          properties: {
            note: "<script>alert(1)</script>",
          },
          constraints: ["No <script> allowed"],
        },
      ],
      edges: [],
    };

    const xssHtml = renderToStaticMarkup(
      <ThemeProvider theme={darkTheme}>
        <NodeInspectorPanel
          document={xssDoc}
          selectedNodeId="xss-node"
          onSelectNode={() => {}}
        />
      </ThemeProvider>,
    );

    expect(xssHtml).not.toContain("<script>");
    expect(xssHtml).not.toContain('href="javascript:');
    expect(xssHtml).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(xssHtml).toContain("javascript:alert(1)");
  });

  it("renders VisualizerShell with ThemeProvider and fake RendererAdapter in SSR", () => {
    const doc = buildHospitalitySampleDocument();
    const html = renderToStaticMarkup(
      <VisualizerShell
        initialDocument={doc}
        createRenderer={createFakeRenderer}
      />,
    );

    expect(html).toContain("Hospitality, Smart Building IoT &amp; Cybersecurity 4-Tier Ontology");
    expect(html).toContain("Tier 4: Roots (F)");
    expect(html).toContain("Crown-Up");
    expect(html).toContain("Outer Space");
    expect(html).toContain("Blue Sky");
    expect(html).toContain("Neon Glow");
    expect(html).toContain("Node Labels (N)");
    expect(html).toContain("Edge Labels (L)");
    expect(html).toContain('data-testid="toggle-node-labels"');
    expect(html).toContain('data-testid="toggle-edge-labels"');
    expect(html).toContain('data-testid="toggle-tier-1"');
    expect(html).toContain('data-testid="toggle-tier-2"');
    expect(html).toContain('data-testid="toggle-tier-3"');
    expect(html).toContain('data-testid="toggle-tier-4"');
    expect(html).toContain('data-testid="show-all-tiers"');
    expect(html).toContain('data-testid="toggle-planes"');
    expect(html).toContain('data-testid="toggle-groupings"');
    expect(html).toContain('data-testid="shape-rectangular"');
    expect(html).toContain('data-testid="shape-lenticular"');
    expect(html).toContain('data-testid="layout-grid"');
    expect(html).toContain('data-testid="layout-force"');
    expect(html).toContain('data-testid="layout-gravity"');
    expect(html).toContain('data-testid="plane-thickness-slider"');
    expect(html).toContain("Stack &amp; KGs");
    expect(html).toContain("Editor");
    expect(html).toContain('data-testid="viewport-tier-labels"');
    expect(html).toContain("Tier 1 - BFO Ontology");
    expect(html).toContain("Tier 2 - Middle Tier");
    expect(html).toContain("Tier 3 - Domain Ontologies");
    expect(html).toContain("Tier 4 - Graphs, KGs, schemas, etc");
    expect(html).toContain("Node Inspector");
    expect(html).toContain("Tier Distribution");
  });

  it("supports stack composition reducer actions and renders StackManagerPanel in SSR", () => {
    const doc = buildHospitalitySampleDocument();
    let state = createInitialVisualizerState(doc);

    const healthcare = TIER3_DOMAIN_CATALOG.find(
      (e) => e.module.id === "healthcare-domain",
    )!;
    state = visualizerReducer(state, {
      type: "ADD_OR_REPLACE_MODULE",
      tier: 3,
      module: healthcare.module,
      mode: "append",
      externalLinks: healthcare.bridgeLinks,
    });
    expect(state.document.nodes.some((n) => n.id === "med:Patient")).toBe(true);

    const dolce = TIER1_FOUNDATION_CATALOG.find(
      (e) => e.module.id === "dolce-lite",
    )!;
    state = visualizerReducer(state, {
      type: "SWAP_FOUNDATION",
      module: dolce.module,
      bridgeLinks: dolce.bridgeLinks,
    });
    expect(state.stack.tier1Foundation.id).toBe("dolce-lite");

    state = visualizerReducer(state, {
      type: "CREATE_KG",
      input: { label: "Ward Operations KG" },
    });
    expect(state.stack.tier4Graphs.some((g) => g.id === "ward-operations-kg")).toBe(true);

    state = visualizerReducer(state, {
      type: "ADD_KG_NODE",
      input: { graphId: "ward-operations-kg", label: "Ward 7", typeTargetId: "med:ClinicalWard" },
    });
    const wardNode = state.document.nodes.find((n) => n.label === "Ward 7");
    expect(wardNode).toBeDefined();

    if (wardNode) {
      state = visualizerReducer(state, {
        type: "LINK_NODES",
        input: { source: wardNode.id, target: "Room_204", predicate: "rdfs:seeAlso" },
      });
      expect(
        state.document.edges.some(
          (e) => e.source === wardNode.id && e.target === "Room_204",
        ),
      ).toBe(true);
    }

    const panelHtml = renderToStaticMarkup(
      <ThemeProvider theme={darkTheme}>
        <StackManagerPanel
          stack={state.stack}
          document={state.document}
          prunedEdgeCount={state.prunedEdgeCount}
          onSwapFoundation={() => {}}
          onLoadTierModule={() => {}}
          onRemoveTierModule={() => {}}
          onReorderTierModule={() => {}}
          onCreateKnowledgeGraph={() => {}}
          onAddKnowledgeGraphNode={() => {}}
          onLinkNodes={() => {}}
          onLoadStack={() => {}}
          onResetDefaultStack={() => {}}
          onError={() => {}}
        />
      </ThemeProvider>,
    );

    expect(panelHtml).toContain("Ontology Stack &amp; KGs");
    expect(panelHtml).toContain("Load Stack");
    expect(panelHtml).toContain("Save Stack");
    expect(panelHtml).toContain("Dump Stack");
    expect(panelHtml).toContain('data-testid="load-preset-saas-cloud-devsecops-4tier"');
    expect(panelHtml).toContain("Tier 2 — Middle-Tier Ontologies");
    expect(panelHtml).toContain("Tier 3 — Domain Ontologies");
    expect(panelHtml).toContain("Tier 4 — Knowledge Graphs");
    expect(panelHtml).toContain("Advanced: Tier 1 Upper Foundation");

    const editorHtml = renderToStaticMarkup(
      <ThemeProvider theme={darkTheme}>
        <EditorPanel
          stack={state.stack}
          document={state.document}
          selectedNodeId="Room_204"
          history={state.history}
          editorMode={state.editorMode}
          linkOriginNodeId={state.linkOriginNodeId}
          linkPredicateDraft={state.linkPredicateDraft}
          unlockUpperTiers={state.unlockUpperTiers}
          validationWarnings={state.validationWarnings}
          onApplyOp={() => {}}
          onUndo={() => {}}
          onRedo={() => {}}
          onBreakCoalesce={() => {}}
          onToggleUnlockUpperTiers={() => {}}
          onStartLinkPick={() => {}}
          onCancelLinkPick={() => {}}
          onSetLinkPredicateDraft={() => {}}
          onSelectNode={() => {}}
          onError={() => {}}
        />
      </ThemeProvider>,
    );
    expect(editorHtml).toContain("Ontology &amp; Graph Editor");
    expect(editorHtml).toContain("Room_204");

    // StackManagerPanel edits enter shared Undo/Redo history & survive SET_CONTEXT_LOST
    state = visualizerReducer(state, { type: "TOGGLE_UNLOCK_UPPER_TIERS" });
    state = visualizerReducer(state, { type: "SET_CONTEXT_LOST", contextLost: true });
    expect(state.unlockUpperTiers).toBe(true);
    expect(state.history.past.length).toBeGreaterThan(0);

    const beforeUndoNodes = state.document.nodes.length;
    state = visualizerReducer(state, { type: "UNDO" });
    expect(state.document.nodes.length).toBeLessThanOrEqual(beforeUndoNodes);
    state = visualizerReducer(state, { type: "REDO" });
    expect(state.document.nodes.length).toBe(beforeUndoNodes);

    const loadedStack = createInitialVisualizerState(doc).stack;
    state = visualizerReducer(state, { type: "LOAD_STACK", stack: loadedStack });
    expect(state.stack.tier1Foundation.id).toBe("bfo-core");

    state = visualizerReducer(state, { type: "RESET_DEFAULT_STACK" });
    expect(state.stack.tier1Foundation.id).toBe("bfo-core");
  });

  it("sets, keeps and resets the three search filter fields (UX-01)", () => {
    const doc = buildHospitalitySampleDocument();
    const defaults = createInitialVisualizerState(doc);
    const filled = [
      { type: "SET_SEARCH_QUERY", query: "room" },
      { type: "SET_SEARCH_TIER_FILTER", tier: 4 },
      { type: "SET_SEARCH_PREDICATE_FILTER", predicate: "rdf:type" },
    ].reduce((s, a) => visualizerReducer(s, a as VisualizerAction), defaults);
    const fields = (s: typeof defaults) => [
      s.searchQuery,
      s.searchTierFilter,
      s.searchPredicateFilter,
    ];
    expect(fields(defaults)).toEqual(["", "all", "all"]);
    expect(fields(filled)).toEqual(["room", 4, "rdf:type"]);

    const edited = visualizerReducer(filled, {
      type: "CREATE_KG",
      input: { label: "Search KG" },
    });
    expect(edited.stack).not.toBe(filled.stack);
    expect(fields(edited)).toEqual(fields(filled));
    const undone = visualizerReducer(edited, { type: "UNDO" });
    expect(fields(undone)).toEqual(fields(filled));
    expect(fields(visualizerReducer(undone, { type: "REDO" }))).toEqual(fields(filled));

    const resets: readonly VisualizerAction[] = [
      { type: "CLEAR_SEARCH_FILTERS" },
      { type: "SET_DOCUMENT", document: doc },
      { type: "LOAD_STACK", stack: defaults.stack },
      { type: "RESET_DEFAULT_STACK" },
      { type: "RESET_VIEW" },
    ];
    for (const action of resets) {
      expect(fields(visualizerReducer(filled, action))).toEqual(["", "all", "all"]);
    }
  });

  it("renders the tier and predicate selects in the viewport header (UX-01)", () => {
    const html = renderToStaticMarkup(
      <VisualizerShell initialDocument={buildHospitalitySampleDocument()} />,
    );
    expect(html).toContain('data-testid="viewport-search-tier"');
    expect(html).toContain('data-testid="viewport-search-predicate"');
    expect(html).toContain('aria-label="Filter by tier"');
    expect(html).toContain('aria-label="Filter by predicate"');
    expect(html).toContain("All Tiers");
    expect(html).toContain("All Predicates");
  });

  it("caps result rows at 50 and always states the true total (UX-01)", () => {
    const many = renderSearchBar(
      labelledDocument(Array.from({ length: 60 }, (_, i) => `Match ${i}`)),
      "match",
    );
    expect(countRows(many)).toBe(50);
    expect(many).toContain("Showing 50 of 60 matches");
    expect(many).toContain('data-testid="viewport-search-results"');

    const few = renderSearchBar(labelledDocument(["Match a", "Match b", "Other"]), "match");
    expect(countRows(few)).toBe(2);
    expect(few).toContain(">2 matches<");
    expect(few).not.toContain("Showing");
    expect(few).toContain('data-node-id="n1"');
    expect(few).toContain(">T4<");
    for (const label of [
      "Previous matching result",
      "Next matching result",
      "Clear search and filters",
    ]) {
      expect(few).toContain(`aria-label="${label}"`);
    }
  });

  it("shows the empty state for zero matches and no list when inactive (UX-01)", () => {
    const doc = labelledDocument(["Alpha"]);
    const empty = renderSearchBar(doc, "zzz");
    expect(empty).toContain('data-testid="viewport-search-empty"');
    expect(empty).toContain("No matching nodes or edges");
    expect(empty).toContain(
      "No nodes or edges match the current query or tier/predicate filters. Clear search filters or enter another label, ID, or predicate.",
    );
    expect(empty).toContain(">Clear search and filters</button>");

    const inactive = renderSearchBar(doc, "");
    expect(inactive).not.toContain('data-testid="viewport-search-results"');
    expect(inactive).toContain('data-testid="viewport-search-count"');
    expect(inactive).toContain('data-testid="viewport-search-prev"');
  });

  it("renders markup in labels as escaped text (UX-01)", () => {
    const html = renderSearchBar(
      labelledDocument(["<img src=x onerror=alert(1)>"]),
      "onerror",
    );
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
  });

  it("recognises only the search focus shortcuts (UX-01)", () => {
    expect(isSearchFocusShortcut({ key: "/" })).toBe(true);
    expect(isSearchFocusShortcut({ key: "k", ctrlKey: true })).toBe(true);
    expect(isSearchFocusShortcut({ key: "K", metaKey: true })).toBe(true);
    for (const event of [
      { key: "/", ctrlKey: true },
      { key: "/", metaKey: true },
      { key: "/", altKey: true },
      { key: "/", shiftKey: true },
      { key: "k" },
      { key: "k", ctrlKey: true, altKey: true },
      { key: "k", ctrlKey: true, shiftKey: true },
      { key: "j", ctrlKey: true },
    ]) {
      expect(isSearchFocusShortcut(event)).toBe(false);
    }
  });

  it("shows the loading fallback until the renderer mounts (UX-01)", () => {
    const doc = buildHospitalitySampleDocument();
    const html = renderToStaticMarkup(
      <VisualizerShell initialDocument={doc} createRenderer={createFakeRenderer} />,
    );
    expect(html.includes('data-testid="viewport-loading"')).toBe(true);
    expect(html).toContain("Loading 3D renderer...");
    expect(renderToStaticMarkup(<VisualizerShell initialDocument={doc} />)).not.toContain(
      'data-testid="viewport-loading"',
    );
  });
});

function renderStackPanel(stack: OntologyStackState): string {
  return renderToStaticMarkup(
    <ThemeProvider theme={darkTheme}>
      <StackManagerPanel
        stack={stack}
        document={composeStack(stack).document}
        prunedEdgeCount={0}
        onSwapFoundation={() => {}}
        onLoadTierModule={() => {}}
        onRemoveTierModule={() => {}}
        onReorderTierModule={() => {}}
        onCreateKnowledgeGraph={() => {}}
        onAddKnowledgeGraphNode={() => {}}
        onLinkNodes={() => {}}
        onLoadStack={() => {}}
        onResetDefaultStack={() => {}}
        onError={() => {}}
      />
    </ThemeProvider>,
  );
}

function buttonTag(html: string, testId: string): string {
  return new RegExp(`<button[^>]*data-testid="${testId}"[^>]*>`).exec(html)?.[0] ?? "";
}

describe("DATA-02 module reorder controls", () => {
  const initial = () =>
    createInitialVisualizerState(buildHospitalitySampleDocument());

  it("renders up and down controls on every Tier 2 to 4 row", () => {
    const { stack } = initial();
    const html = renderStackPanel(stack);
    const tiers = [
      [2, stack.tier2Middle],
      [3, stack.tier3Domains],
      [4, stack.tier4Graphs],
    ] as const;
    for (const [tier, modules] of tiers) {
      expect(html).toContain(`data-testid="tier${tier}-module-row"`);
      for (const mod of modules) {
        expect(buttonTag(html, `module-move-up-${mod.id}`)).toContain(
          `aria-label="Move ${mod.name.replace(/&/g, "&amp;")} up in Tier ${tier}"`,
        );
        expect(buttonTag(html, `module-move-down-${mod.id}`)).toContain(
          `aria-label="Move ${mod.name.replace(/&/g, "&amp;")} down in Tier ${tier}"`,
        );
      }
    }
  });

  it("disables boundary moves and both moves for a single module", () => {
    const html = renderStackPanel(initial().stack);
    const first = buttonTag(html, "module-move-up-hotel-ops");
    expect(first).toContain('disabled=""');
    expect(first).toContain('title="Already first in tier"');
    expect(first).toContain("not-allowed");
    const last = buttonTag(html, "module-move-down-security-network");
    expect(last).toContain('disabled=""');
    expect(last).toContain('title="Already last in tier"');
    const middle = buttonTag(html, "module-move-up-smart-building-iot");
    expect(middle).not.toContain("disabled");
    expect(middle).toMatch(/title="Move [^"]+ up in Tier 4"/);
    // cco-bridge is the only Tier 2 module.
    expect(buttonTag(html, "module-move-up-cco-bridge")).toContain('disabled=""');
    expect(buttonTag(html, "module-move-down-cco-bridge")).toContain('disabled=""');
  });

  it("shows an empty-tier hint and falls back to the id for an empty name", () => {
    const { stack } = initial();
    const html = renderStackPanel({
      ...stack,
      tier2Middle: [],
      tier3Domains: [],
      tier4Graphs: [{ ...stack.tier4Graphs[0], name: "" }],
    });
    expect(html).toContain("No Tier 2 modules loaded.");
    expect(html).toContain("No Tier 3 modules loaded.");
    expect(html).not.toContain("No Tier 4 modules loaded.");
    expect(html).not.toContain('data-testid="tier2-module-row"');
    expect(html).toContain(`hotel-ops (${stack.tier4Graphs[0].nodes.length})`);
    expect(html).toContain('aria-label="Move hotel-ops up in Tier 4"');
  });

  it("keeps state on boundary moves and reports invalid reorders", () => {
    const state = initial();
    const boundary = visualizerReducer(state, {
      type: "REORDER_MODULE",
      tier: 4,
      moduleId: "hotel-ops",
      direction: "up",
    });
    expect(boundary).toBe(state);

    const unknown = visualizerReducer(state, {
      type: "REORDER_MODULE",
      tier: 4,
      moduleId: "missing",
      direction: "up",
    });
    expect(unknown.errorMessage).toBe(
      'Action failed: Module "missing" does not exist in Tier 4. Verify stack validity or click Undo in the toolbar to restore the previous layout.',
    );
    expect(unknown.stack).toBe(state.stack);

    const foundation = visualizerReducer(state, {
      type: "REORDER_MODULE",
      tier: 1 as unknown as 2,
      moduleId: "bfo-core",
      direction: "down",
    });
    expect(foundation.errorMessage).toContain("Tier 1 modules cannot be reordered");
    expect(foundation.stack).toBe(state.stack);
    expect(foundation.history).toBe(state.history);
  });
});
