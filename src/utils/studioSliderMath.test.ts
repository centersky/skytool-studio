import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampSliderValue,
  formatSliderValue,
  isSliderModified,
  sliderFillGeometry,
  sliderPercent,
  snapSliderValue,
  stepPrecision,
  stepSliderValue,
} from './studioSliderMath';

test('clampSliderValue handles bounds and non-finite inputs', () => {
  assert.equal(clampSliderValue(0.5, 0, 1), 0.5);
  assert.equal(clampSliderValue(-2, 0, 1), 0);
  assert.equal(clampSliderValue(5, 0, 1), 1);
  assert.equal(clampSliderValue(Number.NaN, 0.2, 1), 0.2);
});

test('snapSliderValue eliminates floating-point drift on decimal steps', () => {
  assert.equal(snapSliderValue(0.1 + 0.2, 0, 1, 0.02), 0.3);
  assert.equal(snapSliderValue(0.036, 0.005, 0.25, 0.005), 0.035);
  assert.equal(snapSliderValue(-0.0001, -0.6, 0.6, 0.02), 0);
  assert.equal(stepPrecision(10), 0);
  assert.equal(stepPrecision(0.02), 2);
  assert.equal(stepPrecision(0.005), 3);
});

test('sliderFillGeometry supports both unipolar and bipolar ranges', () => {
  const unipolar = sliderFillGeometry(0.4, 0, 1);
  assert.equal(unipolar.pct, 40);
  assert.equal(unipolar.leftPct, 0);
  assert.equal(unipolar.widthPct, 40);
  assert.equal(unipolar.zeroPct, null);

  const bipolarNeg = sliderFillGeometry(-0.3, -0.6, 0.6);
  assert.equal(bipolarNeg.zeroPct, 50);
  assert.equal(bipolarNeg.leftPct, 25);
  assert.equal(bipolarNeg.widthPct, 25);

  const bipolarPos = sliderFillGeometry(0.3, -0.6, 0.6);
  assert.equal(bipolarPos.zeroPct, 50);
  assert.equal(bipolarPos.leftPct, 50);
  assert.equal(bipolarPos.widthPct, 25);
});

test('isSliderModified and stepSliderValue respect step tolerance', () => {
  assert.equal(isSliderModified(0.2, 0.2, 0.02), false);
  assert.equal(isSliderModified(0.205, 0.2, 0.02), false);
  assert.equal(isSliderModified(0.22, 0.2, 0.02), true);
  assert.equal(isSliderModified(0.5, undefined, 0.02), false);

  assert.equal(stepSliderValue(0.2, 1, 0, 1, 0.02), 0.22);
  assert.equal(stepSliderValue(0.02, -5, 0, 1, 0.02), 0);
  assert.equal(sliderPercent(50, 0, 100), 50);
});

test('formatSliderValue formats integers and decimals cleanly', () => {
  assert.equal(formatSliderValue(480, 10), '480');
  assert.equal(formatSliderValue(0.4, 0.02), '0.40');
  assert.equal(formatSliderValue(0.04, 0.005), '0.040');
  assert.equal(formatSliderValue(0.75, 0.02, (v) => `${Math.round(v * 100)}%`), '75%');
});
