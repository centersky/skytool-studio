import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createInitialParts } from './vehiclePresets.ts';
import {
  canRedoScene,
  canUndoScene,
  createEmptySceneHistory,
  recordSceneEdit,
  replaceActiveSceneSnapshot,
  stepSceneRedo,
  stepSceneUndo,
  type SceneSnapshot,
} from './sceneHistory.ts';

function makeSnap(label: string, offsetX: number, selectedPartId = 'Cube'): SceneSnapshot {
  const parts = createInitialParts();
  parts[0].positionOffset = [offsetX, 0, 0];
  return {
    label,
    parts,
    customPartGeometries: new Map(),
    selectedPartId,
    cursorPosition: [0, 0, 0],
  };
}

test('sceneHistory records initial baseline, steps undo/redo, and truncates redo branch on new edit', () => {
  let history = createEmptySceneHistory(5);
  assert.equal(canUndoScene(history), false);
  assert.equal(canRedoScene(history), false);

  const initial = makeSnap('Initial', 0);
  const move1 = makeSnap('Move X +1', 1);
  const move2 = makeSnap('Move X +2', 2);

  history = recordSceneEdit(history, initial, move1);
  assert.equal(history.entries.length, 2);
  assert.equal(canUndoScene(history), true);
  assert.equal(canRedoScene(history), false);

  history = recordSceneEdit(history, move1, move2);
  assert.equal(history.entries.length, 3);

  const undone = stepSceneUndo(history);
  assert.equal(undone.undoneLabel, 'Move X +2');
  assert.equal(undone.snapshot?.parts[0].positionOffset[0], 1);
  assert.equal(canRedoScene(undone.history), true);

  // Branch with a new edit after undo: Move X +2 should be discarded.
  const move3 = makeSnap('Move X +5', 5);
  const branched = recordSceneEdit(undone.history, move1, move3);
  assert.equal(branched.entries.length, 3);
  assert.equal(canRedoScene(branched), false);
  assert.equal(branched.entries[2].parts[0].positionOffset[0], 5);

  const backToInit = stepSceneUndo(stepSceneUndo(branched).history);
  assert.equal(backToInit.snapshot?.parts[0].positionOffset[0], 0);
  assert.equal(canUndoScene(backToInit.history), false);

  const redone = stepSceneRedo(backToInit.history);
  assert.equal(redone.redoneLabel, 'Move X +1');
  assert.equal(redone.snapshot?.parts[0].positionOffset[0], 1);
});

test('sceneHistory replaceActiveSceneSnapshot updates current entry without growing stack and respects maxEntries', () => {
  let history = createEmptySceneHistory(3);
  const s0 = makeSnap('Init', 0);
  const s1 = makeSnap('Extrude 0.04', 1);
  const s1Adjusted = makeSnap('Extrude 0.12', 1.5);
  history = recordSceneEdit(history, s0, s1);
  history = replaceActiveSceneSnapshot(history, s1Adjusted);
  assert.equal(history.entries.length, 2);
  assert.equal(history.entries[1].parts[0].positionOffset[0], 1.5);

  history = recordSceneEdit(history, s1Adjusted, makeSnap('Op 2', 2));
  history = recordSceneEdit(history, makeSnap('Op 2', 2), makeSnap('Op 3', 3));
  assert.equal(history.entries.length, 3);
  assert.equal(history.entries[0].label, 'Extrude 0.12');
});
