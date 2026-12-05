import test from 'node:test';
import assert from 'node:assert/strict';
import { findExactTexture, getBoundLiveryImage, LatestTextureLoad, resetMaterialUvTransforms } from './textureBinding.ts';
import { createInitialMaterials } from './vehiclePresets.ts';

test('a new model starts with authored UV transforms while retaining material colors and finish', () => {
  const materials = createInitialMaterials();
  const original = materials.mat_paint_primary;
  original.uvScale = 2;
  original.uvOffsetU = 0.25;
  original.uvOffsetV = 0.4;
  original.uvRotationDeg = 90;
  const result = resetMaterialUvTransforms(materials).mat_paint_primary;
  assert.deepEqual([result.uvScale,result.uvOffsetU,result.uvOffsetV,result.uvRotationDeg], [1,0,0,0]);
  assert.equal(result.baseColor, original.baseColor);
  assert.equal(result.clearcoat, original.clearcoat);
  assert.equal(original.uvRotationDeg, 90, 'Do not mutate the previous scene state');
});

test('material texture resolution distinguishes remap, remap_r, and similarly named equipment', () => {
  const textures = new Map([['remap', 'body'], ['remap_r', 'rear'], ['sheriff_lights', 'lights']]);
  assert.equal(findExactTexture(textures, ' REMAP.DDS '), 'body');
  assert.equal(findExactTexture(textures, 'remap_r'), 'rear');
  assert.equal(findExactTexture(textures, 'car_remap'), undefined);
  assert.equal(findExactTexture(textures, 'lights'), undefined);
  assert.equal(findExactTexture(new Map([['remap_r', 'rear']]), 'remap'), undefined);
});

test('an image binding cannot move to another material when selection changes', () => {
  const binding = { image: 'rear pixels', targetTextureName: 'remap_r' };
  assert.equal(getBoundLiveryImage(binding, 'remap'), null);
  assert.equal(getBoundLiveryImage(binding, 'REMAP_R.png'), 'rear pixels');
  assert.equal(getBoundLiveryImage(binding, null), null);
  assert.equal(getBoundLiveryImage({ image: 'cube', targetTextureName: null }, null), 'cube');
});

test('out-of-order image loads commit only the latest selection', async () => {
  const requests = new LatestTextureLoad();
  const committed: string[] = [];
  let finishOld!: (value: string) => void;
  const old = requests.run(() => new Promise<string>((resolve) => { finishOld = resolve; }), (value) => committed.push(value));
  assert.equal(await requests.run(async () => 'new', (value) => committed.push(value)), true);
  finishOld('old');
  assert.equal(await old, false);
  assert.deepEqual(committed, ['new']);
});

test('scene reset or cancelled import prevents a pending texture from applying', async () => {
  const requests = new LatestTextureLoad();
  let finish!: (value: string) => void;
  const commit = () => assert.fail('A stale texture was applied');
  const pending = requests.run(() => new Promise<string>((resolve) => { finish = resolve; }), commit);
  requests.cancel();
  finish('former vehicle');
  assert.equal(await pending, false);
  const controller = new AbortController();
  const aborted = requests.run(async () => { controller.abort(); return 'cancelled'; }, commit, controller.signal);
  assert.equal(await aborted, false);
});
