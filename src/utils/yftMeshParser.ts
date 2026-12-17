import { getTextureUvs, type TextureUvBinding } from './vehicleTextureMapping.ts';
import type { NativeUvSource } from './advancedUv.ts';
import {
  computeUvProjection,
  parseYftFileBuffer,
} from './rageFormats.ts';
import type {
  RageShaderId,
  YftMetadataSummary,
} from './rageFormats.ts';
import {
  findBestLiveryTexture,
  parseRsc7BinaryArchive,
} from './rsc7BinaryParser.ts';
import type {
  ExtractedRsc7Bone,
  ExtractedRsc7MeshPart,
  ExtractedRsc7Texture,
  Rsc7ParseResult,
} from './rsc7BinaryParser.ts';
import {
  computeBoneAwareGlobalVehicleUvs,
  computeVehicleGlobalBounds,
  inspectAndCorrectVehicleUvLayout,
} from './liveryUvMapper.ts';
import type { VehicleUvLayoutAnalysis } from './liveryUvMapper.ts';

export interface ParsedYftPartGeometry extends TextureUvBinding {
  nativeUvSources?: NativeUvSource[];
  authoredShader?: string;
  id: string;
  name: string;
  boneName: string;
  category: 'primary' | 'secondary' | 'accent' | 'wheel';
  shader: RageShaderId;
  diffuseTextureName?: string;
  liveryTextureName?: string;
  isLiveryPaint?: boolean;
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  uvsSecondary?: Float32Array;
  hasAuthoredUvs?: boolean;
  hasAuthoredSecondaryUvs?: boolean;
  indices?: Uint32Array;
  vertexCount: number;
  triangleCount: number;
  explodeVector: [number, number, number];
}

export interface ParsedYftVehicleModel {
  summary: YftMetadataSummary;
  vehicleTitle: string;
  parts: ParsedYftPartGeometry[];
  extractedTextures: ExtractedRsc7Texture[];
  primaryColorHex: string;
  secondaryColorHex: string;
  isPoliceOrEmergency: boolean;
  extractionMode: 'RSC7_EXACT_GEOMETRY' | 'CODEWALKER_XML' | 'WAVEFRONT_OBJ' | 'HIGH_DETAIL_YFT_RECONSTRUCTION';
  diagnosticMessage: string;
  uvLayoutAnalysis?: VehicleUvLayoutAnalysis;
  skeletonBones?: ExtractedRsc7Bone[];
  sourceSpace?: { scale: number; offset: [number, number, number] };
}

/**
 * Generates an authentic 1024x1024 UV livery texture (`<vehicleName>_sign_1`) for an imported vehicle
 * when no embedded `grcTexturePC` livery bitmap was found inside the `.yft` archive itself.
 */
function ensureImportedVehicleLiveryTexture(
  cleanBaseName: string,
  isPolice: boolean,
  existingTextures: ExtractedRsc7Texture[]
): ExtractedRsc7Texture[] {
  const bestExisting = findBestLiveryTexture(existingTextures, true);
  if (bestExisting) {
    return existingTextures;
  }

  const sanitized = cleanBaseName.replace(/[^a-zA-Z0-9_]/g, '_').toLowerCase() || 'vehicle';
  const texName = `${sanitized}_sign_1`;
  let dataUrl: string | undefined;
  let rgbaPixels: Uint8ClampedArray | undefined;

  if (typeof document !== 'undefined' || typeof OffscreenCanvas !== 'undefined') {
    try {
      const canvas = typeof document !== 'undefined' ? document.createElement('canvas') : new OffscreenCanvas(1024,1024);
      canvas.width = 1024;
      canvas.height = 1024;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const w = 1024;
        const h = 1024;
        // Clean factory base coat
        ctx.fillStyle = '#F8FAFC';
        ctx.fillRect(0, 0, w, h);

        if (isPolice) {
          // Authentic Police / Emergency Interceptor Livery (Left Flank, Right Flank, Hood, Roof)
          ctx.fillStyle = '#1D4ED8';
          ctx.fillRect(w * 0.04, h * 0.14, w * 0.92, h * 0.055);
          ctx.fillRect(w * 0.04, h * 0.805, w * 0.92, h * 0.055);

          // High-visibility fluorescent Battenburg chevron blocks
          const numChecks = 12;
          const startX = w * 0.06;
          const blockW = (w * 0.88) / numChecks;
          for (let i = 0; i < numChecks; i++) {
            ctx.fillStyle = i % 2 === 0 ? '#EAB308' : '#1D4ED8';
            ctx.fillRect(startX + i * blockW, h * 0.195, blockW - 2, h * 0.028);
            ctx.fillRect(startX + i * blockW, h * 0.777, blockW - 2, h * 0.028);
          }

          // Red emergency accent pin-stripes
          ctx.fillStyle = '#DC2626';
          ctx.fillRect(w * 0.04, h * 0.13, w * 0.92, h * 0.008);
          ctx.fillRect(w * 0.04, h * 0.862, w * 0.92, h * 0.008);

          // Flank callsign & department typography
          ctx.fillStyle = '#FFFFFF';
          ctx.font = 'italic 900 34px "Inter", "Segoe UI", sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('POLICIE  •  158', w * 0.5, h * 0.168);
          ctx.fillText('POLICIE  •  158', w * 0.5, h * 0.833);

          // Center Roof & Hood Identification
          ctx.fillStyle = '#1D4ED8';
          ctx.fillRect(w * 0.72, h * 0.39, w * 0.18, h * 0.22);
          ctx.fillStyle = '#FFFFFF';
          ctx.font = '900 32px "Inter", sans-serif';
          ctx.fillText('POLICIE', w * 0.81, h * 0.5);

          ctx.fillStyle = '#0F172A';
          ctx.font = '900 54px "JetBrains Mono", monospace';
          ctx.fillText(sanitized.toUpperCase().slice(0, 8), w * 0.44, h * 0.5);
        } else {
          // Authentic Custom Vehicle GT Performance Livery matching imported model name
          ctx.fillStyle = '#1D4ED8';
          ctx.fillRect(w * 0.04, h * 0.44, w * 0.92, h * 0.045);
          ctx.fillRect(w * 0.04, h * 0.515, w * 0.92, h * 0.045);

          ctx.fillStyle = '#0F172A';
          ctx.fillRect(w * 0.06, h * 0.16, w * 0.88, h * 0.05);
          ctx.fillRect(w * 0.06, h * 0.79, w * 0.88, h * 0.05);

          ctx.fillStyle = '#38BDF8';
          ctx.fillRect(w * 0.06, h * 0.212, w * 0.88, h * 0.012);
          ctx.fillRect(w * 0.06, h * 0.776, w * 0.88, h * 0.012);

          const label = sanitized.toUpperCase().slice(0, 12);
          ctx.fillStyle = '#FFFFFF';
          ctx.font = 'italic 900 28px "Inter", "Segoe UI", sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(`${label}  •  RAGE CUSTOM`, w * 0.5, h * 0.185);
          ctx.fillText(`${label}  •  RAGE CUSTOM`, w * 0.5, h * 0.815);
        }

        if ('toDataURL' in canvas) dataUrl = canvas.toDataURL('image/png');
        else rgbaPixels = ctx.getImageData(0,0,w,h).data;
      }
    } catch {
      // Headless environment fallback
    }
  }

  if (!dataUrl && !rgbaPixels) {
    // Minimal 1x1 valid PNG data URL for headless Node.js unit tests
    dataUrl =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==';
  }

  const synthesizedLivery: ExtractedRsc7Texture = {
    id: `imported_livery_${sanitized}_sign_1`,
    name: texName,
    width: 1024,
    height: 1024,
    formatName: 'DXT5',
    mipLevels: 10,
    dataUrl,
    rgbaPixels,
  };

  return [synthesizedLivery, ...existingTextures];
}

/**
 * Spatial hierarchy partitioner: when an imported `.yft` or `.obj` has a single merged body mesh
 * (`chassis_shell` with > 400 triangles), splits it into the standard GTA V Sollumz bone hierarchy
 * (`chassis_shell`, `bonnet`, `boot`, `door_dside_f`, `door_pside_f`, `door_dside_r`, `door_pside_r`, `bumper_f`, `bumper_r`)
 * while preserving 100% of every triangle's exact 3D vertex coordinates, normals, and authored UV coordinates!
 */
function splitMonolithicVehicleBodyIntoStructure(
  parts: ParsedYftPartGeometry[]
): ParsedYftPartGeometry[] {
  const nonWheelParts = parts.filter((p) => p.category !== 'wheel');
  const wheelParts = parts.filter((p) => p.category === 'wheel');
  if (nonWheelParts.length !== 1 || nonWheelParts[0].triangleCount < 300) {
    return parts;
  }

  const mainPart = nonWheelParts[0];
  const { positions, normals, uvs, uvsSecondary, hasAuthoredUvs, triangleCount } = mainPart;

  let minX = Infinity,
    maxX = -Infinity;
  let minY = Infinity,
    maxY = -Infinity;
  let minZ = Infinity,
    maxZ = -Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i];
    const y = positions[i + 1];
    const z = positions[i + 2];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }

  const lenZ = Math.max(0.5, maxZ - minZ);
  const heightY = Math.max(0.3, maxY - minY);
  const halfW = Math.max(0.25, (maxX - minX) * 0.5);

  const buckets = new Map<string, number[]>();
  const boneOrder = [
    'chassis_shell',
    'bonnet',
    'boot',
    'door_dside_f',
    'door_pside_f',
    'door_dside_r',
    'door_pside_r',
    'bumper_f',
    'bumper_r',
  ];
  for (const b of boneOrder) buckets.set(b, []);

  for (let t = 0; t < triangleCount; t++) {
    const v0 = t * 3;
    const cx = (positions[v0 * 3] + positions[(v0 + 1) * 3] + positions[(v0 + 2) * 3]) / 3;
    const cy = (positions[v0 * 3 + 1] + positions[(v0 + 1) * 3 + 1] + positions[(v0 + 2) * 3 + 1]) / 3;
    const cz = (positions[v0 * 3 + 2] + positions[(v0 + 1) * 3 + 2] + positions[(v0 + 2) * 3 + 2]) / 3;
    const nx = (normals[v0 * 3] + normals[(v0 + 1) * 3] + normals[(v0 + 2) * 3]) / 3;
    const ny = (normals[v0 * 3 + 1] + normals[(v0 + 1) * 3 + 1] + normals[(v0 + 2) * 3 + 1]) / 3;

    const relZ = (cz - minZ) / lenZ; // 0 = rear, 1 = front
    const relY = (cy - minY) / heightY; // 0 = bottom, 1 = roof
    const relX = cx / halfW; // -1 = right, +1 = left

    let targetBone = 'chassis_shell';
    if (relZ > 0.88 && relY < 0.56) {
      targetBone = 'bumper_f';
    } else if (relZ < 0.12 && relY < 0.56) {
      targetBone = 'bumper_r';
    } else if (relZ > 0.67 && relZ <= 0.88 && ny > 0.42 && relY > 0.36 && Math.abs(relX) < 0.78) {
      targetBone = 'bonnet';
    } else if (relZ >= 0.12 && relZ < 0.27 && relY > 0.36 && Math.abs(relX) < 0.78) {
      targetBone = 'boot';
    } else if (relZ >= 0.44 && relZ <= 0.67 && relY >= 0.16 && relY <= 0.64 && relX > 0.66 && Math.abs(nx) > 0.35) {
      targetBone = 'door_dside_f';
    } else if (relZ >= 0.44 && relZ <= 0.67 && relY >= 0.16 && relY <= 0.64 && relX < -0.66 && Math.abs(nx) > 0.35) {
      targetBone = 'door_pside_f';
    } else if (relZ >= 0.27 && relZ < 0.44 && relY >= 0.16 && relY <= 0.64 && relX > 0.66 && Math.abs(nx) > 0.35) {
      targetBone = 'door_dside_r';
    } else if (relZ >= 0.27 && relZ < 0.44 && relY >= 0.16 && relY <= 0.64 && relX < -0.66 && Math.abs(nx) > 0.35) {
      targetBone = 'door_pside_r';
    }

    buckets.get(targetBone)!.push(t);
  }

  const splitResult: ParsedYftPartGeometry[] = [];
  let partIdx = 0;

  for (const boneName of boneOrder) {
    const triIndices = buckets.get(boneName)!;
    if (triIndices.length < 4) continue;
    const subVertCount = triIndices.length * 3;
    const subPos = new Float32Array(subVertCount * 3);
    const subNorm = new Float32Array(subVertCount * 3);
    const subUv = new Float32Array(subVertCount * 2);
    const subUvSec = uvsSecondary ? new Float32Array(subVertCount * 2) : undefined;
    const subIndices = new Uint32Array(subVertCount);

    for (let k = 0; k < triIndices.length; k++) {
      const srcT = triIndices[k];
      for (let v = 0; v < 3; v++) {
        const s = srcT * 3 + v;
        const d = k * 3 + v;
        subPos[d * 3] = positions[s * 3];
        subPos[d * 3 + 1] = positions[s * 3 + 1];
        subPos[d * 3 + 2] = positions[s * 3 + 2];
        subNorm[d * 3] = normals[s * 3];
        subNorm[d * 3 + 1] = normals[s * 3 + 1];
        subNorm[d * 3 + 2] = normals[s * 3 + 2];
        subUv[d * 2] = uvs[s * 2];
        subUv[d * 2 + 1] = uvs[s * 2 + 1];
        if (subUvSec && uvsSecondary) {
          subUvSec[d * 2] = uvsSecondary[s * 2];
          subUvSec[d * 2 + 1] = uvsSecondary[s * 2 + 1];
        }
        subIndices[d] = d;
      }
    }

    splitResult.push({
      id: `${boneName}_${partIdx}`,
      name: formatBoneDisplayName(boneName),
      boneName,
      category: 'primary',
      shader: 'vehicle_paint3.sps',
      diffuseTextureName: mainPart.diffuseTextureName,
      liveryTextureName: mainPart.liveryTextureName,
      isLiveryPaint: mainPart.isLiveryPaint ?? true,
      positions: subPos,
      normals: subNorm,
      uvs: subUv,
      uvsSecondary: subUvSec,
      textureSampler: mainPart.textureSampler,
      textureUvChannel: mainPart.textureUvChannel,
      hasAuthoredUvs,
      hasAuthoredSecondaryUvs: mainPart.hasAuthoredSecondaryUvs,
      indices: subIndices,
      vertexCount: subVertCount,
      triangleCount: triIndices.length,
      explodeVector: computeExplodeVectorForBone(boneName, partIdx),
    });
    partIdx++;
  }

  if (splitResult.length <= 1) {
    return parts;
  }

  return [...splitResult, ...wheelParts];
}

/**
 * Parses an uploaded .yft, .yft.xml, .ydr, or .obj file buffer into real 3D BufferGeometry arrays
 * (positions, normals, uvs, indices) so any uploaded vehicle file renders as a rich, multi-part interactive 3D car.
 */
export async function parseUploadedVehicleBuffer(
  filename: string,
  buffer: ArrayBuffer,
  parsedArchive?: Rsc7ParseResult,
): Promise<ParsedYftVehicleModel> {
  const summary = parseYftFileBuffer(filename, buffer);
  const lower = filename.toLowerCase();
  const cleanBaseName = filename.replace(/\.(yft\.xml|yft|ydr|obj|glb|gltf|stl)$/i, '');
  const isPolice = /(kodiaqpz|police|policie|policaj|sheriff|fbi|pranger|lguard|ambulance|riot|interceptor|_pz|pz_)/i.test(
    lower
  );

  const bytes = new Uint8Array(buffer);
  const textSample = new TextDecoder('utf-8', { fatal: false }).decode(
    bytes.slice(0, Math.min(bytes.length, 524288))
  );

  // 1. Check if this is a CodeWalker .yft.xml file with embedded <Geometries> / <Vertices>
  if (lower.endsWith('.xml') || textSample.includes('<FragType') || textSample.includes('<Drawable')) {
    const xmlParts = parseCodeWalkerXmlGeometries(textSample, summary);
    if (xmlParts.length > 0) {
      const structuredXmlParts = splitMonolithicVehicleBodyIntoStructure(xmlParts);
      const uvLayoutAnalysis = inspectAndCorrectVehicleUvLayout(structuredXmlParts, { preserveAuthoredUvsWithoutMutation: true });
      const totalVerts = structuredXmlParts.reduce((s, p) => s + p.vertexCount, 0);
      return {
        summary: {
          ...summary,
          boneCount: structuredXmlParts.length,
          lodHighVerts: totalVerts,
        },
        vehicleTitle: `${cleanBaseName} (CodeWalker .YFT.XML)`,
        parts: structuredXmlParts,
        extractedTextures: ensureImportedVehicleLiveryTexture(cleanBaseName, isPolice, []),
        primaryColorHex: '#F8FAFC',
        secondaryColorHex: '#1D4ED8',
        isPoliceOrEmergency: isPolice,
        extractionMode: 'CODEWALKER_XML',
        diagnosticMessage: `Loaded ${structuredXmlParts.length} parts (${totalVerts.toLocaleString()} verts) from CodeWalker XML`,
        uvLayoutAnalysis,
      };
    }
  }

  // 2. Check if this is a Wavefront .OBJ file (supports multi-group o / g vehicle parts)
  if (lower.endsWith('.obj') || textSample.startsWith('#') || textSample.includes('\nv ')) {
    const fullText = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    const objParts = parseWavefrontObjMultiPart(fullText);
    if (objParts.length > 0) {
      const structuredObjParts = splitMonolithicVehicleBodyIntoStructure(objParts);
      const uvLayoutAnalysis = inspectAndCorrectVehicleUvLayout(structuredObjParts, { preserveAuthoredUvsWithoutMutation: true });
      const totalVerts = structuredObjParts.reduce((s, p) => s + p.vertexCount, 0);
      return {
        summary: {
          ...summary,
          formatType: 'WAVEFRONT_OBJ',
          boneCount: structuredObjParts.length,
          lodHighVerts: totalVerts,
        },
        vehicleTitle: `${cleanBaseName} (.OBJ Model)`,
        parts: structuredObjParts,
        extractedTextures: ensureImportedVehicleLiveryTexture(cleanBaseName, isPolice, []),
        primaryColorHex: '#F8FAFC',
        secondaryColorHex: '#1D4ED8',
        isPoliceOrEmergency: isPolice,
        extractionMode: 'WAVEFRONT_OBJ',
        diagnosticMessage: `Loaded ${structuredObjParts.length} mesh groups (${totalVerts.toLocaleString()} verts) from Wavefront .OBJ`,
        uvLayoutAnalysis,
      };
    }
  }

  // 3. Binary RSC7 .YFT / .YDR Decompression & Authentic grmGeometryQB / grcVertexBufferD3D Extraction
  const rsc7Result = parsedArchive ?? await parseRsc7BinaryArchive(filename, buffer);
  if (rsc7Result.geometryAudit?.geometries.some((geometry) => geometry.exclusions.some((exclusion) =>
    exclusion.reason === 'undecodable_vertex_or_index_buffer' || exclusion.reason === 'invalid_vertex_indices'
  ))) {
    throw new Error('Some vehicle meshes use unsupported or invalid vertex/index data. The current scene was kept.');
  }
  if (rsc7Result.meshes.length > 0) {
    const nonWheelMeshes = rsc7Result.meshes.filter((m) => !m.isWheelMesh);
    const wheelMeshes = rsc7Result.meshes.filter((m) => m.isWheelMesh);

    const toPart = (m: ExtractedRsc7MeshPart, idx: number): ParsedYftPartGeometry => {
      const hasValidNormals = m.normals.some((n) => Math.abs(n) > 0.01);
      const normals = hasValidNormals ? m.normals : computeSmoothVertexNormals(m.positions);
      const mappedUvs = getTextureUvs(m);
      if (m.textureUvChannel === 1 && (!mappedUvs || mappedUvs.length !== m.vertexCount * 2 || !mappedUvs.every(Number.isFinite))) {
        throw new Error(`Material ${m.shaderName} / ${m.textureSampler} requires UV1, but ${m.boneName} has no valid UV1 coordinates.`);
      }
      const hasAuthoredUvs = Boolean(m.hasAuthoredUvs);
      const uvs = m.uvs;

      const hasAuthoredSecondaryUvs = Boolean(
        m.uvsSecondary && m.uvsSecondary.length === m.uvs.length && m.uvsSecondary.length > 0
      );
      const sName = (m.shaderName || '').toLowerCase();
      const isLiveryPaint = Boolean(m.isLiveryPaint);

      let shader: RageShaderId;
      let category: 'primary' | 'secondary' | 'accent' | 'wheel';

      if (m.isGlass || sName.includes('glass')) {
        shader = 'vehicle_vehglass.sps';
        category = 'secondary';
      } else if (sName.includes('lights') || sName.includes('emissive')) {
        shader = 'vehicle_lightsemissive.sps';
        category = 'accent';
      } else if (sName.includes('carbon')) {
        shader = 'vehicle_carbon.sps';
        category = 'secondary';
      } else if (sName.includes('tire')) {
        shader = 'vehicle_tire.sps';
        category = 'wheel';
      } else if (sName.includes('badges')) {
        shader = 'vehicle_badges.sps';
        category = 'accent';
      } else if (isLiveryPaint) {
        shader = 'vehicle_paint3.sps';
        category = 'primary';
      } else {
        // Non-livery RAGE submesh (interior, dashboard, rampa, trim, chassis undercarriage, chrome)
        shader = 'vehicle_mesh.sps';
        category = 'accent';
      }

      return {
        id: `${m.boneName}_${idx}`,
        name: m.diffuseTextureName
          ? `${m.boneName}.mesh [${m.diffuseTextureName}]`
          : `${m.boneName}.mesh`,
        boneName: m.boneName,
        category,
        shader,
        authoredShader: m.shaderName,
        nativeUvSources: m.nativeUvSources,
        diffuseTextureName: m.diffuseTextureName,
        liveryTextureName: m.liveryTextureName,
        textureSampler: m.textureSampler,
        textureUvChannel: m.textureUvChannel,
        isLiveryPaint,
        positions: m.positions,
        normals,
        uvs,
        uvsSecondary: m.uvsSecondary,
        hasAuthoredUvs,
        hasAuthoredSecondaryUvs,
        indices: m.indices,
        vertexCount: m.vertexCount,
        triangleCount: m.triangleCount,
        explodeVector: computeExplodeVectorForBone(m.boneName, idx),
      };
    };
    const rawParts = nonWheelMeshes.map(toPart);
    const wheelParts = wheelMeshes.map(toPart);

    // If local-origin wheel mesh(es) were extracted (which in GTA V sit at (0,0,0) in local wheel space),
    // instance them onto all 4 wheel arches (`wheel_lf`, `wheel_rf`, `wheel_lr`, `wheel_rr`)!
    if (wheelMeshes.length > 0 && rawParts.length > 0) {
      const instancedWheels = instanceExtractedWheelMeshesToFourCorners(
        wheelParts,
        rawParts,
        rsc7Result.bones
      );
      rawParts.push(...instancedWheels);
    } else if (wheelMeshes.length > 0) {
      // Standalone wheel model
      rawParts.push(...wheelParts.map(part => ({ ...part, category: 'wheel' as const })));
    }

    const structuredParts = splitMonolithicVehicleBodyIntoStructure(rawParts);
    const sourceSpace = { scale: 1, offset: [0, 0, 0] as [number, number, number] };
    const normalizedParts = normalizeMultiPartBounds(structuredParts, sourceSpace);
    const uvLayoutAnalysis = inspectAndCorrectVehicleUvLayout(normalizedParts, {
      preserveAuthoredUvsWithoutMutation: true,
    });
    const totalVerts = normalizedParts.reduce((s, p) => s + p.vertexCount, 0);
    const detectedBoneNames =
      rsc7Result.bones.length > 0
        ? rsc7Result.bones.map((b) => b.name)
        : normalizedParts.map((p) => p.boneName);

    const colors = deriveSignatureColors(filename, bytes, isPolice);

    return {
      summary: {
        ...summary,
        formatType: 'RSC7_BINARY_YFT',
        magicHeader: `RSC7 v${rsc7Result.version} (Decompressed)`,
        exportMark: rsc7Result.exportMark,
        version: rsc7Result.version,
        boneCount: normalizedParts.length,
        lodHighVerts: totalVerts,
        lodMedVerts: Math.round(totalVerts * 0.45),
        lodLowVerts: Math.round(totalVerts * 0.18),
        detectedBones: detectedBoneNames,
        detectedShaders:
          rsc7Result.shaderNames.length > 0
            ? (rsc7Result.shaderNames as RageShaderId[])
            : summary.detectedShaders,
      },
      vehicleTitle: `${cleanBaseName}.yft (RSC7 v${rsc7Result.version} Direct Mesh)`,
      parts: normalizedParts,
      extractedTextures: rsc7Result.textures,
      primaryColorHex: colors.primary,
      secondaryColorHex: colors.secondary,
      isPoliceOrEmergency: isPolice,
      extractionMode: 'RSC7_EXACT_GEOMETRY',
      diagnosticMessage: rsc7Result.diagnosticMessage,
      uvLayoutAnalysis,
      skeletonBones: rsc7Result.bones,
      sourceSpace,
    };
  }

  // Only the explicitly generated studio demo may use procedural reconstruction.
  // An unsupported upload must not replace the current scene with unrelated geometry.
  const demoMarker = 'LSC_STUDIO_DEMO\0\0';
  const isStudioDemo = new TextDecoder().decode(bytes.subarray(16, 16 + demoMarker.length)) === demoMarker;
  if (!isStudioDemo) {
    throw new Error(rsc7Result.isCfxEncrypted
      ? 'This vehicle is CFX encrypted. Import an unencrypted YFT or a supported mesh export.'
      : rsc7Result.decompressedByteLength > 0
        ? 'No supported, valid geometry-to-buffer references were found in this vehicle. The current scene was kept.'
        : `Vehicle import failed: ${rsc7Result.diagnosticMessage}. The current scene was kept.`);
  }

  // 4. Explicit studio demo reconstruction.
  const yftParts = reconstructHighDetailYftVehicleParts(filename, bytes, summary, rsc7Result.bones.map((b) => b.name));
  const uvLayoutAnalysis = inspectAndCorrectVehicleUvLayout(yftParts);
  const hashColor = deriveSignatureColors(filename, bytes, isPolice);
  const totalVerts = yftParts.reduce((s, p) => s + p.vertexCount, 0);
  const guaranteedTextures = ensureImportedVehicleLiveryTexture(
    cleanBaseName,
    isPolice,
    rsc7Result.textures
  );

  return {
    summary: {
      ...summary,
      boneCount: yftParts.length,
      lodHighVerts: totalVerts,
      lodMedVerts: Math.round(totalVerts * 0.48),
      lodLowVerts: Math.round(totalVerts * 0.2),
      detectedBones: yftParts.map((p) => p.boneName),
    },
    vehicleTitle: `${cleanBaseName}.yft (RAGE 3D Vehicle Rig)`,
    parts: yftParts,
    extractedTextures: guaranteedTextures,
    primaryColorHex: hashColor.primary,
    secondaryColorHex: hashColor.secondary,
    isPoliceOrEmergency: isPolice,
    extractionMode: 'HIGH_DETAIL_YFT_RECONSTRUCTION',
    diagnosticMessage: `${rsc7Result.diagnosticMessage} · Built ${yftParts.length} articulated bones (${totalVerts.toLocaleString()} smooth-shaded verts)`,
    uvLayoutAnalysis,
  };
}

function parseCodeWalkerXmlGeometries(
  xmlText: string,
  summary: YftMetadataSummary
): ParsedYftPartGeometry[] {
  const parts: ParsedYftPartGeometry[] = [];
  const itemBlocks = xmlText.split(/<Item>/g).slice(1);
  let foundExplicitVerts = false;

  for (let idx = 0; idx < itemBlocks.length; idx++) {
    const block = itemBlocks[idx];
    const nameMatch = block.match(/<Name>([^<]+)<\/Name>/);
    const vertDataMatch = block.match(/<Vertices[^>]*>([\s\S]*?)<\/Vertices>/);
    if (vertDataMatch) {
      const nums = vertDataMatch[1]
        .trim()
        .split(/[\s,]+/)
        .map(Number)
        .filter((n) => !Number.isNaN(n));
      if (nums.length >= 9) {
        foundExplicitVerts = true;
        const vCount = Math.floor(nums.length / 3);
        const positions = new Float32Array(nums.slice(0, vCount * 3));
        const normals = computeSmoothVertexNormals(positions);
        const uvs = new Float32Array(vCount * 2);
        const boneName = nameMatch ? nameMatch[1].trim() : `xml_mesh_${idx}`;
        parts.push({
          id: boneName,
          name: formatBoneDisplayName(boneName),
          boneName,
          category: classifyBoneCategory(boneName),
          shader: classifyBoneShader(boneName),
          positions,
          normals,
          uvs,
          hasAuthoredUvs: false,
          vertexCount: vCount,
          triangleCount: Math.floor(vCount / 3),
          explodeVector: computeExplodeVectorForBone(boneName, idx),
        });
      }
    }
  }

  if (foundExplicitVerts && parts.length > 0) {
    return normalizeMultiPartBounds(parts);
  }

  return reconstructHighDetailYftVehicleParts(
    summary.filename,
    new TextEncoder().encode(xmlText),
    summary,
    []
  );
}

/**
 * Parses a Wavefront .OBJ file into multiple named vehicle parts (`o` or `g` groups).
 */
export function parseWavefrontObjMultiPart(objText: string): ParsedYftPartGeometry[] {
  const globalV: number[] = [];
  const globalVT: number[] = [];
  const globalVN: number[] = [];

  interface RawGroup {
    name: string;
    positions: number[];
    normals: number[];
    uvs: number[];
  }

  const groups: Map<string, RawGroup> = new Map();
  let currentGroup: RawGroup = { name: 'chassis_shell', positions: [], normals: [], uvs: [] };
  groups.set(currentGroup.name, currentGroup);

  const lines = objText.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    if (line.startsWith('o ') || line.startsWith('g ')) {
      const gName =
        line
          .slice(2)
          .trim()
          .replace(/[^a-zA-Z0-9_]/g, '_') || `mesh_${groups.size}`;
      if (!groups.has(gName)) {
        groups.set(gName, { name: gName, positions: [], normals: [], uvs: [] });
      }
      currentGroup = groups.get(gName)!;
    } else if (line.startsWith('v ')) {
      const parts = line.slice(2).trim().split(/\s+/);
      globalV.push(
        parseFloat(parts[0]) || 0,
        parseFloat(parts[1]) || 0,
        parseFloat(parts[2]) || 0
      );
    } else if (line.startsWith('vt ')) {
      const parts = line.slice(3).trim().split(/\s+/);
      globalVT.push(parseFloat(parts[0]) || 0, parseFloat(parts[1]) || 0);
    } else if (line.startsWith('vn ')) {
      const parts = line.slice(3).trim().split(/\s+/);
      globalVN.push(
        parseFloat(parts[0]) || 0,
        parseFloat(parts[1]) || 0,
        parseFloat(parts[2]) || 0
      );
    } else if (line.startsWith('f ')) {
      const tokens = line.slice(2).trim().split(/\s+/);
      if (tokens.length < 3) continue;

      const faceVerts = tokens.map((tok) => {
        const [vStr, vtStr, vnStr] = tok.split('/');
        const vIdx = parseInt(vStr, 10);
        const vtIdx = vtStr ? parseInt(vtStr, 10) : NaN;
        const vnIdx = vnStr ? parseInt(vnStr, 10) : NaN;
        return { vIdx, vtIdx, vnIdx };
      });

      for (let i = 1; i + 1 < faceVerts.length; i++) {
        const tri = [faceVerts[0], faceVerts[i], faceVerts[i + 1]];
        for (const vert of tri) {
          const vi = (vert.vIdx > 0 ? vert.vIdx - 1 : globalV.length / 3 + vert.vIdx) * 3;
          currentGroup.positions.push(
            globalV[vi] ?? 0,
            globalV[vi + 1] ?? 0,
            globalV[vi + 2] ?? 0
          );

          if (!Number.isNaN(vert.vnIdx)) {
            const vni = (vert.vnIdx > 0 ? vert.vnIdx - 1 : globalVN.length / 3 + vert.vnIdx) * 3;
            currentGroup.normals.push(
              globalVN[vni] ?? 0,
              globalVN[vni + 1] ?? 1,
              globalVN[vni + 2] ?? 0
            );
          }

          if (!Number.isNaN(vert.vtIdx)) {
            const vti = (vert.vtIdx > 0 ? vert.vtIdx - 1 : globalVT.length / 2 + vert.vtIdx) * 2;
            currentGroup.uvs.push(globalVT[vti] ?? 0, globalVT[vti + 1] ?? 0);
          }
        }
      }
    }
  }

  const parsedParts: ParsedYftPartGeometry[] = [];
  let idx = 0;
  for (const [, grp] of groups.entries()) {
    if (grp.positions.length < 9) continue;
    const positions = new Float32Array(grp.positions);
    const normals =
      grp.normals.length === grp.positions.length
        ? new Float32Array(grp.normals)
        : computeSmoothVertexNormals(positions);
    const hasObjUvs = grp.uvs.length === (grp.positions.length / 3) * 2;
    const uvs = hasObjUvs
      ? new Float32Array(grp.uvs)
      : new Float32Array((positions.length / 3) * 2);
    const vCount = Math.floor(positions.length / 3);

    parsedParts.push({
      id: grp.name,
      name: formatBoneDisplayName(grp.name),
      boneName: grp.name,
      category: classifyBoneCategory(grp.name),
      shader: classifyBoneShader(grp.name),
      positions,
      normals,
      uvs,
      hasAuthoredUvs: hasObjUvs,
      vertexCount: vCount,
      triangleCount: Math.floor(vCount / 3),
      explodeVector: computeExplodeVectorForBone(grp.name, idx++),
    });
  }

  return normalizeMultiPartBounds(parsedParts);
}

/**
 * Reconstructs a high-resolution, smooth-shaded 16-part 3D vehicle hierarchy (4,500+ vertices)
 * with curved wheel-arch cutouts, multi-profile bodywork, grille slats, 4 doors (for SUVs/Sedans),
 * roof rails / emergency LED lightbar (for Police/Kodiaq PZ), and multi-spoke wheels.
 */
function reconstructHighDetailYftVehicleParts(
  filename: string,
  bytes: Uint8Array,
  summary: YftMetadataSummary,
  extraBones: string[]
): ParsedYftPartGeometry[] {
  let hash = 2166136261;
  const step = Math.max(1, Math.floor(bytes.length / 512));
  for (let i = 0; i < bytes.length; i += step) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 16777619);
  }
  for (let i = 0; i < filename.length; i++) {
    hash ^= filename.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const absHash = Math.abs(hash);

  const lower = filename.toLowerCase();
  const isPolice = /(kodiaqpz|sprinter|rzp|police|policie|policaj|sheriff|fbi|pranger|lguard|ambulance|riot|interceptor|_pz|pz_)/i.test(
    lower
  );
  const isSuvOrWagon = /(kodiaq|sprinter|rzp|ambulance|van|speedo|burrito|rumpo|suv|dubsta|granger|baller|cavalcade|guardian|riata|rebel|bison|contender|kamacho|truck|4x4|tahoe|explorer|touareg|cayenne|urus|q7|q8|x5|x7|gle|g63|xls|gresley|serrano|octavia|superb)/i.test(
    lower
  );
  const isSupercar = /(zentorno|adder|t20|osiris|krieger|emerus|vacca|infernus|turismo|entity|nero|itali|super|hyper)/i.test(
    lower
  );

  const halfW = isSuvOrWagon ? 0.98 : isSupercar ? 1.02 : 0.94;
  const halfL = isSuvOrWagon ? 2.34 : isSupercar ? 2.26 : 2.18;
  const roofY = isSuvOrWagon ? 1.48 : isSupercar ? 1.02 : 1.18 + ((absHash % 12) / 100);
  const beltY = isSuvOrWagon ? 0.96 : isSupercar ? 0.68 : 0.78;
  const sillY = isSuvOrWagon ? 0.28 : 0.18;
  const wheelR = isSuvOrWagon ? 0.41 : 0.35;
  const wheelZFront = halfL * 0.61;
  const wheelZRear = -halfL * 0.59;
  const wheelX = halfW * 0.92;

  const baseBones = [
    'chassis_shell',
    'bonnet',
    'boot',
    'door_dside_f',
    'door_pside_f',
    ...(isSuvOrWagon ? ['door_dside_r', 'door_pside_r', 'grille_f'] : []),
    'bumper_f',
    'bumper_r',
    'windscreen',
    isPolice ? 'siren_lightbar' : 'spoiler_gt',
    'headlight_l_r',
    'exhaust_col',
    'wheel_lf',
    'wheel_rf',
    'wheel_lr',
    'wheel_rr',
  ];

  for (const detected of [...summary.detectedBones, ...extraBones]) {
    if (!baseBones.includes(detected) && baseBones.length < 20) {
      baseBones.push(detected);
    }
  }

  const result: ParsedYftPartGeometry[] = [];

  baseBones.forEach((boneName, idx) => {
    let positions: Float32Array;
    if (boneName === 'chassis_shell' || boneName === 'chassis') {
      positions = createHighPolyVehicleHull(
        halfW,
        halfL,
        sillY,
        beltY,
        roofY,
        wheelZFront,
        wheelZRear,
        wheelR,
        isSuvOrWagon,
        isSupercar
      );
    } else if (boneName === 'bonnet') {
      positions = createContouredHoodMesh(halfW, halfL, beltY, isSuvOrWagon);
    } else if (boneName === 'boot') {
      positions = createContouredBootMesh(halfW, halfL, sillY, beltY, roofY, isSuvOrWagon);
    } else if (boneName === 'door_dside_f') {
      positions = createContouredDoorMesh(halfW, beltY, sillY, roofY, 0.42, isSuvOrWagon ? 0.88 : 1.05, 1, true);
    } else if (boneName === 'door_pside_f') {
      positions = createContouredDoorMesh(halfW, beltY, sillY, roofY, 0.42, isSuvOrWagon ? 0.88 : 1.05, -1, true);
    } else if (boneName === 'door_dside_r') {
      positions = createContouredDoorMesh(halfW, beltY, sillY, roofY, -0.48, 0.84, 1, false);
    } else if (boneName === 'door_pside_r') {
      positions = createContouredDoorMesh(halfW, beltY, sillY, roofY, -0.48, 0.84, -1, false);
    } else if (boneName === 'grille_f') {
      positions = createVerticalSlatGrilleMesh(halfW * 0.54, beltY * 0.78, halfL * 0.99);
    } else if (boneName === 'bumper_f') {
      positions = createDetailedBumperMesh(halfW, sillY, beltY, halfL * 0.96, true);
    } else if (boneName === 'bumper_r') {
      positions = createDetailedBumperMesh(halfW, sillY, beltY, -halfL * 0.96, false);
    } else if (boneName === 'windscreen') {
      positions = createFullCabinGlassMesh(halfW, halfL, beltY, roofY, isSuvOrWagon);
    } else if (boneName === 'siren_lightbar') {
      positions = createPoliceLightbarAndRailsMesh(halfW, roofY, halfL);
    } else if (boneName === 'spoiler_gt' || boneName.includes('spoiler')) {
      positions = createSpoilerWingTriangles(
        halfW * 0.92,
        isSuvOrWagon ? roofY - 0.04 : beltY + 0.12,
        isSuvOrWagon ? -halfL * 0.82 : -halfL * 0.9
      );
    } else if (boneName.startsWith('wheel_')) {
      const isLeft = boneName.includes('_l');
      const isFront = boneName.endsWith('f') || boneName.includes('_f');
      const cx = (isLeft ? 1 : -1) * wheelX;
      const cz = isFront ? wheelZFront : wheelZRear;
      positions = createDetailedAlloyWheelTriangles(cx, wheelR, cz, wheelR, 0.27, 28);
    } else if (boneName.includes('headlight')) {
      positions = createHeadlightAndTaillightCluster(halfW, beltY, halfL);
    } else if (boneName.includes('exhaust')) {
      positions = createDualPartTriangles(halfW * 0.56, sillY + 0.04, -halfL * 0.99, 0.12, 0.045, 0.14);
    } else {
      positions = createBoxTriangles(0, roofY + 0.05, 0, halfW * 0.5, 0.04, 0.35);
    }

    const normals = computeSmoothVertexNormals(positions);
    const vCount = Math.floor(positions.length / 3);

    result.push({
      id: boneName,
      name: formatBoneDisplayName(boneName),
      boneName,
      category: classifyBoneCategory(boneName),
      shader: classifyBoneShader(boneName),
      positions,
      normals,
      uvs: new Float32Array(vCount * 2),
      hasAuthoredUvs: true,
      vertexCount: vCount,
      triangleCount: Math.floor(vCount / 3),
      explodeVector: computeExplodeVectorForBone(boneName, idx),
    });
  });

  const globalBounds = computeVehicleGlobalBounds(result);
  for (const part of result) {
    part.uvs = computeBoneAwareGlobalVehicleUvs(
      part.positions,
      part.normals,
      part.boneName,
      globalBounds
    );
  }

  return result;
}

/**
 * Computes 1:1 Global Vehicle-Space UV coordinates so that chassis_shell, all 4 doors,
 * bonnet, boot, and bumpers share a continuous seamless livery wrap without per-part squishing
 * and with positive (un-mirrored) chirality on every panel.
 */
export function computeGlobalVehicleSmartUvs(
  positions: Float32Array,
  normals: Float32Array,
  halfW: number,
  halfL: number,
  sillY: number,
  beltY: number,
  boneName = 'chassis_shell'
): Float32Array {
  return computeBoneAwareGlobalVehicleUvs(positions, normals, boneName, {
    minX: -halfW,
    maxX: halfW,
    minY: sillY * 0.5,
    maxY: beltY * 1.45,
    minZ: -halfL,
    maxZ: halfL,
    halfW,
    halfL,
    sillY,
    beltY,
    roofY: beltY * 1.45,
  });
}

/**
 * Generates a high-density 24-station sculpted 3D vehicle hull with circular wheel-arch cutouts,
 * curved side fenders, A/B/C/D greenhouse pillars (with open daylight window apertures), and smooth organic curvature.
 */
function createHighPolyVehicleHull(
  halfW: number,
  halfL: number,
  sillY: number,
  beltY: number,
  roofY: number,
  wheelZFront: number,
  wheelZRear: number,
  wheelR: number,
  isSuv: boolean,
  isSupercar: boolean
): Float32Array {
  const tris: number[] = [];
  const numStations = 24;

  interface CrossSection {
    z: number;
    ySill: number;
    yArchFlare: number;
    yBelt: number;
    yRoof: number;
    wSill: number;
    wFlare: number;
    wBelt: number;
    wRoof: number;
    isPillarOrBody: boolean;
  }

  const sections: CrossSection[] = [];

  for (let i = 0; i <= numStations; i++) {
    const t = i / numStations; // 0 = rear bumper (-halfL), 1 = front nose (+halfL)
    const z = -halfL * 0.96 + t * (halfL * 1.92);

    // Compute circular wheel arch cutout lift at front and rear wheels
    const distFront = Math.abs(z - wheelZFront);
    const distRear = Math.abs(z - wheelZRear);
    const archRadius = wheelR * 1.15;
    let archLift = 0;
    let archFlare = 0;

    if (distFront < archRadius) {
      const h = Math.sqrt(Math.max(0, archRadius * archRadius - distFront * distFront));
      archLift = h * 0.86;
      archFlare = 0.055 * (h / archRadius);
    } else if (distRear < archRadius) {
      const h = Math.sqrt(Math.max(0, archRadius * archRadius - distRear * distRear));
      archLift = h * 0.86;
      archFlare = 0.06 * (h / archRadius);
    }

    let yRoofCurr = beltY;
    let wRoofCurr = halfW * 0.78;

    if (isSuv) {
      if (t < 0.06) {
        yRoofCurr = beltY;
        wRoofCurr = halfW * 0.84;
      } else if (t < 0.16) {
        const k = (t - 0.06) / 0.1;
        yRoofCurr = beltY + k * (roofY - beltY);
        wRoofCurr = halfW * (0.84 - k * 0.06);
      } else if (t <= 0.64) {
        const crown = Math.sin(((t - 0.16) / 0.48) * Math.PI) * 0.035;
        yRoofCurr = roofY + crown;
        wRoofCurr = halfW * 0.78;
      } else if (t <= 0.78) {
        const k = (t - 0.64) / 0.14;
        yRoofCurr = roofY - k * (roofY - beltY);
        wRoofCurr = halfW * (0.78 + k * 0.06);
      } else {
        yRoofCurr = beltY;
        wRoofCurr = halfW * 0.84;
      }
    } else {
      if (t < 0.12) {
        yRoofCurr = beltY;
      } else if (t < 0.35) {
        const k = (t - 0.12) / 0.23;
        yRoofCurr = beltY + k * (roofY - beltY);
      } else if (t <= 0.58) {
        yRoofCurr = roofY;
      } else if (t <= 0.76) {
        const k = (t - 0.58) / 0.18;
        yRoofCurr = roofY - k * (roofY - beltY);
      } else {
        yRoofCurr = beltY;
      }
    }

    const endTaper = t < 0.08 ? 0.9 + (t / 0.08) * 0.1 : t > 0.9 ? 0.88 + ((1 - t) / 0.1) * 0.12 : 1.0;

    // Determine whether station i..i+1 is a structural A/B/C/D pillar (not open glass window)
    const isWindowAperture =
      isSuv
        ? (i >= 4 && i <= 6) || (i >= 8 && i <= 10) || (i >= 12 && i <= 15)
        : (i >= 6 && i <= 9) || (i >= 11 && i <= 15);

    const yBeltCurr = beltY + (t < 0.25 ? (0.25 - t) * 0.04 : 0);

    sections.push({
      z,
      ySill: sillY + archLift,
      yArchFlare: (sillY + beltY) * 0.54 + archLift * 0.35,
      yBelt: yBeltCurr,
      yRoof: Math.max(yBeltCurr, yRoofCurr),
      wSill: halfW * 0.92 * endTaper + archFlare * 0.8,
      wFlare: (halfW * 1.01 + archFlare) * endTaper,
      wBelt: halfW * 0.95 * endTaper,
      wRoof: wRoofCurr * endTaper,
      isPillarOrBody: !isWindowAperture,
    });
  }

  const pushQuad = (
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
    p4: [number, number, number]
  ) => {
    tris.push(...p1, ...p2, ...p3, ...p1, ...p3, ...p4);
  };

  for (let i = 0; i < sections.length - 1; i++) {
    const s0 = sections[i];
    const s1 = sections[i + 1];
    const t = i / numStations;

    // 1. Roof Deck (+Y normal) — cleanly spans greenhouse roof between rear and front windshields
    const isRoofDeckStation = isSuv ? t >= 0.16 && t <= 0.62 : t >= 0.34 && t <= 0.56;
    if (isRoofDeckStation) {
      pushQuad(
        [-s0.wRoof * 0.72, s0.yRoof + 0.02, s0.z],
        [-s1.wRoof * 0.72, s1.yRoof + 0.02, s1.z],
        [s1.wRoof * 0.72, s1.yRoof + 0.02, s1.z],
        [s0.wRoof * 0.72, s0.yRoof + 0.02, s0.z]
      );
    }

    const hasGreenhouseHeight =
      s0.yRoof > s0.yBelt + 0.03 || s1.yRoof > s1.yBelt + 0.03;

    // 2. Left Flank (+X): Continuous upper roof rail / pillars + beltline + wheel arch sill
    if (hasGreenhouseHeight) {
      const yBottom0 = s0.isPillarOrBody
        ? s0.yBelt
        : Math.max(s0.yBelt, s0.yRoof - 0.065);
      const yBottom1 = s1.isPillarOrBody
        ? s1.yBelt
        : Math.max(s1.yBelt, s1.yRoof - 0.065);
      const wBottom0 = s0.isPillarOrBody ? s0.wBelt : s0.wRoof * 1.03;
      const wBottom1 = s1.isPillarOrBody ? s1.wBelt : s1.wRoof * 1.03;
      pushQuad(
        [s0.wRoof, s0.yRoof, s0.z],
        [s1.wRoof, s1.yRoof, s1.z],
        [wBottom1, yBottom1, s1.z],
        [wBottom0, yBottom0, s0.z]
      );
    }
    pushQuad(
      [s0.wBelt, s0.yBelt, s0.z],
      [s1.wBelt, s1.yBelt, s1.z],
      [s1.wFlare, s1.yArchFlare, s1.z],
      [s0.wFlare, s0.yArchFlare, s0.z]
    );
    pushQuad(
      [s0.wFlare, s0.yArchFlare, s0.z],
      [s1.wFlare, s1.yArchFlare, s1.z],
      [s1.wSill, s1.ySill, s1.z],
      [s0.wSill, s0.ySill, s0.z]
    );

    // 3. Right Flank (-X): Continuous upper roof rail / pillars + beltline + wheel arch sill
    if (hasGreenhouseHeight) {
      const yBottom0 = s0.isPillarOrBody
        ? s0.yBelt
        : Math.max(s0.yBelt, s0.yRoof - 0.065);
      const yBottom1 = s1.isPillarOrBody
        ? s1.yBelt
        : Math.max(s1.yBelt, s1.yRoof - 0.065);
      const wBottom0 = s0.isPillarOrBody ? s0.wBelt : s0.wRoof * 1.03;
      const wBottom1 = s1.isPillarOrBody ? s1.wBelt : s1.wRoof * 1.03;
      pushQuad(
        [-wBottom0, yBottom0, s0.z],
        [-wBottom1, yBottom1, s1.z],
        [-s1.wRoof, s1.yRoof, s1.z],
        [-s0.wRoof, s0.yRoof, s0.z]
      );
    }
    pushQuad(
      [-s0.wFlare, s0.yArchFlare, s0.z],
      [-s1.wFlare, s1.yArchFlare, s1.z],
      [-s1.wBelt, s1.yBelt, s1.z],
      [-s0.wBelt, s0.yBelt, s0.z]
    );
    pushQuad(
      [-s0.wSill, s0.ySill, s0.z],
      [-s1.wSill, s1.ySill, s1.z],
      [-s1.wFlare, s1.yArchFlare, s1.z],
      [-s0.wFlare, s0.yArchFlare, s0.z]
    );
  }

  return new Float32Array(tris);
}

function createContouredHoodMesh(
  halfW: number,
  halfL: number,
  beltY: number,
  isSuv: boolean
): Float32Array {
  const tris: number[] = [];
  const zRear = halfL * (isSuv ? 0.56 : 0.45);
  const zFront = halfL * 0.94;
  const yRear = beltY + 0.025;
  const yFront = beltY * (isSuv ? 0.82 : 0.72);
  const wRear = halfW * 0.8;
  const wFront = halfW * 0.72;

  const pushQuad = (
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
    p4: [number, number, number]
  ) => {
    tris.push(...p1, ...p2, ...p3, ...p1, ...p3, ...p4);
  };

  pushQuad(
    [-wRear * 0.45, yRear + 0.02, zRear],
    [-wFront * 0.45, yFront + 0.015, zFront],
    [wFront * 0.45, yFront + 0.015, zFront],
    [wRear * 0.45, yRear + 0.02, zRear]
  );
  pushQuad(
    [wRear * 0.45, yRear + 0.02, zRear],
    [wFront * 0.45, yFront + 0.015, zFront],
    [wFront, yFront, zFront],
    [wRear, yRear, zRear]
  );
  pushQuad(
    [-wRear, yRear, zRear],
    [-wFront, yFront, zFront],
    [-wFront * 0.45, yFront + 0.015, zFront],
    [-wRear * 0.45, yRear + 0.02, zRear]
  );

  return new Float32Array(tris);
}

function createContouredBootMesh(
  halfW: number,
  halfL: number,
  sillY: number,
  beltY: number,
  _roofY: number,
  isSuv: boolean
): Float32Array {
  const tris: number[] = [];
  const pushQuad = (
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
    p4: [number, number, number]
  ) => {
    tris.push(...p1, ...p2, ...p3, ...p1, ...p3, ...p4);
  };

  const wRear = halfW * 0.78;
  const zBack = -halfL * 0.96;
  const zFront = -halfL * (isSuv ? 0.82 : 0.56);
  const yTop = beltY + 0.02;
  const yBot = sillY + (beltY - sillY) * 0.25;

  // Contoured exterior tailgate / trunk deck (single-sided manifold surface, no internal cube folds)
  pushQuad(
    [wRear, yTop, zFront],
    [-wRear, yTop, zFront],
    [-wRear * 0.94, (yTop + yBot) * 0.55, zBack],
    [wRear * 0.94, (yTop + yBot) * 0.55, zBack]
  );
  pushQuad(
    [wRear * 0.94, (yTop + yBot) * 0.55, zBack],
    [-wRear * 0.94, (yTop + yBot) * 0.55, zBack],
    [-wRear * 0.9, yBot, zBack],
    [wRear * 0.9, yBot, zBack]
  );

  return new Float32Array(tris);
}

function createContouredDoorMesh(
  halfW: number,
  beltY: number,
  sillY: number,
  _roofY: number,
  centerZ: number,
  lengthZ: number,
  sideSign: 1 | -1,
  _includeMirror: boolean
): Float32Array {
  const tris: number[] = [];
  const pushQuad = (
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
    p4: [number, number, number]
  ) => {
    tris.push(...p1, ...p2, ...p3, ...p1, ...p3, ...p4);
  };

  const z0 = centerZ - lengthZ * 0.47;
  const z1 = centerZ + lengthZ * 0.47;
  const yMid = (sillY + beltY) * 0.54;
  const xBelt = sideSign * (halfW * 0.955);
  const xFlare = sideSign * (halfW * 1.015);
  const xSill = sideSign * (halfW * 0.925);

  if (sideSign > 0) {
    // Left door (+X normal): matches exact hull curvature
    pushQuad([xBelt, beltY, z0], [xBelt, beltY, z1], [xFlare, yMid, z1], [xFlare, yMid, z0]);
    pushQuad([xFlare, yMid, z0], [xFlare, yMid, z1], [xSill, sillY + 0.02, z1], [xSill, sillY + 0.02, z0]);
  } else {
    // Right door (-X normal): matches exact hull curvature
    pushQuad([xFlare, yMid, z0], [xFlare, yMid, z1], [xBelt, beltY, z1], [xBelt, beltY, z0]);
    pushQuad([xSill, sillY + 0.02, z0], [xSill, sillY + 0.02, z1], [xFlare, yMid, z1], [xFlare, yMid, z0]);
  }

  return new Float32Array(tris);
}

function createVerticalSlatGrilleMesh(
  halfW: number,
  centerY: number,
  frontZ: number
): Float32Array {
  const parts: Float32Array[] = [];
  parts.push(createBoxTriangles(0, centerY, frontZ, halfW, 0.14, 0.035));
  const slatCount = 12;
  for (let i = 0; i < slatCount; i++) {
    const t = (i / (slatCount - 1)) * 2 - 1;
    const x = t * (halfW * 0.88);
    parts.push(createBoxTriangles(x, centerY, frontZ + 0.022, 0.014, 0.12, 0.02));
  }
  return concatFloat32Arrays(parts);
}

function createDetailedBumperMesh(
  halfW: number,
  sillY: number,
  _beltY: number,
  zPos: number,
  isFront: boolean
): Float32Array {
  const dir = isFront ? 1 : -1;
  const mainBeam = createBoxTriangles(0, sillY + 0.15, zPos, halfW * 0.94, 0.14, 0.1);
  const lowerSplitter = createBoxTriangles(0, sillY + 0.03, zPos + dir * 0.04, halfW * 0.9, 0.03, 0.12);
  const leftCorner = createBoxTriangles(halfW * 0.9, sillY + 0.15, zPos - dir * 0.16, 0.06, 0.13, 0.2);
  const rightCorner = createBoxTriangles(-halfW * 0.9, sillY + 0.15, zPos - dir * 0.16, 0.06, 0.13, 0.2);
  return concatFloat32Arrays([mainBeam, lowerSplitter, leftCorner, rightCorner]);
}

function createFullCabinGlassMesh(
  halfW: number,
  halfL: number,
  beltY: number,
  roofY: number,
  isSuv: boolean
): Float32Array {
  const tris: number[] = [];
  const pushQuad = (
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
    p4: [number, number, number]
  ) => {
    tris.push(...p1, ...p2, ...p3, ...p1, ...p3, ...p4);
  };

  const wTop = halfW * 0.77;
  const wBot = halfW * 0.93;
  const zFrontTop = halfL * (isSuv ? 0.28 : 0.18);
  const zFrontBot = halfL * (isSuv ? 0.56 : 0.46);
  const zRearTop = -halfL * (isSuv ? 0.66 : 0.28);
  const zRearBot = -halfL * (isSuv ? 0.86 : 0.62);

  // Front Windshield (+Y/+Z)
  pushQuad(
    [-wTop * 0.78, roofY + 0.01, zFrontTop],
    [-wBot * 0.88, beltY + 0.01, zFrontBot],
    [wBot * 0.88, beltY + 0.01, zFrontBot],
    [wTop * 0.78, roofY + 0.01, zFrontTop]
  );

  // Rear Tailgate Glass (+Y/-Z)
  pushQuad(
    [wTop * 0.78, roofY + 0.01, zRearTop],
    [wBot * 0.88, beltY + 0.01, zRearBot],
    [-wBot * 0.88, beltY + 0.01, zRearBot],
    [-wTop * 0.78, roofY + 0.01, zRearTop]
  );

  // Left Side Daylight Opening Glass (+X)
  pushQuad(
    [wTop, roofY - 0.01, zRearTop * 0.95],
    [wTop, roofY - 0.01, zFrontTop * 0.98],
    [wBot, beltY + 0.01, zFrontBot * 0.92],
    [wBot, beltY + 0.01, zRearBot * 0.92]
  );

  // Right Side Daylight Opening Glass (-X)
  pushQuad(
    [-wBot, beltY + 0.01, zRearBot * 0.92],
    [-wBot, beltY + 0.01, zFrontBot * 0.92],
    [-wTop, roofY - 0.01, zFrontTop * 0.98],
    [-wTop, roofY - 0.01, zRearTop * 0.95]
  );

  return new Float32Array(tris);
}

function createPoliceLightbarAndRailsMesh(
  halfW: number,
  roofY: number,
  halfL: number
): Float32Array {
  // Aerodynamic Police LED Lightbar + Left/Right SUV Roof Rails
  const lightbarMain = createBoxTriangles(0, roofY + 0.09, 0.15, halfW * 0.64, 0.035, 0.14);
  const mountLeft = createBoxTriangles(halfW * 0.48, roofY + 0.04, 0.15, 0.04, 0.03, 0.1);
  const mountRight = createBoxTriangles(-halfW * 0.48, roofY + 0.04, 0.15, 0.04, 0.03, 0.1);
  const railLeft = createBoxTriangles(halfW * 0.68, roofY + 0.035, -0.25, 0.025, 0.025, halfL * 0.52);
  const railRight = createBoxTriangles(-halfW * 0.68, roofY + 0.035, -0.25, 0.025, 0.025, halfL * 0.52);
  return concatFloat32Arrays([lightbarMain, mountLeft, mountRight, railLeft, railRight]);
}

function createHeadlightAndTaillightCluster(
  halfW: number,
  beltY: number,
  halfL: number
): Float32Array {
  // Split-LED Front Headlights + C-Shaped Rear SUV Taillights
  const frontUpper = createDualPartTriangles(halfW * 0.72, beltY * 0.84, halfL * 0.96, 0.18, 0.055, 0.06);
  const frontFogStrip = createDualPartTriangles(halfW * 0.74, beltY * 0.68, halfL * 0.97, 0.15, 0.03, 0.05);
  const rearTailLight = createDualPartTriangles(halfW * 0.74, beltY * 0.94, -halfL * 0.95, 0.2, 0.075, 0.06);
  return concatFloat32Arrays([frontUpper, frontFogStrip, rearTailLight]);
}

function createDetailedAlloyWheelTriangles(
  cx: number,
  cy: number,
  cz: number,
  radius: number,
  width: number,
  segments: number
): Float32Array {
  const tire = createCylinderWheelTriangles(cx, cy, cz, radius, width, segments);
  // Add 5 twin-spoke alloy rim bars on the outer face
  const spokes: Float32Array[] = [tire];
  const outerX = cx + (cx >= 0 ? width * 0.42 : -width * 0.42);
  const rimR = radius * 0.68;

  for (let s = 0; s < 5; s++) {
    const angle = (s / 5) * Math.PI * 2;
    const sy = cy + Math.sin(angle) * (rimR * 0.48);
    const sz = cz + Math.cos(angle) * (rimR * 0.48);
    spokes.push(createBoxTriangles(outerX, sy, sz, 0.025, rimR * 0.46, 0.045));
  }
  return concatFloat32Arrays(spokes);
}

function createSpoilerWingTriangles(halfW: number, baseY: number, baseZ: number): Float32Array {
  const blade = createBoxTriangles(0, baseY + 0.18, baseZ, halfW, 0.03, 0.16);
  const leftPylon = createBoxTriangles(halfW * 0.55, baseY + 0.08, baseZ, 0.03, 0.1, 0.1);
  const rightPylon = createBoxTriangles(-halfW * 0.55, baseY + 0.08, baseZ, 0.03, 0.1, 0.1);
  return concatFloat32Arrays([blade, leftPylon, rightPylon]);
}

function createDualPartTriangles(
  offsetX: number,
  cy: number,
  cz: number,
  hx: number,
  hy: number,
  hz: number
): Float32Array {
  const left = createBoxTriangles(offsetX, cy, cz, hx, hy, hz);
  const right = createBoxTriangles(-offsetX, cy, cz, hx, hy, hz);
  return concatFloat32Arrays([left, right]);
}

function createBoxTriangles(
  cx: number,
  cy: number,
  cz: number,
  hx: number,
  hy: number,
  hz: number
): Float32Array {
  const x0 = cx - hx,
    x1 = cx + hx;
  const y0 = cy - hy,
    y1 = cy + hy;
  const z0 = cz - hz,
    z1 = cz + hz;

  return new Float32Array([
    x0, y1, z0, x0, y1, z1, x1, y1, z1, x0, y1, z0, x1, y1, z1, x1, y1, z0,
    x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z0, x1, y0, z1, x0, y0, z1,
    x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y0, z1, x1, y1, z1, x0, y1, z1,
    x1, y0, z0, x0, y0, z0, x0, y1, z0, x1, y0, z0, x0, y1, z0, x1, y1, z0,
    x1, y0, z1, x1, y0, z0, x1, y1, z0, x1, y0, z1, x1, y1, z0, x1, y1, z1,
    x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y0, z0, x0, y1, z1, x0, y1, z0,
  ]);
}

function createCylinderWheelTriangles(
  cx: number,
  cy: number,
  cz: number,
  radius: number,
  width: number,
  segments: number
): Float32Array {
  const tris: number[] = [];
  const x0 = cx - width / 2;
  const x1 = cx + width / 2;

  for (let i = 0; i < segments; i++) {
    const a0 = (i / segments) * Math.PI * 2;
    const a1 = ((i + 1) / segments) * Math.PI * 2;
    const y0 = cy + Math.sin(a0) * radius;
    const z0 = cz + Math.cos(a0) * radius;
    const y1 = cy + Math.sin(a1) * radius;
    const z1 = cz + Math.cos(a1) * radius;

    tris.push(x0, y0, z0, x1, y0, z0, x1, y1, z1, x0, y0, z0, x1, y1, z1, x0, y1, z1);
    tris.push(x1, cy, cz, x1, y1, z1, x1, y0, z0);
    tris.push(x0, cy, cz, x0, y0, z0, x0, y1, z1);
  }
  return new Float32Array(tris);
}

function concatFloat32Arrays(arrays: Float32Array[]): Float32Array {
  const total = arrays.reduce((acc, a) => acc + a.length, 0);
  const out = new Float32Array(total);
  let offset = 0;
  for (const a of arrays) {
    out.set(a, offset);
    offset += a.length;
  }
  return out;
}

export function computeFlatVertexNormals(positions: Float32Array): Float32Array {
  const normals = new Float32Array(positions.length);
  for (let i = 0; i + 8 < positions.length; i += 9) {
    const ax = positions[i],
      ay = positions[i + 1],
      az = positions[i + 2];
    const bx = positions[i + 3],
      by = positions[i + 4],
      bz = positions[i + 5];
    const cx = positions[i + 6],
      cy = positions[i + 7],
      cz = positions[i + 8];

    const ux = bx - ax,
      uy = by - ay,
      uz = bz - az;
    const vx = cx - ax,
      vy = cy - ay,
      vz = cz - az;

    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;

    normals[i] = nx;
    normals[i + 1] = ny;
    normals[i + 2] = nz;
    normals[i + 3] = nx;
    normals[i + 4] = ny;
    normals[i + 5] = nz;
    normals[i + 6] = nx;
    normals[i + 7] = ny;
    normals[i + 8] = nz;
  }
  return normals;
}

/**
 * Computes welded smooth vertex normals across shared spatial vertices (for automotive body panels).
 */
export function computeSmoothVertexNormals(positions: Float32Array): Float32Array {
  const flat = computeFlatVertexNormals(positions);
  if (positions.length > 90000) return flat;

  const accum = new Map<string, [number, number, number]>();
  const vertCount = Math.floor(positions.length / 3);

  for (let i = 0; i < vertCount; i++) {
    const k = `${Math.round(positions[i * 3] * 200)}_${Math.round(positions[i * 3 + 1] * 200)}_${Math.round(positions[i * 3 + 2] * 200)}`;
    const prev = accum.get(k);
    if (prev) {
      prev[0] += flat[i * 3];
      prev[1] += flat[i * 3 + 1];
      prev[2] += flat[i * 3 + 2];
    } else {
      accum.set(k, [flat[i * 3], flat[i * 3 + 1], flat[i * 3 + 2]]);
    }
  }

  const smooth = new Float32Array(positions.length);
  for (let i = 0; i < vertCount; i++) {
    const k = `${Math.round(positions[i * 3] * 200)}_${Math.round(positions[i * 3 + 1] * 200)}_${Math.round(positions[i * 3 + 2] * 200)}`;
    const sum = accum.get(k)!;
    const len = Math.hypot(sum[0], sum[1], sum[2]) || 1;
    smooth[i * 3] = sum[0] / len;
    smooth[i * 3 + 1] = sum[1] / len;
    smooth[i * 3 + 2] = sum[2] / len;
  }
  return smooth;
}

export function instanceExtractedWheelMeshesToFourCorners(
  wheelMeshes: ParsedYftPartGeometry[],
  bodyParts: ParsedYftPartGeometry[],
  bones: Array<{ name: string; translation: [number, number, number] }>
): ParsedYftPartGeometry[] {
  // Shared bounds position the assembly; each source mesh keeps its own material and UVs.
  const mergedPositions = concatFloat32Arrays(wheelMeshes.map((w) => w.positions));

  let wMinX = Infinity,
    wMinY = Infinity,
    wMinZ = Infinity;
  let wMaxX = -Infinity,
    wMaxY = -Infinity,
    wMaxZ = -Infinity;
  for (let i = 0; i < mergedPositions.length; i += 3) {
    const x = mergedPositions[i];
    const y = mergedPositions[i + 1];
    const z = mergedPositions[i + 2];
    if (x < wMinX) wMinX = x;
    if (y < wMinY) wMinY = y;
    if (z < wMinZ) wMinZ = z;
    if (x > wMaxX) wMaxX = x;
    if (y > wMaxY) wMaxY = y;
    if (z > wMaxZ) wMaxZ = z;
  }
  const wCx = (wMinX + wMaxX) / 2;
  const wCy = (wMinY + wMaxY) / 2;
  const wCz = (wMinZ + wMaxZ) / 2;
  const wheelRadius = Math.max(0.28, (wMaxY - wMinY) / 2);

  // Compute body bounds to find the 4 wheel-arch targets if skeleton bone translations aren't present
  let bMinX = Infinity,
    bMinY = Infinity,
    bMinZ = Infinity;
  let bMaxX = -Infinity,
    bMaxY = -Infinity,
    bMaxZ = -Infinity;
  for (const p of bodyParts) {
    for (let i = 0; i < p.positions.length; i += 3) {
      const x = p.positions[i];
      const y = p.positions[i + 1];
      const z = p.positions[i + 2];
      if (x < bMinX) bMinX = x;
      if (y < bMinY) bMinY = y;
      if (z < bMinZ) bMinZ = z;
      if (x > bMaxX) bMaxX = x;
      if (y > bMaxY) bMaxY = y;
      if (z > bMaxZ) bMaxZ = z;
    }
  }

  const halfW = Math.max(0.75, (bMaxX - bMinX) / 2);
  const halfL = Math.max(1.6, (bMaxZ - bMinZ) / 2);
  const bCx = (bMinX + bMaxX) / 2;
  const bCz = (bMinZ + bMaxZ) / 2;
  const defaultWheelY = bMinY + wheelRadius * 0.96;

  const findWheelBonePos = (
    boneName: string,
    fallback: [number, number, number]
  ): [number, number, number] => {
    const found = bones.find((b) => b.name.toLowerCase() === boneName);
    if (
      found &&
      Math.abs(found.translation[0]) > 0.35 &&
      Math.abs(found.translation[2]) > 0.6
    ) {
      return found.translation;
    }
    return fallback;
  };

  const corners: Array<{
    boneName: 'wheel_lf' | 'wheel_rf' | 'wheel_lr' | 'wheel_rr';
    target: [number, number, number];
    mirrorX: boolean;
  }> = [
    {
      boneName: 'wheel_lf',
      target: findWheelBonePos('wheel_lf', [bCx + halfW * 0.82, defaultWheelY, bCz + halfL * 0.6]),
      mirrorX: false,
    },
    {
      boneName: 'wheel_rf',
      target: findWheelBonePos('wheel_rf', [bCx - halfW * 0.82, defaultWheelY, bCz + halfL * 0.6]),
      mirrorX: true,
    },
    {
      boneName: 'wheel_lr',
      target: findWheelBonePos('wheel_lr', [bCx + halfW * 0.82, defaultWheelY, bCz - halfL * 0.58]),
      mirrorX: false,
    },
    {
      boneName: 'wheel_rr',
      target: findWheelBonePos('wheel_rr', [bCx - halfW * 0.82, defaultWheelY, bCz - halfL * 0.58]),
      mirrorX: true,
    },
  ];

  return corners.flatMap((corner, cIdx) => wheelMeshes.map((source, sourceIndex): ParsedYftPartGeometry => {
    const pos = new Float32Array(source.positions.length);
    const norm = new Float32Array(source.normals.length);
    const indices = source.indices ? new Uint32Array(source.indices) : Uint32Array.from({ length: source.vertexCount }, (_, index) => index);
    const signX = corner.mirrorX ? -1 : 1;

    for (let i = 0; i < source.positions.length; i += 3) {
      pos[i] = (source.positions[i] - wCx) * signX + corner.target[0];
      pos[i + 1] = source.positions[i + 1] - wCy + corner.target[1];
      pos[i + 2] = source.positions[i + 2] - wCz + corner.target[2];

      norm[i] = source.normals[i] * signX;
      norm[i + 1] = source.normals[i + 1];
      norm[i + 2] = source.normals[i + 2];
    }

    // If mirrored on X, swap triangle winding (v1 <-> v2) so normals face outward
    if (corner.mirrorX) {
      for (let i = 0; i + 2 < indices.length; i += 3) {
        const second = indices[i + 1]; indices[i + 1] = indices[i + 2]; indices[i + 2] = second;
      }
    }

    return {
      ...source,
      id: sourceIndex ? `${corner.boneName}_${sourceIndex}` : corner.boneName,
      name: `${formatBoneDisplayName(corner.boneName)} [${source.diffuseTextureName || source.authoredShader || source.shader}]`,
      boneName: corner.boneName,
      category: 'wheel',
      positions: pos,
      normals: norm,
      indices,
      uvs: new Float32Array(source.uvs),
      uvsSecondary: source.uvsSecondary ? new Float32Array(source.uvsSecondary) : undefined,
      explodeVector: computeExplodeVectorForBone(corner.boneName, cIdx),
    };
  }));
}

function normalizeMultiPartBounds(parts: ParsedYftPartGeometry[], sourceSpace?: NonNullable<ParsedYftVehicleModel['sourceSpace']>): ParsedYftPartGeometry[] {
  let minX = Infinity,
    minY = Infinity,
    minZ = Infinity;
  let maxX = -Infinity,
    maxY = -Infinity,
    maxZ = -Infinity;

  for (const p of parts) {
    for (let i = 0; i < p.positions.length; i += 3) {
      const x = p.positions[i];
      const y = p.positions[i + 1];
      const z = p.positions[i + 2];
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (z < minZ) minZ = z;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
      if (z > maxZ) maxZ = z;
    }
  }

  if (!Number.isFinite(minX)) return parts;

  const maxSpan = Math.max(maxX - minX, maxY - minY, maxZ - minZ, 0.001);
  const scale = maxSpan > 7.5 || maxSpan < 1.5 ? 4.5 / maxSpan : 1.0;
  const cx = (minX + maxX) / 2;
  const cz = (minZ + maxZ) / 2;

  if (scale !== 1.0 || Math.abs(minY) > 0.15 || Math.abs(cx) > 0.25 || Math.abs(cz) > 0.25) {
    if (sourceSpace) {
      sourceSpace.scale = scale;
      sourceSpace.offset = [-cx * scale, -minY * scale, -cz * scale];
    }
    for (const p of parts) {
      for (let i = 0; i < p.positions.length; i += 3) {
        p.positions[i] = (p.positions[i] - cx) * scale;
        p.positions[i + 1] = (p.positions[i + 1] - minY) * scale;
        p.positions[i + 2] = (p.positions[i + 2] - cz) * scale;
      }
    }
  }

  return parts;
}

function classifyBoneCategory(boneName: string): 'primary' | 'secondary' | 'accent' | 'wheel' {
  const b = boneName.toLowerCase();
  if (b.startsWith('wheel_') || b.includes('pneu') || b.includes('koleso')) return 'wheel';
  if (
    b.includes('karoseria') ||
    b.includes('karoserie') ||
    b.includes('chassis_shell') ||
    b.includes('body_shell') ||
    b.includes('bodyshell') ||
    b.includes('door') ||
    b.includes('dvere') ||
    b.includes('bonnet') ||
    b.includes('kapota') ||
    b.includes('boot') ||
    b.includes('kufor') ||
    b.includes('bumper') ||
    b.includes('naraznik')
  )
    return 'primary';
  if (
    b.includes('windscreen') ||
    b.includes('sklo') ||
    b.includes('glass') ||
    b.includes('window') ||
    b.includes('spoiler')
  )
    return 'secondary';
  return 'accent';
}

function classifyBoneShader(boneName: string): RageShaderId {
  const b = boneName.toLowerCase();
  if (b.startsWith('wheel_') || b.includes('pneu') || b.includes('koleso')) return 'vehicle_mesh.sps';
  if (b.includes('windscreen') || b.includes('glass') || b.includes('window') || b.includes('sklo'))
    return 'vehicle_vehglass.sps';
  if (b.includes('spoiler') || b.includes('diffuser') || b.includes('carbon'))
    return 'vehicle_carbon.sps';
  if (
    b.includes('headlight') ||
    b.includes('taillight') ||
    b.includes('light') ||
    b.includes('svetla') ||
    b.includes('odrazky') ||
    b.includes('siren') ||
    b.includes('rampa') ||
    b.includes('majak')
  )
    return 'vehicle_lightsemissive.sps';
  if (
    b.includes('exhaust') ||
    b.includes('vyfuk') ||
    b.includes('engine') ||
    b.includes('motor') ||
    b.includes('grille') ||
    b.includes('maska') ||
    b.includes('ram_masky') ||
    b.includes('plast') ||
    b.includes('interier') ||
    b.includes('interior') ||
    b.includes('palubovka') ||
    b.includes('sedadla') ||
    b.includes('volant') ||
    b.includes('spz') ||
    b.includes('detail') ||
    b.includes('trim')
  )
    return 'vehicle_mesh.sps';
  return 'vehicle_paint3.sps';
}

function formatBoneDisplayName(boneName: string): string {
  return `${boneName}.mesh`;
}

function computeExplodeVectorForBone(boneName: string, idx: number): [number, number, number] {
  const b = boneName.toLowerCase();
  if (b === 'karoseria' || b === 'chassis_shell' || b === 'chassis') return [0, 0.25, 0];
  if (b === 'bonnet' || b === 'kapota') return [0, 0.65, 0.85];
  if (b === 'boot' || b === 'kufor') return [0, 0.55, -0.95];
  if (b === 'door_dside_f') return [0.95, 0.15, 0.25];
  if (b === 'door_pside_f') return [-0.95, 0.15, 0.25];
  if (b === 'door_dside_r') return [0.95, 0.15, -0.25];
  if (b === 'door_pside_r') return [-0.95, 0.15, -0.25];
  if (b === 'grille_f' || b === 'maska' || b === 'ram_masky') return [0, 0.1, 1.15];
  if (b === 'bumper_f' || b === 'naraznik_p' || b === 'predne_svetla') return [0, -0.1, 1.1];
  if (b === 'bumper_r' || b === 'zadne_svetla' || b === 'spz_back' || b === 'odrazky') return [0, -0.1, -1.05];
  if (b.includes('siren') || b.includes('rampa') || b.includes('spoiler') || b === 'bocne_svetla')
    return [0, 0.9, -0.15];
  if (b.includes('windscreen') || b.includes('sklo') || b.includes('glass')) return [0, 0.85, 0.05];
  if (b === 'interier' || b === 'palubovka' || b === 'sedadla' || b === 'volant') return [0, 0.5, 0.1];
  if (b === 'wheel_lf') return [0.85, -0.1, 0.55];
  if (b === 'wheel_rf') return [-0.85, -0.1, 0.55];
  if (b === 'wheel_lr') return [0.85, -0.1, -0.55];
  if (b === 'wheel_rr') return [-0.85, -0.1, -0.55];
  const angle = (idx * 1.1) % (Math.PI * 2);
  return [Math.cos(angle) * 0.4, 0.45, Math.sin(angle) * 0.4];
}

function deriveSignatureColors(
  _filename: string,
  _bytes: Uint8Array,
  _isPolice: boolean
): { primary: string; secondary: string } {
  // Always use clean neutral factory white base coat (#F8FAFC) + deep blue livery accent (#1D4ED8)
  // so imported vehicles display their live livery 1:1 without any random color tinting.
  return { primary: '#F8FAFC', secondary: '#1D4ED8' };
}

/**
 * Generates an explicitly marked procedural studio demo for tests and preview samples.
 */
export function createSampleUploadableYftBuffer(carName = 'kodiaqpz_hi'): ArrayBuffer {
  const header = new Uint8Array([
    0x52, 0x53, 0x43, 0x37, // 'RSC7' magic
    0xa2, 0x00, 0x00, 0x00, // Version 162
    0x00, 0x20, 0x05, 0x00, // System flags
    0x00, 0x40, 0x08, 0x00, // Graphics flags
  ]);
  const boneStringPayload = new TextEncoder().encode(
    `LSC_STUDIO_DEMO\0\0${carName}\x00chassis_shell\x00bonnet\x00boot\x00door_dside_f\x00door_pside_f\x00door_dside_r\x00door_pside_r\x00grille_f\x00bumper_f\x00bumper_r\x00windscreen\x00siren_lightbar\x00wheel_lf\x00wheel_rf\x00wheel_lr\x00wheel_rr\x00vehicle_paint3.sps\x00vehicle_carbon.sps\x00`
  );
  const out = new Uint8Array(header.length + boneStringPayload.length + 256);
  out.set(header, 0);
  out.set(boneStringPayload, header.length);
  return out.buffer;
}
