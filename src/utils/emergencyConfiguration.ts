import { validateLightEdits, type EmergencyColorEdit, type EmergencyInspection, type EmergencyLight } from './emergencyLights.ts';
import type { EmergencyPlaybackMode } from './emergencyPlayback.ts';

export interface EmergencyControlEdit { id: string; enabled?: boolean; sequencer?: number; phase?: number; intensity?: number }
export interface EmergencyControls { edits: EmergencyControlEdit[]; bpm?: number }
export const EMPTY_EMERGENCY_CONTROLS: EmergencyControls = { edits: [] };
export const EMERGENCY_PATTERNS = [
  { name: 'Single flash', sequencer: 0x000f000f },
  { name: 'Double flash', sequencer: 0x00050005 },
  { name: 'Triple flash', sequencer: 0x00150015 },
  { name: 'Steady', sequencer: 0xffffffff },
];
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
