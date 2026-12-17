import assert from 'node:assert/strict';
import test from 'node:test';
import { projectBodyUv, serializeProjectedBodyObj } from './bodyUvProjection.ts';
import type { UvMappablePart } from './liveryUvMapper.ts';

test('projection separates both sides and carries identical positions and UVs into a companion OBJ', () => {
  const side = (name: string, x: number): UvMappablePart => ({
    id: name, boneName: name, authoredShader: 'vehicle_paint1.sps', hasAuthoredUvs: false,
    positions: new Float32Array([x, 0, 0, x, 1, 0, x, 0, 1]),
    normals: new Float32Array([x, 0, 0, x, 0, 0, x, 0, 0]),
    uvs: new Float32Array(6),
  });
  const left = side('door_dside_f', 1), right = side('door_pside_f', -1);
  const glass = { ...left, id: 'window', authoredShader: 'vehicle_vehglass.sps' };
  const result = projectBodyUv([left, right, glass]);
  assert.deepEqual(result.parts.map(part => part.id), ['door_dside_f_left', 'door_pside_f_right']);
  assert.deepEqual(result.parts.map(({ positions }) => positions), [left.positions, right.positions]);
  assert.ok(left.uvs.every(value => value === 0) && right.uvs.every(value => value === 0));
  assert.ok(result.parts[0].uvs[1] > result.parts[1].uvs[3]);
  assert.ok(result.parts[0].uvs[0] > result.parts[0].uvs[4] && result.parts[1].uvs[0] < result.parts[1].uvs[4]);
  const obj = serializeProjectedBodyObj(result, 'body.mtl').split('\n');
  assert.equal(obj[0], 'mtllib body.mtl');
  assert.deepEqual(obj.filter(line => line.startsWith('f ')), ['f 1/1/1 2/2/2 3/3/3', 'f 4/4/4 5/5/5 6/6/6']);
  assert.deepEqual(obj.filter(line => line.startsWith('vt ')).flatMap(line => line.slice(3).split(' ').map(Number)),
    result.parts.flatMap(part => Array.from(part.uvs)));
  assert.ok(result.islands.every(island => island.boundaryEdges.length > 12));
});
