import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ThemeProvider, darkTheme } from "lumagrid";
import { buildHospitalitySampleDocument } from "../../src/ingest/hospitalitySample";
import { previewDeleteNodeImpact } from "../../src/model/editorCommands";
import { EditorPanel } from "../../src/ui/EditorPanel";
import { NodeInspectorPanel } from "../../src/ui/NodeInspectorPanel";
import {
  createInitialVisualizerState,
  visualizerReducer,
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
});
