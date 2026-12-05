import test from 'node:test';
import assert from 'node:assert/strict';
import { photoDimensions, fitPhotoFrame, validatePhotoDimensions, photoFilename, photoRenderDimensions } from './photoStudio.ts';

test('photo output dimensions match each aspect without stretching or silent GPU downscaling', () => {
  assert.deepEqual(photoDimensions({ aspect: 'landscape', resolution: 'hd' }), { width: 1920, height: 1080 });
  assert.deepEqual(photoDimensions({ aspect: 'landscape', resolution: '4k' }), { width: 3840, height: 2160 });
  assert.deepEqual(photoDimensions({ aspect: 'square', resolution: '4k' }), { width: 3840, height: 3840 });
  assert.deepEqual(photoDimensions({ aspect: 'portrait', resolution: 'hd' }), { width: 1440, height: 1920 });
  for (const aspect of ['landscape', 'square', 'portrait'] as const) for (const resolution of ['hd', '4k'] as const) {
    const size = photoDimensions({ aspect, resolution }); validatePhotoDimensions(size.width, size.height, 4096);
  }
  assert.throws(() => validatePhotoDimensions(3840, 2160, 2048), /GPU limit/);
  assert.throws(() => validatePhotoDimensions(5000, 5000, 16384), /GPU limit/);
  assert.throws(() => validatePhotoDimensions(NaN, 100, 4096), /Invalid/);
});

test('photo supersampling is GPU/budget bounded while retaining the selected output size', () => {
  assert.deepEqual(photoRenderDimensions(1920, 1080, 8192), { width: 3840, height: 2160 });
  assert.deepEqual(photoRenderDimensions(3840, 2160, 8192), { width: 4800, height: 2700 });
  for (const [width, height, limit] of [[3840, 3840, 8192], [3840, 2160, 4096], [1920, 1080, 2048]]) {
    const size = photoRenderDimensions(width, height, limit);
    assert.ok(size.width >= width && size.height >= height); assert.ok(size.width <= limit && size.height <= limit);
    assert.ok(size.width * size.height <= 16_000_000); assert.ok(Math.abs(size.width / size.height - width / height) < .001);
  }
  assert.throws(() => photoRenderDimensions(3840, 2160, 2048), /GPU limit/);
});

test('photo frame fits horizontal and narrow stacked viewports and filenames preserve model identity', () => {
  assert.deepEqual(fitPhotoFrame(1200, 600, 1), { width: 600, height: 600 });
  assert.deepEqual(fitPhotoFrame(300, 500, 16 / 9), { width: 300, height: 168.75 });
  assert.deepEqual(fitPhotoFrame(0, 500, 1), { width: 0, height: 0 });
  assert.equal(photoFilename('my-car_hi.yft', 'garage'), 'my-car_hi_garage_photo.png');
  assert.equal(photoFilename('../test file.glb', 'studio'), '___test_file_studio_photo.png');
});
