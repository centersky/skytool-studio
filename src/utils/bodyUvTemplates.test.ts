import assert from 'node:assert/strict';
import test from 'node:test';
import { bodyUvTemplateView, buildBodyUvTemplates, getUvTemplateTargets } from './bodyUvTemplates.ts';
import { inspectAndCorrectVehicleUvLayout, type UvMappablePart } from './liveryUvMapper.ts';

const patch = (id: string, attributes: Partial<UvMappablePart> = {}): UvMappablePart => ({
  id, boneName: id, authoredShader: 'vehicle_mesh.sps', isLiveryPaint: false,
  positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0]),
  normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]),
  uvs: new Float32Array([.125, .125, .75, .125, .125, .75, .75, .75]),
  indices: new Uint32Array([0, 1, 2, 1, 3, 2]), hasAuthoredUvs: true,
  ...attributes,
});

test('ordinary body diffuse template preserves authored UV1, part scope and shared asset classifications', () => {
  const body = patch('bodyshell', { diffuseTextureName: 'CivicColor', textureSampler: 'DiffuseSampler2',
    textureUvChannel: 1, hasAuthoredSecondaryUvs: true, uvsSecondary: new Float32Array([.25, .25, .5, .25, .25, .5, .5, .5]) });
  const parts = [body, patch('window', { diffuseTextureName: 'CivicColor', authoredShader: 'vehicle_vehglass.sps' })];
  const original = inspectAndCorrectVehicleUvLayout(parts);
  assert.deepEqual(original.paintableTextureTargets, []);
  const reference = buildBodyUvTemplates(parts, original);
  assert.ok(reference);
  assert.deepEqual(reference.targets, [{ id: 'body-texture:civiccolor', label: 'CivicColor', textureName: 'CivicColor' }]);
  assert.equal(reference.islands.length, 1);
  const island = reference.islands[0];
  assert.equal(island.partId, body.id);
  assert.equal(island.uvChannel, 1);
  assert.deepEqual(island.uvTriangles, new Float32Array([.25, .25, .5, .25, .25, .5, .5, .25, .5, .5, .25, .5]));
  assert.equal(island.boundaryEdges.length, 16, 'Clean template must omit the internal diagonal');
  assert.equal(body.isLiveryPaint, false);
  assert.equal(body.liveryTextureName, undefined);
  const analysed = { ...original, bodyUvTemplates: reference };
  assert.equal(bodyUvTemplateView(analysed)?.boneIslands, reference.islands);
  assert.deepEqual(getUvTemplateTargets(analysed), reference.targets);
  assert.deepEqual(analysed.paintableTextureTargets, []);
});

test('untextured paint uses authored body UVs and keeps collapsed or missing coordinates out of the export picker', () => {
  const body = patch('bonnet', { authoredShader: 'vehicle_paint1.sps', isLiveryPaint: true });
  const original = inspectAndCorrectVehicleUvLayout([body]);
  assert.equal(original.paintableTextureTargets?.[0]?.textureName, 'sign_1');
  const unbound = buildBodyUvTemplates([body], original);
  assert.deepEqual(unbound?.targets, [{ id: 'body-uv0', label: 'Body UV0' }]);
  assert.equal(body.diffuseTextureName, undefined);
  const collapsed = patch('bonnet', { ...body, uvs: new Float32Array(8) });
  const collapsedAnalysis = inspectAndCorrectVehicleUvLayout([collapsed]);
  assert.equal(buildBodyUvTemplates([collapsed], collapsedAnalysis)?.needsProjection, true);
  assert.deepEqual(getUvTemplateTargets(collapsedAnalysis), []);
  const noUvs = patch('bonnet', { ...body, hasAuthoredUvs: false });
  assert.equal(buildBodyUvTemplates([noUvs], inspectAndCorrectVehicleUvLayout([noUvs]))?.needsProjection, true);
  const utility = { ...collapsed, diffuseTextureName: 'vehicle_generic_smallspecmap', textureSampler: 'DiffuseSampler',
    uvsSecondary: body.uvs, hasAuthoredSecondaryUvs: true };
  assert.deepEqual(buildBodyUvTemplates([utility], inspectAndCorrectVehicleUvLayout([utility]))?.targets,
    [{ id: 'body-uv1', label: 'Body UV1' }]);
});

test('dedicated livery keeps its existing target and an ordinary material never substitutes for a missing assigned UV1', () => {
  const livery = patch('bodyshell', { authoredShader: 'vehicle_paint3.sps', isLiveryPaint: true, liveryTextureName: 'rimini_sign_1' });
  const analysed = inspectAndCorrectVehicleUvLayout([livery]);
  assert.equal(buildBodyUvTemplates([livery], analysed), undefined);
  assert.deepEqual(getUvTemplateTargets(analysed), [{ id: 'rimini_sign_1', label: 'rimini_sign_1', textureName: 'rimini_sign_1' }]);
  const missingChannel = patch('bodyshell', { textureSampler: 'DiffuseSampler2', textureUvChannel: 1, diffuseTextureName: 'BodyAtlas' });
  const missing = buildBodyUvTemplates([missingChannel], inspectAndCorrectVehicleUvLayout([missingChannel]));
  assert.equal(missing?.needsProjection, true);
  assert.deepEqual(missing?.targets, []);
});

test('a few mapped faces cannot make a body with collapsed doors an authored template', () => {
  const body = patch('bodyshell', { authoredShader: 'vehicle_paint1.sps' });
  const doors = ['door_dside_f', 'door_pside_f'].map(bone => patch(bone, {
    authoredShader: 'vehicle_paint1.sps', uvs: new Float32Array(8),
    indices: new Uint32Array(60).map((_, index) => index % 3),
  }));
  const grille = patch('bodyshell_grille', { authoredShader: 'vehicle_generic.sps', diffuseTextureName: 'grille01' });
  const parts = [body, ...doors, grille];
  const reference = buildBodyUvTemplates(parts, inspectAndCorrectVehicleUvLayout(parts));
  assert.deepEqual(reference, { targets: [], islands: [], needsProjection: true });
});
