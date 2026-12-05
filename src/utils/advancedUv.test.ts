import test from 'node:test';
import assert from 'node:assert/strict';
import { zipSync, strToU8 } from 'fflate';
import { validateNativeUvEdit, type NativeUvEdit } from './advancedUv.ts';
import { applyNativeUvEdits, triangleIntersectsRegion } from '../../server/nativeUv.ts';
import { advancedUvRequest } from '../../server/advancedUvApi.ts';

const valid: NativeUvEdit = { model: 'vehicle.yft', componentId: '50001000:0', targetTexture: 'paint', projection: 'existing', region: { u: .1, v: .2, width: .2, height: .3 } };

test('native UV operations require an explicit supported projection and a finite atlas region', () => {
  const before = structuredClone(valid); validateNativeUvEdit(valid); assert.deepEqual(valid, before);
  for (const region of [{ ...valid.region, u: -.01 }, { ...valid.region, v: NaN }, { ...valid.region, width: 0 },
    { ...valid.region, height: Infinity }, { u: .9, v: .1, width: .2, height: .1 }]) assert.throws(() => validateNativeUvEdit({ ...valid, region }));
  assert.throws(() => validateNativeUvEdit({ ...valid, projection: 'auto-unwrap' } as unknown as NativeUvEdit));
});

test('atlas occupancy tests actual triangles rather than rectangular island approximations', () => {
  const triangle: Array<[number, number]> = [[0, 0], [1, 0], [0, 1]];
  assert.equal(triangleIntersectsRegion(triangle, { u: .1, v: .1, width: .1, height: .1 }), true);
  assert.equal(triangleIntersectsRegion(triangle, { u: .8, v: .8, width: .1, height: .1 }), false, 'An empty area inside triangle bounds must stay available');
  assert.equal(triangleIntersectsRegion(triangle, { u: 1, v: 0, width: .1, height: .1 }), false, 'Boundary contact is not an occupied region');
  assert.equal(triangleIntersectsRegion([[0, 0], [.5, .5], [1, 1]], { u: .3, v: .3, width: .1, height: .1 }), false, 'Collapsed UVs do not create fake paint area');
});

test('invalid native UV requests fail before writing files or invoking native model changes', async () => {
  await assert.rejects(applyNativeUvEdits([], []), /explicit native UV edits/);
  for (const manifest of [{ version: 1, action: 'unwrap', models: [] }, { version: 1, action: 'apply', models: ['missing.yft'] },
    { version: 1, action: 'inspect', models: ['a.yft', 'b.yft'] }]) {
    await assert.rejects(advancedUvRequest(zipSync({ 'manifest.json': strToU8(JSON.stringify(manifest)) })), /Invalid|Supply/);
  }
  await assert.rejects(advancedUvRequest(zipSync({ '../model.yft': new Uint8Array(10) })), /Invalid or oversized/);
});
