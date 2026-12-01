import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ThemeProvider, darkTheme } from "lumagrid";
import { buildHospitalitySampleDocument } from "../../src/ingest/hospitalitySample";
import { saveStackToJson } from "../../src/ingest/stackIo";
import { previewDeleteNodeImpact } from "../../src/model/editorCommands";
import { createKnowledgeGraph } from "../../src/model/stackComposer";
import { EditorPanel } from "../../src/ui/EditorPanel";
import { NodeInspectorPanel } from "../../src/ui/NodeInspectorPanel";
import {
  createInitialVisualizerState,
  handleVisualizerKeyDown,
  visualizerReducer,
  type EditorSourceDraft,
} from "../../src/ui/useVisualizerStore";

describe("Editor UI & Click-to-Link integration", () => {
  it("gates Tier 1-2 edits until unlocked and renders XSS payloads safely", () => {
    const doc = buildHospitalitySampleDocument();
    let state = createInitialVisualizerState(doc);

    // Selecting Tier 1 node with unlockUpperTiers=false renders lock notice
    state = visualizerReducer(state, {
      type: "SELECT_NODE",
      nodeId: "bfo:MaterialEntity",
    });
    const lockedHtml = renderToStaticMarkup(
      <ThemeProvider theme={darkTheme}>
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
    expect(lockedHtml).toContain('data-testid="upper-tier-locked-notice"');
    expect(lockedHtml).toContain("Unlock Upper Tiers (T1–T2)");

    // Attempting upper-tier op while locked returns errorMessage without mutating stack
    const prevStack = state.stack;
    state = visualizerReducer(state, {
      type: "APPLY_EDITOR_OP",
      op: {
        type: "update-node",
        nodeId: "bfo:MaterialEntity",
        patch: { label: "Blocked" },
      },
      label: "Try rename T1",
    });
    expect(state.stack).toBe(prevStack);
    expect(state.errorMessage).toContain("locked");

    // Unlocking upper tiers removes lock notice and allows T1 edit
    state = visualizerReducer(state, { type: "TOGGLE_UNLOCK_UPPER_TIERS" });
    expect(state.unlockUpperTiers).toBe(true);
    const unlockedHtml = renderToStaticMarkup(
      <ThemeProvider theme={darkTheme}>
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
    expect(unlockedHtml).not.toContain('data-testid="upper-tier-locked-notice"');

    // XSS payload in node label/property renders escaped in EditorPanel
    state = visualizerReducer(state, {
      type: "APPLY_EDITOR_OP",
      op: {
        type: "create-node",
        input: {
          tier: 4,
          graphId: "hotel-ops",
          id: "xss-edit-node",
          label: "<script>alert(2)</script>",
          properties: { payload: "<img src=x onerror=alert(2)>" },
        },
      },
      label: "Create XSS node",
    });
    const xssHtml = renderToStaticMarkup(
      <ThemeProvider theme={darkTheme}>
        <EditorPanel
          stack={state.stack}
          document={state.document}
          selectedNodeId="xss-edit-node"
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
    expect(xssHtml).not.toContain("<script>");
    expect(xssHtml).toContain("&lt;script&gt;alert(2)&lt;/script&gt;");
  });

  it("supports Click-to-Link viewport flow, delete impact preview, and inspector Edit button", () => {
    const doc = buildHospitalitySampleDocument();
    let state = createInitialVisualizerState(doc);

    state = visualizerReducer(state, { type: "SELECT_NODE", nodeId: "Room_204" });
    state = visualizerReducer(state, {
      type: "START_LINK_PICK",
      sourceNodeId: "Room_204",
      predicate: "hosp:linkedTo",
    });
    expect(state.editorMode).toBe("pick-link-target");
    expect(state.linkOriginNodeId).toBe("Room_204");

    // Viewport click completes link instead of switching selection
    state = visualizerReducer(state, {
      type: "VIEWPORT_CLICK_NODE",
      nodeId: "Room_206",
    });
    expect(state.editorMode).toBe("select");
    expect(state.linkOriginNodeId).toBeNull();
    expect(state.selectedNodeId).toBe("Room_204");
    expect(
      state.document.edges.some(
        (e) =>
          e.source === "Room_204" &&
          e.target === "Room_206" &&
          e.predicate === "hosp:linkedTo",
      ),
    ).toBe(true);

    // Undo removes the picked edge cleanly
    state = visualizerReducer(state, { type: "UNDO" });
    expect(
      state.document.edges.some(
        (e) =>
          e.source === "Room_204" &&
          e.target === "Room_206" &&
          e.predicate === "hosp:linkedTo",
      ),
    ).toBe(false);

    // Preview delete impact for Room_204 includes incident edges
    const impact = previewDeleteNodeImpact(state.stack, "Room_204");
    expect(impact?.incidentEdges.length).toBeGreaterThan(0);

    // NodeInspectorPanel renders Edit button when onEditNode is supplied
    const inspectorHtml = renderToStaticMarkup(
      <ThemeProvider theme={darkTheme}>
        <NodeInspectorPanel
          document={state.document}
          selectedNodeId="Room_204"
          onSelectNode={() => {}}
          onEditNode={() => {}}
        />
      </ThemeProvider>,
    );
    expect(inspectorHtml).toContain('data-testid="inspector-edit-node"');
  });

  it("renders inline Source tab (stack-json & turtle lossiness banner) and preserves in-memory draft across WebGL loss and Undo/Redo", () => {
    const doc = buildHospitalitySampleDocument();
    let state = createInitialVisualizerState(doc);

    const noopProps = {
      onApplyOp: () => {},
      onUndo: () => {},
      onRedo: () => {},
      onBreakCoalesce: () => {},
      onToggleUnlockUpperTiers: () => {},
      onStartLinkPick: () => {},
      onCancelLinkPick: () => {},
      onSetLinkPredicateDraft: () => {},
      onUpdateSourceDraft: () => {},
      onCommitSourceDraft: () => {},
      onDiscardSourceDraft: () => {},
      onSelectNode: () => {},
      onError: () => {},
    };

    // Render stack-json Source sub-tab
    const jsonSourceHtml = renderToStaticMarkup(
      <ThemeProvider theme={darkTheme}>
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
          initialSubTab="source"
          {...noopProps}
        />
      </ThemeProvider>,
    );
    expect(jsonSourceHtml).toContain('data-testid="source-format-select"');
    expect(jsonSourceHtml).toContain('data-testid="source-editor-textarea"');
    expect(jsonSourceHtml).toContain('data-testid="source-budget-meter"');
    expect(jsonSourceHtml).toContain('data-testid="source-apply-btn"');
    expect(jsonSourceHtml).toContain('data-testid="source-revert-btn"');
    expect(jsonSourceHtml).toContain('data-testid="source-diagnostics-list"');
    expect(jsonSourceHtml).not.toContain('data-testid="turtle-lossiness-banner"');

    // Render turtle draft (strict) & with includeOgvMetadata=true
    const strictTurtleDraft: EditorSourceDraft = {
      format: "turtle",
      sourceText: "@prefix hosp: <https://example.org/hosp/> .\n",
      dirty: true,
      issues: [],
      parseError: null,
      includeOgvMetadata: false,
    };
    const strictTurtleHtml = renderToStaticMarkup(
      <ThemeProvider theme={darkTheme}>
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
          editorDraft={strictTurtleDraft}
          initialSubTab="source"
          {...noopProps}
        />
      </ThemeProvider>,
    );
    expect(strictTurtleHtml).toContain('data-testid="source-include-ogv-metadata"');
    expect(strictTurtleHtml).toContain('data-testid="turtle-lossiness-banner"');
    expect(strictTurtleHtml).toContain('data-testid="source-dirty-badge"');
    expect(strictTurtleHtml).toContain("Strict RDF/OWL/SHACL Turtle export");

    const ogvTurtleHtml = renderToStaticMarkup(
      <ThemeProvider theme={darkTheme}>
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
          editorDraft={{ ...strictTurtleDraft, includeOgvMetadata: true }}
          initialSubTab="source"
          {...noopProps}
        />
      </ThemeProvider>,
    );
    expect(ogvTurtleHtml).toContain("OGV Turtle metadata (ogv:tier, ogv:graphId, ogv:nodeKind) is enabled");

    // In-memory draft survives SET_CONTEXT_LOST(true)
    state = visualizerReducer(state, {
      type: "UPDATE_SOURCE_DRAFT",
      draft: strictTurtleDraft,
    });
    state = visualizerReducer(state, { type: "SET_CONTEXT_LOST", contextLost: true });
    expect(state.contextLost).toBe(true);
    expect(state.editorDraft?.sourceText).toBe(strictTurtleDraft.sourceText);
    expect(state.editorDraft?.dirty).toBe(true);

    // COMMIT_SOURCE_DRAFT updates stack + history and Undo restores previous stack cleanly
    const origNodeCount = state.document.nodes.length;
    const mutated = createKnowledgeGraph(state.stack, {
      id: "source-commit-kg",
      label: "Source Committed KG",
    });
    expect(mutated.ok).toBe(true);
    if (!mutated.ok) return;

    state = visualizerReducer(state, {
      type: "COMMIT_SOURCE_DRAFT",
      stack: mutated.stack,
      format: "stack-json",
      includeOgvMetadata: false,
    });
    expect(state.editorDraft?.dirty).toBe(false);
    expect(state.editorDraft?.sourceText).toBe(saveStackToJson(mutated.stack));
    expect(state.document.graphs.some((g) => g.id === "source-commit-kg")).toBe(true);

    state = visualizerReducer(state, { type: "UNDO" });
    expect(state.document.nodes.length).toBe(origNodeCount);
    expect(state.document.graphs.some((g) => g.id === "source-commit-kg")).toBe(false);
    // Clean draft is cleared after external stack mutation / Undo so live state is shown
    expect(state.editorDraft).toBeNull();

    state = visualizerReducer(state, {
      type: "UPDATE_SOURCE_DRAFT",
      draft: strictTurtleDraft,
    });
    state = visualizerReducer(state, { type: "DISCARD_SOURCE_DRAFT" });
    expect(state.editorDraft).toBeNull();
  });

  it("supports move-xz mode toggle, COMMIT_NODE_OFFSET with Undo/Redo, RESET_NODE_OFFSETS, and Escape exit", () => {
    const doc = buildHospitalitySampleDocument();
    let state = createInitialVisualizerState(doc);

    state = visualizerReducer(state, { type: "SET_EDITOR_MODE", mode: "move-xz" });
    expect(state.editorMode).toBe("move-xz");

    state = visualizerReducer(state, {
      type: "COMMIT_NODE_OFFSET",
      nodeId: "Room_204",
      dx: 35,
      dz: -20,
    });
    // Preserves move-xz across consecutive drags and records manualOffsets in stack
    expect(state.editorMode).toBe("move-xz");
    expect(state.stack.manualOffsets).toEqual({ Room_204: { dx: 35, dz: -20 } });

    const htmlWithOffset = renderToStaticMarkup(
      <ThemeProvider theme={darkTheme}>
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
          onApplyOp={() => {}}
          onUndo={() => {}}
          onRedo={() => {}}
          onBreakCoalesce={() => {}}
          onToggleUnlockUpperTiers={() => {}}
          onStartLinkPick={() => {}}
          onCancelLinkPick={() => {}}
          onSetLinkPredicateDraft={() => {}}
          onSetEditorMode={() => {}}
          onResetNodeOffsets={() => {}}
          onSelectNode={() => {}}
          onError={() => {}}
        />
      </ThemeProvider>,
    );
    expect(htmlWithOffset).toContain('data-testid="editor-toggle-move-xz"');
    expect(htmlWithOffset).toContain('data-testid="reset-node-offsets-btn"');

    // Escape exits move-xz before deselecting
    state = visualizerReducer(state, { type: "SELECT_NODE", nodeId: "Room_204" });
    const dispatched: Parameters<typeof visualizerReducer>[1][] = [];
    const handledEsc = handleVisualizerKeyDown(
      { key: "Escape" },
      (action) => dispatched.push(action),
      null,
      { editorMode: state.editorMode },
    );
    expect(handledEsc).toBe(true);
    expect(dispatched).toEqual([{ type: "SET_EDITOR_MODE", mode: "select" }]);

    // Undo / Redo on committed offset
    state = visualizerReducer(state, { type: "UNDO" });
    expect(state.stack.manualOffsets).toBeUndefined();
    state = visualizerReducer(state, { type: "REDO" });
    expect(state.stack.manualOffsets).toEqual({ Room_204: { dx: 35, dz: -20 } });

    // RESET_NODE_OFFSETS clears offset cleanly
    state = visualizerReducer(state, { type: "RESET_NODE_OFFSETS" });
    expect(state.stack.manualOffsets).toBeUndefined();
  });
});
