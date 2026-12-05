import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  boxesOverlap2D,
  computeFramingTarget,
  computePartOffsetForWorldTarget,
  computeWorldCenterFromOffset,
  pickClosestMarqueeCandidate,
  toggleAxisConstraint,
} from './viewportFraming.ts';

test('computeFramingTarget centers on bounding box and preserves viewing direction within orbit limits', () => {
  const framed = computeFramingTarget(
    [1.0, 0.0, 2.0],
    [3.0, 2.0, 4.0],
    [10.0, 5.0, 10.0],
    [0.0, 0.0, 0.0],
    42
  );
  assert.deepEqual(framed.target, [2.0, 1.0, 3.0]);
  const dx = framed.cameraPos[0] - framed.target[0];
  const dy = framed.cameraPos[1] - framed.target[1];
  const dz = framed.cameraPos[2] - framed.target[2];
  const dist = Math.hypot(dx, dy, dz);
  assert.ok(dist >= 1.4 && dist <= 18, `Expected clamped orbit distance, got ${dist}`);
  // Viewing ratio x:z should remain 1:1 from [10,5,10] -> [0,0,0]
  assert.ok(Math.abs(dx - dz) < 1e-6);
});

test('computeFramingTarget handles tiny/empty bounds and zero camera offset safely', () => {
  const tiny = computeFramingTarget([0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]);
  const dist = Math.hypot(
    tiny.cameraPos[0] - tiny.target[0],
    tiny.cameraPos[1] - tiny.target[1],
    tiny.cameraPos[2] - tiny.target[2]
  );
  assert.ok(dist >= 1.4 && Number.isFinite(dist));
});

test('pickClosestMarqueeCandidate selects nearest overlapping part in screen rectangle', () => {
  assert.equal(boxesOverlap2D(0, 0, 10, 10, 5, 5, 15, 15), true);
  assert.equal(boxesOverlap2D(0, 0, 10, 10, 12, 12, 20, 20), false);

  const hit = pickClosestMarqueeCandidate(
    [
      { partId: 'far_body', minX: 100, minY: 100, maxX: 300, maxY: 300, depth: 5.5 },
      { partId: 'near_door', minX: 150, minY: 120, maxX: 220, maxY: 200, depth: 2.8 },
      { partId: 'outside_wheel', minX: 400, minY: 400, maxX: 480, maxY: 480, depth: 1.2 },
    ],
    160,
    130,
    240,
    210
  );
  assert.equal(hit, 'near_door');
  assert.equal(pickClosestMarqueeCandidate([], 0, 0, 100, 100), null);
});

test('snap offset helpers and axis constraint toggle behave consistently', () => {
  const baseCubePos: [number, number, number] = [0, 0.8, 0];
  const cursor: [number, number, number] = [1.5, 0.8, -2.25];
  const offset = computePartOffsetForWorldTarget(cursor, baseCubePos);
  assert.deepEqual(offset, [1.5, 0, -2.25]);
  assert.deepEqual(computeWorldCenterFromOffset(baseCubePos, offset), cursor);

  assert.equal(toggleAxisConstraint('all', 'x'), 'x');
  assert.equal(toggleAxisConstraint('x', 'x'), 'all');
  assert.equal(toggleAxisConstraint('x', 'z'), 'z');
});
