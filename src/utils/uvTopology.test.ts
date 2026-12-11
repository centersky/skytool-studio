import test from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas, loadImage, type Canvas } from '@napi-rs/canvas';
import { analyzeVehicleUvLayout, findHitIslandAtUv, inspectAndCorrectVehicleUvLayout, type UvMappablePart } from './liveryUvMapper.ts';
import { canEditUvIslandIndependently, detectTopologicalUvOverlaps, extractTopologicalUvIslands, findUvIslandForTriangle, uvTrianglesOverlap } from './uvTopology.ts';
import { getUvTemplateExportSize, renderVehicleUvTemplateToCanvas } from './uvTemplateRenderer.ts';
import { extractPartUvTriangles } from '../three/vehicleBuilder.ts';
import { renderLiveryToCanvas } from '../three/proceduralTextures.ts';
import * as THREE from 'three';
import { parseWavefrontObjMultiPart } from './yftMeshParser.ts';
import { auditUvTemplateGeometry } from './uvGeometryAudit.ts';
import { applyPartUvProjectionToMesh } from '../three/vehicleBuilder.ts';
import { getTextureUvs, shaderTextureUvChannel } from './vehicleTextureMapping.ts';

// Analytic topology fixtures, not replacement vehicle layouts.
function quad(overrides: Partial<UvMappablePart> = {}): UvMappablePart {
  return {
    id: 'door', boneName: 'door_dside_f', category: 'primary', isLiveryPaint: true,
    hasAuthoredUvs: true, liveryTextureName: 'sign_1',
    positions: new Float32Array([0,0,0, 1,0,0, 1,1,0, 0,1,0]),
    normals: new Float32Array([0,0,1, 0,0,1, 0,0,1, 0,0,1]),
    uvs: new Float32Array([0.125,0.125, 0.875,0.125, 0.875,0.875, 0.125,0.875]),
    indices: new Uint32Array([0,1,2, 0,2,3]), ...overrides,
  };
}
const asCanvas = (canvas: Canvas) => canvas as unknown as HTMLCanvasElement;
const rgba = (canvas: Canvas, x: number, y: number) => [...canvas.getContext('2d').getImageData(x,y,1,1).data];

test('mixed material UV channels drive identical template and 3D coordinates without changing source arrays', () => {
  const secondary = new Float32Array([.25,.25, .5,.25, .5,.5, .25,.5]);
  const parts = [quad({ id: 'uv0', textureUvChannel: 0, uvsSecondary: secondary }),
    quad({ id: 'uv1', textureUvChannel: 1, textureSampler: 'DiffuseSampler2', uvsSecondary: secondary })];
  const analysis = analyzeVehicleUvLayout(parts);
  for (const part of parts) {
    const source = part.uvs.slice(), sourceSecondary = part.uvsSecondary!.slice();
    const island = analysis.boneIslands!.find((island) => island.partId === part.id)!;
    assert.equal(island.uvChannel, part.textureUvChannel);
    const mesh = new THREE.Mesh(new THREE.BufferGeometry());
    mesh.geometry.setAttribute('position', new THREE.BufferAttribute(part.positions, 3));
    mesh.userData = { textureUvChannel: part.textureUvChannel, baseGlobalUvs: part.uvs, baseSecondaryUvs: secondary, isImportedVehicleMesh: true };
    applyPartUvProjectionToMesh(mesh, 'smart_livery', 1, 0, 0, 0);
    assert.deepEqual(mesh.geometry.getAttribute('uv').array, getTextureUvs(part));
    assert.deepEqual(island.uvTriangles.slice(0, 6), getTextureUvs(part)!.slice(0, 6));
    assert.deepEqual(part.uvs, source);
    assert.deepEqual(part.uvsSecondary, sourceSecondary);
    applyPartUvProjectionToMesh(mesh, 'smart_livery', 1, 0, 0, 0, 0);
    assert.deepEqual(mesh.geometry.getAttribute('uv').array, source, 'Explicit diagnostic channel overrides remain possible');
  }
});

test('a missing required UV1 channel is reported and never replaced by UV0 or generated UVs', () => {
  const part = quad({ textureUvChannel: 1 });
  const islands = extractTopologicalUvIslands([part]);
  assert.equal(islands.length, 0);
  const audit = auditUvTemplateGeometry([part], islands, 'sign_1');
  assert.equal(audit.parts[0].uvChannel, 1);
  assert.equal(audit.parts[0].exclusions[0].reason, 'missing_authored_uv_channel');
  const mesh = new THREE.Mesh(new THREE.BufferGeometry());
  mesh.geometry.setAttribute('position', new THREE.BufferAttribute(part.positions, 3));
  mesh.userData = { textureUvChannel: 1, baseGlobalUvs: part.uvs, isImportedVehicleMesh: true };
  applyPartUvProjectionToMesh(mesh, 'smart_livery', 1, 0, 0, 0);
  assert.deepEqual(mesh.geometry.getAttribute('uv').array, new Float32Array(8));
  const uv1Only = quad({ textureUvChannel: 1, hasAuthoredUvs: false, hasAuthoredSecondaryUvs: true, uvsSecondary: part.uvs.slice(), uvs: new Float32Array(8) });
  const analysis = analyzeVehicleUvLayout([uv1Only]);
  assert.equal(analysis.hasAuthoredUvs, true, 'A valid bound UV1 does not require an authored UV0');
  assert.equal(analysis.boneIslands![0].triangleCount, 2);
});

test('vehicle shader semantics distinguish primary, secondary, third and unsupported UV2 samplers', () => {
  assert.equal(shaderTextureUvChannel('vehicle_paint1.sps', 'DiffuseSampler'), 0);
  assert.equal(shaderTextureUvChannel('vehicle_paint3.sps', 'DiffuseSampler'), 0);
  assert.equal(shaderTextureUvChannel('vehicle_paint3.sps', 'DiffuseSampler2'), 1);
  assert.equal(shaderTextureUvChannel('vehicle_paint3_lvr.sps', 'DiffuseSampler3'), 1);
  assert.equal(shaderTextureUvChannel('vehicle_paint8.sps', 'DiffuseSampler'), 1);
  assert.equal(shaderTextureUvChannel('vehicle_cloth2.sps', 'DiffuseSampler2'), 0);
  assert.throws(() => shaderTextureUvChannel('vehicle_paint9.sps', 'DiffuseSampler'), /requires UV2/);
});

test('edge connectivity removes only internal diagonals and preserves exact source triangle identity', () => {
  const part = quad();
  const before = part.uvs.slice();
  const [island] = extractTopologicalUvIslands([part]);
  assert.equal(island.boundaryEdges.length/4, 4);
  assert.deepEqual(island.triangleIndices, new Uint32Array([0,1]));
  assert.equal(findUvIslandForTriangle([island], 'door', 1), island);
  assert.equal(findUvIslandForTriangle([island], 'different_material', 1), undefined);
  assert.deepEqual(part.uvs, before);
});

test('explicit non-livery materials stay excluded even on primary body meshes with a livery texture name', () => {
  const body = quad({ id: 'body', liveryTextureName: 'remap' });
  const interior = quad({ id: 'interior', boneName: 'chassis', isLiveryPaint: false, liveryTextureName: 'seda' });
  const before = interior.uvs.slice();
  const analysis = analyzeVehicleUvLayout([body, interior]);
  assert.deepEqual(analysis.paintableTextureTargets!.map((target) => target.textureName), ['remap']);
  assert.ok(analysis.boneIslands!.every((island) => island.partId === 'body'));
  assert.equal(interior.isLiveryPaint, false);
  assert.deepEqual(interior.uvs, before);
});

test('normal-split, non-indexed mesh vertices still share a real 3D and UV edge', () => {
  const part = quad();
  const ids = [...part.indices!];
  const expanded = quad({ indices: undefined,
    positions: new Float32Array(ids.flatMap((i) => [...part.positions.slice(i*3,i*3+3)])),
    uvs: new Float32Array(ids.flatMap((i) => [...part.uvs.slice(i*2,i*2+2)])),
  });
  const islands = extractTopologicalUvIslands([expanded]);
  assert.equal(islands.length, 1);
  assert.equal(islands[0].boundaryEdges.length/4, 4);
});

test('UV seams below a pixel are not welded and point contacts do not merge islands', () => {
  const part = quad();
  const ids = [...part.indices!];
  const expanded = quad({ indices: undefined,
    positions: new Float32Array(ids.flatMap((i) => [...part.positions.slice(i*3,i*3+3)])),
    uvs: new Float32Array(ids.flatMap((i) => [...part.uvs.slice(i*2,i*2+2)])),
  });
  expanded.uvs[6] += 0.00001;
  assert.equal(extractTopologicalUvIslands([expanded]).length, 2);
  const touching = quad({ positions: new Float32Array([0,0,0, 1,0,0, 1,1,0, 2,1,0, 2,2,0]),
    uvs: new Float32Array([0,0, .3,0, .3,.3, .6,.3, .6,.6]), indices: new Uint32Array([0,1,2, 2,3,4]) });
  assert.equal(extractTopologicalUvIslands([touching]).length, 2);
});

test('stacked UV shells stay distinct across disconnected geometry and material domains', () => {
  const a = quad();
  const b = quad({ id: 'other_material', positions: Float32Array.from(a.positions, (v,i) => i%3 === 2 ? v+2 : v) });
  const islands = extractTopologicalUvIslands([a,b]);
  assert.equal(islands.length, 2);
  assert.deepEqual(detectTopologicalUvOverlaps(islands.map((island) => ({ ...island, textureTarget: 'sign_1' }))).pairs, [[0,1]]);
  assert.equal(detectTopologicalUvOverlaps(islands.map((island,i) => ({ ...island, textureTarget: `sign_${i}` }))).pairs.length, 0);
});

test('triangle overlap tests reject empty bounding-box intersections and edge contacts', () => {
  const a: [number,number,number,number,number,number] = [0,0, 1,0, 0,1];
  assert.equal(uvTrianglesOverlap(a, [1,1, 1,.6, .6,1]), false);
  assert.equal(uvTrianglesOverlap(a, [1,0, 1,1, 0,1]), false);
  assert.equal(uvTrianglesOverlap(a, [0,1, 1,0, 0,0]), true);
});

test('tiny islands and UV coordinates outside the atlas remain unmodified', () => {
  const part = quad({ uvs: new Float32Array([1.000001,-.1, 1.000002,-.1, 1.000002,-.099999, 1.000001,-.099999]) });
  const [island] = extractTopologicalUvIslands([part]);
  assert.equal(island.triangleIndices.length, 2);
  assert.equal(island.uvTriangles[0], part.uvs[0]);
  assert.equal(island.uvTriangles[1], part.uvs[1]);
});

test('preserve mode never invents UVs or a secondary channel', () => {
  const part = quad({ hasAuthoredUvs: false, uvs: new Float32Array(8) });
  const before = part.uvs.slice();
  inspectAndCorrectVehicleUvLayout([part], { preserveAuthoredUvsWithoutMutation: true });
  assert.deepEqual(part.uvs, before);
  assert.equal(part.uvsSecondary, undefined);
  assert.equal(part.hasAuthoredUvs, false);
});

test('viewport triangle extraction has no 16k triangle cap, wrapping, or long-edge rejection', () => {
  const uv = new Float32Array(16001*6);
  for (let i=0;i<uv.length;i+=6) uv.set([1.25,0, 2,0, 1.25,1],i);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv,2));
  assert.deepEqual(extractPartUvTriangles([new THREE.Mesh(geometry)]), uv);
});

test('Clean Template PNG has no internal diagonal; Technical Wireframe does', () => {
  const analysis = analyzeVehicleUvLayout([quad()]);
  const canvas = createCanvas(256,256);
  renderVehicleUvTemplateToCanvas(asCanvas(canvas), null, analysis, { templateStyle:'transparent_uv', uvDisplayMode:'clean_template', showWireframe:true });
  assert.equal(rgba(canvas,128,128)[3], 0, 'Explicit Clean mode must override legacy wireframe flags');
  assert.ok(rgba(canvas,32,128)[3] > 0, 'Actual UV boundary is present');
  renderVehicleUvTemplateToCanvas(asCanvas(canvas), null, analysis, { templateStyle:'transparent_uv', uvDisplayMode:'technical_wireframe' });
  assert.ok(rgba(canvas,127,128)[3] > 0 || rgba(canvas,128,127)[3] > 0);
});

test('texture target filtering never falls back to another material', () => {
  const canvas = createCanvas(256,256);
  const analysis = analyzeVehicleUvLayout([quad()]);
  renderVehicleUvTemplateToCanvas(asCanvas(canvas), analysis.boneIslands![0].uvTriangles, analysis, {
    templateStyle:'transparent_uv', targetTextureName:'sign_2', uvDisplayMode:'technical_wireframe',
  });
  assert.ok(canvas.getContext('2d').getImageData(0,0,256,256).data.every((value) => value === 0));
});

test('original texture export uses the selected material dimensions, including non-square images', () => {
  const entries = [
    { id:'a',name:'sign_1',width:4096,height:2048 },
    { id:'b',name:'sign_2',width:1024,height:512 },
  ] as Parameters<typeof getUvTemplateExportSize>[1];
  assert.deepEqual(getUvTemplateExportSize('original',entries,'sign_2.dds'), { width:1024,height:512 });
  assert.deepEqual(getUvTemplateExportSize(4096,entries), { width:4096,height:4096 });
  assert.deepEqual(getUvTemplateExportSize(2048,entries), { width:2048,height:2048 });
});

test('exported white PNG reimports pixel-for-pixel through the real livery renderer', async () => {
  const canvas = createCanvas(256,128);
  renderVehicleUvTemplateToCanvas(asCanvas(canvas), null, analyzeVehicleUvLayout([quad()]), { templateStyle:'white' });
  const image = await loadImage(canvas.toBuffer('image/png'));
  const imported = createCanvas(256,128);
  renderLiveryToCanvas(asCanvas(imported), { baseColor:'#FFFFFF',secondaryColor:'#000000',pearlescentColor:'#FFFFFF',dirtLevel:0,
    liveryPreset:'clean_factory',stamps:[],customImage:image as unknown as HTMLImageElement });
  assert.deepEqual(imported.getContext('2d').getImageData(0,0,256,128).data, canvas.getContext('2d').getImageData(0,0,256,128).data);
});

test('independent panel painting clips to triangles, not their rectangular bounds', () => {
  const analysis = analyzeVehicleUvLayout([quad({ indices:new Uint32Array([0,1,2]) })]);
  const island = analysis.boneIslands![0];
  assert.equal(canEditUvIslandIndependently(island),true);
  const canvas = createCanvas(256,256);
  renderLiveryToCanvas(asCanvas(canvas), { baseColor:'#FFFFFF',secondaryColor:'#000000',pearlescentColor:'#FFFFFF',dirtLevel:0,
    liveryPreset:'clean_factory',stamps:[],customImage:null,uvAnalysis:analysis,
    photoshopLayers:[{id:'paint',name:'paint',type:'hood_wrap',targetPanel:'uv_raw',targetIslandId:island.id,
      visible:true,locked:false,opacity:1,blendMode:'source-over',mirrorFlanks:false,u:.5,v:.5,width:1,height:1,rotation:0,color:'#0000FF',secondaryColor:'#0000FF',text:'',subtext:''}],
  });
  assert.deepEqual(rgba(canvas,64,64),[255,255,255,255], 'Outside triangle but inside bbox must stay unpainted');
  assert.deepEqual(rgba(canvas,192,192),[0,0,255,255]);
});

test('shared islands prohibit independent painting while unique mirrored islands retain raw UV editing', () => {
  const a = quad(), b = quad({id:'shared',boneName:'door_pside_f'});
  const analysis = analyzeVehicleUvLayout([a,b]);
  assert.ok(analysis.boneIslands!.every((island) => !canEditUvIslandIndependently(island)));
  assert.equal(canEditUvIslandIndependently({partId:'unique',triangleIndices:new Uint32Array([0]),isMirrored:true}),true);
  const [island] = analysis.boneIslands!;
  assert.equal(findHitIslandAtUv(.1,.9,[island]),null);
});

test('UV folds and non-manifold shared edges remain separate sheets', () => {
  const fold = quad({ indices:new Uint32Array([0,1,2, 0,1,3]) });
  const islands = extractTopologicalUvIslands([fold]);
  assert.equal(islands.length,2);
  assert.equal(detectTopologicalUvOverlaps(islands).pairs.length,1);
  const nonManifold = quad({ indices:new Uint32Array([0,1,2, 0,1,3, 0,1,2]) });
  assert.equal(extractTopologicalUvIslands([nonManifold]).length,3);
});

test('an island layer affects its own texture domain even when another material uses the same UV pixels', () => {
  const analysis = analyzeVehicleUvLayout([quad(),quad({ id:'other', liveryTextureName:'remap_r' })]);
  const island = analysis.boneIslands!.find((item) => item.partId === 'door')!;
  assert.equal(canEditUvIslandIndependently(island),true);
  const canvas = createCanvas(256,256);
  const options: Parameters<typeof renderLiveryToCanvas>[1] = {
    baseColor:'#FFFFFF',secondaryColor:'#000000',pearlescentColor:'#FFFFFF',dirtLevel:0,
    liveryPreset:'clean_factory',stamps:[],customImage:null,uvAnalysis:analysis,
    photoshopLayers:[{id:'paint',name:'paint',type:'hood_wrap',targetPanel:'uv_raw',targetIslandId:island.id,
      visible:true,locked:false,opacity:1,blendMode:'source-over',mirrorFlanks:false,u:.5,v:.5,width:1,height:1,rotation:0,color:'#0000FF',secondaryColor:'#0000FF',text:'',subtext:''}],
  };
  renderLiveryToCanvas(asCanvas(canvas), { ...options,targetTextureName:'sign_1' });
  assert.deepEqual(rgba(canvas,128,128),[0,0,255,255]);
  renderLiveryToCanvas(asCanvas(canvas), { ...options,targetTextureName:'remap_r' });
  assert.deepEqual(rgba(canvas,128,128),[255,255,255,255]);
});

test('missing OBJ UVs stay missing; tiled and collapsed regions cannot be edited independently', () => {
  const [part] = parseWavefrontObjMultiPart('o bonnet\nv 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3');
  assert.equal(part.hasAuthoredUvs,false);
  assert.ok(part.uvs.every((value) => value === 0));
  assert.equal(analyzeVehicleUvLayout([part]).boneIslands!.length,0);
  for (const uvs of [new Float32Array([2,0, 3,0, 3,1, 2,1]),new Float32Array(8)]) {
    const analysis = analyzeVehicleUvLayout([quad({uvs})]);
    assert.ok(analysis.boneIslands!.every((island) => !canEditUvIslandIndependently(island)));
  }
});

test('explicit paintable material groups are included regardless of skeleton attachment name', () => {
  const parts = ['chassis', 'extra_1', 'misc_a', 'interior_attachment'].map((boneName) => quad({ id: boneName, boneName, liveryTextureName: 'remap' }));
  const islands = analyzeVehicleUvLayout(parts).boneIslands!;
  assert.equal(islands.reduce((sum, island) => sum + island.triangleCount, 0), 8);
  assert.deepEqual(new Set(islands.map((island) => island.partId)), new Set(parts.map((part) => part.id)));
});

test('a collapsed UV neighbour preserves the valid boundary even when an alternate path connects folded faces', () => {
  const part = quad({ uvs: new Float32Array([.125,.125, .875,.125, .125,.875, .5,.125]),
    indices: new Uint32Array([0,1,2, 0,1,3, 1,2,3, 2,0,3]) });
  const [island] = extractTopologicalUvIslands([part]);
  assert.equal(island.triangleIndices.length, 4);
  const edges = new Set<string>();
  for (let i = 0; i < island.boundaryEdges.length; i += 4) {
    const uv = island.boundaryEdges;
    edges.add([`${uv[i]},${uv[i+1]}`, `${uv[i+2]},${uv[i+3]}`].sort().join('|'));
  }
  assert.ok(edges.has(['0.875,0.125', '0.125,0.875'].sort().join('|')), 'Fold edge must survive connectivity through a collapsed face');
  assert.ok(edges.has('0.125,0.125|0.125,0.875'), 'Valid triangle perimeter must survive');
});

test('collapsed UV components keep their source triangles without generating clean triangle strokes', () => {
  const part = quad({ uvs: new Float32Array([.125,.25, .375,.25, .625,.25, .875,.25]) });
  const analysis = analyzeVehicleUvLayout([part]);
  assert.equal(analysis.boneIslands!.reduce((sum, island) => sum + island.triangleCount, 0), 2);
  assert.ok(analysis.boneIslands!.every((island) => island.boundaryEdges.length === 0));
  const canvas = createCanvas(256,256);
  renderVehicleUvTemplateToCanvas(asCanvas(canvas), null, analysis, { templateStyle: 'transparent' });
  assert.ok(canvas.getContext('2d').getImageData(0,0,256,256).data.every((value) => value === 0));
  renderVehicleUvTemplateToCanvas(asCanvas(canvas), null, analysis, { templateStyle: 'transparent', uvDisplayMode: 'technical_wireframe' });
  assert.ok(rgba(canvas,128,192)[3] > 0);
});

test('geometry audit accounts for every source triangle and records exact exclusions without inventing UVs', () => {
  const valid = quad();
  const invalid = quad({ id: 'invalid', uvs: new Float32Array([NaN,0, 1,0, 1,1, 0,1]) });
  const missing = quad({ id: 'missing', hasAuthoredUvs: false });
  const malformed = quad({ id: 'bad-index', indices: new Uint32Array([0,1,999]) });
  const different = quad({ id: 'other', liveryTextureName: 'remap_r' });
  const parts = [valid, invalid, missing, malformed, different];
  const islands = analyzeVehicleUvLayout(parts).boneIslands!;
  const audit = auditUvTemplateGeometry(parts, islands as Required<typeof islands[number]>[], 'sign_1');
  assert.equal(audit.sourceTriangles, 7);
  assert.equal(audit.includedTriangles, 2);
  assert.equal(audit.excludedTriangles, 5);
  assert.equal(audit.parts.find((part) => part.partId === 'other')!.includedTriangles, 0, 'Another texture domain must not contribute included triangles or UV channels to this report');
  const exclusions = audit.parts.flatMap((part) => part.exclusions.map((item) => [part.partId, item.reason, item.triangleIndices]));
  assert.deepEqual(exclusions, [
    ['invalid', 'non_finite_uv_coordinate', [0,1]], ['missing', 'missing_authored_uv_channel', [0,1]],
    ['bad-index', 'invalid_vertex_index', [0]], ['other', 'different_texture_target', [0,1]],
  ]);
  assert.equal(audit.parts[0].sourceOpenMeshEdges, 4, 'An open source surface must be reported, not artificially closed in 3D');
  assert.deepEqual(audit.boundaries[0].oddDegreeVertices, []);
  const incomplete = auditUvTemplateGeometry([valid], [], 'sign_1');
  assert.equal(incomplete.parts[0].exclusions[0].reason, 'valid_target_triangle_missing_from_template');
});

test('texture boundary clipping keeps crossing source edges without adding a fake frame edge or wrapping outside islands', () => {
  const part = quad({ uvs: new Float32Array([-.25,.25, .75,.25, .75,.75, -.25,.75]) });
  const outside = quad({ id: 'outside', uvs: new Float32Array([2,0, 3,0, 3,1, 2,1]) });
  const analysis = analyzeVehicleUvLayout([part, outside]);
  const canvas = createCanvas(256,256);
  renderVehicleUvTemplateToCanvas(asCanvas(canvas), null, analysis, { templateStyle: 'transparent' });
  assert.ok(rgba(canvas,0,64)[3] > 0 || rgba(canvas,0,63)[3] > 0, 'Crossing edge reaches the texture border');
  assert.equal(rgba(canvas,0,128)[3], 0, 'Clipping must not draw a new closure segment on the texture border');
  assert.equal(rgba(canvas,128,128)[3], 0, 'Outside islands must not wrap into the template');
  const audit = auditUvTemplateGeometry([part,outside], analysis.boneIslands! as Required<NonNullable<typeof analysis.boneIslands>[number]>[], 'sign_1');
  assert.equal(audit.parts[0].crossingTextureTriangles, 2);
  assert.equal(audit.parts[1].outsideTextureTriangles, 2);
  assert.equal(audit.includedTriangles, 4, 'Clipped triangles remain in the original mapping');
  assert.deepEqual(part.uvs, new Float32Array([-.25,.25, .75,.25, .75,.75, -.25,.75]));
});

test('high-poly batched template rendering and light outline color preserve crisp boundaries on transparent templates', () => {
  const cols = 60;
  const rows = 50; // 60 * 50 * 2 = 6000 triangles (> 4096 Canvas2D batch threshold)
  const vertCount = (cols + 1) * (rows + 1);
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  for (let r = 0; r <= rows; r++) {
    for (let c = 0; c <= cols; c++) {
      const idx = r * (cols + 1) + c;
      const u = 0.125 + (c / cols) * 0.75;
      const v = 0.125 + (r / rows) * 0.75;
      positions[idx * 3] = u;
      positions[idx * 3 + 1] = v;
      positions[idx * 3 + 2] = 0;
      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = v;
    }
  }
  const indices = new Uint32Array(cols * rows * 6);
  let p = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * (cols + 1) + c;
      const b = a + 1;
      const d = a + (cols + 1);
      const e = d + 1;
      indices[p++] = a; indices[p++] = b; indices[p++] = e;
      indices[p++] = a; indices[p++] = e; indices[p++] = d;
    }
  }
  const highPolyPart = quad({ id: 'high_poly_body', boneName: 'bodyshell', positions, uvs, indices });
  const analysis = analyzeVehicleUvLayout([highPolyPart]);
  assert.equal(analysis.boneIslands!.length, 1);
  assert.equal(analysis.boneIslands![0].triangleCount, 6000);

  const canvas = createCanvas(256, 256);
  renderVehicleUvTemplateToCanvas(asCanvas(canvas), null, analysis, {
    templateStyle: 'transparent',
    uvDisplayMode: 'clean_template',
    wireframeColor: '#F8FAFC',
  });
  const borderPixel = rgba(canvas, 32, 128);
  assert.ok(borderPixel[3] >= 100 && borderPixel[0] > 200 && borderPixel[1] > 200 && borderPixel[2] > 200, `White outline on transparent template must render bright visible boundary pixels, got ${borderPixel}`);
  assert.equal(rgba(canvas, 128, 128)[3], 0, 'Clean template interior must stay transparent even across 6000 batched triangles');

  renderVehicleUvTemplateToCanvas(asCanvas(canvas), null, analysis, {
    templateStyle: 'transparent',
    uvDisplayMode: 'technical_wireframe',
    wireframeColor: '#F8FAFC',
  });
  assert.ok(rgba(canvas, 128, 128)[3] > 0, 'Technical wireframe must batch and render interior triangles past the 4096 threshold');
});

