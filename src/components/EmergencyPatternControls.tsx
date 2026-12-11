import React, { useMemo, useState } from 'react';
import {
  EMERGENCY_PATTERNS,
  applyEmergencySyncMode,
  describeEmergencyPattern,
  doubleSpeedEmergencySequence,
  effectiveEmergencyPlayback,
  mirrorEmergencySequence,
  phaseEmergencySequence,
  type EmergencyControlEdit,
  type EmergencyControls,
  type EmergencyPatternDefinition,
} from '../utils/emergencyConfiguration';
import type { EmergencyLight } from '../utils/emergencyLights';
import { StudioSlider } from './StudioSlider';

const PATTERN_CATEGORIES: Array<{ id: 'all' | EmergencyPatternDefinition['category']; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'flash', label: 'Flash / EU' },
  { id: 'strobe', label: 'Strobe' },
  { id: 'steady', label: 'Steady' },
  { id: 'sweep', label: 'Sweep' },
];

const QUICK_PHASE_OFFSETS = [0, 4, 8, 12, 16, 24] as const;

export function EmergencyPatternControls({ lights, selected, controls, disabled, onChange, onSelect }: {
  lights: EmergencyLight[]; selected: string[]; controls: EmergencyControls; disabled: boolean;
  onChange: (controls: EmergencyControls) => void;
  onSelect?: (ids: string[]) => void;
}) {
  const [patternCategory, setPatternCategory] = useState<'all' | EmergencyPatternDefinition['category']>('all');

  const editableSirens = useMemo(
    () => lights.filter(l => l.kind === 'siren' && l.configuration?.editable).sort((a, b) => (a.sirenIndex ?? 99) - (b.sirenIndex ?? 99)),
    [lights]
  );
  const chosen = lights.filter(light => selected.includes(light.id));
  const supported = chosen.length > 0 && chosen.every(light => light.configuration?.editable);
  const first = chosen[0], edit = controls.edits.find(edit => edit.id === first?.id);
  const sequence = (edit?.sequencer ?? first?.playback?.sequencer ?? 0) >>> 0;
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
  const pattern = edit?.sequencer === undefined ? 'original' : EMERGENCY_PATTERNS.find(preset => (preset.sequencer >>> 0) === sequence)?.name || 'custom';
  const activePhase = edit?.phase ?? 0;
  const effectiveMask = phaseEmergencySequence(sequence, activePhase);

  const visiblePatterns = useMemo(
    () => patternCategory === 'all' ? EMERGENCY_PATTERNS : EMERGENCY_PATTERNS.filter(p => p.category === patternCategory),
    [patternCategory]
  );

  return <fieldset className="border border-[#404040] bg-[#222222] rounded p-2.5 space-y-2.5" data-testid="emergency-pattern-controls">
    <legend className="px-1 font-semibold text-[#EEEEEE]">Pattern &amp; Timing Studio</legend>

    {/* Live Multi-Siren Sequence Overview */}
    {editableSirens.length > 0 && (
      <div className="space-y-1 rounded border border-[#353535] bg-[#1B1B1B] p-1.5" data-testid="siren-timeline-overview">
        <div className="flex items-center justify-between gap-1 text-[9px] text-[#9A9A9A] px-0.5">
          <span>Active Siren Timeline ({chosen.length}/{editableSirens.length})</span>
          {onSelect && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={disabled}
                data-testid="patterns-select-all"
                onClick={() => onSelect(editableSirens.map(s => s.id))}
                className="px-1.5 py-0.5 rounded bg-[#2B2B2B] hover:bg-[#4772B3] text-[#E0E0E0] border border-[#404040] disabled:opacity-40"
              >
                All
              </button>
              {chosen.length > 0 && (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onSelect([])}
                  className="px-1.5 py-0.5 rounded bg-[#242424] hover:bg-[#383838] text-[#AAAAAA] border border-[#383838] disabled:opacity-40"
                >
                  Clear
                </button>
              )}
            </div>
          )}
        </div>
        <div className="space-y-1 max-h-48 overflow-y-auto">
          {editableSirens.map(siren => {
            const eff = effectiveEmergencyPlayback(siren, controls);
            const mask = (eff?.sequencer ?? siren.playback?.sequencer ?? 0) >>> 0;
            const sirenEdit = controls.edits.find(e => e.id === siren.id);
            const isSel = selected.includes(siren.id);
            const isDisabledSlot = sirenEdit?.enabled === false;
            return (
              <button
                key={siren.id}
                type="button"
                disabled={disabled || !onSelect}
                onClick={(event) => {
                  if (!onSelect) return;
                  if (event.shiftKey || event.ctrlKey || event.metaKey) {
                    onSelect(isSel ? selected.filter(id => id !== siren.id) : [...selected, siren.id]);
                  } else {
                    onSelect([siren.id]);
                  }
                }}
                className={`w-full text-left px-1.5 py-1 rounded border transition-colors ${
                  isSel
                    ? 'bg-[#25354B] border-[#5B8FD9]'
                    : 'bg-[#222222] border-[#303030] hover:border-[#4A4A4A]'
                } ${isDisabledSlot ? 'opacity-50' : ''}`}
              >
                <div className="flex items-center justify-between gap-1 text-[9px] mb-0.5">
                  <div className="flex items-center gap-1 min-w-0">
                    <span className="w-2 h-2 rounded-full shrink-0 border border-white/25" style={{ background: siren.color }} />
                    <span className="font-semibold text-[#E8E8E8]">S{siren.sirenIndex}</span>
                    {siren.zone && <span className="text-[#8E8E8E]">{siren.zone[0]}</span>}
                    <span className="text-[#A8C7FA] truncate">{isDisabledSlot ? 'Disabled' : describeEmergencyPattern(mask)}</span>
                  </div>
                  {!!sirenEdit?.phase && <span className="font-mono text-[#FF8800] shrink-0">+{sirenEdit.phase}</span>}
                </div>
                <div className="flex gap-[1px] h-1.5 bg-[#121212] p-[1px] rounded overflow-hidden" aria-hidden="true">
                  {Array.from({ length: 32 }, (_, bit) => {
                    const lit = !isDisabledSlot && !!((mask >>> bit) & 1);
                    return <span key={bit} className={`flex-1 rounded-[1px] ${lit ? 'bg-[#5B8FD9]' : 'bg-[#262626]'}`} />;
                  })}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    )}

    <p className="text-[10px] text-[#BBBBBB]">{supported ? `${chosen.length} selected siren${chosen.length === 1 ? '' : 's'} ready to edit` : 'Select one or more sirens above (or in the Lights tab) to customize patterns.'}</p>
    {mixed && supported && <p className="text-amber-200 text-[10px]">Mixed values across selection. Changes apply to all {chosen.length} selected sirens.</p>}

    <div className="flex gap-1.5">
      <button type="button" disabled={disabled || !supported} onClick={() => update({ enabled: true })} className="flex-1 rounded px-2 py-1 bg-[#3D3D3D] hover:bg-[#4772B3] disabled:opacity-40">Enable selected</button>
      <button type="button" disabled={disabled || !supported} onClick={() => update({ enabled: false })} className="flex-1 rounded px-2 py-1 bg-[#3D3D3D] hover:bg-[#4772B3] disabled:opacity-40">Disable selected</button>
    </div>

    {/* Accessible Pattern Dropdown */}
    <label className="flex justify-between items-center gap-2">Pattern<select aria-label="Flash pattern" value={pattern} disabled={disabled || !supported}
      className="bg-[#181818] border border-[#484848] rounded px-2 py-1 min-w-0 flex-1" onChange={event => {
        if (event.target.value === 'original') {
          onChange({ ...controls, edits: controls.edits.flatMap(entry => {
            if (!selected.includes(entry.id)) return [entry];
            const { sequencer, phase, ...rest } = entry;
            return Object.keys(rest).length > 1 ? [rest] : [];
          }) });
        } else update({ sequencer: EMERGENCY_PATTERNS.find(preset => preset.name === event.target.value)?.sequencer ?? sequence, phase: 0 });
      }}><option value="original">Original</option>{EMERGENCY_PATTERNS.map(preset => <option key={preset.name}>{preset.name}</option>)}<option value="custom">Custom 32 steps</option></select></label>

    {/* Visual Pattern Picker Gallery */}
    <div className="space-y-1.5" data-testid="visual-pattern-gallery">
      <div className="flex flex-wrap gap-1" role="group" aria-label="Pattern categories">
        {PATTERN_CATEGORIES.map(cat => {
          const active = patternCategory === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              data-testid={`pattern-cat-${cat.id}`}
              aria-pressed={active}
              onClick={() => setPatternCategory(cat.id)}
              className={`px-1.5 py-0.5 rounded text-[9px] border ${
                active
                  ? 'bg-[#4772B3] border-[#7AA7E8] text-white font-medium'
                  : 'bg-[#1B1B1B] border-[#383838] text-[#B8B8B8] hover:bg-[#2C2C2C]'
              }`}
            >
              {cat.label}
            </button>
          );
        })}
      </div>
      <div className="grid grid-cols-2 gap-1 max-h-36 overflow-y-auto pr-0.5">
        {visiblePatterns.map(p => {
          const isCurrent = supported && (sequence >>> 0) === (p.sequencer >>> 0) && edit?.sequencer !== undefined;
          return (
            <button
              key={p.id}
              type="button"
              data-testid={`pattern-card-${p.id}`}
              disabled={disabled || !supported}
              title={p.description}
              onClick={() => update({ sequencer: p.sequencer >>> 0, phase: 0 })}
              className={`text-left px-1.5 py-1 rounded border transition-colors disabled:opacity-40 ${
                isCurrent
                  ? 'bg-[#263852] border-[#5B8FD9] text-white'
                  : 'bg-[#1B1B1B] border-[#353535] text-[#D8D8D8] hover:border-[#5579B0] hover:bg-[#252525]'
              }`}
            >
              <div className="text-[10px] font-medium truncate mb-0.5">{p.name}</div>
              <div className="flex gap-[1px] h-1.5 bg-[#111111] p-[1px] rounded overflow-hidden" aria-hidden="true">
                {Array.from({ length: 32 }, (_, bit) => {
                  const lit = !!((p.sequencer >>> bit) & 1);
                  return <span key={bit} className={`flex-1 rounded-[1px] ${lit ? (p.category === 'steady' ? 'bg-[#FF8800]' : 'bg-[#5B8FD9]') : 'bg-[#242424]'}`} />;
                })}
              </div>
            </button>
          );
        })}
      </div>
    </div>

    {/* Compact 32-bit timeline visualizer */}
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[9px] text-[#9A9A9A]">
        <span>32-step mask (phase +{activePhase})</span>
        <span className="font-mono text-[#BBBBBB]">0x{effectiveMask.toString(16).toUpperCase().padStart(8, '0')}</span>
      </div>
      <div className="flex gap-[1px] h-2.5 bg-[#141414] p-[1px] rounded overflow-hidden" aria-hidden="true">
        {Array.from({ length: 32 }, (_, bit) => {
          const lit = !!((effectiveMask >>> bit) & 1);
          return <span key={bit} className={`flex-1 rounded-[1px] ${lit ? 'bg-[#4772B3]' : 'bg-[#262626]'}`} />;
        })}
      </div>
    </div>

    <details open={supported} className="text-[10px]">
      <summary className="cursor-pointer text-blue-300 select-none">Edit 32-step pattern</summary>
      <p className="mt-1 text-[#AAAAAA]">Step 1 is bit 0. Click steps to toggle ON/OFF.</p>
      <div className="grid grid-cols-4 gap-1 mt-1.5">
        <button type="button" disabled={disabled || !supported} onClick={() => update({ sequencer: 0xffffffff, phase: 0 })} className="rounded px-1.5 py-0.5 bg-[#303030] hover:bg-[#4772B3] disabled:opacity-40">All ON</button>
        <button type="button" disabled={disabled || !supported} onClick={() => update({ sequencer: 0x00000000, phase: 0 })} className="rounded px-1.5 py-0.5 bg-[#303030] hover:bg-[#4772B3] disabled:opacity-40">All OFF</button>
        <button type="button" disabled={disabled || !supported} onClick={() => update({ sequencer: (~sequence) >>> 0 })} className="rounded px-1.5 py-0.5 bg-[#303030] hover:bg-[#4772B3] disabled:opacity-40">Invert</button>
        <button type="button" disabled={disabled || !supported} onClick={() => update({ sequencer: mirrorEmergencySequence(sequence) })} title="Reverse all 32 steps" className="rounded px-1.5 py-0.5 bg-[#303030] hover:bg-[#4772B3] disabled:opacity-40">Mirror</button>
        <button type="button" disabled={disabled || !supported} onClick={() => update({ sequencer: doubleSpeedEmergencySequence(sequence) })} title="Double pattern density (2x faster)" className="col-span-2 rounded px-1.5 py-0.5 bg-[#303030] hover:bg-[#4772B3] disabled:opacity-40">2× Density</button>
        <button type="button" disabled={disabled || !supported} onClick={() => update({ sequencer: phaseEmergencySequence(sequence, 31) })} title="Shift pattern 1 step left" className="rounded px-1.5 py-0.5 bg-[#303030] hover:bg-[#4772B3] disabled:opacity-40">◄</button>
        <button type="button" disabled={disabled || !supported} onClick={() => update({ sequencer: phaseEmergencySequence(sequence, 1) })} title="Shift pattern 1 step right" className="rounded px-1.5 py-0.5 bg-[#303030] hover:bg-[#4772B3] disabled:opacity-40">►</button>
      </div>
      <div className="grid grid-cols-8 gap-1 mt-1.5" role="group" aria-label="Flash sequence steps">{Array.from({ length: 32 }, (_, bit) => <button type="button" key={bit}
        aria-label={`Flash step ${bit + 1}`} aria-pressed={!!((sequence >>> bit) & 1)} disabled={disabled || !supported}
        onClick={() => update({ sequencer: (sequence ^ (1 << bit)) >>> 0 })}
        className={`rounded py-1 disabled:opacity-40 ${((sequence >>> bit) & 1) ? 'bg-[#4772B3] text-white' : 'bg-[#181818] text-[#AAAAAA]'}`}>{bit + 1}</button>)}</div>
    </details>

    <div className="flex items-center gap-1 flex-wrap"><span className="text-[#CCCCCC] mr-auto">Quick sync</span>
      <button type="button" disabled={disabled || !supported} onClick={() => update({ sequencer: sequence, phase: 0 })} title="Use the first selected pattern for all selected sirens" className="rounded bg-[#3D3D3D] hover:bg-[#4772B3] px-2 py-1 disabled:opacity-40">Together</button>
      <button type="button" disabled={disabled || !supported} onClick={() => update(light => ({ sequencer: sequence, phase: ((light.sirenIndex || 1) - 1) % 2 ? 8 : 0 }))} title="Use the first selected pattern; delay even siren slots by eight steps" className="rounded bg-[#3D3D3D] hover:bg-[#4772B3] px-2 py-1 disabled:opacity-40">Alternating</button>
      <button type="button" disabled={disabled || !lights.some(l => l.kind === 'siren' && l.configuration?.editable)} onClick={() => onChange(applyEmergencySyncMode('copy-upper-to-lower', lights, controls, selected).controls)} title="Copy upper/roof pattern and phase to lower lights" className="rounded bg-[#3D3D3D] hover:bg-[#4772B3] px-2 py-1 disabled:opacity-40">Up = Down</button>
    </div>

    {/* Quick Phase Preset Chips + Slider */}
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-1">
        <span className="text-[10px] text-[#AAAAAA]">Quick phase</span>
        <div className="flex gap-1">
          {QUICK_PHASE_OFFSETS.map(offset => (
            <button
              key={offset}
              type="button"
              disabled={disabled || !supported}
              onClick={() => update({ phase: offset })}
              className={`px-1.5 py-0.5 rounded text-[9px] font-mono border disabled:opacity-40 ${
                activePhase === offset
                  ? 'bg-[#4772B3] border-[#7AA7E8] text-white'
                  : 'bg-[#1B1B1B] border-[#383838] text-[#BBBBBB] hover:bg-[#303030]'
              }`}
            >
              +{offset}
            </button>
          ))}
        </div>
      </div>
      <StudioSlider
        label="Phase"
        ariaLabel="Flash phase"
        min={0}
        max={31}
        step={1}
        value={activePhase}
        disabled={disabled || !supported}
        formatValue={(v) => `${Math.round(v)}/32`}
        onChange={(v) => update({ phase: v })}
      />
    </div>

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
    <p className="text-[10px] text-amber-200/90">Tempo affects the entire original setting, including shared vehicles and head/tail sequences. Preview brightness in header is studio-only.</p>
    <button type="button" disabled={disabled || (!controls.edits.length && controls.bpm === undefined)} onClick={() => onChange({ edits: [] })} className="w-full rounded bg-[#3D3D3D] hover:bg-[#4D4D4D] px-2 py-1 disabled:opacity-40">Reset flash controls</button>
  </fieldset>;
}
