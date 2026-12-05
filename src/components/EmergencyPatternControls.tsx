import React from 'react';
import { EMERGENCY_PATTERNS, type EmergencyControlEdit, type EmergencyControls } from '../utils/emergencyConfiguration';
import type { EmergencyLight } from '../utils/emergencyLights';
import { StudioSlider } from './StudioSlider';

export function EmergencyPatternControls({ lights, selected, controls, disabled, onChange }: {
  lights: EmergencyLight[]; selected: string[]; controls: EmergencyControls; disabled: boolean;
  onChange: (controls: EmergencyControls) => void;
}) {
  const chosen = lights.filter(light => selected.includes(light.id));
  const supported = chosen.length > 0 && chosen.every(light => light.configuration?.editable);
  const first = chosen[0], edit = controls.edits.find(edit => edit.id === first?.id);
  const sequence = edit?.sequencer ?? first?.playback?.sequencer ?? 0;
  const mixed = chosen.some(light => {
    const value = controls.edits.find(edit => edit.id === light.id);
    return (value?.sequencer ?? light.playback?.sequencer) !== sequence || (value?.phase ?? 0) !== (edit?.phase ?? 0)
      || (value?.intensity ?? light.playback?.intensity) !== (edit?.intensity ?? first?.playback?.intensity);
  });
  const update = (values: Partial<EmergencyControlEdit> | ((light: EmergencyLight) => Partial<EmergencyControlEdit>)) => {
    const next = controls.edits.filter(edit => !selected.includes(edit.id));
    onChange({ ...controls, edits: [...next, ...chosen.map(light => ({ ...controls.edits.find(edit => edit.id === light.id), id: light.id, ...(typeof values === 'function' ? values(light) : values) }))] });
  };
  const canTempo = lights.some(light => light.kind === 'siren') && lights.filter(light => light.kind === 'siren').every(light => light.configuration?.editable);
  const pattern = edit?.sequencer === undefined ? 'original' : EMERGENCY_PATTERNS.find(preset => preset.sequencer === sequence)?.name || 'custom';
  return <fieldset className="border border-[#484848] rounded p-2 space-y-2" data-testid="emergency-pattern-controls">
    <legend className="px-1 font-semibold text-[#EEEEEE]">Flash controls</legend>
    <p className="text-[10px] text-[#BBBBBB]">{supported ? `${chosen.length} selected siren${chosen.length === 1 ? '' : 's'}` : 'Select configured sirens to edit flashing. Import original carcols + carvariations META.'}</p>
    {mixed && supported && <p className="text-amber-200 text-[10px]">Mixed values. Controls show the first selected light; a change applies to all selected.</p>}
    <div className="flex gap-1">
      <button type="button" disabled={disabled || !supported} onClick={() => update({ enabled: true })} className="flex-1 rounded px-2 py-1 bg-[#3D3D3D] hover:bg-[#4772B3] disabled:opacity-40">Enable selected</button>
      <button type="button" disabled={disabled || !supported} onClick={() => update({ enabled: false })} className="flex-1 rounded px-2 py-1 bg-[#3D3D3D] hover:bg-[#4772B3] disabled:opacity-40">Disable selected</button>
    </div>
    <label className="flex justify-between items-center gap-2">Pattern<select aria-label="Flash pattern" value={pattern} disabled={disabled || !supported}
      className="bg-[#181818] border border-[#484848] rounded px-2 py-1 min-w-0" onChange={event => {
        if (event.target.value === 'original') {
          onChange({ ...controls, edits: controls.edits.flatMap(entry => {
            if (!selected.includes(entry.id)) return [entry];
            const { sequencer, phase, ...rest } = entry;
            return Object.keys(rest).length > 1 ? [rest] : [];
          }) });
        } else update({ sequencer: EMERGENCY_PATTERNS.find(preset => preset.name === event.target.value)?.sequencer ?? sequence, phase: 0 });
      }}><option value="original">Original</option>{EMERGENCY_PATTERNS.map(preset => <option key={preset.name}>{preset.name}</option>)}<option value="custom">Custom 32 steps</option></select></label>
    <details className="text-[10px]">
      <summary className="cursor-pointer text-blue-300">Edit 32-step pattern</summary>
      <p className="mt-1 text-[#BBBBBB]">Studio order: step 1 is bit 0. Lit steps are on. Presets use one step per beat.</p>
      <div className="grid grid-cols-8 gap-1 mt-2" role="group" aria-label="Flash sequence steps">{Array.from({ length: 32 }, (_, bit) => <button type="button" key={bit}
        aria-label={`Flash step ${bit + 1}`} aria-pressed={!!((sequence >>> bit) & 1)} disabled={disabled || !supported}
        onClick={() => update({ sequencer: (sequence ^ (1 << bit)) >>> 0 })}
        className={`rounded py-1 disabled:opacity-40 ${((sequence >>> bit) & 1) ? 'bg-[#4772B3] text-white' : 'bg-[#181818] text-[#AAAAAA]'}`}>{bit + 1}</button>)}</div>
    </details>
    <div className="flex items-center gap-1"><span className="flex-1">Sync</span>
      <button type="button" disabled={disabled || !supported} onClick={() => update({ sequencer: sequence, phase: 0 })} title="Use the first selected pattern for all selected sirens" className="rounded bg-[#3D3D3D] px-2 py-1 disabled:opacity-40">Together</button>
      <button type="button" disabled={disabled || !supported} onClick={() => update(light => ({ sequencer: sequence, phase: ((light.sirenIndex || 1) - 1) % 2 ? 8 : 0 }))} title="Use the first selected pattern; delay even siren slots by eight steps" className="rounded bg-[#3D3D3D] px-2 py-1 disabled:opacity-40">Alternating</button>
    </div>
    <StudioSlider
      label="Phase"
      ariaLabel="Flash phase"
      min={0}
      max={31}
      step={1}
      value={edit?.phase ?? 0}
      disabled={disabled || !supported}
      formatValue={(v) => `${Math.round(v)}/32`}
      onChange={(v) => update({ phase: v })}
    />
    <StudioSlider
      label="Light brightness"
      ariaLabel="Light brightness"
      min={0}
      max={8}
      step={0.1}
      value={edit?.intensity ?? first?.playback?.intensity ?? 1}
      disabled={disabled || !supported}
      accentColor="#FF8800"
      formatValue={(v) => v.toFixed(1)}
      onChange={(v) => update({ intensity: v })}
    />
    <StudioSlider
      label="Setting tempo"
      ariaLabel="Siren setting tempo"
      min={30}
      max={1200}
      step={10}
      value={controls.bpm ?? lights.find(light => light.kind === 'siren')?.playback?.bpm ?? 480}
      disabled={disabled || !canTempo}
      accentColor="#38BDF8"
      formatValue={(v) => `${Math.round(v)} BPM`}
      onChange={(v) => onChange({ ...controls, bpm: v })}
    />
    <p className="text-[10px] text-amber-200">Tempo affects the entire original setting, including shared vehicles and head/tail sequences. Preview brightness above is studio-only.</p>
    <button type="button" disabled={disabled || (!controls.edits.length && controls.bpm === undefined)} onClick={() => onChange({ edits: [] })} className="w-full rounded bg-[#3D3D3D] px-2 py-1 disabled:opacity-40">Reset flash controls</button>
  </fieldset>;
}
