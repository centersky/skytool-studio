import { zip, strToU8 } from 'fflate';
import { studioFetch } from './studioCredits';
import { renderLiveryToCanvas, preloadLayerDecalImage } from '../three/proceduralTextures';
import type { LiveryTextureTransform, VehicleUvLayoutAnalysis } from './liveryUvMapper';
import type { RageMaterialSpec, YtdTextureEntry } from './rageFormats';
import type { LiveryLayerPresetId, LiveryStampCommand, PhotoshopLiveryLayer } from './vehiclePresets';
import { normalizeTextureTarget } from './uvTemplateRenderer';
import type { OriginalVehicleAsset, ReadyToPaintRequest } from './readyToPaint';

export async function requestReadyToPaintZip(options: {
  request: Omit<ReadyToPaintRequest, 'textures'>; targets: string[]; assets: OriginalVehicleAsset[]; entries: YtdTextureEntry[];
  activeTarget: string | null; binding: { image: HTMLImageElement; targetTextureName: string | null } | null;
  paint: RageMaterialSpec; liveryPreset: LiveryLayerPresetId; stamps: LiveryStampCommand[]; layers: PhotoshopLiveryLayer[];
  transform: LiveryTextureTransform; analysis: VehicleUvLayoutAnalysis; signal: AbortSignal;
  decalTargets?: string[];
}) {
  const { signal } = options;
  const readyImage = (image: HTMLImageElement) => {
    signal.throwIfAborted();
    if (image.complete) return image.naturalWidth ? Promise.resolve(image) : Promise.reject(new Error('A livery/decal image could not be loaded.'));
    return new Promise<HTMLImageElement>((resolve, reject) => {
      const cleanup = () => { image.removeEventListener('load', loaded); image.removeEventListener('error', failed); signal.removeEventListener('abort', aborted); };
      const loaded = () => { cleanup(); resolve(image); };
      const failed = () => { cleanup(); reject(new Error('A livery/decal image could not be loaded.')); };
      const aborted = () => { cleanup(); reject(new DOMException('Export cancelled', 'AbortError')); };
      image.addEventListener('load', loaded); image.addEventListener('error', failed); signal.addEventListener('abort', aborted, { once: true });
    });
  };
  for (const layer of options.layers.filter((layer) => layer.visible && layer.imageDataUrl)) {
    const image = preloadLayerDecalImage(layer.imageDataUrl!); if (image) await readyImage(image);
  }
  const files: Record<string, Uint8Array> = Object.fromEntries(options.assets.map((asset) => [asset.name, new Uint8Array(asset.buffer)]));
  const textures = [];
  for (const [index, target] of options.targets.entries()) {
    signal.throwIfAborted();
    let image: HTMLImageElement | null = normalizeTextureTarget(options.binding?.targetTextureName || '') === normalizeTextureTarget(target) ? options.binding!.image : null;
    if (!image) {
      const source = options.entries.find((entry) => normalizeTextureTarget(entry.name) === normalizeTextureTarget(target))?.dataUrl;
      if (source) { image = new Image(); image.src = source; await readyImage(image); }
    }
    const canvas = document.createElement('canvas');
    canvas.width = image?.naturalWidth || 1024; canvas.height = image?.naturalHeight || 1024;
    const surfaceColor = options.request.surfaceColors && Object.hasOwn(options.request.surfaceColors, target) ? options.request.surfaceColors[target] : undefined;
    if (surfaceColor) { canvas.getContext('2d')!.fillStyle = surfaceColor; canvas.getContext('2d')!.fillRect(0, 0, canvas.width, canvas.height); }
    else renderLiveryToCanvas(canvas, { baseColor: options.paint.baseColor, secondaryColor: options.paint.secondaryColor, pearlescentColor: options.paint.pearlescentColor, dirtLevel: options.paint.dirtLevel,
      liveryPreset: options.liveryPreset, stamps: options.stamps, photoshopLayers: options.layers, customImage: image,
      textureTransform: normalizeTextureTarget(target) === normalizeTextureTarget(options.activeTarget || '') ? options.transform : undefined, uvAnalysis: options.analysis, targetTextureName: target,
      preserveSourceAlpha: options.decalTargets?.some(name => normalizeTextureTarget(name) === normalizeTextureTarget(target))
        || options.analysis.paintableTextureTargets?.some(item => item.preserveSourceAlpha && normalizeTextureTarget(item.textureName) === normalizeTextureTarget(target)) });
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('Livery PNG encoding failed.');
    const png = `paint-${index}.png`; files[png] = new Uint8Array(await blob.arrayBuffer()); textures.push({ name: target, png });
  }
  files['manifest.json'] = strToU8(JSON.stringify({ ...options.request, textures }));
  const packed = await new Promise<Uint8Array>((resolve, reject) => {
    const stop = zip(files, { level: 1 }, (error, data) => error ? reject(error) : resolve(data));
    signal.addEventListener('abort', () => { stop(); reject(new DOMException('Export cancelled', 'AbortError')); }, { once: true });
  });
  signal.throwIfAborted();
  const response = await studioFetch('/api/vehicle-export', { method: 'POST', headers: { 'Content-Type': 'application/zip' }, body: packed as Uint8Array<ArrayBuffer>, signal }, 'vehicle.export');
  if (!response.ok) { const error = await response.json().catch(() => null); throw new Error(error?.error || 'Vehicle validation failed. No assets were exported.'); }
  const blob = await response.blob();
  signal.throwIfAborted();
  return { blob, filename: response.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1] || 'ready_to_paint_vehicle.zip' };
}
