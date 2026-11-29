import type { OntologyStackState } from "./stackComposer";

export const DEFAULT_HISTORY_MAX_DEPTH = 100;
export const DEFAULT_COALESCE_WINDOW_MS = 500;

export interface HistoryEntry {
  readonly stack: OntologyStackState;
  readonly label: string;
  readonly timestampMs: number;
  readonly coalesceKey?: string;
  readonly selectedNodeId?: string | null;
}

export interface EditorHistoryState {
  readonly past: readonly HistoryEntry[];
  readonly present: HistoryEntry;
  readonly future: readonly HistoryEntry[];
  readonly maxDepth: number;
}

export interface PushHistoryOptions {
  readonly timestampMs?: number;
  readonly coalesceKey?: string;
  readonly coalesceWindowMs?: number;
  readonly selectedNodeId?: string | null;
}

function clampMaxDepth(maxDepth: number | undefined): number {
  if (typeof maxDepth !== "number" || !Number.isFinite(maxDepth) || maxDepth < 1) {
    return DEFAULT_HISTORY_MAX_DEPTH;
  }
  return Math.floor(maxDepth);
}

/** Creates an initialized bounded undo/redo history anchored on initialStack. */
export function createEditorHistory(
  initialStack: OntologyStackState,
  label = "Initial stack",
  maxDepth = DEFAULT_HISTORY_MAX_DEPTH,
  timestampMs = 0,
  selectedNodeId: string | null = null,
): EditorHistoryState {
  return {
    past: [],
    present: {
      stack: initialStack,
      label,
      timestampMs,
      selectedNodeId,
    },
    future: [],
    maxDepth: clampMaxDepth(maxDepth),
  };
}

/** Pushes a new stack snapshot onto history, coalescing rapid matching text edits within the coalesce window. */
export function pushHistory(
  history: EditorHistoryState,
  nextStack: OntologyStackState,
  label: string,
  options?: PushHistoryOptions,
): EditorHistoryState {
  if (nextStack === history.present.stack) {
    return history;
  }

  const timestampMs = options?.timestampMs ?? Date.now();
  const coalesceKey = options?.coalesceKey;
  const coalesceWindowMs = options?.coalesceWindowMs ?? DEFAULT_COALESCE_WINDOW_MS;
  const elapsed = timestampMs - history.present.timestampMs;

  const canCoalesce =
    Boolean(coalesceKey) &&
    history.present.coalesceKey === coalesceKey &&
    history.past.length > 0 &&
    elapsed >= 0 &&
    elapsed <= coalesceWindowMs;

  const nextPresent: HistoryEntry = {
    stack: nextStack,
    label,
    timestampMs,
    coalesceKey,
    selectedNodeId:
      options?.selectedNodeId !== undefined
        ? options.selectedNodeId
        : history.present.selectedNodeId,
  };

  if (canCoalesce) {
    return {
      ...history,
      present: nextPresent,
      future: [],
    };
  }

  const nextPast = [...history.past, history.present];
  const overflow = nextPast.length - history.maxDepth;
  const boundedPast = overflow > 0 ? nextPast.slice(overflow) : nextPast;

  return {
    ...history,
    past: boundedPast,
    present: nextPresent,
    future: [],
  };
}

/** Steps back one entry in history, moving present onto future. */
export function undoHistory(history: EditorHistoryState): EditorHistoryState {
  if (history.past.length === 0) {
    return history;
  }
  const previous = history.past[history.past.length - 1];
  return {
    ...history,
    past: history.past.slice(0, -1),
    present: { ...previous, coalesceKey: undefined },
    future: [{ ...history.present, coalesceKey: undefined }, ...history.future],
  };
}

/** Steps forward one entry in history, moving the next future entry onto present. */
export function redoHistory(history: EditorHistoryState): EditorHistoryState {
  if (history.future.length === 0) {
    return history;
  }
  const [next, ...restFuture] = history.future;
  return {
    ...history,
    past: [...history.past, { ...history.present, coalesceKey: undefined }],
    present: { ...next, coalesceKey: undefined },
    future: restFuture,
  };
}

/** Clears the active coalesceKey so the next edit creates a distinct undo step. */
export function breakHistoryCoalesce(
  history: EditorHistoryState,
): EditorHistoryState {
  if (history.present.coalesceKey === undefined) {
    return history;
  }
  return {
    ...history,
    present: {
      ...history.present,
      coalesceKey: undefined,
    },
  };
}

/** Returns true when at least one undo step is available. */
export function canUndo(history: EditorHistoryState): boolean {
  return history.past.length > 0;
}

/** Returns true when at least one redo step is available. */
export function canRedo(history: EditorHistoryState): boolean {
  return history.future.length > 0;
}
