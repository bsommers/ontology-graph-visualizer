import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { ThemeProvider, darkTheme } from "lumagrid";
import { App } from "../../src/App";
import { buildHospitalitySampleDocument } from "../../src/ingest/hospitalitySample";
import { computePlateElevations, computeSceneLayout } from "../../src/layout/plateTreeLayout";
import { previewDeleteNodeImpact } from "../../src/model/editorCommands";
import {
  getNodeDetail,
  validateSceneDocument,
  type OntologyTier,
} from "../../src/model/ontologyGraph";
import {
  DEFAULT_SEARCH_FILTER,
  filterSceneEntities,
} from "../../src/model/searchFilter";
import {
  CameraController,
  isPointerClick,
  type Vec3,
} from "../../src/scene/cameraContract";
import {
  FLIP_ANIMATION_DURATION_MS,
  OntologySceneRenderer,
  type BackendFactory,
  type WebGLBackendLike,
} from "../../src/scene/OntologySceneRenderer";
import { NodeInspectorPanel } from "../../src/ui/NodeInspectorPanel";
import { VisualizerShell } from "../../src/ui/VisualizerShell";
import {
  createInitialVisualizerState,
  handleVisualizerKeyDown,
  visualizerReducer,
  type VisualizerAction,
} from "../../src/ui/useVisualizerStore";

interface MockCanvasHarness {
  readonly element: {
    readonly style: { width?: string; height?: string; display?: string };
    readonly parentNode: unknown;
    addEventListener: (type: string, listener: EventListenerOrEventListenerObject) => void;
    removeEventListener: (type: string, listener: EventListenerOrEventListenerObject) => void;
    getBoundingClientRect: () => {
      readonly left: number;
      readonly top: number;
      readonly width: number;
      readonly height: number;
    };
    setPointerCapture: (pointerId: number) => void;
    releasePointerCapture: (pointerId: number) => void;
    remove: () => void;
  };
  dispatch: (type: string, eventInit?: Record<string, unknown>) => void;
}

function createMockCanvasHarness(width = 800, height = 600): MockCanvasHarness {
  const listeners = new Map<string, Set<EventListenerOrEventListenerObject>>();
  const element = {
    style: {},
    parentNode: null as unknown,
    addEventListener(type: string, listener: EventListenerOrEventListenerObject) {
      let bucket = listeners.get(type);
      if (!bucket) {
        bucket = new Set();
        listeners.set(type, bucket);
      }
      bucket.add(listener);
    },
    removeEventListener(type: string, listener: EventListenerOrEventListenerObject) {
      listeners.get(type)?.delete(listener);
    },
    getBoundingClientRect() {
      return { left: 0, top: 0, width, height };
    },
    setPointerCapture() {},
    releasePointerCapture() {},
    remove() {},
  };

  return {
    element,
    dispatch(type: string, eventInit: Record<string, unknown> = {}) {
      const eventObj = { type, ...eventInit } as unknown as Event;
      const bucket = listeners.get(type);
      if (!bucket) {
        return;
      }
      for (const listener of Array.from(bucket)) {
        if (typeof listener === "function") {
          listener(eventObj);
        } else {
          listener.handleEvent(eventObj);
        }
      }
    },
  };
}

function createMockContainer(width = 800, height = 600): HTMLElement {
  return {
    clientWidth: width,
    clientHeight: height,
    appendChild() {
      return null;
    },
    getBoundingClientRect() {
      return { left: 0, top: 0, width, height };
    },
  } as unknown as HTMLElement;
}

function createMockBackendHarness() {
  const canvas = createMockCanvasHarness(800, 600);
  let lastScene: THREE.Scene | null = null;
  const renderSpy = vi.fn<(scene: THREE.Scene, camera: THREE.Camera) => void>();

  const backend: WebGLBackendLike = {
    domElement: canvas.element,
    setSize: vi.fn(),
    setPixelRatio: vi.fn(),
    setClearColor: vi.fn(),
    render(scene: THREE.Scene, camera: THREE.Camera) {
      lastScene = scene;
      renderSpy(scene, camera);
    },
    dispose: vi.fn(),
  };

  const factory: BackendFactory = () => backend;

  return {
    canvas,
    factory,
    renderSpy,
    getLastScene: () => lastScene,
  };
}

function isFiniteVec3(v: Vec3): boolean {
  return Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
}

function assertAllSceneValuesFinite(scene: THREE.Scene): void {
  scene.updateMatrixWorld(true);
  scene.traverse((obj) => {
    expect(Number.isFinite(obj.position.x)).toBe(true);
    expect(Number.isFinite(obj.position.y)).toBe(true);
    expect(Number.isFinite(obj.position.z)).toBe(true);

    if (obj instanceof THREE.InstancedMesh) {
      const arr = obj.instanceMatrix.array as Float32Array;
      for (let i = 0; i < obj.count * 16; i += 1) {
        expect(Number.isFinite(arr[i])).toBe(true);
      }
    } else if (obj instanceof THREE.Line || obj instanceof THREE.Mesh) {
      const posAttr = obj.geometry.getAttribute("position");
      if (posAttr) {
        const arr = posAttr.array as Float32Array;
        for (let i = 0; i < arr.length; i += 1) {
          expect(Number.isFinite(arr[i])).toBe(true);
        }
      }
    }
  });
}

describe("TC-17: End-to-end 4-tier ontology visualizer user journey", () => {
  it("loads sample ontology, navigates 3-space camera, picks Room_204, flips axis to crown, and renders inspector SSR cleanly", () => {
    // 1. Load, validate, and compute initial "tier4-roots" layout
    const doc = buildHospitalitySampleDocument();
    const validation = validateSceneDocument(doc);
    expect(validation.ok).toBe(true);
    expect(validation.issues).toEqual([]);

    const rootsLayout = computeSceneLayout(doc, { orientation: "tier4-roots" });
    expect(rootsLayout.orientation).toBe("tier4-roots");
    expect(rootsLayout.nodes["Room_204"]?.position.y).toBe(-180);
    expect(rootsLayout.nodes["bfo:MaterialEntity"]?.position.y).toBe(180);

    // Mount OntologySceneRenderer with a testable WebGL backend seam
    let clockMs = 1000;
    const harness = createMockBackendHarness();
    const selectedFromCanvas: Array<string | null> = [];
    const orientationEvents: string[] = [];

    const renderer = new OntologySceneRenderer({
      backendFactory: harness.factory,
      now: () => clockMs,
    });
    const mounted = renderer.mount({
      container: createMockContainer(800, 600),
      callbacks: {
        onSelectNode: (nodeId) => selectedFromCanvas.push(nodeId),
        onOrientationChange: (orientation) => orientationEvents.push(orientation),
      },
    });
    expect(mounted).toBe(true);
    renderer.setDocument(doc, rootsLayout);
    expect(renderer.getPlateElevationsSnapshot()).toEqual(
      computePlateElevations("tier4-roots", 120),
    );

    // 2. Exercise 3-space camera navigation (rotate, tilt, zoom, pan)
    const camera = renderer.getCameraController();
    const beforeUp = camera.toWorldTransform().up;
    const beforePose = camera.getPose();

    camera.rotate(0.35, -0.15);
    camera.zoom(0.8);
    camera.pan(28, -16);
    const tiltedPose = camera.tilt(Math.PI / 6);

    expect(tiltedPose.tiltRad).toBeCloseTo(Math.PI / 6, 6);
    expect(tiltedPose.distance).toBeLessThan(beforePose.distance);

    const worldTransform = camera.toWorldTransform();
    expect(isFiniteVec3(worldTransform.position)).toBe(true);
    expect(isFiniteVec3(worldTransform.target)).toBe(true);
    expect(isFiniteVec3(worldTransform.up)).toBe(true);

    const upMagnitude = Math.hypot(
      worldTransform.up.x,
      worldTransform.up.y,
      worldTransform.up.z,
    );
    expect(upMagnitude).toBeCloseTo(1, 6);

    // Tilting around forward vector rotates the camera up vector away from un-tilted up
    const upDelta = Math.hypot(
      worldTransform.up.x - beforeUp.x,
      worldTransform.up.y - beforeUp.y,
      worldTransform.up.z - beforeUp.z,
    );
    expect(upDelta).toBeGreaterThan(0.1);

    // Verify forward and up remain orthogonal
    const forward = {
      x: worldTransform.target.x - worldTransform.position.x,
      y: worldTransform.target.y - worldTransform.position.y,
      z: worldTransform.target.z - worldTransform.position.z,
    };
    const forwardLen = Math.hypot(forward.x, forward.y, forward.z);
    const dotForwardUp =
      (forward.x * worldTransform.up.x +
        forward.y * worldTransform.up.y +
        forward.z * worldTransform.up.z) /
      forwardLen;
    expect(Math.abs(dotForwardUp)).toBeLessThan(1e-6);

    // 3. Click-pick / select Room_204 (isPointerClick + SELECT_NODE + getNodeDetail)
    let state = createInitialVisualizerState(doc);
    const dispatch = (action: VisualizerAction) => {
      state = visualizerReducer(state, action);
    };

    expect(renderer.focusNode("Room_204")).toBe(true);
    // Re-orient camera from above Room_204 so no sibling node blocks the center ray
    camera.resetTilt();
    const focusedPose = camera.getPose();
    camera.rotate(0, -focusedPose.polarRad + 0.15);

    expect(isPointerClick(400, 300, 401.5, 301)).toBe(true);
    harness.canvas.dispatch("pointerdown", {
      pointerId: 1,
      button: 0,
      clientX: 400,
      clientY: 300,
    });
    harness.canvas.dispatch("pointerup", {
      pointerId: 1,
      button: 0,
      clientX: 401.5,
      clientY: 301,
    });

    const pickedHit = renderer.pickAtScreenPoint(401.5, 301);
    expect(pickedHit.kind).toBe("node");
    if (pickedHit.kind === "node") {
      expect(pickedHit.nodeId).toBe("Room_204");
    }
    expect(selectedFromCanvas).toEqual(["Room_204"]);

    dispatch({ type: "SELECT_NODE", nodeId: "Room_204" });
    expect(state.selectedNodeId).toBe("Room_204");
    renderer.setSelection({
      selectedNodeId: state.selectedNodeId,
      hoveredNodeId: state.hoveredNodeId,
      visibleTiers: state.visibleTiers,
      visibleGraphIds: state.visibleGraphIds,
      orientation: state.orientation,
    });

    const detail = getNodeDetail(doc, "Room_204");
    expect(detail).not.toBeNull();
    if (!detail) {
      throw new Error("Expected Room_204 detail snapshot");
    }
    expect(detail.node.id).toBe("Room_204");
    expect(detail.graph?.id).toBe("hotel-ops");

    // Cross-tier lineage spans all 4 tiers: bfo:MaterialEntity -> cco:Facility -> hosp:Room -> Room_204
    expect(detail.tierLineage[1].map((n) => n.id)).toContain("bfo:MaterialEntity");
    expect(detail.tierLineage[2].map((n) => n.id)).toContain("cco:Facility");
    expect(detail.tierLineage[3].map((n) => n.id)).toContain("hosp:Room");
    expect(detail.tierLineage[4].map((n) => n.id)).toEqual(
      expect.arrayContaining(["Room_205", "Room_206"]),
    );

    // Intra-graph & inter-graph links: Room_205, Door_Lock_204, res_8841
    const linkedIds = new Set<string>([
      ...detail.incoming["intra-graph"].map((e) => e.source),
      ...detail.incoming["inter-graph"].map((e) => e.source),
      ...detail.outgoing["intra-graph"].map((e) => e.target),
      ...detail.outgoing["inter-graph"].map((e) => e.target),
    ]);
    expect(linkedIds.has("Room_205")).toBe(true);
    expect(linkedIds.has("Door_Lock_204")).toBe(true);
    expect(linkedIds.has("res_8841")).toBe(true);

    // 4. Trigger "F" key -> flip orientation from "tier4-roots" to "tier4-crown"
    const handledFlip = handleVisualizerKeyDown(
      { key: "f" },
      dispatch,
      camera,
      { bounds: rootsLayout.bounds, orientation: state.orientation },
    );
    expect(handledFlip).toBe(true);
    expect(state.orientation).toBe("tier4-crown");

    const crownLayout = computeSceneLayout(doc, { orientation: state.orientation });
    expect(crownLayout.nodes["Room_204"]?.position.y).toBe(180);
    expect(crownLayout.nodes["bfo:MaterialEntity"]?.position.y).toBe(-180);

    renderer.setOrientation(state.orientation);
    expect(orientationEvents).toEqual(["tier4-crown"]);

    // Step animation halfway and to completion without NaNs
    expect(renderer.stepAnimation(clockMs + FLIP_ANIMATION_DURATION_MS / 2)).toBe(true);
    const midElevations = renderer.getPlateElevationsSnapshot();
    for (const tier of [1, 2, 3, 4] as readonly OntologyTier[]) {
      expect(midElevations[tier]).toBeCloseTo(0, 6);
    }
    const midScene = harness.getLastScene();
    expect(midScene).not.toBeNull();
    if (midScene) {
      assertAllSceneValuesFinite(midScene);
    }

    clockMs += FLIP_ANIMATION_DURATION_MS;
    expect(renderer.stepAnimation(clockMs)).toBe(false);
    expect(renderer.getPlateElevationsSnapshot()).toEqual(
      computePlateElevations("tier4-crown", 120),
    );
    const endScene = harness.getLastScene();
    expect(endScene).not.toBeNull();
    if (endScene) {
      assertAllSceneValuesFinite(endScene);
    }

    // 5. Render <ThemeProvider> + <VisualizerShell> / <NodeInspectorPanel> via renderToStaticMarkup
    const inspectorHtml = renderToStaticMarkup(
      createElement(ThemeProvider, {
        theme: darkTheme,
        children: createElement(NodeInspectorPanel, {
          document: state.document,
          selectedNodeId: state.selectedNodeId,
          onSelectNode: () => {},
        }),
      }),
    );
    expect(inspectorHtml).toContain("Node Inspector: Room 204");
    expect(inspectorHtml).toContain("Room 204");
    expect(inspectorHtml).toContain("Deluxe King");
    expect(inspectorHtml).toContain("Occupied");
    expect(inspectorHtml).toContain("Room 205");
    expect(inspectorHtml).toContain("Door Lock 204");
    expect(inspectorHtml).toContain("Reservation #8841");
    expect(inspectorHtml).toContain("Cross-Tier Lineage");
    expect(inspectorHtml).toContain("MaterialEntity");
    expect(inspectorHtml).toContain("Facility");
    expect(inspectorHtml).toContain("Room");
    expect(inspectorHtml).not.toContain("<script");
    expect(inspectorHtml).not.toContain("NaN");

    const shellHtml = renderToStaticMarkup(
      createElement(VisualizerShell, {
        initialDocument: state.document,
        createRenderer: () => new OntologySceneRenderer({ backendFactory: harness.factory }),
      }),
    );
    expect(shellHtml).toContain(
      "Hospitality, Smart Building IoT &amp; Cybersecurity 4-Tier Ontology",
    );
    expect(shellHtml).toContain("Tier 4: Roots (F)");
    expect(shellHtml).toContain("Node Inspector");
    expect(shellHtml).toContain("Tier Distribution");
    expect(shellHtml).not.toContain("<script");

    const appHtml = renderToStaticMarkup(createElement(App));
    expect(appHtml).toContain("Tier 4: Roots (F)");

    // Also verify flipped state label equivalence for "Tier 4: Crown"
    const flipLabel =
      state.orientation === "tier4-crown" ? "Tier 4: Crown" : "Tier 4: Roots";
    expect(flipLabel).toBe("Tier 4: Crown");

    // Verify standalone CameraController sanity as well
    const standaloneCam = new CameraController();
    expect(isFiniteVec3(standaloneCam.toWorldTransform().position)).toBe(true);

    renderer.dispose();
    expect(renderer.getMetrics().isDisposed).toBe(true);
  });

  it("executes Phase 1 editor journey: create node, Click-to-Link, edit constraint, cascade delete, Ctrl+Z undo & redo", () => {
    const doc = buildHospitalitySampleDocument();
    let state = createInitialVisualizerState(doc);
    const dispatch = (action: VisualizerAction) => {
      state = visualizerReducer(state, action);
    };
    const camera = new CameraController();

    // 1. Create a new Tier 4 node
    dispatch({
      type: "APPLY_EDITOR_OP",
      op: {
        type: "create-node",
        input: {
          tier: 4,
          graphId: "hotel-ops",
          id: "Sensor_204_Air",
          label: "Air Sensor 204",
          kind: "instance",
        },
      },
      label: "Create Air Sensor 204",
    });
    expect(state.selectedNodeId).toBe("Sensor_204_Air");

    // 2. Click-to-Link to Room_204
    dispatch({
      type: "START_LINK_PICK",
      sourceNodeId: "Sensor_204_Air",
      predicate: "hosp:monitorsRoom",
    });
    dispatch({ type: "VIEWPORT_CLICK_NODE", nodeId: "Room_204" });
    expect(
      state.document.edges.some(
        (e) =>
          e.source === "Sensor_204_Air" &&
          e.target === "Room_204" &&
          e.predicate === "hosp:monitorsRoom",
      ),
    ).toBe(true);

    // 3. Add SHACL constraint & update label
    dispatch({
      type: "APPLY_EDITOR_OP",
      op: {
        type: "update-node",
        nodeId: "Sensor_204_Air",
        patch: { label: "Air Quality Sensor 204", constraints: ["ppm <= 1000"] },
      },
      label: "Edit Air Sensor 204",
    });

    // 4. Preview delete impact & cascade delete
    const impact = previewDeleteNodeImpact(state.stack, "Sensor_204_Air");
    expect(impact?.incidentEdges).toHaveLength(1);
    dispatch({
      type: "APPLY_EDITOR_OP",
      op: { type: "delete-node", nodeId: "Sensor_204_Air", policy: "cascade" },
      label: "Cascade delete Air Sensor 204",
    });
    expect(state.document.nodes.some((n) => n.id === "Sensor_204_Air")).toBe(false);

    // 5. Ctrl+Z undo restores node + incident edge cleanly
    expect(handleVisualizerKeyDown({ key: "z", ctrlKey: true }, dispatch, camera)).toBe(true);
    expect(state.document.nodes.some((n) => n.id === "Sensor_204_Air")).toBe(true);
    expect(
      state.document.edges.some(
        (e) => e.source === "Sensor_204_Air" && e.target === "Room_204",
      ),
    ).toBe(true);

    // 6. Ctrl+Shift+Z redo removes it again and renders cleanly with zero leaks
    expect(
      handleVisualizerKeyDown({ key: "Z", ctrlKey: true, shiftKey: true }, dispatch, camera),
    ).toBe(true);
    expect(state.document.nodes.some((n) => n.id === "Sensor_204_Air")).toBe(false);

    const harness = createMockBackendHarness();
    const renderer = new OntologySceneRenderer({ backendFactory: harness.factory });
    expect(renderer.mount({ container: createMockContainer(800, 600) })).toBe(true);
    renderer.setDocument(state.document, computeSceneLayout(state.document));
    const scene = harness.getLastScene();
    expect(scene).not.toBeNull();
    if (scene) {
      assertAllSceneValuesFinite(scene);
    }
    renderer.dispose();
    expect(renderer.getMetrics().activeGeometries).toBe(0);
    expect(renderer.getMetrics().activeMaterials).toBe(0);
  });
});

describe("UX-01 search highlight and focus jump", () => {
  it("dims non-matching nodes, restores them on clear, and focuses the matched node", () => {
    const harness = createMockBackendHarness();
    const renderer = new OntologySceneRenderer({ backendFactory: harness.factory });
    expect(renderer.mount({ container: createMockContainer(800, 600) })).toBe(true);

    let state = createInitialVisualizerState(buildHospitalitySampleDocument());
    state = visualizerReducer(state, { type: "SET_SEARCH_QUERY", query: "Room 204" });
    const layout = computeSceneLayout(state.document, { orientation: state.orientation });
    renderer.setDocument(state.document, layout);

    const result = filterSceneEntities(state.document, {
      ...DEFAULT_SEARCH_FILTER,
      query: state.searchQuery,
    });
    expect(result.highlightNodeIds).toContain("Room_204");
    expect(result.highlightNodeIds.length).toBeLessThan(state.document.nodes.length);

    const readColours = (): string[] => {
      const colours: string[] = [];
      const colour = new THREE.Color();
      harness.getLastScene()?.traverse((obj) => {
        if (obj instanceof THREE.InstancedMesh) {
          for (let i = 0; i < obj.count; i += 1) {
            obj.getColorAt(i, colour);
            colours.push(colour.getHexString());
          }
        }
      });
      return colours;
    };

    const baseColours = readColours();
    expect(baseColours).toHaveLength(state.document.nodes.length);
    const countUnchanged = () =>
      readColours().filter((hex, i) => hex === baseColours[i]).length;

    const select = (nodes: readonly string[] | null, edges: readonly string[] | null) => {
      renderer.setSelection({
        selectedNodeId: null,
        hoveredNodeId: null,
        visibleTiers: state.visibleTiers,
        visibleGraphIds: state.visibleGraphIds,
        orientation: state.orientation,
        highlightedNodeIds: nodes,
        highlightedEdgeIds: edges,
      });
    };

    select(result.highlightNodeIds, result.highlightEdgeIds);
    expect(countUnchanged()).toBe(result.highlightNodeIds.length);

    select([], []);
    expect(countUnchanged()).toBe(0);

    select(null, null);
    expect(countUnchanged()).toBe(state.document.nodes.length);

    expect(renderer.focusNode("Room_204")).toBe(true);
    expect(renderer.getCameraController().getPose().target).toEqual(
      layout.nodes["Room_204"]?.position,
    );

    const shellHtml = renderToStaticMarkup(
      createElement(VisualizerShell, { initialDocument: state.document }),
    );
    expect(shellHtml).toContain('data-testid="viewport-search-input"');

    renderer.dispose();
  });
});

describe("DATA-02 module reorder", () => {
  it("moves a Tier 4 KG down, rearranges the plate, and restores on Undo/Redo", () => {
    const initial = createInitialVisualizerState(buildHospitalitySampleDocument());
    const nodePositions = (doc: typeof initial.document) => computeSceneLayout(doc).nodes;
    const hotelNode = initial.document.nodes.find((n) => n.graphId === "hotel-ops")!;
    const before = nodePositions(initial.document);

    const moved = visualizerReducer(initial, {
      type: "REORDER_MODULE",
      tier: 4,
      moduleId: "hotel-ops",
      direction: "down",
    });
    expect(moved.stack.tier4Graphs.map((m) => m.id)).toEqual([
      "smart-building-iot",
      "hotel-ops",
      "security-network",
    ]);
    const after = nodePositions(moved.document);
    expect(after[hotelNode.id]?.position).not.toEqual(before[hotelNode.id]?.position);

    const undone = visualizerReducer(moved, { type: "UNDO" });
    expect(nodePositions(undone.document)).toEqual(before);

    const redone = visualizerReducer(undone, { type: "REDO" });
    expect(nodePositions(redone.document)).toEqual(after);
  });
});
