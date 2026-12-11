import test from 'node:test';
import assert from 'node:assert/strict';
import {
  IDENTITY_AFFINE,
  computeScaledVertexPosition,
  computeSirenBonePatch,
  detectTransformationsSpace,
  invertAffineMat34,
  multiplyAffineMat34,
  simulateRageSirenVertex,
  transformPoint,
  vertexToWorldSpace,
  type AffineMat34,
  type Vec3,
} from './sirenBoneTransform.ts';

function assertVec3Close(actual: Vec3, expected: Vec3, eps = 1e-4, label = ''): void {
  const err = Math.hypot(actual[0] - expected[0], actual[1] - expected[1], actual[2] - expected[2]);
  assert.ok(
    err <= eps,
    `${label} expected [${expected.map(n => n.toFixed(5)).join(', ')}], got [${actual.map(n => n.toFixed(5)).join(', ')}] (err=${err})`
  );
}

function writeMat34(view: DataView, offset: number, m: AffineMat34): void {
  view.setFloat32(offset + 0, m.r[0], true);
  view.setFloat32(offset + 4, m.r[1], true);
  view.setFloat32(offset + 8, m.r[2], true);
  view.setFloat32(offset + 16, m.r[3], true);
  view.setFloat32(offset + 20, m.r[4], true);
  view.setFloat32(offset + 24, m.r[5], true);
  view.setFloat32(offset + 32, m.r[6], true);
  view.setFloat32(offset + 36, m.r[7], true);
  view.setFloat32(offset + 40, m.r[8], true);
  view.setFloat32(offset + 48, m.t[0], true);
  view.setFloat32(offset + 52, m.t[1], true);
  view.setFloat32(offset + 56, m.t[2], true);
  view.setFloat32(offset + 60, 1, true);
}

test('rigid unskinned DrawableModel with bone at origin re-centers vertices to (0,0,0) so GTA V renders exact roof position (never 2*C or 100*C)', () => {
  // Exact VW Crafter rear lightbar / STOP sign scenario: rigid extra_1 with bone at (0,0,0) and local verts at roof/rear.
  const scaleFactor = 100;
  const origVerts: Vec3[] = [
    [-0.45, -2.6, 2.35],
    [0.45, -2.6, 2.35],
    [-0.45, -2.5, 2.55],
    [0.45, -2.5, 2.55],
  ];
  const centroidWorld: Vec3 = [0, -2.55, 2.45];

  const patch = computeSirenBonePatch({
    parentWorldBind: IDENTITY_AFFINE,
    parentInvWorldBind: IDENTITY_AFFINE,
    boneInvWorldBind: IDENTITY_AFFINE,
    centroidWorld,
    transformationsSpace: 'local',
  });
  assertVec3Close(patch.crBoneTranslation, centroidWorld, 1e-6, 'crBoneData.Translation');
  assertVec3Close(patch.transformationsTranslation, centroidWorld, 1e-6, 'Transformations');
  assertVec3Close(patch.invTransformationsTranslation, [0, 2.55, -2.45], 1e-6, 'TransformationsInverted');

  const patchedInv: AffineMat34 = { r: [...IDENTITY_AFFINE.r], t: patch.invTransformationsTranslation };

  for (const v of origVerts) {
    const patchedV = computeScaledVertexPosition({
      vertex: v,
      isSkinned: false,
      centroidWorld,
      boneWorldBind: IDENTITY_AFFINE,
      boneInvWorldBind: IDENTITY_AFFINE,
      scaleFactor,
    });
    // Rigid vertices MUST be centered near (0, 0, 0), NOT near centroidWorld!
    assert.ok(Math.hypot(patchedV[0], patchedV[1], patchedV[2]) < 0.01, `Rigid vertex not re-centered near origin: ${patchedV}`);

    // GTA V when siren is ON (scale = 100): MUST land at exact original world position!
    const renderedOn = simulateRageSirenVertex({
      patchedVertex: patchedV,
      isSkinned: false,
      parentWorld: IDENTITY_AFFINE,
      boneLocalRotation: IDENTITY_AFFINE.r,
      boneLocalTranslation: patch.crBoneTranslation,
      patchedInvWorldBind: patchedInv,
      sirenScale: scaleFactor,
    });
    assertVec3Close(renderedOn, v, 1e-4, 'Rigid ON world pos');

    // GTA V when siren is OFF (scale = 1): MUST stay tiny and hidden inside lightbar at centroidWorld!
    const renderedOff = simulateRageSirenVertex({
      patchedVertex: patchedV,
      isSkinned: false,
      parentWorld: IDENTITY_AFFINE,
      boneLocalRotation: IDENTITY_AFFINE.r,
      boneLocalTranslation: patch.crBoneTranslation,
      patchedInvWorldBind: patchedInv,
      sirenScale: 1,
    });
    const distFromCenter = Math.hypot(
      renderedOff[0] - centroidWorld[0],
      renderedOff[1] - centroidWorld[1],
      renderedOff[2] - centroidWorld[2]
    );
    assert.ok(distFromCenter < 0.01, `Rigid OFF vertex drifted away from centroid: dist=${distFromCenter}`);
  }
});

test('rigid unskinned DrawableModel with non-zero bone offset, rotation, and translated/rotated parent has zero drift', () => {
  const scaleFactor = 100;
  // Parent "lightbar" rotated 90 deg around Z and sitting on roof at (0, -0.5, 2.3)
  const parentWorld: AffineMat34 = {
    r: [0, 1, 0, -1, 0, 0, 0, 0, 1],
    t: [0, -0.5, 2.3],
  };
  const parentInv = invertAffineMat34(parentWorld)!;
  // Child bone extra_1 rotated around X and offset locally by (0.2, 0.3, 0.1)
  const boneLocalRot: AffineMat34['r'] = [1, 0, 0, 0, 0.8, 0.6, 0, -0.6, 0.8];
  const boneLocalOrig: AffineMat34 = { r: boneLocalRot, t: [0.2, 0.3, 0.1] };
  const boneWorldOrig = multiplyAffineMat34(boneLocalOrig, parentWorld);
  const boneInvOrig = invertAffineMat34(boneWorldOrig)!;

  const localVerts: Vec3[] = [
    [0.1, -0.2, 0.05],
    [0.5, -0.2, 0.05],
    [0.1, 0.2, 0.25],
    [0.5, 0.2, 0.25],
  ];
  const origWorldVerts = localVerts.map(v => vertexToWorldSpace(v, false, boneWorldOrig));
  const centroidWorld: Vec3 = [
    (Math.min(...origWorldVerts.map(p => p[0])) + Math.max(...origWorldVerts.map(p => p[0]))) * 0.5,
    (Math.min(...origWorldVerts.map(p => p[1])) + Math.max(...origWorldVerts.map(p => p[1]))) * 0.5,
    (Math.min(...origWorldVerts.map(p => p[2])) + Math.max(...origWorldVerts.map(p => p[2]))) * 0.5,
  ];

  const patch = computeSirenBonePatch({
    parentWorldBind: parentWorld,
    parentInvWorldBind: parentInv,
    boneInvWorldBind: boneInvOrig,
    centroidWorld,
    transformationsSpace: 'local',
  });
  // Verify corona / bone world position equals centroidWorld (never double-added parent translation!)
  const newBoneWorldPos = transformPoint(patch.crBoneTranslation, parentWorld);
  assertVec3Close(newBoneWorldPos, centroidWorld, 1e-4, 'Corona / bone world position');
  assertVec3Close(patch.transformationsTranslation, patch.crBoneTranslation, 1e-6, 'Local Transformations matches crBoneData');

  const patchedInv: AffineMat34 = { r: [...boneInvOrig.r], t: patch.invTransformationsTranslation };
  for (let i = 0; i < localVerts.length; i++) {
    const patchedV = computeScaledVertexPosition({
      vertex: localVerts[i],
      isSkinned: false,
      centroidWorld,
      boneWorldBind: boneWorldOrig,
      boneInvWorldBind: boneInvOrig,
      scaleFactor,
    });
    const renderedOn = simulateRageSirenVertex({
      patchedVertex: patchedV,
      isSkinned: false,
      parentWorld,
      boneLocalRotation: boneLocalRot,
      boneLocalTranslation: patch.crBoneTranslation,
      patchedInvWorldBind: patchedInv,
      sirenScale: scaleFactor,
    });
    assertVec3Close(renderedOn, origWorldVerts[i], 1e-4, `Rigid rotated ON vert ${i}`);

    const renderedOff = simulateRageSirenVertex({
      patchedVertex: patchedV,
      isSkinned: false,
      parentWorld,
      boneLocalRotation: boneLocalRot,
      boneLocalTranslation: patch.crBoneTranslation,
      patchedInvWorldBind: patchedInv,
      sirenScale: 1,
    });
    const offDist = Math.hypot(
      renderedOff[0] - centroidWorld[0],
      renderedOff[1] - centroidWorld[1],
      renderedOff[2] - centroidWorld[2]
    );
    assert.ok(offDist < 0.01, `Rigid rotated OFF vert ${i} not hidden at centroid: dist=${offDist}`);
  }
});

test('skinned DrawableModel under multi-level parent chain (chassis -> bodyshell -> lightbar -> extra_1) never double-adds parent translation', () => {
  const scaleFactor = 100;
  // Grandparent bodyshell at (0, 0, 0.8), parent lightbar at (0, -1.2, 1.5) local -> world (0, -1.2, 2.3)
  const bodyshellWorld: AffineMat34 = { r: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [0, 0, 0.8] };
  const lightbarLocal: AffineMat34 = { r: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [0, -1.2, 1.5] };
  const parentWorld = multiplyAffineMat34(lightbarLocal, bodyshellWorld);
  const parentInv = invertAffineMat34(parentWorld)!;

  // Mirrored/scaled bone rotation (-1, 1, 1) to verify arbitrary invertible 3x3 works too
  const boneLocalRot: AffineMat34['r'] = [-1, 0, 0, 0, 1, 0, 0, 0, 1];
  const boneWorldOrig = multiplyAffineMat34({ r: boneLocalRot, t: [0, 0, 0] }, parentWorld);
  const boneInvOrig = invertAffineMat34(boneWorldOrig)!;

  // Skinned vertices in model/world space (rear STOP sign on roof)
  const modelVerts: Vec3[] = [
    [-0.35, -2.65, 2.40],
    [0.35, -2.65, 2.40],
    [-0.35, -2.65, 2.60],
    [0.35, -2.65, 2.60],
  ];
  const centroidWorld: Vec3 = [0, -2.65, 2.50];

  const patch = computeSirenBonePatch({
    parentWorldBind: parentWorld,
    parentInvWorldBind: parentInv,
    boneInvWorldBind: boneInvOrig,
    centroidWorld,
    transformationsSpace: 'local',
  });
  // Parent-local translation MUST be (0, -1.45, 0.20), NOT world (0, -2.65, 2.50)!
  assertVec3Close(patch.crBoneTranslation, [0, -1.45, 0.20], 1e-5, 'Skinned parent-local crBoneData');
  assertVec3Close(patch.transformationsTranslation, [0, -1.45, 0.20], 1e-5, 'Skinned parent-local Transformations');

  const patchedInv: AffineMat34 = { r: [...boneInvOrig.r], t: patch.invTransformationsTranslation };
  for (let i = 0; i < modelVerts.length; i++) {
    const patchedV = computeScaledVertexPosition({
      vertex: modelVerts[i],
      isSkinned: true,
      centroidWorld,
      boneWorldBind: boneWorldOrig,
      boneInvWorldBind: boneInvOrig,
      scaleFactor,
    });
    const renderedOn = simulateRageSirenVertex({
      patchedVertex: patchedV,
      isSkinned: true,
      parentWorld,
      boneLocalRotation: boneLocalRot,
      boneLocalTranslation: patch.crBoneTranslation,
      patchedInvWorldBind: patchedInv,
      sirenScale: scaleFactor,
    });
    assertVec3Close(renderedOn, modelVerts[i], 1e-4, `Skinned multi-parent ON vert ${i}`);

    const renderedOff = simulateRageSirenVertex({
      patchedVertex: patchedV,
      isSkinned: true,
      parentWorld,
      boneLocalRotation: boneLocalRot,
      boneLocalTranslation: patch.crBoneTranslation,
      patchedInvWorldBind: patchedInv,
      sirenScale: 1,
    });
    const offDist = Math.hypot(
      renderedOff[0] - centroidWorld[0],
      renderedOff[1] - centroidWorld[1],
      renderedOff[2] - centroidWorld[2]
    );
    assert.ok(offDist < 0.01, `Skinned multi-parent OFF vert ${i} not hidden at centroid: dist=${offDist}`);
  }
});

test('detectTransformationsSpace accurately distinguishes local vs world Transformations arrays', () => {
  const buf = new ArrayBuffer(2048);
  const view = new DataView(buf);
  const bonesBase = 0x100;
  const invBase = 0x400;
  const transBase = 0x600;

  // Bone 0: chassis (0,0,0), Bone 1: lightbar (0,-1,2), Bone 2: extra_1 local=(0,-0.5,0.2) world=(0,-1.5,2.2)
  const bones = [
    { index: 0, pos: bonesBase + 0 * 0x50, parentIndex: -1 },
    { index: 1, pos: bonesBase + 1 * 0x50, parentIndex: 0 },
    { index: 2, pos: bonesBase + 2 * 0x50, parentIndex: 1 },
  ];
  const worldMats: AffineMat34[] = [
    IDENTITY_AFFINE,
    { r: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [0, -1, 2] },
    { r: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [0, -1.5, 2.2] },
  ];
  const localTranslations: Vec3[] = [
    [0, 0, 0],
    [0, -1, 2],
    [0, -0.5, 0.2],
  ];
  for (let i = 0; i < 3; i++) {
    view.setFloat32(bones[i].pos + 0x10, localTranslations[i][0], true);
    view.setFloat32(bones[i].pos + 0x14, localTranslations[i][1], true);
    view.setFloat32(bones[i].pos + 0x18, localTranslations[i][2], true);
    writeMat34(view, invBase + i * 64, invertAffineMat34(worldMats[i])!);
    // Standard GTA V crSkeletonData: Transformations stores LOCAL matrices
    writeMat34(view, transBase + i * 64, { r: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: localTranslations[i] });
  }
  assert.equal(detectTransformationsSpace(bones, view, transBase, invBase), 'local');

  // Now store WORLD matrices in Transformations and confirm auto-detection switches to 'world'
  for (let i = 0; i < 3; i++) {
    writeMat34(view, transBase + i * 64, worldMats[i]);
  }
  assert.equal(detectTransformationsSpace(bones, view, transBase, invBase), 'world');
});
