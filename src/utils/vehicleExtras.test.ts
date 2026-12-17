import assert from 'node:assert/strict';
import test from 'node:test';
import { collectVehicleExtras } from './vehicleExtras.ts';

const triangle = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);

test('vehicle extras group numbered bones and the extra_ten alias in numeric order', () => {
  const extras = collectVehicleExtras([
    { id: 'lens', boneName: 'extra_10', positions: triangle },
    { id: 'fixed', boneName: 'fixed_extra_2', positions: triangle },
    { id: 'mount', boneName: 'extra_2', positions: triangle, indices: Uint32Array.of(0, 1, 2) },
    { id: 'housing', boneName: ' EXTRA_TEN ', positions: triangle },
    { id: 'siren', boneName: 'siren1', positions: triangle },
  ]);
  assert.deepEqual(extras.map(({ number, partIds }) => [number, partIds]), [
    [2, ['mount']],
    [10, ['lens', 'housing']],
  ]);
});

test('vehicle extras omit groups that consist entirely of collapsed geometry', () => {
  const extras = collectVehicleExtras([
    { id: 'unused', boneName: 'extra_1', positions: triangle, indices: Uint32Array.of(0, 0, 0) },
    { id: 'collapsed', boneName: 'extra_11', positions: new Float32Array(9) },
    { id: 'shutter', boneName: 'extra_11', positions: triangle },
  ]);
  assert.deepEqual(extras.map(({ number, partIds }) => [number, partIds]), [[11, ['collapsed', 'shutter']]]);
});
