import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from "react";
import {
  ThemeProvider,
  darkTheme,
  lightTheme,
  type ThemeDefinition,
} from "lumagrid";
import { buildHospitalitySampleDocument } from "../ingest/hospitalitySample";
import { DEFAULT_INGEST_LIMITS, parseJsonIr } from "../ingest/loader";
import { parseTurtleSubset } from "../ingest/turtleLoader";
import {
  computePlaneThicknessBounds,
  computeSceneLayout,
  type CloudLayoutMode,
  type PlaneShape,
} from "../layout/plateTreeLayout";
import { canRedo, canUndo } from "../model/editorHistory";
import {
  ONTOLOGY_TIERS,
  type OntologySceneDocument,
} from "../model/ontologyGraph";
import {
  extractDistinctPredicates,
  filterSceneEntities,
  isSearchFilterActive,
  type SceneSearchFilter,
  type SearchJumpTarget,
} from "../model/searchFilter";
import type { CameraPreset } from "../scene/cameraContract";
import type {
  BackdropMode,
  RendererAdapter,
  RendererThemeTokens,
} from "../scene/rendererAdapter";
import { EditorPanel } from "./EditorPanel";
import { NodeInspectorPanel } from "./NodeInspectorPanel";
import { SearchFilterBar } from "./SearchFilterBar";
import { jumpToSearchTarget } from "./searchJump";
import { StackManagerPanel } from "./StackManagerPanel";
import { TierAnalyticsPanel } from "./TierAnalyticsPanel";
import {
  handleVisualizerKeyDown,
  isSearchFocusShortcut,
  useVisualizerStore,
} from "./useVisualizerStore";

export interface VisualizerShellProps {
  readonly initialDocument?: OntologySceneDocument;
  readonly createRenderer?: () => RendererAdapter | Promise<RendererAdapter>;
}

export const NEON_THEME: ThemeDefinition = {
  ...darkTheme,
  name: "neon",
  colors: {
    ...darkTheme.colors,
    categorical: [
      "#00f5d4",
      "#ff2a85",
      "#fee440",
      "#00bbf9",
      "#9b5de5",
      "#00ff87",
      "#ff9e00",
      "#f15bb5",
    ],
  },
  surface: {
    ...darkTheme.surface,
    background: "#050714",
    surface: "#0c1229",
    border: "#00f5d4",
  },
  text: {
    ...darkTheme.text,
    primary: "#e0fbfc",
    secondary: "#72efdd",
  },
};

const CAMERA_PRESETS: readonly { readonly id: CameraPreset; readonly label: string }[] = [
  { id: "isometric", label: "Iso" },
  { id: "top-plate", label: "Top" },
  { id: "side-tree", label: "Side" },
  { id: "crown-up", label: "Crown-Up" },
  { id: "roots-up", label: "Roots-Up" },
];

const THEME_MODES: readonly ("dark" | "light" | "neon")[] = [
  "dark",
  "light",
  "neon",
];

const BACKDROP_MODES: readonly { readonly id: BackdropMode; readonly label: string }[] = [
  { id: "solid", label: "Solid" },
  { id: "space", label: "Outer Space" },
  { id: "sky", label: "Blue Sky" },
];

const PLANE_SHAPES: readonly { readonly id: PlaneShape; readonly label: string }[] = [
  { id: "rectangular", label: "Rect" },
  { id: "lenticular", label: "Lenticular" },
];

const CLOUD_LAYOUT_MODES: readonly { readonly id: CloudLayoutMode; readonly label: string }[] = [
  { id: "grid", label: "Grid" },
  { id: "force", label: "Force" },
  { id: "gravity", label: "Gravity" },
];

function toolbarToggleStyle(
  active: boolean,
  accentColor: string,
  theme: ThemeDefinition,
) {
  return {
    padding: "4px 8px",
    fontSize: "12px",
    fontWeight: 600,
    borderRadius: "4px",
    border: `1px solid ${active ? accentColor : theme.surface.border}`,
    background: active ? accentColor : "transparent",
    color: active ? theme.text.inverse : theme.text.primary,
    cursor: "pointer",
  } as const;
}

/** Resolves a lumagrid ThemeDefinition from the visualizer theme mode. */
export function resolveLumagridTheme(
  mode: "dark" | "light" | "neon",
): ThemeDefinition {
  if (mode === "light") {
    return lightTheme;
  }
  if (mode === "neon") {
    return NEON_THEME;
  }
  return darkTheme;
}

/** Builds renderer-compatible color tokens matching the active theme, backdrop, and label/glow state. */
export function getRendererThemeTokens(
  mode: "dark" | "light" | "neon",
  backdropMode: BackdropMode = "solid",
  neonGlow = false,
  showNodeLabels = true,
  showEdgeLabels = true,
  showPlanes = true,
  showGroupings = true,
): RendererThemeTokens {
  if (mode === "light") {
    return {
      mode: "light",
      backgroundColor: "#f3f4f6",
      backdropMode,
      neonGlow,
      showNodeLabels,
      showEdgeLabels,
      showPlanes,
      showGroupings,
      plateColors: {
        1: "#2563eb",
        2: "#0891b2",
        3: "#059669",
        4: "#d97706",
      },
      edgeColors: {
        intraGraph: "#64748b",
        interGraph: "#0284c7",
        crossTier: "#7c3aed",
      },
      highlightColor: "#dc2626",
    };
  }
  if (mode === "neon") {
    return {
      mode: "neon",
      backgroundColor: "#050714",
      backdropMode,
      neonGlow,
      showNodeLabels,
      showEdgeLabels,
      showPlanes,
      showGroupings,
      plateColors: {
        1: "#00bbf9",
        2: "#9b5de5",
        3: "#00f5d4",
        4: "#ff2a85",
      },
      edgeColors: {
        intraGraph: "#72efdd",
        interGraph: "#fee440",
        crossTier: "#f15bb5",
      },
      highlightColor: "#00ff87",
    };
  }
  return {
    mode: "dark",
    backgroundColor: "#0f172a",
    backdropMode,
    neonGlow,
    showNodeLabels,
    showEdgeLabels,
    showPlanes,
    showGroupings,
    plateColors: {
      1: "#4e9af7",
      2: "#4dc4be",
      3: "#6dbd64",
      4: "#f5a442",
    },
    edgeColors: {
      intraGraph: "#64748b",
      interGraph: "#38bdf8",
      crossTier: "#c084fc",
    },
    highlightColor: "#facc15",
  };
}

/** Interactive 4-tier 3D ontology visualizer shell with lumagrid theming, toolbar, and panels. */
export function VisualizerShell({
  initialDocument,
  createRenderer,
}: VisualizerShellProps) {
  const defaultDoc = useMemo(
    () => initialDocument ?? buildHospitalitySampleDocument(),
    [initialDocument],
  );

  const {
    state,
    dispatch,
    toggleOrientation,
    setOrientation,
    selectNode,
    hoverNode,
    toggleTier,
    showAllTiers,
    setTheme,
    setBackdrop,
    toggleNeonGlow,
    toggleNodeLabels,
    toggleEdgeLabels,
    togglePlanes,
    toggleGroupings,
    setPlaneShape,
    setLayoutMode,
    setPlaneThickness,
    setDocument,
    setError,
    setContextLost,
    setCameraPreset,
    undo,
    redo,
    breakHistoryCoalesce,
    toggleUnlockUpperTiers,
    startLinkPick,
    cancelLinkPick,
    applyEditorOp,
    updateSourceDraft,
    commitSourceDraft,
    discardSourceDraft,
    setEditorMode,
    resetNodeOffsets,
  } = useVisualizerStore(defaultDoc);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<RendererAdapter | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [rendererReady, setRendererReady] = useState(false);
  const orientationRef = useRef(state.orientation);
  const [tiltDeg, setTiltDeg] = useState(0);
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [leftTab, setLeftTab] = useState<"analytics" | "stack" | "editor">("analytics");

  const activeTheme = resolveLumagridTheme(state.themeMode);
  const rendererTheme = useMemo(
    () =>
      getRendererThemeTokens(
        state.themeMode,
        state.backdropMode,
        state.neonGlow,
        state.showNodeLabels,
        state.showEdgeLabels,
        state.showPlanes,
        state.showGroupings,
      ),
    [
      state.themeMode,
      state.backdropMode,
      state.neonGlow,
      state.showNodeLabels,
      state.showEdgeLabels,
      state.showPlanes,
      state.showGroupings,
    ],
  );

  const thicknessBounds = useMemo(
    () => computePlaneThicknessBounds(state.document),
    [state.document],
  );
  const effectiveThickness = Math.min(
    thicknessBounds.max,
    Math.max(thicknessBounds.min, state.planeThickness),
  );

  const activeLayout = useMemo(
    () =>
      computeSceneLayout(state.document, {
        orientation: state.orientation,
        reducedMotion: state.reducedMotion,
        planeShape: state.planeShape,
        layoutMode: state.layoutMode,
        planeThickness: effectiveThickness,
        manualOffsets: state.stack.manualOffsets,
      }),
    [
      state.document,
      state.orientation,
      state.reducedMotion,
      state.planeShape,
      state.layoutMode,
      effectiveThickness,
      state.stack.manualOffsets,
    ],
  );
  const layoutBounds = activeLayout.bounds;

  const searchPredicates = useMemo(
    () => extractDistinctPredicates(state.document),
    [state.document],
  );
  // A stored predicate that left the document counts as "all".
  const searchPredicate = searchPredicates.includes(state.searchPredicateFilter)
    ? state.searchPredicateFilter
    : "all";
  const searchFilter = useMemo<SceneSearchFilter>(
    () => ({
      query: state.searchQuery,
      tier: state.searchTierFilter,
      predicate: searchPredicate,
    }),
    [state.searchQuery, state.searchTierFilter, searchPredicate],
  );
  const searchResult = useMemo(
    () => filterSceneEntities(state.document, searchFilter),
    [state.document, searchFilter],
  );
  const searchActive = isSearchFilterActive(searchFilter);
  const highlightedNodeIds = searchActive ? searchResult.highlightNodeIds : null;
  const highlightedEdgeIds = searchActive ? searchResult.highlightEdgeIds : null;

  const latestMountContextRef = useRef({
    document: state.document,
    activeLayout,
    orientation: state.orientation,
    reducedMotion: state.reducedMotion,
    selectedNodeId: state.selectedNodeId,
    hoveredNodeId: state.hoveredNodeId,
    visibleTiers: state.visibleTiers,
    visibleGraphIds: state.visibleGraphIds,
    editorMode: state.editorMode,
    rendererTheme,
    highlightedNodeIds,
    highlightedEdgeIds,
  });

  useEffect(() => {
    const container = viewportRef.current;
    if (!container || !createRenderer) {
      return;
    }

    let cancelled = false;
    let observer: ResizeObserver | null = null;

    const attachRenderer = (renderer: RendererAdapter) => {
      if (cancelled) {
        renderer.dispose();
        return;
      }

      const ctx = latestMountContextRef.current;
      rendererRef.current = renderer;
      const mounted = renderer.mount({
        container,
        theme: ctx.rendererTheme,
        reducedMotion: ctx.reducedMotion,
        callbacks: {
          onSelectNode: (nodeId) =>
            dispatch({ type: "VIEWPORT_CLICK_NODE", nodeId }),
          onHoverNode: (nodeId) => hoverNode(nodeId),
          onOrientationChange: (orientation) => setOrientation(orientation),
          onContextLost: (reason) => {
            setContextLost(true);
            setError(reason);
          },
          onContextRestored: () => {
            setContextLost(false);
            setError(null);
          },
          onError: (message) => setError(message),
          onNodeDragEnd: (nodeId, offset) =>
            dispatch({
              type: "COMMIT_NODE_OFFSET",
              nodeId,
              dx: offset.dx,
              dz: offset.dz,
            }),
        },
      });

      if (!mounted) {
        setWebglUnavailable(true);
        renderer.dispose();
        rendererRef.current = null;
        return;
      }

      setWebglUnavailable(false);
      setRendererReady(true);
      renderer.setDocument(ctx.document, ctx.activeLayout);
      renderer.setOrientation(ctx.orientation, ctx.reducedMotion);
      renderer.setSelection({
        selectedNodeId: ctx.selectedNodeId,
        hoveredNodeId: ctx.hoveredNodeId,
        visibleTiers: ctx.visibleTiers,
        visibleGraphIds: ctx.visibleGraphIds,
        orientation: ctx.orientation,
        highlightedNodeIds: ctx.highlightedNodeIds,
        highlightedEdgeIds: ctx.highlightedEdgeIds,
      });
      renderer.setPointerToolMode?.(
        ctx.editorMode === "move-xz" ? "move-xz" : "orbit",
      );

      observer =
        typeof ResizeObserver !== "undefined"
          ? new ResizeObserver((entries) => {
              const entry = entries[0];
              if (entry) {
                renderer.resize(entry.contentRect.width, entry.contentRect.height);
              }
            })
          : null;
      observer?.observe(container);
    };

    const maybeRenderer = createRenderer();
    if (maybeRenderer instanceof Promise) {
      void maybeRenderer.then(attachRenderer).catch((err: unknown) => {
        if (cancelled) {
          return;
        }
        const detail = err instanceof Error ? err.message : String(err);
        setWebglUnavailable(true);
        setError(`Failed to initialize 3D renderer: ${detail}`);
      });
    } else {
      attachRenderer(maybeRenderer);
    }

    return () => {
      cancelled = true;
      observer?.disconnect();
      if (rendererRef.current) {
        rendererRef.current.dispose();
        rendererRef.current = null;
      }
    };
    // Mount once per createRenderer factory; subsequent updates flow through dedicated effects.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [createRenderer]);

  useEffect(() => {
    orientationRef.current = state.orientation;
    latestMountContextRef.current = {
      document: state.document,
      activeLayout,
      orientation: state.orientation,
      reducedMotion: state.reducedMotion,
      selectedNodeId: state.selectedNodeId,
      hoveredNodeId: state.hoveredNodeId,
      visibleTiers: state.visibleTiers,
      visibleGraphIds: state.visibleGraphIds,
      editorMode: state.editorMode,
      rendererTheme,
      highlightedNodeIds,
      highlightedEdgeIds,
    };
  }, [
    state.document,
    activeLayout,
    state.orientation,
    state.reducedMotion,
    state.selectedNodeId,
    state.hoveredNodeId,
    state.visibleTiers,
    state.visibleGraphIds,
    state.editorMode,
    rendererTheme,
    highlightedNodeIds,
    highlightedEdgeIds,
  ]);

  useEffect(() => {
    const renderer = rendererRef.current;
    if (!renderer) {
      return;
    }
    const sceneLayoutForDoc = computeSceneLayout(state.document, {
      orientation: orientationRef.current,
      reducedMotion: state.reducedMotion,
      planeShape: state.planeShape,
      layoutMode: state.layoutMode,
      planeThickness: effectiveThickness,
      manualOffsets: state.stack.manualOffsets,
    });
    renderer.setDocument(state.document, sceneLayoutForDoc);
  }, [
    state.document,
    state.planeShape,
    state.layoutMode,
    effectiveThickness,
    state.reducedMotion,
    state.stack.manualOffsets,
  ]);

  useEffect(() => {
    rendererRef.current?.setPointerToolMode?.(
      state.editorMode === "move-xz" ? "move-xz" : "orbit",
    );
  }, [state.editorMode]);

  useEffect(() => {
    const renderer = rendererRef.current;
    if (!renderer) {
      return;
    }
    renderer.setOrientation(state.orientation, state.reducedMotion);
  }, [state.orientation, state.reducedMotion]);

  useEffect(() => {
    const renderer = rendererRef.current;
    if (!renderer) {
      return;
    }
    renderer.setSelection({
      selectedNodeId: state.selectedNodeId,
      hoveredNodeId: state.hoveredNodeId,
      visibleTiers: state.visibleTiers,
      visibleGraphIds: state.visibleGraphIds,
      orientation: state.orientation,
      highlightedNodeIds,
      highlightedEdgeIds,
    });
  }, [
    state.selectedNodeId,
    state.hoveredNodeId,
    state.visibleTiers,
    state.visibleGraphIds,
    state.orientation,
    highlightedNodeIds,
    highlightedEdgeIds,
  ]);

  useEffect(() => {
    const renderer = rendererRef.current;
    if (!renderer) {
      return;
    }
    renderer.setTheme(rendererTheme);
  }, [rendererTheme]);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toUpperCase();
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target?.isContentEditable
      ) {
        return;
      }
      if (isSearchFocusShortcut(event)) {
        event.preventDefault();
        searchInputRef.current?.focus();
        return;
      }
      const camera = rendererRef.current?.getCameraController() ?? null;
      const handled = handleVisualizerKeyDown(
        {
          key: event.key,
          shiftKey: event.shiftKey,
          altKey: event.altKey,
          ctrlKey: event.ctrlKey,
          metaKey: event.metaKey,
        },
        dispatch,
        camera,
        {
          bounds: layoutBounds,
          orientation: state.orientation,
          editorMode: state.editorMode,
        },
      );
      if (handled) {
        event.preventDefault();
        rendererRef.current?.render?.();
        if (camera) {
          setTiltDeg(Math.round((camera.getPose().tiltRad * 180) / Math.PI));
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [dispatch, layoutBounds, state.orientation, state.editorMode]);

  const handlePresetClick = (preset: CameraPreset) => {
    if (preset === "crown-up") {
      setOrientation("tier4-crown");
    }
    setCameraPreset(preset);
    rendererRef.current?.applyCameraPreset(preset);
    const camera = rendererRef.current?.getCameraController();
    if (camera) {
      setTiltDeg(Math.round((camera.getPose().tiltRad * 180) / Math.PI));
    }
  };

  const handleTiltChange = (event: ChangeEvent<HTMLInputElement>) => {
    const nextDeg = Number(event.target.value);
    if (!Number.isFinite(nextDeg)) {
      return;
    }
    const camera = rendererRef.current?.getCameraController();
    if (camera) {
      const targetRad = (nextDeg * Math.PI) / 180;
      const currentRad = camera.getPose().tiltRad;
      camera.tilt(targetRad - currentRad);
      rendererRef.current?.render?.();
    }
    setTiltDeg(nextDeg);
  };

  const handleResetTilt = () => {
    rendererRef.current?.getCameraController().resetTilt();
    rendererRef.current?.render?.();
    setTiltDeg(0);
  };

  const handleZoom = (factor: number) => {
    rendererRef.current?.getCameraController().zoom(factor);
    rendererRef.current?.render?.();
  };

  const handleFileUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    if (file.size > DEFAULT_INGEST_LIMITS.maxPayloadBytes) {
      setError(
        `Payload size ${file.size} bytes exceeds limit ${DEFAULT_INGEST_LIMITS.maxPayloadBytes} bytes.`,
      );
      return;
    }
    try {
      const text = await file.text();
      const isTurtle =
        file.name.toLowerCase().endsWith(".ttl") || !text.trimStart().startsWith("{");
      const parsed = isTurtle ? parseTurtleSubset(text) : parseJsonIr(text);
      if (parsed.ok) {
        setDocument(parsed.value);
      } else {
        setError(parsed.error);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to read file.";
      setError(message);
    }
  };

  const handleSearchJump = (target: SearchJumpTarget) =>
    jumpToSearchTarget(target, {
      visibleTiers: state.visibleTiers,
      toggleTier,
      selectNode,
      focusNode: (nodeId) => rendererRef.current?.focusNode(nodeId),
    });

  const flipLabel =
    state.orientation === "tier4-crown" ? "Tier 4: Crown" : "Tier 4: Roots";

  const orderedTiers =
    state.orientation === "tier4-crown"
      ? [...ONTOLOGY_TIERS].reverse()
      : ONTOLOGY_TIERS;

  return (
    <ThemeProvider theme={activeTheme}>
      <div
        data-testid="visualizer-shell"
        style={{
          height: "100vh",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
          background: activeTheme.surface.background,
          color: activeTheme.text.primary,
          fontFamily: activeTheme.typography.fontFamily,
        }}
      >
        <header
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "8px",
            padding: "10px 16px",
            background: activeTheme.surface.surface,
            borderBottom: `1px solid ${activeTheme.surface.border}`,
          }}
        >
          <div style={{ fontWeight: 700, fontSize: "16px" }}>
            {state.document.title}
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
            <button
              type="button"
              onClick={toggleOrientation}
              title="Flip vertical tree axis (F)"
              style={{
                padding: "5px 10px",
                fontSize: "12px",
                fontWeight: 600,
                borderRadius: "6px",
                border: `1px solid ${activeTheme.colors.categorical[0]}`,
                background: "transparent",
                color: activeTheme.text.primary,
                cursor: "pointer",
              }}
            >
              {flipLabel} (F)
            </button>

            <div role="group" aria-label="Camera presets" style={{ display: "flex", gap: "4px" }}>
              {CAMERA_PRESETS.map((preset) => {
                const active = state.cameraPreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handlePresetClick(preset.id)}
                    style={{
                      padding: "4px 8px",
                      fontSize: "12px",
                      borderRadius: "4px",
                      border: `1px solid ${activeTheme.surface.border}`,
                      background: active
                        ? activeTheme.colors.categorical[0]
                        : "transparent",
                      color: active
                        ? activeTheme.text.inverse
                        : activeTheme.text.primary,
                      cursor: "pointer",
                    }}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <label style={{ display: "flex", alignItems: "center", gap: "4px", fontSize: "12px" }}>
              Tilt
              <input
                type="range"
                aria-label="Horizon tilt"
                min={-180}
                max={180}
                value={tiltDeg}
                onChange={handleTiltChange}
              />
            </label>
            <button
              type="button"
              onClick={handleResetTilt}
              style={{
                padding: "4px 8px",
                fontSize: "12px",
                borderRadius: "4px",
                border: `1px solid ${activeTheme.surface.border}`,
                background: "transparent",
                color: activeTheme.text.primary,
                cursor: "pointer",
              }}
            >
              Reset Tilt
            </button>

            <button
              type="button"
              aria-label="Zoom in"
              onClick={() => handleZoom(0.85)}
              style={{
                padding: "4px 8px",
                fontSize: "12px",
                borderRadius: "4px",
                border: `1px solid ${activeTheme.surface.border}`,
                background: "transparent",
                color: activeTheme.text.primary,
                cursor: "pointer",
              }}
            >
              +
            </button>
            <button
              type="button"
              aria-label="Zoom out"
              onClick={() => handleZoom(1.18)}
              style={{
                padding: "4px 8px",
                fontSize: "12px",
                borderRadius: "4px",
                border: `1px solid ${activeTheme.surface.border}`,
                background: "transparent",
                color: activeTheme.text.primary,
                cursor: "pointer",
              }}
            >
              -
            </button>

            <div role="group" aria-label="Theme mode" style={{ display: "flex", gap: "4px" }}>
              {THEME_MODES.map((mode) => {
                const active = state.themeMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setTheme(mode)}
                    style={{
                      padding: "4px 8px",
                      fontSize: "12px",
                      textTransform: "capitalize",
                      borderRadius: "4px",
                      border: `1px solid ${activeTheme.surface.border}`,
                      background: active
                        ? activeTheme.colors.categorical[1]
                        : "transparent",
                      color: active
                        ? activeTheme.text.inverse
                        : activeTheme.text.primary,
                      cursor: "pointer",
                    }}
                  >
                    {mode}
                  </button>
                );
              })}
            </div>

            <div role="group" aria-label="Backdrop" style={{ display: "flex", gap: "4px" }}>
              {BACKDROP_MODES.map((backdrop) => {
                const active = state.backdropMode === backdrop.id;
                return (
                  <button
                    key={backdrop.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setBackdrop(backdrop.id)}
                    style={{
                      padding: "4px 8px",
                      fontSize: "12px",
                      borderRadius: "4px",
                      border: `1px solid ${activeTheme.surface.border}`,
                      background: active
                        ? activeTheme.colors.categorical[3]
                        : "transparent",
                      color: active
                        ? activeTheme.text.inverse
                        : activeTheme.text.primary,
                      cursor: "pointer",
                    }}
                  >
                    {backdrop.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              aria-pressed={state.neonGlow}
              onClick={toggleNeonGlow}
              title="Toggle luminous neon color emanation around line filaments"
              style={{
                padding: "4px 10px",
                fontSize: "12px",
                fontWeight: 600,
                borderRadius: "4px",
                border: `1px solid ${
                  state.neonGlow ? "#00f5d4" : activeTheme.surface.border
                }`,
                background: state.neonGlow ? "rgba(0, 245, 212, 0.16)" : "transparent",
                boxShadow: state.neonGlow ? "0 0 10px rgba(0, 245, 212, 0.45)" : "none",
                color: activeTheme.text.primary,
                cursor: "pointer",
              }}
            >
              Neon Glow
            </button>

            <div role="group" aria-label="Labels" style={{ display: "flex", gap: "4px", alignItems: "center" }}>
              <button
                type="button"
                data-testid="toggle-node-labels"
                aria-pressed={state.showNodeLabels}
                onClick={toggleNodeLabels}
                title="Toggle 3D node labels (N)"
                style={{
                  padding: "4px 10px",
                  fontSize: "12px",
                  fontWeight: 600,
                  borderRadius: "4px",
                  border: `1px solid ${
                    state.showNodeLabels
                      ? activeTheme.colors.categorical[0]
                      : activeTheme.surface.border
                  }`,
                  background: state.showNodeLabels
                    ? activeTheme.colors.categorical[0]
                    : "transparent",
                  color: state.showNodeLabels
                    ? activeTheme.text.inverse
                    : activeTheme.text.primary,
                  cursor: "pointer",
                }}
              >
                Node Labels (N)
              </button>
              <button
                type="button"
                data-testid="toggle-edge-labels"
                aria-pressed={state.showEdgeLabels}
                onClick={toggleEdgeLabels}
                title="Toggle 3D edge labels (L)"
                style={{
                  padding: "4px 10px",
                  fontSize: "12px",
                  fontWeight: 600,
                  borderRadius: "4px",
                  border: `1px solid ${
                    state.showEdgeLabels
                      ? activeTheme.colors.categorical[0]
                      : activeTheme.surface.border
                  }`,
                  background: state.showEdgeLabels
                    ? activeTheme.colors.categorical[0]
                    : "transparent",
                  color: state.showEdgeLabels
                    ? activeTheme.text.inverse
                    : activeTheme.text.primary,
                  cursor: "pointer",
                }}
              >
                Edge Labels (L)
              </button>
            </div>

            <div role="group" aria-label="Tier visibility" style={{ display: "flex", gap: "4px", alignItems: "center" }}>
              {ONTOLOGY_TIERS.map((spec) => {
                const active = state.visibleTiers[spec.tier];
                return (
                  <button
                    key={spec.tier}
                    type="button"
                    data-testid={`toggle-tier-${spec.tier}`}
                    aria-pressed={active}
                    onClick={() => toggleTier(spec.tier)}
                    title={`Toggle Tier ${spec.tier} (Shift+${spec.tier})`}
                    style={toolbarToggleStyle(
                      active,
                      rendererTheme.plateColors[spec.tier],
                      activeTheme,
                    )}
                  >
                    T{spec.tier}
                  </button>
                );
              })}
              <button
                type="button"
                data-testid="show-all-tiers"
                onClick={showAllTiers}
                title="Show all tiers (Shift+0)"
                style={toolbarToggleStyle(
                  false,
                  activeTheme.colors.categorical[0],
                  activeTheme,
                )}
              >
                All
              </button>
            </div>

            <div role="group" aria-label="Plane visibility" style={{ display: "flex", gap: "4px", alignItems: "center" }}>
              <button
                type="button"
                data-testid="toggle-planes"
                aria-pressed={state.showPlanes}
                onClick={togglePlanes}
                title="Toggle tier planes (P)"
                style={toolbarToggleStyle(
                  state.showPlanes,
                  activeTheme.colors.categorical[2],
                  activeTheme,
                )}
              >
                Planes (P)
              </button>
              <button
                type="button"
                data-testid="toggle-groupings"
                aria-pressed={state.showGroupings}
                onClick={toggleGroupings}
                title="Toggle subgraph groupings (G)"
                style={toolbarToggleStyle(
                  state.showGroupings,
                  activeTheme.colors.categorical[2],
                  activeTheme,
                )}
              >
                Groupings (G)
              </button>
            </div>

            <div role="group" aria-label="Cloud shape" style={{ display: "flex", gap: "4px", alignItems: "center" }}>
              {PLANE_SHAPES.map((shape) => {
                const active = state.planeShape === shape.id;
                return (
                  <button
                    key={shape.id}
                    type="button"
                    data-testid={`shape-${shape.id}`}
                    aria-pressed={active}
                    onClick={() =>
                      shape.id === "lenticular"
                        ? setPlaneShape("lenticular", thicknessBounds.defaultThickness)
                        : setPlaneShape("rectangular")
                    }
                    style={toolbarToggleStyle(
                      active,
                      activeTheme.colors.categorical[4],
                      activeTheme,
                    )}
                  >
                    {shape.label}
                  </button>
                );
              })}
            </div>

            <div role="group" aria-label="Cluster layout" style={{ display: "flex", gap: "4px", alignItems: "center" }}>
              {CLOUD_LAYOUT_MODES.map((mode) => {
                const active = state.layoutMode === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    data-testid={`layout-${mode.id}`}
                    aria-pressed={active}
                    onClick={() => setLayoutMode(mode.id)}
                    style={toolbarToggleStyle(
                      active,
                      activeTheme.colors.categorical[5],
                      activeTheme,
                    )}
                  >
                    {mode.label}
                  </button>
                );
              })}
            </div>

            <label style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "12px" }}>
              <span>Thickness: {effectiveThickness} (0–{thicknessBounds.max})</span>
              <input
                data-testid="plane-thickness-slider"
                type="range"
                min={thicknessBounds.min}
                max={thicknessBounds.max}
                step={thicknessBounds.step}
                value={effectiveThickness}
                aria-label="Plane thickness"
                onChange={(e) => setPlaneThickness(Number(e.target.value))}
              />
            </label>

            <div role="group" aria-label="History" style={{ display: "flex", gap: "4px" }}>
              <button
                type="button"
                data-testid="toolbar-undo"
                disabled={!canUndo(state.history)}
                onClick={undo}
                title="Undo (Ctrl+Z)"
                style={{
                  ...toolbarToggleStyle(false, activeTheme.colors.categorical[0], activeTheme),
                  opacity: canUndo(state.history) ? 1 : 0.45,
                  cursor: canUndo(state.history) ? "pointer" : "not-allowed",
                }}
              >
                Undo
              </button>
              <button
                type="button"
                data-testid="toolbar-redo"
                disabled={!canRedo(state.history)}
                onClick={redo}
                title="Redo (Ctrl+Shift+Z)"
                style={{
                  ...toolbarToggleStyle(false, activeTheme.colors.categorical[0], activeTheme),
                  opacity: canRedo(state.history) ? 1 : 0.45,
                  cursor: canRedo(state.history) ? "pointer" : "not-allowed",
                }}
              >
                Redo
              </button>
              <button
                type="button"
                data-testid="toggle-move-xz-mode"
                aria-pressed={state.editorMode === "move-xz"}
                onClick={() =>
                  setEditorMode(state.editorMode === "move-xz" ? "select" : "move-xz")
                }
                title="Toggle XZ plate-constrained node drag mode"
                style={toolbarToggleStyle(
                  state.editorMode === "move-xz",
                  activeTheme.colors.categorical[1],
                  activeTheme,
                )}
              >
                Move Nodes (XZ)
              </button>
            </div>

            <label
              style={{
                padding: "4px 8px",
                fontSize: "12px",
                borderRadius: "4px",
                border: `1px solid ${activeTheme.surface.border}`,
                cursor: "pointer",
              }}
            >
              Load (.json / .ttl)
              <input
                type="file"
                accept=".json,.ttl,application/json,text/turtle"
                onChange={handleFileUpload}
                style={{ display: "none" }}
              />
            </label>
          </div>
        </header>

        {(state.errorMessage || state.contextLost || webglUnavailable) && (
          <div
            role="alert"
            data-testid="visualizer-alert-banner"
            style={{
              padding: "8px 16px",
              background: "#7f1d1d",
              color: "#fef2f2",
              fontSize: "13px",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <span>
              {state.contextLost
                ? "WebGL context lost — rendering paused."
                : webglUnavailable
                  ? "WebGL unavailable in this environment — displaying structural panels only."
                  : state.errorMessage}
            </span>
            {state.errorMessage && (
              <button
                type="button"
                onClick={() => setError(null)}
                style={{
                  background: "transparent",
                  border: "1px solid #fecaca",
                  color: "#fef2f2",
                  borderRadius: "4px",
                  padding: "2px 8px",
                  cursor: "pointer",
                }}
              >
                Dismiss
              </button>
            )}
          </div>
        )}

        <main
          style={{
            flex: 1,
            display: "grid",
            gridTemplateColumns: "310px 1fr 340px",
            gap: "12px",
            padding: "12px",
            minHeight: 0,
            overflow: "hidden",
          }}
        >
          <aside
            aria-label="Tier Analytics and Stack"
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "8px",
              minHeight: 0,
              overflowY: "auto",
              paddingRight: "2px",
            }}
          >
            <div role="tablist" aria-label="Left sidebar mode" style={{ display: "flex", gap: "6px" }}>
              <button
                type="button"
                role="tab"
                aria-selected={leftTab === "analytics"}
                onClick={() => setLeftTab("analytics")}
                style={{
                  flex: 1,
                  padding: "6px 10px",
                  fontSize: "12px",
                  fontWeight: 600,
                  borderRadius: "6px",
                  border: `1px solid ${activeTheme.surface.border}`,
                  background:
                    leftTab === "analytics"
                      ? activeTheme.colors.categorical[0]
                      : "transparent",
                  color:
                    leftTab === "analytics"
                      ? activeTheme.text.inverse
                      : activeTheme.text.primary,
                  cursor: "pointer",
                }}
              >
                Analytics
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={leftTab === "stack"}
                onClick={() => setLeftTab("stack")}
                style={{
                  flex: 1,
                  padding: "6px 10px",
                  fontSize: "12px",
                  fontWeight: 600,
                  borderRadius: "6px",
                  border: `1px solid ${activeTheme.surface.border}`,
                  background:
                    leftTab === "stack"
                      ? activeTheme.colors.categorical[0]
                      : "transparent",
                  color:
                    leftTab === "stack"
                      ? activeTheme.text.inverse
                      : activeTheme.text.primary,
                  cursor: "pointer",
                }}
              >
                Stack &amp; KGs
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={leftTab === "editor"}
                onClick={() => setLeftTab("editor")}
                style={{
                  flex: 1,
                  padding: "6px 10px",
                  fontSize: "12px",
                  fontWeight: 600,
                  borderRadius: "6px",
                  border: `1px solid ${activeTheme.surface.border}`,
                  background:
                    leftTab === "editor"
                      ? activeTheme.colors.categorical[0]
                      : "transparent",
                  color:
                    leftTab === "editor"
                      ? activeTheme.text.inverse
                      : activeTheme.text.primary,
                  cursor: "pointer",
                }}
              >
                Editor
              </button>
            </div>

            {leftTab === "analytics" ? (
              <TierAnalyticsPanel
                document={state.document}
                visibleTiers={state.visibleTiers}
                onToggleTier={toggleTier}
              />
            ) : leftTab === "stack" ? (
              <StackManagerPanel
                stack={state.stack}
                document={state.document}
                prunedEdgeCount={state.prunedEdgeCount}
                onSwapFoundation={(mod, bridgeLinks) =>
                  dispatch({ type: "SWAP_FOUNDATION", module: mod, bridgeLinks })
                }
                onLoadTierModule={(tier, mod, mode, externalLinks) =>
                  dispatch({
                    type: "ADD_OR_REPLACE_MODULE",
                    tier,
                    module: mod,
                    mode,
                    externalLinks,
                  })
                }
                onRemoveTierModule={(tier, moduleId) =>
                  dispatch({ type: "REMOVE_MODULE", tier, moduleId })
                }
                onReorderTierModule={(tier, moduleId, direction) =>
                  dispatch({ type: "REORDER_MODULE", tier, moduleId, direction })
                }
                onCreateKnowledgeGraph={(input) =>
                  dispatch({ type: "CREATE_KG", input })
                }
                onAddKnowledgeGraphNode={(input) =>
                  dispatch({ type: "ADD_KG_NODE", input })
                }
                onLinkNodes={(input) => dispatch({ type: "LINK_NODES", input })}
                onLoadStack={(nextStack) =>
                  dispatch({ type: "LOAD_STACK", stack: nextStack })
                }
                onResetDefaultStack={() =>
                  dispatch({ type: "RESET_DEFAULT_STACK" })
                }
                onError={(message) => setError(message)}
              />
            ) : (
              <EditorPanel
                stack={state.stack}
                document={state.document}
                selectedNodeId={state.selectedNodeId}
                history={state.history}
                editorMode={state.editorMode}
                linkOriginNodeId={state.linkOriginNodeId}
                linkPredicateDraft={state.linkPredicateDraft}
                unlockUpperTiers={state.unlockUpperTiers}
                validationWarnings={state.validationWarnings}
                editorDraft={state.editorDraft}
                onApplyOp={applyEditorOp}
                onUndo={undo}
                onRedo={redo}
                onBreakCoalesce={breakHistoryCoalesce}
                onToggleUnlockUpperTiers={toggleUnlockUpperTiers}
                onStartLinkPick={startLinkPick}
                onCancelLinkPick={cancelLinkPick}
                onSetLinkPredicateDraft={(predicate) =>
                  dispatch({ type: "SET_LINK_PREDICATE_DRAFT", predicate })
                }
                onUpdateSourceDraft={updateSourceDraft}
                onCommitSourceDraft={commitSourceDraft}
                onDiscardSourceDraft={discardSourceDraft}
                onSetEditorMode={setEditorMode}
                onResetNodeOffsets={resetNodeOffsets}
                onSelectNode={(nodeId) => {
                  selectNode(nodeId);
                  if (nodeId) {
                    rendererRef.current?.focusNode(nodeId);
                  }
                }}
                onError={(message) => setError(message)}
              />
            )}
          </aside>

          <section
            aria-label="3D Ontology Viewport"
            style={{
              display: "flex",
              flexDirection: "column",
              minHeight: 0,
              border: `1px solid ${activeTheme.surface.border}`,
              borderRadius: activeTheme.surface.borderRadius,
              overflow: "hidden",
              background: rendererTheme.backgroundColor,
            }}
          >
            <SearchFilterBar
              filter={searchFilter}
              result={searchResult}
              predicates={searchPredicates}
              inputRef={searchInputRef}
              onClear={() => dispatch({ type: "CLEAR_SEARCH_FILTERS" })}
              onEscapeWhenClosed={() => {
                if (state.editorMode === "pick-link-target") {
                  cancelLinkPick();
                } else if (state.editorMode === "move-xz") {
                  setEditorMode("select");
                }
              }}
              onQueryChange={(query) => dispatch({ type: "SET_SEARCH_QUERY", query })}
              onTierChange={(tier) => dispatch({ type: "SET_SEARCH_TIER_FILTER", tier })}
              onPredicateChange={(predicate) =>
                dispatch({ type: "SET_SEARCH_PREDICATE_FILTER", predicate })
              }
              onJump={handleSearchJump}
            />
            <div style={{ position: "relative", flex: 1, minHeight: 0 }}>
              <div
                data-testid="viewport-tier-labels"
                aria-label="Ontology Tier Stack"
                style={{
                  position: "absolute",
                  top: "12px",
                  left: "12px",
                  zIndex: 2,
                  pointerEvents: "none",
                  display: "flex",
                  flexDirection: "column",
                  gap: "6px",
                  padding: "10px 12px",
                  borderRadius: "8px",
                  border: `1px solid ${activeTheme.surface.border}`,
                  background:
                    state.themeMode === "light" || state.backdropMode === "sky"
                      ? "rgba(255, 255, 255, 0.88)"
                      : "rgba(15, 23, 42, 0.84)",
                  backdropFilter: "blur(6px)",
                  fontSize: "12px",
                  fontWeight: 600,
                }}
              >
                {orderedTiers.map((spec) => {
                  const visible = state.visibleTiers[spec.tier];
                  return (
                    <div
                      key={spec.id}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "8px",
                        opacity: visible ? 1 : 0.42,
                        color:
                          state.themeMode === "light" || state.backdropMode === "sky"
                            ? "#0f172a"
                            : activeTheme.text.primary,
                      }}
                    >
                      <span
                        style={{
                          width: "10px",
                          height: "10px",
                          borderRadius: "2px",
                          background: rendererTheme.plateColors[spec.tier],
                          flexShrink: 0,
                        }}
                      />
                      <span>{spec.label}</span>
                    </div>
                  );
                })}
              </div>

              {state.editorMode === "pick-link-target" && state.linkOriginNodeId && (
                <div
                  data-testid="link-pick-banner"
                  role="status"
                  style={{
                    position: "absolute",
                    top: "12px",
                    right: "12px",
                    zIndex: 3,
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    padding: "8px 12px",
                    borderRadius: "8px",
                    border: `1px solid ${activeTheme.colors.categorical[0]}`,
                    background: activeTheme.surface.surface,
                    color: activeTheme.text.primary,
                    fontSize: "12px",
                    fontWeight: 600,
                  }}
                >
                  <span>
                    Click a target node to link from {state.linkOriginNodeId} (
                    {state.linkPredicateDraft || "rdfs:seeAlso"})
                  </span>
                  <button
                    type="button"
                    onClick={cancelLinkPick}
                    style={toolbarToggleStyle(false, activeTheme.colors.categorical[0], activeTheme)}
                  >
                    Cancel (Esc)
                  </button>
                </div>
              )}

              {state.editorMode === "move-xz" && (
                <div
                  data-testid="move-xz-banner"
                  role="status"
                  style={{
                    position: "absolute",
                    top: "12px",
                    right: "12px",
                    zIndex: 3,
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    padding: "8px 12px",
                    borderRadius: "8px",
                    border: `1px solid ${activeTheme.colors.categorical[1]}`,
                    background: activeTheme.surface.surface,
                    color: activeTheme.text.primary,
                    fontSize: "12px",
                    fontWeight: 600,
                  }}
                >
                  <span>Drag any node along its tier XZ plane (Y locked)</span>
                  {Object.keys(state.stack.manualOffsets ?? {}).length > 0 && (
                    <button
                      type="button"
                      data-testid="toolbar-reset-node-offsets-btn"
                      onClick={() => resetNodeOffsets()}
                      style={toolbarToggleStyle(false, activeTheme.colors.categorical[1], activeTheme)}
                    >
                      Reset Positions
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setEditorMode("select")}
                    style={toolbarToggleStyle(false, activeTheme.colors.categorical[0], activeTheme)}
                  >
                    Exit (Esc)
                  </button>
                </div>
              )}

              {createRenderer && !rendererReady && !webglUnavailable && (
                <div
                  data-testid="viewport-loading"
                  role="status"
                  style={{
                    position: "absolute",
                    inset: 0,
                    zIndex: 1,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    pointerEvents: "none",
                    fontSize: "14px",
                    color: activeTheme.text.primary,
                  }}
                >
                  Loading 3D renderer...
                </div>
              )}

              <div
                ref={viewportRef}
                data-testid="ontology-viewport"
                data-node-count={state.document.nodes.length}
                data-edge-count={state.document.edges.length}
                style={{ position: "absolute", inset: 0 }}
              />
            </div>
          </section>

          <aside
            aria-label="Node Inspector"
            style={{ minHeight: 0, overflowY: "auto", overflowWrap: "anywhere" }}
          >
            <NodeInspectorPanel
              document={state.document}
              selectedNodeId={state.selectedNodeId}
              onSelectNode={(nodeId) => {
                selectNode(nodeId);
                if (nodeId) {
                  rendererRef.current?.focusNode(nodeId);
                }
              }}
              onEditNode={(nodeId) => {
                selectNode(nodeId);
                setLeftTab("editor");
              }}
            />
          </aside>
        </main>
      </div>
    </ThemeProvider>
  );
}
