import { zip, unzipSync, strFromU8, strToU8 } from 'fflate';
import { studioFetch } from './studioCredits';
import type { AdvancedUvInspection, NativeUvEdit } from './advancedUv';
import type { OriginalVehicleAsset } from './readyToPaint';

export async function requestAdvancedUv(assets: OriginalVehicleAsset[], action: 'inspect' | 'apply', edits: NativeUvEdit[], signal: AbortSignal) {
  const models = assets.filter(asset => /\.yft$/i.test(asset.name));
  const files = Object.fromEntries(models.map(asset => [asset.name, new Uint8Array(asset.buffer)]));
  files['manifest.json'] = strToU8(JSON.stringify({ version: 1, action, models: models.map(asset => asset.name), edits }));
  const packed = await new Promise<Uint8Array>((resolve, reject) => {
    const stop = zip(files, { level: 1 }, (error, data) => error ? reject(error) : resolve(data));
    signal.addEventListener('abort', () => { stop(); reject(new DOMException('Cancelled', 'AbortError')); }, { once: true });
  });
  signal.throwIfAborted();
  const response = await studioFetch('/api/advanced-uv', { method: 'POST', headers: { 'Content-Type': 'application/zip' }, body: packed as Uint8Array<ArrayBuffer>, signal }, action === 'inspect' ? 'uv.inspect' : 'uv.apply');
  if (!response.ok) { const result = await response.json().catch(() => null); throw new Error(result?.error || 'Native UV operation failed; no model was changed.'); }
  if (action === 'inspect') return { inspection: await response.json() as AdvancedUvInspection };
  const output = unzipSync(new Uint8Array(await response.arrayBuffer()));
  signal.throwIfAborted();
  const modified = models.map(asset => {
    const bytes = output[asset.name]; if (!bytes) throw new Error('The modified model set is incomplete.');
    return { name: asset.name, buffer: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer };
  });
  const report = JSON.parse(strFromU8(output['native-uv-report.json']));
  return { assets: modified, report };
}
