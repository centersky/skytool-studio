import { unzipSync } from 'fflate';
import type { VehiclePartSpec, YtdTextureEntry } from './rageFormats';
import { importedMaterialId, type OriginalVehicleAsset } from './readyToPaint';
import type { ExtractedRsc7Texture } from './rsc7BinaryParser';
import type { ParsedYftPartGeometry } from './yftMeshParser';

export interface VehicleAssetSet {
  assets: OriginalVehicleAsset[];
  meta: OriginalVehicleAsset[];
}

export interface AppliedVehicleChange {
  label: string;
  before: VehicleAssetSet;
  after: VehicleAssetSet;
  previousSirens: number[];
}

export function isSameVehicleAssetSet(a: VehicleAssetSet, b: VehicleAssetSet) {
  return a.assets === b.assets && a.meta === b.meta;
}

export function mergeAppliedVehiclePatch(current: VehicleAssetSet, zip: Uint8Array): VehicleAssetSet {
  let total = 0;
  const patch = unzipSync(zip, {
    filter: entry => {
      if (!/^[^/\\]+\.(?:yft|ytd|meta)$/i.test(entry.name)) return false;
      total += entry.originalSize;
      if (total > 320 * 1024 * 1024) throw new Error('The vehicle update exceeds the asset size limit.');
      return true;
    },
  });
  let assets = current.assets, meta = current.meta;
  const names = new Set<string>();
  const replace = (list: OriginalVehicleAsset[], name: string, bytes: Uint8Array) => {
    const lower = name.toLowerCase();
    const index = list.findIndex(asset => asset.name.toLowerCase() === lower);
    if (index >= 0) {
      const old = new Uint8Array(list[index].buffer);
      if (old.length === bytes.length && old.every((byte, i) => byte === bytes[i])) return list;
      return list.map((asset, i) => i === index ? { name: asset.name, buffer: Uint8Array.from(bytes).buffer } : asset);
    }
    return [...list, { name, buffer: Uint8Array.from(bytes).buffer }];
  };
  for (const [name, bytes] of Object.entries(patch)) {
    const key = name.toLowerCase();
    if (names.has(key) || !bytes.length) throw new Error('The validated update contains incomplete or duplicate assets.');
    names.add(key);
    if (/\.meta$/i.test(name)) meta = replace(meta, name, bytes);
    else {
      if (!current.assets.some(asset => asset.name.toLowerCase() === key)) throw new Error(`The update contains an unexpected vehicle asset (${name}).`);
      assets = replace(assets, name, bytes);
    }
  }
  if (!names.size) throw new Error('The update contains no vehicle assets.');
  return { assets, meta };
}

export function nativeTextureEntries(name: string, textures: ExtractedRsc7Texture[]): YtdTextureEntry[] {
  return textures.map(texture => ({
    id: texture.id, name: texture.name, width: texture.width, height: texture.height,
    compression: texture.formatName === 'DXT3' ? 'DXT5' : texture.formatName,
    mipLevels: texture.mipLevels, srgb: true, sourceFile: name, dataUrl: texture.dataUrl,
  }));
}

export function importedPartSpec(geometry: ParsedYftPartGeometry): VehiclePartSpec {
  return {
    id: geometry.id, name: geometry.name, boneName: geometry.boneName, category: geometry.category,
    materialId: importedMaterialId(geometry), visible: true, locked: false,
    vertexCount: geometry.vertexCount, triangleCount: geometry.triangleCount,
    uvProjection: 'smart_livery', explodeVector: geometry.explodeVector,
    positionOffset: [0, 0, 0], rotationOffset: [0, 0, 0], scaleMultiplier: [1, 1, 1],
  };
}
