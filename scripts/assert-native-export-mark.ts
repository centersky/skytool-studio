import assert from 'node:assert/strict';
import { computeRsc7SegmentSize, inflateRsc7Stream } from '../src/utils/rsc7BinaryParser.ts';
import { readNativeExportMark } from '../src/utils/skytoolExportMark.ts';

async function open(bytes: Uint8Array) {
  const header = new DataView(bytes.buffer, bytes.byteOffset, 16);
  const system = computeRsc7SegmentSize(header.getUint32(8, true));
  const graphics = computeRsc7SegmentSize(header.getUint32(12, true));
  const data = await inflateRsc7Stream(bytes, system + graphics);
  assert.ok(data && data.length === system + graphics);
  return { system, data };
}

export async function assertNativeExportMark(source: Uint8Array, output: Uint8Array) {
  const before = await open(source), after = await open(output);
  assert.equal(readNativeExportMark(after.data.subarray(0, after.system)), 'SKYTOOL');
  const drawable = new DataView(before.data.buffer, before.data.byteOffset, before.system).getUint32(0x30, true) & 0x0fffffff;
  const namePointer = drawable + 0x130;
  for (const [from, to] of [[0, 8], [16, namePointer], [namePointer + 8, before.system]]) {
    assert.ok(Buffer.from(before.data.subarray(from, to)).equals(after.data.subarray(from, to)), 'Original native system payload changed outside the allowed pointers.');
  }
  assert.ok(Buffer.from(before.data.subarray(before.system)).equals(after.data.subarray(after.system)), 'Original native graphics payload changed.');
}
