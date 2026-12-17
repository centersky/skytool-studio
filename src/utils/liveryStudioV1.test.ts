import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeVehicleUvLayout, type UvMappablePart } from './liveryUvMapper.ts';
import type { YtdTextureEntry } from './rageFormats.ts';
import {
  bakeLiveryStudioConcept,
  validateLiveryStudioTarget,
  type LiveryStudioConcept,
  type TextBitmap,
} from './liveryStudioV1.ts';

function makeQuadPart(options: {
  id: string;
  boneName: string;
  textureName: string;
  corners3D: [[number, number, number], [number, number, number], [number, number, number], [number, number, number]];
  cornersUv: [[number, number], [number, number], [number, number], [number, number]];
  normal: [number, number, number];
  isLiveryPaint?: boolean;
  hasAuthoredUvs?: boolean;
}): UvMappablePart {
  const [p0, p1, p2, p3] = options.corners3D;
  const [uv0, uv1, uv2, uv3] = options.cornersUv;
  const [nx, ny, nz] = options.normal;
  return {
    id: options.id,
    name: options.id,
    boneName: options.boneName,
    shader: 'vehicle_paint3',
    authoredShader: 'vehicle_paint3',
    diffuseTextureName: options.textureName,
    liveryTextureName: options.textureName,
    category: 'primary',
    isLiveryPaint: options.isLiveryPaint ?? true,
    hasAuthoredUvs: options.hasAuthoredUvs ?? true,
    positions: new Float32Array([...p0, ...p1, ...p2, ...p3]),
    normals: new Float32Array([nx, ny, nz, nx, ny, nz, nx, ny, nz, nx, ny, nz]),
    uvs: new Float32Array([...uv0, ...uv1, ...uv2, ...uv3]),
    indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
  };
}

function getPixel(pixels: Uint8ClampedArray, width: number, x: number, y: number): [number, number, number, number] {
  const off = (y * width + x) * 4;
  return [pixels[off], pixels[off + 1], pixels[off + 2], pixels[off + 3]];
}

test('Livery Studio V1 projects continuous 3D stripes across differently rotated and flipped door UV shells', () => {
  // Two adjacent left-side doors sharing a 3D seam at z = 0:
  // Front door: z in [0, 1.2], y in [0.2, 1.4], x = 0.95 — UV normal orientation in [0.05..0.45, 0.55..0.95]
  // Rear door:  z in [-1.2, 0], y in [0.2, 1.4], x = 0.95 — UV rotated 90° and flipped in [0.55..0.95, 0.10..0.50]
  const frontDoor = makeQuadPart({
    id: 'door_dside_f',
    boneName: 'door_dside_f',
    textureName: 'kodiaq_sign_1',
    corners3D: [
      [0.95, 0.2, 1.2],
      [0.95, 0.2, 0.0],
      [0.95, 1.4, 0.0],
      [0.95, 1.4, 1.2],
    ],
    cornersUv: [
      [0.05, 0.55],
      [0.45, 0.55],
      [0.45, 0.95],
      [0.05, 0.95],
    ],
    normal: [1, 0, 0],
  });

  // Deliberately rotated 90 degrees in UV space!
  const rearDoor = makeQuadPart({
    id: 'door_dside_r',
    boneName: 'door_dside_r',
    textureName: 'kodiaq_sign_1',
    corners3D: [
      [0.95, 0.2, 0.0],
      [0.95, 0.2, -1.2],
      [0.95, 1.4, -1.2],
      [0.95, 1.4, 0.0],
    ],
    cornersUv: [
      [0.55, 0.50],
      [0.55, 0.10],
      [0.95, 0.10],
      [0.95, 0.50],
    ],
    normal: [1, 0, 0],
  });

  // Non-square original texture metadata (512 x 256) to verify original dimensions are preserved!
  const ytdEntries: YtdTextureEntry[] = [
    {
      id: 'tex_sign_1',
      name: 'kodiaq_sign_1',
      width: 512,
      height: 256,
      compression: 'DXT5',
      mipLevels: 1,
      srgb: true,
      sourceFile: 'kodiaq.ytd',
    },
  ];

  const origPosSnapshot = Array.from(frontDoor.positions);
  const origUvSnapshot = Array.from(frontDoor.uvs);

  const analysis = analyzeVehicleUvLayout([frontDoor, rearDoor], 'material');
  const concept: LiveryStudioConcept = {
    id: 'test_continuous',
    title: 'Continuous Beltline',
    subtitle: 'Blue beltline stripe',
    rationale: 'Test seam continuity',
    baseColor: '#FFFFFF',
    accentColor: '#0044FF',
    secondaryColor: '#FFEE00',
    stripes: [
      {
        id: 'belt',
        label: 'Beltline',
        color: '#0044FF',
        pattern: 'solid',
        panels: ['left_side'],
        heightNorm: 0.5, // y = 0.8 (midpoint of [0.2, 1.4])
        thicknessNorm: 0.2,
      },
    ],
    texts: [],
  };

  const baked = bakeLiveryStudioConcept(concept, [frontDoor, rearDoor], analysis, 'kodiaq_sign_1', ytdEntries);
  assert.equal(baked.width, 512);
  assert.equal(baked.height, 256);

  // Sample seam midpoint (3D: y = 0.8, z = 0.0) on BOTH doors' UV shells:
  // On frontDoor: u = 0.45 -> slightly inside at u = 0.43, v = 0.75 (midpoint of 0.55..0.95)
  const frontPx = Math.round(0.43 * 512);
  const frontPy = Math.round((1 - 0.75) * 256);
  const frontColor = getPixel(baked.pixels, 512, frontPx, frontPy);
  assert.deepEqual(frontColor, [0, 68, 255, 255], 'Front door seam should carry blue beltline stripe');

  // On rearDoor (rotated 90°): y=0.8 maps to u = 0.75 (midpoint of 0.55..0.95), z=0 maps to v = 0.48
  const rearPx = Math.round(0.75 * 512);
  const rearPy = Math.round((1 - 0.48) * 256);
  const rearColor = getPixel(baked.pixels, 512, rearPx, rearPy);
  assert.deepEqual(rearColor, [0, 68, 255, 255], 'Rotated rear door seam must align with exact same 3D stripe');

  // Sample well below stripe on rearDoor (y=0.3 -> u=0.583, v=0.30): should be base white
  const rearLow = getPixel(baked.pixels, 512, Math.round(0.58 * 512), Math.round((1 - 0.30) * 256));
  assert.deepEqual(rearLow, [255, 255, 255, 255]);

  // Verify original YFT geometry and UVs were never mutated
  assert.deepEqual(Array.from(frontDoor.positions), origPosSnapshot);
  assert.deepEqual(Array.from(frontDoor.uvs), origUvSnapshot);
});

test('Livery Studio V1 projects upright un-mirrored text onto a horizontally mirrored UV shell', () => {
  // Left side panel (viewer Right is front->rear = +Z to -Z).
  // Deliberately mirror U horizontally in UV space so front (+Z) has HIGHER u than rear (-Z)!
  const mirroredLeft = makeQuadPart({
    id: 'door_dside_f',
    boneName: 'door_dside_f',
    textureName: 'patrol_sign_1',
    corners3D: [
      [0.95, 0.2, 1.5],  // Front bottom
      [0.95, 0.2, -1.5], // Rear bottom
      [0.95, 1.4, -1.5], // Rear top
      [0.95, 1.4, 1.5],  // Front top
    ],
    cornersUv: [
      [0.9, 0.1], // Front bottom -> HIGH U (mirrored!)
      [0.1, 0.1], // Rear bottom  -> LOW U
      [0.1, 0.9], // Rear top
      [0.9, 0.9], // Front top
    ],
    normal: [1, 0, 0],
  });

  // Asymmetric test bitmap: RED on left half (tu < 0.5), GREEN on right half (tu >= 0.5)
  const asymmetricRenderer = (): TextBitmap => {
    const width = 40;
    const height = 20;
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const off = (y * width + x) * 4;
        if (x < width / 2) {
          data[off] = 255; data[off + 1] = 0; data[off + 2] = 0; data[off + 3] = 255;
        } else {
          data[off] = 0; data[off + 1] = 200; data[off + 2] = 0; data[off + 3] = 255;
        }
      }
    }
    return { width, height, data };
  };

  const analysis = analyzeVehicleUvLayout([mirroredLeft], 'material');
  const concept: LiveryStudioConcept = {
    id: 'test_text_orientation',
    title: 'Orientation Check',
    subtitle: 'Un-mirrored text',
    rationale: 'Verify viewer-basis projection counters mirrored UVs',
    baseColor: '#FFFFFF',
    accentColor: '#0000FF',
    secondaryColor: '#FFFF00',
    stripes: [],
    texts: [
      {
        id: 't1',
        text: 'POLICIA',
        color: '#111111',
        panel: 'left_side',
        alongNorm: 0.5,
        heightNorm: 0.5,
        sizeNorm: 0.25,
        bold: true,
      },
    ],
  };

  const baked = bakeLiveryStudioConcept(concept, [mirroredLeft], analysis, 'patrol_sign_1', [], {
    renderTextBitmap: asymmetricRenderer,
    targetDimensions: { width: 256, height: 256 },
  });

  assert.equal(baked.placedTexts.length, 1);
  // On left_side, viewer looks from +X: viewer-LEFT is Front (+Z), viewer-RIGHT is Rear (-Z).
  // Because UV is mirrored (Front = high U ~ 0.60, Rear = low U ~ 0.40):
  // The RED half (viewer-LEFT) MUST land at higher U (front), and GREEN half (viewer-RIGHT) at lower U (rear)!
  const frontHalfPixel = getPixel(baked.pixels, 256, Math.round(0.56 * 256), Math.round(0.5 * 256));
  const rearHalfPixel = getPixel(baked.pixels, 256, Math.round(0.44 * 256), Math.round(0.5 * 256));
  assert.equal(frontHalfPixel[0], 255, 'Viewer-left (front) must receive RED half of text');
  assert.equal(frontHalfPixel[1], 0);
  assert.equal(rearHalfPixel[1], 200, 'Viewer-right (rear) must receive GREEN half of text');
  assert.equal(rearHalfPixel[0], 0);

  const emblemConcept: LiveryStudioConcept = {
    ...concept, texts: [{ ...concept.texts[0], text: 'Emblem', artwork: 'emblem' }],
  };
  const emblemOptions = { targetDimensions: { width: 256, height: 256 } };
  const emblemBake = bakeLiveryStudioConcept(emblemConcept, [mirroredLeft], analysis, 'patrol_sign_1', [], {
    ...emblemOptions,
    emblem: asymmetricRenderer(),
    renderTextBitmap: () => { throw new Error('Emblem must use the supplied bitmap.'); },
  });
  assert.deepEqual(emblemBake.pixels, baked.pixels);
  const missingEmblem = bakeLiveryStudioConcept(emblemConcept, [mirroredLeft], analysis, 'patrol_sign_1', [], emblemOptions);
  assert.equal(missingEmblem.placedTexts.length, 0);
  assert.equal(missingEmblem.skippedTexts[0].reason, 'No emblem image is available.');

  const overlap = bakeLiveryStudioConcept({
    ...emblemConcept,
    photoMatch: true,
    texts: [...emblemConcept.texts, { ...concept.texts[0], id: 'later', text: 'Secondary' }],
  }, [mirroredLeft], analysis, 'patrol_sign_1', [], {
    ...emblemOptions,
    emblem: asymmetricRenderer(),
    renderTextBitmap: () => ({ width: 40, height: 20, data: new Uint8ClampedArray(40 * 20 * 4).fill(255) }),
  });
  assert.deepEqual(getPixel(overlap.pixels, 256, Math.round(0.44 * 256), Math.round(0.5 * 256)), rearHalfPixel,
    'A later placement must leave the first piece of artwork readable');
});

test('Livery Studio V1 rejects shared/overlapping left+right side UVs and refuses to guess UV rectangles', () => {
  // Left and right doors map to the EXACT SAME UV square [0.1..0.5, 0.1..0.5] (mirrored overlap)
  const leftOverlap = makeQuadPart({
    id: 'door_dside_f',
    boneName: 'door_dside_f',
    textureName: 'shared_sign_1',
    corners3D: [
      [0.95, 0.2, 1.0],
      [0.95, 0.2, -1.0],
      [0.95, 1.2, -1.0],
      [0.95, 1.2, 1.0],
    ],
    cornersUv: [
      [0.1, 0.1],
      [0.5, 0.1],
      [0.5, 0.5],
      [0.1, 0.5],
    ],
    normal: [1, 0, 0],
  });

  const rightOverlap = makeQuadPart({
    id: 'door_pside_f',
    boneName: 'door_pside_f',
    textureName: 'shared_sign_1',
    corners3D: [
      [-0.95, 0.2, -1.0],
      [-0.95, 0.2, 1.0],
      [-0.95, 1.2, 1.0],
      [-0.95, 1.2, -1.0],
    ],
    cornersUv: [
      [0.1, 0.1],
      [0.5, 0.1],
      [0.5, 0.5],
      [0.1, 0.5],
    ],
    normal: [-1, 0, 0],
  });

  // Clean non-overlapping hood in [0.55..0.95, 0.55..0.95]
  const cleanHood = makeQuadPart({
    id: 'bonnet',
    boneName: 'bonnet',
    textureName: 'shared_sign_1',
    corners3D: [
      [-0.7, 1.0, 2.0],
      [0.7, 1.0, 2.0],
      [0.7, 1.0, 1.0],
      [-0.7, 1.0, 1.0],
    ],
    cornersUv: [
      [0.55, 0.55],
      [0.95, 0.55],
      [0.95, 0.95],
      [0.55, 0.95],
    ],
    normal: [0, 1, 0],
  });

  // Case 1: Only overlapping left & right sides -> baking must be blocked completely!
  const blockedAnalysis = analyzeVehicleUvLayout([leftOverlap, rightOverlap], 'material');
  const blockedValidation = validateLiveryStudioTarget([leftOverlap, rightOverlap], blockedAnalysis, 'shared_sign_1', []);
  assert.equal(blockedValidation.canBake, false);
  assert.equal(blockedValidation.availablePanels.length, 0);
  assert.ok(blockedValidation.blockers.length > 0);
  assert.throws(() =>
    bakeLiveryStudioConcept(
      {
        id: 'c1', title: 'Test', subtitle: '', rationale: '', baseColor: '#FFFFFF', accentColor: '#0000FF', secondaryColor: '#FFFF00',
        stripes: [], texts: [{ id: 't', text: 'POLICIA', color: '#000000', panel: 'left_side', alongNorm: 0.5, heightNorm: 0.4, sizeNorm: 0.15 }],
      },
      [leftOverlap, rightOverlap],
      blockedAnalysis,
      'shared_sign_1',
      []
    )
  );

  // Case 2: Overlapping sides + clean hood -> sides rejected, hood allowed!
  const mixedAnalysis = analyzeVehicleUvLayout([leftOverlap, rightOverlap, cleanHood], 'material');
  const mixedValidation = validateLiveryStudioTarget([leftOverlap, rightOverlap, cleanHood], mixedAnalysis, 'shared_sign_1', []);
  assert.equal(mixedValidation.canBake, true);
  assert.deepEqual(mixedValidation.availablePanels, ['hood']);
  assert.deepEqual(mixedValidation.textEligiblePanels, ['hood']);
  assert.equal(mixedValidation.panels.left_side.canPlaceIndependentText, false);
  assert.equal(mixedValidation.panels.right_side.canPlaceIndependentText, false);
  assert.equal(mixedValidation.panels.hood.canPlaceIndependentText, true);

  const sourcePixels = new Uint8ClampedArray(128 * 64 * 4);
  for (let i = 0; i < sourcePixels.length; i += 4) sourcePixels.set([23, 45, 67, 87], i);
  const baked = bakeLiveryStudioConcept(
    { id: 'preserve', title: 'Preserve', subtitle: '', rationale: '', baseColor: '#AA0000',
      accentColor: '#0000FF', secondaryColor: '#FFFF00', stripes: [], texts: [] },
    [leftOverlap, rightOverlap, cleanHood], mixedAnalysis, 'shared_sign_1', [],
    { sourcePixels, targetDimensions: { width: 128, height: 64 } }
  );
  assert.deepEqual(getPixel(baked.pixels, 128, 40, 45), [23, 45, 67, 87], 'Shared side pixels retain original RGBA');
  assert.deepEqual(getPixel(baked.pixels, 128, 2, 2), [23, 45, 67, 87], 'Unused atlas pixels retain original RGBA');
  assert.deepEqual(getPixel(baked.pixels, 128, 98, 16), [170, 0, 0, 255], 'Verified hood receives the new base coat');
  assert.deepEqual(getPixel(sourcePixels, 128, 98, 16), [23, 45, 67, 87], 'Bake keeps source bytes immutable');

  const tiledRight = { ...rightOverlap, uvs: Float32Array.from(rightOverlap.uvs, (value, axis) => value + (axis % 2 ? 0 : 1)) };
  const tiledParts = [leftOverlap, tiledRight, cleanHood];
  const tiledValidation = validateLiveryStudioTarget(tiledParts, mixedAnalysis, 'shared_sign_1', []);
  assert.deepEqual(tiledValidation.availablePanels, ['hood'], 'A repeat in the next UV tile still aliases the same texture texels');
  assert.equal(tiledValidation.panels.left_side.canPlaceIndependentText, false);

  const protectedSurface = { ...leftOverlap, isLiveryPaint: false };
  assert.equal(validateLiveryStudioTarget([protectedSurface, cleanHood], null, 'shared_sign_1', []).canBake, false);
  assert.equal(validateLiveryStudioTarget([cleanHood], mixedAnalysis, 'different_target', []).targetTextureName, null);

});

test('a small cross-panel overlap does not disqualify the rest of either flank', () => {
  const part = (left: boolean, startU: number) => {
    const x = left ? 1 : -1;
    const z = left ? 3 : -3;
    const boneName = left ? 'door_dside_f' : 'door_pside_f';
    return makeQuadPart({
      id: boneName, boneName, textureName: 'sign_1', normal: [x, 0, 0],
      corners3D: [[x, 0, z], [x, 0, -z], [x, 2, -z], [x, 2, z]],
      cornersUv: [[startU, .1], [startU + .4, .1], [startU + .4, .9], [startU, .9]],
    });
  };
  const parts = [part(true, .10), part(false, .48)];
  const sourcePixels = new Uint8ClampedArray(128 * 128 * 4).fill(210);
  const baked = bakeLiveryStudioConcept({
    id: 'flanks', title: 'Flanks', subtitle: '', rationale: '',
    baseColor: '#050505', accentColor: '#0080FF', secondaryColor: '#FFFF00',
    stripes: [{ id: 'belt', label: 'Belt', pattern: 'solid', color: '#0080FF',
      panels: ['left_side', 'right_side'], thicknessNorm: .2, heightNorm: .5 }],
    texts: [],
  }, parts, null, 'sign_1', [], { sourcePixels, targetDimensions: { width: 128, height: 128 } });
  assert.deepEqual(baked.validation.availablePanels, ['left_side', 'right_side']);
  assert.deepEqual(baked.validation.textEligiblePanels, ['left_side', 'right_side']);
  assert.deepEqual(getPixel(baked.pixels, 128, 28, 64), [0, 128, 255, 255]);
  assert.deepEqual(getPixel(baked.pixels, 128, 96, 64), [0, 128, 255, 255]);
  assert.deepEqual(getPixel(baked.pixels, 128, 62, 64), [210, 210, 210, 210]);
});

test('native-sized registration details on a bumper retain their exact source RGBA', () => {
  const bumper = makeQuadPart({
    id: 'bumper_f', boneName: 'bumper_f', textureName: 'sign_1', normal: [0, 0, 1],
    corners3D: [[-1, .2, 3.2], [1, .2, 3.2], [1, 1, 3.2], [-1, 1, 3.2]],
    cornersUv: [[.1, .1], [.4, .1], [.4, .4], [.1, .4]],
  });
  const plate = makeQuadPart({
    id: 'unnamed', boneName: 'bumper_f', textureName: 'sign_1', normal: [0, 0, 1],
    corners3D: [[-.24, .45, 3.22], [.24, .45, 3.22], [.24, .56, 3.22], [-.24, .56, 3.22]],
    cornersUv: [[.45, .55], [.95, .55], [.95, .70], [.45, .70]],
  });
  const body = makeQuadPart({
    id: 'bodyshell', boneName: 'bodyshell', textureName: 'sign_1', normal: [1, 0, 0],
    corners3D: [[.9, .4, 2.8], [.9, .4, -3], [.9, 2.5, -3], [.9, 2.5, 2.8]],
    cornersUv: [[.1, .45], [.4, .45], [.4, .92], [.1, .92]],
  });
  const sourcePixels = new Uint8ClampedArray(128 * 128 * 4).fill(89);
  const baked = bakeLiveryStudioConcept({
    id: 'plate', title: 'Paint', subtitle: '', rationale: '',
    baseColor: '#010203', accentColor: '#0080FF', secondaryColor: '#FFFF00', stripes: [], texts: [],
  }, [bumper, plate, body], null, 'sign_1', [], {
    sourcePixels, targetDimensions: { width: 128, height: 128 },
  });
  assert.deepEqual(getPixel(baked.pixels, 128, 30, 95), [1, 2, 3, 255]);
  assert.deepEqual(getPixel(baked.pixels, 128, 93, 49), [89, 89, 89, 89]);
});
