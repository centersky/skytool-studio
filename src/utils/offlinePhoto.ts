/** Versioned, renderer-neutral snapshot. Source meshes and native archives are never edited. */
export interface PhotoBuffer { file: string; count: number; itemSize: number; sha256: string; }
export interface PhotoImage { file: string; width: number; height: number; sha256: string; pixelSha256: string; }
export interface PhotoMap { image: string; channel: string; matrix: number[]; flipY: boolean; wrapS: number; wrapT: number; colorSpace: string; }
export interface PhotoMaterial {
  id: string; name: string; type: 'pbr' | 'emission'; surface: 'standard' | 'paint' | 'glass'; emergency: boolean; color: number[]; metalness: number; roughness: number;
  clearcoat: number; clearcoatRoughness: number; ior: number; opacity: number; alphaTest: number; transparent: boolean;
  emissive: number[]; emissiveIntensity: number; normalScale: number[]; bumpScale: number; aoMapIntensity: number;
  side: number; maps: Record<string, PhotoMap>;
}
export interface PhotoMesh {
  id: string; name: string; role: 'vehicle' | 'stage'; matrix: number[]; attributes: Record<string, PhotoBuffer>;
  indices: PhotoBuffer; triangleMaterials: PhotoBuffer; materials: string[]; shader: string; sourceUvChannel: number | null; diffuseTarget: string;
}
export interface OfflinePhotoSnapshot {
  version: 1; width: 3840; height: 2160; background: 'garage' | 'studio'; light: number;
  camera: { matrix: number[]; fov: number; near: number; far: number; focus: number };
  meshes: PhotoMesh[]; materials: PhotoMaterial[]; images: PhotoImage[]; limitations: string[];
}
export interface OfflinePhotoStatus { id: string; state: 'running' | 'complete' | 'failed' | 'cancelled'; progress: string; error?: string; limitations?: string[]; }
export interface OfflinePhotoCapability { available: boolean; engine: string; reason: string; }
export const PHOTO_MAPS = ['map', 'normalMap', 'bumpMap', 'roughnessMap', 'metalnessMap', 'alphaMap', 'emissiveMap', 'aoMap', 'clearcoatMap', 'clearcoatRoughnessMap'] as const;

export function validateOfflineSnapshot(value: unknown): asserts value is OfflinePhotoSnapshot {
  const m = value as OfflinePhotoSnapshot;
  const fail = (reason: string): never => { throw new Error(`Unsupported offline photo: ${reason}`); };
  const finite = (a: unknown, size: number) => Array.isArray(a) && a.length === size && a.every(v => typeof v === 'number' && Number.isFinite(v));
  const scalar = (v: unknown, min: number, max: number) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
  if (!m || m.version !== 1 || m.width !== 3840 || m.height !== 2160) fail('expected snapshot v1 at 3840 × 2160.');
  if (!['garage', 'studio'].includes(m.background) || !scalar(m.light, .5, 1.5)) fail('invalid stage.');
  if (!m.camera || !finite(m.camera.matrix, 16) || !scalar(m.camera.fov, 1, 150) || !scalar(m.camera.near, .0001, 10) || !scalar(m.camera.far, m.camera.near, 100000) || !scalar(m.camera.focus, .01, 10000)) fail('invalid camera.');
  if (!Array.isArray(m.meshes) || !m.meshes.length || m.meshes.length > 5000 || !m.meshes.some(x => x.role === 'vehicle')) fail('no actual vehicle meshes.');
  if (!Array.isArray(m.materials) || !m.materials.length || m.materials.length > 3000 || !Array.isArray(m.images) || m.images.length > 2000) fail('invalid resources.');
  if (!Array.isArray(m.limitations) || m.limitations.length > 500 || m.limitations.some(x => typeof x !== 'string' || x.length > 2000)) fail('invalid limitations.');
  const unique = (ids: string[]) => new Set(ids).size === ids.length && ids.every(x => typeof x === 'string' && x.length > 0 && x.length <= 256);
  if (!unique(m.meshes.map(x => x.id)) || !unique(m.materials.map(x => x.id)) || !unique(m.images.map(x => x.file))) fail('duplicate resource identity.');
  const file = (path: string) => typeof path === 'string' && /^(?:buffers|images)\/[a-zA-Z0-9_-]+\.(?:bin|png)$/.test(path);
  const hash = (x: string) => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);
  const materials = new Map(m.materials.map(x => [x.id, x])), images = new Set(m.images.map(x => x.file));
  for (const image of m.images) if (!file(image.file) || !image.file.endsWith('.png') || !scalar(image.width, 1, 16384) || !Number.isInteger(image.width) || !scalar(image.height, 1, 16384) || !Number.isInteger(image.height) || image.width * image.height > 67_108_864 || !hash(image.sha256) || !hash(image.pixelSha256)) fail('invalid image.');
  for (const material of m.materials) {
    if ('registrationPreview' in material || material.name === 'Runtime registration preview') fail('Generated registration previews were removed. Reload the vehicle before rendering.');
    if (!['pbr', 'emission'].includes(material.type) || !['standard', 'paint', 'glass'].includes(material.surface) || typeof material.emergency !== 'boolean' || !finite(material.color, 3) || !finite(material.emissive, 3) || !finite(material.normalScale, 2) || typeof material.name !== 'string') fail('invalid material.');
    for (const key of ['metalness', 'roughness', 'clearcoat', 'clearcoatRoughness', 'opacity', 'alphaTest'] as const) if (!scalar(material[key], 0, 1)) fail(`invalid ${key}.`);
    if (!scalar(material.ior, 1, 3) || !scalar(material.emissiveIntensity, 0, 1000) || !scalar(material.bumpScale, -10, 10) || !scalar(material.aoMapIntensity, 0, 10) || ![0, 1, 2].includes(material.side)) fail('unsupported material parameter.');
    if (!material.maps || Object.keys(material.maps).some(key => !PHOTO_MAPS.includes(key as typeof PHOTO_MAPS[number]))) fail('unsupported map.');
    for (const binding of Object.values(material.maps)) if (!images.has(binding.image) || !/^uv[0-3]?$/.test(binding.channel) || !finite(binding.matrix, 9) || ![1000, 1001, 1002].includes(binding.wrapS) || ![1000, 1001, 1002].includes(binding.wrapT) || binding.wrapS !== binding.wrapT || !['srgb', ''].includes(binding.colorSpace)) fail('unsupported map binding/wrapping.');
  }
  if (m.images.reduce((total, image) => total + image.width * image.height * 4, 0) > 512 * 1024 * 1024) fail('decoded texture pixels exceed the 512 MiB budget.');
  let vertices = 0, triangles = 0;
  const buffer = (b: PhotoBuffer, size: number) => b && file(b.file) && b.file.endsWith('.bin') && b.itemSize === size && Number.isInteger(b.count) && b.count > 0 && b.count < 30_000_000 && hash(b.sha256);
  for (const mesh of m.meshes) {
    if (!['vehicle', 'stage'].includes(mesh.role) || !finite(mesh.matrix, 16) || typeof mesh.shader !== 'string' || typeof mesh.diffuseTarget !== 'string' || !Array.isArray(mesh.materials) || !mesh.materials.length || mesh.materials.some(id => !materials.has(id))) fail('invalid mesh.');
    if (!mesh.attributes || !buffer(mesh.attributes.position, 3) || !buffer(mesh.attributes.normal, 3) || mesh.attributes.normal.count !== mesh.attributes.position.count || !buffer(mesh.indices, 1) || mesh.indices.count % 3 || !buffer(mesh.triangleMaterials, 1) || mesh.triangleMaterials.count !== mesh.indices.count / 3) fail('invalid triangle buffers.');
    for (const [name, b] of Object.entries(mesh.attributes)) if (!/^(position|normal|uv[0-3]?)$/.test(name) || !buffer(b, ['position', 'normal'].includes(name) ? 3 : 2) || b.count !== mesh.attributes.position.count) fail('invalid vertex attribute.');
    for (const id of mesh.materials) for (const binding of Object.values(materials.get(id)!.maps)) if (!mesh.attributes[binding.channel]) fail(`missing ${binding.channel} on ${mesh.name}.`);
    vertices += mesh.attributes.position.count; triangles += mesh.indices.count / 3;
  }
  if (vertices > 8_000_000 || triangles > 8_000_000) fail('geometry exceeds offline transfer budget.');
}
