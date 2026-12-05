import type {
  RageMaterialSpec,
  VehiclePartSpec,
  VehicleRigState,
  YtdTextureEntry,
} from './rageFormats.ts';

export interface VehiclePresetConfig {
  id: 'comet_s2' | 'elegy_rh8' | 'sandking_xl';
  name: string;
  yftFile: string;
  ytdFile: string;
  make: string;
  classType: string;
  defaultPaintHex: string;
  defaultSecondaryHex: string;
  defaultPearlHex: string;
  defaultLiveryPreset: LiveryLayerPresetId;
  description: string;
}

export type StudioEnvironmentId =
  | 'blender_dark'
  | 'sunset_chill'
  | 'tokyo_midnight'
  | 'daylight_showroom';

export type LiveryLayerPresetId =
  | 'gt_racing_stripes'
  | 'police_pz_interceptor'
  | 'drift_sponsor_kit'
  | 'baja_offroad_mud'
  | 'clean_factory'
  | 'carbon_two_tone'
  | 'custom_painted';

export const LIVERY_PRESETS: Array<{ id: LiveryLayerPresetId; label: string }> = [
  { id: 'police_pz_interceptor', label: 'POLICIE / Emergency Battenburg (PZ 158)' },
  { id: 'gt_racing_stripes', label: 'GT3 Track Racing Stripes (#24)' },
  { id: 'drift_sponsor_kit', label: 'JDM Formula Drift Sponsor Kit (#86)' },
  { id: 'baja_offroad_mud', label: '4x4 Off-Road Mud & Hazard Kit' },
  { id: 'carbon_two_tone', label: 'Carbon Weave Two-Tone Aero Wrap' },
  { id: 'clean_factory', label: 'Embedded / Custom Texture Only (Clean)' },
];


export interface LiveryStampCommand {
  id: string;
  targetIslandId?: string;
  targetTextureName?: string;
  type: 'stripe' | 'number_plate' | 'badge_text' | 'checker_flag' | 'brush_stroke';
  color: string;
  x: number; // 0..1
  y: number; // 0..1
  size: number; // 0.02..0.5
  text?: string;
  points?: Array<{ x: number; y: number }>;
}

export type LiveryTargetPanelId =
  | 'both_sides'
  | 'left_side'
  | 'right_side'
  | 'hood'
  | 'roof'
  | 'trunk'
  | 'bumper_front'
  | 'bumper_rear'
  | 'uv_raw';

export interface PhotoshopLiveryLayer {
  id: string;
  name: string;
  type:
    | 'stripe'
    | 'battenburg'
    | 'hood_wrap'
    | 'roof_wrap'
    | 'door_number'
    | 'text_decal'
    | 'image_decal'
    | 'chevron_rear'
    | 'gradient_fade'
    | 'sponsor_stack'
    | 'brush_stroke';
  targetPanel?: LiveryTargetPanelId;
  targetIslandId?: string;
  targetTextureName?: string;
  visible: boolean;
  locked: boolean;
  opacity: number; // 0..1
  blendMode: 'source-over' | 'multiply' | 'screen' | 'overlay';
  mirrorFlanks: boolean;
  flipHorizontal?: boolean;
  u: number; // 0..1 (either panel-local normalized U or raw UV when targetPanel === 'uv_raw')
  v: number; // 0..1 (either panel-local normalized V or raw UV when targetPanel === 'uv_raw')
  width: number;
  height: number;
  rotation: number;
  color: string;
  secondaryColor: string;
  text: string;
  subtext: string;
  imageDataUrl?: string;
  points?: Array<{ x: number; y: number }>;
}

export const VEHICLE_PRESETS: VehiclePresetConfig[] = [
  {
    id: 'comet_s2',
    name: 'Pfister Comet S2 Widebody',
    yftFile: 'comet6_hi.yft',
    ytdFile: 'comet6+hi.ytd',
    make: 'Pfister',
    classType: 'Sports / GT3 Track Widebody',
    defaultPaintHex: '#F59E0B',
    defaultSecondaryHex: '#18181B',
    defaultPearlHex: '#FDE68A',
    defaultLiveryPreset: 'gt_racing_stripes',
    description: 'Rear-engine widebody coupe with sculpted fender flares, swan-neck GT wing, and dual center-exit titanium exhausts.',
  },
  {
    id: 'elegy_rh8',
    name: 'Annis Elegy RH8 Drift Spec',
    yftFile: 'elegy2_hi.yft',
    ytdFile: 'elegy2+hi.ytd',
    make: 'Annis',
    classType: 'JDM Street / Formula Drift',
    defaultPaintHex: '#06B6D4',
    defaultSecondaryHex: '#0F172A',
    defaultPearlHex: '#67E8F9',
    defaultLiveryPreset: 'drift_sponsor_kit',
    description: 'Twin-turbo AWD street legend with exposed front-mount intercooler, vented carbon hood, and deep-dish forged rims.',
  },
  {
    id: 'sandking_xl',
    name: 'Vapid Sandking XL 4x4',
    yftFile: 'sandking_hi.yft',
    ytdFile: 'sandking+hi.ytd',
    make: 'Vapid',
    classType: 'Off-Road Heavy Utility Rig',
    defaultPaintHex: '#EF4444',
    defaultSecondaryHex: '#1E293B',
    defaultPearlHex: '#FCA5A5',
    defaultLiveryPreset: 'baja_offroad_mud',
    description: 'Heavy-duty lifted 4x4 pickup with tubular steel bullbar, roof LED lightbar, high-travel coilovers, and beadlock mud tires.',
  },
];

export function createInitialMaterials(preset?: VehiclePresetConfig): Record<string, RageMaterialSpec> {
  return {
    mat_paint_primary: {
      id: 'mat_paint_primary',
      name: 'Material (Principled BSDF / vehicle_paint3.sps)',
      shader: 'vehicle_paint3.sps',
      baseColor: preset ? preset.defaultPaintHex : '#CCCCCC',
      secondaryColor: preset ? preset.defaultSecondaryHex : '#282828',
      pearlescentColor: preset ? preset.defaultPearlHex : '#FFFFFF',
      metalness: 0.15,
      roughness: 0.35,
      clearcoat: 0.35,
      clearcoatRoughness: 0.08,
      dirtLevel: 0.0,
      emissiveIntensity: 0,
      transmission: 0,
      textureId: 'Texture',
      uvScale: 1.0,
      uvOffsetU: 0,
      uvOffsetV: 0,
      uvRotationDeg: 0,
      wireframe: false,
    },
    mat_carbon_secondary: {
      id: 'mat_carbon_secondary',
      name: 'Secondary Trim (vehicle_carbon.sps)',
      shader: 'vehicle_carbon.sps',
      baseColor: '#242424',
      secondaryColor: '#121212',
      pearlescentColor: '#484848',
      metalness: 0.5,
      roughness: 0.25,
      clearcoat: 0.9,
      clearcoatRoughness: 0.12,
      dirtLevel: 0.0,
      emissiveIntensity: 0,
      transmission: 0,
      textureId: 'carbon_twill_n',
      uvScale: 2.0,
      uvOffsetU: 0,
      uvOffsetV: 0,
      uvRotationDeg: 0,
      wireframe: false,
    },
    mat_vehglass: {
      id: 'mat_vehglass',
      name: 'Glass BSDF (vehicle_vehglass.sps)',
      shader: 'vehicle_vehglass.sps',
      baseColor: '#1E293B',
      secondaryColor: '#0F172A',
      pearlescentColor: '#94A3B8',
      metalness: 0.15,
      roughness: 0.04,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      dirtLevel: 0.0,
      emissiveIntensity: 0,
      transmission: 0.78,
      textureId: 'vehglass_tint',
      uvScale: 1.0,
      uvOffsetU: 0,
      uvOffsetV: 0,
      uvRotationDeg: 0,
      wireframe: false,
    },
    mat_rim_alloy: {
      id: 'mat_rim_alloy',
      name: 'Alloy Mesh (vehicle_mesh.sps)',
      shader: 'vehicle_mesh.sps',
      baseColor: '#D4D4D8',
      secondaryColor: '#52525B',
      pearlescentColor: '#FFFFFF',
      metalness: 0.88,
      roughness: 0.18,
      clearcoat: 0.6,
      clearcoatRoughness: 0.1,
      dirtLevel: 0.0,
      emissiveIntensity: 0,
      transmission: 0,
      textureId: 'rim_machined_d',
      uvScale: 1.0,
      uvOffsetU: 0,
      uvOffsetV: 0,
      uvRotationDeg: 0,
      wireframe: false,
    },
    mat_tire_rubber: {
      id: 'mat_tire_rubber',
      name: 'Tire Rubber (vehicle_tire.sps)',
      shader: 'vehicle_tire.sps',
      baseColor: '#1C1C1C',
      secondaryColor: '#0D0D0D',
      pearlescentColor: '#27272A',
      metalness: 0.08,
      roughness: 0.84,
      clearcoat: 0.05,
      clearcoatRoughness: 0.5,
      dirtLevel: 0.0,
      emissiveIntensity: 0,
      transmission: 0,
      textureId: 'tire_tread_d',
      uvScale: 1.0,
      uvOffsetU: 0,
      uvOffsetV: 0,
      uvRotationDeg: 0,
      wireframe: false,
    },
    mat_lights_emissive: {
      id: 'mat_lights_emissive',
      name: 'Emission Shader (vehicle_lightsemissive.sps)',
      shader: 'vehicle_lightsemissive.sps',
      baseColor: '#F8FAFC',
      secondaryColor: '#EF4444',
      pearlescentColor: '#38BDF8',
      metalness: 0.2,
      roughness: 0.1,
      clearcoat: 0.9,
      clearcoatRoughness: 0.05,
      dirtLevel: 0.0,
      emissiveIntensity: 2.2,
      transmission: 0,
      textureId: 'lights_optics_e',
      uvScale: 1.0,
      uvOffsetU: 0,
      uvOffsetV: 0,
      uvRotationDeg: 0,
      wireframe: false,
    },
  };
}

export function createInitialParts(): VehiclePartSpec[] {
  return [
    {
      id: 'Cube',
      name: 'Cube',
      boneName: 'Cube',
      category: 'primary',
      materialId: 'mat_paint_primary',
      visible: true,
      locked: false,
      vertexCount: 24,
      triangleCount: 12,
      uvProjection: 'box',
      explodeVector: [0, 0.4, 0],
      positionOffset: [0, 0, 0],
      rotationOffset: [0, 0, 0],
      scaleMultiplier: [1, 1, 1],
    },
  ];
}

export function createInitialRigState(presetId: 'comet_s2' | 'elegy_rh8' | 'sandking_xl' = 'comet_s2'): VehicleRigState {
  return {
    presetId,
    explodedFactor: 0,
    doorLeftAngle: 0,
    doorRightAngle: 0,
    hoodAngle: 0,
    trunkAngle: 0,
    rideHeight: 0,
    wheelCamberDeg: 0,
    wheelTrackOffset: 0,
    rimScale: 1.0,
    spoilerAttached: true,
    headlightsOn: true,
    turntableSpeed: 0,
  };
}

export function createInitialYtdDictionary(preset?: VehiclePresetConfig): YtdTextureEntry[] {
  if (!preset) {
    return [];
  }
  const prefix = preset.id;
  const sourceYtd = preset.ytdFile;
  return [
    {
      id: 'livery_sign_1',
      name: `${prefix}_livery_sign_1`,
      width: 1024,
      height: 1024,
      compression: 'BC7',
      mipLevels: 10,
      srgb: true,
      sourceFile: sourceYtd,
    },
  ];
}

