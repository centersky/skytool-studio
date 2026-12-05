import type { ParsedYftPartGeometry } from './yftMeshParser.ts';
import type { NativeUvEdit } from './advancedUv.ts';
import type { LiveryTextureTransform } from './liveryUvMapper.ts';
import type { RageMaterialSpec, VehiclePartSpec, VehicleRigState } from './rageFormats.ts';
import { createInitialMaterials } from './vehiclePresets.ts';

export interface OriginalVehicleAsset { name: string; buffer: ArrayBuffer }
export interface ReadyToPaintRequest {
  version: 1;
  mode: 'preserve' | 'advanced_uv';
  nativeUvEdits?: NativeUvEdit[];
  activeModel: string;
  models: string[];
  dictionaries: string[];
  allowNewDictionary?: boolean;
  surfaceColors?: Record<string, string>;
  geometryFingerprint: string;
  textures: Array<{ name: string; png: string }>;
  templateBackground: 'white' | 'transparent';
  templateResolution: 'original' | 2048 | 4096;
}
export const MODE_B_LIMITATION = 'General Mode B is unavailable. Use Advanced UV Editing for supported native UV/material changes; arbitrary topology, new vertex attributes and shader cloning are unsupported.';
export const vehicleAssetKey = (name: string) => name.toLowerCase().replace(/\.(yft|ytd)$/, '').replace(/_hi$/, '');
export const isSafeAssetName = (name: string) => /^[a-zA-Z0-9_+.-]+$/.test(name) && !name.includes('..') && name.length <= 128;
export const isSafeTextureName = (name: string) => /^[a-zA-Z0-9_+ .()!-]+$/.test(name) && !name.includes('..') && name.length <= 128;

export function assertOriginalDictionaryPolicy(dictionaries: string[], allowNewDictionary?: boolean): void {
  if (!dictionaries.length && allowNewDictionary !== true) throw new Error('Import the original YTD to preserve its existing textures. Creating a new dictionary requires explicitly choosing "Create a new YTD"; it cannot preserve textures that were not supplied.');
}

/** Dictionaries can have a different basename from the YFT (vehicles.meta txdName). */
export function resolvePaintDictionary(textureName: string, dictionaries: Array<{ name: string; textures: string[] }>, vehicleKey: string): string {
  const owners = dictionaries.filter((dictionary) => dictionary.textures.some((name) => name.toLowerCase() === textureName.toLowerCase()));
  if (owners.length > 1) throw new Error(`Texture ${textureName} exists in multiple dictionaries; import an unambiguous dictionary set.`);
  if (owners.length === 1) return owners[0].name;
  const matching = dictionaries.find((dictionary) => dictionary.name.toLowerCase() === `${vehicleKey}.ytd`);
  if (matching) return matching.name;
  if (dictionaries.length === 1) return dictionaries[0].name;
  if (dictionaries.length > 1) throw new Error(`Texture ${textureName} is missing from multiple supplied dictionaries. Import the intended vehicle dictionary on its own before adding this texture.`);
  return `${vehicleKey}.ytd`;
}

/** One material assignment rule for imported scenes and the authoritative export guard. */
export function importedMaterialId(part: ParsedYftPartGeometry): string {
  return part.shader === 'vehicle_vehglass.sps' ? 'mat_vehglass'
    : part.shader === 'vehicle_tire.sps' ? 'mat_tire_rubber'
    : part.shader === 'vehicle_carbon.sps' || (part.shader === 'vehicle_mesh.sps' && part.category !== 'wheel') ? 'mat_carbon_secondary'
    : part.shader === 'vehicle_lightsemissive.sps' ? 'mat_lights_emissive'
    : part.category === 'wheel' || (part.shader === 'vehicle_badges.sps' && !part.isLiveryPaint) ? 'mat_rim_alloy'
    : 'mat_paint_primary';
}

export async function sha256(bytes: Uint8Array): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>);
  return Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, '0')).join('');
}

/** Every native vertex attribute and texture binding participates; source arrays are never mutated. */
export async function fingerprintVehicleGeometry(parts: ParsedYftPartGeometry[]): Promise<string> {
  const rows = [];
  // Fingerprints must not depend on browser/OS collation (e.g. Slovak "ch").
  for (const part of [...parts].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)) {
    const buffers = [];
    for (const array of [part.positions, part.normals, part.uvs, part.uvsSecondary, part.indices]) {
      buffers.push(array ? await sha256(new Uint8Array(array.buffer, array.byteOffset, array.byteLength)) : null);
    }
    rows.push({ id: part.id, bone: part.boneName, shader: part.shader, authoredShader: part.authoredShader, category: part.category, isLiveryPaint: part.isLiveryPaint,
      diffuse: part.diffuseTextureName, livery: part.liveryTextureName, sampler: part.textureSampler, channel: part.textureUvChannel, buffers });
  }
  return sha256(new TextEncoder().encode(JSON.stringify(rows)));
}

export function getNativeExportBlockers(parts: VehiclePartSpec[], geometries: ParsedYftPartGeometry[], materials: Record<string, RageMaterialSpec>, transform: LiveryTextureTransform, rig?: VehicleRigState): string[] {
  const issues = new Set<string>();
  if (transform.uvChannel !== 'material') issues.add('Restore the material-authored UV channel.');
  if (parts.length !== geometries.length) issues.add('The object list differs from the imported model.');
  if (rig && (rig.rideHeight !== 0 || rig.wheelCamberDeg !== 0 || rig.wheelTrackOffset !== 0 || rig.rimScale !== 1 || !rig.spoilerAttached)) issues.add('Vehicle tuning or attached geometry has changed.');
  const byId = new Map(geometries.map((part) => [part.id, part]));
  const authoredMaterials = createInitialMaterials();
  for (const part of parts) {
    const geometry = byId.get(part.id), material = materials[part.materialId];
    if (!geometry || part.boneName !== geometry.boneName || part.materialId !== importedMaterialId(geometry)) issues.add('Mesh or material assignments have changed.');
    if (!part.visible || part.uvProjection !== 'smart_livery' || part.positionOffset.some(Boolean) || part.rotationOffset.some(Boolean) || part.scaleMultiplier.some((value) => value !== 1)) issues.add('Geometry, visibility, transforms or UV projection have changed.');
    if (!material || material.uvScale !== 1 || material.uvOffsetU !== 0 || material.uvOffsetV !== 0 || material.uvRotationDeg !== 0) issues.add('Material UV transforms have changed.');
    const authoredMaterial = authoredMaterials[part.materialId];
    if (material && (!authoredMaterial || material.shader !== authoredMaterial.shader || material.textureId !== authoredMaterial.textureId)) issues.add('The shader or texture assignment has changed.');
  }
  return [...issues];
}
