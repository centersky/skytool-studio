import assert from 'node:assert/strict';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { applyNativeUvEdits, inspectAdvancedUv } from '../server/nativeUv.ts';
import { parseUploadedVehicleBuffer } from '../src/utils/yftMeshParser.ts';
import { islandEditBlocker, islandNativeEdits, nativeIslandFaces, previewIslandTransforms, uvBounds, type UvMatrix, type VisualUvIsland } from '../src/utils/visualUv.ts';
import { getTextureUvs } from '../src/utils/vehicleTextureMapping.ts';

const modelPath = process.argv[2]; if (!modelPath) throw new Error('Supply a real vehicle YFT.');
const bytes = new Uint8Array(await readFile(modelPath)), original = bytes.slice(), name = path.basename(modelPath);
const ab = (b: Uint8Array) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
const source = await parseUploadedVehicleBuffer(name, ab(bytes)), inspection = await inspectAdvancedUv([{ name, bytes }]);
const island = source.uvLayoutAnalysis!.boneIslands!.find(item => item.partId && item.triangleIndices && !islandEditBlocker(source.parts, item as VisualUvIsland)
  && [...nativeIslandFaces(source.parts.find(part => part.id === item.partId)!, item as VisualUvIsland).keys()].every(id => inspection.components.some(component => component.id === id && !component.unsupported.length))) as VisualUvIsland;
assert.ok(island, 'No independently editable native UV island on this model');
const bounds = uvBounds(island.uvTriangles), cx = bounds.u + bounds.width / 2, cy = bounds.v + bounds.height / 2;
const angle = Math.PI / 12, c = Math.cos(angle) * .75, s = Math.sin(angle) * .75;
const matrix: UvMatrix = [c, s, -s, c, cx - c * cx + s * cy, cy - s * cx - c * cy];
const part = source.parts.find(part => part.id === island.partId)!;
const edits = islandNativeEdits(part, island, matrix, name, island.textureTarget!);
const preview = previewIslandTransforms(source.parts, [island], new Map([[island.id, matrix]]));
const result = await applyNativeUvEdits([{ name, bytes }], edits);
assert.deepEqual(bytes, original);
const reopened = await parseUploadedVehicleBuffer(name, ab(result.assets[0].bytes));
let editedCoordinates = 0, untouchedCoordinates = 0;
for (const part of source.parts) {
  const actual = reopened.parts.find(item => item.id === part.id)!; assert.ok(actual);
  assert.deepEqual(actual.positions, part.positions); assert.deepEqual(actual.indices, part.indices); assert.deepEqual(actual.normals, part.normals);
  for (const channel of [0, 1] as const) {
    const before = getTextureUvs(part, channel), after = getTextureUvs(actual, channel); if (!before) { assert.equal(after, undefined); continue; }
    const draft = preview.get(part.id), expected = draft?.channel === channel ? draft.uvs : before;
    for (let i = 0; i < before.length; i++) {
      if (expected[i] === before[i]) { assert.equal(after![i], before[i], 'Unselected island UV changed'); untouchedCoordinates++; }
      else { assert.ok(Math.abs(after![i] - expected[i]) < .001, 'Native quantization differs from the preview'); editedCoordinates++; }
    }
  }
}
assert.ok(editedCoordinates > 0); assert.ok(untouchedCoordinates > editedCoordinates);
assert.equal(result.report.independentReopen, 'passed');
for (const proof of result.report.models) assert.equal(proof.allOtherResourceBytesPreserved, true);
// Replay multiple island transforms in one native component, as consecutive saves do.
const second = islandNativeEdits(part, island, [1, 0, 0, 1, .0001, 0], name, island.textureTarget!);
await applyNativeUvEdits([{ name, bytes }], [...edits, ...second]);
const destination = path.resolve(process.env.VERIFY_OUTPUT_DIR || '.local/visual-uv-verification', path.basename(modelPath, '.yft'));
await mkdir(destination, { recursive: true }); await writeFile(path.join(destination, 'report.json'), JSON.stringify({ completed: true, model: name, island: island.id,
  editedCoordinates, untouchedCoordinates, realNativeFaceMapping: true, repeatedSaveReplay: true, report: result.report }, null, 2));
console.log(JSON.stringify({ completed: true, model: name, island: island.id, editedCoordinates, untouchedCoordinates, destination }));
