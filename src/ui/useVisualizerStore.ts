import { useCallback, useReducer } from "react";
import type {
  OntologySceneDocument,
  OntologyTier,
  TreeOrientation,
} from "../model/ontologyGraph";
import type { Vec3 } from "../layout/plateTreeLayout";
import type { CameraController, CameraPreset } from "../scene/cameraContract";

export interface VisualizerState {
  readonly document: OntologySceneDocument;
  readonly orientation: TreeOrientation;
  readonly selectedNodeId: string | null;
  readonly hoveredNodeId: string | null;
  readonly visibleTiers: Readonly<Record<OntologyTier, boolean>>;
  readonly visibleGraphIds: readonly string[] | "all";
  readonly themeMode: "dark" | "light" | "neon";
  readonly cameraPreset: CameraPreset;
  readonly reducedMotion: boolean;
  readonly errorMessage: string | null;
  readonly contextLost: boolean;
}

export type VisualizerAction =
  | { readonly type: "TOGGLE_ORIENTATION" }
  | { readonly type: "SET_ORIENTATION"; readonly orientation: TreeOrientation }
  | { readonly type: "SELECT_NODE"; readonly nodeId: string | null }
  | { readonly type: "HOVER_NODE"; readonly nodeId: string | null }
  | { readonly type: "TOGGLE_TIER"; readonly tier: OntologyTier }
  | { readonly type: "SET_THEME"; readonly themeMode: "dark" | "light" | "neon" }
  | { readonly type: "SET_DOCUMENT"; readonly document: OntologySceneDocument }
  | { readonly type: "SET_ERROR"; readonly message: string | null }
  | { readonly type: "SET_CONTEXT_LOST"; readonly contextLost: boolean }
  | { readonly type: "SET_CAMERA_PRESET"; readonly preset: CameraPreset }
  | { readonly type: "RESET_VIEW" };

export interface VisualizerKeyEvent {
  readonly key: string;
  readonly shiftKey?: boolean;
  readonly altKey?: boolean;
  readonly ctrlKey?: boolean;
  readonly metaKey?: boolean;
}

export interface KeyBindingContext {
  readonly bounds?: { readonly min: Vec3; readonly max: Vec3 };
  readonly orientation?: TreeOrientation;
}

const DEFAULT_VISIBLE_TIERS: Readonly<Record<OntologyTier, boolean>> = {
  1: true,
  2: true,
  3: true,
  4: true,
};

const ROTATE_STEP_RAD = 0.12;
const PAN_STEP = 24;
const TILT_STEP_RAD = 0.08;
const ZOOM_IN_FACTOR = 0.85;
const ZOOM_OUT_FACTOR = 1.18;

const PRESET_BY_DIGIT: Readonly<Record<string, CameraPreset>> = {
  "1": "isometric",
  "2": "top-plate",
  "3": "side-tree",
  "4": "roots-up",
};

const SHIFT_TIER_BY_KEY: Readonly<Record<string, OntologyTier>> = {
  "!": 1,
  "@": 2,
  "#": 3,
  $: 4,
};

/** Builds the initial visualizer state for a given ontology scene document. */
export function createInitialVisualizerState(
  initialDoc: OntologySceneDocument,
  reducedMotion = false,
): VisualizerState {
  return {
    document: initialDoc,
    orientation: "tier4-roots",
    selectedNodeId: null,
    hoveredNodeId: null,
    visibleTiers: { ...DEFAULT_VISIBLE_TIERS },
    visibleGraphIds: "all",
    themeMode: "dark",
    cameraPreset: "isometric",
    reducedMotion,
    errorMessage: null,
    contextLost: false,
  };
}

/** Pure state reducer for 4-tier ontology visualization controls and selection. */
export function visualizerReducer(
  state: VisualizerState,
  action: VisualizerAction,
): VisualizerState {
  switch (action.type) {
    case "TOGGLE_ORIENTATION":
      return {
        ...state,
        orientation:
          state.orientation === "tier4-roots" ? "tier4-crown" : "tier4-roots",
      };
    case "SET_ORIENTATION":
      return {
        ...state,
        orientation: action.orientation,
      };
    case "SELECT_NODE":
      return {
        ...state,
        selectedNodeId: action.nodeId,
      };
    case "HOVER_NODE":
      return {
        ...state,
        hoveredNodeId: action.nodeId,
      };
    case "TOGGLE_TIER":
      return {
        ...state,
        visibleTiers: {
          ...state.visibleTiers,
          [action.tier]: !state.visibleTiers[action.tier],
        },
      };
    case "SET_THEME":
      return {
        ...state,
        themeMode: action.themeMode,
      };
    case "SET_DOCUMENT":
      return {
        ...state,
        document: action.document,
        selectedNodeId: null,
        hoveredNodeId: null,
        visibleGraphIds: "all",
        errorMessage: null,
      };
    case "SET_ERROR":
      return {
        ...state,
        errorMessage: action.message,
      };
    case "SET_CONTEXT_LOST":
      return {
        ...state,
        contextLost: action.contextLost,
      };
    case "SET_CAMERA_PRESET":
      return {
        ...state,
        cameraPreset: action.preset,
      };
    case "RESET_VIEW":
      return {
        ...state,
        selectedNodeId: null,
        hoveredNodeId: null,
        visibleTiers: { ...DEFAULT_VISIBLE_TIERS },
        visibleGraphIds: "all",
        cameraPreset: "isometric",
      };
  }
}

/** Maps Section 5.6 keyboard bindings to store actions and camera controller operations. */
export function handleVisualizerKeyDown(
  keyEventLike: VisualizerKeyEvent,
  dispatch: (action: VisualizerAction) => void,
  camera: CameraController | null,
  context?: KeyBindingContext,
): boolean {
  if (keyEventLike.ctrlKey || keyEventLike.metaKey || keyEventLike.altKey) {
    return false;
  }

  const { key, shiftKey = false } = keyEventLike;
  const lower = key.toLowerCase();

  if (shiftKey && (key === "1" || key === "2" || key === "3" || key === "4")) {
    const tier = Number(key) as OntologyTier;
    dispatch({ type: "TOGGLE_TIER", tier });
    return true;
  }

  const shiftedTier = SHIFT_TIER_BY_KEY[key];
  if (shiftedTier !== undefined) {
    dispatch({ type: "TOGGLE_TIER", tier: shiftedTier });
    return true;
  }

  if (!shiftKey && PRESET_BY_DIGIT[key]) {
    const preset = PRESET_BY_DIGIT[key];
    dispatch({ type: "SET_CAMERA_PRESET", preset });
    if (camera && context?.bounds) {
      camera.applyPreset(
        preset,
        context.bounds,
        context.orientation ?? "tier4-roots",
      );
    }
    return true;
  }

  if (shiftKey && key === "ArrowUp") {
    camera?.rotate(0, -ROTATE_STEP_RAD);
    return true;
  }
  if (shiftKey && key === "ArrowDown") {
    camera?.rotate(0, ROTATE_STEP_RAD);
    return true;
  }
  if (shiftKey && key === "ArrowLeft") {
    camera?.rotate(-ROTATE_STEP_RAD, 0);
    return true;
  }
  if (shiftKey && key === "ArrowRight") {
    camera?.rotate(ROTATE_STEP_RAD, 0);
    return true;
  }

  switch (lower) {
    case "w":
      camera?.rotate(0, -ROTATE_STEP_RAD);
      return true;
    case "s":
      camera?.rotate(0, ROTATE_STEP_RAD);
      return true;
    case "a":
      camera?.rotate(-ROTATE_STEP_RAD, 0);
      return true;
    case "d":
      camera?.rotate(ROTATE_STEP_RAD, 0);
      return true;
    case "arrowup":
      camera?.pan(0, PAN_STEP);
      return true;
    case "arrowdown":
      camera?.pan(0, -PAN_STEP);
      return true;
    case "arrowleft":
      camera?.pan(-PAN_STEP, 0);
      return true;
    case "arrowright":
      camera?.pan(PAN_STEP, 0);
      return true;
    case "+":
    case "=":
      camera?.zoom(ZOOM_IN_FACTOR);
      return true;
    case "-":
    case "_":
      camera?.zoom(ZOOM_OUT_FACTOR);
      return true;
    case "q":
      camera?.tilt(-TILT_STEP_RAD);
      return true;
    case "e":
      camera?.tilt(TILT_STEP_RAD);
      return true;
    case "0":
      camera?.resetTilt();
      return true;
    case "f":
      dispatch({ type: "TOGGLE_ORIENTATION" });
      return true;
    case "escape":
      dispatch({ type: "SELECT_NODE", nodeId: null });
      return true;
    case "r":
      dispatch({ type: "SET_CAMERA_PRESET", preset: "isometric" });
      if (camera && context?.bounds) {
        camera.applyPreset(
          "isometric",
          context.bounds,
          context.orientation ?? "tier4-roots",
        );
      }
      return true;
    default:
      return false;
  }
}

/** React state hook wrapping visualizerReducer with memoized action dispatchers. */
export function useVisualizerStore(initialDoc: OntologySceneDocument) {
  const [state, dispatch] = useReducer(
    visualizerReducer,
    initialDoc,
    (doc) => createInitialVisualizerState(doc),
  );

  const toggleOrientation = useCallback(() => {
    dispatch({ type: "TOGGLE_ORIENTATION" });
  }, []);

  const setOrientation = useCallback((orientation: TreeOrientation) => {
    dispatch({ type: "SET_ORIENTATION", orientation });
  }, []);

  const selectNode = useCallback((nodeId: string | null) => {
    dispatch({ type: "SELECT_NODE", nodeId });
  }, []);

  const hoverNode = useCallback((nodeId: string | null) => {
    dispatch({ type: "HOVER_NODE", nodeId });
  }, []);

  const toggleTier = useCallback((tier: OntologyTier) => {
    dispatch({ type: "TOGGLE_TIER", tier });
  }, []);

  const setTheme = useCallback((themeMode: "dark" | "light" | "neon") => {
    dispatch({ type: "SET_THEME", themeMode });
  }, []);

  const setDocument = useCallback((document: OntologySceneDocument) => {
    dispatch({ type: "SET_DOCUMENT", document });
  }, []);

  const setError = useCallback((message: string | null) => {
    dispatch({ type: "SET_ERROR", message });
  }, []);

  const setContextLost = useCallback((contextLost: boolean) => {
    dispatch({ type: "SET_CONTEXT_LOST", contextLost });
  }, []);

  const setCameraPreset = useCallback((preset: CameraPreset) => {
    dispatch({ type: "SET_CAMERA_PRESET", preset });
  }, []);

  const resetView = useCallback(() => {
    dispatch({ type: "RESET_VIEW" });
  }, []);

  return {
    state,
    dispatch,
    toggleOrientation,
    setOrientation,
    selectNode,
    hoverNode,
    toggleTier,
    setTheme,
    setDocument,
    setError,
    setContextLost,
    setCameraPreset,
    resetView,
  };
}
