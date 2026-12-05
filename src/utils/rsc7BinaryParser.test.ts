import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync, deflateSync, inflateRawSync } from 'node:zlib';
import { inflateRsc7Stream, isRsc7MeshLiveryPaint, parseRsc7BinaryArchive, rageJoaat, type ExtractedRsc7Shader } from './rsc7BinaryParser.ts';
import { readDrawableModelLods } from './rsc7Geometry.ts';
import { parseUploadedVehicleBuffer } from './yftMeshParser.ts';

// Minimal binary resource descriptors exercise the parser, not a replacement vehicle template.
function resourceFixture(collapsedPrimary = false): ArrayBuffer {
  const bytes = new Uint8Array(8192);
  const view = new DataView(bytes.buffer);
  const ptr = (offset: number, target: number) => view.setUint32(offset, 0x50000000 + target, true);
  ptr(0x110, 0x200);
  view.setUint16(0x118, 1, true);
  view.setUint16(0x11a, 1, true);
  ptr(0x200, 0x300);
  ptr(0x300, 0x380);
  view.setUint32(0x308, rageJoaat('vehicle_paint3'), true);
  bytes[0x310] = 2;
  view.setUint32(0x318, rageJoaat('vehicle_paint3.sps'), true);
  bytes[0x380] = 1; // One embedded vector before the parameter name hashes.
  ptr(0x388, 0x3a0);
  ptr(0x398, 0x400); // Texture descriptor.
  view.setUint32(0x3b0, rageJoaat('diffuseColor'), true);
  view.setUint32(0x3b4, rageJoaat('DiffuseSampler'), true);
  ptr(0x428, 0x500);
  bytes.set(new TextEncoder().encode('remap\0'), 0x500);

  ptr(0x618, 0x700); // DrawableGeometry -> VertexBuffer.
  ptr(0x638, 0x780); // DrawableGeometry -> IndexBuffer.
  view.setUint32(0x658, 3, true);
  view.setUint32(0x65c, 1, true);
  view.setUint16(0x660, 3, true);
  view.setUint16(0x670, 28, true);
  view.setUint16(0x708, 28, true);
  view.setUint32(0x710, 0x60000000, true);
  view.setUint32(0x718, 3, true);
  view.setUint32(0x720, 0x60000000, true);
  ptr(0x730, 0x800);
  view.setUint32(0x788, 3, true);
  view.setUint32(0x790, 0x60000100, true);
  view.setUint32(0x800, (1<<0)|(1<<3)|(1<<6)|(1<<7), true);
  view.setUint16(0x804, 28, true);
  bytes[0x807] = 4;
  // Float3 position, RGBA8SNorm normal, Half2 UV0, Float2 UV1.
  view.setBigUint64(0x808, 6n | (10n<<12n) | (1n<<24n) | (5n<<28n), true);
  ptr(0x908, 0xa00);
  view.setUint16(0x910, 1, true);
  view.setUint16(0x912, 1, true);
  ptr(0x920, 0xa10);
  ptr(0xa00, 0x600);

  const uv0 = [[0x3000,0x3400],[0x3b00,0x3400],[0x3000,0x3b00]];
  const uv1 = [[.25,.125],[.75,.125],[.25,.875]];
  for (let v=0;v<3;v++) {
    const base = 4096 + v*28;
    view.setFloat32(base, v === 1 ? 1 : 0, true);
    view.setFloat32(base+4, v === 2 ? 1 : 0, true);
    bytes[base+14] = 127;
    view.setUint16(base+16, collapsedPrimary ? 0 : uv0[v][0], true);
    view.setUint16(base+18, collapsedPrimary ? 0 : uv0[v][1], true);
    view.setFloat32(base+20, uv1[v][0], true);
    view.setFloat32(base+24, uv1[v][1], true);
    view.setUint16(4096+0x100+v*2, v, true);
  }
  const compressed = deflateRawSync(bytes);
  const archive = new Uint8Array(16+compressed.length);
  const header = new DataView(archive.buffer);
  header.setUint32(0,0x37435352,true);
  header.setUint32(4,162,true);
  header.setUint32(8,0x08000003,true); // 4096-byte system and graphics segments.
  header.setUint32(12,0x08000003,true);
  archive.set(compressed,16);
  return archive.buffer;
}

test('RSC7 shader parameter hashes follow embedded vector data and retain the real material target', async () => {
  const result = await parseRsc7BinaryArchive('descriptor.yft', resourceFixture());
  assert.equal(result.shaders.length,1);
  assert.equal(result.shaders[0].name,'vehicle_paint3.sps');
  assert.equal(result.shaders[0].diffuseTextureName,'remap');
  assert.equal(result.shaders[0].liveryTextureName,'remap');
  assert.equal(result.meshes.length,1);
  assert.equal(result.meshes[0].liveryTextureName,'remap');
});

test('RSC7 native declaration decodes Half2 UV0 and Float2 UV1 at their declared offsets', async () => {
  const result = await parseRsc7BinaryArchive('descriptor.yft', resourceFixture());
  const mesh = result.meshes[0];
  assert.deepEqual(mesh.uvs,new Float32Array([.125,.75, .875,.75, .125,.125]));
  assert.deepEqual(mesh.uvsSecondary,new Float32Array([.25,.875, .75,.875, .25,.125]));
  assert.deepEqual(mesh.normals,new Float32Array([-0,1,0, -0,1,0, -0,1,0]));
});

test('RSC7 preserves channel identity when UV0 is collapsed and UV1 is usable', async () => {
  const result = await parseRsc7BinaryArchive('descriptor.yft', resourceFixture(true));
  assert.deepEqual(result.meshes[0].uvs,new Float32Array([0,1, 0,1, 0,1]));
  assert.deepEqual(result.meshes[0].uvsSecondary,new Float32Array([.25,.875, .75,.875, .25,.125]));
});

test('RSC7 decoding preserves the complete resource when compressed data has trailing padding', async () => {
  const payload = Uint8Array.from({length:524288},(_,i) => (i*37+i%251)&255);
  for (const compress of [deflateRawSync,deflateSync]) {
    const compressed = compress(payload);
    const archive = new Uint8Array(16+compressed.length+32);
    archive.set(compressed,16);
    archive.fill(0xaa,16+compressed.length);
    assert.deepEqual(await inflateRsc7Stream(archive,payload.length),payload);
  }
});

test('RSC7 rejects partial streams and decoded lengths that disagree with resource segment sizes', async () => {
  const archive = new Uint8Array(resourceFixture());
  assert.equal(await inflateRsc7Stream(archive,16384),null);
  assert.equal(await inflateRsc7Stream(archive.subarray(0,Math.floor(archive.length*.6)),8192),null);
});

test('RSC7 honors an explicit texture dictionary budget without accepting a partial resource', async () => {
  const payload = new Uint8Array(8192).fill(37), compressed = deflateRawSync(payload);
  const archive = new Uint8Array(16 + compressed.length); archive.set(compressed, 16);
  assert.equal(await inflateRsc7Stream(archive, payload.length, 4096), null);
  assert.deepEqual(await inflateRsc7Stream(archive, payload.length, 16384), payload);
  assert.equal(await inflateRsc7Stream(archive, 0, 4096), null, 'Unknown declared size still cannot exceed the budget');
  assert.equal(await inflateRsc7Stream(archive, payload.length + 512, 16384), null);
  assert.equal(await inflateRsc7Stream(archive, payload.length, 1024 * 1024 * 1024), null);
});

test('YTD follows every declared texture, including small textures and names sharing a pixel buffer', async () => {
  const count = 110, systemSize = 32768, bytes = new Uint8Array(systemSize + 4096), view = new DataView(bytes.buffer);
  const ptr = (at: number, offset: number) => view.setUint32(at, 0x50000000 + offset, true);
  ptr(0x30, 0x80); view.setUint16(0x38, count, true); view.setUint16(0x3a, count, true);
  for (let i = 0; i < count; i++) {
    const descriptor = 0x500 + i * 0x80, name = 0x5000 + i * 32;
    ptr(0x80 + i * 8, descriptor); ptr(descriptor + 0x28, name);
    bytes.set(new TextEncoder().encode(i === 0 ? '1' : `texture_${i}`), name);
    view.setUint16(descriptor + 0x50, 4, true); view.setUint16(descriptor + 0x52, 4, true);
    view.setUint16(descriptor + 0x54, 1, true); view.setUint32(descriptor + 0x58, 0x35545844, true);
    bytes[descriptor + 0x5d] = 1; view.setUint32(descriptor + 0x70, 0x60000000, true);
  }
  bytes[systemSize] = 255; bytes[systemSize + 1] = 255;
  view.setUint16(systemSize + 8, 0xf800, true); view.setUint16(systemSize + 10, 0xf800, true);
  const compressed = deflateRawSync(bytes), archive = new Uint8Array(16 + compressed.length), header = new DataView(archive.buffer);
  header.setUint32(0, 0x37435352, true); header.setUint32(4, 13, true);
  header.setUint32(8, 0x08000006, true); header.setUint32(12, 0x08000003, true); archive.set(compressed, 16);
  const dictionary = await parseRsc7BinaryArchive('many_shared_textures.ytd', archive.buffer);
  assert.equal(dictionary.textures.length, count);
  assert.equal(dictionary.textures[0].name, '1', 'A valid one-character texture name must not be discarded');
  assert.equal(dictionary.textures.at(-1)?.name, 'texture_109');
  assert.deepEqual([...dictionary.textures[0].rgbaPixels!.slice(0, 4)], [255, 0, 0, 255]);
  assert.deepEqual(dictionary.textures.at(-1)?.rgbaPixels, dictionary.textures[0].rgbaPixels);
});

function editedFixture(edit: (view: DataView, bytes: Uint8Array) => void): ArrayBuffer {
  const archive = new Uint8Array(resourceFixture());
  const decoded = new Uint8Array(inflateRawSync(archive.subarray(16)));
  edit(new DataView(decoded.buffer), decoded);
  const compressed = deflateRawSync(decoded), result = new Uint8Array(16 + compressed.length);
  result.set(archive.subarray(0, 16)); result.set(compressed, 16);
  return result.buffer;
}

test('the selected texture sampler carries its shader UV channel through native vehicle import', async () => {
  for (const [sampler, channel] of [['DiffuseSampler', 0], ['DiffuseSampler2', 1], ['DiffuseSampler3', 1]] as const) {
    const buffer = editedFixture((view) => {
      view.setUint32(0x3b4, rageJoaat(sampler), true);
      if (sampler === 'DiffuseSampler3') view.setUint32(0x318, rageJoaat('vehicle_paint3_lvr.sps'), true);
    });
    const raw = await parseRsc7BinaryArchive('sampler.yft', buffer);
    const model = await parseUploadedVehicleBuffer('sampler.yft', buffer);
    assert.equal(raw.shaders[0].textureSampler, sampler);
    assert.equal(raw.shaders[0].textureUvChannel, channel);
    assert.equal(raw.meshes[0].textureUvChannel, channel);
    assert.equal(model.parts[0].textureUvChannel, channel);
    assert.equal(model.parts[0].textureSampler, sampler);
    assert.deepEqual(model.parts[0].uvs, raw.meshes[0].uvs, 'UV0 must retain its authored identity');
    assert.deepEqual(model.parts[0].uvsSecondary, raw.meshes[0].uvsSecondary);
    assert.equal(model.uvLayoutAnalysis!.boneIslands![0].uvChannel, channel);
  }
});

test('an unbound secondary sampler does not switch a primary diffuse texture to UV1', async () => {
  const result = await parseRsc7BinaryArchive('unbound.yft', editedFixture((view, bytes) => {
    bytes[0x380] = 0;
    view.setUint32(0x388, 0, true);
    view.setUint32(0x3a0, rageJoaat('DiffuseSampler2'), true);
    view.setUint32(0x3a4, rageJoaat('DiffuseSampler'), true);
  }));
  assert.equal(result.shaders[0].diffuseTextureName, 'remap');
  assert.equal(result.shaders[0].textureUvChannel, 0);
  assert.equal(result.shaders[0].usesUv1ForLivery, false);
});

test('the same texture bound to primary and secondary samplers uses the secondary livery channel', async () => {
  const result = await parseRsc7BinaryArchive('shared-name.yft', editedFixture((view, bytes) => {
    bytes[0x310] = 3;
    bytes[0x380] = 0;
    view.setUint32(0x388, 0x50000400, true);
    view.setUint32(0x3b0, rageJoaat('DiffuseSampler'), true);
    view.setUint32(0x3b4, rageJoaat('DiffuseSampler2'), true);
    view.setUint32(0x3b8, rageJoaat('diffuseColor'), true);
  }));
  assert.equal(result.shaders[0].textureSampler, 'DiffuseSampler2');
  assert.equal(result.meshes[0].textureUvChannel, 1);
});

test('consolidation never invents UV1 for another source mesh on the same bone and material', async () => {
  const buffer = editedFixture((view, bytes) => {
    view.setUint32(0x3b4, rageJoaat('DiffuseSampler2'), true);
    bytes.set(bytes.slice(0x600, 0x698), 0xb00);
    bytes.set(bytes.slice(0x700, 0x740), 0xc00);
    bytes.set(bytes.slice(0x800, 0x810), 0xe00);
    view.setUint32(0xb18, 0x50000c00, true);
    view.setUint16(0xb70, 20, true);
    view.setUint16(0xc08, 20, true);
    view.setUint32(0xc10, 0x60000200, true);
    view.setUint32(0xc20, 0x60000200, true);
    view.setUint32(0xc30, 0x50000e00, true);
    view.setUint32(0xe00, (1 << 0) | (1 << 3) | (1 << 6), true);
    view.setUint16(0xe04, 20, true);
    bytes[0xe07] = 3;
    for (let v = 0; v < 3; v++) bytes.set(bytes.slice(4096 + v * 28, 4096 + v * 28 + 20), 4096 + 0x200 + v * 20);
    view.setUint32(0xa08, 0x50000b00, true);
    view.setUint16(0x910, 2, true); view.setUint16(0x912, 2, true);
  });
  const raw = await parseRsc7BinaryArchive('missing-channel.yft', buffer);
  assert.equal(raw.meshes.length, 2);
  assert.equal(raw.meshes.filter((mesh) => !mesh.uvsSecondary).length, 1);
  await assert.rejects(parseUploadedVehicleBuffer('missing-channel.yft', buffer), /requires UV1/);
});

test('zero optional geometry summary counts use the explicitly referenced vertex and index buffers', async () => {
  const result = await parseRsc7BinaryArchive('zero-summary.yft', editedFixture((view) => {
    view.setUint32(0x65c, 0, true);
    view.setUint16(0x660, 0, true);
  }));
  assert.equal(result.meshes.length, 1);
  assert.equal(result.meshes[0].triangleCount, 1);
  assert.deepEqual(result.meshes[0].uvs, new Float32Array([.125,.75, .875,.75, .125,.125]));
  assert.equal(result.geometryAudit!.geometries[0].retainedTriangles, 1);
});

test('unreferenced buffers are never paired by scan order or replaced with a procedural vehicle', async () => {
  const buffer = editedFixture((view) => {
    view.setUint32(0x618, 0, true); // Buffers still exist; their geometry reference is broken.
  });
  assert.equal((await parseRsc7BinaryArchive('broken-reference.yft', buffer)).meshes.length, 0);
  await assert.rejects(parseUploadedVehicleBuffer('broken-reference.yft', buffer), /No supported, valid geometry-to-buffer references/);
});

test('inconsistent nonzero triangle summaries and mismatched index buffer counts are rejected', async () => {
  for (const edit of [
    (view: DataView) => view.setUint32(0x65c, 2, true),
    (view: DataView) => view.setUint32(0x788, 6, true),
  ]) {
    assert.equal((await parseRsc7BinaryArchive('invalid-counts.yft', editedFixture(edit))).meshes.length, 0);
  }
});

test('damaged or encrypted uploads fail explicitly instead of fabricating a successful vehicle import', async () => {
  const encrypted = new TextEncoder().encode('FXAP encrypted resource');
  await assert.rejects(parseUploadedVehicleBuffer('protected.yft', encrypted.buffer), /CFX encrypted/);
  const broken = new Uint8Array(resourceFixture()).slice(0, 64);
  await assert.rejects(parseUploadedVehicleBuffer('truncated.yft', broken.buffer), /Vehicle import failed/);
});

test('unknown vertex declarations and non-finite positions are rejected instead of guessing or inserting zeros', async () => {
  for (const edit of [
    (view: DataView) => view.setUint16(0x804, 32, true),
    (view: DataView) => view.setBigUint64(0x808, 7n | (10n << 12n) | (1n << 24n) | (5n << 28n), true),
    (view: DataView) => view.setFloat32(4096, NaN, true),
  ]) {
    const result = await parseRsc7BinaryArchive('unsupported-layout.yft', editedFixture(edit));
    assert.equal(result.meshes.length, 0);
    assert.ok(result.geometryAudit!.geometries[0].exclusions.some((item) => item.reason === 'undecodable_vertex_or_index_buffer'));
  }
});

test('an unsupported submesh prevents a misleading partial vehicle import', async () => {
  const buffer = editedFixture((view, bytes) => {
    bytes.set(bytes.slice(0x600, 0x698), 0xb00);
    bytes.set(bytes.slice(0x700, 0x740), 0xc00);
    bytes.set(bytes.slice(0x800, 0x810), 0xe00);
    view.setUint32(0xb18, 0x50000c00, true);
    view.setUint32(0xc30, 0x50000e00, true);
    view.setUint16(0xe04, 32, true);
    view.setUint32(0xa08, 0x50000b00, true);
    view.setUint16(0x910, 2, true); view.setUint16(0x912, 2, true);
  });
  assert.equal((await parseRsc7BinaryArchive('partial.yft', buffer)).meshes.length, 1);
  await assert.rejects(parseUploadedVehicleBuffer('partial.yft', buffer), /Some vehicle meshes use unsupported or invalid/);
});

test('body paint on chassis or extra skeleton bones follows the actual material, while equipment stays excluded', () => {
  const paint: ExtractedRsc7Shader = { index: 0, name: 'vehicle_paint1.sps', drawBucket: 0,
    diffuseTextureName: 'remap', liveryTextureName: 'remap', isGlass: false, isLiveryPaint: true, usesUv1ForLivery: false };
  for (const bone of ['chassis', 'extra_1', 'misc_a']) assert.equal(isRsc7MeshLiveryPaint(paint, bone, false, false), true);
  assert.equal(isRsc7MeshLiveryPaint({ ...paint, name: 'vehicle_interior2.sps', diffuseTextureName: 'sheriff_lights', liveryTextureName: 'sheriff_lights' }, 'extra_1', false, false), false);
  assert.equal(isRsc7MeshLiveryPaint({ ...paint, isLiveryPaint: false, liveryTextureName: undefined, diffuseTextureName: 'seda' }, 'chassis', false, true), false);
  assert.equal(isRsc7MeshLiveryPaint(paint, 'wheel_lf', true, true), false);
});

test('shared vertex buffers with separate index buffers retain both material geometry groups', async () => {
  const result = await parseRsc7BinaryArchive('shared.yft', editedFixture((view, bytes) => {
    bytes.set(bytes.slice(0x600, 0x698), 0xb00);
    bytes.set(bytes.slice(0x780, 0x7b0), 0xc00);
    view.setUint32(0xb38, 0x50000c00, true);
    view.setUint32(0xc10, 0x60000120, true);
    for (let i = 0; i < 3; i++) view.setUint16(4096 + 0x120 + i * 2, i, true);
    view.setUint32(0xa08, 0x50000b00, true);
    view.setUint16(0x910, 2, true); view.setUint16(0x912, 2, true);
  }));
  assert.equal(result.meshes.reduce((sum, mesh) => sum + mesh.triangleCount, 0), 2);
  assert.ok(result.geometryAudit!.geometries.every((geometry) => geometry.retainedTriangles === 1));
});

test('different submeshes with identical bounds are not mistaken for lower LODs', async () => {
  const result = await parseRsc7BinaryArchive('same-bounds.yft', editedFixture((view, bytes) => {
    bytes.set(bytes.slice(0x600, 0x698), 0xb00);
    bytes.set(bytes.slice(0x700, 0x740), 0xc00);
    bytes.set(bytes.slice(4096, 4096 + 3 * 28), 4096 + 0x200);
    view.setUint32(0xb18, 0x50000c00, true);
    view.setUint32(0xc10, 0x60000200, true); view.setUint32(0xc20, 0x60000200, true);
    bytes.set(bytes.slice(0x900, 0x930), 0xd00);
    view.setUint32(0xd08, 0x50000e00, true); view.setUint32(0xd20, 0x50000e10, true);
    view.setUint32(0xe00, 0x50000b00, true);
  }));
  assert.equal(result.meshes.reduce((sum, mesh) => sum + mesh.triangleCount, 0), 2);
  assert.equal(result.geometryAudit!.geometries.filter((geometry) => geometry.exclusions.length).length, 0);
});

test('LOD exclusion requires actual drawable model lists and selects the highest available level', () => {
  const view = new DataView(new ArrayBuffer(4096));
  const ptr = (at: number, to: number) => view.setUint32(at, 0x50000000 + to, true);
  ptr(0x110, 0x800); view.setFloat32(0x12c, 5, true);
  for (const [field, list, array, model] of [[0x150, 0x300, 0x400, 0x600], [0x158, 0x320, 0x420, 0x700]]) {
    ptr(field, list); ptr(list, array); ptr(array, model);
    view.setUint16(list + 8, 1, true); view.setUint16(list + 10, 1, true);
  }
  const groups = readDrawableModelLods(view, 4096, new Set([0x600, 0x700]));
  assert.deepEqual(groups.map((group) => [group.lod, group.selected, group.modelOffsets]), [['high', true, [0x600]], ['medium', false, [0x700]]]);
  assert.deepEqual(readDrawableModelLods(view, 4096, new Set([0x600])), [], 'Malformed/unrecognised model references must not establish LOD membership');
});

test('invalid authored UV values stay identifiable instead of becoming invented zero coordinates', async () => {
  const result = await parseRsc7BinaryArchive('invalid-uv.yft', editedFixture((view) => {
    view.setUint16(4096 + 16, 0x7e00, true); // Half-float NaN.
  }));
  assert.equal(result.meshes[0].hasAuthoredUvs, true);
  assert.ok(result.meshes[0].uvs.some(Number.isNaN));
});

test('native import reports lower LOD exclusions through actual drawable membership', async () => {
  const result = await parseRsc7BinaryArchive('lod.yft', editedFixture((view, bytes) => {
    bytes.set(bytes.slice(0x600, 0x698), 0xb00);
    bytes.set(bytes.slice(0x700, 0x740), 0xc00);
    bytes.set(bytes.slice(4096, 4096 + 3 * 28), 4096 + 0x200);
    view.setUint32(0xb18, 0x50000c00, true);
    view.setUint32(0xc10, 0x60000200, true); view.setUint32(0xc20, 0x60000200, true);
    bytes.set(bytes.slice(0x900, 0x930), 0xd00);
    view.setUint32(0xd08, 0x50000e00, true); view.setUint32(0xd20, 0x50000e10, true);
    view.setUint32(0xe00, 0x50000b00, true);
    const ptr = (at: number, to: number) => view.setUint32(at, 0x50000000 + to, true);
    ptr(0xf10, 0x100); view.setFloat32(0xf2c, 5, true);
    for (const [field, list, array, model] of [[0xf50,0xe40,0xe60,0x900], [0xf58,0xe80,0xea0,0xd00]]) {
      ptr(field, list); ptr(list, array); ptr(array, model);
      view.setUint16(list + 8, 1, true); view.setUint16(list + 10, 1, true);
    }
  }));
  assert.equal(result.meshes.reduce((sum, mesh) => sum + mesh.triangleCount, 0), 1);
  assert.deepEqual(result.geometryAudit!.geometries.flatMap((geometry) => geometry.exclusions), [{ reason: 'lower_lod_in_verified_drawable_list', triangles: 1 }]);
});
