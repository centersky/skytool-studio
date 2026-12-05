import { resolveTextureUvChannel, type UvChannelSelection } from '../utils/vehicleTextureMapping.ts';
import * as THREE from 'three';
import {
  computeUvProjection,
  RageMaterialSpec,
  UvProjectionMode,
  VehiclePartSpec,
  VehicleRigState,
} from '../utils/rageFormats';
import { ParsedYftPartGeometry } from '../utils/yftMeshParser';
import { computeVehicleGlobalBounds, VehicleGlobalBounds } from '../utils/liveryUvMapper';

export interface BuiltVehicleSceneNodes {
  rootGroup: THREE.Group;
  partGroups: Map<string, THREE.Group>;
  partBasePositions: Map<string, THREE.Vector3>;
  partMeshes: Map<string, THREE.Mesh[]>;
  materialsMap: Map<string, THREE.MeshPhysicalMaterial>;
  editModeOverlayGroup: THREE.Group;
  uvSeamOverlayGroup: THREE.Group;
}

export function disposeVehicleScene(nodes: BuiltVehicleSceneNodes): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>(nodes.materialsMap.values());
  nodes.rootGroup.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (mesh.geometry) geometries.add(mesh.geometry);
    if (mesh.material) for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) materials.add(material);
    if (mesh.userData.boundYtdMaterial) materials.add(mesh.userData.boundYtdMaterial);
  });
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) material.dispose();
  nodes.rootGroup.removeFromParent();
}

/**
 * Builds a complete, composite multi-part GTA V vehicle hierarchy (`THREE.Group`)
 * from either one of the 3 built-in presets OR an uploaded/parsed custom `.YFT` / `.YFT.XML` / `.OBJ` vehicle model.
 */
export function buildProceduralVehicleRig(
  presetId: 'comet_s2' | 'elegy_rh8' | 'sandking_xl',
  parts: VehiclePartSpec[],
  materialSpecs: Record<string, RageMaterialSpec>,
  liveryTexture: THREE.CanvasTexture,
  carbonBumpTexture: THREE.CanvasTexture,
  tireBumpTexture: THREE.CanvasTexture,
  customPartGeometries?: Map<string, ParsedYftPartGeometry>
): BuiltVehicleSceneNodes {
  const rootGroup = new THREE.Group();
  rootGroup.name = `rage_frag_${presetId}`;

  const materialsMap = new Map<string, THREE.MeshPhysicalMaterial>();
  for (const [id, spec] of Object.entries(materialSpecs)) {
    const mat = createThreeMaterialFromSpec(spec, liveryTexture, carbonBumpTexture, tireBumpTexture);
    materialsMap.set(id, mat);
  }

  const partGroups = new Map<string, THREE.Group>();
  const partBasePositions = new Map<string, THREE.Vector3>();
  const partMeshes = new Map<string, THREE.Mesh[]>();
  const editModeOverlayGroup = new THREE.Group();
  editModeOverlayGroup.name = 'blender_edit_mode_overlay';
  rootGroup.add(editModeOverlayGroup);

  const uvSeamOverlayGroup = new THREE.Group();
  uvSeamOverlayGroup.name = 'blender_uv_seam_overlay';
  rootGroup.add(uvSeamOverlayGroup);

  // Helper to register a part group and apply UV projection
  const registerPart = (
    partId: string,
    basePos: THREE.Vector3,
    meshes: THREE.Mesh[],
    subMaterialOverrides?: Map<THREE.Mesh, string>
  ) => {
    const spec = parts.find((p) => p.id === partId);
    const group = new THREE.Group();
    group.name = partId;
    group.position.copy(basePos);
    group.userData.partId = partId;

    const matId = spec?.materialId || 'mat_paint_primary';
    const primaryMat = materialsMap.get(matId) || materialsMap.values().next().value!;

    for (const mesh of meshes) {
      mesh.userData.partId = partId;
      mesh.castShadow = true;
      mesh.receiveShadow = true;

      const overrideId = subMaterialOverrides?.get(mesh);
      mesh.material = overrideId && materialsMap.has(overrideId) ? materialsMap.get(overrideId)! : primaryMat;

      if (!mesh.userData.preserveCustomNormals) {
        mesh.geometry.computeVertexNormals();
      }
      applyPartUvProjectionToMesh(
        mesh,
        spec?.uvProjection || 'smart_livery',
        materialSpecs[matId]?.uvScale ?? 1,
        materialSpecs[matId]?.uvOffsetU ?? 0,
        materialSpecs[matId]?.uvOffsetV ?? 0,
        materialSpecs[matId]?.uvRotationDeg ?? 0,
        'material'
      );
      group.add(mesh);
    }

    partGroups.set(partId, group);
    partBasePositions.set(partId, basePos.clone());
    partMeshes.set(partId, meshes);
    rootGroup.add(group);
  };

  const globalBounds: VehicleGlobalBounds | undefined =
    customPartGeometries && customPartGeometries.size > 0
      ? computeVehicleGlobalBounds(Array.from(customPartGeometries.values()))
      : undefined;

  // Build each part in `parts` from either `customPartGeometries` or standard Blender default Cube
  for (const part of parts) {
    const customGeo = customPartGeometries?.get(part.id);
    if (customGeo) {
      const bufGeo = new THREE.BufferGeometry();
      bufGeo.setAttribute(
        'position',
        new THREE.BufferAttribute(new Float32Array(customGeo.positions), 3)
      );
      bufGeo.setAttribute(
        'normal',
        new THREE.BufferAttribute(new Float32Array(customGeo.normals), 3)
      );
      bufGeo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(customGeo.uvs), 2));
      if (customGeo.uvsSecondary && customGeo.uvsSecondary.length === customGeo.uvs.length) {
        bufGeo.setAttribute(
          'uv2',
          new THREE.BufferAttribute(new Float32Array(customGeo.uvsSecondary), 2)
        );
      }
      if (customGeo.indices) {
        bufGeo.setIndex(new THREE.BufferAttribute(customGeo.indices, 1));
      }
      const mesh = new THREE.Mesh(bufGeo);
      mesh.userData.preserveCustomNormals = true;
      mesh.userData.isImportedVehicleMesh = true;
      mesh.userData.boneName = customGeo.boneName || part.boneName || part.id;
      mesh.userData.globalBounds = globalBounds;
      mesh.userData.diffuseTextureName = customGeo.diffuseTextureName;
      mesh.userData.authoredShader = customGeo.authoredShader;
      mesh.userData.liveryTextureName = customGeo.liveryTextureName;
      mesh.userData.isLiveryPaint = customGeo.isLiveryPaint;
      mesh.userData.textureUvChannel = customGeo.textureUvChannel;
      mesh.userData.textureSampler = customGeo.textureSampler;
      // Missing UVs stay collapsed until an explicit unwrap/remap action.
      mesh.userData.baseGlobalUvs = new Float32Array(customGeo.uvs);
      if (customGeo.uvsSecondary && customGeo.uvsSecondary.length === customGeo.uvs.length) {
        mesh.userData.baseSecondaryUvs = new Float32Array(customGeo.uvsSecondary);
      }
      registerPart(part.id, new THREE.Vector3(0, 0.02, 0), [mesh]);
    } else if (part.id === 'Cube' || part.boneName === 'Cube') {
      const boxGeo = new THREE.BoxGeometry(1.6, 1.6, 1.6);
      const mesh = new THREE.Mesh(boxGeo);
      mesh.userData.boneName = 'Cube';
      registerPart(part.id, new THREE.Vector3(0, 0.8, 0), [mesh]);
    }
  }

  return {
    rootGroup,
    partGroups,
    partBasePositions,
    partMeshes,
    materialsMap,
    editModeOverlayGroup,
    uvSeamOverlayGroup,
  };
}

/**
 * Rebuilds the Blender Edit Mode Vertex Points (`THREE.Points`) & Edge Wireframe (`THREE.LineSegments`)
 * overlay on the currently selected vehicle part when `interactionMode === 'EDIT'`.
 */
/** Generated helpers own their cloned geometry/materials, never vehicle buffers. */
function clearGeneratedOverlay(group: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>(), materials = new Set<THREE.Material>();
  for (const child of group.children) child.traverse(object => {
    if (object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.Points) {
      geometries.add(object.geometry);
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material);
    }
  });
  group.clear();
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) material.dispose();
}

export function updateBlenderEditModeOverlay(
  nodes: BuiltVehicleSceneNodes,
  selectedPartId: string,
  isEditMode: boolean
): void {
  const overlay = nodes.editModeOverlayGroup;
  clearGeneratedOverlay(overlay);

  if (!isEditMode) return;

  const partGroup = nodes.partGroups.get(selectedPartId);
  const meshes = nodes.partMeshes.get(selectedPartId);
  if (!partGroup || !meshes || !partGroup.visible) return;

  const wireMat = new THREE.LineBasicMaterial({
    color: 0x38bdf8,
    depthTest: true,
    transparent: true,
    opacity: 0.85,
  });

  const pointsMat = new THREE.PointsMaterial({
    color: 0xff8800,
    size: 0.055,
    sizeAttenuation: true,
  });

  for (const mesh of meshes) {
    const wireGeo = new THREE.WireframeGeometry(mesh.geometry);
    const lines = new THREE.LineSegments(wireGeo, wireMat);
    lines.position.copy(partGroup.position).add(mesh.position);
    lines.rotation.copy(partGroup.rotation);
    lines.scale.copy(partGroup.scale);
    overlay.add(lines);

    const pts = new THREE.Points(mesh.geometry.clone(), pointsMat);
    pts.position.copy(partGroup.position).add(mesh.position);
    pts.rotation.copy(partGroup.rotation);
    pts.scale.copy(partGroup.scale);
    overlay.add(pts);
  }
}

/**
 * Builds the 3D UV Seam & Distortion Visualization Overlay on the 3D Viewport when toggled in Texture Paint workspace.
 * Highlights UV island seam boundaries in Blender Seam Red (`#FF3B30`) and UV distortion edges on the selected part.
 */
export function updateUvSeamOverlay(
  nodes: BuiltVehicleSceneNodes,
  selectedPartId: string,
  showUvSeamGrid: boolean
): void {
  const overlay = nodes.uvSeamOverlayGroup;
  clearGeneratedOverlay(overlay);

  if (!showUvSeamGrid) return;

  const seamLineMat = new THREE.LineBasicMaterial({
    color: 0xff3b30,
    depthTest: true,
    transparent: true,
    opacity: 0.95,
  });

  const distortionGridMat = new THREE.LineBasicMaterial({
    color: 0x38bdf8,
    depthTest: true,
    transparent: true,
    opacity: 0.35,
  });

  nodes.partMeshes.forEach((meshes, partId) => {
    const partGroup = nodes.partGroups.get(partId);
    if (!partGroup || !partGroup.visible) return;
    const isSelected = partId === selectedPartId;

    for (const mesh of meshes) {
      const posAttr = mesh.geometry.getAttribute('position');
      const uvAttr = mesh.geometry.getAttribute('uv');
      if (!posAttr || !uvAttr) continue;

      const seamPositions: number[] = [];
      const indexAttr = mesh.geometry.getIndex();
      const triCount = indexAttr ? Math.floor(indexAttr.count / 3) : Math.floor(posAttr.count / 3);
      const maxTris = Math.min(triCount, 12000);

      const checkAndPushSeamEdge = (i0: number, i1: number) => {
        const u0 = uvAttr.getX(i0);
        const v0 = uvAttr.getY(i0);
        const u1 = uvAttr.getX(i1);
        const v1 = uvAttr.getY(i1);
        const du = Math.abs(u0 - u1);
        const dv = Math.abs(v0 - v1);

        // Detect UV wrap seams, island boundary edges, or high UV stretch across an edge
        const isBorderUv =
          u0 <= 0.015 ||
          u0 >= 0.985 ||
          v0 <= 0.015 ||
          v0 >= 0.985 ||
          Math.abs(v0 - 0.34) < 0.018 ||
          Math.abs(v0 - 0.66) < 0.018;
        const isDiscontinuousSeam = du > 0.16 || dv > 0.16;

        if (isDiscontinuousSeam || isBorderUv) {
          seamPositions.push(
            posAttr.getX(i0),
            posAttr.getY(i0),
            posAttr.getZ(i0),
            posAttr.getX(i1),
            posAttr.getY(i1),
            posAttr.getZ(i1)
          );
        }
      };

      for (let t = 0; t < maxTris; t++) {
        const a = indexAttr ? indexAttr.getX(t * 3) : t * 3;
        const b = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
        const c = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;
        checkAndPushSeamEdge(a, b);
        checkAndPushSeamEdge(b, c);
        checkAndPushSeamEdge(c, a);
      }

      if (seamPositions.length > 0) {
        const seamGeo = new THREE.BufferGeometry();
        seamGeo.setAttribute('position', new THREE.Float32BufferAttribute(seamPositions, 3));
        const seamLines = new THREE.LineSegments(seamGeo, seamLineMat);
        seamLines.position.copy(partGroup.position).add(mesh.position);
        seamLines.rotation.copy(partGroup.rotation);
        seamLines.scale.copy(partGroup.scale).multiplyScalar(1.0015);
        overlay.add(seamLines);
      }

      if (isSelected) {
        const wireGeo = new THREE.WireframeGeometry(mesh.geometry);
        const wireLines = new THREE.LineSegments(wireGeo, distortionGridMat);
        wireLines.position.copy(partGroup.position).add(mesh.position);
        wireLines.rotation.copy(partGroup.rotation);
        wireLines.scale.copy(partGroup.scale).multiplyScalar(1.0008);
        overlay.add(wireLines);
      }
    }
  });
}

export function createThreeMaterialFromSpec(
  spec: RageMaterialSpec,
  liveryTexture: THREE.CanvasTexture,
  carbonBumpTexture: THREE.CanvasTexture,
  tireBumpTexture: THREE.CanvasTexture
): THREE.MeshPhysicalMaterial {
  const isPaint = spec.shader === 'vehicle_paint3.sps';
  const isCarbon = spec.shader === 'vehicle_carbon.sps';
  const isGlass = spec.shader === 'vehicle_vehglass.sps';
  const isTire = spec.shader === 'vehicle_tire.sps';
  const isLights = spec.shader === 'vehicle_lightsemissive.sps';

  return new THREE.MeshPhysicalMaterial({
    name: spec.id,
    side: THREE.DoubleSide,
    color: new THREE.Color(isPaint ? '#FFFFFF' : spec.baseColor),
    map: isPaint ? liveryTexture : null,
    bumpMap: isCarbon ? carbonBumpTexture : isTire ? tireBumpTexture : null,
    bumpScale: isCarbon ? 0.015 : isTire ? 0.035 : 0,
    metalness: spec.metalness,
    roughness: spec.roughness,
    clearcoat: spec.clearcoat,
    clearcoatRoughness: spec.clearcoatRoughness,
    transmission: isGlass ? spec.transmission : 0,
    transparent: isGlass,
    opacity: isGlass ? 0.65 : 1.0,
    depthWrite: !isGlass,
    ior: 1.52,
    sheen: isPaint && spec.pearlescentColor.toUpperCase() !== '#FFFFFF' && spec.pearlescentColor.toUpperCase() !== '#F8FAFC' ? 0.12 : 0,
    sheenColor: new THREE.Color(spec.pearlescentColor),
    emissive: isLights ? new THREE.Color(spec.secondaryColor) : new THREE.Color(0x000000),
    emissiveIntensity: isLights ? spec.emissiveIntensity : 0,
    wireframe: spec.wireframe,
  });
}

export function syncThreeMaterialWithSpec(
  mat: THREE.MeshPhysicalMaterial,
  spec: RageMaterialSpec,
  liveryTexture: THREE.CanvasTexture,
  carbonBumpTexture: THREE.CanvasTexture,
  tireBumpTexture: THREE.CanvasTexture,
  headlightsOn: boolean,
  shadingMode: 'pbr' | 'clay' | 'uv_checker' | 'wireframe',
  showUvSeamGrid = false
): void {
  mat.side = THREE.DoubleSide;
  if (shadingMode === 'clay') {
    mat.map = showUvSeamGrid ? liveryTexture : null;
    mat.bumpMap = null;
    mat.color.set(showUvSeamGrid ? '#FFFFFF' : '#CBD5E1');
    mat.metalness = 0.15;
    mat.roughness = 0.55;
    mat.clearcoat = 0.1;
    mat.transmission = 0;
    mat.transparent = false;
    mat.opacity = 1;
    mat.depthWrite = true;
    mat.forceSinglePass = false;
    mat.wireframe = false;
    mat.needsUpdate = true;
    return;
  }

  const isPaint = spec.shader === 'vehicle_paint3.sps';
  const isCarbon = spec.shader === 'vehicle_carbon.sps';
  const isGlass = spec.shader === 'vehicle_vehglass.sps';
  const isTire = spec.shader === 'vehicle_tire.sps';
  const isLights = spec.shader === 'vehicle_lightsemissive.sps';

  if (shadingMode === 'uv_checker') {
    mat.map = liveryTexture;
    mat.color.set('#FFFFFF');
  } else {
    mat.map = isPaint || (showUvSeamGrid && !isGlass) ? liveryTexture : null;
    mat.color.set(isPaint || (showUvSeamGrid && !isGlass) ? '#FFFFFF' : spec.baseColor);
  }

  mat.bumpMap = isCarbon ? carbonBumpTexture : isTire ? tireBumpTexture : null;
  mat.bumpScale = isCarbon ? 0.015 : isTire ? 0.035 : 0;
  mat.metalness = spec.metalness;
  mat.roughness = spec.roughness;
  mat.clearcoat = spec.clearcoat;
  mat.clearcoatRoughness = spec.clearcoatRoughness;
  mat.transmission = isGlass && shadingMode === 'pbr' ? spec.transmission : 0;
  mat.forceSinglePass = isGlass && shadingMode === 'uv_checker';
  mat.transparent = isGlass;
  mat.opacity = isGlass ? 0.65 : 1.0;
  mat.depthWrite = !isGlass;
  const pearlUpper = spec.pearlescentColor.toUpperCase();
  mat.sheen = isPaint && pearlUpper !== '#FFFFFF' && pearlUpper !== '#F8FAFC' ? 0.12 : 0;
  mat.sheenColor.set(spec.pearlescentColor);
  mat.emissive.set(isLights && headlightsOn ? spec.secondaryColor : '#000000');
  mat.emissiveIntensity = isLights && headlightsOn ? spec.emissiveIntensity : 0;
  mat.wireframe = shadingMode === 'wireframe' || spec.wireframe;
  mat.needsUpdate = true;
}

export function applyPartUvProjectionToMesh(
  mesh: THREE.Mesh,
  mode: UvProjectionMode,
  uvScale: number,
  uvOffsetU: number,
  uvOffsetV: number,
  uvRotationDeg: number,
  uvChannel: UvChannelSelection = 'material'
): void {
  const posAttr = mesh.geometry.getAttribute('position');
  const normAttr = mesh.geometry.getAttribute('normal');
  if (!posAttr) return;

  const effectiveChannel = resolveTextureUvChannel(mesh.userData, uvChannel);
  mesh.userData.uvChannel = effectiveChannel;
  const baseGlobalUvs =
    effectiveChannel === 1
      ? (mesh.userData.baseSecondaryUvs as Float32Array)
      : (mesh.userData.baseGlobalUvs as Float32Array | undefined);

  if (baseGlobalUvs && mode === 'smart_livery' && baseGlobalUvs.length === posAttr.count * 2) {
    if (uvScale === 1 && uvOffsetU === 0 && uvOffsetV === 0 && uvRotationDeg === 0) {
      mesh.geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(baseGlobalUvs), 2));
      mesh.geometry.attributes.uv.needsUpdate = true;
      return;
    }
    const outUvs = new Float32Array(baseGlobalUvs.length);
    const rad = (uvRotationDeg * Math.PI) / 180;
    const cosR = Math.cos(rad);
    const sinR = Math.sin(rad);
    for (let i = 0; i < baseGlobalUvs.length; i += 2) {
      const u0 = baseGlobalUvs[i] - 0.5;
      const v0 = baseGlobalUvs[i + 1] - 0.5;
      const ur = (u0 * cosR - v0 * sinR) * uvScale + 0.5 + uvOffsetU;
      const vr = (u0 * sinR + v0 * cosR) * uvScale + 0.5 + uvOffsetV;
      outUvs[i] = ur;
      outUvs[i + 1] = vr;
    }
    mesh.geometry.setAttribute('uv', new THREE.BufferAttribute(outUvs, 2));
    mesh.geometry.attributes.uv.needsUpdate = true;
    return;
  }

  if (mode === 'smart_livery' && mesh.userData.isImportedVehicleMesh) {
    // Missing authored channels must never fall through to UV0 or procedural unwrapping.
    mesh.geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(posAttr.count * 2), 2));
    return;
  }

  const positions = posAttr.array as Float32Array;
  const normals = normAttr ? (normAttr.array as Float32Array) : new Float32Array(positions.length);

  const uvs = computeUvProjection(
    positions,
    normals,
    mode,
    uvScale,
    uvOffsetU,
    uvOffsetV,
    uvRotationDeg,
    mesh.userData.globalBounds as VehicleGlobalBounds | undefined,
    mesh.userData.boneName as string | undefined
  );
  mesh.geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  mesh.geometry.attributes.uv.needsUpdate = true;
}

export function extractPartUvTriangles(meshes: THREE.Mesh[]): Float32Array {
  const triangles: number[] = [];

  const pushWrappedTriangle = (
    u0: number,
    v0: number,
    u1: number,
    v1: number,
    u2: number,
    v2: number
  ) => {
    if (
      !Number.isFinite(u0) ||
      !Number.isFinite(v0) ||
      !Number.isFinite(u1) ||
      !Number.isFinite(v1) ||
      !Number.isFinite(u2) ||
      !Number.isFinite(v2)
    ) {
      return;
    }
    triangles.push(u0, v0, u1, v1, u2, v2);
  };

  for (const mesh of meshes) {
    const uvAttr = mesh.geometry.getAttribute('uv');
    if (!uvAttr) continue;
    const indexAttr = mesh.geometry.getIndex();

    if (indexAttr) {
      const count = indexAttr.count;
      for (let i = 0; i + 2 < count; i += 3) {
        const a = indexAttr.getX(i);
        const b = indexAttr.getX(i + 1);
        const c = indexAttr.getX(i + 2);
        pushWrappedTriangle(
          uvAttr.getX(a),
          uvAttr.getY(a),
          uvAttr.getX(b),
          uvAttr.getY(b),
          uvAttr.getX(c),
          uvAttr.getY(c)
        );
      }
    } else {
      const count = uvAttr.count;
      for (let i = 0; i + 2 < count; i += 3) {
        pushWrappedTriangle(
          uvAttr.getX(i),
          uvAttr.getY(i),
          uvAttr.getX(i + 1),
          uvAttr.getY(i + 1),
          uvAttr.getX(i + 2),
          uvAttr.getY(i + 2)
        );
      }
    }
  }

  return new Float32Array(triangles);
}

/**
 * Extracts UV triangles across all paintable exterior vehicle body parts so the 2D UV Studio can display
 * the complete vehicle UV layout template behind the active part's UV island.
 */
export function extractAllVehicleBodyUvTriangles(
  nodes: BuiltVehicleSceneNodes,
  parts: VehiclePartSpec[]
): Float32Array {
  const exteriorLiveryMeshes: THREE.Mesh[] = [];
  const primaryBodyMeshes: THREE.Mesh[] = [];
  const allBodyMeshes: THREE.Mesh[] = [];

  for (const part of parts) {
    if (part.category === 'wheel') continue;
    const bLower = part.boneName.toLowerCase();
    if (
      bLower.startsWith('wheel_') ||
      bLower.includes('interier') ||
      bLower.includes('interior') ||
      bLower.includes('seat') ||
      bLower.includes('engine') ||
      bLower.includes('exhaust')
    ) {
      continue;
    }

    const meshes = nodes.partMeshes.get(part.id);
    if (!meshes) continue;

    for (const m of meshes) {
      allBodyMeshes.push(m);
      const isExteriorBone =
        bLower === 'karoseria' ||
        bLower === 'chassis' ||
        bLower.includes('body') ||
        bLower.startsWith('door_') ||
        bLower === 'bonnet' ||
        bLower === 'boot' ||
        bLower.includes('bumper') ||
        bLower.includes('naraznik') ||
        bLower.includes('kapota') ||
        bLower.includes('kufor') ||
        bLower.includes('dvere');

      if (m.userData.isLiveryPaint || isExteriorBone) {
        exteriorLiveryMeshes.push(m);
      }
      if (part.materialId === 'mat_paint_primary' || part.category === 'primary') {
        primaryBodyMeshes.push(m);
      }
    }
  }

  const targetMeshes =
    exteriorLiveryMeshes.length > 0
      ? exteriorLiveryMeshes
      : primaryBodyMeshes.length > 0
        ? primaryBodyMeshes
        : allBodyMeshes;

  return extractPartUvTriangles(targetMeshes);
}

/**
 * Extracts a single merged Float32Array of non-indexed vertex positions and normals from a part's Three.js meshes
 * so Blender mesh operations (Extrude, Bevel, Subdivide, Mirror X) can operate on any procedural or imported part!
 */
export function extractMergedPartPositionsAndNormals(meshes: THREE.Mesh[]): {
  positions: Float32Array;
  normals: Float32Array;
} {
  const posList: number[] = [];
  const normList: number[] = [];

  for (const m of meshes) {
    const nonIndexed = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    nonIndexed.applyMatrix4(m.matrix);
    const posAttr = nonIndexed.getAttribute('position');
    const normAttr = nonIndexed.getAttribute('normal');
    if (!posAttr) continue;
    for (let i = 0; i < posAttr.count; i++) {
      posList.push(posAttr.getX(i), posAttr.getY(i), posAttr.getZ(i));
      if (normAttr) {
        normList.push(normAttr.getX(i), normAttr.getY(i), normAttr.getZ(i));
      } else {
        normList.push(0, 1, 0);
      }
    }
  }

  return {
    positions: new Float32Array(posList),
    normals: new Float32Array(normList),
  };
}

export function updateVehicleRigKinematics(
  nodes: BuiltVehicleSceneNodes,
  parts: VehiclePartSpec[],
  rig: VehicleRigState,
  selectedPartId: string | null,
  isTransformDragging: boolean,
  dt: number,
  showWheels = true
): boolean {
  let changed = false;
  const damp = (value: number, target: number) => {
    const next = Math.abs(value-target) < 1e-5 ? target : THREE.MathUtils.damp(value,target,10,dt);
    if (next !== value) changed = true;
    return next;
  };

  for (const part of parts) {
    const group = nodes.partGroups.get(part.id);
    const basePos = nodes.partBasePositions.get(part.id);
    if (!group || !basePos) continue;

    const bName = part.boneName.toLowerCase();
    const isWheel = part.category === 'wheel' || bName.startsWith('wheel_');
    const visible = part.visible && (showWheels || !isWheel) && (part.id !== 'spoiler_gt' || rig.spoilerAttached);
    if (group.visible !== visible) changed = true;
    group.visible = visible;

    if (isTransformDragging && selectedPartId === part.id) {
      continue;
    }

    const isLeft = bName.includes('_lf') || bName.includes('_lr') || bName.includes('dside');

    const exp = rig.explodedFactor * 1.15;
    let targetX = basePos.x + part.positionOffset[0] + part.explodeVector[0] * exp;
    let targetY = basePos.y + part.positionOffset[1] + part.explodeVector[1] * exp;
    const targetZ = basePos.z + part.positionOffset[2] + part.explodeVector[2] * exp;

    if (!isWheel) {
      targetY += rig.rideHeight;
    } else {
      targetX += (isLeft ? 1 : -1) * rig.wheelTrackOffset;
    }

    group.position.x = damp(group.position.x, targetX);
    group.position.y = damp(group.position.y, targetY);
    group.position.z = damp(group.position.z, targetZ);

    let targetRotX = THREE.MathUtils.degToRad(part.rotationOffset[0]);
    let targetRotY = THREE.MathUtils.degToRad(part.rotationOffset[1]);
    let targetRotZ = THREE.MathUtils.degToRad(part.rotationOffset[2]);

    if (bName === 'bonnet' || bName === 'kapota' || bName.startsWith('bonnet_')) {
      targetRotX -= rig.hoodAngle * 0.85;
    } else if (bName === 'boot' || bName === 'kufor' || bName.startsWith('boot_')) {
      targetRotX += rig.trunkAngle * 0.8;
    } else if (bName.startsWith('door_dside')) {
      targetRotY += rig.doorLeftAngle * 1.1;
    } else if (bName.startsWith('door_pside')) {
      targetRotY -= rig.doorRightAngle * 1.1;
    } else if (isWheel) {
      const camberRad = THREE.MathUtils.degToRad(rig.wheelCamberDeg);
      targetRotZ += isLeft ? -camberRad : camberRad;
    }

    group.rotation.x = damp(group.rotation.x, targetRotX);
    group.rotation.y = damp(group.rotation.y, targetRotY);
    group.rotation.z = damp(group.rotation.z, targetRotZ);

    const wheelMult = isWheel ? rig.rimScale : 1;
    const targetScaleX = part.scaleMultiplier[0] * wheelMult;
    const targetScaleY = part.scaleMultiplier[1] * wheelMult;
    const targetScaleZ = part.scaleMultiplier[2] * wheelMult;

    group.scale.x = damp(group.scale.x, targetScaleX);
    group.scale.y = damp(group.scale.y, targetScaleY);
    group.scale.z = damp(group.scale.z, targetScaleZ);
  }
  return changed;
}

/**
 * Renders Blender / Sollumz 3D Viewport Overlays:
 * 1. Yellow Collision Bounds Wireframe (`Collisions` `.col` hulls around chassis, doors, bumpers, and wheel cylinders)
 * 2. 3D Armature Skeleton Bone Octahedrons & Parent-Child Relationship Lines (`Skeleton`)
 * 3. Blender `#FF8800` Active Object Contour Wireframe on the selected bone/mesh
 */
export function updateSollumzCollisionAndSkeletonOverlays(
  nodes: BuiltVehicleSceneNodes,
  parts: VehiclePartSpec[],
  selectedPartId: string,
  showCollisions: boolean,
  showSkeleton: boolean,
  showSelectionOutline: boolean
): void {
  const root = nodes.rootGroup;

  // 1. Clean up previous overlay groups if needed
  for (const name of ['__sollumz_collisions_overlay__', '__sollumz_skeleton_overlay__', '__blender_selection_outline__']) {
    const previous = root.getObjectByName(name);
    if (previous) { clearGeneratedOverlay(previous); previous.removeFromParent(); }
  }

  const selectedSpec = parts.find((p) => p.id === selectedPartId);
  const selectedBoneName = selectedSpec?.boneName;

  // Compute per-bone 3D bounding boxes across visible parts
  const boneBoxes = new Map<string, THREE.Box3>();
  const overallBox = new THREE.Box3();

  for (const part of parts) {
    if (!part.visible) continue;
    const meshes = nodes.partMeshes.get(part.id);
    if (!meshes || meshes.length === 0) continue;
    const bBox = boneBoxes.get(part.boneName) || new THREE.Box3();
    for (const m of meshes) {
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      if (m.geometry.boundingBox) {
        const clonedBox = m.geometry.boundingBox.clone();
        clonedBox.applyMatrix4(m.matrixWorld);
        bBox.union(clonedBox);
        overallBox.union(clonedBox);
      }
    }
    if (!bBox.isEmpty()) {
      boneBoxes.set(part.boneName, bBox);
    }
  }

  // 2. Build Yellow Collision Bounds Wireframe (`#EAB308` / `#FACC15`) like Sollumz `Collisions`
  if (showCollisions && !overallBox.isEmpty()) {
    const colGroup = new THREE.Group();
    colGroup.userData.editorOverlay = true;
    colGroup.name = '__sollumz_collisions_overlay__';
    const colMat = new THREE.LineBasicMaterial({
      color: '#FACC15',
      transparent: true,
      opacity: 0.82,
      depthTest: true,
    });

    // Overall vehicle composite collision hull (`chassis.col` / `karoseria.col`)
    const size = overallBox.getSize(new THREE.Vector3());
    const center = overallBox.getCenter(new THREE.Vector3());
    const hullGeo = new THREE.BoxGeometry(
      Math.max(0.4, size.x * 0.98),
      Math.max(0.3, size.y * 0.92),
      Math.max(0.6, size.z * 0.98),
      2,
      2,
      4
    );
    const hullWire = new THREE.LineSegments(new THREE.WireframeGeometry(hullGeo), colMat);
    hullWire.position.copy(center);
    colGroup.add(hullWire);

    // Individual collision bounds for doors, bumpers, boot, bonnet, and wheels
    for (const [bName, box] of boneBoxes.entries()) {
      const lower = bName.toLowerCase();
      const bSize = box.getSize(new THREE.Vector3());
      const bCenter = box.getCenter(new THREE.Vector3());
      if (bSize.lengthSq() < 0.005) continue;

      if (lower.startsWith('wheel_') || lower.includes('pneu')) {
        const radius = Math.max(0.2, Math.max(bSize.y, bSize.z) * 0.5);
        const width = Math.max(0.15, bSize.x);
        const cylGeo = new THREE.CylinderGeometry(radius, radius, width, 14, 1);
        cylGeo.rotateZ(Math.PI / 2);
        const cylWire = new THREE.LineSegments(new THREE.WireframeGeometry(cylGeo), colMat);
        cylWire.position.copy(bCenter);
        colGroup.add(cylWire);
      } else if (
        lower.startsWith('door_') ||
        lower === 'boot' ||
        lower === 'bonnet' ||
        lower.includes('naraznik') ||
        lower.includes('bumper') ||
        lower.includes('siren')
      ) {
        const partGeo = new THREE.BoxGeometry(bSize.x, bSize.y, bSize.z, 1, 1, 1);
        const partWire = new THREE.LineSegments(new THREE.WireframeGeometry(partGeo), colMat);
        partWire.position.copy(bCenter);
        colGroup.add(partWire);
      }
    }

    root.add(colGroup);
  }

  // 3. Build 3D Skeleton Armature Joints & Parent-Child Relationship Lines (`Skeleton`)
  if (showSkeleton && boneBoxes.size > 0) {
    const skelGroup = new THREE.Group();
    skelGroup.userData.editorOverlay = true;
    skelGroup.name = '__sollumz_skeleton_overlay__';

    const rootCenter = overallBox.isEmpty()
      ? new THREE.Vector3(0, 0.45, 0)
      : new THREE.Vector3(
          (overallBox.min.x + overallBox.max.x) * 0.5,
          overallBox.min.y + (overallBox.max.y - overallBox.min.y) * 0.35,
          (overallBox.min.z + overallBox.max.z) * 0.5
        );

    const linePoints: THREE.Vector3[] = [];
    const jointGeo = new THREE.OctahedronGeometry(0.055, 0);
    const normalJointMat = new THREE.MeshBasicMaterial({
      color: '#2ECC71',
      wireframe: true,
      depthTest: false,
    });
    const activeJointMat = new THREE.MeshBasicMaterial({
      color: '#FF8800',
      wireframe: true,
      depthTest: false,
    });

    // Root `chassis` bone joint
    const rootJoint = new THREE.Mesh(jointGeo, normalJointMat);
    rootJoint.position.copy(rootCenter);
    rootJoint.scale.setScalar(1.35);
    skelGroup.add(rootJoint);

    for (const [bName, box] of boneBoxes.entries()) {
      const bCenter = box.getCenter(new THREE.Vector3());
      const isSelectedBone = bName === selectedBoneName;
      const joint = new THREE.Mesh(jointGeo, isSelectedBone ? activeJointMat : normalJointMat);
      joint.position.copy(bCenter);
      if (isSelectedBone) joint.scale.setScalar(1.4);
      skelGroup.add(joint);

      linePoints.push(rootCenter.clone(), bCenter.clone());
    }

    if (linePoints.length >= 2) {
      const relLineGeo = new THREE.BufferGeometry().setFromPoints(linePoints);
      const relLineMat = new THREE.LineBasicMaterial({
        color: '#10B981',
        transparent: true,
        opacity: 0.85,
        depthTest: false,
      });
      const relLines = new THREE.LineSegments(relLineGeo, relLineMat);
      skelGroup.add(relLines);
    }

    root.add(skelGroup);
  }

  // 4. Build Blender Orange (`#FF8800`) Active Object Contour Highlight on the selected bone/part
  if (showSelectionOutline && selectedBoneName) {
    const selGroup = new THREE.Group();
    selGroup.userData.editorOverlay = true;
    selGroup.name = '__blender_selection_outline__';
    const outlineMat = new THREE.LineBasicMaterial({
      color: '#FF8800',
      transparent: true,
      opacity: 0.65,
      depthTest: true,
    });

    // Highlight all visible meshes belonging to the selected part (or selected bone)
    const targetParts = parts.filter(
      (p) => p.visible && (p.id === selectedPartId || p.boneName === selectedBoneName)
    );
    for (const tp of targetParts) {
      const meshes = nodes.partMeshes.get(tp.id) || [];
      const partGrp = nodes.partGroups.get(tp.id);
      for (const m of meshes) {
        if (m.geometry.attributes.position && m.geometry.attributes.position.count <= 95000) {
          const edgesGeo = new THREE.EdgesGeometry(m.geometry, 32);
          const edgesLine = new THREE.LineSegments(edgesGeo, outlineMat);
          if (partGrp) {
            edgesLine.position.copy(partGrp.position);
            edgesLine.rotation.copy(partGrp.rotation);
            edgesLine.scale.copy(partGrp.scale);
          }
          selGroup.add(edgesLine);
        }
      }
    }

    root.add(selGroup);
  }
}

