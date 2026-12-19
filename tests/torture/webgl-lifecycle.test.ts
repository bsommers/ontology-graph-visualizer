import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { buildHospitalitySampleDocument } from "../../src/ingest/hospitalitySample";
import { computePlateElevations, computeSceneLayout } from "../../src/layout/plateTreeLayout";
import type { OntologySceneDocument, OntologyTier } from "../../src/model/ontologyGraph";
import { CLICK_DRAG_THRESHOLD_PX, type SelectionState } from "../../src/scene/cameraContract";
import type { RendererCallbacks, RendererThemeTokens } from "../../src/scene/rendererAdapter";
import {
  DEFAULT_DARK_RENDERER_THEME,
  DEFAULT_LIGHT_RENDERER_THEME,
  DEFAULT_NEON_RENDERER_THEME,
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

  it("creates, toggles, themes, flips, and disposes 3D node and edge label sprites cleanly", () => {
    const originalDocument = globalThis.document;
    const mockCtx = {
      font: "",
      fillStyle: "",
      strokeStyle: "",
      lineWidth: 1,
      textBaseline: "alphabetic",
      clearRect() {},
      beginPath() {},
      moveTo() {},
      lineTo() {},
      quadraticCurveTo() {},
      closePath() {},
      fill() {},
      stroke() {},
      fillRect() {},
      fillText() {},
      measureText(text: string) {
        return { width: text.length * 10 };
      },
    };
    const mockDocument = {
      createElement(tagName: string) {
        if (tagName === "canvas") {
          return {
            width: 0,
            height: 0,
            getContext(kind: string) {
              return kind === "2d" ? mockCtx : null;
            },
          };
        }
        return {};
      },
    };

    Object.defineProperty(globalThis, "document", {
      value: mockDocument,
      configurable: true,
      writable: true,
    });

    const collectLabels = (scene: THREE.Scene) => {
      const nodeLabels: THREE.Sprite[] = [];
      const edgeLabels: THREE.Sprite[] = [];
      scene.traverse((obj) => {
        if (obj instanceof THREE.Sprite) {
          if (obj.userData.hitKind === "nodeLabel") {
            nodeLabels.push(obj);
          } else if (obj.userData.hitKind === "edgeLabel") {
            edgeLabels.push(obj);
          }
        }
      });
      return { nodeLabels, edgeLabels };
    };

    try {
      const harness = createMockBackendHarness();
      const renderer = new OntologySceneRenderer({ backendFactory: harness.factory });
      expect(
        renderer.mount({
          container: createMockContainer(),
          theme: DEFAULT_DARK_RENDERER_THEME,
        }),
      ).toBe(true);

      const doc = buildHospitalitySampleDocument();
      renderer.setDocument(doc);
      const scene = harness.getLastScene();
      expect(scene).not.toBeNull();
      if (!scene) {
        return;
      }

      const { nodeLabels, edgeLabels } = collectLabels(scene);
      expect(nodeLabels).toHaveLength(doc.nodes.length);
      expect(edgeLabels).toHaveLength(doc.edges.length);

      const dummyRaycaster = new THREE.Raycaster();
      for (const sprite of [...nodeLabels, ...edgeLabels]) {
        expect(sprite.visible).toBe(true);
        expect(Number.isFinite(sprite.position.x)).toBe(true);
        expect(Number.isFinite(sprite.position.y)).toBe(true);
        expect(Number.isFinite(sprite.position.z)).toBe(true);
        const hits: THREE.Intersection[] = [];
        sprite.raycast(dummyRaycaster, hits);
        expect(hits).toHaveLength(0);
      }

      // Toggle showNodeLabels / showEdgeLabels off and back on
      renderer.setTheme({
        ...DEFAULT_DARK_RENDERER_THEME,
        showNodeLabels: false,
        showEdgeLabels: true,
      });
      expect(nodeLabels.every((sprite) => !sprite.visible)).toBe(true);
      expect(edgeLabels.every((sprite) => sprite.visible)).toBe(true);

      renderer.setTheme({
        ...DEFAULT_DARK_RENDERER_THEME,
        showNodeLabels: false,
        showEdgeLabels: false,
      });
      expect(nodeLabels.every((sprite) => !sprite.visible)).toBe(true);
      expect(edgeLabels.every((sprite) => !sprite.visible)).toBe(true);

      renderer.setTheme({
        ...DEFAULT_DARK_RENDERER_THEME,
        showNodeLabels: true,
        showEdgeLabels: true,
      });
      expect(nodeLabels.every((sprite) => sprite.visible)).toBe(true);
      expect(edgeLabels.every((sprite) => sprite.visible)).toBe(true);

      // Theme switching (dark -> light -> neon) updates textures with zero material leaks
      const materialsBeforeThemeSwitch = renderer.getMetrics().activeMaterials;
      const darkNodeMap = (nodeLabels[0].material as THREE.SpriteMaterial).map;
      const darkEdgeMap = (edgeLabels[0].material as THREE.SpriteMaterial).map;

      renderer.setTheme(createRendererThemeTokens("light"));
      expect(renderer.getMetrics().activeMaterials).toBe(materialsBeforeThemeSwitch);
      const lightNodeMap = (nodeLabels[0].material as THREE.SpriteMaterial).map;
      const lightEdgeMap = (edgeLabels[0].material as THREE.SpriteMaterial).map;
      expect(lightNodeMap).not.toBe(darkNodeMap);
      expect(lightEdgeMap).not.toBe(darkEdgeMap);

      renderer.setTheme(createRendererThemeTokens("neon"));
      expect(renderer.getMetrics().activeMaterials).toBe(materialsBeforeThemeSwitch);
      const neonNodeMap = (nodeLabels[0].material as THREE.SpriteMaterial).map;
      const neonEdgeMap = (edgeLabels[0].material as THREE.SpriteMaterial).map;
      expect(neonNodeMap).not.toBe(lightNodeMap);
      expect(neonEdgeMap).not.toBe(lightEdgeMap);

      // Orientation flip updates node and edge label Y positions (all finite)
      const initialNodeYs = nodeLabels.map((sprite) => sprite.position.y);
      const initialEdgeYs = edgeLabels.map((sprite) => sprite.position.y);
      renderer.setOrientation("tier4-crown", true);
      assertAllSceneValuesFinite(scene);

      const flippedNodeYs = nodeLabels.map((sprite) => sprite.position.y);
      const flippedEdgeYs = edgeLabels.map((sprite) => sprite.position.y);
      expect(flippedNodeYs.some((y, idx) => y !== initialNodeYs[idx])).toBe(true);
      expect(flippedEdgeYs.some((y, idx) => y !== initialEdgeYs[idx])).toBe(true);

      // 20x reloads maintain constant geometries/materials and dispose() frees everything
      const baseline = renderer.getMetrics();
      for (let i = 0; i < 20; i += 1) {
        renderer.setDocument(buildHospitalitySampleDocument());
        const current = renderer.getMetrics();
        expect(current.activeGeometries).toBe(baseline.activeGeometries);
        expect(current.activeMaterials).toBe(baseline.activeMaterials);
      }

      renderer.dispose();
      expect(renderer.getMetrics()).toEqual({
        activeGeometries: 0,
        activeMaterials: 0,
        nodeCount: 0,
        edgeCount: 0,
        isDisposed: true,
        isContextLost: false,
      });

      // Lazy creation when initially disabled (false -> true)
      const lazyHarness = createMockBackendHarness();
      const lazyRenderer = new OntologySceneRenderer({
        backendFactory: lazyHarness.factory,
      });
      expect(
        lazyRenderer.mount({
          container: createMockContainer(),
          theme: {
            ...DEFAULT_DARK_RENDERER_THEME,
            showNodeLabels: false,
            showEdgeLabels: false,
          },
        }),
      ).toBe(true);
      lazyRenderer.setDocument(doc);
      const lazyScene = lazyHarness.getLastScene();
      expect(lazyScene).not.toBeNull();
      if (lazyScene) {
        const beforeEnable = collectLabels(lazyScene);
        expect(beforeEnable.nodeLabels).toHaveLength(0);
        expect(beforeEnable.edgeLabels).toHaveLength(0);

        lazyRenderer.setTheme({
          ...DEFAULT_DARK_RENDERER_THEME,
          showNodeLabels: true,
          showEdgeLabels: true,
        });
        const afterEnable = collectLabels(lazyScene);
        expect(afterEnable.nodeLabels).toHaveLength(doc.nodes.length);
        expect(afterEnable.edgeLabels).toHaveLength(doc.edges.length);
        expect(afterEnable.nodeLabels.every((sprite) => sprite.visible)).toBe(true);
        expect(afterEnable.edgeLabels.every((sprite) => sprite.visible)).toBe(true);
      }
      lazyRenderer.dispose();
      expect(lazyRenderer.getMetrics().activeGeometries).toBe(0);
      expect(lazyRenderer.getMetrics().activeMaterials).toBe(0);
    } finally {
      if (originalDocument === undefined) {
        Reflect.deleteProperty(globalThis, "document");
      } else {
        Object.defineProperty(globalThis, "document", {
          value: originalDocument,
          configurable: true,
          writable: true,
        });
      }
    }
  });

  it("toggles showPlanes and showGroupings visibility and prevents picking hidden plates", () => {
    const harness = createMockBackendHarness();
    const renderer = new OntologySceneRenderer({ backendFactory: harness.factory });
    expect(
      renderer.mount({
        container: createMockContainer(),
        theme: DEFAULT_DARK_RENDERER_THEME,
      }),
    ).toBe(true);

    const doc = buildHospitalitySampleDocument();
    renderer.setDocument(doc);
    const scene = harness.getLastScene();
    expect(scene).not.toBeNull();
    if (!scene) {
      return;
    }

    const plateMeshes: THREE.Mesh[] = [];
    const subgraphMeshes: THREE.Mesh[] = [];
    scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        if (obj.userData.hitKind === "plate") {
          plateMeshes.push(obj);
        } else if (obj.userData.hitKind === "subgraph") {
          subgraphMeshes.push(obj);
        }
      }
    });
    expect(plateMeshes).toHaveLength(4);
    expect(subgraphMeshes.length).toBeGreaterThan(0);
    expect(plateMeshes.every((mesh) => mesh.visible)).toBe(true);
    expect(subgraphMeshes.every((mesh) => mesh.visible)).toBe(true);

    // Hide nodes/other tiers so center ray aims cleanly at Tier 1 plate
    const tier1Plate = plateMeshes.find((mesh) => mesh.userData.tier === 1);
    expect(tier1Plate).toBeDefined();
    renderer.setSelection({
      selectedNodeId: null,
      hoveredNodeId: null,
      visibleTiers: { 1: true, 2: false, 3: false, 4: false },
      visibleGraphIds: [],
      orientation: "tier4-roots",
    });
    renderer.getCameraController().focusNode(
      { x: 0, y: tier1Plate?.position.y ?? 0, z: 0 },
      120,
    );
    expect(renderer.pickAtScreenPoint(400, 300)).toMatchObject({
      kind: "plate",
      tier: 1,
    });

    // showPlanes: false hides plate meshes and prevents plate hits
    renderer.setTheme({
      ...DEFAULT_DARK_RENDERER_THEME,
      showPlanes: false,
    });
    expect(plateMeshes.every((mesh) => !mesh.visible)).toBe(true);
    expect(renderer.pickAtScreenPoint(400, 300)).toEqual({ kind: "none" });

    // Restore all tiers & graphs while keeping showPlanes: false, then toggle showGroupings: false
    renderer.setSelection({
      selectedNodeId: null,
      hoveredNodeId: null,
      visibleTiers: { 1: true, 2: true, 3: true, 4: true },
      visibleGraphIds: "all",
      orientation: "tier4-roots",
    });
    expect(plateMeshes.every((mesh) => !mesh.visible)).toBe(true);
    expect(subgraphMeshes.every((mesh) => mesh.visible)).toBe(true);

    renderer.setTheme({
      ...DEFAULT_DARK_RENDERER_THEME,
      showPlanes: false,
      showGroupings: false,
    });
    expect(plateMeshes.every((mesh) => !mesh.visible)).toBe(true);
    expect(subgraphMeshes.every((mesh) => !mesh.visible)).toBe(true);

    // Omitting showPlanes/showGroupings preserves existing false flags
    const { showPlanes: _sp, showGroupings: _sg, ...themeWithoutPlaneFlags } =
      DEFAULT_DARK_RENDERER_THEME;
    void _sp;
    void _sg;
    renderer.setTheme(themeWithoutPlaneFlags);
    expect(plateMeshes.every((mesh) => !mesh.visible)).toBe(true);
    expect(subgraphMeshes.every((mesh) => !mesh.visible)).toBe(true);

    // Toggle both back on
    renderer.setTheme({
      ...DEFAULT_DARK_RENDERER_THEME,
      showPlanes: true,
      showGroupings: true,
    });
    expect(plateMeshes.every((mesh) => mesh.visible)).toBe(true);
    expect(subgraphMeshes.every((mesh) => mesh.visible)).toBe(true);

    renderer.setSelection({
      selectedNodeId: null,
      hoveredNodeId: null,
      visibleTiers: { 1: true, 2: false, 3: false, 4: false },
      visibleGraphIds: [],
      orientation: "tier4-roots",
    });
    expect(renderer.pickAtScreenPoint(400, 300)).toMatchObject({
      kind: "plate",
      tier: 1,
    });

    renderer.dispose();
    expect(renderer.getMetrics().activeGeometries).toBe(0);
    expect(renderer.getMetrics().activeMaterials).toBe(0);
  });

  it("keeps cross-tier edges attached to thick lenticular plates across flips and 20x reloads", () => {
    const harness = createMockBackendHarness();
    const renderer = new OntologySceneRenderer({ backendFactory: harness.factory });
    expect(renderer.mount({ container: createMockContainer() })).toBe(true);

    const doc = buildHospitalitySampleDocument();
    const lenticularForce = computeSceneLayout(doc, {
      planeShape: "lenticular",
      layoutMode: "force",
      planeThickness: 18,
      orientation: "tier4-roots",
    });
    const lenticularGravity = computeSceneLayout(doc, {
      planeShape: "lenticular",
      layoutMode: "gravity",
      planeThickness: 18,
      orientation: "tier4-roots",
    });
    const rectangularGrid = computeSceneLayout(doc, {
      planeShape: "rectangular",
      layoutMode: "grid",
      planeThickness: 0,
      orientation: "tier4-roots",
    });

    renderer.setDocument(doc, lenticularForce);
    const scene = harness.getLastScene();
    expect(scene).not.toBeNull();
    if (!scene) {
      return;
    }
    assertAllSceneValuesFinite(scene);

    const plateMeshes: THREE.Mesh[] = [];
    const subgraphMeshes: THREE.Mesh[] = [];
    const crossTierLines: THREE.Line[] = [];
    scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        if (obj.userData.hitKind === "plate") {
          plateMeshes.push(obj);
        } else if (obj.userData.hitKind === "subgraph") {
          subgraphMeshes.push(obj);
        }
      } else if (
        obj instanceof THREE.Line &&
        obj.userData.hitKind === "edge" &&
        obj.userData.relationKind === "cross-tier"
      ) {
        crossTierLines.push(obj);
      }
    });

    expect(plateMeshes).toHaveLength(4);
    expect(
      plateMeshes.every(
        (mesh) =>
          mesh.geometry instanceof THREE.SphereGeometry &&
          mesh.material instanceof THREE.ShaderMaterial &&
          mesh.children.some(
            (child) =>
              child instanceof THREE.Mesh &&
              child.userData.hitKind === "plateHalo" &&
              child.material instanceof THREE.ShaderMaterial,
          ) &&
          mesh.children.some((child) => child instanceof THREE.LineLoop),
      ),
    ).toBe(true);
    expect(
      subgraphMeshes.every(
        (mesh) =>
          mesh.geometry instanceof THREE.CylinderGeometry &&
          mesh.material instanceof THREE.ShaderMaterial &&
          mesh.children.some((child) => child instanceof THREE.LineLoop),
      ),
    ).toBe(true);
    expect(crossTierLines.length).toBeGreaterThan(0);

    // Light / Sky backdrop uses NormalBlending on soft cloud shaders; Dark / Space uses AdditiveBlending
    renderer.setTheme({ ...DEFAULT_LIGHT_RENDERER_THEME, backdropMode: "sky" });
    expect(
      plateMeshes.every(
        (mesh) => (mesh.material as THREE.ShaderMaterial).blending === THREE.NormalBlending,
      ),
    ).toBe(true);
    renderer.setTheme({ ...DEFAULT_NEON_RENDERER_THEME, backdropMode: "space", neonGlow: true });
    expect(
      plateMeshes.every(
        (mesh) => (mesh.material as THREE.ShaderMaterial).blending === THREE.AdditiveBlending,
      ),
    ).toBe(true);
    renderer.setTheme({ ...DEFAULT_DARK_RENDERER_THEME, backdropMode: "solid" });

    const edgeById = new Map(doc.edges.map((edge) => [edge.id, edge]));
    let sawNonZeroOffset = false;

    const verifyCrossTierEndpoints = (elevations: Readonly<Record<OntologyTier, number>>) => {
      for (const line of crossTierLines) {
        const edgeId = line.userData.edgeId as string;
        const edge = edgeById.get(edgeId);
        expect(edge).toBeDefined();
        if (!edge) {
          continue;
        }
        const srcNode = lenticularForce.nodes[edge.source];
        const dstNode = lenticularForce.nodes[edge.target];
        const srcDeltaY = elevations[srcNode.tier] - lenticularForce.plates[srcNode.tier].y;
        const dstDeltaY = elevations[dstNode.tier] - lenticularForce.plates[dstNode.tier].y;
        if (Math.abs(srcNode.position.y - lenticularForce.plates[srcNode.tier].y) > 0.01) {
          sawNonZeroOffset = true;
        }

        const posAttr = line.geometry.getAttribute("position") as THREE.BufferAttribute;
        const lastIdx = posAttr.count - 1;
        expect(posAttr.getX(0)).toBeCloseTo(srcNode.position.x, 4);
        expect(posAttr.getY(0)).toBeCloseTo(srcNode.position.y + srcDeltaY, 4);
        expect(posAttr.getZ(0)).toBeCloseTo(srcNode.position.z, 4);
        expect(posAttr.getX(lastIdx)).toBeCloseTo(dstNode.position.x, 4);
        expect(posAttr.getY(lastIdx)).toBeCloseTo(dstNode.position.y + dstDeltaY, 4);
        expect(posAttr.getZ(lastIdx)).toBeCloseTo(dstNode.position.z, 4);
      }
    };

    verifyCrossTierEndpoints(renderer.getPlateElevationsSnapshot());
    expect(sawNonZeroOffset).toBe(true);

    // Flip to tier4-crown and verify cross-tier endpoints stay attached to offset nodes
    renderer.setOrientation("tier4-crown", true);
    assertAllSceneValuesFinite(scene);
    verifyCrossTierEndpoints(renderer.getPlateElevationsSnapshot());

    // Gravity lenticular layout also renders with all finite values
    renderer.setDocument(doc, lenticularGravity);
    assertAllSceneValuesFinite(scene);

    // 20x reloads switching between rectangular and lenticular keep stable geometry/material counts
    renderer.setDocument(doc, rectangularGrid);
    const rectBaseline = renderer.getMetrics();
    renderer.setDocument(doc, lenticularForce);
    const lentBaseline = renderer.getMetrics();

    for (let i = 0; i < 20; i += 1) {
      const useLenticular = i % 2 === 0;
      renderer.setDocument(doc, useLenticular ? lenticularForce : rectangularGrid);
      const current = renderer.getMetrics();
      const expected = useLenticular ? lentBaseline : rectBaseline;
      expect(current.activeGeometries).toBe(expected.activeGeometries);
      expect(current.activeMaterials).toBe(expected.activeMaterials);
    }

    renderer.dispose();
    expect(renderer.getMetrics().activeGeometries).toBe(0);
    expect(renderer.getMetrics().activeMaterials).toBe(0);
  });

  it("supports zero-allocation XZ plate-constrained drag, hit-volume updates, pointercancel revert, and flip+reload stress", () => {
    const doc = buildHospitalitySampleDocument();
    const layout = computeSceneLayout(doc, { orientation: "tier4-roots", seed: 42 });
    const harness = createMockBackendHarness();
    const dragStarts: string[] = [];
    const dragMoves: Array<{ nodeId: string; dx: number; dz: number }> = [];
    const dragEnds: Array<{ nodeId: string; dx: number; dz: number }> = [];
    const selects: Array<string | null> = [];

    const renderer = new OntologySceneRenderer({
      backendFactory: harness.factory,
    });
    expect(
      renderer.mount({
        container: createMockContainer(800, 600),
        theme: DEFAULT_DARK_RENDERER_THEME,
        callbacks: {
          onSelectNode: (id) => selects.push(id),
          onNodeDragStart: (id) => dragStarts.push(id),
          onNodeDragMove: (nodeId, off) => dragMoves.push({ nodeId, ...off }),
          onNodeDragEnd: (nodeId, off) => dragEnds.push({ nodeId, ...off }),
        },
      }),
    ).toBe(true);

    renderer.setDocument(doc, layout);
    renderer.applyCameraPreset("top-plate");
    renderer.setPointerToolMode("move-xz");

    const edgeWithNode = doc.edges[0];
    const targetNodeId = edgeWithNode.source;
    const posBefore = renderer.getNodeWorldPosition(targetNodeId)!;
    const baselineMetrics = renderer.getMetrics();
    const camera = harness.getLastCamera()!;
    camera.updateMatrixWorld(true);

    const projectToClient = (pt: { x: number; y: number; z: number }) => {
      const ndc = new THREE.Vector3(pt.x, pt.y, pt.z).project(camera);
      return {
        x: (ndc.x * 0.5 + 0.5) * 800,
        y: (-ndc.y * 0.5 + 0.5) * 600,
      };
    };

    const startScreen = projectToClient(posBefore);
    // Short click (<4px) in move-xz selects node instead of starting drag
    harness.canvas.dispatch("pointerdown", {
      pointerId: 1,
      button: 0,
      clientX: startScreen.x,
      clientY: startScreen.y,
    });
    harness.canvas.dispatch("pointerup", {
      pointerId: 1,
      button: 0,
      clientX: startScreen.x + 1,
      clientY: startScreen.y + 1,
    });
    expect(selects).toEqual([targetNodeId]);
    expect(dragStarts).toEqual([]);

    // 20-step drag moves node strictly in XZ with 0 geometry/material allocations
    harness.canvas.dispatch("pointerdown", {
      pointerId: 2,
      button: 0,
      clientX: startScreen.x,
      clientY: startScreen.y,
    });
    for (let step = 1; step <= 20; step += 1) {
      harness.canvas.dispatch("pointermove", {
        pointerId: 2,
        button: 0,
        clientX: startScreen.x + step * 3,
        clientY: startScreen.y + step * 2,
      });
    }
    const endScreenX = startScreen.x + 60;
    const endScreenY = startScreen.y + 40;
    harness.canvas.dispatch("pointerup", {
      pointerId: 2,
      button: 0,
      clientX: endScreenX,
      clientY: endScreenY,
    });

    expect(dragStarts).toEqual([targetNodeId]);
    expect(dragMoves.length).toBeGreaterThan(0);
    expect(dragEnds).toHaveLength(1);
    expect(dragEnds[0].nodeId).toBe(targetNodeId);
    expect(Math.hypot(dragEnds[0].dx, dragEnds[0].dz)).toBeGreaterThan(1);

    const posAfter = renderer.getNodeWorldPosition(targetNodeId)!;
    expect(posAfter.y).toBe(posBefore.y);
    expect(posAfter.x).toBeCloseTo(posBefore.x + dragEnds[0].dx, 4);
    expect(posAfter.z).toBeCloseTo(posBefore.z + dragEnds[0].dz, 4);

    // Zero allocations during live drag
    const metricsAfterDrag = renderer.getMetrics();
    expect(metricsAfterDrag.activeGeometries).toBe(baselineMetrics.activeGeometries);
    expect(metricsAfterDrag.activeMaterials).toBe(baselineMetrics.activeMaterials);

    // Incident edge endpoints moved synchronously
    const scene = harness.getLastScene()!;
    let checkedIncidentEdge = false;
    scene.traverse((obj) => {
      if (obj instanceof THREE.Line && obj.userData.edgeId === edgeWithNode.id) {
        const posAttr = obj.geometry.getAttribute("position") as THREE.BufferAttribute;
        expect(posAttr.getX(0)).toBeCloseTo(posAfter.x, 3);
        expect(posAttr.getY(0)).toBeCloseTo(posAfter.y, 3);
        expect(posAttr.getZ(0)).toBeCloseTo(posAfter.z, 3);
        checkedIncidentEdge = true;
      }
    });
    expect(checkedIncidentEdge).toBe(true);

    // Updated InstancedMesh bounding volumes still allow picking at new screen point
    const movedScreen = projectToClient(posAfter);
    const repick = renderer.pickAtScreenPoint(movedScreen.x, movedScreen.y);
    expect(repick.kind).toBe("node");
    if (repick.kind === "node") {
      expect(repick.nodeId).toBe(targetNodeId);
    }

    // pointercancel reverts live drag without calling onNodeDragEnd
    const preCancelPos = renderer.getNodeWorldPosition(targetNodeId)!;
    harness.canvas.dispatch("pointerdown", {
      pointerId: 3,
      button: 0,
      clientX: movedScreen.x,
      clientY: movedScreen.y,
    });
    harness.canvas.dispatch("pointermove", {
      pointerId: 3,
      button: 0,
      clientX: movedScreen.x + 40,
      clientY: movedScreen.y + 40,
    });
    harness.canvas.dispatch("pointercancel", {
      pointerId: 3,
      button: 0,
      clientX: movedScreen.x + 40,
      clientY: movedScreen.y + 40,
    });
    expect(dragEnds).toHaveLength(1);
    const postCancelPos = renderer.getNodeWorldPosition(targetNodeId)!;
    expect(postCancelPos.x).toBeCloseTo(preCancelPos.x, 4);
    expect(postCancelPos.y).toBe(preCancelPos.y);
    expect(postCancelPos.z).toBeCloseTo(preCancelPos.z, 4);

    // Empty-space drag in move-xz falls back to orbit camera rotation cleanly
    const poseBeforeEmpty = renderer.getCameraController().getPose();
    harness.canvas.dispatch("pointerdown", {
      pointerId: 4,
      button: 0,
      clientX: 4,
      clientY: 4,
    });
    harness.canvas.dispatch("pointermove", {
      pointerId: 4,
      button: 0,
      clientX: 34,
      clientY: 24,
    });
    harness.canvas.dispatch("pointerup", {
      pointerId: 4,
      button: 0,
      clientX: 34,
      clientY: 24,
    });
    expect(renderer.getCameraController().getPose()).not.toEqual(poseBeforeEmpty);

    // 20x interleaved Crown <-> Roots flips & setDocument with manualOffsets leak 0 resources
    const movedLayout = computeSceneLayout(doc, {
      orientation: "tier4-roots",
      seed: 42,
      manualOffsets: { [targetNodeId]: { dx: dragEnds[0].dx, dz: dragEnds[0].dz } },
    });
    for (let i = 0; i < 20; i += 1) {
      renderer.setOrientation(i % 2 === 0 ? "tier4-crown" : "tier4-roots", true);
      renderer.setDocument(doc, movedLayout);
      assertAllSceneValuesFinite(harness.getLastScene()!);
    }

    renderer.dispose();
    expect(renderer.getMetrics().activeGeometries).toBe(0);
    expect(renderer.getMetrics().activeMaterials).toBe(0);
  });

  it("allocates no geometry or material while search highlights change (UX-01)", () => {
    const harness = createMockBackendHarness();
    const renderer = new OntologySceneRenderer({ backendFactory: harness.factory });
    expect(renderer.mount({ container: createMockContainer() })).toBe(true);
    const doc = buildHospitalitySampleDocument();
    renderer.setDocument(doc);
    const baseline = renderer.getMetrics();

    const selection: SelectionState = {
      selectedNodeId: null,
      hoveredNodeId: null,
      visibleTiers: { 1: true, 2: true, 3: true, 4: true },
      visibleGraphIds: "all",
      orientation: "tier4-roots",
    };
    for (let i = 0; i < 40; i += 1) {
      renderer.setSelection({
        ...selection,
        highlightedNodeIds: doc.nodes.slice(i % doc.nodes.length, (i % doc.nodes.length) + 5)
          .map((node) => node.id),
        highlightedEdgeIds: doc.edges.slice(0, i % 7).map((edge) => edge.id),
      });
      expect(renderer.getMetrics()).toEqual(baseline);
    }
    renderer.setSelection(selection);
    expect(renderer.getMetrics()).toEqual(baseline);
    renderer.dispose();
  });
});
