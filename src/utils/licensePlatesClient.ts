import { strToU8, zipSync } from 'fflate';
import { postZipWithChunking, readHttpErrorMessage } from './chunkedUploadClient';
import type { PlateInspection, PlateMount } from './licensePlates';
import type { OriginalVehicleAsset } from './readyToPaint';

async function request(action: 'inspect' | 'export', model: OriginalVehicleAsset, assets: OriginalVehicleAsset[], signal: AbortSignal, mounts?: PlateMount[]) {
  const entries = Object.fromEntries(assets.map(asset => [asset.name, new Uint8Array(asset.buffer)]));
  const packed = zipSync({ ...entries, 'manifest.json': strToU8(JSON.stringify({ action, model: model.name, mounts })) }, { level: 0 });
  const response = await postZipWithChunking('/api/license-plates', packed, signal, action === 'export' ? 'vehicle.export' : null, { retryOnConflict: true });
  if (!response.ok) throw new Error(await readHttpErrorMessage(response, 'Could not process the Slovak license plate.'));
  return response;
}

export async function inspectLicensePlates(model: OriginalVehicleAsset, signal: AbortSignal): Promise<PlateInspection> {
  return (await request('inspect', model, [model], signal)).json();
}

export async function applyLicensePlates(model: OriginalVehicleAsset, assets: OriginalVehicleAsset[], mounts: PlateMount[], signal: AbortSignal) {
  return new Uint8Array(await (await request('export', model, assets, signal, mounts)).arrayBuffer());
}
