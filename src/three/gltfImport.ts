import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { Mesh } from 'three';

const pendingFiles = new WeakMap<File, Promise<GLTF>>();

/** Validate once before scene replacement; the viewport reuses the same parsed asset. */
export function readStaticGltf(file: File, buffer?: ArrayBuffer): Promise<GLTF> {
  const cached = pendingFiles.get(file); if (cached) return cached;
  const pending = Promise.all([buffer || file.arrayBuffer(), import('three/addons/loaders/GLTFLoader.js')]).then(async ([bytes, { GLTFLoader }]) => {
    const asset = await new GLTFLoader().parseAsync(bytes, '');
    asset.scene.updateMatrixWorld(true);
    let meshes = 0;
    asset.scene.traverse(object => {
      const mesh = object as Mesh;
      if ((object as Mesh & { isSkinnedMesh?: boolean; isInstancedMesh?: boolean }).isSkinnedMesh || (object as Mesh & { isInstancedMesh?: boolean }).isInstancedMesh) throw new Error('Skinned or instanced glTF import is not supported. The current scene was kept.');
      if (!mesh.isMesh) return;
      const positions = mesh.geometry.getAttribute('position');
      if (!positions || positions.count < 3) throw new Error('glTF contains invalid mesh positions. The current scene was kept.');
      for (let i = 0; i < positions.count; i++) if (![positions.getX(i), positions.getY(i), positions.getZ(i)].every(Number.isFinite)) throw new Error('glTF contains non-finite positions. The current scene was kept.');
      if (!object.matrixWorld.elements.every(Number.isFinite)) throw new Error('glTF contains invalid transforms. The current scene was kept.');
      const indices = mesh.geometry.index;
      if ((indices?.count || positions.count) % 3) throw new Error('glTF has incomplete triangles. The current scene was kept.');
      if (indices) for (let i = 0; i < indices.count; i++) if (!Number.isInteger(indices.getX(i)) || indices.getX(i) < 0 || indices.getX(i) >= positions.count) throw new Error('glTF has invalid mesh indices. The current scene was kept.');
      for (const channel of ['uv', 'uv1']) {
        const uv = mesh.geometry.getAttribute(channel); if (!uv) continue;
        if (uv.count !== positions.count) throw new Error('glTF UV count does not match its vertices. The current scene was kept.');
        for (let i = 0; i < uv.count; i++) if (![uv.getX(i), uv.getY(i)].every(Number.isFinite)) throw new Error('glTF has invalid UV coordinates. The current scene was kept.');
      }
      meshes++;
    });
    if (!meshes || asset.animations.length) throw new Error('Import a static glTF containing meshes. The current scene was kept.');
    return asset;
  });
  pendingFiles.set(file, pending);
  void pending.catch(() => pendingFiles.delete(file));
  return pending;
}
