import * as THREE from 'three';
import { SK_PLATE_SIZE, type PlateInspection, type PlateMount } from '../utils/licensePlates';

type Piece = { kind: string; positions: number[]; normals: number[]; uvs: number[]; indices: number[] };
export type PlatePreview = { mounts: PlateMount[]; sourceSpace: PlateInspection['sourceSpace'] };
export type PlateSurface = { center: [number, number, number]; normal: [number, number, number]; bone: string };
const assetPath = `${import.meta.env.BASE_URL}assets/plates/`;
let templates: Promise<Piece[]> | undefined;

export async function buildPlatePreview(preview: PlatePreview) {
  templates ??= fetch(`${assetPath}sk-geometry.json`).then(response => {
    if (!response.ok) throw new Error('Slovak plate geometry failed to load.');
    return response.json() as Promise<Piece[]>;
  }).catch(error => { templates = undefined; throw error; });
  const pieces = await templates;
  const texture = await new THREE.TextureLoader().loadAsync(`${assetPath}sk-plate.png`);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const materials: Record<string, THREE.MeshBasicMaterial> = {
    frame: new THREE.MeshBasicMaterial({ color: '#101410', side: THREE.DoubleSide }),
    artwork: new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide, alphaTest: .45 }),
    registration: new THREE.MeshBasicMaterial({ color: '#eeeef1', side: THREE.DoubleSide }),
    signature: new THREE.MeshBasicMaterial({ color: '#666a66', side: THREE.DoubleSide }),
  };
  const geometries = pieces.map(piece => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(piece.positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(piece.normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(piece.uvs.map((v, i) => i % 2 ? 1 - v : v), 2));
    geometry.setIndex(piece.indices);
    return geometry;
  });
  const root = new THREE.Group();
  root.name = '__license_plate_preview__';
  const { scale, offset } = preview.sourceSpace;
  for (const mount of preview.mounts) {
    const normal = new THREE.Vector3(...mount.normal).normalize();
    const right = new THREE.Vector3(0, 1, 0).cross(normal).normalize();
    const up = new THREE.Vector3().crossVectors(normal, right);
    const group = new THREE.Group();
    group.name = `Slovak plate ${mount.side}`;
    group.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, normal));
    group.position.set(...mount.center).addScaledVector(normal, .006).multiplyScalar(scale).add(new THREE.Vector3(...offset));
    const x = mount.width / SK_PLATE_SIZE.width, y = mount.height / SK_PLATE_SIZE.height;
    group.scale.set(x * scale, y * scale, Math.min(x, y) * scale);
    for (const [i, piece] of pieces.entries()) group.add(new THREE.Mesh(geometries[i], materials[piece.kind]));
    root.add(group);
  }
  return { root, dispose() {
    root.removeFromParent();
    texture.dispose();
    for (const material of Object.values(materials)) material.dispose();
    for (const geometry of geometries) geometry.dispose();
  } };
}
