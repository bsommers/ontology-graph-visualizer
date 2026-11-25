import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { buildHospitalitySampleDocument } from "../../src/ingest/hospitalitySample";
import { computePlateElevations } from "../../src/layout/plateTreeLayout";
import type { OntologySceneDocument, OntologyTier } from "../../src/model/ontologyGraph";
import { CLICK_DRAG_THRESHOLD_PX, type SelectionState } from "../../src/scene/cameraContract";
import type { RendererCallbacks, RendererThemeTokens } from "../../src/scene/rendererAdapter";
import {
  DEFAULT_DARK_RENDERER_THEME,
  FLIP_ANIMATION_DURATION_MS,
  OntologySceneRenderer,
  createRendererThemeTokens,
  type BackendFactory,
  type WebGLBackendLike,
} from "../../src/scene/OntologySceneRenderer";

interface MockCanvasControl {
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
  listenerCount: (type: string) => number;
}

function createMockCanvas(width = 800, height = 600): MockCanvasControl {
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
    listenerCount(type: string) {
      return listeners.get(type)?.size ?? 0;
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
  const canvas = createMockCanvas(800, 600);
  const renderSpy = vi.fn<(scene: THREE.Scene, camera: THREE.Camera) => void>();
  const disposeSpy = vi.fn<() => void>();
  const setSizeSpy = vi.fn<(width: number, height: number, updateStyle?: boolean) => void>();
  const setClearColorSpy = vi.fn<(color: THREE.ColorRepresentation, alpha?: number) => void>();

  let lastScene: THREE.Scene | null = null;
  let lastCamera: THREE.Camera | null = null;

  const backend: WebGLBackendLike = {
    domElement: canvas.element,
    setSize: setSizeSpy,
    setPixelRatio: vi.fn(),
    setClearColor: setClearColorSpy,
    render(scene: THREE.Scene, camera: THREE.Camera) {
      lastScene = scene;
      lastCamera = camera;
      renderSpy(scene, camera);
    },
    dispose: disposeSpy,
  };

  const factory: BackendFactory = () => backend;

  return {
    canvas,
    backend,
    factory,
    renderSpy,
    disposeSpy,
    setSizeSpy,
    setClearColorSpy,
    getLastScene: () => lastScene,
    getLastCamera: () => lastCamera,
  };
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

describe("OntologySceneRenderer WebGL lifecycle & torture tests (TC-16)", () => {
  it("degrades gracefully when WebGL is unavailable or backend constructor throws", () => {
    const errors: string[] = [];
    const container = createMockContainer();

    // 1) Default factory in Node (no DOM / WebGL)
    const defaultRenderer = new OntologySceneRenderer();
    const defaultMounted = defaultRenderer.mount({
      container,
      callbacks: { onError: (msg) => errors.push(msg) },
    });
    expect(defaultMounted).toBe(false);
    expect(errors.length).toBeGreaterThanOrEqual(1);
    expect(defaultRenderer.getMetrics()).toEqual({
      activeGeometries: 0,
      activeMaterials: 0,
      nodeCount: 0,
      edgeCount: 0,
      isDisposed: false,
      isContextLost: false,
    });
    defaultRenderer.dispose();
    expect(defaultRenderer.getMetrics().isDisposed).toBe(true);

    // 2) Injected BackendFactory throwing during mount()
    const throwingFactory: BackendFactory = () => {
      throw new Error("Simulated WebGL context creation failure");
    };
    const throwingErrors: string[] = [];
    const renderer = new OntologySceneRenderer({ backendFactory: throwingFactory });
    const mounted = renderer.mount({
      container,
      callbacks: { onError: (msg) => throwingErrors.push(msg) },
    });
    expect(mounted).toBe(false);
    expect(throwingErrors).toHaveLength(1);
    expect(throwingErrors[0]).toContain("Simulated WebGL context creation failure");
    expect(renderer.getMetrics().isDisposed).toBe(false);
    expect(renderer.getMetrics().isContextLost).toBe(false);
  });

  it("handles webglcontextlost and webglcontextrestored transitions cleanly", () => {
    const harness = createMockBackendHarness();
    const lostReasons: string[] = [];
    let restoredCount = 0;

    const callbacks: RendererCallbacks = {
      onContextLost: (reason) => lostReasons.push(reason),
      onContextRestored: () => {
        restoredCount += 1;
      },
    };

    const renderer = new OntologySceneRenderer({ backendFactory: harness.factory });
    expect(
      renderer.mount({
        container: createMockContainer(),
        callbacks,
      }),
    ).toBe(true);
    renderer.setDocument(buildHospitalitySampleDocument());
    expect(renderer.getMetrics().isContextLost).toBe(false);

    const preventDefault = vi.fn();
    harness.canvas.dispatch("webglcontextlost", {
      preventDefault,
      statusMessage: "GPU reset",
    });

    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(renderer.getMetrics().isContextLost).toBe(true);
    expect(lostReasons).toEqual(["GPU reset"]);

    const rendersBeforeRestore = harness.renderSpy.mock.calls.length;
    harness.canvas.dispatch("webglcontextrestored", {});

    expect(renderer.getMetrics().isContextLost).toBe(false);
    expect(restoredCount).toBe(1);
    expect(harness.renderSpy.mock.calls.length).toBeGreaterThan(rendersBeforeRestore);

    renderer.dispose();
    expect(harness.canvas.listenerCount("webglcontextlost")).toBe(0);
    expect(harness.canvas.listenerCount("webglcontextrestored")).toBe(0);
  });

  it("releases all geometries and materials across 20x consecutive reloads and dispose()", () => {
    const harness = createMockBackendHarness();
    const renderer = new OntologySceneRenderer({ backendFactory: harness.factory });
    expect(renderer.mount({ container: createMockContainer() })).toBe(true);

    const doc = buildHospitalitySampleDocument();
    renderer.setDocument(doc);
    const baseline = renderer.getMetrics();
    expect(baseline.nodeCount).toBe(doc.nodes.length);
    expect(baseline.edgeCount).toBe(doc.edges.length);
    expect(baseline.activeGeometries).toBeGreaterThan(0);
    expect(baseline.activeMaterials).toBeGreaterThan(0);
    expect(baseline.isDisposed).toBe(false);

    for (let i = 0; i < 20; i += 1) {
      renderer.setDocument(buildHospitalitySampleDocument());
      const current = renderer.getMetrics();
      expect(current.nodeCount).toBe(doc.nodes.length);
      expect(current.edgeCount).toBe(doc.edges.length);
      expect(current.activeGeometries).toBe(baseline.activeGeometries);
      expect(current.activeMaterials).toBe(baseline.activeMaterials);
    }

    renderer.dispose();
    expect(harness.disposeSpy).toHaveBeenCalledTimes(1);
    expect(renderer.getMetrics()).toEqual({
      activeGeometries: 0,
      activeMaterials: 0,
      nodeCount: 0,
      edgeCount: 0,
      isDisposed: true,
      isContextLost: false,
    });

    // Idempotent second dispose()
    renderer.dispose();
    expect(harness.disposeSpy).toHaveBeenCalledTimes(1);
    expect(renderer.getMetrics().activeGeometries).toBe(0);
    expect(renderer.getMetrics().activeMaterials).toBe(0);
  });

  it("preserves prior valid scene and leaks zero resources when given an invalid document", () => {
    const harness = createMockBackendHarness();
    const errors: string[] = [];
    const renderer = new OntologySceneRenderer({ backendFactory: harness.factory });
    renderer.mount({
      container: createMockContainer(),
      callbacks: { onError: (msg) => errors.push(msg) },
    });

    const validDoc = buildHospitalitySampleDocument();
    renderer.setDocument(validDoc);
    const validMetrics = renderer.getMetrics();

    const invalidSchemaDoc = {
      ...validDoc,
      schemaVersion: "9.9.9",
    } as unknown as OntologySceneDocument;
    renderer.setDocument(invalidSchemaDoc);

    const danglingEdgeDoc: OntologySceneDocument = {
      ...validDoc,
      edges: [
        ...validDoc.edges,
        {
          id: "broken-edge",
          source: "Room_204",
          target: "DOES_NOT_EXIST",
          predicate: "hosp:broken",
          directed: true,
        },
      ],
    };
    renderer.setDocument(danglingEdgeDoc);

    const malformedDoc = { schemaVersion: "1.0.0" } as unknown as OntologySceneDocument;
    renderer.setDocument(malformedDoc);

    expect(errors).toHaveLength(3);
    expect(renderer.getMetrics()).toEqual(validMetrics);

    renderer.dispose();
    expect(renderer.getMetrics().activeGeometries).toBe(0);
    expect(renderer.getMetrics().activeMaterials).toBe(0);
  });

  it("animates setOrientation smoothly over 450ms and flips instantaneously with reducedMotion", () => {
    let clockMs = 1000;
    const harness = createMockBackendHarness();
    const orientationChanges: string[] = [];
    const renderer = new OntologySceneRenderer({
      backendFactory: harness.factory,
      now: () => clockMs,
    });
    renderer.mount({
      container: createMockContainer(),
      callbacks: {
        onOrientationChange: (orientation) => orientationChanges.push(orientation),
      },
    });
    renderer.setDocument(buildHospitalitySampleDocument());

    // Initial state is tier4-roots
    const initialElevations = renderer.getPlateElevationsSnapshot();
    expect(initialElevations).toEqual(computePlateElevations("tier4-roots", 120));

    // Flip to tier4-crown with animation
    renderer.setOrientation("tier4-crown");
    expect(orientationChanges).toEqual(["tier4-crown"]);

    // Midpoint (t = 0.5 at +225ms) -> all plates pass symmetrically through y = 0
    const midStillAnimating = renderer.stepAnimation(1000 + FLIP_ANIMATION_DURATION_MS / 2);
    expect(midStillAnimating).toBe(true);
    const midElevations = renderer.getPlateElevationsSnapshot();
    for (const tier of [1, 2, 3, 4] as readonly OntologyTier[]) {
      expect(midElevations[tier]).toBeCloseTo(0, 6);
    }
    const midScene = harness.getLastScene();
    expect(midScene).not.toBeNull();
    if (midScene) {
      assertAllSceneValuesFinite(midScene);
    }

    // Completion (t = 1.0 at +450ms) -> tier4-crown elevations reached
    const endStillAnimating = renderer.stepAnimation(1000 + FLIP_ANIMATION_DURATION_MS);
    expect(endStillAnimating).toBe(false);
    expect(renderer.getPlateElevationsSnapshot()).toEqual(
      computePlateElevations("tier4-crown", 120),
    );
    const endScene = harness.getLastScene();
    if (endScene) {
      assertAllSceneValuesFinite(endScene);
    }

    // Instant flip back with reducedMotion: true
    clockMs = 2000;
    renderer.setOrientation("tier4-roots", true);
    expect(renderer.getPlateElevationsSnapshot()).toEqual(
      computePlateElevations("tier4-roots", 120),
    );
    expect(renderer.stepAnimation(2000)).toBe(false);
    const reducedScene = harness.getLastScene();
    if (reducedScene) {
      assertAllSceneValuesFinite(reducedScene);
    }

    renderer.dispose();
  });

  it("supports selection highlighting, themes, picking, pointer interactions, and camera focus", () => {
    const harness = createMockBackendHarness();
    const selectedIds: Array<string | null> = [];
    const renderer = new OntologySceneRenderer({ backendFactory: harness.factory });
    renderer.mount({
      container: createMockContainer(),
      theme: DEFAULT_DARK_RENDERER_THEME,
      callbacks: {
        onSelectNode: (nodeId) => selectedIds.push(nodeId),
      },
    });
    renderer.setDocument(buildHospitalitySampleDocument());

    // Theme switching
    const lightTheme: RendererThemeTokens = createRendererThemeTokens("light");
    const neonTheme: RendererThemeTokens = createRendererThemeTokens("neon");
    renderer.setTheme(lightTheme);
    renderer.setTheme(neonTheme);
    expect(harness.setClearColorSpy).toHaveBeenLastCalledWith(neonTheme.backgroundColor, 1);

    // Focus and camera presets
    expect(renderer.focusNode("Room_204")).toBe(true);
    expect(renderer.focusNode("NON_EXISTENT_NODE")).toBe(false);
    renderer.applyCameraPreset("isometric");
    renderer.resize(1280, 720);
    expect(harness.setSizeSpy).toHaveBeenLastCalledWith(1280, 720, false);

    // Selection highlight + tier filtering
    const selection: SelectionState = {
      selectedNodeId: "Room_204",
      hoveredNodeId: "MobileKey_441",
      visibleTiers: { 1: true, 2: true, 3: true, 4: true },
      visibleGraphIds: "all",
      orientation: "tier4-roots",
    };
    renderer.setSelection(selection);
    renderer.setSelection({
      ...selection,
      visibleTiers: { 1: false, 2: true, 3: true, 4: true },
      visibleGraphIds: ["hotel-ops", "hosp-domain"],
    });

    // Pointer click vs drag + wheel interaction
    const poseBefore = renderer.getCameraController().getPose();
    harness.canvas.dispatch("pointerdown", {
      pointerId: 1,
      button: 0,
      clientX: 400,
      clientY: 300,
      shiftKey: false,
      altKey: false,
    });
    harness.canvas.dispatch("pointerup", {
      pointerId: 1,
      button: 0,
      clientX: 400 + CLICK_DRAG_THRESHOLD_PX - 1,
      clientY: 300,
      shiftKey: false,
      altKey: false,
    });
    expect(selectedIds).toHaveLength(1);

    // Left-drag rotates camera and does NOT emit click selection
    harness.canvas.dispatch("pointerdown", {
      pointerId: 2,
      button: 0,
      clientX: 200,
      clientY: 200,
      shiftKey: false,
      altKey: false,
    });
    harness.canvas.dispatch("pointermove", {
      pointerId: 2,
      button: 0,
      clientX: 260,
      clientY: 225,
      shiftKey: false,
      altKey: false,
    });
    harness.canvas.dispatch("pointerup", {
      pointerId: 2,
      button: 0,
      clientX: 260,
      clientY: 225,
      shiftKey: false,
      altKey: false,
    });
    expect(selectedIds).toHaveLength(1);
    expect(renderer.getCameraController().getPose().azimuthRad).not.toBeCloseTo(
      poseBefore.azimuthRad,
      5,
    );

    // Shift+Left drag pans target
    const targetBeforePan = renderer.getCameraController().getPose().target;
    harness.canvas.dispatch("pointerdown", {
      pointerId: 3,
      button: 0,
      clientX: 300,
      clientY: 300,
      shiftKey: true,
      altKey: false,
    });
    harness.canvas.dispatch("pointermove", {
      pointerId: 3,
      button: 0,
      clientX: 340,
      clientY: 320,
      shiftKey: true,
      altKey: false,
    });
    harness.canvas.dispatch("pointerup", {
      pointerId: 3,
      button: 0,
      clientX: 340,
      clientY: 320,
      shiftKey: true,
      altKey: false,
    });
    const targetAfterPan = renderer.getCameraController().getPose().target;
    expect(targetAfterPan).not.toEqual(targetBeforePan);

    // Alt+Left drag tilts horizon
    const tiltBefore = renderer.getCameraController().getPose().tiltRad;
    harness.canvas.dispatch("pointerdown", {
      pointerId: 4,
      button: 0,
      clientX: 300,
      clientY: 300,
      shiftKey: false,
      altKey: true,
    });
    harness.canvas.dispatch("pointermove", {
      pointerId: 4,
      button: 0,
      clientX: 350,
      clientY: 300,
      shiftKey: false,
      altKey: true,
    });
    harness.canvas.dispatch("pointerup", {
      pointerId: 4,
      button: 0,
      clientX: 350,
      clientY: 300,
      shiftKey: false,
      altKey: true,
    });
    expect(renderer.getCameraController().getPose().tiltRad).not.toBeCloseTo(tiltBefore, 5);

    // Wheel zooms cleanly
    const distBeforeWheel = renderer.getCameraController().getPose().distance;
    harness.canvas.dispatch("wheel", {
      deltaY: -120,
      preventDefault: vi.fn(),
    });
    expect(renderer.getCameraController().getPose().distance).toBeLessThan(distBeforeWheel);

    // Raycast sanity (off-canvas far corner returns "none", center after focus returns valid HitResult)
    renderer.focusNode("Room_204");
    const centerHit = renderer.pickAtScreenPoint(400, 300);
    expect(centerHit.kind).toBe("node");
    if (centerHit.kind === "node") {
      expect(centerHit.nodeId).toBe("Room_204");
    }
    expect(renderer.pickAtScreenPoint(Number.NaN, 300)).toEqual({ kind: "none" });

    const scene = harness.getLastScene();
    expect(scene).not.toBeNull();
    if (scene) {
      assertAllSceneValuesFinite(scene);
    }

    // Exercise diffuse outer space, diffuse blue sky, and neon filament glow without leaking GPU resources
    renderer.setTheme({
      mode: "dark",
      backgroundColor: "#0f172a",
      backdropMode: "space",
      neonGlow: true,
      plateColors: { 1: "#4e9af7", 2: "#4dc4be", 3: "#6dbd64", 4: "#f5a442" },
      edgeColors: { intraGraph: "#64748b", interGraph: "#38bdf8", crossTier: "#c084fc" },
      highlightColor: "#facc15",
    });
    renderer.setTheme({
      mode: "light",
      backgroundColor: "#f3f4f6",
      backdropMode: "sky",
      neonGlow: true,
      plateColors: { 1: "#2563eb", 2: "#0891b2", 3: "#059669", 4: "#d97706" },
      edgeColors: { intraGraph: "#64748b", interGraph: "#0284c7", crossTier: "#7c3aed" },
      highlightColor: "#dc2626",
    });
    renderer.setTheme({
      mode: "dark",
      backgroundColor: "#0f172a",
      backdropMode: "solid",
      neonGlow: false,
      plateColors: { 1: "#4e9af7", 2: "#4dc4be", 3: "#6dbd64", 4: "#f5a442" },
      edgeColors: { intraGraph: "#64748b", interGraph: "#38bdf8", crossTier: "#c084fc" },
      highlightColor: "#facc15",
    });

    renderer.dispose();
    expect(renderer.getMetrics().activeGeometries).toBe(0);
    expect(renderer.getMetrics().activeMaterials).toBe(0);
  });
});
