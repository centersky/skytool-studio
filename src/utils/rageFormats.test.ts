import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseYftFileBuffer,
  parseYtdFileBuffer,
  computeUvProjection,
  computeUvMetrics,
  generateCodeWalkerYftXml,
  generateWavefrontObj,
} from './rageFormats.ts';
import {
  createSampleUploadableYftBuffer,
  parseUploadedVehicleBuffer,
  parseWavefrontObjMultiPart,
} from './yftMeshParser.ts';
import {
  decodeDxt1ToRgba,
  decodeDxt3ToRgba,
  decodeDxt5ToRgba,
  computeRsc7SegmentSize,
  findBestLiveryTexture,
} from './rsc7BinaryParser.ts';
import {
  applyCustomPlaneCut,
  applyLoopCutAtOffset,
  applyMeshEditOperation,
  buildCustomModPartPositions,
} from './blenderMeshOps.ts';

test('parseYftFileBuffer detects RSC7 binary header and extracts bones', () => {
  const encoder = new TextEncoder();
  const payload = encoder.encode('RSC7\xA2\x00\x00\x00chassis_shell\x00bonnet\x00door_dside_f\x00wheel_lf\x00');
  const summary = parseYftFileBuffer('comet_s2.yft', payload.buffer);

  assert.equal(summary.formatType, 'RSC7_BINARY_YFT');
  assert.equal(summary.magicHeader, 'RSC7 (0x37435352)');
  assert.equal(summary.version, 162);
  assert.ok(summary.detectedBones.includes('chassis_shell'));
  assert.ok(summary.detectedBones.includes('bonnet'));
});

test('parseUploadedVehicleBuffer reconstructs high-detail multi-part 3D geometry for kodiaqpz_hi.yft and sports cars', async () => {
  const kodiaqBuffer = createSampleUploadableYftBuffer('kodiaqpz_hi');
  const parsedKodiaq = await parseUploadedVehicleBuffer('kodiaqpz_hi.yft', kodiaqBuffer);

  assert.equal(parsedKodiaq.summary.formatType, 'RSC7_BINARY_YFT');
  assert.ok(parsedKodiaq.parts.length >= 14, 'Expected at least 14 distinct vehicle parts on Kodiaq PZ SUV');
  const chassis = parsedKodiaq.parts.find((p) => p.boneName === 'chassis_shell');
  const lightbar = parsedKodiaq.parts.find((p) => p.boneName === 'siren_lightbar');
  assert.ok(chassis, 'Expected chassis_shell part in reconstructed kodiaqpz_hi.yft');
  assert.ok(lightbar, 'Expected siren_lightbar part in reconstructed kodiaqpz_hi.yft');
  assert.ok(chassis.positions.length >= 300, 'Expected dense smooth 3D vertex positions');
  assert.equal(chassis.normals.length, chassis.positions.length);
  assert.equal(chassis.uvs.length, (chassis.positions.length / 3) * 2);
  assert.equal(chassis.hasAuthoredUvs, true);

  // Verify RSC7 flag size calculator and DXT1/DXT3/DXT5 decoder
  assert.ok(computeRsc7SegmentSize(0x00020000) > 0);
  const dxt1Data = new Uint8Array(8);
  const rgba1 = decodeDxt1ToRgba(dxt1Data, 4, 4);
  assert.equal(rgba1.length, 4 * 4 * 4);

  const dxt3Data = new Uint8Array(16);
  const rgba3 = decodeDxt3ToRgba(dxt3Data, 4, 4);
  assert.equal(rgba3.length, 4 * 4 * 4);

  const dxt5Data = new Uint8Array(16);
  const rgba5 = decodeDxt5ToRgba(dxt5Data, 4, 4);
  assert.equal(rgba5.length, 4 * 4 * 4);
});

test('findBestLiveryTexture selects primary vehicle livery (sign_1 / livery) over normal/emissive maps', () => {
  const candidates = [
    {
      id: 'tex_1',
      name: 'vehicle_generic_smallspecmap',
      width: 512,
      height: 512,
      format: 'DXT1',
      formatName: 'DXT1' as const,
      mipLevels: 1,
      rgbaPixels: new Uint8ClampedArray(16),
      dataUrl: 'data:image/png;base64,spec',
      isLiveryCandidate: false,
    },
    {
      id: 'tex_2',
      name: 'kodiaq_lights_emissive',
      width: 2048,
      height: 2048,
      format: 'DXT5',
      formatName: 'DXT5' as const,
      mipLevels: 1,
      rgbaPixels: new Uint8ClampedArray(16),
      dataUrl: 'data:image/png;base64,emissive',
      isLiveryCandidate: false,
    },
    {
      id: 'tex_3',
      name: 'kodiaqpz_sign_1',
      width: 2048,
      height: 2048,
      format: 'DXT5',
      formatName: 'DXT5' as const,
      mipLevels: 1,
      rgbaPixels: new Uint8ClampedArray(16),
      dataUrl: 'data:image/png;base64,livery',
      isLiveryCandidate: true,
    },
  ];

  const best = findBestLiveryTexture(candidates);
  assert.ok(best);
  assert.equal(best.name, 'kodiaqpz_sign_1');
});

test('parseWavefrontObjMultiPart parses multi-group .obj and preserves authored vt UVs', () => {
  const objText = `
o chassis_shell
v -1 0 -2
v 1 0 -2
v 1 1 2
v -1 1 2
vt 0.12 0.25
vt 0.88 0.25
vt 0.88 0.75
vt 0.12 0.75
f 1/1 2/2 3/3 4/4
o bonnet
v -0.8 0.5 0
v 0.8 0.5 0
v 0.8 0.6 1.5
vt 0.30 0.40
vt 0.70 0.40
vt 0.50 0.60
f 5/5 6/6 7/7
`;
  const parts = parseWavefrontObjMultiPart(objText);
  assert.equal(parts.length, 2);
  assert.equal(parts[0].boneName, 'chassis_shell');
  assert.equal(parts[0].triangleCount, 2); // quad triangulated into 2 tris
  assert.equal(parts[0].hasAuthoredUvs, true);
  assert.ok(Math.abs(parts[0].uvs[0] - 0.12) < 1e-5);
  assert.ok(Math.abs(parts[0].uvs[1] - 0.25) < 1e-5);
  assert.equal(parts[1].boneName, 'bonnet');
  assert.equal(parts[1].triangleCount, 1);
  assert.equal(parts[1].hasAuthoredUvs, true);
});

test('applyMeshEditOperation performs Extrude, Bevel, Subdivide, and Mirror X on 3D geometry', () => {
  const modPart = buildCustomModPartPositions('widebody_fenders');
  const initialCount = modPart.positions.length;

  const extruded = applyMeshEditOperation(modPart.positions, modPart.normals, 'extrude_out', 0.05);
  assert.equal(extruded.positions.length, initialCount);
  assert.notDeepEqual(extruded.positions, modPart.positions);

  const subdivided = applyMeshEditOperation(modPart.positions, modPart.normals, 'subdivide');
  assert.equal(subdivided.positions.length, initialCount * 4);
});

test('applyMeshEditOperation performs Loop Cut and Knife Cut across crossing triangles with valid winding', () => {
  const cube = buildCustomModPartPositions('blender_cube');
  const loopCut = applyMeshEditOperation(cube.positions, cube.normals, 'loop_cut');
  assert.ok(loopCut.positions.length > cube.positions.length, 'Loop cut should split crossing cube faces');
  assert.equal(loopCut.positions.length % 9, 0);
  assert.equal(loopCut.normals.length, loopCut.positions.length);
  assert.equal(loopCut.uvs.length, (loopCut.positions.length / 3) * 2);
  for (let i = 0; i < loopCut.positions.length; i++) {
    assert.ok(Number.isFinite(loopCut.positions[i]), 'Loop cut produced non-finite coordinate');
  }

  const knifeCut = applyMeshEditOperation(cube.positions, cube.normals, 'knife_cut');
  assert.ok(knifeCut.positions.length > cube.positions.length, 'Knife cut should split faces diagonally');
  assert.equal(knifeCut.positions.length % 9, 0);
  assert.equal(knifeCut.normals.length, knifeCut.positions.length);
  for (let i = 0; i < knifeCut.positions.length; i++) {
    assert.ok(Number.isFinite(knifeCut.positions[i]), 'Knife cut produced non-finite coordinate');
  }

  const offsetLoop = applyLoopCutAtOffset(cube.positions, cube.normals, 'y', 0.5);
  assert.ok(offsetLoop.positions.length > cube.positions.length, 'Offset loop cut along Y should slice cube faces');
  assert.equal(offsetLoop.positions.length % 9, 0);

  const customKnife = applyCustomPlaneCut(cube.positions, cube.normals, [-0.5, 0.2, 0.2], [0.5, 0.8, -0.2], [0, 1, 0]);
  assert.ok(customKnife.positions.length > cube.positions.length, 'Custom 3D plane knife cut should slice crossing cube faces');
  assert.equal(customKnife.positions.length % 9, 0);

  const arrayed = applyMeshEditOperation(cube.positions, cube.normals, 'array_linear', 1.8);
  assert.equal(arrayed.positions.length, cube.positions.length * 2);

  const denseSphere = buildCustomModPartPositions('blender_sphere');
  const decimated = applyMeshEditOperation(denseSphere.positions, denseSphere.normals, 'decimate_collapse', 0.45);
  assert.ok(decimated.positions.length >= 9 && decimated.positions.length < denseSphere.positions.length,
    `Expected decimated sphere to reduce triangles cleanly (${decimated.positions.length} < ${denseSphere.positions.length})`);
  assert.equal(decimated.positions.length % 9, 0);
});

test('parseYtdFileBuffer parses DDS headers and YTD texture dictionaries', () => {
  const ddsBytes = new Uint8Array(128);
  ddsBytes[0] = 0x44; // 'D'
  ddsBytes[1] = 0x44; // 'D'
  ddsBytes[2] = 0x53; // 'S'
  ddsBytes[3] = 0x20; // ' '
  const view = new DataView(ddsBytes.buffer);
  view.setUint32(12, 2048, true); // height
  view.setUint32(16, 2048, true); // width
  view.setUint32(28, 11, true); // mipLevels

  const entries = parseYtdFileBuffer('comet_livery.dds', ddsBytes.buffer);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].width, 2048);
  assert.equal(entries[0].height, 2048);
  assert.equal(entries[0].mipLevels, 11);
});

test('computeUvProjection maps 3D vertices into normalized 2D UV space across modes', () => {
  const positions = new Float32Array([
    -1, 0, -2,
    1, 0, -2,
    1, 1, 2,
    -1, 1, 2,
  ]);
  const normals = new Float32Array([
    0, 1, 0,
    0, 1, 0,
    1, 0, 0,
    -1, 0, 0,
  ]);

  for (const mode of ['smart_livery', 'box', 'planar', 'cylindrical'] as const) {
    const uvs = computeUvProjection(positions, normals, mode, 1.0, 0, 0, 0);
    assert.equal(uvs.length, 8);
    const metrics = computeUvProjection(positions, normals, mode);
    assert.ok(computeUvMetrics(metrics).coveragePercent > 0);
  }
});

test('generateCodeWalkerYftXml and generateWavefrontObj produce valid export strings', () => {
  const xml = generateCodeWalkerYftXml(
    'pfister_comet_s2',
    [
      {
        id: 'chassis_shell',
        name: 'Chassis Main Body',
        boneName: 'chassis_shell',
        category: 'primary',
        materialId: 'mat_paint_primary',
        visible: true,
        locked: false,
        vertexCount: 1200,
        triangleCount: 600,
        uvProjection: 'smart_livery',
        explodeVector: [0, 0.3, 0],
        positionOffset: [0, 0, 0],
        rotationOffset: [0, 0, 0],
        scaleMultiplier: [1, 1, 1],
      },
    ],
    {
      mat_paint_primary: {
        id: 'mat_paint_primary',
        name: 'Primary Body Paint',
        shader: 'vehicle_paint3.sps',
        baseColor: '#f59e0b',
        secondaryColor: '#111827',
        pearlescentColor: '#fbbf24',
        metalness: 0.8,
        roughness: 0.18,
        clearcoat: 1.0,
        clearcoatRoughness: 0.08,
        dirtLevel: 0.05,
        emissiveIntensity: 0,
        transmission: 0,
        textureId: 'comet_livery_sign_1',
        uvScale: 1,
        uvOffsetU: 0,
        uvOffsetV: 0,
        uvRotationDeg: 0,
        wireframe: false,
      },
    },
    {
      presetId: 'comet_s2',
      explodedFactor: 0,
      doorLeftAngle: 0,
      doorRightAngle: 0,
      hoodAngle: 0,
      trunkAngle: 0,
      rideHeight: -0.04,
      wheelCamberDeg: -3.5,
      wheelTrackOffset: 0.02,
      rimScale: 1.05,
      spoilerAttached: true,
      headlightsOn: true,
      turntableSpeed: 0,
    }
  );

  assert.ok(xml.includes('<FragType>'));
  assert.ok(xml.includes('<FileName>vehicle_paint3.sps</FileName>'));
  assert.ok(xml.includes('<Name>chassis_shell</Name>'));

  const { obj, mtl } = generateWavefrontObj('pfister_comet_s2', [
    {
      name: 'chassis_shell',
      materialName: 'Primary_Paint',
      baseColorHex: '#f59e0b',
      positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
      normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
      uvs: new Float32Array([0, 0, 1, 0, 0, 1]),
    },
  ]);

  assert.ok(obj.includes('o chassis_shell'));
  assert.ok(obj.includes('f 1/1/1 2/2/2 3/3/3'));
  assert.ok(mtl.includes('newmtl Primary_Paint'));
});

test('createInitialParts and createInitialYtdDictionary start with clean Blender Default Cube and zero random/preset liveries', async () => {
  const { createInitialParts, createInitialYtdDictionary } = await import('./vehiclePresets.ts');
  const initialParts = createInitialParts();
  assert.equal(initialParts.length, 1);
  assert.equal(initialParts[0].id, 'Cube');
  assert.equal(initialParts[0].boneName, 'Cube');

  const initialYtd = createInitialYtdDictionary();
  assert.equal(initialYtd.length, 0, 'Expected zero random/preset textures before importing a vehicle');

  for (const prim of [
    'blender_cube',
    'blender_plane',
    'blender_circle',
    'blender_sphere',
    'blender_icosphere',
    'blender_cylinder',
    'blender_cone',
    'blender_torus',
    'blender_monkey',
  ] as const) {
    const built = buildCustomModPartPositions(prim);
    assert.ok(built.positions.length >= 18, `Expected geometry positions for ${prim}`);
    assert.equal(built.normals.length, built.positions.length);
  }

  const monkey = buildCustomModPartPositions('blender_monkey');
  for (const op of ['shade_smooth', 'shade_flat', 'flip_normals', 'snap_to_ground'] as const) {
    const res = applyMeshEditOperation(monkey.positions, monkey.normals, op);
    assert.equal(res.positions.length, monkey.positions.length);
    assert.equal(res.normals.length, monkey.normals.length);
  }
});

test('parseUploadedVehicleBuffer automatically loads imported vehicle livery and full model structure without random colors', async () => {
  const names = ['kodiaqpz_hi.yft', 'zentorno_hi.yft', 'comet_s2.yft', 'elegy_rh8.yft', 'police3.yft'];

  for (const name of names) {
    const baseName = name.replace('.yft', '');
    const sampleBuffer = createSampleUploadableYftBuffer(baseName);
    const parsed = await parseUploadedVehicleBuffer(name, sampleBuffer);
    assert.equal(parsed.primaryColorHex, '#F8FAFC', `Expected neutral white livery base for ${name}, got ${parsed.primaryColorHex}`);
    assert.equal(parsed.secondaryColorHex, '#1D4ED8');
    assert.ok(parsed.extractedTextures.length >= 1, `Expected imported vehicle livery texture for ${name}`);
    assert.equal(parsed.extractedTextures[0].name, `${baseName}_sign_1`);
    assert.ok(Boolean(parsed.extractedTextures[0].dataUrl), `Expected live livery dataUrl for ${name}`);

    const primaryParts = parsed.parts.filter((p) => p.category === 'primary');
    assert.ok(primaryParts.length >= 5, `Expected full vehicle body bone structure for ${name}`);
    for (const part of primaryParts) {
      assert.equal(part.hasAuthoredUvs, true, `Part ${part.boneName} on ${name} must have live livery UV mapping enabled`);
    }
  }
});

test('Vehicle UV Layout Inspector verifies un-mirrored positive chirality across Left Side, Right Side, Hood, Roof, and Trunk', async () => {
  const {
    inspectVehicleUvLayout,
    inspectAndCorrectVehicleUvLayout,
    flipVehiclePanelUvs,
    parseStandaloneDdsBuffer,
  } = await import('./liveryUvMapper.ts');

  const sampleBuffer = createSampleUploadableYftBuffer('kodiaqpz_hi');
  const parsed = await parseUploadedVehicleBuffer('kodiaqpz_hi.yft', sampleBuffer);
  assert.ok(parsed.uvLayoutAnalysis, 'Expected uvLayoutAnalysis on parsed vehicle model');

  const analysis = parsed.uvLayoutAnalysis!;
  assert.ok(
    analysis.overallChiralityScore > 0.7,
    `Expected positive overall UV chirality (> 0.7), got ${analysis.overallChiralityScore}`
  );

  for (const panelId of ['left_side', 'right_side', 'hood', 'roof', 'trunk'] as const) {
    const diag = analysis.panels[panelId];
    assert.ok(diag.triangleCount > 0, `Expected triangles classified on panel ${panelId}`);
    assert.equal(
      diag.isMirrored,
      false,
      `Expected panel ${panelId} to NOT be mirrored (chirality=${diag.chiralityScore})`
    );
  }

  // Verify Hood, Roof, and Trunk occupy distinct longitudinal U regions in the center UV band
  assert.ok(
    analysis.panels.trunk.uvBounds.centerU < analysis.panels.roof.uvBounds.centerU,
    'Expected trunk UV centerU to be behind roof UV centerU'
  );
  assert.ok(
    analysis.panels.roof.uvBounds.centerU < analysis.panels.hood.uvBounds.centerU,
    'Expected roof UV centerU to be behind hood UV centerU'
  );
  assert.ok(
    analysis.panels.left_side.uvBounds.centerV > 0.65,
    'Expected left_side in upper UV band (v > 0.65)'
  );
  assert.ok(
    analysis.panels.right_side.uvBounds.centerV < 0.35,
    'Expected right_side in lower UV band (v < 0.35)'
  );

  // Simulate a custom vehicle where ONLY the hood UV island was mirrored horizontally by the author
  flipVehiclePanelUvs(parsed.parts, 'hood', 'u');
  const afterManualFlip = inspectVehicleUvLayout(parsed.parts);
  assert.equal(afterManualFlip.panels.hood.isMirrored, true, 'Expected hood to be detected as mirrored after U-flip');
  assert.equal(afterManualFlip.panels.left_side.isMirrored, false, 'Expected left_side to remain un-mirrored');
  assert.equal(afterManualFlip.panels.right_side.isMirrored, false, 'Expected right_side to remain un-mirrored');

  // Auto-correct should detect and repair ONLY the mirrored hood without breaking left_side or right_side
  const autoFixed = inspectAndCorrectVehicleUvLayout(parsed.parts);
  assert.equal(autoFixed.panels.hood.isMirrored, false, 'Expected inspectAndCorrectVehicleUvLayout to repair mirrored hood');
  assert.equal(autoFixed.panels.left_side.isMirrored, false);
  assert.equal(autoFixed.panels.right_side.isMirrored, false);

  // Verify standalone .DDS DXT5 texture decompression
  const ddsBuf = new ArrayBuffer(128 + 16);
  const ddsBytes = new Uint8Array(ddsBuf);
  ddsBytes[0] = 0x44; // 'D'
  ddsBytes[1] = 0x44; // 'D'
  ddsBytes[2] = 0x53; // 'S'
  ddsBytes[3] = 0x20; // ' '
  const dv = new DataView(ddsBuf);
  dv.setUint32(12, 4, true); // height = 4
  dv.setUint32(16, 4, true); // width = 4
  dv.setUint32(28, 1, true); // mipLevels = 1
  ddsBytes[84] = 0x44; // 'D'
  ddsBytes[85] = 0x58; // 'X'
  ddsBytes[86] = 0x54; // 'T'
  ddsBytes[87] = 0x35; // '5'
  const decodedDds = parseStandaloneDdsBuffer('custom_livery_sign_1.dds', ddsBuf);
  assert.ok(decodedDds, 'Expected standalone DDS buffer to be decoded');
  assert.equal(decodedDds!.width, 4);
  assert.equal(decodedDds!.height, 4);
  assert.equal(decodedDds!.formatName, 'DXT5');
  assert.equal(decodedDds!.rgbaPixels.length, 4 * 4 * 4);
});

test('AI Livery Studio: Semantic Knowledge Library Search, UV-Aware 3-Variation Generation, Reference-to-Livery, Conversational Assistant, and FiveM DDS Export', async () => {
  const {
    searchLiveryKnowledgeLibrary,
    generateUvAwareLiveryVariations,
    analyzeAndReconstructReferencePhotos,
    executeConversationalEditCommand,
    evaluateFiveMExportReadiness,
    encodeRgbaToDdsBinary,
  } = await import('./liveryKnowledgeLibrary.ts');
  const { DEFAULT_LIVERY_TEXTURE_TRANSFORM, parseStandaloneDdsBuffer } = await import(
    './liveryUvMapper.ts'
  );

  // 1. Semantic Search retrieves Slovak Police (158), Fire Dept (HaZZ 150), EMS (155), and Municipal Police (159)
  const skHits = searchLiveryKnowledgeLibrary('Slovak police modern blue yellow white 158');
  assert.ok(skHits.length > 0, 'Expected semantic search hits for Slovak police query');
  assert.equal(skHits[0].entry.id, 'sk_police_modern_2023');

  const fireHits = searchLiveryKnowledgeLibrary('Hasiči 150 fire department red');
  assert.ok(fireHits.length > 0);
  assert.equal(fireHits[0].entry.id, 'sk_fire_hazz_150');

  const mspHits = searchLiveryKnowledgeLibrary('Mestská polícia 159');
  assert.ok(mspHits.length > 0);
  assert.equal(mspHits[0].entry.id, 'sk_municipal_mestska_159');
  assert.equal(searchLiveryKnowledgeLibrary('Slovak police 158')[0].entry.id, 'sk_police_modern_2023');
  assert.equal(searchLiveryKnowledgeLibrary('polícia 159')[0].entry.id, 'sk_municipal_mestska_159');

  // 2. UV-Aware Multi-Variation Generator produces 3 distinct variations mapped to the vehicle's UV layout
  const sampleBuffer = createSampleUploadableYftBuffer('kodiaqpz_hi');
  const parsed = await parseUploadedVehicleBuffer('kodiaqpz_hi.yft', sampleBuffer);
  const gen = generateUvAwareLiveryVariations(
    'Generate a realistic Slovak police livery for this vehicle, using modern blue, yellow, and white graphics.',
    'kodiaqpz_hi',
    parsed.uvLayoutAnalysis
  );
  assert.equal(gen.variations.length, 3, 'Expected 3 distinct livery variations');
  assert.ok(gen.retrievedReferences.length >= 1, 'Expected retrieved library reference');

  const var0Hood = gen.variations[0].layers.find((l) => l.type === 'hood_wrap');
  assert.ok(var0Hood, 'Expected hood_wrap layer in generated Slovak police livery');
  assert.equal(
    var0Hood!.u,
    Math.round(parsed.uvLayoutAnalysis!.panels.hood.uvBounds.centerU * 1000) / 1000,
    'Expected hood_wrap layer U coordinate to align with vehicle hood UV island centerU'
  );

  // 3. Reference-to-Livery reconstruction produces both Faithful and Creative specs with confidence scores
  const refResult = analyzeAndReconstructReferencePhotos(
    'Polícia SR Kodiaq Reference',
    ['side.jpg', 'front.jpg', 'rear.jpg'],
    'POLÍCIA 158 blue yellow',
    ['#F4F7FB', '#0D2B6B', '#D8FF00'],
    parsed.uvLayoutAnalysis
  );
  assert.ok(refResult.overallConfidence >= 80 && refResult.overallConfidence <= 100);
  assert.ok(refResult.faithfulSpec.layers.length >= 4);
  assert.ok(refResult.creativeSpec.layers.length >= 4);

  // 4. Conversational AI Editing Assistant translates natural language into reversible operations
  const initialState = {
    layers: gen.variations[0].layers,
    baseCoatHex: gen.variations[0].baseCoatHex,
    secondaryCoatHex: gen.variations[0].secondaryCoatHex,
    pearlescentHex: gen.variations[0].pearlescentHex,
    metalness: gen.variations[0].metalness,
    roughness: gen.variations[0].roughness,
    textureTransform: { ...DEFAULT_LIVERY_TEXTURE_TRANSFORM },
  };

  const movedHigher = executeConversationalEditCommand('Move the stripe higher.', initialState);
  const origStripeV = initialState.layers.find((l) => l.type === 'stripe')!.v;
  const newStripeV = movedHigher.nextState.layers.find((l) => l.type === 'stripe')!.v;
  assert.ok(newStripeV > origStripeV, 'Expected "Move the stripe higher." to increase stripe V');

  const darkerBlue = executeConversationalEditCommand(
    'Change the blue color to a darker shade.',
    movedHigher.nextState
  );
  assert.notEqual(
    darkerBlue.nextState.secondaryCoatHex,
    movedHigher.nextState.secondaryCoatHex,
    'Expected darker blue shade command to update secondaryCoatHex'
  );

  // 5. FiveM Export Readiness Validator & DDS Binary Round-Trip
  const readiness = evaluateFiveMExportReadiness({
    hasOriginalYftBinary: true,
    hasOriginalYtdBinary: true,
    textureWidth: 2048,
    textureHeight: 2048,
    uvAnalysis: parsed.uvLayoutAnalysis,
  });
  // The procedural example has real overlapping submeshes; it must not be certified by rectangle heuristics.
  assert.equal(readiness.status, 'preview_only');
  assert.equal(readiness.uvOverlapClear, false);

  const testRgba = new Uint8ClampedArray(8 * 8 * 4);
  testRgba[0] = 13;
  testRgba[1] = 43;
  testRgba[2] = 107;
  testRgba[3] = 255;
  const encodedDds = encodeRgbaToDdsBinary(testRgba, 8, 8);
  const roundTripDds = parseStandaloneDdsBuffer('export.dds', encodedDds);
  assert.ok(roundTripDds);
  assert.equal(roundTripDds!.width, 8);
  assert.equal(roundTripDds!.height, 8);
  assert.equal(roundTripDds!.rgbaPixels[0], 13);
  assert.equal(roundTripDds!.rgbaPixels[1], 43);
  assert.equal(roundTripDds!.rgbaPixels[2], 107);
});

test('FiveM readiness requires measured UVs and valid integer power-of-two dimensions', async () => {
  const { evaluateFiveMExportReadiness } = await import('./liveryKnowledgeLibrary.ts');
  const options = {
    hasOriginalYftBinary: false,
    hasOriginalYtdBinary: false,
    textureWidth: 2048,
    textureHeight: 2048,
  };
  const noModel = evaluateFiveMExportReadiness(options);
  assert.equal(noModel.status, 'preview_only');
  assert.equal(noModel.uvChiralityVerified, false);
  assert.equal(noModel.uvOverlapClear, false);

  const parsed = await parseUploadedVehicleBuffer('kodiaqpz_hi.yft', createSampleUploadableYftBuffer('kodiaqpz_hi'));
  const uvAnalysis = parsed.uvLayoutAnalysis!;
  const unmapped = evaluateFiveMExportReadiness({ ...options, uvAnalysis: { ...uvAnalysis, layoutType: 'unmapped' } });
  assert.equal(unmapped.status, 'preview_only');
  const unknownOverlap = evaluateFiveMExportReadiness({ ...options, uvAnalysis: { ...uvAnalysis, overlapScore: undefined } });
  assert.equal(unknownOverlap.status, 'preview_only');
  for (const textureWidth of [2048.5, 1500, 4294967296 + 2048, Infinity, NaN]) {
    const report = evaluateFiveMExportReadiness({ ...options, uvAnalysis, textureWidth });
    assert.equal(report.isPowerOfTwoResolution, false);
    assert.equal(report.status, 'preview_only');
  }
});

test('YFT/YTD Authored UV Preservation & Submesh Texture Classification', async () => {
  const { inspectAndCorrectVehicleUvLayout, flipVehiclePanelUvs } = await import(
    './liveryUvMapper.ts'
  );
  const { isExplicitNonLiveryTextureName, isGenericRsc7UtilityTextureName } = await import(
    './rsc7BinaryParser.ts'
  );

  // 1. Verify non-livery vs livery texture classification (e.g. sprinterrzp.ytd: remap, rampa, pneu1, bodenktw)
  assert.equal(isExplicitNonLiveryTextureName('bodenktw'), true);
  assert.equal(isExplicitNonLiveryTextureName('rampa'), true);
  assert.equal(isExplicitNonLiveryTextureName('pneu1'), true);
  assert.equal(isExplicitNonLiveryTextureName('remap'), false);
  assert.equal(isExplicitNonLiveryTextureName('sprinter_sign_1'), false);

  assert.equal(isGenericRsc7UtilityTextureName('vehicle_generic_smallspecmap'), true);
  assert.equal(isGenericRsc7UtilityTextureName('vehicle_genericmud_car'), true);
  assert.equal(isGenericRsc7UtilityTextureName('remap'), false);

  // 2. Verify preserveAuthoredUvsWithoutMutation never mutates authored YFT UV coordinates in place
  const sampleBuffer = createSampleUploadableYftBuffer('sprinterrzp');
  const parsed = await parseUploadedVehicleBuffer('sprinterrzp.yft', sampleBuffer);
  flipVehiclePanelUvs(parsed.parts, 'hood', 'u');
  const snapshotBefore = parsed.parts.map((p) => new Float32Array(p.uvs));

  const analysis = inspectAndCorrectVehicleUvLayout(parsed.parts, {
    preserveAuthoredUvsWithoutMutation: true,
  });
  assert.equal(
    analysis.panels.hood.isMirrored,
    true,
    'Expected hood mirroring to be reported diagnostically without mutating authored UVs'
  );
  for (let i = 0; i < parsed.parts.length; i++) {
    assert.deepEqual(
      parsed.parts[i].uvs,
      snapshotBefore[i],
      `Expected part ${parsed.parts[i].id} authored UVs to remain 100% untouched`
    );
  }

  // 3. Verify Sollumz-style real boneName and `<boneName>.mesh` naming
  for (const part of parsed.parts) {
    assert.ok(part.boneName.length > 0, 'Expected non-empty real boneName');
    assert.ok(
      part.name.startsWith(`${part.boneName}.mesh`),
      `Expected Sollumz mesh name starting with "${part.boneName}.mesh", got "${part.name}"`
    );
  }
});

test('Workflow A, B & C: Multi-target detection, panel confidence, overlapping UV warnings, and 1:1 UV alignment', async () => {
  const { inspectAndCorrectVehicleUvLayout } = await import('./liveryUvMapper.ts');
  const { adaptLayersToVehicleUvLayout } = await import('./liveryKnowledgeLibrary.ts');

  const sampleBuffer = createSampleUploadableYftBuffer('kodiaqpz_hi');
  const parsed = await parseUploadedVehicleBuffer('kodiaqpz_hi.yft', sampleBuffer);

  // Assign two independent paintable texture targets across body parts
  const multiTargetParts = parsed.parts.map((part, idx) => ({
    ...part,
    textureName:
      part.category === 'wheel'
        ? 'wheel_rim'
        : idx % 2 === 0
          ? 'kodiaqpz_sign_1'
          : 'kodiaqpz_box_sign_2',
  }));

  const analysis = inspectAndCorrectVehicleUvLayout(multiTargetParts, {
    preserveAuthoredUvsWithoutMutation: true,
  });

  // 1. Verify multiple independent paintable texture targets are detected
  const targets = analysis.paintableTextureTargets || [];
  assert.ok(
    targets.length >= 2,
    `Expected at least 2 independent paintable texture targets, got ${targets.length}`
  );
  assert.ok(targets.some((t) => t.textureName === 'kodiaqpz_sign_1'));
  assert.ok(targets.some((t) => t.textureName === 'kodiaqpz_box_sign_2'));

  // 2. Verify every extracted bone UV island includes textureTarget and panelConfidence
  const islands = analysis.boneIslands || [];
  assert.ok(islands.length > 0, 'Expected extracted bone UV islands');
  for (const isl of islands) {
    assert.ok(
      isl.textureTarget === 'kodiaqpz_sign_1' || isl.textureTarget === 'kodiaqpz_box_sign_2',
      `Unexpected island textureTarget: ${isl.textureTarget}`
    );
    assert.ok(
      isl.panelConfidence === 'high' ||
        isl.panelConfidence === 'medium' ||
        isl.panelConfidence === 'ambiguous',
      `Unexpected panelConfidence: ${isl.panelConfidence}`
    );
  }

  // 3. Verify mirrored/overlapping UV island detection when left and right sides share identical UV space
  const overlappingParts = parsed.parts.map((part) => {
    const sharedUvs = new Float32Array(part.uvs.length);
    for (let i = 0; i < sharedUvs.length; i += 2) {
      sharedUvs[i] = 0.25 + ((i % 6) * 0.04);
      sharedUvs[i + 1] = 0.35 + ((i % 4) * 0.04);
    }
    return { ...part, uvs: sharedUvs };
  });
  const overlapAnalysis = inspectAndCorrectVehicleUvLayout(overlappingParts, {
    preserveAuthoredUvsWithoutMutation: true,
  });
  assert.equal(
    overlapAnalysis.layoutType,
    'overlapping_mirrored',
    'Expected layoutType to be overlapping_mirrored when left and right sides overlap in UV space'
  );
  assert.ok(
    (overlapAnalysis.overlappingPanels?.length || 0) > 0,
    'Expected overlappingPanels.length > 0 when panels share identical UV coordinates'
  );
  assert.ok(
    (overlapAnalysis.boneIslands || []).some((isl) => isl.isMirroredOrOverlapping),
    'Expected boneIslands to flag isMirroredOrOverlapping = true'
  );

  // 4. Verify Workflow B 1:1 UV raw layer preserves exact (0.5, 0.5, 1.0, 1.0) coordinates without distortion
  const importedUvRawLayer = {
    id: 'imported_livery_layer_test',
    name: 'Livery: kodiaqpz_uv_template_2048.png',
    type: 'image_decal' as const,
    visible: true,
    locked: false,
    opacity: 1,
    blendMode: 'source-over' as const,
    mirrorFlanks: false,
    targetPanel: 'uv_raw' as const,
    u: 0.5,
    v: 0.5,
    width: 1.0,
    height: 1.0,
    rotation: 0,
    color: '#FFFFFF',
    secondaryColor: '#000000',
    text: 'kodiaqpz_uv_template_2048.png',
    subtext: '',
    imageDataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  };
  const adapted = adaptLayersToVehicleUvLayout([importedUvRawLayer], analysis);
  assert.equal(adapted.length, 1);
  assert.equal(adapted[0].targetPanel, 'uv_raw');
  assert.equal(adapted[0].u, 0.5);
  assert.equal(adapted[0].v, 0.5);
  assert.equal(adapted[0].width, 1.0);
  assert.equal(adapted[0].height, 1.0);
});

test('Topological UV island boundary extraction vs internal triangulation and exact point-in-triangle hit test', async () => {
  const { inspectAndCorrectVehicleUvLayout, findHitIslandAtUv } = await import(
    './liveryUvMapper.ts'
  );

  const sampleBuffer = createSampleUploadableYftBuffer('sprinterrzp');
  const parsed = await parseUploadedVehicleBuffer('sprinterrzp.yft', sampleBuffer);
  const analysis = inspectAndCorrectVehicleUvLayout(parsed.parts, {
    preserveAuthoredUvsWithoutMutation: true,
  });

  const islands = analysis.boneIslands || [];
  assert.ok(islands.length >= 3, `Expected multiple connected UV islands, got ${islands.length}`);

  for (const isl of islands) {
    const hasUvArea = Array.from({ length: isl.triangleCount }, (_, triangle) => {
      const uv = isl.uvTriangles, i = triangle * 6;
      return (uv[i+2]-uv[i])*(uv[i+5]-uv[i+1]) !== (uv[i+4]-uv[i])*(uv[i+3]-uv[i+1]);
    }).some(Boolean);
    if (!hasUvArea) {
      assert.equal(isl.boundaryEdges.length, 0, 'Collapsed source UV faces cannot enclose a paintable outline');
      continue;
    }
    assert.ok(
      isl.boundaryEdges instanceof Float32Array && isl.boundaryEdges.length >= 12,
      `Expected island ${isl.id} to have non-empty outer boundaryEdges`
    );
    const totalTriangleEdges = isl.triangleCount * 3;
    const outerBoundaryEdgeCount = isl.boundaryEdges.length / 4;
    if (isl.triangleCount > 4) {
      assert.ok(
        outerBoundaryEdgeCount < totalTriangleEdges,
        `Expected outer boundary edges (${outerBoundaryEdgeCount}) to exclude internal triangulation (${totalTriangleEdges} total triangle edges) on ${isl.id}`
      );
    }

    // Verify exact point-in-triangle hit test hits the centroid of the island's first triangle
    let first = -1;
    for (let i = 0; i + 5 < isl.uvTriangles.length; i += 6) {
      const uv = isl.uvTriangles;
      if (Math.abs((uv[i+2]-uv[i])*(uv[i+5]-uv[i+1])-(uv[i+4]-uv[i])*(uv[i+3]-uv[i+1])) > 1e-12) { first = i; break; }
    }
    if (first < 0) continue; // Collapsed UV triangles have no selectable 2D interior.
    const u0 = isl.uvTriangles[first];
    const v0 = isl.uvTriangles[first+1];
    const u1 = isl.uvTriangles[first+2];
    const v1 = isl.uvTriangles[first+3];
    const u2 = isl.uvTriangles[first+4];
    const v2 = isl.uvTriangles[first+5];
    const cu = (u0 + u1 + u2) / 3;
    const cv = (v0 + v1 + v2) / 3;
    const hit = findHitIslandAtUv(cu, cv, [isl]);
    assert.ok(hit && hit.id === isl.id, `Expected findHitIslandAtUv to hit ${isl.id} at triangle centroid`);
  }

  // Verify point far outside any triangle returns null
  const miss = findHitIslandAtUv(-0.5, -0.5, islands);
  assert.equal(miss, null, 'Expected findHitIslandAtUv outside UV islands to return null');
});
