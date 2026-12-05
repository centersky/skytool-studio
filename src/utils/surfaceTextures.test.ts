import test from 'node:test';
import assert from 'node:assert/strict';
import { getSharedSurfaceTargets, isSurfaceColor, withSharedSurfaceTemplates } from './surfaceTextures.ts';
import { inspectAndCorrectVehicleUvLayout, type UvMappablePart } from './liveryUvMapper.ts';
import { auditUvTemplateGeometry } from './uvGeometryAudit.ts';
import type { TopologicalUvIsland } from './uvTopology.ts';

const part = (id: string, boneName: string): UvMappablePart => ({ id, boneName, shader: 'vehicle_mesh.sps',
  diffuseTextureName: 'custom_shared_trim', textureSampler: 'DiffuseSampler', textureUvChannel: 0, category: 'secondary', isLiveryPaint: false, hasAuthoredUvs: true,
  positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), normals: new Float32Array(9), uvs: new Float32Array([0, 0, 1, 0, 0, 1]) });

test('shared surface colors enumerate every actual texture user without guessing by vehicle or bone name', () => {
  const parts = [part('front', 'bumper_f'), part('trim', 'misc_custom')];
  const targets = getSharedSurfaceTargets(parts);
  assert.equal(targets.length, 1); assert.deepEqual(targets[0].partIds, ['front', 'trim']);
  assert.deepEqual(targets[0].boneNames, ['bumper_f', 'misc_custom']); assert.equal(targets[0].triangleCount, 2);
  for (const shader of ['vehicle_vehglass.sps', 'vehicle_lightsemissive.sps', 'vehicle_interior2.sps', 'vehicle_tire.sps']) {
    assert.equal(getSharedSurfaceTargets([...parts, { ...part('restricted', 'extra'), shader }]).length, 0, 'A shared reference used by a protected shader prevents a texture-wide color change');
  }
  assert.equal(getSharedSurfaceTargets([{ ...parts[0], textureSampler: undefined }]).length, 0);
  assert.equal(getSharedSurfaceTargets([{ ...parts[0], diffuseTextureName: 'None' }]).length, 0);
  assert.equal(getSharedSurfaceTargets([{ ...parts[0], authoredShader: 'vehicle_vehglass.sps' }]).length, 0, 'The authored shader takes precedence over a simplified preview shader');
  assert.equal(getSharedSurfaceTargets([{ ...parts[0], authoredShader: 'vehicle_interior.sps' }])[0].shaderName, 'vehicle_interior.sps', 'The same basic diffuse shader may be authored on exterior trim');
  assert.equal(getSharedSurfaceTargets([{ ...parts[0], diffuseTextureName: 'custom trim (v2)' }])[0].textureName, 'custom trim (v2)');
  assert.ok(isSurfaceColor('#e87328')); assert.ok(!isSurfaceColor('rgba(0,0,0,.4)'));
});

test('surface template views preserve native classification, buffers, coordinates and triangle coverage', () => {
  const parts = [part('front', 'bumper_f'), part('trim', 'bodyshell')];
  const original = inspectAndCorrectVehicleUvLayout(parts, { preserveAuthoredUvsWithoutMutation: true });
  assert.equal(original.boneIslands?.length, 0);
  const view = withSharedSurfaceTemplates(parts, original, ['custom_shared_trim']);
  assert.equal(parts[0].isLiveryPaint, false); assert.equal(original.boneIslands?.length, 0);
  assert.equal(view.parts[0].positions, parts[0].positions); assert.equal(view.parts[0].uvs, parts[0].uvs);
  const audit = auditUvTemplateGeometry(view.parts, view.analysis.boneIslands as TopologicalUvIsland[], 'custom_shared_trim');
  assert.equal(audit.sourceTriangles, 2); assert.equal(audit.includedTriangles, 2); assert.equal(audit.excludedTriangles, 0);
  assert.equal(withSharedSurfaceTemplates(parts, original, ['nonexistent_texture']).analysis.boneIslands.length, 0);
});
