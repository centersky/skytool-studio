import * as THREE from 'three';
import type { ElsExtraPreview } from '../utils/elsToNonEls.ts';
import type { BuiltVehicleSceneNodes } from './vehicleBuilder.ts';

export const ELS_EXTRA_LABEL_WIDTH = 130;
export const ELS_EXTRA_LABEL_HEIGHT = 22;

interface LabelAnchor { bone: string; x: number; y: number }
interface PlacedLabel extends LabelAnchor { left: number; top: number }
type ViewportMeshes = Pick<BuiltVehicleSceneNodes, 'partMeshes'>;

export function placeElsExtraLabels(anchors: LabelAnchor[], width: number, height: number): PlacedLabel[] {
  const padding = 6, gap = 4;
  const maxLeft = width - ELS_EXTRA_LABEL_WIDTH - padding;
  const maxTop = height - ELS_EXTRA_LABEL_HEIGHT - padding;
  if (maxLeft < padding || maxTop < padding) return [];

  const placed: PlacedLabel[] = [];
  for (const anchor of anchors) {
    const left = THREE.MathUtils.clamp(anchor.x - ELS_EXTRA_LABEL_WIDTH / 2, padding, maxLeft);
    const preferred = anchor.y - ELS_EXTRA_LABEL_HEIGHT - 25;
    const distance = (y: number) => y <= preferred ? preferred - y : height + y - preferred;
    const candidates = [
      preferred,
      anchor.y + 10,
      ...placed.flatMap(other => [other.top - ELS_EXTRA_LABEL_HEIGHT - gap, other.top + ELS_EXTRA_LABEL_HEIGHT + gap]),
    ].map(y => THREE.MathUtils.clamp(y, padding, maxTop))
      .sort((a, b) => distance(a) - distance(b));
    const top = candidates.find(y => (y <= preferred || y >= anchor.y + 10) && placed.every(other =>
      Math.abs(left - other.left) >= ELS_EXTRA_LABEL_WIDTH + gap
      || Math.abs(y - other.top) >= ELS_EXTRA_LABEL_HEIGHT + gap));
    if (top !== undefined) placed.push({ ...anchor, left, top });
  }
  return placed;
}

function isVisible(mesh: THREE.Object3D): boolean {
  for (let object: THREE.Object3D | null = mesh; object; object = object.parent) {
    if (!object.visible) return false;
  }
  return true;
}

export function findVisibleElsExtra(hits: readonly THREE.Intersection[], bones: ReadonlyMap<string, string>): string | undefined {
  for (const { object, face } of hits) {
    if (!(object instanceof THREE.Mesh) || !isVisible(object)) continue;
    const bone = object.userData.boneName;
    const extra = object.userData.isImportedVehicleMesh && typeof bone === 'string' && bones.get(bone.toLowerCase());
    if (extra) return extra;
    const surface = Array.isArray(object.material) ? object.material[face?.materialIndex ?? 0] : object.material;
    if (!(surface?.transparent || surface instanceof THREE.MeshPhysicalMaterial && surface.transmission > 0)) break;
  }
}

/** Diagnostic render pass over the exact imported mesh buffers. Owns only the overlay material. */
export function createElsExtraOverlay() {
  const group = new THREE.Group();
  group.name = 'els_extra_selection_overlay';
  group.userData.editorOverlay = true;
  const material = new THREE.MeshBasicMaterial({
    color: '#FF9A33', transparent: true, opacity: .73, depthTest: false, depthWrite: false,
    side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false,
  });
  const meshesByBone = new Map<string, { source: THREE.Mesh; highlight: THREE.Mesh }[]>();
  const point = new THREE.Vector3();
  let boundNodes: ViewportMeshes | null = null;
  let boundTargets: ElsExtraPreview[] | null = null;

  return {
    group,
    update(nodes: ViewportMeshes | null, targets: ElsExtraPreview[] | null, camera: THREE.Camera, width: number, height: number) {
      if (nodes !== boundNodes || targets !== boundTargets) {
        group.clear();
        meshesByBone.clear();
        boundNodes = nodes;
        boundTargets = targets;
        for (const target of targets ?? []) meshesByBone.set(target.bone.toLowerCase(), []);
        if (meshesByBone.size && nodes) for (const meshes of nodes.partMeshes.values()) for (const source of meshes) {
          if (!source.userData.isImportedVehicleMesh || typeof source.userData.boneName !== 'string') continue;
          const entry = meshesByBone.get(source.userData.boneName.toLowerCase());
          if (!entry || !source.geometry.getAttribute('position')?.count) continue;
          const highlight = new THREE.Mesh(source.geometry, material);
          highlight.name = source.userData.boneName;
          highlight.matrixAutoUpdate = false;
          highlight.renderOrder = 100;
          group.add(highlight);
          entry.push({ source, highlight });
        }
      }

      if (!meshesByBone.size) return [];
      const anchors: LabelAnchor[] = [];
      camera.updateMatrixWorld();
      for (const target of targets ?? []) {
        let closest = Infinity, anchor: LabelAnchor | undefined;
        for (const { source, highlight } of meshesByBone.get(target.bone.toLowerCase()) ?? []) {
          highlight.visible = isVisible(source);
          if (!highlight.visible) continue;
          source.updateWorldMatrix(true, false);
          highlight.matrix.copy(source.matrixWorld);
          highlight.matrixWorldNeedsUpdate = true;
          if (!source.geometry.boundingBox) source.geometry.computeBoundingBox();
          source.geometry.boundingBox?.getCenter(point);
          point.applyMatrix4(source.matrixWorld).project(camera);
          if (Math.abs(point.x) > 1 || Math.abs(point.y) > 1 || point.z < -1 || point.z > 1 || point.z >= closest) continue;
          closest = point.z;
          anchor = { bone: target.bone, x: (point.x + 1) * width / 2, y: (1 - point.y) * height / 2 };
        }
        if (anchor) anchors.push(anchor);
      }
      return placeElsExtraLabels(anchors, width, height);
    },
    dispose() {
      group.removeFromParent();
      group.clear();
      meshesByBone.clear();
      material.dispose();
    },
  };
}
