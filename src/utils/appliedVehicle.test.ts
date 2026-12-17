import assert from 'node:assert/strict';
import test from 'node:test';
import { strToU8, zipSync } from 'fflate';
import { isSameVehicleAssetSet, mergeAppliedVehiclePatch } from './appliedVehicle.ts';

const asset = (name: string, value: string) => ({ name, buffer: Uint8Array.from(strToU8(value)).buffer });
const bytes = (value: string) => strToU8(value);

test('plates and light patches compose across model, dictionaries and META without changing earlier snapshots', () => {
  const originals = { assets: [asset('Car.yft', 'model'), asset('Car_hi.yft', 'hi'), asset('Car.ytd', 'art')], meta: [asset('carcols.meta', 'color')] };
  const plates = mergeAppliedVehiclePatch(originals, zipSync({
    'car.yft': bytes('model+plate'), 'Car_hi.yft': bytes('hi+plate'), 'Car.ytd': bytes('art+plate'),
    'carcols.meta': bytes('color'), 'plate-report.json': bytes('{}'),
  }));
  const light = mergeAppliedVehiclePatch(plates, zipSync({ 'Car.ytd': bytes('art+plate+light'), 'carcols.meta': bytes('new color') }));
  const read = (set: typeof originals) => [...set.assets, ...set.meta].map(item => [item.name, new TextDecoder().decode(item.buffer)]);
  assert.deepEqual(read(originals), [['Car.yft', 'model'], ['Car_hi.yft', 'hi'], ['Car.ytd', 'art'], ['carcols.meta', 'color']]);
  assert.deepEqual(read(plates), [['Car.yft', 'model+plate'], ['Car_hi.yft', 'hi+plate'], ['Car.ytd', 'art+plate'], ['carcols.meta', 'color']]);
  assert.deepEqual(read(light), [['Car.yft', 'model+plate'], ['Car_hi.yft', 'hi+plate'], ['Car.ytd', 'art+plate+light'], ['carcols.meta', 'new color']]);
  assert.equal(plates.meta, originals.meta);
  assert.equal(light.assets[0], plates.assets[0]);
  assert.equal(isSameVehicleAssetSet(plates, light), false);
});

test('leaves the active asset set intact after an incomplete or unexpected patch', () => {
  const originals = { assets: [asset('car.yft', 'model')], meta: [] };
  assert.throws(() => mergeAppliedVehiclePatch(originals, zipSync({ 'foreign.yft': bytes('other') })), /unexpected vehicle asset/);
  assert.throws(() => mergeAppliedVehiclePatch(originals, zipSync({ 'Car.yft': bytes('edit'), 'car.yft': bytes('edit') })), /duplicate/);
  assert.throws(() => mergeAppliedVehiclePatch(originals, zipSync({ 'car.yft': bytes('') })), /incomplete/);
  assert.throws(() => mergeAppliedVehiclePatch(originals, zipSync({ 'report.json': bytes('{}') })), /no vehicle assets/);
  assert.equal(isSameVehicleAssetSet(originals, mergeAppliedVehiclePatch(originals, zipSync({ 'CAR.yft': bytes('model') }))), true);
});
