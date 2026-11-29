import { describe, expect, it } from "vitest";
import {
  breakHistoryCoalesce,
  buildDefaultOntologyStack,
  canRedo,
  canUndo,
  createEditorHistory,
  createNode,
  pushHistory,
  redoHistory,
  undoHistory,
  updateNode,
} from "../../src/index";

describe("editorHistory: bounded immutable snapshots & coalescing", () => {
  it("pushes, undoes, redoes, and clears future on new committed edits", () => {
    const s0 = buildDefaultOntologyStack();
    let history = createEditorHistory(s0, "Initial stack", 100, 1000);
    expect(canUndo(history)).toBe(false);
    expect(canRedo(history)).toBe(false);

    const r1 = createNode(s0, {
      tier: 4,
      graphId: "hotel-ops",
      id: "Room_207",
      label: "Room 207",
    });
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;

    history = pushHistory(history, r1.stack, "Create Room 207", {
      timestampMs: 1100,
      selectedNodeId: "Room_207",
    });
    expect(canUndo(history)).toBe(true);
    expect(canRedo(history)).toBe(false);
    expect(history.present.stack).toBe(r1.stack);

    const r2 = updateNode(r1.stack, "Room_207", { label: "Room 207 Suite" });
    expect(r2.ok).toBe(true);
    if (!r2.ok) return;
    history = pushHistory(history, r2.stack, "Rename Room 207", {
      timestampMs: 2000,
    });
    expect(history.past).toHaveLength(2);

    history = undoHistory(history);
    expect(history.present.stack).toBe(r1.stack);
    expect(canRedo(history)).toBe(true);

    history = undoHistory(history);
    expect(history.present.stack).toBe(s0);
    expect(canUndo(history)).toBe(false);

    history = redoHistory(history);
    expect(history.present.stack).toBe(r1.stack);

    // Branching new edit discards remaining future
    const r3 = updateNode(r1.stack, "Room_207", { label: "Room 207 Branch" });
    expect(r3.ok).toBe(true);
    if (!r3.ok) return;
    history = pushHistory(history, r3.stack, "Branch edit", { timestampMs: 3000 });
    expect(canRedo(history)).toBe(false);
    expect(history.future).toHaveLength(0);
  });

  it("coalesces rapid matching keystrokes within 500 ms and respects coalesce breaks", () => {
    const s0 = buildDefaultOntologyStack();
    let history = createEditorHistory(s0, "Initial", 100, 1000);

    const r1 = updateNode(s0, "Room_204", { label: "R" });
    const r2 = updateNode(r1.ok ? r1.stack : s0, "Room_204", { label: "Ro" });
    const r3 = updateNode(r2.ok ? r2.stack : s0, "Room_204", { label: "Room" });
    const r4 = updateNode(r3.ok ? r3.stack : s0, "Room_204", { label: "Room X" });
    if (!r1.ok || !r2.ok || !r3.ok || !r4.ok) return;

    history = pushHistory(history, r1.stack, "Rename", {
      timestampMs: 1100,
      coalesceKey: "node:Room_204:label",
    });
    history = pushHistory(history, r2.stack, "Rename", {
      timestampMs: 1250,
      coalesceKey: "node:Room_204:label",
    });
    history = pushHistory(history, r3.stack, "Rename", {
      timestampMs: 1450,
      coalesceKey: "node:Room_204:label",
    });

    // All three rapid edits collapsed into 1 undo step
    expect(history.past).toHaveLength(1);
    expect(history.present.stack).toBe(r3.stack);

    // Breaking coalesce or exceeding 500 ms starts a new undo entry
    history = breakHistoryCoalesce(history);
    history = pushHistory(history, r4.stack, "Rename again", {
      timestampMs: 1600,
      coalesceKey: "node:Room_204:label",
    });
    expect(history.past).toHaveLength(2);
  });

  it("caps past history depth at maxDepth (default 100)", () => {
    const s0 = buildDefaultOntologyStack();
    let history = createEditorHistory(s0, "Initial");
    let current = s0;

    for (let i = 0; i < 120; i += 1) {
      const res = updateNode(current, "Room_204", { label: `Room ${i}` });
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      current = res.stack;
      history = pushHistory(history, current, `Step ${i}`, {
        timestampMs: 2000 + i * 1000,
      });
    }

    expect(history.past).toHaveLength(100);
    expect(history.present.label).toBe("Step 119");
    expect(history.past[0]?.label).toBe("Step 19");
  });
});
