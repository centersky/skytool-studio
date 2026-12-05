import { test } from 'node:test';
import assert from 'node:assert/strict';
import { zipSync, strToU8 } from 'fflate';
import { encodeStudioProject, decodeStudioProject, inspectProjectArchive } from './studioProjectArchive.ts';

test('account project archive preserves original binary bytes, typed UV precision, maps and artwork strings', async () => {
  const state = { geometry: new Map([['body', { positions: new Float32Array([1 / 3, -0, 2]), indices: new Uint32Array([0, 1, 2]), uvs: new Float32Array([.000001, .777777]) }]]), original: new Uint8Array([82, 83, 67, 55, 0, 255]).buffer, entries: [{ dataUrl: 'data:image/png;base64,original', name: 'authored_texture' }], optional: undefined };
  const encoded = await encodeStudioProject(state), decoded = await decodeStudioProject(encoded);
  assert.deepEqual(decoded, state);
  assert.equal(Object.is(decoded.geometry.get('body')!.positions[1], -0), true);
  assert.deepEqual(new Uint8Array(decoded.original), new Uint8Array(state.original));
});
test('project archives reject unsupported formats, path entries and prototype keys', async () => {
  assert.throws(() => inspectProjectArchive(zipSync({ '../secret': strToU8('no') })), /Invalid/);
  assert.throws(() => inspectProjectArchive(zipSync({ 'project.json': strToU8('{"version":99}') })), /Unsupported/);
  const archive = zipSync({ 'project.json': strToU8(JSON.stringify({ format: 'skytool-project', version: 1, state: { kind: 'object', value: [['__proto__', { kind: 'scalar', value: null }]] } })) });
  await assert.rejects(decodeStudioProject(archive), /Invalid project property/);
});
