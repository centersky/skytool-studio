import * as THREE from 'three';

export interface PhotoCutawayPlane { normal: [number, number, number]; distance: number }

/** Open only the camera-side room construction, including its own fittings.
 * Synchronous and reversible: probes keep the complete room; vehicle nodes are never touched.
 */
export function withPhotoStageView<T>(stage: THREE.Group, camera: THREE.Camera, subject: THREE.Vector3, draw: () => T): T {
  stage.updateWorldMatrix(true, false); camera.updateWorldMatrix(true, false);
  const eye = stage.worldToLocal(camera.getWorldPosition(new THREE.Vector3()));
  const aim = stage.worldToLocal(subject.clone());
  const saved: Array<[THREE.Object3D, boolean]> = [];
  stage.traverse(object => {
    const plane = object.userData.photoCutaway as PhotoCutawayPlane | undefined;
    if (!plane) return;
    const normal = new THREE.Vector3(...plane.normal);
    if (eye.dot(normal) > plane.distance && aim.dot(normal) <= plane.distance) {
      saved.push([object, object.visible]); object.visible = false;
    }
  });
  try { return draw(); }
  finally { for (const [object, visible] of saved) object.visible = visible; }
}
