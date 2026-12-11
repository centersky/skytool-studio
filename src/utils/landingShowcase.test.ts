import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  HERO_STAGE_MODES,
  SHOWCASE_FEATURES,
  SIREN_DEMO_PATTERNS,
  computeTiltTransform,
  computeScrollProgress,
  sampleBeaconLightState,
  sampleSirenLedFrame,
  interpolateSplit,
} from './landingShowcase.ts';

test('computeTiltTransform bounds extreme pointer inputs and centers spotlights cleanly', () => {
  assert.deepEqual(computeTiltTransform(0, 0, 3.5), { rotateX: 0, rotateY: 0, spotX: 50, spotY: 50 });
  const extreme = computeTiltTransform(5, -4, 3.5);
  assert.equal(extreme.rotateX, 3.5);
  assert.equal(extreme.rotateY, 3.5);
  assert.equal(extreme.spotX, 100);
  assert.equal(extreme.spotY, 0);

  const safeNaN = computeTiltTransform(Number.NaN, Number.POSITIVE_INFINITY, 3.5);
  assert.equal(safeNaN.spotX, 50);
  assert.equal(safeNaN.spotY, 50);
});

test('computeScrollProgress clamps cleanly across empty and overflowing scroll heights', () => {
  assert.equal(computeScrollProgress(0, 800, 900), 0);
  assert.equal(computeScrollProgress(500, 1500, 500), 0.5);
  assert.equal(computeScrollProgress(2000, 1500, 500), 1);
  assert.equal(computeScrollProgress(-50, 1500, 500), 0);
});

test('sampleSirenLedFrame and sampleBeaconLightState evaluate 32-bit bitmask states across left, center, and right LEDs', () => {
  const pattern = SIREN_DEMO_PATTERNS[1]; // Euro Wig-Wag: left=0xFFFF0000, right=0x0000FFFF
  const firstHalf = sampleSirenLedFrame(pattern, 0);
  assert.equal(firstHalf.length, 8);
  assert.equal(firstHalf[0].lit, true);
  assert.equal(firstHalf[7].lit, false);
  assert.deepEqual(sampleBeaconLightState(pattern, 0), { left: true, center: true, right: false });

  const secondHalf = sampleSirenLedFrame(pattern, 16);
  assert.equal(secondHalf[0].lit, false);
  assert.equal(secondHalf[7].lit, true);
  assert.deepEqual(sampleBeaconLightState(pattern, 16), { left: false, center: true, right: true });

  // Handles negative and wraparound step indices safely
  assert.deepEqual(sampleSirenLedFrame(pattern, 32), firstHalf);
  assert.deepEqual(sampleSirenLedFrame(pattern, -16), secondHalf);
});

test('interpolateSplit eases smoothly between comparison boundaries without overshooting', () => {
  assert.equal(interpolateSplit(50, 100, 0), 50);
  assert.equal(interpolateSplit(50, 100, 1), 100);
  const mid = interpolateSplit(0, 100, 0.5);
  assert.ok(mid > 80 && mid < 95, `Expected ease-out cubic mid > 80, got ${mid}`);
  assert.equal(interpolateSplit(10, 90, 2), 90);
});

test('showcase configuration keeps valid hotspot coordinates and real landing images', () => {
  assert.equal(HERO_STAGE_MODES.length, 4);
  assert.equal(HERO_STAGE_MODES[0].id, 'photoshoot');
  for (const mode of HERO_STAGE_MODES) {
    assert.ok(mode.image.endsWith('.jpg'), `${mode.id} should reference a real workspace capture`);
  }
  for (const feature of SHOWCASE_FEATURES) {
    assert.ok(feature.hotspots.length >= 2, `${feature.id} should define interactive hotspots`);
    for (const spot of feature.hotspots) {
      assert.ok(spot.x >= 0 && spot.x <= 100 && spot.y >= 0 && spot.y <= 100);
    }
  }
});
