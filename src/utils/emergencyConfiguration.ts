import { validateLightEdits, type EmergencyColorEdit, type EmergencyInspection, type EmergencyLight } from './emergencyLights.ts';
import type { EmergencyPlaybackMode } from './emergencyPlayback.ts';

export interface EmergencyControlEdit { id: string; enabled?: boolean; sequencer?: number; phase?: number; intensity?: number }
export interface EmergencyControls { edits: EmergencyControlEdit[]; bpm?: number }
export const EMPTY_EMERGENCY_CONTROLS: EmergencyControls = { edits: [] };
export interface EmergencyPatternDefinition {
  id: string;
  name: string;
  sequencer: number;
  category: 'steady' | 'flash' | 'strobe' | 'sweep';
  description: string;
}

export const EMERGENCY_PATTERNS: EmergencyPatternDefinition[] = [
  { id: 'steady', name: 'Steady', sequencer: 0xffffffff, category: 'steady', description: 'Solid continuous burn (all 32 steps ON)' },
  { id: 'steady-pulse', name: 'Steady + strobe dip', sequencer: 0xffffefff, category: 'steady', description: 'Steady burn with a crisp single-step strobe dip' },
  { id: 'steady-override', name: 'Steady + double pulse', sequencer: 0xfff5fff5, category: 'steady', description: 'Steady burn with rhythmic double flash override' },
  { id: 'steady-brake-alert', name: 'Steady + blackout gap', sequencer: 0xfff0fff0, category: 'steady', description: 'High-contrast daytime steady hold with clean blackout pause' },
  { id: 'cruise-low-pulse', name: 'Cruise marker pulse', sequencer: 0x80018001, category: 'steady', description: 'Low-glare scene / cruise beacon heartbeat' },
  { id: 'single-flash', name: 'Single flash', sequencer: 0x000f000f, category: 'flash', description: 'Classic single-pulse flash cycle' },
  { id: 'double-flash', name: 'Double flash', sequencer: 0x00050005, category: 'flash', description: 'Standard European / patrol double flash' },
  { id: 'eu-r65-double', name: 'EU R65 heavy double', sequencer: 0x00330033, category: 'flash', description: 'Authentic ECE R65 European LED lightbar double flash' },
  { id: 'triple-flash', name: 'Triple flash', sequencer: 0x00150015, category: 'flash', description: 'High-visibility triple burst' },
  { id: 'eu-r65-triple', name: 'EU R65 heavy triple', sequencer: 0x03330333, category: 'flash', description: 'Thick European police roofbar triple pulse' },
  { id: 'sk-cz-police-double', name: 'Asymmetric patrol', sequencer: 0x000d000d, category: 'flash', description: 'Short-long asymmetric European beacon attention cadence' },
  { id: 'wigwag-slow', name: 'Wig-wag slow', sequencer: 0x00ff00ff, category: 'flash', description: 'Long 50% duty cycle halogen / cruise wig-wag' },
  { id: 'wigwag-fast', name: 'Wig-wag fast', sequencer: 0x0f0f0f0f, category: 'flash', description: 'Fast 50% duty alternating flash' },
  { id: 'quad-rapid', name: 'Quad rapid', sequencer: 0x00550055, category: 'strobe', description: 'Fast 4-pulse pursuit strobe' },
  { id: 'euro-strobe', name: 'Euro strobe', sequencer: 0x0a0a0a0a, category: 'strobe', description: 'Crisp high-frequency European strobe' },
  { id: 'whelen-comet', name: 'CometFlash', sequencer: 0x01150115, category: 'strobe', description: 'Authentic rapid triple-hit beacon burst with clean recovery' },
  { id: 'whelen-action', name: 'ActionFlash', sequencer: 0x055f055f, category: 'strobe', description: 'Rapid pursuit strobe burst followed by heavy punch hold' },
  { id: 'code3-hyper', name: 'Hyper pursuit', sequencer: 0x55550055, category: 'strobe', description: 'Aggressive half-cycle hyper strobe with double accent' },
  { id: 'federal-signal-q', name: 'Quad-triple cadence', sequencer: 0x01550055, category: 'strobe', description: 'Alternating 4-hit and 3-hit emergency priority burst' },
  { id: 'california-title13', name: 'Title 13 rapid', sequencer: 0x07070707, category: 'strobe', description: 'Uniform high-punch rapid beacon pulse' },
  { id: 'pulse-burst', name: 'Pulse burst', sequencer: 0x03cf03cf, category: 'strobe', description: 'Long hold followed by rapid burst' },
  { id: 'traffic-chase', name: 'Traffic chase', sequencer: 0x00070007, category: 'sweep', description: 'Narrow 3-step pulse ideal for directional wave sweeps' },
  { id: 'rotator-sweep', name: 'Beacon rotator', sequencer: 0x003f0000, category: 'sweep', description: 'Classic single-sweep rotating mirror beacon per cycle' },
  { id: 'center-out-wave', name: 'Arrow wave bar', sequencer: 0x001f001f, category: 'sweep', description: 'Wide 5-step bar ideal for center-out traffic advisors' },
  { id: 'off', name: 'Off (dark)', sequencer: 0x00000000, category: 'steady', description: 'Keeps slot dark while enabled' },
];

export type EmergencyPresetCategory = 'eu' | 'pursuit' | 'steady' | 'sync';

export type EmergencyPresetId =
  | 'steady-custom'
  | 'steady-burn-all'
  | 'night-cruise-markers'
  | 'full-sync-up-down'
  | 'counter-up-down'
  | 'euro-code3'
  | 'eu-r65-synchro'
  | 'slovak-cz-patrol'
  | 'ambulance-ems-cross'
  | 'us-patrol-wigwag'
  | 'whelen-liberty-code3'
  | 'california-steady-code3'
  | 'pursuit-quad'
  | 'traffic-sweep'
  | 'center-out-advisor';

export interface EmergencyLightPresetDefinition {
  id: EmergencyPresetId;
  name: string;
  badge: string;
  category: EmergencyPresetCategory;
  description: string;
  recommendedMode: EmergencyPlaybackMode;
  bpm: number;
  previewUpper: number;
  previewLower: number;
  supportsCustomPattern?: boolean;
}

export const EMERGENCY_LIGHT_PRESETS: EmergencyLightPresetDefinition[] = [
  {
    id: 'steady-custom',
    name: 'Steady + Pattern Sequence',
    badge: 'Steady',
    category: 'steady',
    description: 'Steady burn on primary roof beacons with your custom flash sequence on converted or lower lights.',
    recommendedMode: 'steady',
    bpm: 540,
    previewUpper: 0xffffffff,
    previewLower: 0x00150015,
    supportsCustomPattern: true,
  },
  {
    id: 'eu-r65-synchro',
    name: 'EU R65 Synchro',
    badge: 'EU R65',
    category: 'eu',
    description: 'Authentic ECE R65 heavy double-flash locked across roof beacons with counter-phased lower grille LEDs.',
    recommendedMode: 'flashing',
    bpm: 540,
    previewUpper: 0x00330033,
    previewLower: 0x33003300,
  },
  {
    id: 'slovak-cz-patrol',
    name: 'SK / CZ Police Patrol',
    badge: 'Patrol',
    category: 'eu',
    description: 'Heavy left/right alternating roofbar triple-flash paired with crisp European grille double-flash.',
    recommendedMode: 'flashing',
    bpm: 580,
    previewUpper: 0x03330333,
    previewLower: 0x05000500,
  },
  {
    id: 'euro-code3',
    name: 'Euro Code 3',
    badge: 'Patrol',
    category: 'eu',
    description: 'Double-flash synchronized roof bar with alternating high-frequency lower grille strobes.',
    recommendedMode: 'flashing',
    bpm: 600,
    previewUpper: 0x00050005,
    previewLower: 0xa0a0a0a0,
  },
  {
    id: 'ambulance-ems-cross',
    name: 'EMS / Fire Cross-Flash',
    badge: 'EMS / Fire',
    category: 'eu',
    description: 'High-visibility diagonal X-cross heavy double-flash ideal for ambulances, fire & rescue rigs.',
    recommendedMode: 'flashing',
    bpm: 500,
    previewUpper: 0x00330033,
    previewLower: 0x33003300,
  },
  {
    id: 'whelen-liberty-code3',
    name: 'Whelen Liberty Code 3',
    badge: 'Code 3',
    category: 'pursuit',
    description: 'Symmetrical mirror CometFlash roof lightbar combined with heavy ActionFlash grille & bumper modules.',
    recommendedMode: 'flashing',
    bpm: 660,
    previewUpper: 0x01150115,
    previewLower: 0x5f055f05,
  },
  {
    id: 'california-steady-code3',
    name: 'California Steady + Code 3',
    badge: 'Steady+3',
    category: 'pursuit',
    description: 'Locks primary forward beacon in solid steady burn while remaining beacons run rapid pursuit strobes.',
    recommendedMode: 'flashing',
    bpm: 620,
    previewUpper: 0xffffffff,
    previewLower: 0x07070707,
  },
  {
    id: 'us-patrol-wigwag',
    name: 'US Patrol Wig-Wag',
    badge: 'Patrol',
    category: 'pursuit',
    description: 'Left/right alternating triple-flash lightbar paired with counter-phased lower grille LEDs.',
    recommendedMode: 'flashing',
    bpm: 540,
    previewUpper: 0x00150015,
    previewLower: 0x15001500,
  },
  {
    id: 'pursuit-quad',
    name: 'Pursuit Rapid Quad',
    badge: 'Pursuit',
    category: 'pursuit',
    description: 'High-tempo 780 BPM quad-flash strobe across all zones with staggered center-out offset.',
    recommendedMode: 'flashing',
    bpm: 780,
    previewUpper: 0x00550055,
    previewLower: 0x55005500,
  },
  {
    id: 'steady-burn-all',
    name: 'Full Steady Burn',
    badge: 'Steady',
    category: 'steady',
    description: 'Solid steady burn (0xFFFFFFFF) across all roof and lower sirens for cruise / scene visibility.',
    recommendedMode: 'steady',
    bpm: 480,
    previewUpper: 0xffffffff,
    previewLower: 0xffffffff,
  },
  {
    id: 'night-cruise-markers',
    name: 'Night Cruise / Scene',
    badge: 'Cruise',
    category: 'steady',
    description: 'Calm steady roof markers with soft periodic heartbeat pulse on lower grille & rear lights.',
    recommendedMode: 'flashing',
    bpm: 300,
    previewUpper: 0xffffefff,
    previewLower: 0x80018001,
  },
  {
    id: 'full-sync-up-down',
    name: 'Full Sync (Up = Down)',
    badge: 'Sync',
    category: 'sync',
    description: 'Locks upper roof lightbar and lower grille/bumper lights to the exact same sequence and phase.',
    recommendedMode: 'flashing',
    bpm: 600,
    previewUpper: 0x00050005,
    previewLower: 0x00050005,
    supportsCustomPattern: true,
  },
  {
    id: 'counter-up-down',
    name: 'Up / Down Counter-Flash',
    badge: 'Sync',
    category: 'sync',
    description: 'Upper roof sirens and lower grille/bumper sirens alternate in exact half-cycle opposition.',
    recommendedMode: 'flashing',
    bpm: 600,
    previewUpper: 0x00050005,
    previewLower: 0x05000500,
    supportsCustomPattern: true,
  },
  {
    id: 'center-out-advisor',
    name: 'Center-Out Traffic Advisor',
    badge: 'Advisor',
    category: 'sync',
    description: 'Symmetrical center-to-outer sweeping arrow wave for highway traffic diversion & scene safety.',
    recommendedMode: 'flashing',
    bpm: 460,
    previewUpper: 0x001f001f,
    previewLower: 0x1f001f00,
  },
  {
    id: 'traffic-sweep',
    name: 'Directional Wave Sweep',
    badge: 'Sweep',
    category: 'sync',
    description: 'Sequential chase sweep across every siren slot for traffic direction and scene control.',
    recommendedMode: 'flashing',
    bpm: 480,
    previewUpper: 0x00070007,
    previewLower: 0x07000700,
  },
];

export type EmergencySyncMode =
  | 'together'
  | 'copy-upper-to-lower'
  | 'copy-lower-to-upper'
  | 'alternate-upper-lower'
  | 'alternate-odd-even'
  | 'mirror-left-right'
  | 'center-out'
  | 'cross-diagonal'
  | 'wave-sweep'
  | 'invert-phase';

export const GLOBAL_SPEED_MIN_BPM = 30;
export const GLOBAL_SPEED_MAX_BPM = 1200;
export const GLOBAL_SPEED_DEFAULT_BPM = 480;

export function clampGlobalAnimationSpeed(bpm: number): number {
  if (!Number.isFinite(bpm)) return GLOBAL_SPEED_DEFAULT_BPM;
  return Math.max(GLOBAL_SPEED_MIN_BPM, Math.min(GLOBAL_SPEED_MAX_BPM, Math.round(bpm)));
}

export interface SynchronizedPresetsResult {
  controls: EmergencyControls;
  playbackMode: EmergencyPlaybackMode;
  bpm: number;
  assignments: Array<{ presetId: EmergencyPresetId; sirenIds: string[] }>;
  summary: string;
}

export interface EmergencyPresetApplyOptions {
  /** Pattern sequencer for primary / roof sirens in customizable presets. */
  upperSequencer?: number;
  /** Pattern sequencer for newly converted / lower sirens in Steady + Pattern mode. */
  lowerSequencer?: number;
  /** Target subset for the custom pattern in Steady + Pattern mode. */
  customTarget?: 'converted' | 'lower' | 'selected' | 'all';
  /** Currently selected light IDs. */
  selectedIds?: string[];
  /** Recently converted siren indices (1..20) from ELS -> Non-ELS. */
  convertedSirens?: number[];
  /** Optional explicit BPM override. */
  bpm?: number;
}

export function resolveLightTier(light: EmergencyLight, allSirens: EmergencyLight[]): 'upper' | 'lower' {
  if (light.tier === 'upper' || light.tier === 'lower') return light.tier;
  if (light.zone === 'Roof') return 'upper';
  if (light.zone) return 'lower';
  const sorted = [...allSirens].sort((a, b) => (a.sirenIndex ?? 99) - (b.sirenIndex ?? 99));
  if (sorted.length <= 1) return 'upper';
  const pos = sorted.findIndex(s => s.id === light.id);
  return pos >= 0 && pos < Math.ceil(sorted.length / 2) ? 'upper' : 'lower';
}

export function describeEmergencyPattern(sequencer: number): string {
  const unsigned = sequencer >>> 0;
  const exact = EMERGENCY_PATTERNS.find(p => (p.sequencer >>> 0) === unsigned);
  if (exact) return exact.name;
  if (unsigned === 0) return 'Off';
  // Check rotated match so phased presets still report their base pattern name.
  for (let shift = 1; shift < 32; shift++) {
    const rotated = phaseEmergencySequence(unsigned, shift);
    const match = EMERGENCY_PATTERNS.find(p => p.sequencer !== 0 && p.sequencer !== 0xffffffff && (p.sequencer >>> 0) === rotated);
    if (match) return `${match.name} (+${(32 - shift) & 31})`;
  }
  return 'Custom';
}

const mergeControlEdits = (controls: EmergencyControls, updates: Map<string, Partial<EmergencyControlEdit>>, bpm?: number): EmergencyControls => {
  const byId = new Map<string, EmergencyControlEdit>();
  for (const existing of controls.edits) byId.set(existing.id, { ...existing });
  for (const [id, patch] of updates) {
    byId.set(id, { ...byId.get(id), id, ...patch });
  }
  return {
    edits: [...byId.values()],
    bpm: bpm !== undefined ? bpm : controls.bpm,
  };
};

export function applyEmergencyLightPreset(
  presetId: EmergencyPresetId,
  lights: EmergencyLight[],
  controls: EmergencyControls,
  options: EmergencyPresetApplyOptions = {}
): { controls: EmergencyControls; playbackMode: EmergencyPlaybackMode; summary: string } {
  const editableSirens = lights
    .filter(l => l.kind === 'siren' && l.configuration?.editable)
    .sort((a, b) => (a.sirenIndex ?? 99) - (b.sirenIndex ?? 99));
  if (!editableSirens.length) {
    return { controls, playbackMode: 'flashing', summary: 'No editable sirens available.' };
  }
  const preset = EMERGENCY_LIGHT_PRESETS.find(p => p.id === presetId) || EMERGENCY_LIGHT_PRESETS[0];
  const updates = new Map<string, Partial<EmergencyControlEdit>>();
  const upperList = editableSirens.filter(l => resolveLightTier(l, editableSirens) === 'upper');
  const lowerList = editableSirens.filter(l => resolveLightTier(l, editableSirens) === 'lower');
  const convertedSet = new Set(options.convertedSirens || []);
  const selectedSet = new Set(options.selectedIds || []);

  if (presetId === 'steady-burn-all') {
    for (const siren of editableSirens) {
      updates.set(siren.id, { enabled: true, sequencer: 0xffffffff, phase: 0 });
    }
    return {
      controls: mergeControlEdits(controls, updates, options.bpm ?? preset.bpm),
      playbackMode: 'steady',
      summary: `Applied Full Steady Burn to all ${editableSirens.length} sirens.`,
    };
  }

  if (presetId === 'steady-custom') {
    const baseSteady = options.upperSequencer ?? 0xffffffff;
    const targetSeq = options.lowerSequencer ?? 0x00150015;
    const modeTarget = options.customTarget || (convertedSet.size > 0 ? 'converted' : lowerList.length > 0 ? 'lower' : 'all');
    let sequencedCount = 0;
    for (let i = 0; i < editableSirens.length; i++) {
      const siren = editableSirens[i];
      const isConverted = siren.sirenIndex !== undefined && convertedSet.has(siren.sirenIndex);
      const isLower = resolveLightTier(siren, editableSirens) === 'lower';
      const isSelected = selectedSet.has(siren.id);
      const useCustomSeq =
        modeTarget === 'all'
        || (modeTarget === 'converted' && (convertedSet.size > 0 ? isConverted : isLower))
        || (modeTarget === 'lower' && isLower)
        || (modeTarget === 'selected' && isSelected);
      if (useCustomSeq) {
        sequencedCount++;
        updates.set(siren.id, { enabled: true, sequencer: targetSeq >>> 0, phase: 0 });
      } else {
        updates.set(siren.id, { enabled: true, sequencer: baseSteady >>> 0, phase: 0 });
      }
    }
    // If every siren uses Steady (0xffffffff), activate 'steady' preview mode; if custom flashing patterns were assigned,
    // use 'flashing' mode so steady-burn sirens stay solid ON (0xffffffff) while sequenced sirens flash visibly!
    const allSolid = editableSirens.every(s => (updates.get(s.id)?.sequencer ?? 0xffffffff) === 0xffffffff);
    return {
      controls: mergeControlEdits(controls, updates, options.bpm ?? preset.bpm),
      playbackMode: allSolid ? 'steady' : 'flashing',
      summary: allSolid
        ? `Steady mode active on all ${editableSirens.length} sirens.`
        : `Steady burn + ${describeEmergencyPattern(targetSeq)} applied (${sequencedCount} sequenced, ${editableSirens.length - sequencedCount} steady).`,
    };
  }

  if (presetId === 'full-sync-up-down') {
    const seq = (options.upperSequencer ?? 0x00050005) >>> 0;
    for (const siren of editableSirens) {
      updates.set(siren.id, { enabled: true, sequencer: seq, phase: 0 });
    }
    return {
      controls: mergeControlEdits(controls, updates, options.bpm ?? preset.bpm),
      playbackMode: seq === 0xffffffff ? 'steady' : 'flashing',
      summary: `Synced all ${upperList.length} upper + ${lowerList.length} lower sirens together (${describeEmergencyPattern(seq)}).`,
    };
  }

  if (presetId === 'counter-up-down') {
    const seq = (options.upperSequencer ?? 0x00050005) >>> 0;
    for (const siren of editableSirens) {
      const tier = resolveLightTier(siren, editableSirens);
      updates.set(siren.id, { enabled: true, sequencer: seq, phase: tier === 'lower' ? 8 : 0 });
    }
    return {
      controls: mergeControlEdits(controls, updates, options.bpm ?? preset.bpm),
      playbackMode: 'flashing',
      summary: `Up/Down counter-flash active (${upperList.length} upper @ 0, ${lowerList.length} lower @ +8).`,
    };
  }

  if (presetId === 'euro-code3') {
    editableSirens.forEach((siren, idx) => {
      const tier = resolveLightTier(siren, editableSirens);
      const seq = tier === 'upper' ? 0x00050005 : 0x0a0a0a0a;
      const phase = tier === 'upper' ? (idx % 2 === 0 ? 0 : 8) : 4;
      updates.set(siren.id, { enabled: true, sequencer: seq, phase });
    });
    return {
      controls: mergeControlEdits(controls, updates, options.bpm ?? preset.bpm),
      playbackMode: 'flashing',
      summary: `Applied Euro Code 3 preset across ${editableSirens.length} sirens.`,
    };
  }

  if (presetId === 'eu-r65-synchro') {
    editableSirens.forEach((siren) => {
      const tier = resolveLightTier(siren, editableSirens);
      updates.set(siren.id, {
        enabled: true,
        sequencer: 0x00330033,
        phase: tier === 'upper' ? 0 : 8,
      });
    });
    return {
      controls: mergeControlEdits(controls, updates, options.bpm ?? preset.bpm),
      playbackMode: 'flashing',
      summary: `Applied EU R65 Synchro heavy double-flash across ${editableSirens.length} sirens.`,
    };
  }

  if (presetId === 'slovak-cz-patrol') {
    editableSirens.forEach((siren, idx) => {
      const tier = resolveLightTier(siren, editableSirens);
      const isLeftHalf = idx < Math.ceil(Math.max(1, upperList.length) / 2);
      const seq = tier === 'upper' ? 0x03330333 : 0x00050005;
      const phase = tier === 'upper' ? (isLeftHalf ? 0 : 8) : (idx % 2 === 0 ? 4 : 12);
      updates.set(siren.id, { enabled: true, sequencer: seq, phase });
    });
    return {
      controls: mergeControlEdits(controls, updates, options.bpm ?? preset.bpm),
      playbackMode: 'flashing',
      summary: `Applied SK / CZ Police Patrol preset across ${editableSirens.length} sirens.`,
    };
  }

  if (presetId === 'ambulance-ems-cross') {
    editableSirens.forEach((siren, idx) => {
      const tier = resolveLightTier(siren, editableSirens);
      const isEven = (idx % 2) === 0;
      const crossPhase = (tier === 'upper' ? isEven : !isEven) ? 0 : 8;
      updates.set(siren.id, { enabled: true, sequencer: 0x00330033, phase: crossPhase });
    });
    return {
      controls: mergeControlEdits(controls, updates, options.bpm ?? preset.bpm),
      playbackMode: 'flashing',
      summary: `Applied EMS / Fire Cross-Flash preset across ${editableSirens.length} sirens.`,
    };
  }

  if (presetId === 'whelen-liberty-code3') {
    const upperCount = Math.max(1, upperList.length);
    let upperIdx = 0;
    let lowerIdx = 0;
    editableSirens.forEach((siren) => {
      const tier = resolveLightTier(siren, editableSirens);
      if (tier === 'upper') {
        const distFromOuter = Math.min(upperIdx, upperCount - 1 - upperIdx);
        updates.set(siren.id, { enabled: true, sequencer: 0x01150115, phase: (distFromOuter * 4) & 31 });
        upperIdx++;
      } else {
        updates.set(siren.id, { enabled: true, sequencer: 0x055f055f, phase: (lowerIdx % 2) ? 8 : 0 });
        lowerIdx++;
      }
    });
    return {
      controls: mergeControlEdits(controls, updates, options.bpm ?? preset.bpm),
      playbackMode: 'flashing',
      summary: `Applied Whelen Liberty Code 3 preset across ${editableSirens.length} sirens.`,
    };
  }

  if (presetId === 'california-steady-code3') {
    const steadyAnchorId = upperList[0]?.id ?? editableSirens[0].id;
    editableSirens.forEach((siren, idx) => {
      if (siren.id === steadyAnchorId) {
        updates.set(siren.id, { enabled: true, sequencer: 0xffffffff, phase: 0 });
      } else {
        const tier = resolveLightTier(siren, editableSirens);
        const seq = tier === 'upper' ? 0x07070707 : 0x01150115;
        updates.set(siren.id, { enabled: true, sequencer: seq, phase: (idx % 2) ? 8 : 0 });
      }
    });
    return {
      controls: mergeControlEdits(controls, updates, options.bpm ?? preset.bpm),
      playbackMode: 'flashing',
      summary: `Applied California Steady + Code 3 (1 steady anchor + ${Math.max(0, editableSirens.length - 1)} flashing).`,
    };
  }

  if (presetId === 'night-cruise-markers') {
    editableSirens.forEach((siren, idx) => {
      const tier = resolveLightTier(siren, editableSirens);
      if (tier === 'upper') {
        updates.set(siren.id, { enabled: true, sequencer: 0xffffefff, phase: 0 });
      } else {
        updates.set(siren.id, { enabled: true, sequencer: 0x80018001, phase: (idx * 4) & 31 });
      }
    });
    return {
      controls: mergeControlEdits(controls, updates, options.bpm ?? preset.bpm),
      playbackMode: 'flashing',
      summary: `Applied Night Cruise / Scene markers across ${editableSirens.length} sirens (${options.bpm ?? preset.bpm} BPM).`,
    };
  }

  if (presetId === 'center-out-advisor') {
    const center = (editableSirens.length - 1) / 2;
    const step = Math.max(2, Math.floor(16 / Math.max(1, Math.ceil(editableSirens.length / 2))));
    editableSirens.forEach((siren, idx) => {
      const dist = Math.floor(Math.abs(idx - center));
      updates.set(siren.id, { enabled: true, sequencer: 0x001f001f, phase: (dist * step) & 31 });
    });
    return {
      controls: mergeControlEdits(controls, updates, options.bpm ?? preset.bpm),
      playbackMode: 'flashing',
      summary: `Applied Center-Out Traffic Advisor across ${editableSirens.length} sirens.`,
    };
  }

  if (presetId === 'us-patrol-wigwag') {
    editableSirens.forEach((siren, idx) => {
      const tier = resolveLightTier(siren, editableSirens);
      const phase = tier === 'lower' ? 8 : (idx < Math.ceil(upperList.length / 2) ? 0 : 8);
      updates.set(siren.id, { enabled: true, sequencer: 0x00150015, phase });
    });
    return {
      controls: mergeControlEdits(controls, updates, options.bpm ?? preset.bpm),
      playbackMode: 'flashing',
      summary: `Applied US Patrol Wig-Wag preset across ${editableSirens.length} sirens.`,
    };
  }

  if (presetId === 'pursuit-quad') {
    const half = Math.max(1, Math.floor(editableSirens.length / 2));
    editableSirens.forEach((siren, idx) => {
      const dist = Math.abs(idx - half);
      updates.set(siren.id, { enabled: true, sequencer: 0x00550055, phase: (dist * 3) & 31 });
    });
    return {
      controls: mergeControlEdits(controls, updates, options.bpm ?? preset.bpm),
      playbackMode: 'flashing',
      summary: `Applied Pursuit Rapid Quad preset (${options.bpm ?? preset.bpm} BPM).`,
    };
  }

  // traffic-sweep
  const step = Math.max(1, Math.floor(32 / Math.max(1, editableSirens.length)));
  editableSirens.forEach((siren, idx) => {
    updates.set(siren.id, { enabled: true, sequencer: 0x00070007, phase: (idx * step) & 31 });
  });
  return {
    controls: mergeControlEdits(controls, updates, options.bpm ?? preset.bpm),
    playbackMode: 'flashing',
    summary: `Applied Directional Wave Sweep across ${editableSirens.length} sirens.`,
  };
}

/**
 * Synchronize the flashing frequency (BPM) of one or more selected light presets simultaneously.
 * When multiple presets are selected, sirens are partitioned cleanly across the selected presets
 * (upper/roof vs lower/grille for 2-preset pairs, or balanced contiguous groups for 3+ presets)
 * and every siren is locked to the exact same shared global BPM.
 */
export function synchronizePresetsSpeed(
  presetIds: EmergencyPresetId[],
  lights: EmergencyLight[],
  controls: EmergencyControls,
  globalBpm: number,
  options: EmergencyPresetApplyOptions = {}
): SynchronizedPresetsResult {
  const bpm = clampGlobalAnimationSpeed(globalBpm);
  const editableSirens = lights
    .filter(l => l.kind === 'siren' && l.configuration?.editable)
    .sort((a, b) => (a.sirenIndex ?? 99) - (b.sirenIndex ?? 99));
  const uniquePresets = [...new Set(presetIds)];

  if (!editableSirens.length) {
    return {
      controls,
      playbackMode: 'flashing',
      bpm,
      assignments: [],
      summary: 'No editable sirens available.',
    };
  }

  if (uniquePresets.length === 0) {
    const nextControls: EmergencyControls = { ...controls, bpm };
    const allSolid = editableSirens.every(s => {
      const eff = effectiveEmergencyPlayback(s, nextControls);
      return eff !== undefined && (eff.sequencer >>> 0) === 0xffffffff;
    });
    return {
      controls: nextControls,
      playbackMode: allSolid ? 'steady' : 'flashing',
      bpm,
      assignments: [],
      summary: `Global animation speed set to ${bpm} BPM across ${editableSirens.length} siren(s).`,
    };
  }

  if (uniquePresets.length === 1) {
    const applied = applyEmergencyLightPreset(uniquePresets[0], lights, controls, { ...options, bpm });
    const presetName = EMERGENCY_LIGHT_PRESETS.find(p => p.id === uniquePresets[0])?.name || uniquePresets[0];
    return {
      controls: applied.controls,
      playbackMode: applied.playbackMode,
      bpm,
      assignments: [{ presetId: uniquePresets[0], sirenIds: editableSirens.map(s => s.id) }],
      summary: `${presetName} synced @ ${bpm} BPM.`,
    };
  }

  const upperList = editableSirens.filter(l => resolveLightTier(l, editableSirens) === 'upper');
  const lowerList = editableSirens.filter(l => resolveLightTier(l, editableSirens) === 'lower');
  const buckets: EmergencyLight[][] = uniquePresets.map(() => []);

  if (uniquePresets.length === 2 && upperList.length > 0 && lowerList.length > 0) {
    buckets[0] = upperList;
    buckets[1] = lowerList;
  } else {
    editableSirens.forEach((siren, idx) => {
      const bucketIdx = editableSirens.length >= uniquePresets.length
        ? Math.min(uniquePresets.length - 1, Math.floor((idx * uniquePresets.length) / editableSirens.length))
        : idx % uniquePresets.length;
      buckets[bucketIdx].push(siren);
    });
  }

  const updates = new Map<string, Partial<EmergencyControlEdit>>();
  const assignments: Array<{ presetId: EmergencyPresetId; sirenIds: string[] }> = [];

  uniquePresets.forEach((presetId, idx) => {
    const bucketSirens = buckets[idx];
    assignments.push({ presetId, sirenIds: bucketSirens.map(s => s.id) });
    if (!bucketSirens.length) return;
    const presetResult = applyEmergencyLightPreset(presetId, lights, EMPTY_EMERGENCY_CONTROLS, { ...options, bpm });
    const editsById = new Map(presetResult.controls.edits.map(e => [e.id, e]));
    for (const siren of bucketSirens) {
      const edit = editsById.get(siren.id);
      if (edit) {
        const { id: _id, ...patch } = edit;
        updates.set(siren.id, patch);
      }
    }
  });

  const nextControls = mergeControlEdits(controls, updates, bpm);
  const allSolid = editableSirens.every(s => (updates.get(s.id)?.sequencer ?? 0xffffffff) === 0xffffffff);
  const names = uniquePresets.map(id => EMERGENCY_LIGHT_PRESETS.find(p => p.id === id)?.name || id);

  return {
    controls: nextControls,
    playbackMode: allSolid ? 'steady' : 'flashing',
    bpm,
    assignments,
    summary: `Synced ${uniquePresets.length} presets (${names.join(' + ')}) @ ${bpm} BPM.`,
  };
}

export function applyEmergencySyncMode(
  mode: EmergencySyncMode,
  lights: EmergencyLight[],
  controls: EmergencyControls,
  selectedIds: string[] = []
): { controls: EmergencyControls; summary: string } {
  const editableSirens = lights
    .filter(l => l.kind === 'siren' && l.configuration?.editable)
    .sort((a, b) => (a.sirenIndex ?? 99) - (b.sirenIndex ?? 99));
  if (!editableSirens.length) return { controls, summary: 'No editable sirens to sync.' };

  const currentSeq = (light: EmergencyLight) => {
    const edit = controls.edits.find(e => e.id === light.id);
    return (edit?.sequencer ?? light.playback?.sequencer ?? 0x00050005) >>> 0;
  };
  const currentPhase = (light: EmergencyLight) => controls.edits.find(e => e.id === light.id)?.phase ?? 0;

  const selectedSirens = editableSirens.filter(l => selectedIds.includes(l.id));
  const scope = selectedSirens.length > 0 ? selectedSirens : editableSirens;
  const upperSirens = editableSirens.filter(l => resolveLightTier(l, editableSirens) === 'upper');
  const lowerSirens = editableSirens.filter(l => resolveLightTier(l, editableSirens) === 'lower');
  const updates = new Map<string, Partial<EmergencyControlEdit>>();

  if (mode === 'together') {
    const ref = scope[0];
    const seq = currentSeq(ref);
    const phase = currentPhase(ref);
    for (const s of scope) updates.set(s.id, { enabled: true, sequencer: seq, phase });
    return { controls: mergeControlEdits(controls, updates), summary: `Synced ${scope.length} siren(s) completely together.` };
  }

  if (mode === 'copy-upper-to-lower') {
    const source = upperSirens[0] || editableSirens[0];
    const seq = currentSeq(source);
    const phase = currentPhase(source);
    const targets = lowerSirens.length ? lowerSirens : editableSirens;
    for (const s of [...upperSirens, ...targets]) {
      updates.set(s.id, { enabled: true, sequencer: seq, phase });
    }
    return {
      controls: mergeControlEdits(controls, updates),
      summary: `Synced upper → lower: all ${editableSirens.length} sirens now match ${source.label} (${describeEmergencyPattern(seq)}).`,
    };
  }

  if (mode === 'copy-lower-to-upper') {
    const source = lowerSirens[0] || editableSirens[editableSirens.length - 1];
    const seq = currentSeq(source);
    const phase = currentPhase(source);
    for (const s of editableSirens) {
      updates.set(s.id, { enabled: true, sequencer: seq, phase });
    }
    return {
      controls: mergeControlEdits(controls, updates),
      summary: `Synced lower → upper: all ${editableSirens.length} sirens now match ${source.label} (${describeEmergencyPattern(seq)}).`,
    };
  }

  if (mode === 'alternate-upper-lower') {
    const source = upperSirens[0] || editableSirens[0];
    const seq = currentSeq(source);
    const basePhase = currentPhase(source);
    for (const s of editableSirens) {
      const tier = resolveLightTier(s, editableSirens);
      updates.set(s.id, { enabled: true, sequencer: seq, phase: tier === 'lower' ? (basePhase + 8) & 31 : basePhase });
    }
    return {
      controls: mergeControlEdits(controls, updates),
      summary: `Upper and lower sirens set to exact counter-phase alternation.`,
    };
  }

  if (mode === 'alternate-odd-even') {
    const ref = scope[0];
    const seq = currentSeq(ref);
    for (const s of scope) {
      const odd = ((s.sirenIndex ?? 1) % 2) === 1;
      updates.set(s.id, { enabled: true, sequencer: seq, phase: odd ? 0 : 8 });
    }
    return { controls: mergeControlEdits(controls, updates), summary: `Alternated odd/even phase across ${scope.length} siren(s).` };
  }

  if (mode === 'mirror-left-right') {
    const ref = scope[0];
    const seq = currentSeq(ref);
    const n = scope.length;
    scope.forEach((s, idx) => {
      const distFromOuter = Math.min(idx, n - 1 - idx);
      updates.set(s.id, { enabled: true, sequencer: seq, phase: (distFromOuter * 4) & 31 });
    });
    return { controls: mergeControlEdits(controls, updates), summary: `Mirrored symmetrical left ↔ right pattern across ${scope.length} siren(s).` };
  }

  if (mode === 'center-out') {
    const ref = scope[0];
    const seq = currentSeq(ref);
    const center = (scope.length - 1) / 2;
    const step = Math.max(2, Math.floor(16 / Math.max(1, Math.ceil(scope.length / 2))));
    scope.forEach((s, idx) => {
      const dist = Math.floor(Math.abs(idx - center));
      updates.set(s.id, { enabled: true, sequencer: seq, phase: (dist * step) & 31 });
    });
    return { controls: mergeControlEdits(controls, updates), summary: `Applied center-out symmetrical wave across ${scope.length} siren(s).` };
  }

  if (mode === 'cross-diagonal') {
    const ref = upperSirens[0] || editableSirens[0];
    const seq = currentSeq(ref);
    const basePhase = currentPhase(ref);
    editableSirens.forEach((s, idx) => {
      const tier = resolveLightTier(s, editableSirens);
      const isEven = (idx % 2) === 0;
      const offset = (tier === 'upper' ? isEven : !isEven) ? 0 : 8;
      updates.set(s.id, { enabled: true, sequencer: seq, phase: (basePhase + offset) & 31 });
    });
    return { controls: mergeControlEdits(controls, updates), summary: `Applied X-Cross diagonal alternation across ${editableSirens.length} siren(s).` };
  }

  if (mode === 'wave-sweep') {
    const ref = scope[0];
    const seq = currentSeq(ref);
    const step = Math.max(1, Math.floor(32 / Math.max(1, scope.length)));
    scope.forEach((s, idx) => {
      updates.set(s.id, { enabled: true, sequencer: seq, phase: (idx * step) & 31 });
    });
    return { controls: mergeControlEdits(controls, updates), summary: `Applied wave sweep phase across ${scope.length} siren(s).` };
  }

  // invert-phase
  for (const s of scope) {
    updates.set(s.id, { enabled: true, sequencer: currentSeq(s), phase: (currentPhase(s) + 16) & 31 });
  }
  return { controls: mergeControlEdits(controls, updates), summary: `Inverted phase (+16 steps) on ${scope.length} siren(s).` };
}

const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const uint = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 0xffffffff;

export function validateEmergencyControls(value: unknown): asserts value is EmergencyControls {
  if (!record(value) || Object.keys(value).some(key => !['edits', 'bpm'].includes(key)) || !Array.isArray(value.edits) || value.edits.length > 512
    || (value.bpm !== undefined && (!Number.isInteger(value.bpm) || Number(value.bpm) < 30 || Number(value.bpm) > 1200))) throw new Error('Invalid lighting controls or tempo (30–1200 BPM).');
  const ids = new Set<string>();
  for (const edit of value.edits) {
    if (!record(edit) || typeof edit.id !== 'string' || !edit.id || edit.id.length > 256 || ids.has(edit.id)
      || Object.keys(edit).some(key => !['id', 'enabled', 'sequencer', 'phase', 'intensity'].includes(key))
      || !['enabled', 'sequencer', 'phase', 'intensity'].some(key => edit[key] !== undefined)
      || (edit.enabled !== undefined && typeof edit.enabled !== 'boolean')
      || (edit.sequencer !== undefined && !uint(edit.sequencer))
      || (edit.phase !== undefined && (!uint(edit.phase) || edit.phase > 31))
      || (edit.intensity !== undefined && (typeof edit.intensity !== 'number' || !Number.isFinite(edit.intensity) || edit.intensity < 0 || edit.intensity > 8))) throw new Error('Invalid or duplicate light control edit.');
    ids.add(edit.id);
  }
}

/** Delay an LSB-first studio sequence by whole steps; encode phase into the native mask. */
export function phaseEmergencySequence(sequence: number, phase: number): number {
  const bits = phase & 31;
  return bits ? ((sequence << bits) | (sequence >>> (32 - bits))) >>> 0 : sequence >>> 0;
}

/** Reverse all 32 steps of a flash mask (useful for directional left/right mirrors). */
export function mirrorEmergencySequence(sequence: number): number {
  let out = 0;
  for (let bit = 0; bit < 32; bit++) {
    if ((sequence >>> bit) & 1) out |= 1 << (31 - bit);
  }
  return out >>> 0;
}

/** Compress a 32-step flash mask into two rapid 16-step halves (2x pattern density). */
export function doubleSpeedEmergencySequence(sequence: number): number {
  let half = 0;
  for (let i = 0; i < 16; i++) {
    const bitA = (sequence >>> (i * 2)) & 1;
    const bitB = (sequence >>> (i * 2 + 1)) & 1;
    if (bitA || bitB) half |= 1 << i;
  }
  return ((half & 0xffff) | ((half & 0xffff) << 16)) >>> 0;
}

export function effectiveEmergencyPlayback(light: EmergencyLight, controls: EmergencyControls) {
  const original = light.playback;
  if (!original) return undefined;
  const edit = controls.edits.find(entry => entry.id === light.id);
  return { ...original, bpm: controls.bpm ?? original.bpm,
    sequencer: edit?.enabled === false ? 0 : phaseEmergencySequence(edit?.sequencer ?? original.sequencer, edit?.phase ?? 0),
    multiples: edit?.sequencer !== undefined ? 1 : original.multiples,
    flash: edit?.enabled === false || edit?.sequencer !== undefined ? true : original.flash,
    intensity: edit?.enabled === false ? 0 : edit?.intensity ?? original.intensity };
}

export function assertEmergencyControlBindings(controls: EmergencyControls, lights: EmergencyLight[], acknowledgeShared: boolean): void {
  validateEmergencyControls(controls);
  for (const edit of controls.edits) {
    const light = lights.find(light => light.id === edit.id);
    if (!light?.configuration?.editable) throw new Error(light?.configuration?.reason || 'Unknown or unsupported original siren controls. Import original carcols and carvariations META.');
    if (light.shared && !acknowledgeShared) throw new Error('Acknowledge all shared siren-setting users before editing.');
  }
  if (controls.bpm !== undefined) {
    const sirens = lights.filter(light => light.kind === 'siren');
    if (!sirens.length || sirens.some(light => !light.configuration?.editable)) throw new Error('Tempo requires a complete supported original siren setting; rotators and unsynchronized or incomplete entries are unsupported.');
    if (sirens.some(light => light.shared) && !acknowledgeShared) throw new Error('Acknowledge all shared siren-setting users before changing setting tempo.');
  }
}

export interface EmergencySavedConfiguration {
  kind: 'skytool-emergency-lights'; version: 1; assetFingerprint: string;
  colors: EmergencyColorEdit[]; controls: EmergencyControls; matchShade: boolean;
  preview: { mode: EmergencyPlaybackMode; strength: number };
}

/** Validate fully before the caller changes any live state. Never persist shared-user consent. */
export function readEmergencyConfiguration(text: string, inspection: EmergencyInspection): EmergencySavedConfiguration {
  if (text.length > 256 * 1024) throw new Error('Lighting configuration exceeds 256 KiB.');
  const value = JSON.parse(text);
  if (!record(value) || Object.keys(value).some(key => !['kind', 'version', 'assetFingerprint', 'colors', 'controls', 'matchShade', 'preview'].includes(key))
    || value.kind !== 'skytool-emergency-lights' || value.version !== 1 || value.assetFingerprint !== inspection.assetFingerprint
    || typeof value.matchShade !== 'boolean' || !record(value.preview)
    || Object.keys(value.preview).some(key => !['mode', 'strength'].includes(key)) || !['flashing', 'steady'].includes(String(value.preview.mode))
    || typeof value.preview.strength !== 'number' || !Number.isFinite(value.preview.strength) || value.preview.strength < .5 || value.preview.strength > 6) throw new Error('Invalid lighting configuration or different original assets. Reimport the exact original files before loading.');
  validateLightEdits(value.colors);
  if (value.colors.some(edit => Object.keys(edit).some(key => !['id', 'color'].includes(key)) || !inspection.lights.some(light => light.id === edit.id && light.editable))) throw new Error('Unknown or unsupported saved light color.');
  validateEmergencyControls(value.controls);
  assertEmergencyControlBindings(value.controls, inspection.lights, true);
  return value as unknown as EmergencySavedConfiguration;
}
