import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emergencyTextureOwner, emergencyTextureOwnerKey } from '../../server/emergencyTextureOwnership.ts';
import { exportEmergencyLights } from './emergencyLightsClient.ts';

test('shader-local embedded textures take precedence over differently colored external namesakes', () => {
  const embedded = [{ name: 'shared_lamp', address: 0x60000100 }];
  const external = [{ file: 'unrelated_name.ytd', textures: [{ name: 'shared_lamp', address: 0x60000200 }] }];
  const local = emergencyTextureOwner('vehicle_hi.yft', { texture: 'shared_lamp', embeddedAddress: 0x60000100 }, embedded, external)!;
  assert.deepEqual(local, { file: 'vehicle_hi.yft', address: 0x60000100, embedded: true });
  assert.deepEqual(emergencyTextureOwner('vehicle.yft', { texture: 'shared_lamp', embeddedAddress: 0 }, embedded, external),
    { file: 'unrelated_name.ytd', address: 0x60000200, embedded: false });
  assert.notEqual(emergencyTextureOwnerKey(local, 'shared_lamp'), emergencyTextureOwnerKey({ ...local, file: 'vehicle.yft' }, 'shared_lamp'));
  assert.throws(() => emergencyTextureOwner('vehicle.yft', { texture: 'shared_lamp', embeddedAddress: 0x60000900 }, embedded, external), /missing.*descriptor/i);
  assert.throws(() => emergencyTextureOwner('vehicle.yft', { texture: 'shared_lamp' }, embedded, [...external, { ...external[0], file: 'ambiguous.ytd' }]), /multiple/i);
});

test('an old server cannot export an inspection that missed embedded owners', async () => {
  await assert.rejects(exportEmergencyLights([], 'vehicle.yft', [], { lights: [], warnings: [], missingFiles: [], assetFingerprint: 'old', shadeMatchingVersion: 1 },
    true, new AbortController().signal, true), /rescan.*embedded/i);
});
