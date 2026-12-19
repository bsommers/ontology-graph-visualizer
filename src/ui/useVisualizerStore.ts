import { useCallback, useReducer } from "react";
import { buildDefaultOntologyStack } from "../ingest/ontologyCatalog";
import { dumpStack } from "../ingest/stackIo";
import type { CloudLayoutMode, PlaneShape, Vec3 } from "../layout/plateTreeLayout";
import {
  applyEditorOp,
  applyTransaction,
  createEdge,
  deleteEdge,
  type EditorOp,
} from "../model/editorCommands";
import {
  breakHistoryCoalesce,
  createEditorHistory,
  pushHistory,
  redoHistory,
  undoHistory,
  type EditorHistoryState,
} from "../model/editorHistory";
import {
  collectSceneWarnings,
  type OntologyEdge,
  type OntologySceneDocument,
  type OntologyTier,
  type TreeOrientation,
  type ValidationIssue,
} from "../model/ontologyGraph";
import {
  addNodeToKnowledgeGraph,
  addOrReplaceTierModule,
  composeStack,
  createKnowledgeGraph,
  extractStackFromDocument,
  removeTierModule,
  reorderTierModule,
  swapFoundationModule,
  type AddKnowledgeGraphNodeInput,
  type CreateKnowledgeGraphInput,
  type LinkStackNodesInput,
  type NodeOffsetXZ,
  type OntologyLayerModule,
  type OntologyStackState,
} from "../model/stackComposer";
import { extractDistinctPredicates } from "../model/searchFilter";
import type { CameraController, CameraPreset } from "../scene/cameraContract";
import type { BackdropMode } from "../scene/rendererAdapter";

export type EditorMode = "select" | "pick-link-target" | "move-xz";

export type SourceDraftFormat = "stack-json" | "scene-ir" | "turtle";

export interface EditorSourceDraft {
  readonly format: SourceDraftFormat;
  readonly sourceText: string;
  readonly dirty: boolean;
  readonly issues: readonly ValidationIssue[];
  readonly parseError: string | null;
  readonly includeOgvMetadata: boolean;
}

export interface VisualizerState {
  readonly stack: OntologyStackState;
  readonly document: OntologySceneDocument;
  readonly prunedEdgeCount: number;
  readonly history: EditorHistoryState;
  readonly editorMode: EditorMode;
  readonly linkOriginNodeId: string | null;
  readonly linkPredicateDraft: string;
  readonly unlockUpperTiers: boolean;
  readonly validationWarnings: readonly ValidationIssue[];
  readonly editorDraft: EditorSourceDraft | null;
  readonly orientation: TreeOrientation;
  readonly selectedNodeId: string | null;
  readonly hoveredNodeId: string | null;
  readonly visibleTiers: Readonly<Record<OntologyTier, boolean>>;
  readonly visibleGraphIds: readonly string[] | "all";
  readonly themeMode: "dark" | "light" | "neon";
  readonly backdropMode: BackdropMode;
  readonly neonGlow: boolean;
  readonly showNodeLabels: boolean;
  readonly showEdgeLabels: boolean;
  readonly showPlanes: boolean;
  readonly showGroupings: boolean;
  readonly planeShape: PlaneShape;
  readonly layoutMode: CloudLayoutMode;
  readonly planeThickness: number;
  readonly cameraPreset: CameraPreset;
  readonly reducedMotion: boolean;
  readonly errorMessage: string | null;
  readonly contextLost: boolean;
  readonly searchQuery: string;
  readonly searchTierFilter: OntologyTier | "all";
  readonly searchPredicateFilter: string;
}

export type VisualizerAction =
  | { readonly type: "TOGGLE_ORIENTATION" }
  | { readonly type: "SET_ORIENTATION"; readonly orientation: TreeOrientation }
  | { readonly type: "SELECT_NODE"; readonly nodeId: string | null }
  | { readonly type: "VIEWPORT_CLICK_NODE"; readonly nodeId: string | null }
  | { readonly type: "HOVER_NODE"; readonly nodeId: string | null }
  | { readonly type: "TOGGLE_TIER"; readonly tier: OntologyTier }
  | { readonly type: "SHOW_ALL_TIERS" }
  | { readonly type: "SET_THEME"; readonly themeMode: "dark" | "light" | "neon" }
  | { readonly type: "SET_BACKDROP"; readonly backdropMode: BackdropMode }
  | { readonly type: "TOGGLE_NEON_GLOW" }
  | { readonly type: "SET_NEON_GLOW"; readonly neonGlow: boolean }
  | { readonly type: "TOGGLE_NODE_LABELS" }
  | { readonly type: "SET_NODE_LABELS"; readonly showNodeLabels: boolean }
  | { readonly type: "TOGGLE_EDGE_LABELS" }
  | { readonly type: "SET_EDGE_LABELS"; readonly showEdgeLabels: boolean }
  | { readonly type: "TOGGLE_PLANES" }
  | { readonly type: "SET_PLANES"; readonly showPlanes: boolean }
  | { readonly type: "TOGGLE_GROUPINGS" }
  | { readonly type: "SET_GROUPINGS"; readonly showGroupings: boolean }
  | {
      readonly type: "SET_PLANE_SHAPE";
      readonly planeShape: PlaneShape;
      readonly defaultThickness?: number;
    }
  | { readonly type: "SET_LAYOUT_MODE"; readonly layoutMode: CloudLayoutMode }
  | { readonly type: "SET_PLANE_THICKNESS"; readonly planeThickness: number }
  | { readonly type: "SET_DOCUMENT"; readonly document: OntologySceneDocument }
  | { readonly type: "LOAD_STACK"; readonly stack: OntologyStackState }
  | {
      readonly type: "SWAP_FOUNDATION";
      readonly module: OntologyLayerModule;
      readonly bridgeLinks?: readonly OntologyEdge[];
    }
  | {
      readonly type: "ADD_OR_REPLACE_MODULE";
      readonly tier: 2 | 3 | 4;
      readonly module: OntologyLayerModule;
      readonly mode: "append" | "replace";
      readonly externalLinks?: readonly OntologyEdge[];
    }
  | { readonly type: "REMOVE_MODULE"; readonly tier: 2 | 3 | 4; readonly moduleId: string }
  | {
      readonly type: "REORDER_MODULE";
      readonly tier: 2 | 3 | 4;
      readonly moduleId: string;
      readonly direction: "up" | "down";
    }
  | { readonly type: "CREATE_KG"; readonly input: CreateKnowledgeGraphInput }
  | { readonly type: "ADD_KG_NODE"; readonly input: AddKnowledgeGraphNodeInput }
  | { readonly type: "LINK_NODES"; readonly input: LinkStackNodesInput }
  | { readonly type: "UNLINK_EDGE"; readonly edgeId: string }
  | {
      readonly type: "APPLY_EDITOR_OP";
      readonly op: EditorOp;
      readonly label: string;
      readonly coalesceKey?: string;
      readonly timestampMs?: number;
    }
  | {
      readonly type: "APPLY_EDITOR_TRANSACTION";
      readonly ops: readonly EditorOp[];
      readonly label: string;
      readonly timestampMs?: number;
    }
  | { readonly type: "UNDO" }
  | { readonly type: "REDO" }
  | { readonly type: "BREAK_HISTORY_COALESCE" }
  | { readonly type: "TOGGLE_UNLOCK_UPPER_TIERS" }
  | { readonly type: "SET_UNLOCK_UPPER_TIERS"; readonly unlocked: boolean }
  | {
      readonly type: "START_LINK_PICK";
      readonly sourceNodeId: string;
      readonly predicate?: string;
    }
  | { readonly type: "SET_LINK_PREDICATE_DRAFT"; readonly predicate: string }
  | {
      readonly type: "COMPLETE_LINK_PICK";
      readonly targetNodeId: string;
      readonly predicate?: string;
      readonly directed?: boolean;
    }
  | { readonly type: "CANCEL_LINK_PICK" }
  | { readonly type: "SET_EDITOR_MODE"; readonly mode: EditorMode }
  | {
      readonly type: "COMMIT_NODE_OFFSET";
      readonly nodeId: string;
      readonly dx: number;
      readonly dz: number;
    }
  | { readonly type: "RESET_NODE_OFFSETS"; readonly nodeId?: string }
  | { readonly type: "UPDATE_SOURCE_DRAFT"; readonly draft: EditorSourceDraft }
  | {
      readonly type: "COMMIT_SOURCE_DRAFT";
      readonly stack: OntologyStackState;
      readonly format: SourceDraftFormat;
      readonly includeOgvMetadata?: boolean;
    }
  | { readonly type: "DISCARD_SOURCE_DRAFT" }
  | { readonly type: "RESET_DEFAULT_STACK" }
  | { readonly type: "SET_ERROR"; readonly message: string | null }
  | { readonly type: "SET_CONTEXT_LOST"; readonly contextLost: boolean }
  | { readonly type: "SET_CAMERA_PRESET"; readonly preset: CameraPreset }
  | { readonly type: "SET_SEARCH_QUERY"; readonly query: string }
  | { readonly type: "SET_SEARCH_TIER_FILTER"; readonly tier: OntologyTier | "all" }
  | { readonly type: "SET_SEARCH_PREDICATE_FILTER"; readonly predicate: string }
  | { readonly type: "CLEAR_SEARCH_FILTERS" }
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
  readonly editorMode?: EditorMode;
}

const DEFAULT_VISIBLE_TIERS: Readonly<Record<OntologyTier, boolean>> = {
  1: true,
  2: true,
  3: true,
  4: true,
};

const CLEARED_SEARCH: Pick<
  VisualizerState,
  "searchQuery" | "searchTierFilter" | "searchPredicateFilter"
> = {
  searchQuery: "",
  searchTierFilter: "all",
  searchPredicateFilter: "all",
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
  "5": "crown-up",
};

const SHIFT_TIER_BY_KEY: Readonly<Record<string, OntologyTier>> = {
  "!": 1,
  "@": 2,
  "#": 3,
  $: 4,
};

interface ApplyStackOptions {
  readonly clearSelection?: boolean;
  readonly label?: string;
  readonly coalesceKey?: string;
  readonly timestampMs?: number;
  readonly recordHistory?: boolean;
  readonly preferredSelectedNodeId?: string | null;
}

function applyStackUpdate(
  state: VisualizerState,
  nextStack: OntologyStackState,
  options: ApplyStackOptions | boolean = {},
): VisualizerState {
  const opts: ApplyStackOptions =
    typeof options === "boolean" ? { clearSelection: options } : options;
  const composed = composeStack(nextStack);
  const candidateSelected =
    opts.preferredSelectedNodeId !== undefined
      ? opts.preferredSelectedNodeId
      : state.selectedNodeId;
  const selectedStillExists =
    !opts.clearSelection &&
    candidateSelected !== null &&
    composed.document.nodes.some((n) => n.id === candidateSelected);
  const nextSelectedNodeId = selectedStillExists ? candidateSelected : null;

  const linkOriginStillExists =
    state.linkOriginNodeId !== null &&
    composed.document.nodes.some((n) => n.id === state.linkOriginNodeId);

  const nextHistory =
    opts.recordHistory === false
      ? state.history
      : pushHistory(state.history, nextStack, opts.label ?? "Edit stack", {
          coalesceKey: opts.coalesceKey,
          timestampMs: opts.timestampMs,
          selectedNodeId: nextSelectedNodeId,
        });

  const nextEditorMode: EditorMode =
    state.editorMode === "pick-link-target" && !linkOriginStillExists
      ? "select"
      : state.editorMode;

  return {
    ...state,
    stack: nextStack,
    document: composed.document,
    prunedEdgeCount: composed.prunedEdges.length,
    history: nextHistory,
    editorMode: nextEditorMode,
    linkOriginNodeId: linkOriginStillExists ? state.linkOriginNodeId : null,
    validationWarnings: collectSceneWarnings(composed.document),
    // A stored predicate that left the document returns to "all" so Redo cannot revive it.
    searchPredicateFilter:
      state.searchPredicateFilter === "all" ||
      extractDistinctPredicates(composed.document).includes(state.searchPredicateFilter)
        ? state.searchPredicateFilter
        : "all",
    editorDraft:
      state.editorDraft && !state.editorDraft.dirty ? null : state.editorDraft,
    selectedNodeId: nextSelectedNodeId,
    hoveredNodeId: opts.clearSelection ? null : state.hoveredNodeId,
    errorMessage: null,
  };
}

/** Builds the initial visualizer state for a given ontology scene document. */
export function createInitialVisualizerState(
  initialDoc: OntologySceneDocument,
  reducedMotion = false,
): VisualizerState {
  const stack =
    initialDoc.id === "hospitality-it-sec-4tier"
      ? buildDefaultOntologyStack()
      : extractStackFromDocument(initialDoc);
  const composed = composeStack(stack);
  const document =
    initialDoc.id === "hospitality-it-sec-4tier" ? initialDoc : composed.document;
  return {
    stack,
    document,
    prunedEdgeCount: 0,
    history: createEditorHistory(stack, "Initial stack"),
    editorMode: "select",
    linkOriginNodeId: null,
    linkPredicateDraft: "rdfs:seeAlso",
    unlockUpperTiers: false,
    validationWarnings: collectSceneWarnings(document),
    editorDraft: null,
    orientation: "tier4-roots",
    selectedNodeId: null,
    hoveredNodeId: null,
    visibleTiers: { ...DEFAULT_VISIBLE_TIERS },
    visibleGraphIds: "all",
    themeMode: "dark",
    backdropMode: "solid",
    neonGlow: false,
    showNodeLabels: true,
    showEdgeLabels: true,
    showPlanes: true,
    showGroupings: true,
    planeShape: "rectangular",
    layoutMode: "grid",
    planeThickness: 0,
    cameraPreset: "isometric",
    reducedMotion,
    errorMessage: null,
    contextLost: false,
    ...CLEARED_SEARCH,
  };
}

/** Pure state reducer for 4-tier ontology stack composition, controls, and selection. */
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
    case "VIEWPORT_CLICK_NODE": {
      if (state.editorMode === "pick-link-target" && state.linkOriginNodeId !== null) {
        if (!action.nodeId) {
          return {
            ...state,
            editorMode: "select",
            linkOriginNodeId: null,
          };
        }
        const predicate = state.linkPredicateDraft.trim() || "rdfs:seeAlso";
        const res = createEdge(state.stack, {
          source: state.linkOriginNodeId,
          target: action.nodeId,
          predicate,
          directed: true,
        });
        if (!res.ok) {
          return {
            ...state,
            editorMode: "select",
            linkOriginNodeId: null,
            errorMessage: res.error,
          };
        }
        return {
          ...applyStackUpdate(state, res.stack, {
            label: `Link ${state.linkOriginNodeId} → ${action.nodeId}`,
          }),
          editorMode: "select",
          linkOriginNodeId: null,
        };
      }
      return {
        ...state,
        selectedNodeId: action.nodeId,
      };
    }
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
    case "SHOW_ALL_TIERS":
      return {
        ...state,
        visibleTiers: { ...DEFAULT_VISIBLE_TIERS },
      };
    case "SET_THEME":
      return {
        ...state,
        themeMode: action.themeMode,
      };
    case "SET_BACKDROP":
      return {
        ...state,
        backdropMode: action.backdropMode,
      };
    case "TOGGLE_NEON_GLOW":
      return {
        ...state,
        neonGlow: !state.neonGlow,
      };
    case "SET_NEON_GLOW":
      return {
        ...state,
        neonGlow: action.neonGlow,
      };
    case "TOGGLE_NODE_LABELS":
      return {
        ...state,
        showNodeLabels: !state.showNodeLabels,
      };
    case "SET_NODE_LABELS":
      return {
        ...state,
        showNodeLabels: action.showNodeLabels,
      };
    case "TOGGLE_EDGE_LABELS":
      return {
        ...state,
        showEdgeLabels: !state.showEdgeLabels,
      };
    case "SET_EDGE_LABELS":
      return {
        ...state,
        showEdgeLabels: action.showEdgeLabels,
      };
    case "TOGGLE_PLANES":
      return {
        ...state,
        showPlanes: !state.showPlanes,
      };
    case "SET_PLANES":
      return {
        ...state,
        showPlanes: action.showPlanes,
      };
    case "TOGGLE_GROUPINGS":
      return {
        ...state,
        showGroupings: !state.showGroupings,
      };
    case "SET_GROUPINGS":
      return {
        ...state,
        showGroupings: action.showGroupings,
      };
    case "SET_PLANE_SHAPE": {
      const { defaultThickness } = action;
      const applyDefaultThickness =
        action.planeShape === "lenticular" &&
        state.planeThickness === 0 &&
        typeof defaultThickness === "number" &&
        Number.isFinite(defaultThickness);
      return {
        ...state,
        planeShape: action.planeShape,
        ...(applyDefaultThickness
          ? { planeThickness: Math.max(0, defaultThickness) }
          : {}),
      };
    }
    case "SET_LAYOUT_MODE":
      return {
        ...state,
        layoutMode: action.layoutMode,
      };
    case "SET_PLANE_THICKNESS":
      return {
        ...state,
        planeThickness: Math.max(
          0,
          Number.isFinite(action.planeThickness) ? action.planeThickness : 0,
        ),
      };
    case "SET_DOCUMENT": {
      const nextStack = extractStackFromDocument(action.document);
      return {
        ...state,
        stack: nextStack,
        document: action.document,
        prunedEdgeCount: 0,
        history: pushHistory(state.history, nextStack, `Load "${action.document.title}"`, {
          selectedNodeId: null,
        }),
        editorMode: "select",
        linkOriginNodeId: null,
        validationWarnings: collectSceneWarnings(action.document),
        editorDraft:
          state.editorDraft && !state.editorDraft.dirty ? null : state.editorDraft,
        selectedNodeId: null,
        hoveredNodeId: null,
        visibleGraphIds: "all",
        errorMessage: null,
        ...CLEARED_SEARCH,
      };
    }
    case "LOAD_STACK":
      return {
        ...applyStackUpdate(state, action.stack, {
          clearSelection: true,
          label: `Load stack "${action.stack.title}"`,
        }),
        ...CLEARED_SEARCH,
      };
    case "SWAP_FOUNDATION": {
      let nextStack = swapFoundationModule(state.stack, action.module);
      if (action.bridgeLinks && action.bridgeLinks.length > 0) {
        const existingIds = new Set(nextStack.crossLayerLinks.map((e) => e.id));
        const extra = action.bridgeLinks.filter((e) => !existingIds.has(e.id));
        nextStack = {
          ...nextStack,
          crossLayerLinks: [...nextStack.crossLayerLinks, ...extra],
        };
      }
      return applyStackUpdate(state, nextStack, {
        label: `Swap Tier 1 to "${action.module.name}"`,
      });
    }
    case "ADD_OR_REPLACE_MODULE": {
      const nextStack = addOrReplaceTierModule(
        state.stack,
        action.tier,
        action.module,
        action.mode,
        action.externalLinks ?? [],
      );
      return applyStackUpdate(state, nextStack, {
        label: `${action.mode === "replace" ? "Replace" : "Add"} Tier ${action.tier} "${action.module.name}"`,
      });
    }
    case "REMOVE_MODULE": {
      const nextStack = removeTierModule(state.stack, action.tier, action.moduleId);
      return applyStackUpdate(state, nextStack, {
        label: `Remove Tier ${action.tier} module "${action.moduleId}"`,
      });
    }
    case "REORDER_MODULE": {
      const res = reorderTierModule(
        state.stack,
        action.tier,
        action.moduleId,
        action.direction,
      );
      if (!res.ok) {
        return {
          ...state,
          errorMessage: `Action failed: ${res.error}. Verify stack validity or click Undo in the toolbar to restore the previous layout.`,
        };
      }
      // Boundary move: keep the state object so no history entry is pushed.
      if (res.stack === state.stack) {
        return state;
      }
      const modules =
        action.tier === 2
          ? state.stack.tier2Middle
          : action.tier === 3
            ? state.stack.tier3Domains
            : state.stack.tier4Graphs;
      const mod = modules.find((m) => m.id === action.moduleId);
      return applyStackUpdate(state, res.stack, {
        label: `Reorder Tier ${action.tier} "${mod?.name || action.moduleId}" ${action.direction}`,
      });
    }
    case "CREATE_KG": {
      const res = createKnowledgeGraph(state.stack, action.input);
      if (!res.ok) {
        return { ...state, errorMessage: res.error };
      }
      return applyStackUpdate(state, res.stack, {
        label: `Create KG "${action.input.label.trim()}"`,
      });
    }
    case "ADD_KG_NODE": {
      const res = addNodeToKnowledgeGraph(state.stack, action.input);
      if (!res.ok) {
        return { ...state, errorMessage: res.error };
      }
      return applyStackUpdate(state, res.stack, {
        label: `Add node "${action.input.label.trim()}"`,
      });
    }
    case "LINK_NODES": {
      const res = createEdge(state.stack, {
        id: action.input.id,
        source: action.input.source,
        target: action.input.target,
        predicate: action.input.predicate,
        label: action.input.label,
        directed: true,
      });
      if (!res.ok) {
        return { ...state, errorMessage: res.error };
      }
      return applyStackUpdate(state, res.stack, {
        label: `Link "${action.input.source}" → "${action.input.target}"`,
      });
    }
    case "UNLINK_EDGE": {
      const res = deleteEdge(state.stack, action.edgeId);
      if (!res.ok) {
        return { ...state, errorMessage: res.error };
      }
      return applyStackUpdate(state, res.stack, {
        label: `Delete edge "${action.edgeId}"`,
      });
    }
    case "APPLY_EDITOR_OP": {
      const res = applyEditorOp(state.stack, action.op, {
        allowUpperTierMutations: state.unlockUpperTiers,
      });
      if (!res.ok) {
        return { ...state, errorMessage: res.error };
      }
      const nextSelected =
        action.op.type === "create-node" && res.affectedNodeIds[0]
          ? res.affectedNodeIds[0]
          : undefined;
      return applyStackUpdate(state, res.stack, {
        label: action.label,
        coalesceKey: action.coalesceKey,
        timestampMs: action.timestampMs,
        preferredSelectedNodeId: nextSelected,
      });
    }
    case "APPLY_EDITOR_TRANSACTION": {
      const res = applyTransaction(state.stack, action.ops, {
        allowUpperTierMutations: state.unlockUpperTiers,
      });
      if (!res.ok) {
        return { ...state, errorMessage: res.error };
      }
      return applyStackUpdate(state, res.stack, {
        label: action.label,
        timestampMs: action.timestampMs,
      });
    }
    case "UNDO": {
      if (state.history.past.length === 0) {
        return state;
      }
      const nextHistory = undoHistory(state.history);
      return {
        ...applyStackUpdate(state, nextHistory.present.stack, {
          recordHistory: false,
          preferredSelectedNodeId: nextHistory.present.selectedNodeId ?? null,
        }),
        history: nextHistory,
        editorMode: "select",
        linkOriginNodeId: null,
      };
    }
    case "REDO": {
      if (state.history.future.length === 0) {
        return state;
      }
      const nextHistory = redoHistory(state.history);
      return {
        ...applyStackUpdate(state, nextHistory.present.stack, {
          recordHistory: false,
          preferredSelectedNodeId: nextHistory.present.selectedNodeId ?? null,
        }),
        history: nextHistory,
        editorMode: "select",
        linkOriginNodeId: null,
      };
    }
    case "BREAK_HISTORY_COALESCE":
      return {
        ...state,
        history: breakHistoryCoalesce(state.history),
      };
    case "TOGGLE_UNLOCK_UPPER_TIERS":
      return {
        ...state,
        unlockUpperTiers: !state.unlockUpperTiers,
      };
    case "SET_UNLOCK_UPPER_TIERS":
      return {
        ...state,
        unlockUpperTiers: action.unlocked,
      };
    case "START_LINK_PICK": {
      const exists = state.document.nodes.some((n) => n.id === action.sourceNodeId);
      if (!exists) {
        return {
          ...state,
          errorMessage: `Source node "${action.sourceNodeId}" does not exist.`,
        };
      }
      return {
        ...state,
        editorMode: "pick-link-target",
        linkOriginNodeId: action.sourceNodeId,
        linkPredicateDraft:
          action.predicate !== undefined ? action.predicate : state.linkPredicateDraft,
        errorMessage: null,
      };
    }
    case "SET_LINK_PREDICATE_DRAFT":
      return {
        ...state,
        linkPredicateDraft: action.predicate,
      };
    case "COMPLETE_LINK_PICK": {
      if (!state.linkOriginNodeId) {
        return state;
      }
      const predicate =
        (action.predicate ?? state.linkPredicateDraft).trim() || "rdfs:seeAlso";
      const res = createEdge(state.stack, {
        source: state.linkOriginNodeId,
        target: action.targetNodeId,
        predicate,
        directed: action.directed ?? true,
      });
      if (!res.ok) {
        return {
          ...state,
          editorMode: "select",
          linkOriginNodeId: null,
          errorMessage: res.error,
        };
      }
      return {
        ...applyStackUpdate(state, res.stack, {
          label: `Link ${state.linkOriginNodeId} → ${action.targetNodeId}`,
        }),
        editorMode: "select",
        linkOriginNodeId: null,
      };
    }
    case "CANCEL_LINK_PICK":
      return {
        ...state,
        editorMode: "select",
        linkOriginNodeId: null,
      };
    case "SET_EDITOR_MODE":
      return {
        ...state,
        editorMode: action.mode,
        linkOriginNodeId:
          action.mode === "pick-link-target" ? state.linkOriginNodeId : null,
      };
    case "COMMIT_NODE_OFFSET": {
      const node = state.document.nodes.find((n) => n.id === action.nodeId);
      if (!node) {
        return {
          ...state,
          errorMessage: `Node "${action.nodeId}" does not exist.`,
        };
      }
      if (!Number.isFinite(action.dx) || !Number.isFinite(action.dz)) {
        return state;
      }
      if (action.dx === 0 && action.dz === 0) {
        return state;
      }
      const prev = state.stack.manualOffsets?.[action.nodeId];
      const nextDx = Math.max(-10_000, Math.min(10_000, (prev?.dx ?? 0) + action.dx));
      const nextDz = Math.max(-10_000, Math.min(10_000, (prev?.dz ?? 0) + action.dz));
      const nextOffsets: Record<string, NodeOffsetXZ> = {
        ...(state.stack.manualOffsets ?? {}),
      };
      if (nextDx === 0 && nextDz === 0) {
        delete nextOffsets[action.nodeId];
      } else {
        nextOffsets[action.nodeId] = { dx: nextDx, dz: nextDz };
      }
      const hasAny = Object.keys(nextOffsets).length > 0;
      const nextStack: OntologyStackState = hasAny
        ? { ...state.stack, manualOffsets: nextOffsets }
        : (() => {
            const rest = { ...state.stack };
            delete (rest as { manualOffsets?: unknown }).manualOffsets;
            return rest;
          })();
      return applyStackUpdate(state, nextStack, {
        label: `Move "${node.label}" XZ`,
      });
    }
    case "RESET_NODE_OFFSETS": {
      const existing = state.stack.manualOffsets;
      if (!existing || Object.keys(existing).length === 0) {
        return state;
      }
      let nextStack: OntologyStackState;
      if (action.nodeId) {
        if (!existing[action.nodeId]) {
          return state;
        }
        const nextOffsets = { ...existing };
        delete nextOffsets[action.nodeId];
        if (Object.keys(nextOffsets).length > 0) {
          nextStack = { ...state.stack, manualOffsets: nextOffsets };
        } else {
          const rest = { ...state.stack };
          delete (rest as { manualOffsets?: unknown }).manualOffsets;
          nextStack = rest;
        }
      } else {
        const rest = { ...state.stack };
        delete (rest as { manualOffsets?: unknown }).manualOffsets;
        nextStack = rest;
      }
      return applyStackUpdate(state, nextStack, {
        label: action.nodeId
          ? `Reset "${action.nodeId}" XZ offset`
          : "Reset all XZ offsets",
      });
    }
    case "UPDATE_SOURCE_DRAFT":
      return {
        ...state,
        editorDraft: action.draft,
      };
    case "COMMIT_SOURCE_DRAFT": {
      const includeOgvMetadata = action.includeOgvMetadata ?? false;
      const updated = applyStackUpdate(state, action.stack, {
        clearSelection: false,
        label: `Apply ${action.format} source`,
      });
      return {
        ...updated,
        editorDraft: {
          format: action.format,
          sourceText: dumpStack(action.stack, action.format, {
            includeOgvMetadata,
          }),
          dirty: false,
          issues: [],
          parseError: null,
          includeOgvMetadata,
        },
      };
    }
    case "DISCARD_SOURCE_DRAFT":
      return {
        ...state,
        editorDraft: null,
      };
    case "RESET_DEFAULT_STACK":
      return {
        ...applyStackUpdate(state, buildDefaultOntologyStack(), {
          clearSelection: true,
          label: "Reset default stack",
        }),
        ...CLEARED_SEARCH,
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
    case "SET_SEARCH_QUERY":
      return {
        ...state,
        searchQuery: action.query,
      };
    case "SET_SEARCH_TIER_FILTER":
      return {
        ...state,
        searchTierFilter: action.tier,
      };
    case "SET_SEARCH_PREDICATE_FILTER":
      return {
        ...state,
        searchPredicateFilter: action.predicate,
      };
    case "CLEAR_SEARCH_FILTERS":
      return {
        ...state,
        ...CLEARED_SEARCH,
      };
    case "RESET_VIEW":
      return {
        ...state,
        selectedNodeId: null,
        hoveredNodeId: null,
        visibleTiers: { ...DEFAULT_VISIBLE_TIERS },
        visibleGraphIds: "all",
        cameraPreset: "isometric",
        ...CLEARED_SEARCH,
      };
  }
}

/** "/" without modifiers, or Ctrl+K / Cmd+K. */
export function isSearchFocusShortcut(event: VisualizerKeyEvent): boolean {
  const { key, shiftKey, altKey, ctrlKey, metaKey } = event;
  if (shiftKey || altKey) {
    return false;
  }
  return ctrlKey || metaKey ? key.toLowerCase() === "k" : key === "/";
}

/** Maps Section 5.6 keyboard bindings to store actions and camera controller operations. */
export function handleVisualizerKeyDown(
  keyEventLike: VisualizerKeyEvent,
  dispatch: (action: VisualizerAction) => void,
  camera: CameraController | null,
  context?: KeyBindingContext,
): boolean {
  const { key, shiftKey = false, ctrlKey = false, metaKey = false, altKey = false } =
    keyEventLike;
  const lower = key.toLowerCase();

  if ((ctrlKey || metaKey) && !altKey) {
    if (lower === "z" && !shiftKey) {
      dispatch({ type: "UNDO" });
      return true;
    }
    if ((lower === "z" && shiftKey) || (lower === "y" && !shiftKey)) {
      dispatch({ type: "REDO" });
      return true;
    }
    return false;
  }

  if (altKey) {
    return false;
  }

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

  if ((shiftKey && key === "0") || key === ")") {
    dispatch({ type: "SHOW_ALL_TIERS" });
    return true;
  }

  if (!shiftKey && PRESET_BY_DIGIT[key]) {
    const preset = PRESET_BY_DIGIT[key];
    let targetOrientation = context?.orientation ?? "tier4-roots";
    if (preset === "crown-up") {
      targetOrientation = "tier4-crown";
      dispatch({ type: "SET_ORIENTATION", orientation: "tier4-crown" });
    }
    dispatch({ type: "SET_CAMERA_PRESET", preset });
    if (camera && context?.bounds) {
      camera.applyPreset(preset, context.bounds, targetOrientation);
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
    case "n":
      dispatch({ type: "TOGGLE_NODE_LABELS" });
      return true;
    case "l":
      dispatch({ type: "TOGGLE_EDGE_LABELS" });
      return true;
    case "p":
      dispatch({ type: "TOGGLE_PLANES" });
      return true;
    case "g":
      dispatch({ type: "TOGGLE_GROUPINGS" });
      return true;
    case "escape":
      if (context?.editorMode === "pick-link-target") {
        dispatch({ type: "CANCEL_LINK_PICK" });
      } else if (context?.editorMode === "move-xz") {
        dispatch({ type: "SET_EDITOR_MODE", mode: "select" });
      } else {
        dispatch({ type: "SELECT_NODE", nodeId: null });
      }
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

  const showAllTiers = useCallback(() => {
    dispatch({ type: "SHOW_ALL_TIERS" });
  }, []);

  const setTheme = useCallback((themeMode: "dark" | "light" | "neon") => {
    dispatch({ type: "SET_THEME", themeMode });
  }, []);

  const setBackdrop = useCallback((backdropMode: BackdropMode) => {
    dispatch({ type: "SET_BACKDROP", backdropMode });
  }, []);

  const toggleNeonGlow = useCallback(() => {
    dispatch({ type: "TOGGLE_NEON_GLOW" });
  }, []);

  const toggleNodeLabels = useCallback(() => {
    dispatch({ type: "TOGGLE_NODE_LABELS" });
  }, []);

  const toggleEdgeLabels = useCallback(() => {
    dispatch({ type: "TOGGLE_EDGE_LABELS" });
  }, []);

  const togglePlanes = useCallback(() => {
    dispatch({ type: "TOGGLE_PLANES" });
  }, []);

  const toggleGroupings = useCallback(() => {
    dispatch({ type: "TOGGLE_GROUPINGS" });
  }, []);

  const setPlaneShape = useCallback((planeShape: PlaneShape, defaultThickness?: number) => {
    dispatch({ type: "SET_PLANE_SHAPE", planeShape, defaultThickness });
  }, []);

  const setLayoutMode = useCallback((layoutMode: CloudLayoutMode) => {
    dispatch({ type: "SET_LAYOUT_MODE", layoutMode });
  }, []);

  const setPlaneThickness = useCallback((planeThickness: number) => {
    dispatch({ type: "SET_PLANE_THICKNESS", planeThickness });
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

  const undo = useCallback(() => {
    dispatch({ type: "UNDO" });
  }, []);

  const redo = useCallback(() => {
    dispatch({ type: "REDO" });
  }, []);

  const breakHistoryCoalesceAction = useCallback(() => {
    dispatch({ type: "BREAK_HISTORY_COALESCE" });
  }, []);

  const toggleUnlockUpperTiers = useCallback(() => {
    dispatch({ type: "TOGGLE_UNLOCK_UPPER_TIERS" });
  }, []);

  const startLinkPick = useCallback((sourceNodeId: string, predicate?: string) => {
    dispatch({ type: "START_LINK_PICK", sourceNodeId, predicate });
  }, []);

  const cancelLinkPick = useCallback(() => {
    dispatch({ type: "CANCEL_LINK_PICK" });
  }, []);

  const applyOp = useCallback(
    (op: EditorOp, label: string, coalesceKey?: string) => {
      dispatch({ type: "APPLY_EDITOR_OP", op, label, coalesceKey });
    },
    [],
  );

  const applyBatch = useCallback((ops: readonly EditorOp[], label: string) => {
    dispatch({ type: "APPLY_EDITOR_TRANSACTION", ops, label });
  }, []);

  const updateSourceDraft = useCallback((draft: EditorSourceDraft) => {
    dispatch({ type: "UPDATE_SOURCE_DRAFT", draft });
  }, []);

  const commitSourceDraft = useCallback(
    (
      stack: OntologyStackState,
      format: SourceDraftFormat,
      includeOgvMetadata?: boolean,
    ) => {
      dispatch({
        type: "COMMIT_SOURCE_DRAFT",
        stack,
        format,
        includeOgvMetadata,
      });
    },
    [],
  );

  const discardSourceDraft = useCallback(() => {
    dispatch({ type: "DISCARD_SOURCE_DRAFT" });
  }, []);

  const setEditorMode = useCallback((mode: EditorMode) => {
    dispatch({ type: "SET_EDITOR_MODE", mode });
  }, []);

  const commitNodeOffset = useCallback(
    (nodeId: string, dx: number, dz: number) => {
      dispatch({ type: "COMMIT_NODE_OFFSET", nodeId, dx, dz });
    },
    [],
  );

  const resetNodeOffsets = useCallback((nodeId?: string) => {
    dispatch({ type: "RESET_NODE_OFFSETS", nodeId });
  }, []);

  return {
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
    resetView,
    undo,
    redo,
    breakHistoryCoalesce: breakHistoryCoalesceAction,
    toggleUnlockUpperTiers,
    startLinkPick,
    cancelLinkPick,
    applyEditorOp: applyOp,
    applyEditorTransaction: applyBatch,
    updateSourceDraft,
    commitSourceDraft,
    discardSourceDraft,
    setEditorMode,
    commitNodeOffset,
    resetNodeOffsets,
  };
}
