import test from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { encodeRgbaPng, encodeRgbaPngDataUrl, readStudioRgbaPng } from './pngEncoding.ts';
import { inflateSync } from 'node:zlib';

test('worker PNG encoding preserves every RGBA byte and non-square texture dimensions', async () => {
  const width=257,height=129;
  const pixels=Uint8ClampedArray.from({length:width*height*4},(_,i) => i%4 === 3 ? 255 : (i*23)%256);
  const image=await loadImage(encodeRgbaPngDataUrl(pixels,width,height));
  assert.equal(image.width,width);
  assert.equal(image.height,height);
  const canvas=createCanvas(width,height);
  const ctx=canvas.getContext('2d');
  ctx.drawImage(image,0,0);
  assert.deepEqual(ctx.getImageData(0,0,width,height).data,pixels);
});

test('worker PNG encoding preserves transparent pixels and rejects incomplete buffers', async () => {
  const pixels=new Uint8ClampedArray([255,0,0,255, 0,0,0,0]);
  const image=await loadImage(encodeRgbaPngDataUrl(pixels,2,1));
  const canvas=createCanvas(2,1);
  canvas.getContext('2d').drawImage(image,0,0);
  assert.deepEqual(canvas.getContext('2d').getImageData(0,0,2,1).data,pixels);
  assert.throws(() => encodeRgbaPngDataUrl(pixels,2,2),/dimensions/);
});

test('byte PNG output preserves straight RGBA including fractional alpha and hidden RGB without canvas rounding', () => {
  const pixels = new Uint8Array([137, 83, 219, 17, 7, 231, 54, 0, 255, 1, 63, 128, 21, 81, 222, 255]);
  const encoded = encodeRgbaPng(pixels, 2, 2), view = new DataView(encoded.buffer), compressed: Uint8Array[] = [];
  assert.equal(view.getUint32(16), 2); assert.equal(view.getUint32(20), 2);
  for (let at = 8; at < encoded.length;) {
    const length = view.getUint32(at), type = Buffer.from(encoded.subarray(at + 4, at + 8)).toString();
    if (type === 'IDAT') compressed.push(encoded.subarray(at + 8, at + 8 + length));
    at += length + 12;
  }
  const rows = inflateSync(Buffer.concat(compressed)); assert.equal(rows[0], 0); assert.equal(rows[9], 0);
  assert.deepEqual(Buffer.concat([rows.subarray(1, 9), rows.subarray(10, 18)]), Buffer.from(pixels));
  const dataUrl = encodeRgbaPngDataUrl(new Uint8ClampedArray(pixels), 2, 2);
  assert.equal(dataUrl, `data:image/png;base64,${Buffer.from(encoded).toString('base64')}`);
  assert.deepEqual(readStudioRgbaPng(dataUrl, 2, 2), new Uint8ClampedArray(pixels));
  assert.equal(readStudioRgbaPng(dataUrl, 1, 4), undefined);
});
