import assert from 'node:assert/strict';
import test from 'node:test';
import { fitPhotoCamera, projectPhotoPoint, type PhotoCamera, type PhotoLandmarkMatch, type PhotoPoint3 } from './photoCameraFit.ts';

const landmarks: PhotoPoint3[] = [
  [-0.86, 0.41, 1.57], [0.86, 0.41, 1.57], [-0.91, 0.40, -1.57], [0.91, 0.40, -1.57],
  [-0.61, 0.86, 2.19], [0.63, 0.86, 2.20], [-0.65, 1.34, 0.98], [0.64, 1.34, 0.98],
  [-0.74, 0.97, -2.13], [0.75, 0.97, -2.13], [0.55, 1.49, -0.55], [0.80, 1.07, 0.40],
];

function referenceCamera(yaw: number, pitch: number, aspect: number): PhotoCamera {
  const [sy, cy] = [Math.sin(yaw), Math.cos(yaw)];
  const [sp, cp] = [Math.sin(pitch), Math.cos(pitch)];
  return {
    eye: [4.6 * sy * cp + 0.08, 4.6 * sp + 0.84, 4.6 * cy * cp],
    right: [cy, 0, -sy],
    up: [-sy * sp, cp, -cy * sp],
    forward: [-sy * cp, -sp, -cy * cp],
    focal: 0.76,
    cx: 0.48,
    cy: 0.52,
    aspect,
    medianError: 0,
    inliers: 0,
  };
}

function landmarksIn(camera: PhotoCamera): PhotoLandmarkMatch[] {
  return landmarks.map((world) => {
    const point = projectPhotoPoint(camera, world)!;
    return { world, photo: [point.x, point.y] };
  });
}

test('recovers a perspective view on held-out body points from noisy landmarks with gross mismatches', () => {
  const actual = referenceCamera(0.9, 0.34, 1.36);
  const noisy = landmarksIn(actual).map(({ world, photo: [x, y] }, i): PhotoLandmarkMatch => ({
    world,
    photo: i === 1 || i === 8 ? [x + 0.17, y - 0.12] : [x + Math.sin(i * 3) * 0.002, y + Math.cos(i * 4) * 0.002],
  }));
  const camera = fitPhotoCamera(noisy, actual.aspect, Math.PI / 4);
  assert.ok(camera);
  assert.equal(camera.inliers, 10);
  assert.ok(camera.medianError < 0.004);
  for (const point of [[0.38, 0.92, 1.62], [-0.17, 1.4, -0.42]] as PhotoPoint3[]) {
    const expected = projectPhotoPoint(actual, point)!;
    const fitted = projectPhotoPoint(camera, point)!;
    assert.ok(Math.hypot(expected.x - fitted.x, (expected.y - fitted.y) / actual.aspect) < 0.008);
  }
});

test('aligns a portrait rear view without a view label', () => {
  const actual = referenceCamera(-2.61, 0.40, 0.85);
  const camera = fitPhotoCamera(landmarksIn(actual), actual.aspect);
  assert.ok(camera);
  assert.equal(camera.inliers, landmarks.length);
  assert.ok(camera.medianError < 0.002);
  assert.ok(camera.eye[2] < -1);
});

test('does not fit degenerate or contradictory landmark geometry', () => {
  const camera = referenceCamera(0.78, 0.24, 1.40);
  const valid = landmarksIn(camera);
  assert.equal(fitPhotoCamera(valid.slice(0, 5), camera.aspect), null);
  const flat = valid.map(({ world: [x, y], photo }): PhotoLandmarkMatch => ({ world: [x, y, 0], photo }));
  assert.equal(fitPhotoCamera(flat, camera.aspect), null);
  const wrong = valid.map(({ world }, i): PhotoLandmarkMatch => ({ world, photo: valid[(i * 5 + 2) % valid.length].photo }));
  assert.equal(fitPhotoCamera(wrong, camera.aspect), null);
  assert.equal(projectPhotoPoint(camera, [camera.eye[0] - camera.forward[0], camera.eye[1] - camera.forward[1], camera.eye[2] - camera.forward[2]]), null);
});
