import * as THREE from 'three';
import type { BuiltVehicleSceneNodes } from './vehicleBuilder';
import type { PhotoView } from '../utils/photoStudio';
import { validatePhotoDimensions, photoRenderDimensions } from '../utils/photoStudio';

export { createPhotoStage } from './photoStage';

export function photoSubjectBounds(nodes: BuiltVehicleSceneNodes, partId?: string) {
  nodes.rootGroup.updateMatrixWorld(true);
  const bounds = new THREE.Box3();
  for (const [id, meshes] of nodes.partMeshes) {
    if (partId && id !== partId) continue;
    for (const mesh of meshes) {
      let visible = true; for (let parent: THREE.Object3D | null = mesh; parent; parent = parent.parent) if (!parent.visible) visible = false;
      if (!visible) continue;
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      if (mesh.geometry.boundingBox) bounds.union(mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld));
    }
  }
  return bounds;
}

export function fitPhotoCamera(camera: THREE.PerspectiveCamera, bounds: THREE.Box3, view: PhotoView) {
  if (bounds.isEmpty()) throw new Error('No visible vehicle geometry to frame.');
  // A longer lens reduces wide-angle stretching; the session restores the editor camera.
  camera.fov = 32;
  const directions: Record<PhotoView, [number, number, number]> = {
    front: [0, .12, 1], rear: [0, .12, -1], side: [1, .12, 0], left: [-1, .12, 0],
    'front-quarter': [1, .17, 1.4], 'rear-quarter': [1, .17, -1.4],
    'front-left-quarter': [-1, .17, 1.4], 'rear-left-quarter': [-1, .17, -1.4], detail: [1, .17, 1.4],
  };
  const direction = new THREE.Vector3(...directions[view]).normalize();
  const center = bounds.getCenter(new THREE.Vector3()), right = new THREE.Vector3().crossVectors(camera.up, direction).normalize(), up = new THREE.Vector3().crossVectors(direction, right).normalize();
  const tanY = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2), tanX = tanY * camera.aspect;
  let distance = .12;
  for (const x of [bounds.min.x, bounds.max.x]) for (const y of [bounds.min.y, bounds.max.y]) for (const z of [bounds.min.z, bounds.max.z]) {
    const point = new THREE.Vector3(x, y, z).sub(center), depth = point.dot(direction);
    distance = Math.max(distance, Math.abs(point.dot(right)) / tanX + depth, Math.abs(point.dot(up)) / tanY + depth);
  }
  distance *= view === 'detail' ? 1.25 : view.includes('quarter') ? 1.09 : 1.12;
  camera.position.copy(center).addScaledVector(direction, distance); camera.zoom = 1;
  camera.near = Math.min(.1, Math.max(.005, distance / 200)); camera.far = Math.max(80, distance * 4);
  camera.lookAt(center); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  return center;
}

export function withoutPhotoHelpers<T>(scene: THREE.Scene, hiddenRoots: THREE.Object3D[], draw: () => T): T {
  const hidden: Array<[THREE.Object3D, boolean]> = [];
  scene.traverse(object => {
    if (hiddenRoots.includes(object) || object instanceof THREE.Line || object instanceof THREE.Points || object.userData.editorOverlay) {
      hidden.push([object, object.visible]); object.visible = false;
    }
  });
  try { return draw(); } finally { for (const [object, visible] of hidden) object.visible = visible; }
}

/** Snapshot callback runs synchronously; restoration precedes asynchronous PNG encoding. */
export function renderPhotoSnapshot<T>(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, width: number, height: number, draw: () => void, snapshot: () => T, resizeEffects: (width: number, height: number) => void): T {
  const gl = renderer.getContext();
  if (gl.isContextLost()) throw new Error('The graphics context is unavailable. Reload the 3D view before taking a photo.');
  validatePhotoDimensions(width, height, Math.min(renderer.capabilities.maxTextureSize, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)));
  const size = renderer.getSize(new THREE.Vector2()), ratio = renderer.getPixelRatio(), viewport = renderer.getViewport(new THREE.Vector4()), scissor = renderer.getScissor(new THREE.Vector4()), scissorTest = renderer.getScissorTest(), target = renderer.getRenderTarget(), aspect = camera.aspect;
  try {
    renderer.setRenderTarget(null); renderer.setPixelRatio(1); renderer.setSize(width, height, false);
    renderer.setViewport(0, 0, width, height); renderer.setScissorTest(false);
    camera.aspect = width / height; camera.updateProjectionMatrix(); resizeEffects(width, height);
    draw();
    if (gl.isContextLost()) throw new Error('The graphics context was lost. Try HD after reloading the 3D view.');
    return snapshot();
  } finally {
    camera.aspect = aspect; camera.updateProjectionMatrix();
    renderer.setPixelRatio(ratio); renderer.setSize(size.x, size.y, false); renderer.setRenderTarget(target);
    renderer.setViewport(viewport); renderer.setScissor(scissor); renderer.setScissorTest(scissorTest); resizeEffects(size.x, size.y);
  }
}

export async function capturePhotoPng(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, width: number, height: number, draw: () => void, resizeEffects: (width: number, height: number) => void): Promise<Blob> {
  const gl = renderer.getContext(), dimensions = photoRenderDimensions(width, height, Math.min(renderer.capabilities.maxTextureSize, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)));
  const snapshot = renderPhotoSnapshot(renderer, camera, dimensions.width, dimensions.height, draw, () => {
    const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('Photo canvas is unavailable.');
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(renderer.domElement, 0, 0, width, height); return canvas;
  }, resizeEffects);
  return new Promise((resolve, reject) => snapshot.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not encode the photo. Try HD.')), 'image/png'));
}
