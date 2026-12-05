import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { createCanvas } from '@napi-rs/canvas';
import { parseRsc7BinaryArchive } from './rsc7BinaryParser.ts';
import { hasDecalTextureUser, isDecalTextureTarget, isVehicleDecalShader } from './vehicleTextureAlpha.ts';
import type { UvMappablePart } from './liveryUvMapper.ts';
import { renderLiveryToCanvas } from '../three/proceduralTextures.ts';

function dictionary(format = 21) {
  const bytes = new Uint8Array(8192), view = new DataView(bytes.buffer);
  view.setUint32(0x30, 0x50000080, true); view.setUint16(0x38, 1, true); view.setUint16(0x3a, 1, true); view.setUint32(0x80, 0x50000100, true);
  view.setUint32(0x128, 0x50000200, true); bytes.set(new TextEncoder().encode('arbitrary_reflex'), 0x200);
  view.setUint16(0x150, 4, true); view.setUint16(0x152, 4, true); view.setUint16(0x154, 1, true); view.setUint32(0x158, format, true);
  bytes[0x15d] = 1; view.setUint32(0x170, 0x60000000, true); bytes.set([255, 0, 0, 83], 4096);
  if (format === 0x35545844) { bytes.set([83,191,0x92,0x24,0x49,0xB6,0x6D,0xDB], 4096); view.setUint16(4104, 0x001f, true); view.setUint16(4106, 0x001f, true); }
  const compressed = deflateRawSync(bytes), archive = new Uint8Array(16 + compressed.length), header = new DataView(archive.buffer);
  header.setUint32(0, 0x37435352, true); header.setUint32(4, 13, true); header.setUint32(8, 0x08000003, true); header.setUint32(12, 0x08000003, true); archive.set(compressed, 16);
  return archive.buffer;
}

test('native texture import preserves authored transparent RGBA independently of texture names', async () => {
  const source = dictionary(), before = new Uint8Array(source).slice();
  const decoded = (await parseRsc7BinaryArchive('any.ytd', source)).textures[0].rgbaPixels!;
  assert.deepEqual([...decoded.slice(0, 8)], [0, 0, 255, 83, 0, 0, 0, 0]);
  assert.deepEqual(new Uint8Array(source), before);
  const xrgb = (await parseRsc7BinaryArchive('opaque.ytd', dictionary(22))).textures[0].rgbaPixels!;
  assert.equal(xrgb[3], 255); assert.equal(xrgb[7], 255);
  const compressed = (await parseRsc7BinaryArchive('compressed.ytd', dictionary(0x35545844))).textures[0].rgbaPixels!;
  assert.equal(compressed[3], 104, 'BC3 alpha interpolation retains the declared palette');
  assert.equal(compressed[8 * 4 + 3], 0, 'BC3 zero alpha must never fall back to 255');
});

test('decal canvas stays transparent while paint canvas composites onto the selected base coat', () => {
  const source = createCanvas(2, 1), ctx = source.getContext('2d'); ctx.fillStyle = 'rgba(0,0,255,.5)'; ctx.fillRect(1, 0, 1, 1);
  const canvas = createCanvas(2, 1), options = { baseColor: '#FFFFFF', secondaryColor: '#000000', pearlescentColor: '#FFFFFF', dirtLevel: 0,
    liveryPreset: 'clean_factory' as const, stamps: [], customImage: source as unknown as HTMLImageElement };
  renderLiveryToCanvas(canvas as unknown as HTMLCanvasElement, { ...options, preserveSourceAlpha: true });
  assert.equal(canvas.getContext('2d').getImageData(0, 0, 2, 1).data[3], 0);
  assert.ok(canvas.getContext('2d').getImageData(0, 0, 2, 1).data[7] < 255);
  renderLiveryToCanvas(canvas as unknown as HTMLCanvasElement, options);
  assert.deepEqual([...canvas.getContext('2d').getImageData(0, 0, 1, 1).data], [255, 255, 255, 255]);
});

test('alpha policy follows actual shader users, including shared paint/decal textures', () => {
  const part = { id: 'a', liveryTextureName: 'any', authoredShader: 'vehicle_decal.sps' } as UvMappablePart;
  assert.equal(isVehicleDecalShader('vehicle_decal.sps'), true); assert.equal(isVehicleDecalShader('vehicle_paint1.sps'), false);
  assert.equal(isDecalTextureTarget([part], 'ANY'), true);
  assert.equal(isDecalTextureTarget([part, { ...part, id: 'b', authoredShader: 'vehicle_paint1.sps' }], 'any'), false);
  assert.equal(hasDecalTextureUser([part, { ...part, id: 'b', authoredShader: 'vehicle_paint1.sps' }], 'any'), true, 'Shared export retains alpha for its decal users');
  assert.equal(isDecalTextureTarget([part], 'unbound'), false);
});
