import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { createElsExtraOverlay, findVisibleElsExtra, placeElsExtraLabels, ELS_EXTRA_LABEL_HEIGHT } from './elsExtraOverlay.ts';
import { withoutPhotoHelpers } from './photoStudio.ts';

test('picking resolves the nearest exact extra through its glass and respects opaque or hidden meshes', () => {
  const ray = new THREE.Raycaster(new THREE.Vector3(0, 0, 5), new THREE.Vector3(0, 0, -1));
  const geometry = new THREE.PlaneGeometry();
  const root = new THREE.Group();
  const part = (bone: string, z: number, material = new THREE.MeshBasicMaterial()) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.userData.boneName = bone;
    mesh.userData.isImportedVehicleMesh = true;
    mesh.position.z = z;
    root.add(mesh);
    return mesh;
  };
  const front = part('EXTRA_11', 0);
  const rear = part('extra_1', -1);
  const glass = part('siren_glass', 1, new THREE.MeshBasicMaterial({ transparent: true }));
  root.updateMatrixWorld(true);
  const bones = new Map([['extra_1', 'extra_1'], ['extra_11', 'extra_11']]);
  const pick = () => findVisibleElsExtra(ray.intersectObjects([rear, front, glass], false), bones);
  assert.equal(pick(), 'extra_11');
  front.visible = false;
  assert.equal(pick(), 'extra_1');
  glass.material.transparent = false;
  assert.equal(pick(), undefined);
  glass.material.transparent = true;
  front.visible = true;
  front.userData.isImportedVehicleMesh = false;
  assert.equal(pick(), undefined);
});

test('highlights only exact imported extra bones, follows parent transforms and leaves original geometry intact', () => {
  const scene = new THREE.Scene(), rootGroup = new THREE.Group();
  scene.add(rootGroup);
  const makePart = (bone: string, imported = true) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
    mesh.userData.boneName = bone;
    mesh.userData.isImportedVehicleMesh = imported;
    rootGroup.add(mesh);
    return mesh;
  };
  const first = makePart('Extra_1'), second = makePart('extra_1');
  const other = makePart('extra_11'), previewOnly = makePart('extra_1', false);
  const nodes = { partMeshes: new Map([['a', [first, second]], ['b', [other, previewOnly]]]) };
  const overlay = createElsExtraOverlay();
  scene.add(overlay.group);
  const camera = new THREE.PerspectiveCamera(42, 4 / 3, 0.1, 150);
  camera.position.z = 8;
  const targets = [{ bone: 'extra_1', targetSiren: 2 }];

  assert.equal(overlay.update(nodes, targets, camera, 400, 300).length, 1);
  assert.deepEqual(overlay.group.children.map(mesh => (mesh as THREE.Mesh).geometry), [first.geometry, second.geometry]);
  const highlight = overlay.group.children[0] as THREE.Mesh;
  const sourceMaterial = first.material;
  assert.notEqual(highlight.material, sourceMaterial);
  assert.ok(!rootGroup.children.includes(highlight));
  rootGroup.position.x = 1;
  const [placement] = overlay.update(nodes, targets, camera, 400, 300);
  assert.ok(placement.x > 200);
  assert.ok(highlight.matrix.equals(first.matrixWorld));
  withoutPhotoHelpers(scene, [], () => assert.equal(overlay.group.visible, false));
  assert.equal(overlay.group.visible, true);

  rootGroup.visible = false;
  assert.deepEqual(overlay.update(nodes, targets, camera, 400, 300), []);
  assert.ok(overlay.group.children.every(mesh => !mesh.visible));
  assert.deepEqual(overlay.update(nodes, null, camera, 400, 300), []);
  assert.equal(overlay.group.children.length, 0);
  let originalDisposed = false;
  first.geometry.addEventListener('dispose', () => { originalDisposed = true; });
  overlay.dispose();
  assert.equal(overlay.group.parent, null);
  assert.equal(first.material, sourceMaterial);
  assert.equal(originalDisposed, false);
});

test('number labels for adjacent LEDs stay within the viewport and do not overlap', () => {
  const anchors = ['extra_8', 'extra_11', 'extra_12'].map(bone => ({ bone, x: 9, y: 7 }));
  const labels = placeElsExtraLabels(anchors, 220, 100);
  assert.equal(labels.length, 3);
  assert.ok(labels.every(label => label.left >= 0 && label.top >= 0 && label.top + ELS_EXTRA_LABEL_HEIGHT <= 100));
  for (const [i, label] of labels.entries()) {
    for (const other of labels.slice(i + 1)) assert.ok(Math.abs(label.top - other.top) > ELS_EXTRA_LABEL_HEIGHT);
  }
  const roofLabels = placeElsExtraLabels(anchors.map(anchor => ({ ...anchor, y: 120 })), 220, 220);
  assert.equal(roofLabels.length, 3);
  assert.ok(roofLabels.every(label => label.top + ELS_EXTRA_LABEL_HEIGHT < label.y));
});
