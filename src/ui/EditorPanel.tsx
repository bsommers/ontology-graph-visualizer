import { useEffect, useRef, useState, type FormEvent } from "react";
import { WidgetContainer, useTheme, type TransformedData } from "lumagrid";
import { DEFAULT_INGEST_LIMITS } from "../ingest/loader";
import { dumpStack, loadStackFromString } from "../ingest/stackIo";
import {
  previewDeleteNodeImpact,
  type EdgeMetadataValue,
  type EditorOp,
  type NodePropertyValue,
} from "../model/editorCommands";
import {
  canRedo,
  canUndo,
  type EditorHistoryState,
} from "../model/editorHistory";
import type {
  NodeKind,
  OntologyEdge,
  OntologySceneDocument,
  OntologyTier,
  ValidationIssue,
} from "../model/ontologyGraph";
import type { OntologyStackState } from "../model/stackComposer";
import type {
  EditorMode,
  EditorSourceDraft,
  SourceDraftFormat,
} from "./useVisualizerStore";

export interface EditorPanelProps {
  readonly stack: OntologyStackState;
  readonly document: OntologySceneDocument;
  readonly selectedNodeId: string | null;
  readonly history: EditorHistoryState;
  readonly editorMode: EditorMode;
  readonly linkOriginNodeId: string | null;
  readonly linkPredicateDraft: string;
  readonly unlockUpperTiers: boolean;
  readonly validationWarnings: readonly ValidationIssue[];
  readonly editorDraft?: EditorSourceDraft | null;
  readonly initialSubTab?: "node-edge" | "axioms" | "source";
  readonly onApplyOp: (
    op: EditorOp,
    label: string,
    coalesceKey?: string,
  ) => void;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
  readonly onBreakCoalesce: () => void;
  readonly onToggleUnlockUpperTiers: () => void;
  readonly onStartLinkPick: (sourceNodeId: string, predicate?: string) => void;
  readonly onCancelLinkPick: () => void;
  readonly onSetLinkPredicateDraft: (predicate: string) => void;
  readonly onUpdateSourceDraft?: (draft: EditorSourceDraft) => void;
  readonly onCommitSourceDraft?: (
    stack: OntologyStackState,
    format: SourceDraftFormat,
    includeOgvMetadata?: boolean,
  ) => void;
  readonly onDiscardSourceDraft?: () => void;
  readonly onSetEditorMode?: (mode: EditorMode) => void;
  readonly onResetNodeOffsets?: (nodeId?: string) => void;
  readonly onSelectNode: (nodeId: string | null) => void;
  readonly onError: (message: string) => void;
}

const NODE_KINDS: readonly NodeKind[] = [
  "instance",
  "event",
  "class",
  "property",
  "shape",
  "subgraph",
];

type PropertyValueType = "string" | "number" | "boolean" | "list";

function parsePropertyInput(
  raw: string,
  valueType: PropertyValueType,
): NodePropertyValue {
  if (valueType === "number") {
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : raw;
  }
  if (valueType === "boolean") {
    return raw.trim().toLowerCase() === "true";
  }
  if (valueType === "list") {
    return raw
      .split(",")
      .map((item) => item.trim())
      .filter((item) => item.length > 0);
  }
  return raw;
}

function parseMetadataInput(
  raw: string,
  valueType: Exclude<PropertyValueType, "list">,
): EdgeMetadataValue {
  if (valueType === "number") {
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : raw;
  }
  if (valueType === "boolean") {
    return raw.trim().toLowerCase() === "true";
  }
  return raw;
}

function formatPropertyValue(val: NodePropertyValue): string {
  return Array.isArray(val) ? val.join(", ") : String(val);
}

function buildEditorSummaryData(
  stack: OntologyStackState,
  document: OntologySceneDocument,
  history: EditorHistoryState,
): TransformedData {
  return {
    rows: [
      {
        stackId: stack.id,
        nodes: document.nodes.length,
        edges: document.edges.length,
        undoDepth: history.past.length,
      },
    ],
    fields: [
      { key: "stackId", type: "string" },
      { key: "nodes", type: "number" },
      { key: "edges", type: "number" },
      { key: "undoDepth", type: "number" },
    ],
  };
}

/** Interactive 4-tier ontology & graph editor panel (forms, constraints, Click-to-Link, Undo/Redo). */
export function EditorPanel({
  stack,
  document,
  selectedNodeId,
  history,
  editorMode,
  linkOriginNodeId,
  linkPredicateDraft,
  unlockUpperTiers,
  validationWarnings,
  editorDraft,
  initialSubTab,
  onApplyOp,
  onUndo,
  onRedo,
  onBreakCoalesce,
  onToggleUnlockUpperTiers,
  onStartLinkPick,
  onCancelLinkPick,
  onSetLinkPredicateDraft,
  onUpdateSourceDraft,
  onCommitSourceDraft,
  onDiscardSourceDraft,
  onSetEditorMode,
  onResetNodeOffsets,
  onSelectNode,
  onError,
}: EditorPanelProps) {
  const theme = useTheme();
  const [subTab, setSubTab] = useState<"node-edge" | "axioms" | "source">(
    initialSubTab ?? "node-edge",
  );

  // Source draft helpers & refs (debounced live validation runs in event handlers only)
  const isControlledDraft =
    editorDraft !== undefined && onUpdateSourceDraft !== undefined;
  const [uncontrolledDraft, setUncontrolledDraft] =
    useState<EditorSourceDraft | null>(null);
  const currentDraft = isControlledDraft ? editorDraft : uncontrolledDraft;
  const [localSourceFormat, setLocalSourceFormat] =
    useState<SourceDraftFormat>("stack-json");
  const [localIncludeOgv, setLocalIncludeOgv] = useState(false);

  const activeFormat: SourceDraftFormat =
    currentDraft?.format ?? localSourceFormat;
  const activeIncludeOgv =
    currentDraft?.includeOgvMetadata ?? localIncludeOgv;
  const activeSourceText =
    currentDraft?.sourceText ??
    (subTab === "source"
      ? dumpStack(stack, activeFormat, { includeOgvMetadata: activeIncludeOgv })
      : "");

  const sourceTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const sourceGutterRef = useRef<HTMLPreElement | null>(null);
  const validationTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (validationTimerRef.current !== null) {
        clearTimeout(validationTimerRef.current);
      }
    };
  }, []);

  const selectedNode =
    selectedNodeId !== null
      ? document.nodes.find((n) => n.id === selectedNodeId) ?? null
      : null;

  const isSelectedUpperLocked =
    selectedNode !== null && selectedNode.tier <= 2 && !unlockUpperTiers;

  // Draft overrides keyed to entity values so selection/undo resets cleanly without effects.
  const [nodeDraft, setNodeDraft] = useState<{
    readonly nodeId: string;
    readonly baseLabel: string;
    readonly label: string;
    readonly baseUri: string;
    readonly uri: string;
    readonly baseDesc: string;
    readonly desc: string;
    readonly baseSourceRef: string;
    readonly sourceRef: string;
  } | null>(null);
  const [pendingDeleteNodeId, setPendingDeleteNodeId] = useState<string | null>(
    null,
  );

  const activeLabel =
    selectedNode &&
    nodeDraft?.nodeId === selectedNode.id &&
    nodeDraft.baseLabel === selectedNode.label
      ? nodeDraft.label
      : (selectedNode?.label ?? "");
  const activeUri =
    selectedNode &&
    nodeDraft?.nodeId === selectedNode.id &&
    nodeDraft.baseUri === (selectedNode.uri ?? "")
      ? nodeDraft.uri
      : (selectedNode?.uri ?? "");
  const activeDesc =
    selectedNode &&
    nodeDraft?.nodeId === selectedNode.id &&
    nodeDraft.baseDesc === (selectedNode.description ?? "")
      ? nodeDraft.desc
      : (selectedNode?.description ?? "");
  const activeSourceRef =
    selectedNode &&
    nodeDraft?.nodeId === selectedNode.id &&
    nodeDraft.baseSourceRef === (selectedNode.sourceRef ?? "")
      ? nodeDraft.sourceRef
      : (selectedNode?.sourceRef ?? "");

  // Property CRUD state
  const [propKey, setPropKey] = useState("");
  const [propValue, setPropValue] = useState("");
  const [propType, setPropType] = useState<PropertyValueType>("string");

  // Edge metadata add state (keyed by edgeId)
  const [metaEdgeId, setMetaEdgeId] = useState<string | null>(null);
  const [metaKey, setMetaKey] = useState("");
  const [metaValue, setMetaValue] = useState("");

  // Create Node form state (defaults to Tier 4)
  const allowedTiers: readonly OntologyTier[] = unlockUpperTiers
    ? [1, 2, 3, 4]
    : [3, 4];
  const [createTierState, setCreateTierState] = useState<OntologyTier>(4);
  const createTier: OntologyTier =
    !unlockUpperTiers && createTierState <= 2 ? 4 : createTierState;
  const graphsForCreateTier = document.graphs.filter(
    (g) => g.tier === createTier,
  );
  const [createGraphIdState, setCreateGraphIdState] = useState(
    graphsForCreateTier[0]?.id ?? "",
  );
  const createGraphId = graphsForCreateTier.some(
    (g) => g.id === createGraphIdState,
  )
    ? createGraphIdState
    : (graphsForCreateTier[0]?.id ?? "");
  const [createLabel, setCreateLabel] = useState("");
  const [createKind, setCreateKind] = useState<NodeKind>("instance");
  const [createTypeTarget, setCreateTypeTarget] = useState("");

  // Stack & Subgraph metadata state
  const [stackTitleDraftState, setStackTitleDraftState] = useState<{
    readonly base: string;
    readonly value: string;
  }>({ base: stack.title, value: stack.title });
  const stackTitleDraft =
    stackTitleDraftState.base === stack.title
      ? stackTitleDraftState.value
      : stack.title;

  const [newSubgraphTier, setNewSubgraphTier] = useState<OntologyTier>(4);
  const [newSubgraphLabel, setNewSubgraphLabel] = useState("");

  const currentGraphLabel = selectedNode
    ? (document.graphs.find((g) => g.id === selectedNode.graphId)?.label ?? "")
    : "";
  const [renameGraphState, setRenameGraphState] = useState<{
    readonly graphId: string;
    readonly base: string;
    readonly value: string;
  } | null>(null);
  const renameGraphLabel =
    selectedNode &&
    renameGraphState?.graphId === selectedNode.graphId &&
    renameGraphState.base === currentGraphLabel
      ? renameGraphState.value
      : currentGraphLabel;

  // Axioms / SHACL state
  const [constraintInput, setConstraintInput] = useState("");
  const [axiomPredicate, setAxiomPredicate] = useState("rdfs:subClassOf");
  const [axiomTargetId, setAxiomTargetId] = useState("");

  const summaryData = buildEditorSummaryData(stack, document, history);

  const inputStyle = {
    width: "100%",
    boxSizing: "border-box" as const,
    padding: "4px 6px",
    fontSize: "12px",
    borderRadius: "4px",
    border: `1px solid ${theme.surface.border}`,
    background: theme.surface.background,
    color: theme.text.primary,
  };

  const buttonStyle = {
    padding: "4px 8px",
    fontSize: "11px",
    fontWeight: 600,
    borderRadius: "4px",
    border: `1px solid ${theme.surface.border}`,
    background: "transparent",
    color: theme.text.primary,
    cursor: "pointer",
  };

  const incidentEdges: readonly OntologyEdge[] = selectedNode
    ? document.edges.filter(
        (e) => e.source === selectedNode.id || e.target === selectedNode.id,
      )
    : [];

  const nodeLabelById = new Map<string, string>();
  for (const node of document.nodes) {
    nodeLabelById.set(node.id, node.label);
  }

  const classNodes = document.nodes.filter(
    (n) => n.tier <= 3 || n.kind === "class",
  );

  const deleteImpact =
    selectedNode !== null && pendingDeleteNodeId === selectedNode.id
      ? previewDeleteNodeImpact(stack, pendingDeleteNodeId)
      : null;

  const updateNodeDraftField = (
    field: "label" | "uri" | "desc" | "sourceRef",
    nextVal: string,
  ) => {
    if (!selectedNode) return;
    setNodeDraft({
      nodeId: selectedNode.id,
      baseLabel: selectedNode.label,
      label: field === "label" ? nextVal : activeLabel,
      baseUri: selectedNode.uri ?? "",
      uri: field === "uri" ? nextVal : activeUri,
      baseDesc: selectedNode.description ?? "",
      desc: field === "desc" ? nextVal : activeDesc,
      baseSourceRef: selectedNode.sourceRef ?? "",
      sourceRef: field === "sourceRef" ? nextVal : activeSourceRef,
    });
  };

  const handleLabelChange = (nextVal: string) => {
    updateNodeDraftField("label", nextVal);
    if (!selectedNode || isSelectedUpperLocked) return;
    if (nextVal.trim().length === 0) return;
    onApplyOp(
      {
        type: "update-node",
        nodeId: selectedNode.id,
        patch: { label: nextVal },
      },
      `Rename "${selectedNode.id}"`,
      `node:${selectedNode.id}:label`,
    );
  };

  const handleFieldPatch = (
    field: "uri" | "description" | "sourceRef",
    nextVal: string,
  ) => {
    if (field === "uri") updateNodeDraftField("uri", nextVal);
    if (field === "description") updateNodeDraftField("desc", nextVal);
    if (field === "sourceRef") updateNodeDraftField("sourceRef", nextVal);
    if (!selectedNode || isSelectedUpperLocked) return;
    onApplyOp(
      {
        type: "update-node",
        nodeId: selectedNode.id,
        patch: { [field]: nextVal },
      },
      `Edit ${field} on "${selectedNode.label}"`,
      `node:${selectedNode.id}:${field}`,
    );
  };

  const handleAddProperty = (event: FormEvent) => {
    event.preventDefault();
    if (!selectedNode || isSelectedUpperLocked) return;
    const trimmedKey = propKey.trim();
    if (trimmedKey.length === 0) {
      onError("Property key cannot be empty.");
      return;
    }
    onApplyOp(
      {
        type: "set-node-property",
        nodeId: selectedNode.id,
        key: trimmedKey,
        value: parsePropertyInput(propValue, propType),
      },
      `Set property "${trimmedKey}" on "${selectedNode.label}"`,
    );
    setPropKey("");
    setPropValue("");
  };

  const handleCreateNodeSubmit = (event: FormEvent) => {
    event.preventDefault();
    const targetGraph = createGraphId || graphsForCreateTier[0]?.id || "";
    if (!targetGraph) {
      onError(`Create a Tier ${createTier} subgraph first.`);
      return;
    }
    if (createLabel.trim().length === 0) {
      onError("Enter a node label.");
      return;
    }
    onApplyOp(
      {
        type: "create-node",
        input: {
          tier: createTier,
          graphId: targetGraph,
          label: createLabel.trim(),
          kind: createKind,
          typeTargetId: createTypeTarget || undefined,
        },
      },
      `Create node "${createLabel.trim()}"`,
    );
    setCreateLabel("");
  };

  const handleDeleteNodeClick = () => {
    if (!selectedNode || isSelectedUpperLocked) return;
    const impact = previewDeleteNodeImpact(stack, selectedNode.id);
    if (impact && impact.incidentEdges.length > 0) {
      setPendingDeleteNodeId(selectedNode.id);
      return;
    }
    onApplyOp(
      { type: "delete-node", nodeId: selectedNode.id, policy: "cascade" },
      `Delete node "${selectedNode.label}"`,
    );
  };

  const handleConfirmDeleteNode = () => {
    if (!selectedNode || !pendingDeleteNodeId) return;
    onApplyOp(
      { type: "delete-node", nodeId: pendingDeleteNodeId, policy: "cascade" },
      `Delete "${selectedNode.label}" (+${deleteImpact?.incidentEdges.length ?? 0} edges)`,
    );
    setPendingDeleteNodeId(null);
  };

  const handleCreateSubgraphSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (newSubgraphLabel.trim().length === 0) {
      onError("Enter a subgraph label.");
      return;
    }
    onApplyOp(
      {
        type: "create-subgraph",
        input: {
          tier: newSubgraphTier,
          label: newSubgraphLabel.trim(),
        },
      },
      `Create Tier ${newSubgraphTier} subgraph "${newSubgraphLabel.trim()}"`,
    );
    setNewSubgraphLabel("");
  };

  const handleAddConstraint = (event: FormEvent) => {
    event.preventDefault();
    if (!selectedNode || isSelectedUpperLocked) return;
    const text = constraintInput.trim();
    if (text.length === 0) {
      onError("Constraint text cannot be empty.");
      return;
    }
    const existing = selectedNode.constraints ?? [];
    onApplyOp(
      {
        type: "set-node-constraints",
        nodeId: selectedNode.id,
        constraints: [...existing, text],
      },
      `Add constraint on "${selectedNode.label}"`,
    );
    setConstraintInput("");
  };

  const handleQuickAxiomLink = (event: FormEvent) => {
    event.preventDefault();
    if (!selectedNode || isSelectedUpperLocked) return;
    const targetId = axiomTargetId || classNodes[0]?.id || "";
    if (!targetId) {
      onError("Select a target class node.");
      return;
    }
    onApplyOp(
      {
        type: "create-edge",
        input: {
          source: selectedNode.id,
          target: targetId,
          predicate: axiomPredicate,
          directed: true,
        },
      },
      `Wire ${axiomPredicate} from "${selectedNode.label}"`,
    );
  };

  const undoEntry = history.past[history.past.length - 1];
  const redoEntry = history.future[0];

  const emitDraftUpdate = (nextDraft: EditorSourceDraft) => {
    if (onUpdateSourceDraft) {
      onUpdateSourceDraft(nextDraft);
    } else {
      setUncontrolledDraft(nextDraft);
    }
  };

  const clearValidationTimer = () => {
    if (validationTimerRef.current !== null) {
      clearTimeout(validationTimerRef.current);
      validationTimerRef.current = null;
    }
  };

  const scheduleSourceValidation = (
    nextText: string,
    format: SourceDraftFormat,
    includeOgvMetadata: boolean,
  ) => {
    clearValidationTimer();
    validationTimerRef.current = setTimeout(() => {
      validationTimerRef.current = null;
      const res = loadStackFromString(nextText, DEFAULT_INGEST_LIMITS);
      emitDraftUpdate({
        format,
        sourceText: nextText,
        dirty: true,
        issues: res.ok ? [] : res.issues,
        parseError: res.ok ? null : res.error,
        includeOgvMetadata,
      });
    }, 200);
  };

  const handleSourceTextChange = (nextText: string) => {
    emitDraftUpdate({
      format: activeFormat,
      sourceText: nextText,
      dirty: true,
      issues: currentDraft?.issues ?? [],
      parseError: currentDraft?.parseError ?? null,
      includeOgvMetadata: activeIncludeOgv,
    });
    scheduleSourceValidation(nextText, activeFormat, activeIncludeOgv);
  };

  const handleFormatChange = (nextFormat: SourceDraftFormat) => {
    clearValidationTimer();
    setLocalSourceFormat(nextFormat);
    const dumped = dumpStack(stack, nextFormat, {
      includeOgvMetadata: activeIncludeOgv,
    });
    if (currentDraft && currentDraft.dirty) {
      emitDraftUpdate({
        format: nextFormat,
        sourceText: dumped,
        dirty: false,
        issues: [],
        parseError: null,
        includeOgvMetadata: activeIncludeOgv,
      });
      return;
    }
    if (isControlledDraft) {
      emitDraftUpdate({
        format: nextFormat,
        sourceText: dumped,
        dirty: false,
        issues: [],
        parseError: null,
        includeOgvMetadata: activeIncludeOgv,
      });
    } else {
      setUncontrolledDraft(null);
    }
  };

  const handleToggleIncludeOgv = (checked: boolean) => {
    clearValidationTimer();
    setLocalIncludeOgv(checked);
    const dumped =
      currentDraft?.dirty === true
        ? activeSourceText
        : dumpStack(stack, activeFormat, { includeOgvMetadata: checked });
    emitDraftUpdate({
      format: activeFormat,
      sourceText: dumped,
      dirty: currentDraft?.dirty ?? false,
      issues: currentDraft?.issues ?? [],
      parseError: currentDraft?.parseError ?? null,
      includeOgvMetadata: checked,
    });
  };

  const handleApplySource = () => {
    clearValidationTimer();
    const res = loadStackFromString(activeSourceText, DEFAULT_INGEST_LIMITS);
    if (!res.ok) {
      emitDraftUpdate({
        format: activeFormat,
        sourceText: activeSourceText,
        dirty: true,
        issues: res.issues,
        parseError: res.error,
        includeOgvMetadata: activeIncludeOgv,
      });
      onError(res.error);
      return;
    }
    if (onCommitSourceDraft) {
      onCommitSourceDraft(res.value, activeFormat, activeIncludeOgv);
    }
    if (!isControlledDraft) {
      setUncontrolledDraft(null);
    }
  };

  const handleRevertSource = () => {
    clearValidationTimer();
    if (onDiscardSourceDraft) {
      onDiscardSourceDraft();
    }
    setUncontrolledDraft(null);
  };

  const handleFocusDiagnostic = (issueText: string, entityId?: string) => {
    const textarea = sourceTextareaRef.current;
    if (!textarea) return;
    const text = activeSourceText;
    let start = -1;
    let end = -1;
    const offsetMatch = /offset (\d+)/i.exec(issueText);
    if (offsetMatch) {
      const offset = Number(offsetMatch[1]);
      if (Number.isFinite(offset) && offset >= 0 && offset <= text.length) {
        start = offset;
        end = Math.min(text.length, offset + 1);
      }
    }
    if (start === -1 && entityId) {
      const idx = text.indexOf(entityId);
      if (idx !== -1) {
        start = idx;
        end = idx + entityId.length;
      }
    }
    textarea.focus();
    if (start >= 0) {
      textarea.setSelectionRange(start, end);
    }
  };

  const sourceByteLength =
    subTab === "source" ? new TextEncoder().encode(activeSourceText).length : 0;
  const sourceLineNumbers =
    subTab === "source"
      ? activeSourceText
          .split("\n")
          .map((_, idx) => String(idx + 1))
          .join("\n")
      : "";
  const sourceDiagnostics: {
    readonly key: string;
    readonly label: string;
    readonly entityId?: string;
  }[] = [];
  if (currentDraft?.parseError && currentDraft.issues.length === 0) {
    sourceDiagnostics.push({
      key: "parse-error",
      label: currentDraft.parseError,
    });
  }
  for (let i = 0; i < (currentDraft?.issues.length ?? 0); i += 1) {
    const issue = currentDraft!.issues[i];
    sourceDiagnostics.push({
      key: `${issue.code}-${issue.entityId ?? i}`,
      label: `${issue.code}: ${issue.message}`,
      entityId: issue.entityId,
    });
  }

  return (
    <WidgetContainer
      data={summaryData}
      title="Ontology & Graph Editor"
      width="100%"
      height="auto"
    >
      {() => (
        <div
          data-testid="editor-panel"
          style={{
            padding: theme.spacing.sm,
            display: "flex",
            flexDirection: "column",
            gap: "10px",
            fontSize: theme.typography.fontSizeSm,
          }}
        >
          {/* Undo / Redo & Upper-Tier Guardrail Header */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "6px",
              paddingBottom: "6px",
              borderBottom: `1px solid ${theme.surface.border}`,
            }}
          >
            <div style={{ display: "flex", gap: "4px", alignItems: "center" }}>
              <button
                type="button"
                data-testid="editor-undo"
                disabled={!canUndo(history)}
                title={
                  undoEntry
                    ? `Undo: ${undoEntry.label} (Ctrl+Z)`
                    : "Nothing to undo"
                }
                onClick={onUndo}
                style={{
                  ...buttonStyle,
                  opacity: canUndo(history) ? 1 : 0.45,
                  cursor: canUndo(history) ? "pointer" : "not-allowed",
                }}
              >
                Undo ({history.past.length})
              </button>
              <button
                type="button"
                data-testid="editor-redo"
                disabled={!canRedo(history)}
                title={
                  redoEntry
                    ? `Redo: ${redoEntry.label} (Ctrl+Shift+Z)`
                    : "Nothing to redo"
                }
                onClick={onRedo}
                style={{
                  ...buttonStyle,
                  opacity: canRedo(history) ? 1 : 0.45,
                  cursor: canRedo(history) ? "pointer" : "not-allowed",
                }}
              >
                Redo ({history.future.length})
              </button>
            </div>

            <button
              type="button"
              data-testid="toggle-unlock-upper-tiers"
              aria-pressed={unlockUpperTiers}
              onClick={onToggleUnlockUpperTiers}
              style={{
                ...buttonStyle,
                borderColor: unlockUpperTiers
                  ? theme.colors.categorical[1]
                  : theme.surface.border,
                background: unlockUpperTiers
                  ? theme.colors.categorical[1]
                  : "transparent",
                color: unlockUpperTiers
                  ? theme.text.inverse
                  : theme.text.primary,
                textAlign: "left",
              }}
            >
              {unlockUpperTiers
                ? "Upper Tiers (T1–T2): Unlocked"
                : "Unlock Upper Tiers (T1–T2)"}
            </button>

            <div style={{ display: "flex", gap: "4px", alignItems: "center" }}>
              <button
                type="button"
                data-testid="editor-toggle-move-xz"
                aria-pressed={editorMode === "move-xz"}
                onClick={() =>
                  onSetEditorMode?.(
                    editorMode === "move-xz" ? "select" : "move-xz",
                  )
                }
                style={{
                  ...buttonStyle,
                  flex: 1,
                  borderColor:
                    editorMode === "move-xz"
                      ? theme.colors.categorical[1]
                      : theme.surface.border,
                  background:
                    editorMode === "move-xz"
                      ? theme.colors.categorical[1]
                      : "transparent",
                  color:
                    editorMode === "move-xz"
                      ? theme.text.inverse
                      : theme.text.primary,
                  textAlign: "left",
                }}
              >
                {editorMode === "move-xz"
                  ? "Move Nodes (XZ): Active"
                  : "Move Nodes (XZ)"}
              </button>
              {Object.keys(stack.manualOffsets ?? {}).length > 0 && (
                <button
                  type="button"
                  data-testid="reset-node-offsets-btn"
                  onClick={() => onResetNodeOffsets?.()}
                  style={buttonStyle}
                >
                  Reset XZ ({Object.keys(stack.manualOffsets ?? {}).length})
                </button>
              )}
            </div>
          </div>

          {/* Sub-tabs */}
          <div
            role="tablist"
            aria-label="Editor sections"
            style={{ display: "flex", gap: "4px" }}
          >
            <button
              type="button"
              role="tab"
              data-testid="editor-tab-node-edge"
              aria-selected={subTab === "node-edge"}
              onClick={() => setSubTab("node-edge")}
              style={{
                ...buttonStyle,
                flex: 1,
                background:
                  subTab === "node-edge"
                    ? theme.colors.categorical[0]
                    : "transparent",
                color:
                  subTab === "node-edge"
                    ? theme.text.inverse
                    : theme.text.primary,
              }}
            >
              Node / Edge
            </button>
            <button
              type="button"
              role="tab"
              data-testid="editor-tab-axioms"
              aria-selected={subTab === "axioms"}
              onClick={() => setSubTab("axioms")}
              style={{
                ...buttonStyle,
                flex: 1,
                background:
                  subTab === "axioms"
                    ? theme.colors.categorical[0]
                    : "transparent",
                color:
                  subTab === "axioms"
                    ? theme.text.inverse
                    : theme.text.primary,
              }}
            >
              Axioms ({validationWarnings.length})
            </button>
            <button
              type="button"
              role="tab"
              data-testid="editor-tab-source"
              aria-selected={subTab === "source"}
              onClick={() => setSubTab("source")}
              style={{
                ...buttonStyle,
                flex: 1,
                background:
                  subTab === "source"
                    ? theme.colors.categorical[0]
                    : "transparent",
                color:
                  subTab === "source"
                    ? theme.text.inverse
                    : theme.text.primary,
              }}
            >
              {currentDraft?.dirty ? "Source*" : "Source"}
            </button>
          </div>

          {subTab === "node-edge" ? (
            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              {/* Selected Node Editor */}
              {!selectedNode ? (
                <div
                  data-testid="editor-no-selection"
                  style={{
                    padding: "8px",
                    borderRadius: "6px",
                    border: `1px dashed ${theme.surface.border}`,
                    color: theme.text.secondary,
                    fontSize: "12px",
                  }}
                >
                  Select a node in the 3D viewport to edit its properties, edges,
                  or constraints, or create a new node below.
                </div>
              ) : (
                <section
                  data-testid="editor-selected-node-section"
                  style={{
                    padding: "8px",
                    borderRadius: "6px",
                    border: `1px solid ${theme.surface.border}`,
                    display: "flex",
                    flexDirection: "column",
                    gap: "6px",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                    }}
                  >
                    <strong style={{ fontSize: "12px" }}>
                      Selected: {selectedNode.label}
                    </strong>
                    <span style={{ fontSize: "11px", color: theme.text.secondary }}>
                      T{selectedNode.tier} · {selectedNode.id}
                    </span>
                  </div>

                  {isSelectedUpperLocked && (
                    <div
                      data-testid="upper-tier-locked-notice"
                      style={{
                        padding: "6px",
                        borderRadius: "4px",
                        border: `1px solid ${theme.colors.categorical[1]}`,
                        fontSize: "11px",
                        color: theme.text.secondary,
                      }}
                    >
                      Tier {selectedNode.tier} node is read-only. Click{" "}
                      <strong>Unlock Upper Tiers (T1–T2)</strong> above to edit.
                    </div>
                  )}

                  <label style={{ fontSize: "11px" }}>
                    Label
                    <input
                      type="text"
                      aria-label="Edit node label"
                      disabled={isSelectedUpperLocked}
                      value={activeLabel}
                      onChange={(e) => handleLabelChange(e.target.value)}
                      onBlur={onBreakCoalesce}
                      style={inputStyle}
                    />
                  </label>

                  <div style={{ display: "flex", gap: "4px" }}>
                    <label style={{ flex: 1, fontSize: "11px" }}>
                      Kind
                      <select
                        aria-label="Edit node kind"
                        disabled={isSelectedUpperLocked}
                        value={selectedNode.kind ?? "class"}
                        onChange={(e) =>
                          onApplyOp(
                            {
                              type: "update-node",
                              nodeId: selectedNode.id,
                              patch: { kind: e.target.value as NodeKind },
                            },
                            `Change kind on "${selectedNode.label}"`,
                          )
                        }
                        style={inputStyle}
                      >
                        {NODE_KINDS.map((kind) => (
                          <option key={kind} value={kind}>
                            {kind}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label style={{ flex: 1, fontSize: "11px" }}>
                      Subgraph
                      <select
                        aria-label="Edit node subgraph"
                        disabled={isSelectedUpperLocked}
                        value={selectedNode.graphId}
                        onChange={(e) =>
                          onApplyOp(
                            {
                              type: "update-node",
                              nodeId: selectedNode.id,
                              patch: { graphId: e.target.value },
                            },
                            `Move "${selectedNode.label}" to ${e.target.value}`,
                          )
                        }
                        style={inputStyle}
                      >
                        {document.graphs
                          .filter((g) => g.tier === selectedNode.tier)
                          .map((g) => (
                            <option key={g.id} value={g.id}>
                              {g.label}
                            </option>
                          ))}
                      </select>
                    </label>
                  </div>

                  <label style={{ fontSize: "11px" }}>
                    URI
                    <input
                      type="text"
                      aria-label="Edit node URI"
                      disabled={isSelectedUpperLocked}
                      value={activeUri}
                      placeholder="https://... or CURIE"
                      onChange={(e) => handleFieldPatch("uri", e.target.value)}
                      onBlur={onBreakCoalesce}
                      style={inputStyle}
                    />
                  </label>

                  <label style={{ fontSize: "11px" }}>
                    Description
                    <textarea
                      aria-label="Edit node description"
                      disabled={isSelectedUpperLocked}
                      rows={2}
                      value={activeDesc}
                      onChange={(e) =>
                        handleFieldPatch("description", e.target.value)
                      }
                      onBlur={onBreakCoalesce}
                      style={{ ...inputStyle, resize: "vertical" }}
                    />
                  </label>

                  <label style={{ fontSize: "11px" }}>
                    Source Ref
                    <input
                      type="text"
                      aria-label="Edit node sourceRef"
                      disabled={isSelectedUpperLocked}
                      value={activeSourceRef}
                      onChange={(e) =>
                        handleFieldPatch("sourceRef", e.target.value)
                      }
                      onBlur={onBreakCoalesce}
                      style={inputStyle}
                    />
                  </label>

                  {/* Click-to-Link */}
                  <div
                    style={{
                      borderTop: `1px solid ${theme.surface.border}`,
                      paddingTop: "6px",
                      display: "flex",
                      flexDirection: "column",
                      gap: "4px",
                    }}
                  >
                    <div style={{ fontWeight: 600, fontSize: "11px" }}>
                      Click-to-Link in 3D Viewport
                    </div>
                    <div style={{ display: "flex", gap: "4px" }}>
                      <input
                        type="text"
                        aria-label="Click-to-link predicate"
                        value={linkPredicateDraft}
                        onChange={(e) =>
                          onSetLinkPredicateDraft(e.target.value)
                        }
                        placeholder="Predicate (e.g. rdfs:seeAlso)"
                        style={inputStyle}
                      />
                      {editorMode === "pick-link-target" &&
                      linkOriginNodeId === selectedNode.id ? (
                        <button
                          type="button"
                          data-testid="cancel-link-pick"
                          onClick={onCancelLinkPick}
                          style={buttonStyle}
                        >
                          Cancel Pick
                        </button>
                      ) : (
                        <button
                          type="button"
                          data-testid="start-link-pick"
                          onClick={() =>
                            onStartLinkPick(selectedNode.id, linkPredicateDraft)
                          }
                          style={buttonStyle}
                        >
                          Link from Selected
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Properties CRUD */}
                  <div
                    style={{
                      borderTop: `1px solid ${theme.surface.border}`,
                      paddingTop: "6px",
                      display: "flex",
                      flexDirection: "column",
                      gap: "4px",
                    }}
                  >
                    <div style={{ fontWeight: 600, fontSize: "11px" }}>
                      Properties ({Object.keys(selectedNode.properties ?? {}).length})
                    </div>
                    {Object.entries(selectedNode.properties ?? {}).map(
                      ([key, val]) => (
                        <div
                          key={key}
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: "4px",
                            fontSize: "11px",
                          }}
                        >
                          <span style={{ wordBreak: "break-word" }}>
                            <strong>{key}:</strong> {formatPropertyValue(val)}
                          </span>
                          <button
                            type="button"
                            disabled={isSelectedUpperLocked}
                            onClick={() =>
                              onApplyOp(
                                {
                                  type: "remove-node-property",
                                  nodeId: selectedNode.id,
                                  key,
                                },
                                `Remove property "${key}"`,
                              )
                            }
                            style={buttonStyle}
                          >
                            ×
                          </button>
                        </div>
                      ),
                    )}
                    <form
                      onSubmit={handleAddProperty}
                      style={{ display: "flex", flexDirection: "column", gap: "4px" }}
                    >
                      <div style={{ display: "flex", gap: "4px" }}>
                        <input
                          type="text"
                          aria-label="Property key"
                          disabled={isSelectedUpperLocked}
                          placeholder="Key"
                          value={propKey}
                          onChange={(e) => setPropKey(e.target.value)}
                          style={inputStyle}
                        />
                        <select
                          aria-label="Property type"
                          disabled={isSelectedUpperLocked}
                          value={propType}
                          onChange={(e) =>
                            setPropType(e.target.value as PropertyValueType)
                          }
                          style={{ ...inputStyle, width: "90px" }}
                        >
                          <option value="string">string</option>
                          <option value="number">number</option>
                          <option value="boolean">boolean</option>
                          <option value="list">list</option>
                        </select>
                      </div>
                      <div style={{ display: "flex", gap: "4px" }}>
                        <input
                          type="text"
                          aria-label="Property value"
                          disabled={isSelectedUpperLocked}
                          placeholder="Value"
                          value={propValue}
                          onChange={(e) => setPropValue(e.target.value)}
                          style={inputStyle}
                        />
                        <button
                          type="submit"
                          disabled={isSelectedUpperLocked}
                          style={buttonStyle}
                        >
                          + Prop
                        </button>
                      </div>
                    </form>
                  </div>

                  {/* Incident Edges */}
                  <div
                    style={{
                      borderTop: `1px solid ${theme.surface.border}`,
                      paddingTop: "6px",
                      display: "flex",
                      flexDirection: "column",
                      gap: "4px",
                    }}
                  >
                    <div style={{ fontWeight: 600, fontSize: "11px" }}>
                      Incident Edges ({incidentEdges.length})
                    </div>
                    {incidentEdges.map((edge) => {
                      const isOutgoing = edge.source === selectedNode.id;
                      const otherId = isOutgoing ? edge.target : edge.source;
                      const otherLabel = nodeLabelById.get(otherId) ?? otherId;
                      return (
                        <div
                          key={edge.id}
                          style={{
                            padding: "4px",
                            border: `1px solid ${theme.surface.border}`,
                            borderRadius: "4px",
                            display: "flex",
                            flexDirection: "column",
                            gap: "4px",
                            fontSize: "11px",
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                              gap: "4px",
                            }}
                          >
                            <button
                              type="button"
                              onClick={() => onSelectNode(otherId)}
                              style={{
                                border: "none",
                                background: "transparent",
                                color: theme.colors.categorical[0],
                                padding: 0,
                                textAlign: "left",
                                cursor: "pointer",
                                fontSize: "11px",
                              }}
                            >
                              {isOutgoing
                                ? `→ ${edge.predicate} → ${otherLabel}`
                                : `${otherLabel} → ${edge.predicate} →`}
                            </button>
                            <div style={{ display: "flex", gap: "4px" }}>
                              <button
                                type="button"
                                title="Toggle directed/undirected"
                                onClick={() =>
                                  onApplyOp(
                                    {
                                      type: "update-edge",
                                      edgeId: edge.id,
                                      patch: { directed: !(edge.directed ?? true) },
                                    },
                                    `Toggle direction on "${edge.id}"`,
                                  )
                                }
                                style={buttonStyle}
                              >
                                {edge.directed ?? true ? "Dir" : "Undir"}
                              </button>
                              <button
                                type="button"
                                title="Add edge metadata"
                                onClick={() =>
                                  setMetaEdgeId(
                                    metaEdgeId === edge.id ? null : edge.id,
                                  )
                                }
                                style={buttonStyle}
                              >
                                Meta
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onApplyOp(
                                    { type: "delete-edge", edgeId: edge.id },
                                    `Delete edge "${edge.predicate}"`,
                                  )
                                }
                                style={buttonStyle}
                              >
                                Del
                              </button>
                            </div>
                          </div>

                          {metaEdgeId === edge.id && (
                            <div
                              style={{
                                display: "flex",
                                flexDirection: "column",
                                gap: "3px",
                                paddingTop: "3px",
                              }}
                            >
                              {Object.entries(edge.metadata ?? {}).map(
                                ([mk, mv]) => (
                                  <div
                                    key={mk}
                                    style={{
                                      display: "flex",
                                      justifyContent: "space-between",
                                    }}
                                  >
                                    <span>
                                      {mk}: {String(mv)}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onApplyOp(
                                          {
                                            type: "remove-edge-metadata",
                                            edgeId: edge.id,
                                            key: mk,
                                          },
                                          `Remove edge metadata "${mk}"`,
                                        )
                                      }
                                      style={buttonStyle}
                                    >
                                      ×
                                    </button>
                                  </div>
                                ),
                              )}
                              <div style={{ display: "flex", gap: "4px" }}>
                                <input
                                  type="text"
                                  placeholder="Meta key"
                                  value={metaKey}
                                  onChange={(e) => setMetaKey(e.target.value)}
                                  style={inputStyle}
                                />
                                <input
                                  type="text"
                                  placeholder="Value"
                                  value={metaValue}
                                  onChange={(e) => setMetaValue(e.target.value)}
                                  style={inputStyle}
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (!metaKey.trim()) return;
                                    onApplyOp(
                                      {
                                        type: "set-edge-metadata",
                                        edgeId: edge.id,
                                        key: metaKey.trim(),
                                        value: parseMetadataInput(
                                          metaValue,
                                          "string",
                                        ),
                                      },
                                      `Set edge metadata "${metaKey.trim()}"`,
                                    );
                                    setMetaKey("");
                                    setMetaValue("");
                                  }}
                                  style={buttonStyle}
                                >
                                  +
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Delete Node with Impact Confirmation */}
                  <div
                    style={{
                      borderTop: `1px solid ${theme.surface.border}`,
                      paddingTop: "6px",
                    }}
                  >
                    {deleteImpact ? (
                      <div
                        data-testid="delete-impact-confirm"
                        style={{
                          padding: "6px",
                          borderRadius: "4px",
                          border: `1px solid ${theme.colors.categorical[1]}`,
                          display: "flex",
                          flexDirection: "column",
                          gap: "6px",
                          fontSize: "11px",
                        }}
                      >
                        <div>
                          Delete <strong>{selectedNode.label}</strong> +{" "}
                          {deleteImpact.incidentEdges.length} incident edge(s)?
                        </div>
                        <div style={{ display: "flex", gap: "4px" }}>
                          <button
                            type="button"
                            data-testid="confirm-delete-node"
                            onClick={handleConfirmDeleteNode}
                            style={{
                              ...buttonStyle,
                              borderColor: theme.colors.categorical[1],
                            }}
                          >
                            Confirm Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingDeleteNodeId(null)}
                            style={buttonStyle}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        data-testid="delete-node-btn"
                        disabled={isSelectedUpperLocked}
                        onClick={handleDeleteNodeClick}
                        style={{
                          ...buttonStyle,
                          width: "100%",
                          opacity: isSelectedUpperLocked ? 0.45 : 1,
                        }}
                      >
                        Delete Selected Node
                      </button>
                    )}
                  </div>
                </section>
              )}

              {/* Create Node Form */}
              <form
                data-testid="editor-create-node-form"
                onSubmit={handleCreateNodeSubmit}
                style={{
                  padding: "8px",
                  borderRadius: "6px",
                  border: `1px solid ${theme.surface.border}`,
                  display: "flex",
                  flexDirection: "column",
                  gap: "6px",
                }}
              >
                <div style={{ fontWeight: 700, fontSize: "12px" }}>
                  Create Node
                </div>
                <div style={{ display: "flex", gap: "4px" }}>
                  <select
                    aria-label="Create node tier"
                    value={createTier}
                    onChange={(e) => {
                      const nextT = Number(e.target.value) as OntologyTier;
                      setCreateTierState(nextT);
                      setCreateKind(nextT === 4 ? "instance" : "class");
                    }}
                    style={{ ...inputStyle, width: "76px" }}
                  >
                    {allowedTiers.map((t) => (
                      <option key={t} value={t}>
                        Tier {t}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Create node subgraph"
                    value={createGraphId}
                    onChange={(e) => setCreateGraphIdState(e.target.value)}
                    style={inputStyle}
                  >
                    {graphsForCreateTier.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.label}
                      </option>
                    ))}
                  </select>
                </div>
                <input
                  type="text"
                  aria-label="Create node label"
                  placeholder="New node label"
                  value={createLabel}
                  onChange={(e) => setCreateLabel(e.target.value)}
                  style={inputStyle}
                />
                <div style={{ display: "flex", gap: "4px" }}>
                  <select
                    aria-label="Create node kind"
                    value={createKind}
                    onChange={(e) =>
                      setCreateKind(e.target.value as NodeKind)
                    }
                    style={inputStyle}
                  >
                    {NODE_KINDS.map((kind) => (
                      <option key={kind} value={kind}>
                        {kind}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Create node rdf:type target"
                    value={createTypeTarget}
                    onChange={(e) => setCreateTypeTarget(e.target.value)}
                    style={inputStyle}
                  >
                    <option value="">(optional rdf:type)</option>
                    {classNodes.map((cls) => (
                      <option key={cls.id} value={cls.id}>
                        T{cls.tier}: {cls.label}
                      </option>
                    ))}
                  </select>
                </div>
                <button type="submit" style={buttonStyle}>
                  + Create Node
                </button>
              </form>

              {/* Stack & Subgraph Metadata */}
              <details
                style={{
                  borderTop: `1px solid ${theme.surface.border}`,
                  paddingTop: "6px",
                }}
              >
                <summary style={{ cursor: "pointer", fontWeight: 600 }}>
                  Stack &amp; Subgraph Metadata
                </summary>
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "6px",
                    marginTop: "6px",
                  }}
                >
                  <div style={{ display: "flex", gap: "4px" }}>
                    <input
                      type="text"
                      aria-label="Stack title"
                      value={stackTitleDraft}
                      onChange={(e) =>
                        setStackTitleDraftState({
                          base: stack.title,
                          value: e.target.value,
                        })
                      }
                      style={inputStyle}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!stackTitleDraft.trim()) {
                          onError("Stack title cannot be empty.");
                          return;
                        }
                        onApplyOp(
                          {
                            type: "update-stack-meta",
                            patch: { title: stackTitleDraft.trim() },
                          },
                          "Rename stack",
                        );
                      }}
                      style={buttonStyle}
                    >
                      Save Title
                    </button>
                  </div>

                  {selectedNode && (
                    <div style={{ display: "flex", gap: "4px" }}>
                      <input
                        type="text"
                        aria-label="Rename selected node subgraph"
                        disabled={isSelectedUpperLocked}
                        value={renameGraphLabel}
                        onChange={(e) =>
                          setRenameGraphState({
                            graphId: selectedNode.graphId,
                            base: currentGraphLabel,
                            value: e.target.value,
                          })
                        }
                        style={inputStyle}
                      />
                      <button
                        type="button"
                        disabled={isSelectedUpperLocked}
                        onClick={() =>
                          onApplyOp(
                            {
                              type: "update-subgraph",
                              graphId: selectedNode.graphId,
                              patch: { label: renameGraphLabel },
                            },
                            `Rename subgraph "${selectedNode.graphId}"`,
                          )
                        }
                        style={buttonStyle}
                      >
                        Rename Graph
                      </button>
                    </div>
                  )}

                  <form
                    onSubmit={handleCreateSubgraphSubmit}
                    style={{ display: "flex", gap: "4px" }}
                  >
                    <select
                      aria-label="New subgraph tier"
                      value={newSubgraphTier}
                      onChange={(e) =>
                        setNewSubgraphTier(
                          Number(e.target.value) as OntologyTier,
                        )
                      }
                      style={{ ...inputStyle, width: "74px" }}
                    >
                      {allowedTiers.map((t) => (
                        <option key={t} value={t}>
                          T{t}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      aria-label="New subgraph label"
                      placeholder="Subgraph name"
                      value={newSubgraphLabel}
                      onChange={(e) => setNewSubgraphLabel(e.target.value)}
                      style={inputStyle}
                    />
                    <button type="submit" style={buttonStyle}>
                      + Graph
                    </button>
                  </form>
                </div>
              </details>
            </div>
          ) : subTab === "axioms" ? (
            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              {/* Selected Node Constraints & Axioms */}
              {!selectedNode ? (
                <div style={{ fontSize: "12px", color: theme.text.secondary }}>
                  Select a node to edit SHACL/domain constraints and quick class
                  axioms.
                </div>
              ) : (
                <section
                  style={{
                    padding: "8px",
                    borderRadius: "6px",
                    border: `1px solid ${theme.surface.border}`,
                    display: "flex",
                    flexDirection: "column",
                    gap: "6px",
                  }}
                >
                  <div style={{ fontWeight: 700, fontSize: "12px" }}>
                    Constraints on {selectedNode.label} (
                    {(selectedNode.constraints ?? []).length})
                  </div>
                  {isSelectedUpperLocked && (
                    <div
                      data-testid="upper-tier-locked-notice"
                      style={{ fontSize: "11px", color: theme.text.secondary }}
                    >
                      Upper tier locked. Unlock Tiers 1–2 above to modify.
                    </div>
                  )}
                  {(selectedNode.constraints ?? []).map((constraint, idx) => (
                    <div
                      key={`${selectedNode.id}-c-${idx}`}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        gap: "4px",
                        fontSize: "11px",
                      }}
                    >
                      <span>{constraint}</span>
                      <button
                        type="button"
                        disabled={isSelectedUpperLocked}
                        onClick={() => {
                          const next = (selectedNode.constraints ?? []).filter(
                            (_, i) => i !== idx,
                          );
                          onApplyOp(
                            {
                              type: "set-node-constraints",
                              nodeId: selectedNode.id,
                              constraints: next,
                            },
                            `Remove constraint on "${selectedNode.label}"`,
                          );
                        }}
                        style={buttonStyle}
                      >
                        ×
                      </button>
                    </div>
                  ))}
                  <form
                    onSubmit={handleAddConstraint}
                    style={{ display: "flex", gap: "4px" }}
                  >
                    <input
                      type="text"
                      aria-label="New constraint"
                      disabled={isSelectedUpperLocked}
                      placeholder="sh:minCount 1 / rule text"
                      value={constraintInput}
                      onChange={(e) => setConstraintInput(e.target.value)}
                      style={inputStyle}
                    />
                    <button
                      type="submit"
                      disabled={isSelectedUpperLocked}
                      style={buttonStyle}
                    >
                      + Rule
                    </button>
                  </form>

                  <form
                    onSubmit={handleQuickAxiomLink}
                    style={{
                      borderTop: `1px solid ${theme.surface.border}`,
                      paddingTop: "6px",
                      display: "flex",
                      flexDirection: "column",
                      gap: "4px",
                    }}
                  >
                    <div style={{ fontWeight: 600, fontSize: "11px" }}>
                      Quick Class Axiom
                    </div>
                    <div style={{ display: "flex", gap: "4px" }}>
                      <select
                        aria-label="Axiom predicate"
                        disabled={isSelectedUpperLocked}
                        value={axiomPredicate}
                        onChange={(e) => setAxiomPredicate(e.target.value)}
                        style={inputStyle}
                      >
                        <option value="rdfs:subClassOf">rdfs:subClassOf</option>
                        <option value="rdf:type">rdf:type</option>
                        <option value="owl:equivalentClass">
                          owl:equivalentClass
                        </option>
                      </select>
                      <select
                        aria-label="Axiom target class"
                        disabled={isSelectedUpperLocked}
                        value={axiomTargetId || classNodes[0]?.id || ""}
                        onChange={(e) => setAxiomTargetId(e.target.value)}
                        style={inputStyle}
                      >
                        {classNodes.map((cls) => (
                          <option key={cls.id} value={cls.id}>
                            T{cls.tier}: {cls.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <button
                      type="submit"
                      disabled={isSelectedUpperLocked}
                      style={buttonStyle}
                    >
                      + Wire Axiom
                    </button>
                  </form>
                </section>
              )}

              {/* Validation Warnings List */}
              <section
                data-testid="editor-warnings-list"
                style={{
                  padding: "8px",
                  borderRadius: "6px",
                  border: `1px solid ${theme.surface.border}`,
                  display: "flex",
                  flexDirection: "column",
                  gap: "4px",
                }}
              >
                <div style={{ fontWeight: 700, fontSize: "12px" }}>
                  Scene Diagnostics ({validationWarnings.length})
                </div>
                {validationWarnings.length === 0 ? (
                  <div style={{ fontSize: "11px", color: theme.text.secondary }}>
                    No self-loops or duplicate triples detected.
                  </div>
                ) : (
                  validationWarnings.map((issue, idx) => (
                    <div
                      key={`${issue.code}-${issue.entityId ?? idx}`}
                      style={{ fontSize: "11px", color: theme.text.secondary }}
                    >
                      <strong>{issue.code}:</strong> {issue.message}
                    </div>
                  ))
                )}
              </section>
            </div>
          ) : null}

          {subTab === "source" && (
            <div
              data-testid="editor-source-pane"
              style={{ display: "flex", flexDirection: "column", gap: "8px" }}
            >
              <div
                style={{
                  display: "flex",
                  gap: "6px",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <label style={{ flex: 1, fontSize: "11px" }}>
                  Format
                  <select
                    data-testid="source-format-select"
                    aria-label="Source format"
                    value={activeFormat}
                    onChange={(e) =>
                      handleFormatChange(e.target.value as SourceDraftFormat)
                    }
                    style={inputStyle}
                  >
                    <option value="stack-json">stack-json (Lossless Stack)</option>
                    <option value="scene-ir">scene-ir (Scene Document)</option>
                    <option value="turtle">turtle (.ttl RDF/OWL/SHACL)</option>
                  </select>
                </label>
                {currentDraft?.dirty && (
                  <span
                    data-testid="source-dirty-badge"
                    style={{
                      fontSize: "10px",
                      fontWeight: 700,
                      padding: "2px 6px",
                      borderRadius: "4px",
                      background: theme.colors.categorical[1],
                      color: theme.text.inverse,
                      alignSelf: "flex-end",
                    }}
                  >
                    Modified
                  </span>
                )}
              </div>

              {activeFormat === "turtle" && (
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "6px",
                  }}
                >
                  <label
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "6px",
                      fontSize: "11px",
                      cursor: "pointer",
                    }}
                  >
                    <input
                      type="checkbox"
                      data-testid="source-include-ogv-metadata"
                      checked={activeIncludeOgv}
                      onChange={(e) =>
                        handleToggleIncludeOgv(e.target.checked)
                      }
                    />
                    <span>Include OGV tier/graph metadata</span>
                  </label>
                  <div
                    data-testid="turtle-lossiness-banner"
                    role="note"
                    style={{
                      padding: "6px",
                      borderRadius: "4px",
                      border: `1px solid ${theme.colors.categorical[1]}`,
                      fontSize: "11px",
                      color: theme.text.secondary,
                    }}
                  >
                    {activeIncludeOgv
                      ? "OGV Turtle metadata (ogv:tier, ogv:graphId, ogv:nodeKind) is enabled to preserve tier & subgraph placement. Edge metadata, stack module grouping, and non-RDF graph IDs still require stack-json for 100% lossless round-trip."
                      : "Strict RDF/OWL/SHACL Turtle export omits OGV tier/subgraph annotations, module grouping, and edge metadata; re-import infers tiers/graphs heuristically. Use stack-json for lossless edits or enable OGV metadata above."}
                  </div>
                </div>
              )}

              <div
                data-testid="source-budget-meter"
                style={{
                  fontSize: "10px",
                  color: theme.text.secondary,
                  display: "flex",
                  justifyContent: "space-between",
                }}
              >
                <span>
                  {sourceByteLength.toLocaleString()} /{" "}
                  {DEFAULT_INGEST_LIMITS.maxPayloadBytes.toLocaleString()} B
                </span>
                <span>
                  {document.nodes.length}/{DEFAULT_INGEST_LIMITS.maxNodes} nodes ·{" "}
                  {document.edges.length}/{DEFAULT_INGEST_LIMITS.maxEdges} edges
                </span>
              </div>

              <div
                style={{
                  display: "flex",
                  border: `1px solid ${theme.surface.border}`,
                  borderRadius: "4px",
                  background: theme.surface.background,
                  overflow: "hidden",
                }}
              >
                <pre
                  ref={sourceGutterRef}
                  aria-hidden="true"
                  style={{
                    margin: 0,
                    padding: "6px 4px",
                    minWidth: "28px",
                    maxHeight: "220px",
                    overflow: "hidden",
                    textAlign: "right",
                    fontSize: "11px",
                    lineHeight: "16px",
                    fontFamily: "monospace",
                    color: theme.text.secondary,
                    borderRight: `1px solid ${theme.surface.border}`,
                    userSelect: "none",
                  }}
                >
                  {sourceLineNumbers}
                </pre>
                <textarea
                  ref={sourceTextareaRef}
                  data-testid="source-editor-textarea"
                  aria-label="Ontology source text"
                  spellCheck={false}
                  rows={12}
                  value={activeSourceText}
                  onChange={(e) => handleSourceTextChange(e.target.value)}
                  onScroll={() => {
                    if (sourceGutterRef.current && sourceTextareaRef.current) {
                      sourceGutterRef.current.scrollTop =
                        sourceTextareaRef.current.scrollTop;
                    }
                  }}
                  style={{
                    flex: 1,
                    minHeight: "200px",
                    maxHeight: "220px",
                    padding: "6px",
                    border: "none",
                    outline: "none",
                    resize: "vertical",
                    background: "transparent",
                    color: theme.text.primary,
                    fontSize: "11px",
                    lineHeight: "16px",
                    fontFamily: "monospace",
                    whiteSpace: "pre",
                    overflowWrap: "normal",
                    overflowX: "auto",
                  }}
                />
              </div>

              <div style={{ display: "flex", gap: "6px" }}>
                <button
                  type="button"
                  data-testid="source-apply-btn"
                  onClick={handleApplySource}
                  style={{
                    ...buttonStyle,
                    flex: 1,
                    background: theme.colors.categorical[0],
                    color: theme.text.inverse,
                    borderColor: theme.colors.categorical[0],
                  }}
                >
                  Apply to Scene
                </button>
                <button
                  type="button"
                  data-testid="source-revert-btn"
                  onClick={handleRevertSource}
                  style={buttonStyle}
                >
                  Revert
                </button>
              </div>

              <section
                data-testid="source-diagnostics-list"
                style={{
                  padding: "6px",
                  borderRadius: "4px",
                  border: `1px solid ${theme.surface.border}`,
                  display: "flex",
                  flexDirection: "column",
                  gap: "4px",
                }}
              >
                <div style={{ fontWeight: 700, fontSize: "11px" }}>
                  Source Diagnostics ({sourceDiagnostics.length})
                </div>
                {sourceDiagnostics.length === 0 ? (
                  <div style={{ fontSize: "11px", color: theme.text.secondary }}>
                    Syntax &amp; bounds check ready.
                  </div>
                ) : (
                  sourceDiagnostics.map((diag) => (
                    <button
                      key={diag.key}
                      type="button"
                      onClick={() =>
                        handleFocusDiagnostic(diag.label, diag.entityId)
                      }
                      style={{
                        ...buttonStyle,
                        textAlign: "left",
                        fontWeight: 400,
                        fontSize: "11px",
                        padding: "3px 6px",
                      }}
                    >
                      {diag.label}
                    </button>
                  ))
                )}
              </section>
            </div>
          )}
        </div>
      )}
    </WidgetContainer>
  );
}
