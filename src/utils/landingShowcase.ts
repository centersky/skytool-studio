export interface ShowcaseHotspot {
  id: string;
  index: number;
  label: string;
  detail: string;
  x: number; // percentage 0..100
  y: number; // percentage 0..100
}

export interface ShowcaseFeature {
  id: string;
  name: string;
  shortLabel: string;
  tag: string;
  text: string;
  detail: string;
  image: string;
  alt: string;
  workspaceCaption: string;
  paused?: boolean;
  hotspots: ShowcaseHotspot[];
}

export interface SirenDemoPattern {
  id: string;
  label: string;
  bpm: number;
  leftMask: number;
  rightMask: number;
  centerMask: number;
}

export const HERO_STAGE_MODES = [
  {
    id: 'photoshoot',
    label: 'Photoshoot',
    image: 'editor.jpg',
    caption: 'Detail Garage · 32° studio lens with calibrated reflections',
    alt: 'Actual Skytool editor with an imported police vehicle in the Photoshoot garage, Scene Outliner and lighting properties',
  },
  {
    id: 'uv',
    label: 'UV Editor',
    image: 'uv.jpg',
    caption: 'Connected 2D/3D UV canvas · Clean shell outlines intact',
    alt: 'Actual Skytool UV Editor showing clean template shells beside the 3D vehicle',
  },
  {
    id: 'materials',
    label: 'Materials',
    image: 'materials.jpg',
    caption: 'Principled surface preview · RAGE shader targets and paint finish',
    alt: 'Actual Skytool Materials workspace inspecting RAGE paint3 shader properties',
  },
  {
    id: 'lights',
    label: 'Lights',
    image: 'lights.jpg',
    caption: 'Emergency lighting inspector · Native siren bindings and pattern studio',
    alt: 'Actual Skytool Emergency Lights workspace with active siren bindings and scene hierarchy',
  },
] as const;

export const SHOWCASE_FEATURES: ShowcaseFeature[] = [
  {
    id: 'uv',
    name: 'UV Editor',
    shortLabel: 'UV Templates',
    tag: 'Precision, unfolded.',
    text: 'Work directly with your vehicle’s authored UVs in a synchronized 3D and 2D template canvas.',
    detail: 'Export crisp PNG templates on white or transparent backgrounds, and edit supported native UVs with strict validation.',
    image: 'uv.jpg',
    alt: 'Actual Skytool UV Editor workspace showing clean shell outlines and 3D vehicle viewport',
    workspaceCaption: '4096×4096 Clean Shell Template · Original UV channel preserved',
    hotspots: [
      { id: 'uv-template', index: 1, label: 'Clean Shell Outlines', detail: 'Exports exact boundary silhouettes without internal wireframe noise.', x: 15, y: 61 },
      { id: 'uv-viewport', index: 2, label: 'Synchronized 3D Preview', detail: 'Inspect live livery mapping directly on the imported mesh.', x: 54, y: 49 },
      { id: 'uv-targets', index: 3, label: 'DirectX Texture Slots', detail: 'Target exact YTD diffuse textures without overwriting unrelated materials.', x: 87, y: 63 },
    ],
  },
  {
    id: 'materials',
    name: 'Materials',
    shortLabel: 'RAGE Shaders',
    tag: 'Every surface matters.',
    text: 'Inspect actual texture targets and preview supported paint, metallic, roughness, and clearcoat adjustments.',
    detail: 'Shared textures stay transparently linked. Unsupported native material changes are flagged before export.',
    image: 'materials.jpg',
    alt: 'Actual Skytool Materials workspace inspecting vehicle_paint3.sps surface controls',
    workspaceCaption: 'vehicle_paint3.sps · Live Principled BSDF material preview',
    hotspots: [
      { id: 'mat-body', index: 1, label: 'Neutral Color Preview', detail: 'Evaluate paint tint and clearcoat under calibrated studio lighting.', x: 42, y: 45 },
      { id: 'mat-slots', index: 2, label: 'Material Slot Tree', detail: 'Switch between paint, trim, glass, and wheel shader assignments.', x: 87, y: 58 },
      { id: 'mat-bsdf', index: 3, label: 'Surface Controls', detail: 'Adjust base color, metallic, roughness, and coat weight live.', x: 87, y: 82 },
    ],
  },
  {
    id: 'lights',
    name: 'Emergency Lights',
    shortLabel: 'Siren Studio',
    tag: 'Make an entrance.',
    text: 'Inspect authored siren bones, customize lightbar colors, build flash sequences, and export complete FiveM packs.',
    detail: 'Supports Non-ELS siren timing, BPM synchronization, and bounded ELS-to-Non-ELS conversion with automated META completion.',
    image: 'lights.jpg',
    alt: 'Actual Skytool Emergency Lights workspace showing roof lightbar and siren inspector',
    workspaceCaption: 'Native YFT + CARCOLS.META · Live flash & color editing',
    hotspots: [
      { id: 'light-bar', index: 1, label: 'Authored Siren Geometry', detail: 'Detects native lightbar emissive bindings directly from YFT buffers.', x: 43, y: 24 },
      { id: 'light-tree', index: 2, label: 'Skeleton Bone Hierarchy', detail: 'Inspect chassis, siren, and extra bone assignments in the outliner.', x: 87, y: 28 },
      { id: 'light-panel', index: 3, label: 'Bindings & Pattern Studio', detail: 'Tune flash masks, phases, BPM, and color edits before FiveM export.', x: 87, y: 68 },
    ],
  },
  {
    id: 'photoshoot',
    name: 'Photoshoot',
    shortLabel: '4K Garage',
    tag: 'Built for the spotlight.',
    text: 'Frame your build inside a dedicated detail garage with calibrated lighting presets and camera angles.',
    detail: 'Capture crisp 4K PNG shots directly in the browser, or connect the local Blender 4.5 LTS Cycles bridge for offline raytracing.',
    image: 'editor.jpg',
    alt: 'Actual Skytool Photoshoot garage with calibrated studio lights and camera presets',
    workspaceCaption: 'Detail Garage · 32° camera presets with instant 4K PNG capture',
    hotspots: [
      { id: 'photo-lights', index: 1, label: 'Architectural Studio Lighting', detail: 'Clean reflections and floor bounce tailored for dark and bright liveries.', x: 14, y: 38 },
      { id: 'photo-hero', index: 2, label: '1:1 Imported Vehicle', detail: 'Renders your real geometry and textures with no proxy substitution.', x: 38, y: 52 },
      { id: 'photo-cam', index: 3, label: 'Camera & Capture Dock', detail: 'Jump between 3/4, side, rear, and detail angles in one click.', x: 88, y: 68 },
    ],
  },
  {
    id: 'livery',
    name: 'Livery Studio',
    shortLabel: 'In Progress',
    tag: 'A smarter canvas. In progress.',
    text: 'Automated placement has to respect real vehicle panel boundaries. We are holding automatic livery generation until it does.',
    detail: 'Automatic generation is paused. All manual UV template, imported artwork, and texture preview tools remain fully active.',
    image: 'uv.jpg',
    alt: 'Actual Skytool UV workspace showing manual template tools while automatic livery generation is paused',
    workspaceCaption: 'Manual UV & Livery tools active · Automated generation paused',
    paused: true,
    hotspots: [
      { id: 'liv-manual', index: 1, label: 'Manual Workflow Ready', detail: 'Import your own PNG or DDS artwork and preview it live on 3D panels.', x: 18, y: 54 },
      { id: 'liv-3d', index: 2, label: 'Pixel-Accurate Projection', detail: 'Verify alignment across fenders, doors, and hood seams in real time.', x: 54, y: 51 },
    ],
  },
];

export const FORMAT_MARQUEE_ITEMS = [
  'YFT Models',
  'YTD Dictionaries',
  'CARCOLS.META',
  'CARVARIATIONS.META',
  'VEHICLES.META',
  'HANDLING.META',
  'Clean UV PNG',
  'DDS Textures',
  'OBJ & GLB',
  '4K Studio PNG',
] as const;

export const SIREN_DEMO_PATTERNS: SirenDemoPattern[] = [
  {
    id: 'quad-rapid',
    label: 'Quad Rapid',
    bpm: 660,
    leftMask: 0xAA00AA00,
    rightMask: 0x00AA00AA,
    centerMask: 0x0F0F0F0F,
  },
  {
    id: 'euro-wigwag',
    label: 'Euro Wig-Wag',
    bpm: 520,
    leftMask: 0xFFFF0000,
    rightMask: 0x0000FFFF,
    centerMask: 0xF00FF00F,
  },
  {
    id: 'pursuit-sweep',
    label: 'Pursuit Sweep',
    bpm: 720,
    leftMask: 0xCCC0CCC0,
    rightMask: 0x0CCC0CCC,
    centerMask: 0x33333333,
  },
];

/** Clamps normalized pointer coordinates [-1, 1] into bounded 3D tilt angles & spotlight coordinates. */
export function computeTiltTransform(
  nx: number,
  ny: number,
  maxDeg = 3.5,
): { rotateX: number; rotateY: number; spotX: number; spotY: number } {
  const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
  const safeX = Number.isFinite(nx) ? clamp(nx, -1, 1) : 0;
  const safeY = Number.isFinite(ny) ? clamp(ny, -1, 1) : 0;
  const bound = Number.isFinite(maxDeg) && maxDeg > 0 ? maxDeg : 0;
  return {
    rotateX: Number((-safeY * bound).toFixed(3)),
    rotateY: Number((safeX * bound).toFixed(3)),
    spotX: Number(((safeX + 1) * 50).toFixed(2)),
    spotY: Number(((safeY + 1) * 50).toFixed(2)),
  };
}

/** Computes normalized vertical scroll progress in [0, 1]. */
export function computeScrollProgress(scrollTop: number, scrollHeight: number, clientHeight: number): number {
  const maxScroll = scrollHeight - clientHeight;
  if (!Number.isFinite(scrollTop) || !Number.isFinite(maxScroll) || maxScroll <= 0) return 0;
  return Math.max(0, Math.min(1, scrollTop / maxScroll));
}

/** Evaluates a 32-bit GTA V siren bitmask into boolean states for left, center, and right roof pods. */
export function sampleBeaconLightState(
  pattern: SirenDemoPattern,
  stepIndex: number,
): { left: boolean; center: boolean; right: boolean } {
  const bit = ((Math.floor(stepIndex) % 32) + 32) % 32;
  const shift = 31 - bit;
  return {
    left: ((pattern.leftMask >>> shift) & 1) === 1,
    center: ((pattern.centerMask >>> shift) & 1) === 1,
    right: ((pattern.rightMask >>> shift) & 1) === 1,
  };
}

/** Evaluates a 32-bit GTA V siren bitmask into active LED states for the landing showcase preview bar. */
export function sampleSirenLedFrame(pattern: SirenDemoPattern, stepIndex: number): Array<{ zone: 'left' | 'center' | 'right'; lit: boolean }> {
  const { left, center, right } = sampleBeaconLightState(pattern, stepIndex);
  return [
    { zone: 'left', lit: left },
    { zone: 'left', lit: left },
    { zone: 'left', lit: left },
    { zone: 'center', lit: center },
    { zone: 'center', lit: center },
    { zone: 'right', lit: right },
    { zone: 'right', lit: right },
    { zone: 'right', lit: right },
  ];
}

/** Ease-out cubic interpolation for smooth before/after comparison preset transitions. */
export function interpolateSplit(from: number, to: number, progress: number): number {
  const t = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 1));
  const eased = 1 - Math.pow(1 - t, 3);
  return Math.max(0, Math.min(100, from + (to - from) * eased));
}
