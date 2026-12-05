import { test } from 'node:test';
import assert from 'node:assert/strict';
import { selectEmergencyPatchAssets } from '../../server/emergencyPatch.ts';
import { exportEmergencyLights } from './emergencyLightsClient.ts';

test('embedded light updates omit the untouched interior/tire dictionary and original resource setup', () => {
  const result = selectEmergencyPatchAssets([
    { name: 'vehicle.yft', originalSha256: 'red', outputSha256: 'blue' },
    { name: 'vehicle_hi.yft', originalSha256: 'red', outputSha256: 'blue' },
    { name: 'different_dictionary.ytd', originalSha256: 'ordinary-surfaces', outputSha256: 'ordinary-surfaces' },
    { name: 'vehicles.meta', originalSha256: 'authored', outputSha256: 'authored' },
  ]);
  assert.deepEqual(result.includedAssets, ['vehicle.yft', 'vehicle_hi.yft']);
  assert.deepEqual(result.preservedAssets, ['different_dictionary.ytd', 'vehicles.meta']);
  const external = selectEmergencyPatchAssets([{ name: 'actual_light_dictionary.ytd', originalSha256: 'red', outputSha256: 'blue' }]);
  assert.deepEqual(external.includedAssets, ['actual_light_dictionary.ytd']);
});

test('patch delivery rejects no-op, ambiguous and unsupported outputs', () => {
  assert.throws(() => selectEmergencyPatchAssets([{ name: 'a.yft', originalSha256: 'same', outputSha256: 'same' }]), /No supported light bytes changed/);
  assert.throws(() => selectEmergencyPatchAssets([{ name: 'a.yft', originalSha256: 'a', outputSha256: 'b' }, { name: 'A.yft', originalSha256: 'a', outputSha256: 'b' }]), /Ambiguous/);
  assert.throws(() => selectEmergencyPatchAssets([{ name: 'fxmanifest.lua', originalSha256: 'old', outputSha256: 'new' }]), /Unsupported/);
});

test('old servers cannot silently return a complete replacement bundle for a light patch', async () => {
  await assert.rejects(exportEmergencyLights([], 'a.yft', [], { lights: [], warnings: [], missingFiles: [], assetFingerprint: 'original',
    embeddedTextureVersion: 1, shadeMatchingVersion: 1 }, true, new AbortController().signal, true), /rescan.*light-only/i);
});
