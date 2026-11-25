import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ThemeProvider, darkTheme } from "lumagrid";
import { buildHospitalitySampleDocument } from "../../src/ingest/hospitalitySample";
import type { OntologySceneDocument } from "../../src/model/ontologyGraph";
import { CameraController } from "../../src/scene/cameraContract";
import type {
  RendererAdapter,
  RendererMetrics,
} from "../../src/scene/rendererAdapter";
import { NodeInspectorPanel } from "../../src/ui/NodeInspectorPanel";
import {
  TierAnalyticsPanel,
  buildTierAnalyticsData,
} from "../../src/ui/TierAnalyticsPanel";
import { VisualizerShell } from "../../src/ui/VisualizerShell";
import {
  createInitialVisualizerState,
  handleVisualizerKeyDown,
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

describe("TC-12: Visualizer store, keyboard bindings, lumagrid transforms & inspector UI", () => {
  it("transitions VisualizerState cleanly across reducer actions", () => {
    const doc = buildHospitalitySampleDocument();
    let state = createInitialVisualizerState(doc);

    expect(state.orientation).toBe("tier4-roots");
    expect(state.visibleTiers).toEqual({ 1: true, 2: true, 3: true, 4: true });

    state = visualizerReducer(state, { type: "TOGGLE_ORIENTATION" });
    expect(state.orientation).toBe("tier4-crown");

    state = visualizerReducer(state, { type: "SELECT_NODE", nodeId: "Room_204" });
    expect(state.selectedNodeId).toBe("Room_204");

    state = visualizerReducer(state, { type: "TOGGLE_TIER", tier: 3 });
    expect(state.visibleTiers[3]).toBe(false);

    state = visualizerReducer(state, { type: "SET_THEME", themeMode: "neon" });
    expect(state.themeMode).toBe("neon");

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
      handleVisualizerKeyDown({ key: "1", shiftKey: true }, dispatch, camera),
    ).toBe(true);
    expect(
      handleVisualizerKeyDown({ key: "@" }, dispatch, camera),
    ).toBe(true);

    expect(actions).toEqual([
      { type: "TOGGLE_ORIENTATION" },
      { type: "SELECT_NODE", nodeId: null },
      { type: "SET_CAMERA_PRESET", preset: "top-plate" },
      { type: "TOGGLE_TIER", tier: 1 },
      { type: "TOGGLE_TIER", tier: 2 },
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
    expect(html).toContain("Node Inspector");
    expect(html).toContain("Tier Distribution");
  });
});
