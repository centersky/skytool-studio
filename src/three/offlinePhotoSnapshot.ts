import * as THREE from 'three';
import { zipSync, strToU8 } from 'fflate';
import type { BuiltVehicleSceneNodes } from './vehicleBuilder';
import { photoSurfaceMaterial } from './photoLook';
import { withPhotoStageView } from './photoStageVisibility';
import { photoSubjectBounds } from './photoStudio';
import { encodeRgbaPng } from '../utils/pngEncoding';
import { PHOTO_MAPS, validateOfflineSnapshot, type OfflinePhotoSnapshot, type PhotoBuffer, type PhotoMaterial, type PhotoMesh } from '../utils/offlinePhoto';

/** Copies original arrays, including mirrors and disjoint material groups, without editing a mesh. */
export function copyPhotoMesh(mesh: THREE.Mesh, role: PhotoMesh['role'], materialIds: string[], id: string, matrix = mesh.matrixWorld) {
  if (mesh instanceof THREE.SkinnedMesh || mesh instanceof THREE.InstancedMesh || Object.keys(mesh.geometry.morphAttributes).length) throw new Error(`Offline conversion does not support skinned, instanced or morph vehicle geometry: ${mesh.name}.`);
  const geometry = mesh.geometry, position = geometry.getAttribute('position'), normal = geometry.getAttribute('normal');
  if (!position || !normal || position.itemSize !== 3 || normal.itemSize !== 3 || position.count !== normal.count) throw new Error(`Missing positions/normals on ${mesh.name}.`);
  if (Math.abs(matrix.determinant()) < 1e-12) throw new Error(`Singular mesh transform: ${mesh.name}.`);
  const arrays: Record<string, Float32Array | Uint32Array> = {};
  for (const name of ['position', 'normal', 'uv', 'uv1', 'uv2', 'uv3']) {
    const attribute = geometry.getAttribute(name); if (!attribute) continue;
    if (attribute.count !== position.count) throw new Error(`Incomplete ${name} on ${mesh.name}.`);
    const copy = new Float32Array(attribute.count * attribute.itemSize);
    for (let i = 0; i < attribute.count; i++) for (let c = 0; c < attribute.itemSize; c++) {
      const value = attribute.getComponent(i, c); if (!Number.isFinite(value)) throw new Error(`Non-finite ${name} on ${mesh.name}.`); copy[i * attribute.itemSize + c] = value;
    }
    arrays[name] = copy;
  }
  const index = geometry.index;
  if (index) for (let i = 0; i < index.count; i++) { const value = index.getX(i); if (!Number.isInteger(value) || value < 0 || value >= position.count) throw new Error(`Invalid source triangle index on ${mesh.name}.`); }
  arrays.indices = index ? Uint32Array.from({ length: index.count }, (_, i) => index.getX(i)) : Uint32Array.from({ length: position.count }, (_, i) => i);
  if (arrays.indices.length % 3 || arrays.indices.some(value => value >= position.count)) throw new Error(`Invalid triangle indices on ${mesh.name}.`);
  if (geometry.drawRange.start !== 0 || geometry.drawRange.count < arrays.indices.length) throw new Error(`Partial draw ranges are unsupported: ${mesh.name}.`);
  const triangleMaterials = new Uint32Array(arrays.indices.length / 3), assigned = new Uint8Array(triangleMaterials.length);
  if (materialIds.length > 1) {
    for (const group of geometry.groups) {
      if (group.start % 3 || group.count % 3 || group.start + group.count > arrays.indices.length || group.materialIndex === undefined || group.materialIndex >= materialIds.length) throw new Error(`Unsupported material groups: ${mesh.name}.`);
      for (let i = group.start / 3; i < (group.start + group.count) / 3; i++) { if (assigned[i]) throw new Error(`Overlapping material groups: ${mesh.name}.`); assigned[i] = 1; triangleMaterials[i] = group.materialIndex; }
    }
    if (assigned.some(x => !x)) throw new Error(`Unassigned source triangles: ${mesh.name}.`);
  }
  arrays.triangleMaterials = triangleMaterials;
  return { id, name: mesh.name || id, role, matrix: matrix.toArray(), arrays, materials: materialIds,
    shader: String(mesh.userData.authoredShader || ''), sourceUvChannel: mesh.userData.textureUvChannel ?? null,
    diffuseTarget: String(mesh.userData.diffuseTextureName || mesh.userData.liveryTextureName || '') };
}

const sha256 = async (bytes: Uint8Array) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>))).map(x => x.toString(16).padStart(2, '0')).join('');

export function smallEmergencyGeometryWarning(meshes: ReturnType<typeof copyPhotoMesh>[], materials: PhotoMaterial[]) {
  const boxes = meshes.filter(mesh => mesh.role === 'vehicle').map(mesh => ({ mesh, box: new THREE.Box3().setFromBufferAttribute(new THREE.BufferAttribute(mesh.arrays.position as Float32Array, 3)).applyMatrix4(new THREE.Matrix4().fromArray(mesh.matrix)) }));
  const whole = new THREE.Box3(); boxes.forEach(({ box }) => whole.union(box));
  const size = whole.getSize(new THREE.Vector3()), extent = Math.max(size.x, size.y, size.z);
  const emergencyIds = new Set(materials.filter(material => material.emergency).map(material => material.id));
  const small = boxes.filter(({ mesh, box }) => mesh.materials.some(id => emergencyIds.has(id)) && box.getSize(new THREE.Vector3()).length() < extent * .002);
  return small.length ? `${small.length} bound emergency meshes are smaller than 0.2% of the vehicle extent in the current source pose. Their authored size is preserved; GTA shader-driven glow/animation is not reproduced, so they may be barely visible. No enlargement, proxy lamps or sprites are added.` : null;
}

/** All GPU data and image pixels are copied synchronously before the first await. */
export async function createOfflinePhotoZip(nodes: BuiltVehicleSceneNodes, stage: THREE.Group, camera: THREE.PerspectiveCamera, settings: { background: 'garage' | 'studio'; light: number }, signal?: AbortSignal, emergencySources: ReadonlySet<THREE.Material> = new Set()) {
  const files: Record<string, Uint8Array> = {}, materials: PhotoMaterial[] = [], textureIds = new Map<THREE.Texture, string>(), materialIds = new Map<THREE.Material, string>();
  const textures: Array<{ width: number; height: number; pixels: Uint8Array; file: string }> = [];
  const limitations = new Set<string>(['Cycles translates the current supported preview PBR bindings, not the complete GTA V RAGE shader. This is not GTA/FiveM runtime equivalence.', 'The photo contains the currently visible imported geometry. Source YFT import completeness and hidden LODs are outside this rendering transfer audit.', 'Emergency lights capture one current phase on original emitter meshes; diagnostic sprites and fill lamps are excluded.']);
  const abort = () => { if (signal?.aborted) throw new DOMException('Render cancelled.', 'AbortError'); };
  const image = (texture: THREE.Texture) => {
    let id = textureIds.get(texture); if (id) return id;
    id = `images/texture_${textures.length}.png`; textureIds.set(texture, id);
    const source = texture.image as CanvasImageSource & { width: number; height: number; data?: Uint8Array };
    if (!source || !source.width || !source.height || source.width * source.height > 67_108_864) throw new Error(`Missing/unsupported source image: ${texture.name || texture.uuid}.`);
    let pixels: Uint8Array;
    if (texture instanceof THREE.DataTexture) {
      if (!(source.data instanceof Uint8Array) || texture.format !== THREE.RGBAFormat || texture.type !== THREE.UnsignedByteType) throw new Error('Offline conversion requires an RGBA8 source DataTexture.');
      pixels = source.data.slice();
    } else {
      if (typeof document === 'undefined') throw new Error('Source image pixel capture requires the browser viewport.');
      const canvas = document.createElement('canvas'); canvas.width = source.width; canvas.height = source.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true }); if (!ctx) throw new Error('Texture pixel capture is unavailable.');
      ctx.drawImage(source, 0, 0); pixels = new Uint8Array(ctx.getImageData(0, 0, canvas.width, canvas.height).data);
      canvas.width = canvas.height = 1;
    }
    textures.push({ width: source.width, height: source.height, pixels, file: id }); return id;
  };
  const material = (source: THREE.Material, mesh: THREE.Mesh) => {
    let id = materialIds.get(source); if (id) return id;
    id = `material_${materials.length}`; materialIds.set(source, id);
    if (!(source instanceof THREE.MeshStandardMaterial || source instanceof THREE.MeshBasicMaterial) || source.blending !== THREE.NormalBlending || source.vertexColors || source.wireframe) throw new Error(`Unsupported offline material on ${mesh.name}: ${source.type}.`);
    if (source.polygonOffset) limitations.add('Hardware polygon offset on authored overlay materials is not reproduced by Cycles. Original overlay geometry is retained without moving or duplicating it.');
    const unsupported = ['displacementMap', 'lightMap', 'clearcoatNormalMap', 'transmissionMap', 'thicknessMap', 'sheenColorMap', 'sheenRoughnessMap', 'iridescenceMap', 'anisotropyMap', 'specularColorMap', 'specularIntensityMap'];
    for (const key of unsupported) if ((source as any)[key]) throw new Error(`Unsupported offline ${key} on ${mesh.name}.`);
    const polished = photoSurfaceMaterial(mesh, source), p = (polished || source) as THREE.MeshPhysicalMaterial;
    try {
      if (p.transmission > 0 || p.sheen > 0 || p.iridescence > 0 || p.anisotropy > 0) throw new Error(`Unsupported physical shader extension on ${mesh.name}.`);
      if (p.normalMap && p.normalMapType !== THREE.TangentSpaceNormalMap) throw new Error(`Unsupported object-space normal map on ${mesh.name}.`);
      const basic = source instanceof THREE.MeshBasicMaterial;
      const shader = String(mesh.userData.authoredShader || '').toLowerCase();
      const surface = shader === 'vehicle_vehglass.sps' ? 'glass' : /^vehicle_paint/.test(shader) || mesh.userData.isLiveryPaint ? 'paint' : 'standard';
      const record: PhotoMaterial = { id, name: source.name, type: basic ? 'emission' : 'pbr', surface, emergency: emergencySources.has(source), color: p.color.toArray(),
        metalness: p.metalness ?? 0, roughness: p.roughness ?? .5, clearcoat: p.clearcoat ?? 0, clearcoatRoughness: p.clearcoatRoughness ?? .1, ior: p.ior ?? 1.5,
        opacity: p.opacity, alphaTest: p.alphaTest, transparent: p.transparent, side: p.side,
        emissive: p.emissive?.toArray() || [0, 0, 0], emissiveIntensity: p.emissiveIntensity ?? 0, normalScale: p.normalScale?.toArray() || [1, 1], bumpScale: p.bumpScale ?? 0, aoMapIntensity: p.aoMapIntensity ?? 1, maps: {} };
      for (const key of PHOTO_MAPS) {
        const texture = p[key] as THREE.Texture | null; if (!texture) continue;
        // Updating the original texture matrix is unnecessary: compute an independent copy.
        const matrix = texture.matrixAutoUpdate ? new THREE.Matrix3().setUvTransform(texture.offset.x, texture.offset.y, texture.repeat.x, texture.repeat.y, texture.rotation, texture.center.x, texture.center.y) : texture.matrix.clone();
        if (key === 'normalMap' && (!texture.flipY || matrix.elements[1] !== 0 || matrix.elements[3] !== 0 || matrix.elements[0] <= 0 || matrix.elements[4] <= 0 || p.bumpMap)) throw new Error(`Offline tangent normal conversion does not support this map transform or combined bump map: ${mesh.name}.`);
        record.maps[key] = { image: image(texture), channel: texture.channel === 0 ? 'uv' : `uv${texture.channel}`, matrix: matrix.toArray(), flipY: texture.flipY,
          wrapS: texture.wrapS, wrapT: texture.wrapT, colorSpace: texture.colorSpace };
      }
      materials.push(record); return id;
    } finally { polished?.dispose(); }
  };
  const copied: ReturnType<typeof copyPhotoMesh>[] = [], seen = new Set<THREE.Mesh>();
  nodes.rootGroup.updateWorldMatrix(true, true); stage.updateWorldMatrix(true, true); camera.updateWorldMatrix(true, false);
  const visible = (mesh: THREE.Object3D) => { for (let p: THREE.Object3D | null = mesh; p; p = p.parent) if (!p.visible) return false; return true; };
  for (const meshes of nodes.partMeshes.values()) for (const mesh of meshes) {
    if (!visible(mesh)) continue;
    if (seen.has(mesh)) throw new Error('Duplicate vehicle mesh registration: refusing to duplicate components.'); seen.add(mesh);
    if (!mesh.userData.isImportedVehicleMesh) throw new Error('Ultra rendering requires actual imported vehicle geometry; procedural demos are not converted.');
    const ids = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).map(m => material(m, mesh));
    copied.push(copyPhotoMesh(mesh, 'vehicle', ids, `vehicle_${copied.length}`));
    if (mesh.userData.diffuseTextureName && !(Array.isArray(mesh.material) ? mesh.material : [mesh.material]).some(m => (m as THREE.MeshStandardMaterial).map)) limitations.add(`Original diffuse texture unavailable in current preview: ${mesh.userData.diffuseTextureName}. Its existing solid material is retained; no replacement texture was generated.`);
  }
  nodes.rootGroup.traverseVisible(object => { if (object instanceof THREE.Mesh && object.userData.isImportedVehicleMesh && !seen.has(object)) throw new Error(`Unregistered imported geometry cannot be omitted: ${object.name}.`); });
  withPhotoStageView(stage, camera, photoSubjectBounds(nodes).getCenter(new THREE.Vector3()), () => stage.traverseVisible(object => {
    if (!(object instanceof THREE.Mesh)) return;
    const ids = (Array.isArray(object.material) ? object.material : [object.material]).map(m => material(m, object));
    if (object instanceof THREE.InstancedMesh) {
      for (let i = 0; i < object.count; i++) {
        const local = new THREE.Matrix4(); object.getMatrixAt(i, local);
        const mesh = new THREE.Mesh(object.geometry, object.material); mesh.name = `${object.name}_${i}`;
        copied.push(copyPhotoMesh(mesh, 'stage', ids, `stage_${copied.length}`, new THREE.Matrix4().multiplyMatrices(object.matrixWorld, local)));
      }
    } else copied.push(copyPhotoMesh(object, 'stage', ids, `stage_${copied.length}`));
  }));
  limitations.add('Camera-facing room walls and their attached fittings use the same cutaway as the live photograph. Vehicle geometry is unchanged; the remaining room is reconstructed from actual stage meshes.');
  const smallEmitterWarning = smallEmergencyGeometryWarning(copied, materials); if (smallEmitterWarning) limitations.add(smallEmitterWarning);
  const bounds = new THREE.Box3().setFromObject(nodes.rootGroup), focus = camera.position.distanceTo(bounds.getCenter(new THREE.Vector3()));
  const snapshot: OfflinePhotoSnapshot = { version: 1, width: 3840, height: 2160, ...settings, camera: { matrix: camera.matrixWorld.toArray(), fov: camera.fov, near: camera.near, far: camera.far, focus }, meshes: [], materials, images: [], limitations: [...limitations] };
  // Everything above is synchronous, so animation can resume while encoding the immutable copies.
  for (const mesh of copied) {
    abort(); const attributes: Record<string, PhotoBuffer> = {}, buffers: Record<string, PhotoBuffer> = {};
    for (const [name, array] of Object.entries(mesh.arrays)) {
      const file = `buffers/${mesh.id}_${name}.bin`, bytes = new Uint8Array(array.buffer), itemSize = ['indices', 'triangleMaterials'].includes(name) ? 1 : ['position', 'normal'].includes(name) ? 3 : 2;
      files[file] = bytes; buffers[name] = { file, count: array.length / itemSize, itemSize, sha256: await sha256(bytes) };
      if (!['indices', 'triangleMaterials'].includes(name)) attributes[name] = buffers[name];
    }
    const { arrays, ...record } = mesh; snapshot.meshes.push({ ...record, attributes, indices: buffers.indices, triangleMaterials: buffers.triangleMaterials });
  }
  for (const texture of textures) {
    abort(); const bytes = encodeRgbaPng(texture.pixels, texture.width, texture.height); files[texture.file] = bytes;
    snapshot.images.push({ file: texture.file, width: texture.width, height: texture.height, sha256: await sha256(bytes), pixelSha256: await sha256(texture.pixels) });
  }
  validateOfflineSnapshot(snapshot); abort(); files['manifest.json'] = strToU8(JSON.stringify(snapshot));
  return zipSync(files, { level: 0 });
}
