import { getTextureUvs, resolveTextureUvChannel } from '../src/utils/vehicleTextureMapping.ts';
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { parseUploadedVehicleBuffer } from '../src/utils/yftMeshParser.ts';
import { parseRsc7BinaryArchive } from '../src/utils/rsc7BinaryParser.ts';
import { analyzeVehicleUvLayout } from '../src/utils/liveryUvMapper.ts';
import { getUvTemplateExportSize, renderVehicleUvTemplateToCanvas } from '../src/utils/uvTemplateRenderer.ts';
import { canEditUvIslandIndependently, findUvIslandForTriangle } from '../src/utils/uvTopology.ts';
import { auditUvTemplateGeometry } from '../src/utils/uvGeometryAudit.ts';
import { renderLiveryToCanvas } from '../src/three/proceduralTextures.ts';
import { buildProceduralVehicleRig, applyPartUvProjectionToMesh } from '../src/three/vehicleBuilder.ts';
import { createInitialMaterials, createInitialParts } from '../src/utils/vehiclePresets.ts';
import * as THREE from 'three';

const [modelPath, dictionaryPath] = process.argv.slice(2);
if (!modelPath || !dictionaryPath) throw new Error('Usage: npm run verify:uv -- path/to/vehicle.yft path/to/vehicle.ytd');
const arrayBuffer = async (file: string) => {
  const data = await readFile(file);
  return data.buffer.slice(data.byteOffset, data.byteOffset+data.byteLength);
};
const source = await arrayBuffer(modelPath);
const model = await parseUploadedVehicleBuffer(path.basename(modelPath),source);
assert.equal(model.extractionMode,'RSC7_EXACT_GEOMETRY','Verification requires a real extracted model; procedural reconstruction is forbidden');
const raw = await parseRsc7BinaryArchive(path.basename(modelPath),source);
let originalUvMeshes = 0;
for (const [index, mesh] of raw.meshes.filter((mesh) => !mesh.isWheelMesh).entries()) {
  const part = model.parts.find((part) => part.id === `${mesh.boneName}_${index}`);
  assert.ok(part, `Expected source mesh ${mesh.boneName}_${index}`);
  assert.deepEqual(part.uvs,mesh.uvs,'Import changed authored UV0 coordinates');
  if (mesh.uvsSecondary) assert.deepEqual(part.uvsSecondary,mesh.uvsSecondary,'Import changed authored UV1 coordinates');
  assert.equal(part.textureUvChannel, mesh.textureUvChannel);
  assert.equal(part.textureSampler, mesh.textureSampler);
  originalUvMeshes++;
}
const snapshots = model.parts.map((part) => ({ uvs:part.uvs.slice(),secondary:part.uvsSecondary?.slice() }));
const analysis = analyzeVehicleUvLayout(model.parts);
const islands = analysis.boneIslands!;
let verifiedTriangles = 0;
for (const island of islands) {
  const part = model.parts.find((part) => part.id === island.partId)!;
  const mappedUvs = getTextureUvs(part)!;
  assert.equal(island.uvChannel, resolveTextureUvChannel(part));
  for (let t=0;t<island.triangleCount;t++) {
    const triangle = island.triangleIndices![t];
    for (let corner=0;corner<3;corner++) {
      const vertex = part.indices ? part.indices[triangle*3+corner] : triangle*3+corner;
      assert.equal(island.uvTriangles[t*6+corner*2],mappedUvs[vertex*2]);
      assert.equal(island.uvTriangles[t*6+corner*2+1],mappedUvs[vertex*2+1]);
    }
    verifiedTriangles++;
  }
  assert.equal(findUvIslandForTriangle(islands,island.partId!,island.triangleIndices![0])?.id,island.id);
}

const dictionary = await parseRsc7BinaryArchive(path.basename(dictionaryPath), await arrayBuffer(dictionaryPath));
assert.ok(dictionary.textures.length,'No actual textures decoded from YTD');
const texture = dictionary.textures.find((texture) => /sign_1|remap|livery/i.test(texture.name)) || dictionary.textures[0];
const size = getUvTemplateExportSize('original',[{ ...texture, compression:'DXT5',srgb:true,sourceFile:dictionaryPath }], texture.name);
const target = texture.name;
const targetIslands = islands.filter((island) => island.textureTarget?.toLowerCase() === target.toLowerCase());
assert.ok(targetIslands.length, 'The actual YTD livery must match a mesh material; another target is not a valid fallback');
const destination = path.resolve(process.env.VERIFY_OUTPUT_DIR || '.local/uv-verification');
await mkdir(destination,{recursive:true});
const base = path.basename(modelPath).replace(/\.yft$/i,'');
const audits = analysis.paintableTextureTargets!.map((texture) => auditUvTemplateGeometry(model.parts, islands as Required<typeof islands[number]>[], texture.textureName));
for (const audit of audits) {
  assert.equal(audit.sourceTriangles, audit.includedTriangles + audit.excludedTriangles, 'Triangle accounting is incomplete');
  assert.equal(audit.validUvTriangles, audit.includedTriangles, `Valid geometry was lost for ${audit.target}`);
  assert.ok(audit.parts.every((part) => !part.exclusions.some((item) => item.reason === 'valid_target_triangle_missing_from_template')));
}
if (raw.geometryAudit) for (const geometry of raw.geometryAudit.geometries) {
  assert.equal(geometry.sourceTriangles, geometry.retainedTriangles + geometry.exclusions.reduce((sum, item) => sum + item.triangles, 0), 'Native geometry accounting is incomplete');
}
await writeFile(path.join(destination,'geometry-audit.json'), JSON.stringify({ native: raw.geometryAudit, targets: audits }, null, 2));
const selectedAudit = audits.find((audit) => audit.target === target)!;
const excludedMaterials = new Map<string, { triangles: number; parts: number; reason: string }>();
for (const part of selectedAudit.parts) for (const exclusion of part.exclusions) {
  const key = `${part.texture || '(unassigned)'}:${exclusion.reason}`;
  const row = excludedMaterials.get(key) || { triangles: 0, parts: 0, reason: exclusion.reason };
  row.triangles += exclusion.count; row.parts++; excludedMaterials.set(key, row);
}
const summary = [
  '# UV geometry verification', '', `Model: ${path.resolve(modelPath)}`, `Dictionary: ${path.resolve(dictionaryPath)}`, '',
  '## Source triangles versus template', '', '| Texture | Source | Included | Excluded |', '| --- | ---: | ---: | ---: |',
  ...audits.map((audit) => `| ${audit.target} | ${audit.sourceTriangles} | ${audit.includedTriangles} | ${audit.excludedTriangles} |`), '',
  `## Included parts: ${target}`, '', '| Source part | Triangles | Collapsed UV triangles | Open source mesh edges |', '| --- | ---: | ---: | ---: |',
  ...selectedAudit.parts.filter((part) => part.targetMatches).map((part) => `| ${part.partId} | ${part.includedTriangles} | ${part.collapsedUvTriangles} | ${part.sourceOpenMeshEdges} |`), '',
  '## Geometry outside the selected texture', '', 'These source parts remain in the vehicle. Other texture targets have separate templates.', '',
  '| Texture and exclusion reason | Parts | Triangles |', '| --- | ---: | ---: |',
  ...[...excludedMaterials].map(([key, value]) => `| ${key} | ${value.parts} | ${value.triangles} |`), '',
  '## Native resource audit', '',
  `Geometry references: ${raw.geometryAudit?.geometries.length || 0}. Source triangles before wheel instancing: ${raw.geometryAudit?.geometries.reduce((sum, geometry) => sum + geometry.sourceTriangles, 0) || 0}.`,
  ...((raw.geometryAudit?.geometries || []).flatMap((geometry) => geometry.exclusions.map((exclusion) => `- Geometry 0x${geometry.geometryOffset.toString(16)}, texture ${geometry.textureName || '(unresolved)'}: ${exclusion.triangles} triangles; ${exclusion.reason}.`))),
  ...(raw.geometryAudit?.geometries.some((geometry) => geometry.exclusions.length) ? [] : ['No decoded native geometry was excluded.']), '',
  'LOD membership is read from validated DrawableBase model lists. Unknown membership is retained. Similar bounds do not establish duplicate meshes or LODs.', '',
  '## UV boundaries and clipping', '',
  ...audits.map((audit) => {
    const parts = audit.parts.filter((part) => part.targetMatches);
    return `- ${audit.target}: ${audit.boundaries.length} connected components; ${parts.reduce((sum, part) => sum + part.collapsedUvTriangles, 0)} collapsed source UV triangles; ${parts.reduce((sum, part) => sum + part.outsideTextureTriangles, 0)} triangles outside the texture; ${parts.reduce((sum, part) => sum + part.crossingTextureTriangles, 0)} crossing its boundary; ${audit.boundaries.reduce((sum, boundary) => sum + boundary.oddDegreeVertices.length, 0)} odd-degree UV boundary vertices.`;
  }), '',
  selectedAudit.precision, selectedAudit.clipping, selectedAudit.collapsedUvs, selectedAudit.edgeDuplicates, '',
  'Open source mesh edges are genuine one-face edges within a source mesh/material domain. They are not evidence of discarded faces. Seams, holes, disconnected components and overlapping sheets are retained without fabricated closure edges.', '',
  'Full per-part, per-triangle exclusions, UV seams, non-manifold edges and boundary diagnostics: geometry-audit.json.', '',
];
await writeFile(path.join(destination, 'geometry-audit.md'), summary.join('\n'));
const canvas = createCanvas(size.width,size.height);
const htmlCanvas = canvas as unknown as HTMLCanvasElement;
for (const [mode,style,suffix] of [
  ['clean_template','transparent_uv','clean-transparent'],
  ['clean_template','white','clean-white'],
  ['panel_guides','transparent_uv','guides-overlay'],
  ['technical_wireframe','white','technical-wireframe'],
] as const) {
  renderVehicleUvTemplateToCanvas(htmlCanvas,null,analysis,{uvDisplayMode:mode,templateStyle:style,targetTextureName:target,
    guidesOnlyOverlay:suffix === 'guides-overlay',showPanelLabels:false,showBeltlineGuides:mode === 'panel_guides'});
  await writeFile(path.join(destination,`${base}-${suffix}.png`),canvas.toBuffer('image/png'));
}
renderVehicleUvTemplateToCanvas(htmlCanvas,null,analysis,{uvDisplayMode:'clean_template',templateStyle:'white',targetTextureName:target});
const exported = canvas.toBuffer('image/png');
const image = await loadImage(exported);
const reimported = createCanvas(size.width,size.height);
renderLiveryToCanvas(reimported as unknown as HTMLCanvasElement,{baseColor:'#FFFFFF',secondaryColor:'#000000',pearlescentColor:'#FFFFFF',dirtLevel:0,
  liveryPreset:'clean_factory',stamps:[],customImage:image as unknown as HTMLImageElement,uvAnalysis:analysis});
const a = canvas.getContext('2d').getImageData(0,0,size.width,size.height).data;
const b = reimported.getContext('2d').getImageData(0,0,size.width,size.height).data;
assert.deepEqual(a,b,'Exported PNG did not reimport at pixel-perfect alignment');

// Check actual model triangle edges away from all shell boundaries in both rendered PNGs.
const technicalImage = await loadImage(path.join(destination,`${base}-technical-wireframe.png`));
reimported.getContext('2d').drawImage(technicalImage,0,0);
const technicalPixels = reimported.getContext('2d').getImageData(0,0,size.width,size.height).data;
const boundarySegments = targetIslands.flatMap((island) => {
  const edges: number[][] = [];
  for (let i=0;i<island.boundaryEdges.length;i+=4) edges.push([
    island.boundaryEdges[i]*size.width,(1-island.boundaryEdges[i+1])*size.height,
    island.boundaryEdges[i+2]*size.width,(1-island.boundaryEdges[i+3])*size.height,
  ]);
  return edges;
});
const distanceToSegment = (x:number,y:number,edge:number[]) => {
  const dx=edge[2]-edge[0],dy=edge[3]-edge[1];
  const t=Math.max(0,Math.min(1,((x-edge[0])*dx+(y-edge[1])*dy)/(dx*dx+dy*dy || 1)));
  return Math.hypot(x-edge[0]-t*dx,y-edge[1]-t*dy);
};
let verifiedInternalEdges = 0;
for (const island of targetIslands) {
  const edges = new Map<string,{ uv:number[];count:number }>();
  for (let i=0;i<island.uvTriangles.length;i+=6) for (let e=0;e<3;e++) {
    const n=(e+1)%3,uv=[island.uvTriangles[i+e*2],island.uvTriangles[i+e*2+1],island.uvTriangles[i+n*2],island.uvTriangles[i+n*2+1]];
    const key=[`${uv[0]},${uv[1]}`,`${uv[2]},${uv[3]}`].sort().join('|');
    const existing=edges.get(key);
    if (existing) existing.count++; else edges.set(key,{uv,count:1});
  }
  for (const {uv,count} of edges.values()) {
    if (count !== 2) continue;
    const x=(uv[0]+uv[2])*.5*size.width,y=(1-(uv[1]+uv[3])*.5)*size.height;
    if (x<3 || y<3 || x>=size.width-3 || y>=size.height-3 || boundarySegments.some((edge) => distanceToSegment(x,y,edge)<4)) continue;
    let technicalLine = false;
    for (let dy=-1;dy<=1;dy++) for (let dx=-1;dx<=1;dx++) {
      const offset=((Math.floor(y)+dy)*size.width+Math.floor(x)+dx)*4;
      assert.equal(a[offset],255,'Unexpected triangle line in Clean Template on the actual model');
      assert.equal(a[offset+1],255);
      assert.equal(a[offset+2],255);
      if (technicalPixels[offset]<240) technicalLine=true;
    }
    assert.ok(technicalLine,'Technical Wireframe omitted an actual internal edge');
    if (++verifiedInternalEdges>=32) break;
  }
  if (verifiedInternalEdges>=32) break;
}
assert.ok(verifiedInternalEdges>0,'No testable actual model internal edges');

// Exercise the same scene builder and UV projection used by the 3D viewport with the actual meshes.
const textureMap = new THREE.CanvasTexture(htmlCanvas);
const materials = createInitialMaterials();
const parts = model.parts.map((part) => ({ ...createInitialParts()[0],id:part.id,boneName:part.boneName,name:part.name,
  category:part.category,materialId:'mat_paint_primary',vertexCount:part.vertexCount,triangleCount:part.triangleCount }));
const nodes = buildProceduralVehicleRig('comet_s2',parts,materials,textureMap,textureMap,textureMap,new Map(model.parts.map((part) => [part.id,part])));
let previewUvVertices = 0;
for (const part of model.parts.filter((part) => resolveTextureUvChannel(part) === 1 ? part.hasAuthoredSecondaryUvs : part.hasAuthoredUvs)) {
  const mesh = nodes.partMeshes.get(part.id)![0];
  applyPartUvProjectionToMesh(mesh,'smart_livery',1,0,0,0);
  assert.deepEqual(mesh.geometry.getAttribute('uv').array,getTextureUvs(part),'3D preview UV mapping differs from original');
  assert.equal((mesh.material as THREE.MeshPhysicalMaterial).map,textureMap);
  previewUvVertices += getTextureUvs(part)!.length/2;
}
for (let i=0;i<model.parts.length;i++) {
  assert.deepEqual(model.parts[i].uvs,snapshots[i].uvs);
  assert.deepEqual(model.parts[i].uvsSecondary,snapshots[i].secondary);
}
const report = {
  model:path.resolve(modelPath),dictionary:path.resolve(dictionaryPath),extractionMode:model.extractionMode,
  originalUvMeshes,modelParts:model.parts.length,modelTriangles:model.parts.reduce((sum,part) => sum+part.triangleCount,0),
  verifiedSourceTriangles:verifiedTriangles,templateTriangles:targetIslands.reduce((sum,island) => sum+island.triangleCount,0),
  islands:islands.length,textureTargets:analysis.paintableTextureTargets?.map((target) => ({name:target.textureName,triangles:target.triangleCount,islands:target.islandCount})),
  verifiedInternalEdges,
  boundaryEdges:islands.reduce((sum,island) => sum+island.boundaryEdges.length/4,0),
  fullTriangleEdges:verifiedTriangles*3,
  sharedOrSelfOverlappingIslands:islands.filter((island) => island.selfOverlapping || island.overlapsWithIslandIds?.length).length,
  independentlyEditableIslands:islands.filter(canEditUvIslandIndependently).length,
  texture:texture.name,templateTarget:target,resolution:size,pixelRoundTrip:'identical',previewUvVertices,
  samplerBindings: [...new Map(model.parts.filter((part) => part.isLiveryPaint).map((part) => [part.liveryTextureName || part.diffuseTextureName, { texture: part.liveryTextureName || part.diffuseTextureName, sampler: part.textureSampler, uvChannel: part.textureUvChannel }])).values()],
  geometryAudit: 'geometry-audit.json',
  triangleAccounting: audits.map((audit) => ({ target: audit.target, source: audit.sourceTriangles, included: audit.includedTriangles, excluded: audit.excludedTriangles })),
  viewportVerification:'Scene geometry, texture assignment, and UV arrays verified; GPU screenshot requires manual browser inspection.',
  outputs:['clean-transparent','clean-white','guides-overlay','technical-wireframe'].map((suffix) => `${base}-${suffix}.png`),
};
await writeFile(path.join(destination,'report.json'),JSON.stringify(report,null,2));
console.log(JSON.stringify(report,null,2));
