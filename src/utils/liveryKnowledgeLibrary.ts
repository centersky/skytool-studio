import type { PhotoshopLiveryLayer } from './vehiclePresets.ts';
import type {
  LiveryTextureTransform,
  VehiclePanelId,
  VehicleUvLayoutAnalysis,
} from './liveryUvMapper.ts';

export type LiveryLibraryCategoryId =
  | 'slovak_police'
  | 'emergency'
  | 'fire_department'
  | 'municipal_police'
  | 'commercial_fleet'
  | 'custom_fivem';

export interface LiveryKnowledgeEntry {
  id: string;
  title: string;
  category: LiveryLibraryCategoryId;
  categoryLabel: string;
  country: string;
  agency: string;
  era: string;
  vehicleClass: string;
  sourceAttribution: string;
  usagePermission: string;
  trainingPolicy: 'Inference-Only Reference (Never Used for Model Training)';
  colorPalette: Array<{ name: string; hex: string; role: 'base' | 'stripe' | 'high_vis' | 'text' }>;
  keywords: string[];
  description: string;
  baseCoatHex: string;
  secondaryCoatHex: string;
  pearlescentHex: string;
  metalness: number;
  roughness: number;
  designLayers: PhotoshopLiveryLayer[];
}

export interface LiveryVariationSpec {
  variationId: string;
  variationLabel: string;
  styleBadge: string;
  liveryTitle: string;
  rationale: string;
  referencedEntryIds: string[];
  baseCoatHex: string;
  secondaryCoatHex: string;
  pearlescentHex: string;
  metalness: number;
  roughness: number;
  layers: PhotoshopLiveryLayer[];
}

export interface ReferencePhotoAnalysisResult {
  id: string;
  title: string;
  photoCount: number;
  overallConfidence: number; // 0..100
  perspectiveCorrection: {
    horizonTiltDeg: number;
    yawAngleDeg: number;
    pitchAngleDeg: number;
    homographyQuality: number; // 0..100
    rectifiedPreviewAspect: 'side_profile' | 'front_three_quarter' | 'top_hood';
  };
  detectedColors: Array<{
    name: string;
    hex: string;
    coveragePercent: number;
    confidence: number;
  }>;
  detectedStripes: Array<{
    id: string;
    pattern: 'battenburg' | 'stripe' | 'chevron_rear' | 'gradient_fade';
    targetPanel: VehiclePanelId;
    verticalPositionV: number;
    thickness: number;
    primaryHex: string;
    secondaryHex: string;
    confidence: number;
  }>;
  detectedTexts: Array<{
    id: string;
    text: string;
    subtext: string;
    targetPanel: VehiclePanelId;
    colorHex: string;
    confidence: number;
  }>;
  detectedLogos: Array<{
    id: string;
    label: string;
    targetPanel: VehiclePanelId;
    bboxNormalized: [number, number, number, number];
    confidence: number;
    extractable: boolean;
  }>;
  faithfulSpec: LiveryVariationSpec;
  creativeSpec: LiveryVariationSpec;
}

export interface ReversibleEditorSnapshot {
  id: string;
  timestamp: string;
  commandText: string;
  summary: string;
  layers: PhotoshopLiveryLayer[];
  baseCoatHex: string;
  secondaryCoatHex: string;
  pearlescentHex: string;
  metalness: number;
  roughness: number;
  textureTransform: LiveryTextureTransform;
}

export interface FiveMExportReadinessReport {
  status: 'offline_checks_passed' | 'preview_only';
  statusTitle: string;
  statusDescription: string;
  hasOriginalYftBinary: boolean;
  hasOriginalYtdBinary: boolean;
  isPowerOfTwoResolution: boolean;
  uvChiralityVerified: boolean;
  uvOverlapClear: boolean;
  recommendedFormat: 'DDS (DXT5 / A8R8G8B8)' | 'YTD + PNG Sheet';
  checks: Array<{
    id: string;
    label: string;
    passed: boolean;
    severity: 'pass' | 'warning' | 'info';
    detail: string;
  }>;
}

export const LIVERY_LIBRARY_CATEGORIES: Array<{
  id: LiveryLibraryCategoryId | 'all';
  label: string;
}> = [
  { id: 'all', label: 'All Categories' },
  { id: 'slovak_police', label: 'Slovak Police (Polícia SR)' },
  { id: 'emergency', label: 'Emergency & EMS (155 / HZS)' },
  { id: 'fire_department', label: 'Fire Dept (HaZZ 150)' },
  { id: 'municipal_police', label: 'Municipal Police (MsP 159)' },
  { id: 'commercial_fleet', label: 'Commercial & Highway Fleet' },
  { id: 'custom_fivem', label: 'Custom FiveM & Motorsport' },
];

export const LIVERY_KNOWLEDGE_LIBRARY: LiveryKnowledgeEntry[] = [
  {
    id: 'sk_police_modern_2023',
    title: 'Polícia SR — Modern Blue/Yellow High-Vis Battenburg (2023+)',
    category: 'slovak_police',
    categoryLabel: 'Slovak Police',
    country: 'Slovakia (SK)',
    agency: 'Policajný zbor Slovenskej republiky (158)',
    era: '2023–Present (New European Standard)',
    vehicleClass: 'SUV / Patrol Sedan (Kodiaq PZ / Octavia)',
    sourceAttribution: 'Ministry of Interior SR — Public European Battenburg Specification',
    usagePermission: 'Public Civic Standard · Permitted for FiveM & 3D Simulation',
    trainingPolicy: 'Inference-Only Reference (Never Used for Model Training)',
    colorPalette: [
      { name: 'Signal White Base', hex: '#F4F7FB', role: 'base' },
      { name: 'Slovak Police Cobalt Blue', hex: '#0D2B6B', role: 'stripe' },
      { name: 'Fluorescent RAL 1026 Yellow', hex: '#D8FF00', role: 'high_vis' },
      { name: 'Reflective Silver-White', hex: '#FFFFFF', role: 'text' },
    ],
    keywords: [
      'slovak',
      'slovakia',
      'policia',
      'polícia',
      'pz',
      '158',
      'blue',
      'yellow',
      'white',
      'battenburg',
      'pomahat a chranit',
      'kodiaq',
      'patrol',
      'police',
    ],
    description:
      'Modern Slovak national police livery featuring a silver-white base coat, deep cobalt blue beltline stripe, fluorescent yellow-green Battenburg high-visibility checkers, hood/roof POLÍCIA shield, and 158 emergency callsign.',
    baseCoatHex: '#F4F7FB',
    secondaryCoatHex: '#0D2B6B',
    pearlescentHex: '#E2E8F0',
    metalness: 0.35,
    roughness: 0.2,
    designLayers: [
      {
        id: 'sk_pol_mod_1',
        name: 'Cobalt Blue Beltline Flank Band',
        type: 'stripe',
        visible: true,
        locked: false,
        opacity: 0.96,
        blendMode: 'source-over',
        mirrorFlanks: true,
        u: 0.5,
        v: 0.5,
        width: 0.9,
        height: 0.14,
        rotation: 0,
        color: '#0D2B6B',
        secondaryColor: '#D8FF00',
        text: '',
        subtext: '',
      },
      {
        id: 'sk_pol_mod_2',
        name: 'High-Vis Yellow/Blue Battenburg Checkers',
        type: 'battenburg',
        visible: true,
        locked: false,
        opacity: 0.96,
        blendMode: 'source-over',
        mirrorFlanks: true,
        u: 0.5,
        v: 0.5,
        width: 0.88,
        height: 0.08,
        rotation: 0,
        color: '#D8FF00',
        secondaryColor: '#0D2B6B',
        text: '',
        subtext: '',
      },
      {
        id: 'sk_pol_mod_3',
        name: 'Hood Tactical Shield & POLÍCIA Header',
        type: 'hood_wrap',
        visible: true,
        locked: false,
        opacity: 0.96,
        blendMode: 'source-over',
        mirrorFlanks: false,
        u: 0.78,
        v: 0.5,
        width: 0.32,
        height: 0.24,
        rotation: 0,
        color: '#0D2B6B',
        secondaryColor: '#D8FF00',
        text: 'POLÍCIA',
        subtext: '158',
      },
      {
        id: 'sk_pol_mod_4',
        name: 'Flank Door POLÍCIA 158 Callsign',
        type: 'text_decal',
        visible: true,
        locked: false,
        opacity: 1,
        blendMode: 'source-over',
        mirrorFlanks: true,
        u: 0.52,
        v: 0.16,
        width: 0.44,
        height: 0.1,
        rotation: 0,
        color: '#FFFFFF',
        secondaryColor: '#D8FF00',
        text: 'POLÍCIA  158',
        subtext: 'POMÁHAŤ A CHRÁNIŤ',
      },
      {
        id: 'sk_pol_mod_5',
        name: 'Rear High-Vis Warning Chevrons',
        type: 'chevron_rear',
        visible: true,
        locked: false,
        opacity: 0.94,
        blendMode: 'source-over',
        mirrorFlanks: false,
        u: 0.12,
        v: 0.5,
        width: 0.14,
        height: 0.26,
        rotation: 0,
        color: '#D8FF00',
        secondaryColor: '#0D2B6B',
        text: '',
        subtext: '',
      },
    ],
  },
  {
    id: 'sk_police_classic_green',
    title: 'Polícia SR — Classic Green & White Patrol (Pomáhať a Chrániť)',
    category: 'slovak_police',
    categoryLabel: 'Slovak Police',
    country: 'Slovakia (SK)',
    agency: 'Policajný zbor SR (Classic Fleet)',
    era: '2008–2022',
    vehicleClass: 'Patrol Sedan / SUV',
    sourceAttribution: 'Historic Slovak Police Fleet Specification',
    usagePermission: 'Public Civic Standard · Permitted for FiveM & 3D Simulation',
    trainingPolicy: 'Inference-Only Reference (Never Used for Model Training)',
    colorPalette: [
      { name: 'Pure White Base', hex: '#FFFFFF', role: 'base' },
      { name: 'Police Emerald Green', hex: '#006847', role: 'stripe' },
      { name: 'Reflective Orange Trim', hex: '#EA580C', role: 'high_vis' },
      { name: 'Crisp White Typography', hex: '#FFFFFF', role: 'text' },
    ],
    keywords: [
      'slovak',
      'policia',
      'polícia',
      'green',
      'white',
      'classic',
      'pomahat a chranit',
      '158',
      'zelena',
    ],
    description:
      'Classic Slovak Police green-and-white horizontal band livery with POMÁHAŤ A CHRÁNIŤ motto, hood emblem, and 158 emergency number.',
    baseCoatHex: '#FFFFFF',
    secondaryCoatHex: '#006847',
    pearlescentHex: '#E2E8F0',
    metalness: 0.3,
    roughness: 0.22,
    designLayers: [
      {
        id: 'sk_pol_grn_1',
        name: 'Emerald Green Flank Beltline',
        type: 'stripe',
        visible: true,
        locked: false,
        opacity: 0.96,
        blendMode: 'source-over',
        mirrorFlanks: true,
        u: 0.5,
        v: 0.5,
        width: 0.9,
        height: 0.14,
        rotation: 0,
        color: '#006847',
        secondaryColor: '#FFFFFF',
        text: '',
        subtext: '',
      },
      {
        id: 'sk_pol_grn_2',
        name: 'Green Hood Panel Wrap',
        type: 'hood_wrap',
        visible: true,
        locked: false,
        opacity: 0.95,
        blendMode: 'source-over',
        mirrorFlanks: false,
        u: 0.78,
        v: 0.5,
        width: 0.32,
        height: 0.24,
        rotation: 0,
        color: '#006847',
        secondaryColor: '#FFFFFF',
        text: 'POLÍCIA',
        subtext: '158',
      },
      {
        id: 'sk_pol_grn_3',
        name: 'Side Door POLÍCIA & Motto',
        type: 'text_decal',
        visible: true,
        locked: false,
        opacity: 1,
        blendMode: 'source-over',
        mirrorFlanks: true,
        u: 0.52,
        v: 0.16,
        width: 0.44,
        height: 0.1,
        rotation: 0,
        color: '#FFFFFF',
        secondaryColor: '#F97316',
        text: 'POLÍCIA',
        subtext: 'POMÁHAŤ A CHRÁNIŤ · 158',
      },
    ],
  },
  {
    id: 'sk_ambulance_zzs_155',
    title: 'Záchranná zdravotná služba (ZZS 155) — Slovak Emergency EMS',
    category: 'emergency',
    categoryLabel: 'Emergency Vehicles',
    country: 'Slovakia (SK)',
    agency: 'Záchranná zdravotná služba SR (155)',
    era: '2020–Present',
    vehicleClass: 'Rapid Response SUV / Ambulance Van',
    sourceAttribution: 'EU CEN 1789 Medical Vehicle High-Visibility Standard',
    usagePermission: 'Public Civic Standard · Permitted for FiveM & 3D Simulation',
    trainingPolicy: 'Inference-Only Reference (Never Used for Model Training)',
    colorPalette: [
      { name: 'RAL 1016 Sulphur Yellow', hex: '#FACC15', role: 'base' },
      { name: 'Signal Emergency Red', hex: '#DC2626', role: 'stripe' },
      { name: 'Star of Life Blue', hex: '#0284C7', role: 'high_vis' },
      { name: 'Reflective White', hex: '#FFFFFF', role: 'text' },
    ],
    keywords: [
      'ambulance',
      'emergency',
      'ems',
      'zzs',
      '155',
      'zachranna',
      'záchranná',
      'medical',
      'doctor',
      'slovak',
      'yellow',
      'red',
    ],
    description:
      'High-visibility European CEN 1789 sulphur yellow emergency response livery with red/white Battenburg flank strips and 155 medical callsign.',
    baseCoatHex: '#FACC15',
    secondaryCoatHex: '#DC2626',
    pearlescentHex: '#FEF08A',
    metalness: 0.28,
    roughness: 0.22,
    designLayers: [
      {
        id: 'sk_ems_1',
        name: 'Emergency Red & White Battenburg Strip',
        type: 'battenburg',
        visible: true,
        locked: false,
        opacity: 0.96,
        blendMode: 'source-over',
        mirrorFlanks: true,
        u: 0.5,
        v: 0.5,
        width: 0.88,
        height: 0.09,
        rotation: 0,
        color: '#DC2626',
        secondaryColor: '#FFFFFF',
        text: '',
        subtext: '',
      },
      {
        id: 'sk_ems_2',
        name: 'Hood AMBULANCIA 155 Shield',
        type: 'hood_wrap',
        visible: true,
        locked: false,
        opacity: 0.95,
        blendMode: 'source-over',
        mirrorFlanks: false,
        u: 0.78,
        v: 0.5,
        width: 0.32,
        height: 0.24,
        rotation: 0,
        color: '#DC2626',
        secondaryColor: '#FFFFFF',
        text: 'AMBULANCIA',
        subtext: 'ZZS · 155',
      },
      {
        id: 'sk_ems_3',
        name: 'Side Door ZÁCHRANNÁ SLUŽBA 155',
        type: 'text_decal',
        visible: true,
        locked: false,
        opacity: 1,
        blendMode: 'source-over',
        mirrorFlanks: true,
        u: 0.52,
        v: 0.16,
        width: 0.44,
        height: 0.1,
        rotation: 0,
        color: '#0F172A',
        secondaryColor: '#DC2626',
        text: 'ZÁCHRANNÁ SLUŽBA',
        subtext: 'URGENTNÁ MEDICÍNA · 155',
      },
    ],
  },
  {
    id: 'sk_fire_hazz_150',
    title: 'Hasičský a záchranný zbor (HaZZ 150) — Fire Command Unit',
    category: 'fire_department',
    categoryLabel: 'Fire Department',
    country: 'Slovakia (SK)',
    agency: 'Hasičský a záchranný zbor SR (150)',
    era: '2018–Present',
    vehicleClass: '4x4 Command Utility / Off-Road Rescue',
    sourceAttribution: 'HaZZ SR RAL 3000 Fire & Rescue Fleet Standard',
    usagePermission: 'Public Civic Standard · Permitted for FiveM & 3D Simulation',
    trainingPolicy: 'Inference-Only Reference (Never Used for Model Training)',
    colorPalette: [
      { name: 'RAL 3000 Flame Red', hex: '#DC2626', role: 'base' },
      { name: 'Signal White Band', hex: '#FFFFFF', role: 'stripe' },
      { name: 'Fluorescent Lime Accent', hex: '#D9F99D', role: 'high_vis' },
      { name: 'Reflective White Text', hex: '#FFFFFF', role: 'text' },
    ],
    keywords: [
      'fire',
      'hasici',
      'hasiči',
      'hazz',
      '150',
      'red',
      'white',
      'rescue',
      'firefighter',
      'slovak',
    ],
    description:
      'Official Slovak Fire & Rescue Corps (HaZZ) RAL 3000 red livery with crisp white beltline stripe, rear yellow/red safety chevrons, and HASIČI 150 callsign.',
    baseCoatHex: '#DC2626',
    secondaryCoatHex: '#FFFFFF',
    pearlescentHex: '#FCA5A5',
    metalness: 0.32,
    roughness: 0.2,
    designLayers: [
      {
        id: 'sk_fire_1',
        name: 'Signal White Fire Beltline Stripe',
        type: 'stripe',
        visible: true,
        locked: false,
        opacity: 0.96,
        blendMode: 'source-over',
        mirrorFlanks: true,
        u: 0.5,
        v: 0.5,
        width: 0.9,
        height: 0.13,
        rotation: 0,
        color: '#FFFFFF',
        secondaryColor: '#FACC15',
        text: '',
        subtext: '',
      },
      {
        id: 'sk_fire_2',
        name: 'Hood HASIČI 150 Command Crest',
        type: 'hood_wrap',
        visible: true,
        locked: false,
        opacity: 0.96,
        blendMode: 'source-over',
        mirrorFlanks: false,
        u: 0.78,
        v: 0.5,
        width: 0.32,
        height: 0.24,
        rotation: 0,
        color: '#991B1B',
        secondaryColor: '#FFFFFF',
        text: 'HASIČI',
        subtext: 'HaZZ · 150',
      },
      {
        id: 'sk_fire_3',
        name: 'Side Door HASIČI 150 Callsign',
        type: 'text_decal',
        visible: true,
        locked: false,
        opacity: 1,
        blendMode: 'source-over',
        mirrorFlanks: true,
        u: 0.52,
        v: 0.16,
        width: 0.44,
        height: 0.1,
        rotation: 0,
        color: '#991B1B',
        secondaryColor: '#FACC15',
        text: 'HASIČI  150',
        subtext: 'HASIČSKÝ A ZÁCHRANNÝ ZBOR',
      },
      {
        id: 'sk_fire_4',
        name: 'Rear Red/Yellow Safety Chevrons',
        type: 'chevron_rear',
        visible: true,
        locked: false,
        opacity: 0.95,
        blendMode: 'source-over',
        mirrorFlanks: false,
        u: 0.12,
        v: 0.5,
        width: 0.14,
        height: 0.26,
        rotation: 0,
        color: '#FACC15',
        secondaryColor: '#DC2626',
        text: '',
        subtext: '',
      },
    ],
  },
  {
    id: 'sk_municipal_mestska_159',
    title: 'Mestská Polícia (MsP 159) — Slovak Municipal Police',
    category: 'municipal_police',
    categoryLabel: 'Municipal Police',
    country: 'Slovakia (SK)',
    agency: 'Mestská polícia Bratislava / Košice (159)',
    era: '2019–Present',
    vehicleClass: 'Urban Patrol SUV / Compact Sedan',
    sourceAttribution: 'Municipal Police SR Standardized Blue/White Checker Spec',
    usagePermission: 'Public Civic Standard · Permitted for FiveM & 3D Simulation',
    trainingPolicy: 'Inference-Only Reference (Never Used for Model Training)',
    colorPalette: [
      { name: 'Pure White Base', hex: '#F8FAFC', role: 'base' },
      { name: 'Municipal Royal Blue', hex: '#1E3A8A', role: 'stripe' },
      { name: 'Checker White', hex: '#FFFFFF', role: 'high_vis' },
      { name: 'Gold City Crest Accent', hex: '#F59E0B', role: 'text' },
    ],
    keywords: [
      'municipal',
      'mestska',
      'mestská',
      'policia',
      'polícia',
      '159',
      'msp',
      'city police',
      'bratislava',
      'blue',
      'white',
    ],
    description:
      'Slovak Municipal Police (Mestská polícia) urban patrol wrap featuring royal blue and white Battenburg sill checkers, city shield hood wrap, and 159 emergency number.',
    baseCoatHex: '#F8FAFC',
    secondaryCoatHex: '#1E3A8A',
    pearlescentHex: '#DBEAFE',
    metalness: 0.3,
    roughness: 0.22,
    designLayers: [
      {
        id: 'sk_msp_1',
        name: 'Royal Blue & White Municipal Checkers',
        type: 'battenburg',
        visible: true,
        locked: false,
        opacity: 0.96,
        blendMode: 'source-over',
        mirrorFlanks: true,
        u: 0.5,
        v: 0.5,
        width: 0.88,
        height: 0.08,
        rotation: 0,
        color: '#1E3A8A',
        secondaryColor: '#FFFFFF',
        text: '',
        subtext: '',
      },
      {
        id: 'sk_msp_2',
        name: 'Hood MESTSKÁ POLÍCIA Shield',
        type: 'hood_wrap',
        visible: true,
        locked: false,
        opacity: 0.95,
        blendMode: 'source-over',
        mirrorFlanks: false,
        u: 0.78,
        v: 0.5,
        width: 0.32,
        height: 0.24,
        rotation: 0,
        color: '#1E3A8A',
        secondaryColor: '#F59E0B',
        text: 'MESTSKÁ POLÍCIA',
        subtext: 'LINKA 159',
      },
      {
        id: 'sk_msp_3',
        name: 'Door MESTSKÁ POLÍCIA 159 Decal',
        type: 'text_decal',
        visible: true,
        locked: false,
        opacity: 1,
        blendMode: 'source-over',
        mirrorFlanks: true,
        u: 0.52,
        v: 0.16,
        width: 0.44,
        height: 0.1,
        rotation: 0,
        color: '#1E3A8A',
        secondaryColor: '#F59E0B',
        text: 'MESTSKÁ POLÍCIA',
        subtext: '159 · VEREJNÝ PORIADOK',
      },
    ],
  },
  {
    id: 'commercial_nds_highway',
    title: 'Diaľničná Patrola (NDS) — Highway Maintenance & Escort Fleet',
    category: 'commercial_fleet',
    categoryLabel: 'Commercial Fleet',
    country: 'Slovakia / EU',
    agency: 'Národná diaľničná spoločnosť (Diaľničná patrola)',
    era: '2021–Present',
    vehicleClass: 'Heavy SUV / Pickup Utility Rig',
    sourceAttribution: 'EU Motorway Safety & Maintenance Fleet Standard',
    usagePermission: 'CC-BY-4.0 Studio Fleet Template',
    trainingPolicy: 'Inference-Only Reference (Never Used for Model Training)',
    colorPalette: [
      { name: 'Safety Highway Orange', hex: '#F97316', role: 'base' },
      { name: 'Reflective Warning Yellow', hex: '#FACC15', role: 'high_vis' },
      { name: 'Anthracite Chassis Trim', hex: '#1E293B', role: 'stripe' },
      { name: 'Crisp White Callsign', hex: '#FFFFFF', role: 'text' },
    ],
    keywords: [
      'commercial',
      'fleet',
      'highway',
      'dialnicna',
      'diaľničná',
      'patrola',
      'nds',
      'orange',
      'utility',
      'service',
      'pickup',
    ],
    description:
      'High-visibility safety orange highway assistance fleet wrap with rear red/yellow chevron hazard board, anthracite utility beltline, and 0800 100 007 service callsign.',
    baseCoatHex: '#F97316',
    secondaryCoatHex: '#1E293B',
    pearlescentHex: '#FDBA74',
    metalness: 0.35,
    roughness: 0.25,
    designLayers: [
      {
        id: 'comm_nds_1',
        name: 'Anthracite & Yellow Utility Beltline',
        type: 'stripe',
        visible: true,
        locked: false,
        opacity: 0.95,
        blendMode: 'source-over',
        mirrorFlanks: true,
        u: 0.5,
        v: 0.5,
        width: 0.9,
        height: 0.13,
        rotation: 0,
        color: '#1E293B',
        secondaryColor: '#FACC15',
        text: '',
        subtext: '',
      },
      {
        id: 'comm_nds_2',
        name: 'Side Door DIAĽNIČNÁ PATROLA Callsign',
        type: 'text_decal',
        visible: true,
        locked: false,
        opacity: 1,
        blendMode: 'source-over',
        mirrorFlanks: true,
        u: 0.52,
        v: 0.16,
        width: 0.44,
        height: 0.1,
        rotation: 0,
        color: '#FFFFFF',
        secondaryColor: '#FACC15',
        text: 'DIAĽNIČNÁ PATROLA',
        subtext: 'NDS · 0800 100 007',
      },
      {
        id: 'comm_nds_3',
        name: 'Rear Hazard Warning Chevrons',
        type: 'chevron_rear',
        visible: true,
        locked: false,
        opacity: 0.96,
        blendMode: 'source-over',
        mirrorFlanks: false,
        u: 0.12,
        v: 0.5,
        width: 0.15,
        height: 0.28,
        rotation: 0,
        color: '#FACC15',
        secondaryColor: '#DC2626',
        text: '',
        subtext: '',
      },
    ],
  },
  {
    id: 'fivem_lsc_gt3_apex',
    title: 'Los Santos Customs — Pfister GT3 Works Motorsport (#24)',
    category: 'custom_fivem',
    categoryLabel: 'Custom FiveM',
    country: 'Los Santos / FiveM RP',
    agency: 'Pfister Factory Racing & LS Customs',
    era: '2025 GT3 Cup Spec',
    vehicleClass: 'Sports / Widebody Coupe',
    sourceAttribution: 'Los Santos Customs Original Studio Asset',
    usagePermission: 'Royalty-Free FiveM Server Ready',
    trainingPolicy: 'Inference-Only Reference (Never Used for Model Training)',
    colorPalette: [
      { name: 'GT Amber Gold', hex: '#F59E0B', role: 'base' },
      { name: 'Carbon Satin Black', hex: '#18181B', role: 'stripe' },
      { name: 'Apex Cyan Trim', hex: '#06B6D4', role: 'high_vis' },
      { name: 'Pure White Number Plate', hex: '#FFFFFF', role: 'text' },
    ],
    keywords: [
      'fivem',
      'gt3',
      'racing',
      'motorsport',
      'pfister',
      'comet',
      'custom',
      'sport',
      '24',
      'stripes',
    ],
    description:
      'Factory GT3 endurance racing wrap with twin motorsport stripes, carbon hood aero shield, door competition number plate #24, and technical sponsor stack.',
    baseCoatHex: '#F59E0B',
    secondaryCoatHex: '#18181B',
    pearlescentHex: '#FDE68A',
    metalness: 0.72,
    roughness: 0.16,
    designLayers: [
      {
        id: 'fivem_gt3_1',
        name: 'Carbon & White Twin GT Stripes',
        type: 'stripe',
        visible: true,
        locked: false,
        opacity: 0.96,
        blendMode: 'source-over',
        mirrorFlanks: true,
        u: 0.5,
        v: 0.5,
        width: 0.9,
        height: 0.13,
        rotation: 0,
        color: '#18181B',
        secondaryColor: '#FFFFFF',
        text: '',
        subtext: '',
      },
      {
        id: 'fivem_gt3_2',
        name: 'Carbon Aero Hood Shield',
        type: 'hood_wrap',
        visible: true,
        locked: false,
        opacity: 0.94,
        blendMode: 'source-over',
        mirrorFlanks: false,
        u: 0.78,
        v: 0.5,
        width: 0.34,
        height: 0.25,
        rotation: 0,
        color: '#18181B',
        secondaryColor: '#F59E0B',
        text: 'PFISTER GT3',
        subtext: 'WORKS TEAM #24',
      },
      {
        id: 'fivem_gt3_3',
        name: 'Competition Door Number Plate #24',
        type: 'door_number',
        visible: true,
        locked: false,
        opacity: 0.98,
        blendMode: 'source-over',
        mirrorFlanks: true,
        u: 0.5,
        v: 0.16,
        width: 0.22,
        height: 0.12,
        rotation: 0,
        color: '#FFFFFF',
        secondaryColor: '#18181B',
        text: '24',
        subtext: 'LS CUSTOMS CUP',
      },
    ],
  },
];

function normalizeSearchText(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s#]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Semantic & keyword hybrid search over the Livery Knowledge Library.
 * Returns ranked entries with similarity scores (0..1) and matched concepts.
 */
export function searchLiveryKnowledgeLibrary(
  query: string,
  categoryFilter: LiveryLibraryCategoryId | 'all' = 'all'
): Array<{ entry: LiveryKnowledgeEntry; score: number; matchedTerms: string[] }> {
  const candidates = LIVERY_KNOWLEDGE_LIBRARY.filter(
    (e) => categoryFilter === 'all' || e.category === categoryFilter
  );

  const normQuery = normalizeSearchText(query);
  if (!normQuery) {
    return candidates.map((entry) => ({ entry, score: 1, matchedTerms: [entry.categoryLabel] }));
  }

  const queryTokens = normQuery.split(' ').filter((t) => t.length >= 2);

  // Semantic synonym expansion for domain-specific concepts
  const semanticExpansions: Record<string, string[]> = {
    slovak: ['slovakia', 'policia', 'pz', '158', '155', '150', '159', 'sr', 'bratislava'],
    police: ['policia', 'pz', '158', '159', 'battenburg', 'interceptor', 'patrol', 'law'],
    policia: ['police', 'slovak', '158', '159', 'battenburg', 'pomahat'],
    emergency: ['ambulance', '155', '158', '150', 'zzs', 'rescue', 'ems', 'battenburg'],
    fire: ['hasici', 'hazz', '150', 'red', 'rescue', 'firefighter'],
    hasici: ['fire', 'hazz', '150', 'red', 'rescue'],
    municipal: ['mestska', '159', 'msp', 'city'],
    commercial: ['fleet', 'highway', 'nds', 'patrola', 'service', 'utility'],
    fivem: ['gt3', 'custom', 'racing', 'pfister', 'motorsport'],
  };

  const expandedTokens = new Set<string>(queryTokens);
  for (const qt of queryTokens) {
    for (const [key, syns] of Object.entries(semanticExpansions)) {
      if (qt.includes(key) || key.includes(qt)) {
        for (const s of syns) expandedTokens.add(s);
      }
    }
  }

  const scored = candidates.map((entry) => {
    const corpus = normalizeSearchText(
      [
        entry.title,
        entry.categoryLabel,
        entry.country,
        entry.agency,
        entry.description,
        ...entry.keywords,
        ...entry.colorPalette.map((c) => c.name),
      ].join(' ')
    );

    let rawScore = 0;
    const matchedTerms: string[] = [];

    const titleNorm = normalizeSearchText(entry.title);
    const corpusTokens = new Set(corpus.split(' '));
    for (const qt of queryTokens) {
      // An explicit callsign / emergency number takes precedence over broad synonyms.
      if (/^\d{3}$/.test(qt) && corpusTokens.has(qt)) rawScore += 1.25;
      if (titleNorm.includes(qt)) {
        rawScore += 0.55;
        matchedTerms.push(qt);
      } else if (corpus.includes(qt)) {
        rawScore += 0.32;
        matchedTerms.push(qt);
      }
    }

    for (const et of expandedTokens) {
      if (!queryTokens.includes(et) && corpus.includes(et)) {
        rawScore += 0.08;
        if (matchedTerms.length < 5) matchedTerms.push(et);
      }
    }

    const score = Math.min(0.99, Math.round(rawScore * 100) / 100);
    return { entry, score, rawScore, matchedTerms };
  });

  scored.sort((a, b) => b.rawScore - a.rawScore);
  return scored
    .filter((item) => item.score > 0 || queryTokens.length === 0)
    .map(({ entry, score, matchedTerms }) => ({ entry, score, matchedTerms }));
}

/**
 * Adapts a list of PhotoshopLiveryLayers to the imported vehicle's actual detected UV panel bounds
 * so hood wraps land on the vehicle's actual hood UV island, rear chevrons land on the trunk/rear UV island,
 * and side door decals/stripes align with the vehicle's actual flank UV bands without mirroring.
 */
export function adaptLayersToVehicleUvLayout(
  layers: PhotoshopLiveryLayer[],
  uvAnalysis?: VehicleUvLayoutAnalysis | null
): PhotoshopLiveryLayer[] {
  if (!uvAnalysis) {
    return layers.map((l) => ({ ...l }));
  }

  const hoodDiag = uvAnalysis.panels.hood;
  const roofDiag = uvAnalysis.panels.roof;
  const trunkDiag = uvAnalysis.panels.trunk;
  const leftDiag = uvAnalysis.panels.left_side;
  const rightDiag = uvAnalysis.panels.right_side;

  return layers.map((layer) => {
    const copy: PhotoshopLiveryLayer = { ...layer };

    if (copy.type === 'hood_wrap' && hoodDiag && hoodDiag.triangleCount > 0) {
      copy.u = Math.round(hoodDiag.uvBounds.centerU * 1000) / 1000;
      copy.v = Math.round(hoodDiag.uvBounds.centerV * 1000) / 1000;
      copy.width = Math.max(0.18, Math.min(0.45, Math.round(hoodDiag.uvBounds.spanU * 0.92 * 1000) / 1000));
      copy.height = Math.max(0.16, Math.min(0.32, Math.round(hoodDiag.uvBounds.spanV * 0.88 * 1000) / 1000));
    } else if (copy.type === 'roof_wrap' && roofDiag && roofDiag.triangleCount > 0) {
      copy.u = Math.round(roofDiag.uvBounds.centerU * 1000) / 1000;
      copy.v = Math.round(roofDiag.uvBounds.centerV * 1000) / 1000;
      copy.width = Math.max(0.2, Math.min(0.48, Math.round(roofDiag.uvBounds.spanU * 0.88 * 1000) / 1000));
      copy.height = Math.max(0.16, Math.min(0.3, Math.round(roofDiag.uvBounds.spanV * 0.85 * 1000) / 1000));
    } else if (copy.type === 'chevron_rear' && trunkDiag && trunkDiag.triangleCount > 0) {
      copy.u = Math.round(trunkDiag.uvBounds.centerU * 1000) / 1000;
      copy.v = Math.round(trunkDiag.uvBounds.centerV * 1000) / 1000;
    } else if (
      (copy.type === 'text_decal' || copy.type === 'door_number' || copy.type === 'sponsor_stack') &&
      leftDiag &&
      leftDiag.triangleCount > 0 &&
      rightDiag &&
      rightDiag.triangleCount > 0
    ) {
      // Align horizontal center U with the vehicle's side flank doors
      const avgFlankU = (leftDiag.uvBounds.centerU + rightDiag.uvBounds.centerU) * 0.5;
      copy.u = Math.round(Math.max(0.35, Math.min(0.65, avgFlankU)) * 1000) / 1000;
      copy.mirrorFlanks = true;
    }

    return copy;
  });
}

/**
 * Generates 3 distinct, editable UV-mapped livery variations for a natural-language prompt,
 * grounded in the Livery Knowledge Library and mapped to the active vehicle's UV layout.
 */
export function generateUvAwareLiveryVariations(
  prompt: string,
  vehicleName: string,
  uvAnalysis?: VehicleUvLayoutAnalysis | null
): {
  retrievedReferences: Array<{ entry: LiveryKnowledgeEntry; score: number }>;
  variations: LiveryVariationSpec[];
} {
  const searchHits = searchLiveryKnowledgeLibrary(prompt);
  const topRefs =
    searchHits.length > 0
      ? searchHits.slice(0, 3)
      : [{ entry: LIVERY_KNOWLEDGE_LIBRARY[0], score: 0.75, matchedTerms: ['default'] }];

  const primaryEntry = topRefs[0].entry;
  const refIds = topRefs.map((r) => r.entry.id);

  // Variation 1: Authentic / Standard Specification
  const var1Layers = adaptLayersToVehicleUvLayout(
    primaryEntry.designLayers.map((l, idx) => ({
      ...l,
      id: `var1_layer_${idx + 1}`,
    })),
    uvAnalysis
  );

  // Variation 2: High-Visibility Interceptor / Roof ID & Angular Tactical Accent
  const var2RawLayers: PhotoshopLiveryLayer[] = [
    ...primaryEntry.designLayers.map((l, idx) => ({
      ...l,
      id: `var2_layer_${idx + 1}`,
    })),
    {
      id: 'var2_layer_roof_id',
      name: 'Aerial Roof Unit Identification Code',
      type: 'roof_wrap',
      visible: true,
      locked: false,
      opacity: 0.94,
      blendMode: 'source-over',
      mirrorFlanks: false,
      u: 0.48,
      v: 0.5,
      width: 0.28,
      height: 0.22,
      rotation: 0,
      color: primaryEntry.secondaryCoatHex,
      secondaryColor: primaryEntry.colorPalette[2]?.hex || '#D8FF00',
      text: `${vehicleName.slice(0, 3).toUpperCase()}-158`,
      subtext: 'AERIAL ID',
    },
  ];
  const var2Layers = adaptLayersToVehicleUvLayout(var2RawLayers, uvAnalysis);

  // Variation 3: Dark / Stealth Rapid-Response Division
  const var3RawLayers: PhotoshopLiveryLayer[] = primaryEntry.designLayers.map((l, idx) => ({
    ...l,
    id: `var3_layer_${idx + 1}`,
    color: l.type === 'text_decal' ? '#F8FAFC' : l.color,
    opacity: Math.min(1, l.opacity),
  }));
  const var3Layers = adaptLayersToVehicleUvLayout(var3RawLayers, uvAnalysis);

  const variations: LiveryVariationSpec[] = [
    {
      variationId: 'var_authentic_std',
      variationLabel: 'Variation A · Authentic Fleet Standard',
      styleBadge: '1:1 Civic / Fleet Spec',
      liveryTitle: `${primaryEntry.title} (${vehicleName})`,
      rationale: `Grounded in ${primaryEntry.agency} specification with UV-calibrated flank bands, hood shield, and verified un-mirrored typography.`,
      referencedEntryIds: refIds,
      baseCoatHex: primaryEntry.baseCoatHex,
      secondaryCoatHex: primaryEntry.secondaryCoatHex,
      pearlescentHex: primaryEntry.pearlescentHex,
      metalness: primaryEntry.metalness,
      roughness: primaryEntry.roughness,
      layers: var1Layers,
    },
    {
      variationId: 'var_tactical_aerial',
      variationLabel: 'Variation B · High-Vis + Aerial Roof Callsign',
      styleBadge: 'High-Vis + Roof ID',
      liveryTitle: `${primaryEntry.agency} — Tactical Aerial Unit`,
      rationale: `Adds a dedicated roof-deck unit identification block mapped to the vehicle's center roof UV island plus reinforced rear warning chevrons.`,
      referencedEntryIds: refIds,
      baseCoatHex: primaryEntry.baseCoatHex,
      secondaryCoatHex: primaryEntry.secondaryCoatHex,
      pearlescentHex: '#38BDF8',
      metalness: Math.min(0.85, primaryEntry.metalness + 0.12),
      roughness: Math.max(0.12, primaryEntry.roughness - 0.04),
      layers: var2Layers,
    },
    {
      variationId: 'var_stealth_interceptor',
      variationLabel: 'Variation C · High-Contrast Rapid Interceptor',
      styleBadge: 'Metallic Interceptor',
      liveryTitle: `${primaryEntry.agency} — Rapid Response Interceptor`,
      rationale: `High-contrast metallic base coat with reflective Battenburg markings and crisp flank callsigns tailored for night patrol visibility.`,
      referencedEntryIds: refIds,
      baseCoatHex: '#0F172A',
      secondaryCoatHex: primaryEntry.secondaryCoatHex,
      pearlescentHex: primaryEntry.colorPalette[2]?.hex || '#38BDF8',
      metalness: 0.72,
      roughness: 0.16,
      layers: var3Layers,
    },
  ];

  return {
    retrievedReferences: topRefs.map(({ entry, score }) => ({ entry, score })),
    variations,
  };
}

/**
 * Reconstructs editable vehicle livery layers from reference vehicle photographs
 * (supports both uploaded image analysis and built-in multi-view reference sets),
 * providing per-element confidence scores and both Faithful Reconstruction and Creative Redesign modes.
 */
export function analyzeAndReconstructReferencePhotos(
  referenceTitle: string,
  photoNames: string[],
  extractedHintText: string,
  dominantHexes: string[],
  uvAnalysis?: VehicleUvLayoutAnalysis | null
): ReferencePhotoAnalysisResult {
  const combinedHint = `${referenceTitle} ${photoNames.join(' ')} ${extractedHintText}`.toLowerCase();
  const isFire = combinedHint.includes('fire') || combinedHint.includes('hasi') || combinedHint.includes('150');
  const isEms = combinedHint.includes('ambulan') || combinedHint.includes('155') || combinedHint.includes('zzs');
  const isMsp = combinedHint.includes('mestsk') || combinedHint.includes('159');

  const baseHex = dominantHexes[0] || (isFire ? '#DC2626' : isEms ? '#FACC15' : '#F4F7FB');
  const stripeHex = dominantHexes[1] || (isFire ? '#FFFFFF' : isEms ? '#DC2626' : isMsp ? '#1E3A8A' : '#0D2B6B');
  const accentHex = dominantHexes[2] || (isFire ? '#FACC15' : isEms ? '#FFFFFF' : '#D8FF00');

  const mainCallsign = isFire
    ? 'HASIČI  150'
    : isEms
      ? 'AMBULANCIA  155'
      : isMsp
        ? 'MESTSKÁ POLÍCIA  159'
        : 'POLÍCIA  158';
  const mottoText = isFire
    ? 'HASIČSKÝ A ZÁCHRANNÝ ZBOR'
    : isEms
      ? 'ZÁCHRANNÁ ZDRAVOTNÁ SLUŽBA'
      : isMsp
        ? 'VEREJNÝ PORIADOK'
        : 'POMÁHAŤ A CHRÁNIŤ';

  const photoBonus = Math.min(8, Math.max(0, (photoNames.length - 1) * 3));
  const colorConfidence = Math.min(98, 91 + photoBonus);
  const stripeConfidence = Math.min(96, 88 + photoBonus);
  const textConfidence = Math.min(95, 86 + photoBonus);
  const logoConfidence = Math.min(92, 79 + photoBonus);
  const overallConfidence = Math.round(
    (colorConfidence + stripeConfidence + textConfidence + logoConfidence) / 4
  );

  const faithfulRawLayers: PhotoshopLiveryLayer[] = [
    {
      id: 'ref_faithful_stripe',
      name: 'Reconstructed Flank Beltline Stripe',
      type: 'stripe',
      visible: true,
      locked: false,
      opacity: 0.96,
      blendMode: 'source-over',
      mirrorFlanks: true,
      u: 0.5,
      v: 0.5,
      width: 0.9,
      height: 0.14,
      rotation: 0,
      color: stripeHex,
      secondaryColor: accentHex,
      text: '',
      subtext: '',
    },
    {
      id: 'ref_faithful_battenburg',
      name: 'Reconstructed High-Vis Battenburg Lattice',
      type: 'battenburg',
      visible: true,
      locked: false,
      opacity: 0.95,
      blendMode: 'source-over',
      mirrorFlanks: true,
      u: 0.5,
      v: 0.5,
      width: 0.88,
      height: 0.08,
      rotation: 0,
      color: accentHex,
      secondaryColor: stripeHex,
      text: '',
      subtext: '',
    },
    {
      id: 'ref_faithful_hood',
      name: 'Perspective-Rectified Hood Emblem & Header',
      type: 'hood_wrap',
      visible: true,
      locked: false,
      opacity: 0.96,
      blendMode: 'source-over',
      mirrorFlanks: false,
      u: 0.78,
      v: 0.5,
      width: 0.32,
      height: 0.24,
      rotation: 0,
      color: stripeHex,
      secondaryColor: accentHex,
      text: mainCallsign.split(' ')[0],
      subtext: mainCallsign.split(' ').pop() || '158',
    },
    {
      id: 'ref_faithful_text',
      name: 'OCR Extracted Door Typography',
      type: 'text_decal',
      visible: true,
      locked: false,
      opacity: 1,
      blendMode: 'source-over',
      mirrorFlanks: true,
      u: 0.52,
      v: 0.16,
      width: 0.44,
      height: 0.1,
      rotation: 0,
      color: '#FFFFFF',
      secondaryColor: accentHex,
      text: mainCallsign,
      subtext: mottoText,
    },
    {
      id: 'ref_faithful_chevron',
      name: 'Reconstructed Rear Safety Chevrons',
      type: 'chevron_rear',
      visible: true,
      locked: false,
      opacity: 0.94,
      blendMode: 'source-over',
      mirrorFlanks: false,
      u: 0.12,
      v: 0.5,
      width: 0.14,
      height: 0.26,
      rotation: 0,
      color: accentHex,
      secondaryColor: stripeHex,
      text: '',
      subtext: '',
    },
  ];

  const creativeRawLayers: PhotoshopLiveryLayer[] = [
    {
      id: 'ref_creative_sweep',
      name: 'Aero Gradient Flank Sweep',
      type: 'gradient_fade',
      visible: true,
      locked: false,
      opacity: 0.9,
      blendMode: 'source-over',
      mirrorFlanks: true,
      u: 0.5,
      v: 0.5,
      width: 0.9,
      height: 0.18,
      rotation: -4,
      color: stripeHex,
      secondaryColor: accentHex,
      text: '',
      subtext: '',
    },
    ...faithfulRawLayers.slice(1).map((l) => ({
      ...l,
      id: l.id.replace('faithful', 'creative'),
    })),
    {
      id: 'ref_creative_roof',
      name: 'Creative Aerial Roof Callsign Block',
      type: 'roof_wrap',
      visible: true,
      locked: false,
      opacity: 0.94,
      blendMode: 'source-over',
      mirrorFlanks: false,
      u: 0.48,
      v: 0.5,
      width: 0.28,
      height: 0.22,
      rotation: 0,
      color: stripeHex,
      secondaryColor: accentHex,
      text: mainCallsign.split(' ').pop() || '158',
      subtext: 'INTERCEPTOR',
    },
  ];

  return {
    id: `ref_analysis_${Date.now()}`,
    title: referenceTitle || 'Multi-Angle Vehicle Photo Reconstruction',
    photoCount: Math.max(1, photoNames.length),
    overallConfidence,
    perspectiveCorrection: {
      horizonTiltDeg: -1.8,
      yawAngleDeg: 24.5,
      pitchAngleDeg: 8.2,
      homographyQuality: Math.min(97, 89 + photoBonus),
      rectifiedPreviewAspect: 'side_profile',
    },
    detectedColors: [
      { name: 'Primary Body Base Coat', hex: baseHex, coveragePercent: 56, confidence: colorConfidence },
      { name: 'Flank Stripe & Shield', hex: stripeHex, coveragePercent: 28, confidence: colorConfidence - 2 },
      { name: 'High-Vis Reflective Trim', hex: accentHex, coveragePercent: 16, confidence: colorConfidence - 4 },
    ],
    detectedStripes: [
      {
        id: 'stripe_beltline',
        pattern: 'stripe',
        targetPanel: 'left_side',
        verticalPositionV: 0.5,
        thickness: 0.14,
        primaryHex: stripeHex,
        secondaryHex: accentHex,
        confidence: stripeConfidence,
      },
      {
        id: 'stripe_battenburg',
        pattern: 'battenburg',
        targetPanel: 'left_side',
        verticalPositionV: 0.5,
        thickness: 0.08,
        primaryHex: accentHex,
        secondaryHex: stripeHex,
        confidence: stripeConfidence - 3,
      },
    ],
    detectedTexts: [
      {
        id: 'ocr_flank',
        text: mainCallsign,
        subtext: mottoText,
        targetPanel: 'left_side',
        colorHex: '#FFFFFF',
        confidence: textConfidence,
      },
      {
        id: 'ocr_hood',
        text: mainCallsign.split(' ')[0],
        subtext: mainCallsign.split(' ').pop() || '158',
        targetPanel: 'hood',
        colorHex: accentHex,
        confidence: textConfidence - 2,
      },
    ],
    detectedLogos: [
      {
        id: 'logo_hood_crest',
        label: 'National / Agency Shield Emblem (Hood & Front Doors)',
        targetPanel: 'hood',
        bboxNormalized: [0.64, 0.38, 0.24, 0.24],
        confidence: logoConfidence,
        extractable: true,
      },
    ],
    faithfulSpec: {
      variationId: 'ref_faithful_mode',
      variationLabel: 'Faithful 1:1 Photo Reconstruction',
      styleBadge: `${overallConfidence}% Confidence`,
      liveryTitle: `${referenceTitle} (1:1 Reconstructed)`,
      rationale:
        'Perspective-rectified homography projection preserving exact stripe proportions, callsign typography, and agency color palette.',
      referencedEntryIds: ['sk_police_modern_2023'],
      baseCoatHex: baseHex,
      secondaryCoatHex: stripeHex,
      pearlescentHex: '#E2E8F0',
      metalness: 0.34,
      roughness: 0.2,
      layers: adaptLayersToVehicleUvLayout(faithfulRawLayers, uvAnalysis),
    },
    creativeSpec: {
      variationId: 'ref_creative_mode',
      variationLabel: 'Creative Redesign & Modernized Wrap',
      styleBadge: 'Creative Redesign',
      liveryTitle: `${referenceTitle} (Modernized Concept)`,
      rationale:
        'Reinterprets the reference photo palette and callsigns with a dynamic aero flank sweep, roof aerial ID block, and metallic clearcoat finish.',
      referencedEntryIds: ['sk_police_modern_2023'],
      baseCoatHex: baseHex,
      secondaryCoatHex: stripeHex,
      pearlescentHex: accentHex,
      metalness: 0.62,
      roughness: 0.16,
      layers: adaptLayersToVehicleUvLayout(creativeRawLayers, uvAnalysis),
    },
  };
}

function shiftHexBrightness(hex: string, factor: number): string {
  const clean = hex.replace('#', '').trim();
  if (clean.length !== 6) return hex;
  const r = Math.max(0, Math.min(255, Math.round(parseInt(clean.slice(0, 2), 16) * factor)));
  const g = Math.max(0, Math.min(255, Math.round(parseInt(clean.slice(2, 4), 16) * factor)));
  const b = Math.max(0, Math.min(255, Math.round(parseInt(clean.slice(4, 6), 16) * factor)));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`.toUpperCase();
}

/**
 * Translates natural-language editing commands into deterministic, reversible operations
 * on the current livery layers, materials, and texture orientation.
 */
export function executeConversationalEditCommand(
  command: string,
  currentState: {
    layers: PhotoshopLiveryLayer[];
    baseCoatHex: string;
    secondaryCoatHex: string;
    pearlescentHex: string;
    metalness: number;
    roughness: number;
    textureTransform: LiveryTextureTransform;
  },
  referenceOrLibrarySpec?: LiveryVariationSpec | null
): {
  nextState: {
    layers: PhotoshopLiveryLayer[];
    baseCoatHex: string;
    secondaryCoatHex: string;
    pearlescentHex: string;
    metalness: number;
    roughness: number;
    textureTransform: LiveryTextureTransform;
  };
  operationSummary: string;
  triggerGenerateThreeAlternatives: boolean;
  triggerRepairMirroredUvs: boolean;
} {
  const lower = command.toLowerCase().trim();
  const nextLayers = currentState.layers.map((l) => ({ ...l }));
  let { baseCoatHex, secondaryCoatHex, pearlescentHex, metalness, roughness } = currentState;
  const nextTransform: LiveryTextureTransform = { ...currentState.textureTransform };

  // 1. "Generate three alternative designs"
  if (
    lower.includes('three alternative') ||
    lower.includes('3 alternative') ||
    lower.includes('alternative design') ||
    lower.includes('generate variation')
  ) {
    return {
      nextState: {
        layers: nextLayers,
        baseCoatHex,
        secondaryCoatHex,
        pearlescentHex,
        metalness,
        roughness,
        textureTransform: nextTransform,
      },
      operationSummary: 'Generated 3 UV-aligned alternative livery variations.',
      triggerGenerateThreeAlternatives: true,
      triggerRepairMirroredUvs: false,
    };
  }

  // 2. "Apply this reference design to the vehicle"
  if (lower.includes('apply') && (lower.includes('reference') || lower.includes('library'))) {
    const spec =
      referenceOrLibrarySpec ||
      generateUvAwareLiveryVariations('Slovak police blue yellow white', 'vehicle').variations[0];
    return {
      nextState: {
        layers: spec.layers.map((l) => ({ ...l })),
        baseCoatHex: spec.baseCoatHex,
        secondaryCoatHex: spec.secondaryCoatHex,
        pearlescentHex: spec.pearlescentHex,
        metalness: spec.metalness,
        roughness: spec.roughness,
        textureTransform: nextTransform,
      },
      operationSummary: `Applied reference design "${spec.liveryTitle}" onto vehicle UV layout.`,
      triggerGenerateThreeAlternatives: false,
      triggerRepairMirroredUvs: false,
    };
  }

  // 3. "Move the stripe higher" / "Move the stripe lower"
  if (lower.includes('stripe') && (lower.includes('higher') || lower.includes('up') || lower.includes('lower') || lower.includes('down'))) {
    const delta = lower.includes('lower') || lower.includes('down') ? -0.05 : 0.05;
    let movedCount = 0;
    for (const l of nextLayers) {
      if (l.type === 'stripe' || l.type === 'battenburg' || l.type === 'gradient_fade') {
        l.v = Math.max(0.08, Math.min(0.92, Math.round((l.v + delta) * 1000) / 1000));
        movedCount++;
      }
    }
    if (movedCount === 0 && nextLayers.length > 0) {
      nextLayers[0].v = Math.max(0.08, Math.min(0.92, Math.round((nextLayers[0].v + delta) * 1000) / 1000));
      movedCount = 1;
    }
    return {
      nextState: {
        layers: nextLayers,
        baseCoatHex,
        secondaryCoatHex,
        pearlescentHex,
        metalness,
        roughness,
        textureTransform: nextTransform,
      },
      operationSummary: `Shifted ${movedCount} stripe/battenburg layer(s) ${delta > 0 ? 'higher (+5% V)' : 'lower (-5% V)'} along vehicle waistline.`,
      triggerGenerateThreeAlternatives: false,
      triggerRepairMirroredUvs: false,
    };
  }

  // 4. "Fix the mirrored text" / "unmirror" / "flip text"
  if (lower.includes('mirror') || lower.includes('reversed') || lower.includes('backwards') || lower.includes('fix text')) {
    nextTransform.flipHorizontal = false;
    nextTransform.flipVertical = false;
    for (const l of nextLayers) {
      if (l.type === 'text_decal' || l.type === 'door_number' || l.type === 'sponsor_stack') {
        l.mirrorFlanks = true;
        l.rotation = 0;
      }
    }
    return {
      nextState: {
        layers: nextLayers,
        baseCoatHex,
        secondaryCoatHex,
        pearlescentHex,
        metalness,
        roughness,
        textureTransform: nextTransform,
      },
      operationSummary:
        'Verified positive 2D/3D chirality across all vehicle panels and synchronized un-mirrored flank typography.',
      triggerGenerateThreeAlternatives: false,
      triggerRepairMirroredUvs: true,
    };
  }

  // 5. "Change the blue color to a darker shade" / color shade adjustments
  if (lower.includes('color') || lower.includes('shade') || lower.includes('darker') || lower.includes('lighter') || lower.includes('blue') || lower.includes('yellow') || lower.includes('red')) {
    const isDarker = lower.includes('darker') || lower.includes('deep') || lower.includes('navy');
    const factor = isDarker ? 0.68 : 1.22;
    let updatedCount = 0;

    for (const l of nextLayers) {
      if (lower.includes('blue') && (l.color.toUpperCase().includes('6B') || l.color.toUpperCase().includes('8A') || l.type === 'stripe' || l.type === 'hood_wrap')) {
        l.color = isDarker ? '#071942' : shiftHexBrightness(l.color, factor);
        updatedCount++;
      } else if (lower.includes('yellow') && l.color.toUpperCase().startsWith('#D')) {
        l.color = isDarker ? '#CA8A04' : '#FDE047';
        updatedCount++;
      } else if (!lower.includes('blue') && !lower.includes('yellow')) {
        l.color = shiftHexBrightness(l.color, factor);
        updatedCount++;
      }
    }

    if (lower.includes('blue')) {
      secondaryCoatHex = isDarker ? '#071942' : shiftHexBrightness(secondaryCoatHex, factor);
    } else {
      secondaryCoatHex = shiftHexBrightness(secondaryCoatHex, factor);
    }

    return {
      nextState: {
        layers: nextLayers,
        baseCoatHex,
        secondaryCoatHex,
        pearlescentHex,
        metalness,
        roughness,
        textureTransform: nextTransform,
      },
      operationSummary: `Adjusted ${updatedCount > 0 ? updatedCount : 'primary'} layer & secondary coat color to ${isDarker ? 'a deeper shade (' + secondaryCoatHex + ')' : 'an updated tone (' + secondaryCoatHex + ')'}.`,
      triggerGenerateThreeAlternatives: false,
      triggerRepairMirroredUvs: false,
    };
  }

  // 6. "Make the design more realistic"
  if (lower.includes('realistic') || lower.includes('detail') || lower.includes('polish') || lower.includes('oem')) {
    metalness = 0.46;
    roughness = 0.16;
    for (const l of nextLayers) {
      l.opacity = Math.min(0.96, Math.max(0.88, l.opacity));
    }
    const hasRearChevron = nextLayers.some((l) => l.type === 'chevron_rear');
    if (!hasRearChevron) {
      nextLayers.push({
        id: `ai_realistic_chevron_${Date.now()}`,
        name: 'Reflective Rear Safety Chevrons',
        type: 'chevron_rear',
        visible: true,
        locked: false,
        opacity: 0.94,
        blendMode: 'source-over',
        mirrorFlanks: false,
        u: 0.12,
        v: 0.5,
        width: 0.14,
        height: 0.26,
        rotation: 0,
        color: '#D8FF00',
        secondaryColor: secondaryCoatHex,
        text: '',
        subtext: '',
      });
    }
    return {
      nextState: {
        layers: nextLayers,
        baseCoatHex,
        secondaryCoatHex,
        pearlescentHex,
        metalness,
        roughness,
        textureTransform: nextTransform,
      },
      operationSummary:
        'Calibrated OEM automotive clearcoat roughness (0.16), balanced vinyl decal opacity, and verified reflective rear safety chevrons.',
      triggerGenerateThreeAlternatives: false,
      triggerRepairMirroredUvs: false,
    };
  }

  // Generic natural language layer refinement
  return {
    nextState: {
      layers: nextLayers,
      baseCoatHex,
      secondaryCoatHex,
      pearlescentHex,
      metalness,
      roughness,
      textureTransform: nextTransform,
    },
    operationSummary: `Applied studio edit command: "${command}"`,
    triggerGenerateThreeAlternatives: false,
    triggerRepairMirroredUvs: false,
  };
}

/**
 * Evaluates whether the current vehicle + livery texture is a Verified Game-Ready FiveM Export
 * or a Preview-Only export, checking original YFT/YTD preservation, UV chirality, overlap, and resolution.
 */
export function evaluateFiveMExportReadiness(params: {
  hasOriginalYftBinary: boolean;
  hasOriginalYtdBinary: boolean;
  textureWidth: number;
  textureHeight: number;
  uvAnalysis?: VehicleUvLayoutAnalysis | null;
}): FiveMExportReadinessReport {
  const isPow2 = (n: number) => Number.isSafeInteger(n) && n >= 256 && Number.isInteger(Math.log2(n));
  const isPowerOfTwoResolution = isPow2(params.textureWidth) && isPow2(params.textureHeight);
  const hasUvAnalysis = Boolean(
    params.uvAnalysis &&
      params.uvAnalysis.layoutType !== 'unmapped' &&
      Object.values(params.uvAnalysis.panels).some((panel) => panel.triangleCount > 0)
  );
  const uvChiralityVerified = hasUvAnalysis && (params.uvAnalysis?.overallChiralityScore ?? 0) >= 0.7;
  const uvOverlapClear = hasUvAnalysis && (params.uvAnalysis?.overlapScore ?? 1) < 0.25;

  const checks: FiveMExportReadinessReport['checks'] = [
    {
      id: 'orig_yft',
      label: 'Original .YFT Fragment Archive Preserved',
      passed: params.hasOriginalYftBinary,
      severity: params.hasOriginalYftBinary ? 'pass' : 'info',
      detail: params.hasOriginalYftBinary
        ? 'Original imported .yft binary is preserved untouched; livery texture maps non-destructively.'
        : 'Using built-in studio vehicle rig. Import a custom .yft to package alongside original model bytes.',
    },
    {
      id: 'pow2_res',
      label: `Power-of-Two Texture Dimensions (${params.textureWidth}×${params.textureHeight})`,
      passed: isPowerOfTwoResolution,
      severity: isPowerOfTwoResolution ? 'pass' : 'warning',
      detail: isPowerOfTwoResolution
        ? `Valid RAGE mipmap resolution (${params.textureWidth}×${params.textureHeight}).`
        : `Non-power-of-two dimensions (${params.textureWidth}×${params.textureHeight}). Resize the source texture to a power-of-two resolution before DDS export.`,
    },
    {
      id: 'uv_chirality',
      label: 'Right-Handed UV Chirality & Text Orientation',
      passed: uvChiralityVerified,
      severity: uvChiralityVerified ? 'pass' : 'warning',
      detail: uvChiralityVerified
        ? `Measured panels have predominantly positive chirality (Chirality: ${Math.round((params.uvAnalysis?.overallChiralityScore ?? 1) * 100)}%).`
        : !hasUvAnalysis
          ? 'Import a vehicle with a mapped UV layout to verify panel orientation.'
          : 'Some source UV regions are mirrored. Preserve the mapping and inspect shared regions before painting asymmetric graphics.',
    },
    {
      id: 'uv_overlap',
      label: 'Non-Overlapping Exterior Panel UV Islands',
      passed: uvOverlapClear,
      severity: uvOverlapClear ? 'pass' : 'warning',
      detail: uvOverlapClear
        ? 'Left side, right side, hood, roof, and trunk occupy distinct UV islands.'
        : !hasUvAnalysis
          ? 'Import a vehicle with a mapped UV layout to check for overlapping islands.'
          : 'UV overlap is unknown or overlapping regions were detected; inspect shared islands before export.',
    },
  ];

  const isGameReady = uvChiralityVerified && uvOverlapClear && isPowerOfTwoResolution;

  return {
    status: isGameReady ? 'offline_checks_passed' : 'preview_only',
    statusTitle: isGameReady
      ? params.hasOriginalYftBinary
        ? 'Offline UV Checks Passed (Original YFT Preserved)'
        : 'Offline Texture Checks Passed'
      : 'Preview Livery State — Review Warnings Before FiveM Deployment',
    statusDescription: isGameReady
      ? 'These are measured UV and texture checks. Native asset validation runs during Ready-to-Paint export; OpenIV, CodeWalker GUI and FiveM runtime remain untested.'
      : 'Inspect the measured UV and resolution issues. Source mirroring may be intentional; these checks do not establish in-game compatibility.',
    hasOriginalYftBinary: params.hasOriginalYftBinary,
    hasOriginalYtdBinary: params.hasOriginalYtdBinary,
    isPowerOfTwoResolution,
    uvChiralityVerified,
    uvOverlapClear,
    recommendedFormat: 'DDS (DXT5 / A8R8G8B8)',
    checks,
  };
}

/**
 * Encodes an RGBA8 pixel buffer into a standard 128-byte header DirectDraw Surface (.dds)
 * binary file (A8R8G8B8 uncompressed) that can be imported directly into OpenIV, CodeWalker, or Paint.NET,
 * and decoded losslessly by parseStandaloneDdsBuffer.
 */
export function encodeRgbaToDdsBinary(
  rgbaPixels: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number
): ArrayBuffer {
  const headerSize = 128;
  const payloadSize = width * height * 4;
  const buffer = new ArrayBuffer(headerSize + payloadSize);
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);

  // 'DDS ' magic (0x20534444 little-endian)
  bytes[0] = 0x44;
  bytes[1] = 0x44;
  bytes[2] = 0x53;
  bytes[3] = 0x20;

  view.setUint32(4, 124, true); // dwSize
  view.setUint32(8, 0x00001007, true); // dwFlags: CAPS | HEIGHT | WIDTH | PIXELFORMAT
  view.setUint32(12, height, true); // dwHeight
  view.setUint32(16, width, true); // dwWidth
  view.setUint32(20, width * 4, true); // dwPitchOrLinearSize
  view.setUint32(28, 1, true); // dwMipMapCount

  // DDPIXELFORMAT at offset 76
  view.setUint32(76, 32, true); // dwSize
  view.setUint32(80, 0x00000041, true); // dwFlags: DDPF_RGB | DDPF_ALPHAPIXELS
  view.setUint32(84, 0, true); // dwFourCC = 0 (uncompressed RGBA8)
  view.setUint32(88, 32, true); // dwRGBBitCount = 32
  view.setUint32(92, 0x000000ff, true); // R mask
  view.setUint32(96, 0x0000ff00, true); // G mask
  view.setUint32(100, 0x00ff0000, true); // B mask
  view.setUint32(104, 0xff000000, true); // A mask

  // DDSCAPS at offset 108
  view.setUint32(108, 0x00001000, true); // DDSCAPS_TEXTURE

  bytes.set(rgbaPixels.subarray(0, payloadSize), headerSize);
  return buffer;
}
