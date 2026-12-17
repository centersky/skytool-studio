import { DataUtils } from 'three';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { computeRsc7SegmentSize, inflateRsc7Stream, parseRsc7BinaryArchive } from '../src/utils/rsc7BinaryParser.ts';
import { parseUploadedVehicleBuffer } from '../src/utils/yftMeshParser.ts';
import { transformPoint, type Vec3 } from '../src/utils/sirenBoneTransform.ts';

const files = process.argv.slice(2);
if (!files.length) throw new Error('Usage: npm run verify:models -- vehicle.yft [other-vehicle.yft ...]');
const destination = path.resolve(process.env.VERIFY_OUTPUT_DIR || '.local/import-verification');
await mkdir(destination, { recursive: true });
const reports: unknown[] = [];
for (const file of files) {
  const bytes = await readFile(file);
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const raw = await parseRsc7BinaryArchive(path.basename(file), buffer);
  const model = await parseUploadedVehicleBuffer(path.basename(file), buffer);
  assert.equal(model.extractionMode, 'RSC7_EXACT_GEOMETRY', 'Procedural replacements are not valid vehicle imports');
  assert.ok(raw.geometryAudit?.geometries.length, 'Every native mesh must have an explicit geometry-to-buffer reference');
  const header = new DataView(buffer);
  const systemSize = computeRsc7SegmentSize(header.getUint32(8, true));
  const resource = await inflateRsc7Stream(bytes, systemSize + computeRsc7SegmentSize(header.getUint32(12, true)));
  assert.ok(resource);
  const view = new DataView(resource.buffer, resource.byteOffset, resource.byteLength);
  const pointer = (at: number) => {
    assert.equal(view.getUint32(at + 4, true), 0);
    const low = view.getUint32(at, true), segment = low >>> 28;
    assert.ok(segment === 5 || segment === 6);
    return (segment === 6 ? systemSize : 0) + (low & 0x0fffffff);
  };
  const bits = new Float32Array(3), integers = new Uint32Array(bits.buffer);
  const vertexKey = (x: number, y: number, z: number) => {
    assert.ok(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z), 'Non-finite source position');
    bits.set([x === 0 ? 0 : x, y === 0 ? 0 : y, z === 0 ? 0 : z]);
    return Array.from(integers, (value) => value.toString(16)).join(',');
  };
  const uvKey = (u: number, v: number) => {
    bits.set([u === 0 ? 0 : u, v === 0 ? 0 : v, 0]);
    return `${integers[0].toString(16)},${integers[1].toString(16)}`;
  };
  const sourceTriangles = new Map<string, number>();
  let zeroSummaryCounts = 0;
  const layouts = new Set<string>();
  for (const geometry of raw.geometryAudit!.geometries) {
    assert.equal(geometry.sourceTriangles, geometry.retainedTriangles + geometry.exclusions.reduce((sum, item) => sum + item.triangles, 0));
    if (!geometry.retainedTriangles) continue;
    const at = geometry.geometryOffset, vb = pointer(at + 0x18), ib = pointer(at + 0x38);
    const vertexData = pointer(vb + (view.getBigUint64(vb + 0x10, true) === 0n ? 0x20 : 0x10));
    const indexData = pointer(ib + 0x10), count = view.getUint32(vb + 0x18, true), stride = view.getUint16(vb + 8, true);
    const declaration = pointer(vb + 0x30);
    layouts.add(`${stride}:${view.getUint32(declaration, true).toString(16)}:${view.getBigUint64(declaration + 8, true).toString(16)}`);
    if (view.getUint32(at + 0x5c, true) === 0) zeroSummaryCounts++;
    assert.equal(view.getUint32(at + 0x58, true), view.getUint32(ib + 8, true));
    const flags = view.getUint32(declaration, true), types = view.getBigUint64(declaration + 8, true);
    const channels = new Map<number, { offset: number; type: number }>();
    let offset = 0;
    for (let channel = 0; channel < 16; channel++) {
      if (!(flags & (1 << channel))) continue;
      const type = Number((types >> BigInt(channel * 4)) & 15n);
      channels.set(channel, { offset, type });
      const size = [0, 4, 4, 8, 0, 8, 12, 16, 4, 4, 4][type];
      assert.ok(size, `Verification needs a known declared vertex type ${type}`);
      offset += size;
    }
    assert.equal(offset, stride);
    const sourceUv = (base: number, channel: number) => {
      const declaration = channels.get(channel);
      if (!declaration) return '-';
      assert.ok(declaration.type === 1 || declaration.type === 5, 'Verification requires declared Half2/Float2 UVs');
      const at = base + declaration.offset;
      const half = declaration.type === 1;
      const u = half ? DataUtils.fromHalfFloat(view.getUint16(at, true)) : view.getFloat32(at, true);
      const v = half ? DataUtils.fromHalfFloat(view.getUint16(at + 2, true)) : view.getFloat32(at + 4, true);
      return uvKey(u, 1 - v);
    };
    const boneIndex = geometry.modelOffset === undefined ? 0 : view.getUint8(geometry.modelOffset + 0x2b);
    const rigidBind = boneIndex > 0 && !channels.has(2) && view.getUint16(at + 0x72, true) !== 1
      ? raw.bones[boneIndex]?.worldBind
      : undefined;
    const vertices = Array.from({ length: count }, (_, index) => {
      const p = vertexData + index * stride;
      const local: Vec3 = [view.getFloat32(p, true), view.getFloat32(p + 4, true), view.getFloat32(p + 8, true)];
      const [x, y, z] = rigidBind ? transformPoint(local, rigidBind) : local;
      return `${vertexKey(-x, z, y)}/${sourceUv(p, 6)}/${sourceUv(p, 7)}`;
    });
    for (let triangle = 0; triangle < geometry.sourceTriangles; triangle++) {
      const indices = [0, 1, 2].map((corner) => view.getUint16(indexData + (triangle * 3 + corner) * 2, true));
      if (indices.some((index) => index >= count)) continue;
      const key = `${geometry.shaderIndex}/${indices.map((index) => vertices[index]).sort().join('|')}`;
      sourceTriangles.set(key, (sourceTriangles.get(key) || 0) + 1);
    }
  }
  let verifiedTriangles = 0;
  for (const mesh of raw.meshes) {
    for (let triangle = 0; triangle < mesh.triangleCount; triangle++) {
      const vertices = [0, 1, 2].map((corner) => {
        const index = mesh.indices[triangle * 3 + corner] * 3;
        const v = index / 3 * 2;
        return `${vertexKey(mesh.positions[index], mesh.positions[index + 1], mesh.positions[index + 2])}/${mesh.hasAuthoredUvs ? uvKey(mesh.uvs[v], mesh.uvs[v + 1]) : '-'}/${mesh.uvsSecondary ? uvKey(mesh.uvsSecondary[v], mesh.uvsSecondary[v + 1]) : '-'}`;
      });
      const key = `${mesh.shaderIndex}/${vertices.sort().join('|')}`, remaining = sourceTriangles.get(key) || 0;
      assert.ok(remaining > 0, `Triangle ${triangle} in ${mesh.boneName} does not exist in its source material/index buffer`);
      sourceTriangles.set(key, remaining - 1);
      verifiedTriangles++;
    }
  }
  assert.equal(verifiedTriangles, raw.geometryAudit!.geometries.reduce((sum, geometry) => sum + geometry.retainedTriangles, 0));
  let preservedUvVertices = 0;
  let wheelInstances = 0;
  const wheelSources = raw.meshes.filter(mesh => mesh.isWheelMesh);
  if (wheelSources.length && raw.meshes.some(mesh => !mesh.isWheelMesh)) {
    for (const corner of ['wheel_lf', 'wheel_rf', 'wheel_lr', 'wheel_rr']) for (const [index, source] of wheelSources.entries()) {
      const part = model.parts.find(part => part.id === (index ? `${corner}_${index}` : corner));
      assert.ok(part, `Missing wheel source ${index} at ${corner}`);
      assert.equal(part.authoredShader, source.shaderName); assert.equal(part.diffuseTextureName, source.diffuseTextureName);
      assert.equal(part.textureSampler, source.textureSampler); assert.equal(part.textureUvChannel, source.textureUvChannel);
      assert.equal(part.hasAuthoredUvs, source.hasAuthoredUvs); assert.equal(part.triangleCount, source.triangleCount);
      assert.deepEqual(part.uvs, source.uvs); assert.deepEqual(part.uvsSecondary, source.uvsSecondary);
      assert.deepEqual(part.nativeUvSources, source.nativeUvSources);
      const expected = new Uint32Array(source.indices);
      if (corner === 'wheel_rf' || corner === 'wheel_rr') for (let i = 0; i < expected.length; i += 3) {
        const second = expected[i + 1]; expected[i + 1] = expected[i + 2]; expected[i + 2] = second;
      }
      assert.deepEqual(part.indices, expected); wheelInstances++;
    }
  }
  for (const [index, mesh] of raw.meshes.filter((mesh) => !mesh.isWheelMesh).entries()) {
    const part = model.parts.find((part) => part.id === `${mesh.boneName}_${index}`);
    assert.ok(part, `Missing source mesh ${mesh.boneName}_${index}`);
    assert.equal(part.triangleCount, mesh.triangleCount);
    assert.equal(part.diffuseTextureName, mesh.diffuseTextureName);
    assert.equal(part.liveryTextureName, mesh.liveryTextureName);
    assert.equal(part.textureUvChannel, mesh.textureUvChannel);
    assert.equal(part.textureSampler, mesh.textureSampler);
    assert.deepEqual(part.uvs, mesh.uvs);
    assert.deepEqual(part.uvsSecondary, mesh.uvsSecondary);
    preservedUvVertices += mesh.uvs.length / 2;
  }
  const report = { file: path.resolve(file), extractionMode: model.extractionMode,
    explicitGeometryReferences: raw.geometryAudit!.geometries.length, zeroSummaryCounts, layouts: [...layouts],
    rawMeshes: raw.meshes.length, sceneParts: model.parts.length, wheelInstances, verifiedSourceIndexTriangles: verifiedTriangles,
    sceneTriangles: model.parts.reduce((sum, part) => sum + part.triangleCount, 0), preservedUvVertices,
    skeletonBones: raw.bones.length, targets: model.uvLayoutAnalysis?.paintableTextureTargets,
    exclusions: raw.geometryAudit!.geometries.filter((geometry) => geometry.exclusions.length),
    note: 'Every retained source triangle was matched bit-for-bit to its referenced position/index buffer, UV0, UV1 and material. Triangle winding may be normalized; UV arrays remain identical.' };
  reports.push(report);
  await writeFile(path.join(destination, `${path.basename(file)}-verified.json`), JSON.stringify(report, null, 2));
  console.log(`${path.basename(file)}: ${verifiedTriangles} source triangles verified, ${model.parts.length} scene parts, ${layouts.size} vertex layouts, ${zeroSummaryCounts} omitted summary counts.`);
}
await writeFile(path.join(destination, 'models-report.json'), JSON.stringify({ completed: true, reports }, null, 2));
