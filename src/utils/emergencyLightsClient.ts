import { zip, strToU8 } from 'fflate';
import { studioFetch } from './studioCredits';
import type { OriginalVehicleAsset } from './readyToPaint';
import type { EmergencyInspection, EmergencyColorEdit } from './emergencyLights';
import { EMPTY_EMERGENCY_CONTROLS, type EmergencyControls } from './emergencyConfiguration';

async function request(assets: OriginalVehicleAsset[], activeModel: string, action: 'inspect' | 'export', signal: AbortSignal,
  edits: EmergencyColorEdit[] = [], assetFingerprint?: string, acknowledgeShared = false, matchShade = false, controls: EmergencyControls = EMPTY_EMERGENCY_CONTROLS) {
  signal.throwIfAborted();
  const files: Record<string, Uint8Array> = Object.fromEntries(assets.map(a => [a.name, new Uint8Array(a.buffer)]));
  files['manifest.json'] = strToU8(JSON.stringify({ version: 1, action, activeModel, files: assets.map(a => a.name), edits, assetFingerprint, acknowledgeShared, matchShade,
    controls, changedFilesOnly: action === 'export' }));
  const packed = await new Promise<Uint8Array>((resolve, reject) => {
    const abort = () => { stop(); reject(new DOMException('Light operation cancelled', 'AbortError')); };
    const stop = zip(files, { level: 0 }, (error, data) => {
      signal.removeEventListener('abort', abort); error ? reject(error) : resolve(data);
    });
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) abort();
  });
  signal.throwIfAborted();
  let response: Response;
  for (let attempt = 0; ; attempt++) {
    response = await studioFetch('/api/emergency-lights', { method: 'POST', headers: { 'Content-Type': 'application/zip' }, body: packed as Uint8Array<ArrayBuffer>, signal }, action === 'inspect' ? 'emergency.inspect' : 'emergency.export');
    if (response.status !== 409 || attempt >= 30) break;
    await response.text();
    await new Promise<void>((resolve, reject) => {
      const abort = () => { clearTimeout(timer); reject(new DOMException('Light operation cancelled', 'AbortError')); };
      const timer = window.setTimeout(() => { signal.removeEventListener('abort', abort); resolve(); }, 500);
      signal.addEventListener('abort', abort, { once: true }); if (signal.aborted) abort();
    });
  }
  if (!response.ok) { const error = await response.json().catch(() => null); throw new Error(error?.error || 'Light operation failed. No vehicle was exported.'); }
  return response;
}
export async function inspectEmergencyLights(assets: OriginalVehicleAsset[], model: string, signal: AbortSignal): Promise<EmergencyInspection> {
  return (await request(assets, model, 'inspect', signal)).json();
}
export async function exportEmergencyLights(assets: OriginalVehicleAsset[], model: string, edits: EmergencyColorEdit[], inspection: EmergencyInspection, acknowledge: boolean, signal: AbortSignal, matchShade = false, controls: EmergencyControls = EMPTY_EMERGENCY_CONTROLS) {
  if (matchShade && inspection.shadeMatchingVersion !== 1) throw new Error('Restart the local server and rescan the original vehicle to enable matching shade and brightness.');
  if (inspection.embeddedTextureVersion !== 1) throw new Error('Restart the local server and rescan the vehicle to resolve embedded YFT light textures before exporting.');
  if (inspection.patchExportVersion !== 1) throw new Error('Restart the local server and rescan before exporting a light-only update.');
  if ((controls.edits.length || controls.bpm !== undefined) && inspection.configurationVersion !== 1) throw new Error('Restart the local server and rescan before exporting flash controls.');
  return (await request(assets, model, 'export', signal, edits, inspection.assetFingerprint, acknowledge, matchShade, controls)).blob();
}
