import { isEmergencyBone, type EmergencyLight } from './emergencyLights.ts';
import { effectiveEmergencyPlayback, EMPTY_EMERGENCY_CONTROLS, type EmergencyControls } from './emergencyConfiguration.ts';

export type EmergencyPlaybackMode = 'flashing' | 'steady';

export function emergencyPlaybackLights(lights: EmergencyLight[]): EmergencyLight[] {
  return lights.filter(light => light.confirmed && light.kind !== 'texture' && light.partIds?.length
    && (light.kind !== 'unsupported' || light.boneNames.length > 0 && light.boneNames.every(isEmergencyBone)));
}

export function hasEmergencySequence(light: EmergencyLight): boolean {
  const p = light.playback;
  return !!p && Number.isInteger(p.sequencer) && p.sequencer >= 0 && p.sequencer <= 0xffffffff
    && Number.isFinite(p.bpm) && p.bpm > 0 && p.bpm <= 10000 && Number.isInteger(p.multiples) && p.multiples > 0 && p.multiples <= 255;
}

/** Studio clock: LSB first, one sequence bit per beat × multiples. Not a GTA/ELS emulator. */
export function emergencyFlashLevel(light: EmergencyLight, elapsed: number, mode: EmergencyPlaybackMode, controls: EmergencyControls = EMPTY_EMERGENCY_CONTROLS): number {
  if (controls.edits.some(edit => edit.id === light.id && edit.enabled === false)) return 0;
  if (mode === 'steady') return 1;
  const seconds = Math.max(0, Number.isFinite(elapsed) ? elapsed : 0);
  if (hasEmergencySequence(light)) {
    const p = effectiveEmergencyPlayback(light, controls)!;
    if (p.flash === false) return 1;
    const tempo = p.bpm * (p.timeMultiplier ?? 1);
    const bit = Math.floor((seconds % (1920 / tempo / p.multiples)) * tempo / 60 * p.multiples) % 32;
    return (p.sequencer >>> bit) & 1;
  }
  // Canonical siren index determines phase; input order/selection never changes the pattern.
  const index = light.sirenIndex ?? Number(light.boneNames.find(isEmergencyBone)?.match(/\d+$/)?.[0] || 1);
  const fallbackHz = (controls.bpm ?? 480) / 60;
  const step = Math.floor(seconds * fallbackHz) % 8;
  return Math.floor(step / 4) === ((index - 1) % 2) && step % 2 === 0 ? 1 : 0;
}
