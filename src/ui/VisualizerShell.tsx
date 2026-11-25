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
import { computeSceneLayout } from "../layout/plateTreeLayout";
import type { OntologySceneDocument } from "../model/ontologyGraph";
import type { CameraPreset } from "../scene/cameraContract";
import type {
  RendererAdapter,
  RendererThemeTokens,
} from "../scene/rendererAdapter";
import { NodeInspectorPanel } from "./NodeInspectorPanel";
import { TierAnalyticsPanel } from "./TierAnalyticsPanel";
import {
  handleVisualizerKeyDown,
  useVisualizerStore,
} from "./useVisualizerStore";

export interface VisualizerShellProps {
  readonly initialDocument?: OntologySceneDocument;
  readonly createRenderer?: () => RendererAdapter;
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
  { id: "roots-up", label: "Roots-Up" },
];

const THEME_MODES: readonly ("dark" | "light" | "neon")[] = [
  "dark",
  "light",
  "neon",
];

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

/** Builds renderer-compatible color tokens matching the active theme mode. */
export function getRendererThemeTokens(
  mode: "dark" | "light" | "neon",
): RendererThemeTokens {
  if (mode === "light") {
    return {
      mode: "light",
      backgroundColor: "#f3f4f6",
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
    setTheme,
    setDocument,
    setError,
    setContextLost,
    setCameraPreset,
  } = useVisualizerStore(defaultDoc);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<RendererAdapter | null>(null);
  const [tiltDeg, setTiltDeg] = useState(0);
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  const activeTheme = resolveLumagridTheme(state.themeMode);
  const rendererTheme = useMemo(
    () => getRendererThemeTokens(state.themeMode),
    [state.themeMode],
  );

  const layoutBounds = useMemo(
    () =>
      computeSceneLayout(state.document, {
        orientation: state.orientation,
        reducedMotion: state.reducedMotion,
      }).bounds,
    [state.document, state.orientation, state.reducedMotion],
  );

  useEffect(() => {
    const container = viewportRef.current;
    if (!container || !createRenderer) {
      return;
    }

    const renderer = createRenderer();
    rendererRef.current = renderer;
    const mounted = renderer.mount({
      container,
      theme: rendererTheme,
      reducedMotion: state.reducedMotion,
      callbacks: {
        onSelectNode: (nodeId) => selectNode(nodeId),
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
      },
    });

    if (!mounted) {
      setWebglUnavailable(true);
      renderer.dispose();
      rendererRef.current = null;
      return;
    }

    setWebglUnavailable(false);
    renderer.setDocument(state.document);
    renderer.setOrientation(state.orientation, state.reducedMotion);
    renderer.setSelection({
      selectedNodeId: state.selectedNodeId,
      hoveredNodeId: state.hoveredNodeId,
      visibleTiers: state.visibleTiers,
      visibleGraphIds: state.visibleGraphIds,
      orientation: state.orientation,
    });

    const observer =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver((entries) => {
            const entry = entries[0];
            if (entry) {
              renderer.resize(entry.contentRect.width, entry.contentRect.height);
            }
          })
        : null;
    observer?.observe(container);

    return () => {
      observer?.disconnect();
      renderer.dispose();
      rendererRef.current = null;
    };
    // Mount once per createRenderer factory; subsequent updates flow through dedicated effects.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [createRenderer]);

  useEffect(() => {
    const renderer = rendererRef.current;
    if (!renderer) {
      return;
    }
    renderer.setDocument(state.document);
  }, [state.document]);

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
    });
  }, [
    state.selectedNodeId,
    state.hoveredNodeId,
    state.visibleTiers,
    state.visibleGraphIds,
    state.orientation,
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
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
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
        { bounds: layoutBounds, orientation: state.orientation },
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
  }, [dispatch, layoutBounds, state.orientation]);

  const handlePresetClick = (preset: CameraPreset) => {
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
      const parsed = parseJsonIr(text);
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

  const flipLabel =
    state.orientation === "tier4-crown" ? "Tier 4: Crown" : "Tier 4: Roots";

  return (
    <ThemeProvider theme={activeTheme}>
      <div
        data-testid="visualizer-shell"
        style={{
          minHeight: "100vh",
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
                min={-90}
                max={90}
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

            <label
              style={{
                padding: "4px 8px",
                fontSize: "12px",
                borderRadius: "4px",
                border: `1px solid ${activeTheme.surface.border}`,
                cursor: "pointer",
              }}
            >
              Load JSON-IR
              <input
                type="file"
                accept=".json,application/json"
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
            gridTemplateColumns: "280px 1fr 340px",
            gap: "12px",
            padding: "12px",
            minHeight: "540px",
          }}
        >
          <aside aria-label="Tier Analytics">
            <TierAnalyticsPanel
              document={state.document}
              visibleTiers={state.visibleTiers}
              onToggleTier={toggleTier}
            />
          </aside>

          <section
            aria-label="3D Ontology Viewport"
            style={{
              position: "relative",
              minHeight: "480px",
              border: `1px solid ${activeTheme.surface.border}`,
              borderRadius: activeTheme.surface.borderRadius,
              overflow: "hidden",
              background: rendererTheme.backgroundColor,
            }}
          >
            <div
              ref={viewportRef}
              data-testid="ontology-viewport"
              style={{ width: "100%", height: "100%", minHeight: "480px" }}
            />
          </section>

          <aside aria-label="Node Inspector">
            <NodeInspectorPanel
              document={state.document}
              selectedNodeId={state.selectedNodeId}
              onSelectNode={(nodeId) => {
                selectNode(nodeId);
                if (nodeId) {
                  rendererRef.current?.focusNode(nodeId);
                }
              }}
            />
          </aside>
        </main>
      </div>
    </ThemeProvider>
  );
}
