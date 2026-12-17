import { zip, unzipSync, zipSync, strToU8 } from 'fflate';
import type { OriginalVehicleAsset } from './readyToPaint';
import type { EmergencyInspection, EmergencyColorEdit } from './emergencyLights';
import { EMPTY_EMERGENCY_CONTROLS, type EmergencyControls } from './emergencyConfiguration';
import { packageFiveMResourceEntries } from './fivemResourcePack';
import { postZipWithChunking, readHttpErrorMessage } from './chunkedUploadClient';
import { markNativeModelsForDownload } from './modelExportMarkClient';

async function packZipAsync(files: Record<string, Uint8Array>, signal: AbortSignal, cancelLabel: string): Promise<Uint8Array> {
  return new Promise<Uint8Array>((resolve, reject) => {
    const abort = () => {
      stop();
      reject(new DOMException(cancelLabel, 'AbortError'));
    };
    const stop = zip(files, { level: 1 }, (error, data) => {
      signal.removeEventListener('abort', abort);
      error ? reject(error) : resolve(data);
    });
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) abort();
  });
}

async function request(
  assets: OriginalVehicleAsset[],
  activeModel: string,
  action: 'inspect' | 'export',
  signal: AbortSignal,
  edits: EmergencyColorEdit[] = [],
  assetFingerprint?: string,
  acknowledgeShared = false,
  matchShade = false,
  controls: EmergencyControls = EMPTY_EMERGENCY_CONTROLS,
  options: {
    changedFilesOnly?: boolean;
    fivemResourceLayout?: boolean;
    metaOnly?: boolean;
    metaContext?: {
      boneNames?: string[];
      sirenSettingId?: number | null;
      detectedSirenSlots?: number[];
    };
  } = {}
) {
  signal.throwIfAborted();
  const changedFilesOnly = options.changedFilesOnly ?? (action === 'export');
  const fivemResourceLayout = options.fivemResourceLayout ?? false;
  const metaOnly = options.metaOnly === true;
  const files: Record<string, Uint8Array> = Object.fromEntries(assets.map(a => [a.name, new Uint8Array(a.buffer)]));
  files['manifest.json'] = strToU8(JSON.stringify({
    version: 1,
    action,
    activeModel,
    files: assets.map(a => a.name),
    edits,
    assetFingerprint,
    acknowledgeShared,
    matchShade,
    controls,
    changedFilesOnly,
    fivemResourceLayout,
    ...(metaOnly ? { metaOnly: true, metaContext: options.metaContext } : {}),
  }));
  const packed = await packZipAsync(files, signal, 'Light operation cancelled');
  signal.throwIfAborted();
  const response = await postZipWithChunking(
    '/api/emergency-lights',
    packed,
    signal,
    action === 'inspect' ? 'emergency.inspect' : 'emergency.export',
    { retryOnConflict: true, cancelLabel: 'Light operation cancelled' }
  );
  if (!response.ok) {
    throw new Error(await readHttpErrorMessage(response, 'Light operation failed. No vehicle was exported.'));
  }
  return response;
}

export async function inspectEmergencyLights(assets: OriginalVehicleAsset[], model: string, signal: AbortSignal): Promise<EmergencyInspection> {
  return (await request(assets, model, 'inspect', signal)).json();
}

export async function exportEmergencyLights(
  assets: OriginalVehicleAsset[],
  model: string,
  edits: EmergencyColorEdit[],
  inspection: EmergencyInspection,
  acknowledge: boolean,
  signal: AbortSignal,
  matchShade = false,
  controls: EmergencyControls = EMPTY_EMERGENCY_CONTROLS
) {
  if (matchShade && inspection.shadeMatchingVersion !== 1) throw new Error('Restart the local server and rescan the original vehicle to enable matching shade and brightness.');
  if (inspection.embeddedTextureVersion !== 1) throw new Error('Restart the local server and rescan the vehicle to resolve embedded YFT light textures before exporting.');
  if (inspection.patchExportVersion !== 1) throw new Error('Restart the local server and rescan before exporting a light-only update.');
  if ((controls.edits.length || controls.bpm !== undefined) && inspection.configurationVersion !== 1) throw new Error('Restart the local server and rescan before exporting flash controls.');
  return (await request(assets, model, 'export', signal, edits, inspection.assetFingerprint, acknowledge, matchShade, controls, { changedFilesOnly: true, fivemResourceLayout: false })).blob();
}

export async function exportFullVehicleResource(
  assets: OriginalVehicleAsset[],
  model: string,
  edits: EmergencyColorEdit[],
  inspection: EmergencyInspection | null,
  acknowledge: boolean,
  signal: AbortSignal,
  matchShade = false,
  controls: EmergencyControls = EMPTY_EMERGENCY_CONTROLS
): Promise<{ blob: Blob; filename: string }> {
  const hasDraft = edits.length > 0 || controls.edits.length > 0 || controls.bpm !== undefined;
  if (hasDraft) {
    if (!inspection) throw new Error('Wait for emergency light inspection to finish before exporting light changes.');
    if (matchShade && inspection.shadeMatchingVersion !== 1) throw new Error('Restart the local server and rescan the original vehicle to enable matching shade and brightness.');
    if (inspection.embeddedTextureVersion !== 1) throw new Error('Restart the local server and rescan the vehicle to resolve embedded YFT light textures before exporting.');
    if ((controls.edits.length || controls.bpm !== undefined) && inspection.configurationVersion !== 1) throw new Error('Restart the local server and rescan before exporting flash controls.');
  }

  const hasBaseYft = assets.some(a => /\.yft$/i.test(a.name) && !/_hi\.yft$/i.test(a.name));
  if (!hasBaseYft) {
    throw new Error('Supply the original base YFT before exporting; a missing companion cannot be synthesized.');
  }

  // Separate pure META/siren edits from binary YFT/YTD edits so large high-poly vehicles
  // never exceed gateway request/response limits (e.g. Cloud Run 32 MiB HTTP/1.1 cap).
  const hasBinaryEdit = edits.some(edit => {
    const light = inspection?.lights.find(item => item.id === edit.id);
    return !light || light.kind !== 'siren';
  });

  let patchZipBytes: Uint8Array;
  if (!hasBinaryEdit) {
    const metaAssets = assets.filter(a => /\.meta$/i.test(a.name));
    const boneNames = [
      ...new Set([
        ...(inspection?.lights.flatMap(l => l.boneNames || []).filter((b): b is string => Boolean(b)) || []),
        ...(inspection?.elsExtras?.map(e => e.bone).filter(Boolean) || []),
      ]),
    ];
    const detectedSirenSlots = [
      ...new Set(
        (inspection?.lights || [])
          .map(l => l.sirenIndex)
          .filter((n): n is number => typeof n === 'number' && n >= 1 && n <= 20)
      ),
    ].sort((a, b) => a - b);
    const response = await request(
      metaAssets,
      model,
      'export',
      signal,
      edits,
      inspection?.assetFingerprint,
      acknowledge,
      matchShade,
      controls,
      {
        changedFilesOnly: true,
        fivemResourceLayout: true,
        metaOnly: true,
        metaContext: {
          boneNames,
          sirenSettingId: inspection?.sirenSettingId ?? null,
          detectedSirenSlots,
        },
      }
    );
    patchZipBytes = new Uint8Array(await response.arrayBuffer());
  } else {
    const response = await request(
      assets,
      model,
      'export',
      signal,
      edits,
      inspection?.assetFingerprint,
      acknowledge,
      matchShade,
      controls,
      { changedFilesOnly: true, fivemResourceLayout: true }
    );
    patchZipBytes = new Uint8Array(await response.arrayBuffer());
  }

  if (patchZipBytes.length < 22 || patchZipBytes[0] !== 0x50 || patchZipBytes[1] !== 0x4b || patchZipBytes[2] !== 0x03 || patchZipBytes[3] !== 0x04) {
    throw new Error('Server returned an invalid ZIP archive. Please retry the export.');
  }

  // Assemble the complete FiveM resource locally by merging verified server outputs with preserved originals.
  const merged = new Map<string, Uint8Array>();
  for (const asset of assets) {
    merged.set(asset.name, new Uint8Array(asset.buffer));
  }
  const unpacked = unzipSync(patchZipBytes);
  for (const [name, data] of Object.entries(unpacked)) {
    // Replace any case-insensitive match so patched/generated files never duplicate originals.
    for (const existing of [...merged.keys()]) {
      if (existing.toLowerCase() === name.toLowerCase()) merged.delete(existing);
    }
    merged.set(name, data);
  }
  await markNativeModelsForDownload(merged, signal);
  const packaged = packageFiveMResourceEntries(model, merged, {}, { fillMissingHighDetailModel: false });
  const finalBytes = zipSync(packaged.entries, { level: 1 });
  return {
    blob: new Blob([finalBytes as Uint8Array<ArrayBuffer>], { type: 'application/zip' }),
    filename: `${packaged.resourceName}_fivem.zip`,
  };
}

export interface ElsConversionRequestOptions {
  sirenSettingId: number;
  bpm: number;
  scaleFactor: number;
  fivemResourceLayout?: boolean;
  mappings: Array<{
    sourceBone: string;
    targetSiren: number;
    color: string;
    sequencer?: number;
    intensity?: number;
  }>;
}

export async function convertElsToNonEls(
  assets: OriginalVehicleAsset[],
  activeModel: string,
  options: ElsConversionRequestOptions,
  signal: AbortSignal
): Promise<{ bytes: Uint8Array; filename: string }> {
  signal.throwIfAborted();
  // The ELS-to-Non-ELS converter never modifies YTD dictionaries; keep them local so uploads stay small.
  const uploadAssets = assets.filter(a => /\.(yft|meta)$/i.test(a.name));
  const ytdAssets = assets.filter(a => /\.ytd$/i.test(a.name));
  const wantFivemLayout = options.fivemResourceLayout === true;
  const files: Record<string, Uint8Array> = Object.fromEntries(uploadAssets.map(a => [a.name, new Uint8Array(a.buffer)]));
  files['manifest.json'] = strToU8(JSON.stringify({
    version: 1,
    action: 'convert-els',
    activeModel,
    files: uploadAssets.map(a => a.name),
    sirenSettingId: options.sirenSettingId,
    bpm: options.bpm,
    scaleFactor: options.scaleFactor,
    fivemResourceLayout: wantFivemLayout,
    ...(wantFivemLayout ? { returnChangedOnly: true } : {}),
    mappings: options.mappings,
  }));
  const packed = await packZipAsync(files, signal, 'ELS conversion cancelled');
  signal.throwIfAborted();
  let response = await postZipWithChunking(
    '/api/emergency-lights/convert-els',
    packed,
    signal,
    'emergency.export',
    { retryOnConflict: true, cancelLabel: 'ELS conversion cancelled' }
  );
  if (response.status === 404) {
    // Fallback for proxies or servers routing all emergency light actions through /api/emergency-lights.
    await response.text().catch(() => {});
    response = await postZipWithChunking(
      '/api/emergency-lights',
      packed,
      signal,
      'emergency.export',
      { retryOnConflict: true, cancelLabel: 'ELS conversion cancelled' }
    );
  }
  if (!response.ok) {
    if (response.status === 404) {
      throw new Error('The ELS conversion endpoint is not active on the running server. Restart or update the studio server and retry.');
    }
    throw new Error(await readHttpErrorMessage(response, 'ELS to Non-ELS conversion failed.'));
  }
  const cd = response.headers.get('Content-Disposition') || '';
  const match = /filename="([^"]+)"/.exec(cd);
  const filename = match?.[1] || 'vehicle_non_els.zip';
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length < 22 || bytes[0] !== 0x50 || bytes[1] !== 0x4b || bytes[2] !== 0x03 || bytes[3] !== 0x04) {
    throw new Error('Server returned an invalid ZIP archive. Please retry the conversion.');
  }

  if (wantFivemLayout) {
    const merged = new Map<string, Uint8Array>();
    for (const ytd of ytdAssets) merged.set(ytd.name, new Uint8Array(ytd.buffer));
    const unpacked = unzipSync(bytes);
    for (const [name, data] of Object.entries(unpacked)) merged.set(name, data);
    const packaged = packageFiveMResourceEntries(activeModel, merged);
    return {
      bytes: zipSync(packaged.entries, { level: 1 }),
      filename: `${packaged.resourceName}_non_els_fivem.zip`,
    };
  }

  return { bytes, filename };
}
