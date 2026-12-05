import type { VehiclePartSpec } from './rageFormats.ts';
import type { ParsedYftPartGeometry } from './yftMeshParser.ts';

export interface SceneSnapshot {
  label: string;
  parts: VehiclePartSpec[];
  customPartGeometries: Map<string, ParsedYftPartGeometry>;
  selectedPartId: string;
  cursorPosition: [number, number, number];
}

export interface SceneHistoryState {
  entries: SceneSnapshot[];
  index: number;
  maxEntries: number;
}

export function createEmptySceneHistory(maxEntries = 25): SceneHistoryState {
  return { entries: [], index: -1, maxEntries };
}

export function cloneSceneSnapshot(snapshot: SceneSnapshot): SceneSnapshot {
  return {
    label: snapshot.label,
    parts: snapshot.parts.map((p) => ({
      ...p,
      positionOffset: [...p.positionOffset] as [number, number, number],
      rotationOffset: [...p.rotationOffset] as [number, number, number],
      scaleMultiplier: [...p.scaleMultiplier] as [number, number, number],
      explodeVector: [...p.explodeVector] as [number, number, number],
    })),
    // ParsedYftPartGeometry buffers are replaced rather than mutated in place, so Map entry sharing is safe.
    customPartGeometries: new Map(snapshot.customPartGeometries),
    selectedPartId: snapshot.selectedPartId,
    cursorPosition: [...snapshot.cursorPosition] as [number, number, number],
  };
}

/**
 * Records a new scene modeling snapshot, truncating any redo branch beyond the current index.
 * When the stack is empty, pass `initialBeforeEdit` so the very first edit can be undone cleanly.
 */
export function recordSceneEdit(
  history: SceneHistoryState,
  beforeEdit: SceneSnapshot,
  afterEdit: SceneSnapshot
): SceneHistoryState {
  const baseEntries =
    history.entries.length === 0
      ? [cloneSceneSnapshot({ ...beforeEdit, label: 'Initial State' })]
      : history.entries.slice(0, history.index + 1);
  const nextEntries = [...baseEntries, cloneSceneSnapshot(afterEdit)];
  const overflow = Math.max(0, nextEntries.length - history.maxEntries);
  const trimmed = overflow > 0 ? nextEntries.slice(overflow) : nextEntries;
  return {
    entries: trimmed,
    index: trimmed.length - 1,
    maxEntries: history.maxEntries,
  };
}

/**
 * Replaces the active snapshot in place (used by Adjust Last Operation slider scrubbing).
 */
export function replaceActiveSceneSnapshot(
  history: SceneHistoryState,
  updated: SceneSnapshot
): SceneHistoryState {
  if (history.index < 0 || history.index >= history.entries.length) return history;
  const nextEntries = history.entries.slice();
  nextEntries[history.index] = cloneSceneSnapshot(updated);
  return { ...history, entries: nextEntries };
}

export function canUndoScene(history: SceneHistoryState): boolean {
  return history.index > 0;
}

export function canRedoScene(history: SceneHistoryState): boolean {
  return history.index >= 0 && history.index < history.entries.length - 1;
}

export function stepSceneUndo(history: SceneHistoryState): {
  history: SceneHistoryState;
  snapshot: SceneSnapshot | null;
  undoneLabel: string | null;
} {
  if (!canUndoScene(history)) {
    return { history, snapshot: null, undoneLabel: null };
  }
  const undoneLabel = history.entries[history.index]?.label || null;
  const nextIndex = history.index - 1;
  return {
    history: { ...history, index: nextIndex },
    snapshot: cloneSceneSnapshot(history.entries[nextIndex]),
    undoneLabel,
  };
}

export function stepSceneRedo(history: SceneHistoryState): {
  history: SceneHistoryState;
  snapshot: SceneSnapshot | null;
  redoneLabel: string | null;
} {
  if (!canRedoScene(history)) {
    return { history, snapshot: null, redoneLabel: null };
  }
  const nextIndex = history.index + 1;
  const redoneLabel = history.entries[nextIndex]?.label || null;
  return {
    history: { ...history, index: nextIndex },
    snapshot: cloneSceneSnapshot(history.entries[nextIndex]),
    redoneLabel,
  };
}
