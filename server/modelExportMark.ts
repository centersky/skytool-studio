import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { unzipSync, zipSync } from 'fflate';
import { isSafeAssetName, vehicleAssetKey } from '../src/utils/readyToPaint.ts';
import { runNativeAssetTool } from './nativeAssetTool.ts';

type ExportMark = { sourceSha256: string; sha256: string; mark: 'SKYTOOL'; added: boolean };
type MarkReport = { exportMarkVersion?: number; marks?: ExportMark[] };
const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const isModel = (name: string) => /\.yft$/i.test(name);

function assertNativeModel(bytes: Uint8Array) {
  if (bytes.length < 16) throw new Error('The SKYTOOL export mark requires a native PC RSC7 YFT.');
  const header = new DataView(bytes.buffer, bytes.byteOffset, 16);
  if (header.getUint32(0, true) !== 0x37435352 || header.getUint32(4, true) !== 162) {
    throw new Error('The SKYTOOL export mark requires a native PC RSC7 YFT.');
  }
}

/** Replaces model entries after every model was marked and independently reopened. */
export async function markNativeModelExports(entries: Record<string, Uint8Array>) {
  const names = Object.keys(entries).filter(isModel);
  if (!names.length || names.length > 2 || new Set(names.map(vehicleAssetKey)).size !== 1) {
    throw new Error('Supply one vehicle model and its matching hi companion for the SKYTOOL export mark.');
  }
  for (const name of names) {
    if (!isSafeAssetName(name)) throw new Error('Invalid model filename for the SKYTOOL export mark.');
    assertNativeModel(entries[name]);
  }
  const work = await mkdtemp(path.join(tmpdir(), 'skytool-model-mark-'));
  try {
    const jobs = await Promise.all(names.map(async (name, i) => {
      const input = path.join(work, `source-${i}.yft`);
      await writeFile(input, entries[name]);
      return { input, output: path.join(work, `marked-${i}.yft`) };
    }));
    const job = path.join(work, 'job.json'), report = path.join(work, 'report.json');
    await writeFile(job, JSON.stringify({ models: [], dictionaries: [], marks: jobs }));
    await runNativeAssetTool(job, report);
    const { exportMarkVersion, marks } = JSON.parse(await readFile(report, 'utf8')) as MarkReport;
    if (exportMarkVersion !== 1 || marks?.length !== names.length) {
      throw new Error('Update the native asset adapter to export models with the SKYTOOL mark.');
    }
    const marked = await Promise.all(names.map(async (name, i) => {
      const bytes = await readFile(jobs[i].output);
      if (marks[i].mark !== 'SKYTOOL' || marks[i].sourceSha256 !== hash(entries[name]) || marks[i].sha256 !== hash(bytes)) {
        throw new Error(`The SKYTOOL mark could not be verified in ${name}.`);
      }
      return { name, bytes, ...marks[i] };
    }));
    marked.forEach(({ name, bytes }) => { entries[name] = bytes; });
    return marked.map(({ bytes: _bytes, ...result }) => result);
  } finally { await rm(work, { recursive: true, force: true }); }
}

export async function markNativeModelArchive(input: Uint8Array) {
  const names = new Set<string>();
  let totalSize = 0;
  const entries = unzipSync(input, { filter: entry => {
    const key = entry.name.toLowerCase();
    totalSize += entry.originalSize;
    if (!isSafeAssetName(entry.name) || !isModel(entry.name) || names.has(key) || names.size >= 2 || totalSize > 96 * 1024 * 1024) {
      throw new Error('Invalid or oversized SKYTOOL model archive.');
    }
    names.add(key);
    return true;
  } });
  await markNativeModelExports(entries);
  return zipSync(entries, { level: 0 });
}
