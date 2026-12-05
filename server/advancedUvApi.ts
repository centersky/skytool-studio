import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { isSafeAssetName, vehicleAssetKey } from '../src/utils/readyToPaint.ts';
import { applyNativeUvEdits, inspectAdvancedUv } from './nativeUv.ts';

export async function advancedUvRequest(input: Uint8Array) {
  let total = 0, count = 0;
  const files = unzipSync(input, { filter: (file) => {
    total += file.originalSize; count++;
    if (!isSafeAssetName(file.name) || total > 192 * 1024 * 1024 || count > 5) throw new Error('Invalid or oversized native UV request.');
    return true;
  } });
  if (!files['manifest.json'] || files['manifest.json'].length > 4 * 1024 * 1024) throw new Error('Missing or oversized native UV manifest.');
  const request = JSON.parse(strFromU8(files['manifest.json']));
  if (request.version !== 1 || !['inspect', 'apply'].includes(request.action) || !Array.isArray(request.models) || request.models.length < 1 || request.models.length > 2
    || new Set(request.models).size !== request.models.length) throw new Error('Invalid native UV operation.');
  const key = vehicleAssetKey(String(request.models[0]));
  if (!request.models.every((name: string) => typeof name === 'string' && isSafeAssetName(name) && /\.yft$/i.test(name)
    && vehicleAssetKey(name) === key && files[name]?.length)) throw new Error('Supply an unambiguous original YFT model pair.');
  const models = request.models.map((name: string) => ({ name, bytes: files[name] }));
  if (request.action === 'inspect') {
    const current = request.edits?.length ? (await applyNativeUvEdits(models, request.edits)).assets : models;
    return { inspection: await inspectAdvancedUv(current) };
  }
  const result = await applyNativeUvEdits(models, request.edits);
  const output = Object.fromEntries(result.assets.map(asset => [asset.name, asset.bytes]));
  output['native-uv-report.json'] = strToU8(JSON.stringify(result.report, null, 2));
  return { bytes: zipSync(output, { level: 1 }) };
}
