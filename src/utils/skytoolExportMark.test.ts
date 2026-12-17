import assert from 'node:assert/strict';
import test from 'node:test';
import { createInitialParts, createInitialMaterials, createInitialRigState } from './vehiclePresets.ts';
import { generateCodeWalkerYftXml, generateWavefrontObj } from './rageFormats.ts';
import { readNativeExportMark } from './skytoolExportMark.ts';

test('only recognizes SKYTOOL when referenced by the native root drawable', () => {
  const data = new Uint8Array(0x600), view = new DataView(data.buffer);
  const marker = new TextEncoder().encode('skel [SKYTOOL]');
  data.set(marker, 0x500);
  assert.equal(readNativeExportMark(data), undefined);
  view.setUint32(0x30, 0x50000100, true);
  view.setUint32(0x230, 0x50000500, true);
  assert.equal(readNativeExportMark(data), 'SKYTOOL');
  view.setUint32(0x230, 0x60000500, true);
  assert.equal(readNativeExportMark(data), undefined);
  assert.equal(readNativeExportMark(data.subarray(0, 0x28)), undefined);
});

test('OBJ and XML export encode SKYTOOL while retaining the authored mesh and resource names', () => {
  const geometry = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const { obj, mtl } = generateWavefrontObj('car', [{
    name: 'bumper_f', materialName: 'paint', baseColorHex: '#101010', positions: geometry,
    normals: new Float32Array(9), uvs: new Float32Array(6),
  }]);
  assert.match(obj, /^# Exported by SKYTOOL/m);
  assert.match(obj, /^o bumper_f$/m);
  assert.match(mtl, /^# Material library exported by SKYTOOL/m);
  const xml = generateCodeWalkerYftXml('car', createInitialParts(), createInitialMaterials(), createInitialRigState());
  assert.match(xml, /<FragType>\s+<Name>car<\/Name>/);
  assert.match(xml, /<Drawable>\s+<Name>car_hi \[SKYTOOL\]<\/Name>/);
});
