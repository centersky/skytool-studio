import * as THREE from 'three';
import type { RageMaterialSpec } from '../utils/rageFormats';
import { isVehicleDecalShader } from '../utils/vehicleTextureAlpha';

export function configureVehicleColorPreview(renderer: THREE.WebGLRenderer): void {
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1;
}

function nativeGlassOpacity(transmission: number): number {
  const value = THREE.MathUtils.clamp(Number.isFinite(transmission) ? transmission : .78, 0, 1);
  // Retain the existing .65 default tint at the studio's .78 transmission setting.
  return value <= .78 ? THREE.MathUtils.lerp(1, .65, value / .78) : THREE.MathUtils.lerp(.65, 0, (value - .78) / .22);
}

/** Keep an imported mesh's map local, including when its authored texture is missing. */
export function bindImportedTextureMaterial(
  mesh: THREE.Mesh,
  base: THREE.MeshPhysicalMaterial,
  spec: RageMaterialSpec,
  texture: THREE.Texture | undefined,
  isLivery: boolean,
  xRay: boolean
): void {
  let material = mesh.userData.boundYtdMaterial as THREE.MeshPhysicalMaterial | undefined;
  if (!material) {
    material = base.clone();
    mesh.userData.boundYtdMaterial = material;
  }
  // A cached clone must track subsequent shader, glass, and material changes too.
  material.copy(base);
  material.map = texture || null;
  if (texture) material.color.set('#FFFFFF');
  material.sheen = 0;
  material.metalness = isLivery ? spec.metalness : Math.min(spec.metalness, 0.2);
  material.roughness = isLivery ? spec.roughness : Math.max(spec.roughness, 0.35);
  const decal = isVehicleDecalShader(mesh.userData.authoredShader);
  const shader = String(mesh.userData.authoredShader || '').toLowerCase();
  const native = Boolean(mesh.userData.isImportedVehicleMesh && shader);
  // Imported lamp atlases already encode white optics, red tails and amber indicators.
  // A shared demo-red emission must not tint every region of that authored atlas.
  if (native && texture && ['vehicle_lightsemissive.sps', 'vehicle_lights.sps'].includes(shader)) {
    material.emissive.set('#FFFFFF');
    material.emissiveMap = texture;
  }
  const glass = spec.shader === 'vehicle_vehglass.sps';
  const nativeGlass = native && glass;
  const thin = decal || nativeGlass;
  // RAGE glass is an alpha surface, not a volume requiring screen-space refraction.
  if (nativeGlass) material.transmission = 0;
  material.transparent = xRay || decal || glass;
  material.forceSinglePass = thin || xRay;
  material.opacity = xRay ? 0.48 : glass ? nativeGlass ? nativeGlassOpacity(spec.transmission) : .65 : 1;
  if (glass) material.roughness = spec.roughness;
  const masked = native && !/^vehicle_paint/.test(shader) && (thin || ['vehicle_lightsemissive.sps', 'vehicle_lights.sps', 'vehicle_emissive_alpha.sps', 'vehicle_dash_emissive.sps', 'vehicle_interior2.sps', 'vehicle_badges.sps'].includes(shader));
  material.alphaTest = masked ? 0.5 / 255 : base.alphaTest;
  material.depthWrite = !material.transparent;
  material.polygonOffset = decal;
  material.polygonOffsetFactor = decal ? -2 : 0;
  material.polygonOffsetUnits = decal ? -2 : 0;
  if (decal) { material.metalness = 0; material.clearcoat = 0; }
  // Alpha-blended glass/paint overlays cannot cast a binary opaque shadow silhouette.
  mesh.castShadow = !thin && !xRay;
  mesh.receiveShadow = !thin && !xRay;
  material.needsUpdate = true;
  mesh.material = material;
}
