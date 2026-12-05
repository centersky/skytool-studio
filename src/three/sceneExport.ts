import * as THREE from 'three';
import { generateWavefrontObj } from '../utils/rageFormats.ts';
import type { RageMaterialSpec, VehiclePartSpec } from '../utils/rageFormats.ts';
import type { BuiltVehicleSceneNodes } from './vehicleBuilder.ts';

/** Exports the visible viewport meshes with their current transforms, indices, and UVs. */
export function exportSceneToWavefrontObj(
  vehicleName: string,
  nodes: BuiltVehicleSceneNodes,
  parts: VehiclePartSpec[],
  materials: Record<string, RageMaterialSpec>
): { obj: string; mtl: string } {
  const meshes: Parameters<typeof generateWavefrontObj>[1] = [];
  nodes.rootGroup.updateWorldMatrix(true, true);

  for (const part of parts) {
    const group = nodes.partGroups.get(part.id);
    if (!part.visible || !group?.visible) continue;
    const material = materials[part.materialId] || Object.values(materials)[0];
    if (!material) continue;

    for (const [index, mesh] of (nodes.partMeshes.get(part.id) || []).entries()) {
      if (!mesh.visible || !mesh.geometry.getAttribute('position')) continue;
      const geometry = mesh.geometry.clone();
      try {
        geometry.applyMatrix4(mesh.matrixWorld);
        if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();
        const positions = geometry.getAttribute('position');
        const normals = geometry.getAttribute('normal');
        const uvs = geometry.getAttribute('uv');
        const positionArray = new Float32Array(positions.count * 3);
        const normalArray = new Float32Array(positions.count * 3);
        const uvArray = new Float32Array(positions.count * 2);
        for (let i = 0; i < positions.count; i++) {
          positionArray.set([positions.getX(i), positions.getY(i), positions.getZ(i)], i * 3);
          normalArray.set([normals.getX(i), normals.getY(i), normals.getZ(i)], i * 3);
          if (uvs) uvArray.set([uvs.getX(i), uvs.getY(i)], i * 2);
        }

        const indices = geometry.getIndex();
        let indexArray = indices
          ? Uint32Array.from({ length: indices.count }, (_, i) => indices.getX(i))
          : undefined;
        // Preserve front-face winding when a part has a negative scale / mirror transform.
        if (mesh.matrixWorld.determinant() < 0) {
          indexArray ??= Uint32Array.from({ length: positions.count }, (_, i) => i);
          for (let i = 0; i + 2 < indexArray.length; i += 3) {
            [indexArray[i + 1], indexArray[i + 2]] = [indexArray[i + 2], indexArray[i + 1]];
          }
        }

        meshes.push({
          name: index === 0 ? part.boneName : `${part.boneName}_${index + 1}`,
          materialName: material.id,
          baseColorHex: material.baseColor,
          positions: positionArray,
          normals: normalArray,
          uvs: uvArray,
          indices: indexArray,
        });
      } finally {
        geometry.dispose();
      }
    }
  }

  if (meshes.length === 0) throw new Error('No visible mesh geometry to export');
  return generateWavefrontObj(vehicleName, meshes);
}
