import test from 'node:test';
import assert from 'node:assert/strict';
import { composeUv, islandEditBlocker, islandNativeEdits, previewIslandTransforms, transformUv, uvIslandContains, type NativeUvPart, type VisualUvIsland } from './visualUv.ts';
import { validateNativeUvEdit } from './advancedUv.ts';

const part: NativeUvPart = { id: 'body', boneName: 'bodyshell', isLiveryPaint: true, positions: new Float32Array(18), normals: new Float32Array(18),
  uvs: new Float32Array([.1, .1, .3, .1, .1, .3, .6, .6, .8, .6, .6, .8]),
  nativeUvSources: [{ componentId: '50001234:2', vertexOffset: 0, vertexIndices: new Uint32Array([10, 11, 12, 20, 21, 22]), triangleIndices: new Uint32Array([7, 9]) }] };
const island: VisualUvIsland = { id: 'one', partId: 'body', uvChannel: 0, textureTarget: 'paint', triangleIndices: new Uint32Array([0]), uvTriangles: part.uvs.slice(0, 6), boundaryEdges: new Float32Array() };

test('visual transforms follow native face provenance and preserve unselected UVs and source buffers', () => {
  const before = part.uvs.slice(), matrix: [number, number, number, number, number, number] = [1, 0, 0, 1, .1, .2];
  const preview = previewIslandTransforms([part], [island], new Map([['one', matrix]])).get('body')!;
  assert.deepEqual(preview.uvs.slice(6), before.slice(6)); assert.deepEqual(part.uvs, before);
  assert.ok(Math.abs(preview.uvs[0] - .2) < 1e-7); assert.ok(Math.abs(preview.uvs[1] - .3) < 1e-7);
  const edits = islandNativeEdits(part, island, matrix, 'vehicle.yft', 'paint');
  assert.deepEqual(edits[0].island?.triangles, [7]); assert.equal(edits[0].componentId, '50001234:2'); validateNativeUvEdit(edits[0]);
  assert.equal(islandEditBlocker([part], island), null);
});

test('mouse rotation and scaling compose around a stable UV center', () => {
  const rotate: [number, number, number, number, number, number] = [0, 1, -1, 0, 1, 0];
  const scale: [number, number, number, number, number, number] = [.5, 0, 0, .5, .25, .25];
  const m = composeUv(scale, rotate);
  assert.deepEqual(transformUv(m, .5, .5), [.5, .5]); assert.deepEqual(transformUv(m, .8, .5), [.5, .65]);
  assert.equal(uvIslandContains(island, .15, .15), true); assert.equal(uvIslandContains(island, .29, .29), false);
});

test('native vertex sharing and unavailable provenance are reported before visual editing', () => {
  const linked = { ...part, nativeUvSources: [{ ...part.nativeUvSources![0], vertexIndices: new Uint32Array([10, 11, 12, 10, 21, 22]) }] };
  assert.match(islandEditBlocker([linked], island)!, /shares native vertices/);
  assert.match(islandEditBlocker([{ ...part, nativeUvSources: undefined }], island)!, /provenance/);
  for (const value of [{ ...islandNativeEdits(part, island, [1, 0, 0, 1, 0, 0], 'v.yft', 'paint')[0], island: { triangles: [7, 7], matrix: [1, 0, 0, 1, 0, 0] } },
    { ...islandNativeEdits(part, island, [1, 0, 0, 1, 0, 0], 'v.yft', 'paint')[0], island: { triangles: [7], matrix: [0, 0, 0, 0, 0, 0] } }]) {
    assert.throws(() => validateNativeUvEdit(value as Parameters<typeof validateNativeUvEdit>[0]), /island transform/);
  }
});
