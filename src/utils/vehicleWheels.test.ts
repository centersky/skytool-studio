import test from 'node:test';
import assert from 'node:assert/strict';
import { instanceExtractedWheelMeshesToFourCorners, type ParsedYftPartGeometry } from './yftMeshParser.ts';

test('wheel instances preserve separate tire/rim materials, indexed topology, both UV channels and native provenance', () => {
  const tire: ParsedYftPartGeometry = {
    id: 'source-tire', name: 'Tire', boneName: 'wheel_lf', category: 'wheel', shader: 'vehicle_tire.sps', authoredShader: 'vehicle_tire.sps',
    diffuseTextureName: 'authored-rubber', textureSampler: 'DiffuseSampler', textureUvChannel: 1, isLiveryPaint: false,
    positions: new Float32Array([0, 0, 0, 0, 1, 0, 0, 0, 1, .2, 1, 1]), normals: new Float32Array(12).fill(1),
    uvs: new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), uvsSecondary: new Float32Array([.1, .1, .9, .1, .1, .9, .9, .9]),
    indices: new Uint32Array([0, 2, 1, 1, 2, 3]), hasAuthoredUvs: true, hasAuthoredSecondaryUvs: true,
    vertexCount: 4, triangleCount: 2, explodeVector: [0, 0, 0],
    nativeUvSources: [{ componentId: 'native-tire', vertexOffset: 0, vertexIndices: new Uint32Array([5, 6, 7, 8]), triangleIndices: new Uint32Array([2, 3]) }],
  };
  const rim = { ...tire, id: 'source-rim', shader: 'vehicle_mesh.sps' as const, authoredShader: 'vehicle_mesh.sps', diffuseTextureName: 'authored-alloy', textureUvChannel: 0 as const, hasAuthoredUvs: false, hasAuthoredSecondaryUvs: false, uvsSecondary: undefined };
  const before = new Uint8Array(tire.positions.buffer).slice();
  const result = instanceExtractedWheelMeshesToFourCorners([tire, rim], [tire], []);
  assert.equal(result.length, 8); assert.equal(new Set(result.map(part => part.id)).size, 8);
  for (const [index, instance] of result.entries()) {
    const source = index % 2 ? rim : tire;
    assert.equal(instance.shader, source.shader); assert.equal(instance.authoredShader, source.authoredShader);
    assert.equal(instance.diffuseTextureName, source.diffuseTextureName); assert.equal(instance.textureSampler, source.textureSampler);
    assert.equal(instance.textureUvChannel, source.textureUvChannel); assert.equal(instance.hasAuthoredUvs, source.hasAuthoredUvs);
    assert.equal(instance.hasAuthoredSecondaryUvs, source.hasAuthoredSecondaryUvs);
    assert.deepEqual(instance.uvs, source.uvs); assert.deepEqual(instance.uvsSecondary, source.uvsSecondary);
    assert.deepEqual(instance.nativeUvSources, source.nativeUvSources);
    assert.equal(instance.vertexCount, 4); assert.equal(instance.triangleCount, 2);
    const mirrored = /_(rf|rr)$/.test(instance.boneName);
    assert.deepEqual(Array.from(instance.indices!), mirrored ? [0, 1, 2, 1, 3, 2] : Array.from(source.indices!));
    assert.notEqual(instance.positions, source.positions); assert.notEqual(instance.uvs, source.uvs);
  }
  assert.deepEqual(new Uint8Array(tire.positions.buffer), before);
  assert.deepEqual(Array.from(tire.indices!), [0, 2, 1, 1, 2, 3]);
});
