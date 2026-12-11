import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronDown,
  ChevronRight,
  Crosshair,
  Gauge,
  Layers,
  Link2,
  Shuffle,
  Sparkles,
  Sun,
  Waves,
  Zap,
} from 'lucide-react';
import {
  EMERGENCY_LIGHT_PRESETS,
  EMERGENCY_PATTERNS,
  applyEmergencyLightPreset,
  applyEmergencySyncMode,
  resolveLightTier,
  synchronizePresetsSpeed,
  type EmergencyControls,
  type EmergencyPresetCategory,
  type EmergencyPresetId,
  type EmergencySyncMode,
} from '../utils/emergencyConfiguration';
import type { EmergencyLight } from '../utils/emergencyLights';
import type { EmergencyPlaybackMode } from '../utils/emergencyPlayback';

interface EmergencyPresetsAndSyncSectionProps {
  lights: EmergencyLight[];
  selected: string[];
  controls: EmergencyControls;
  convertedSirens: number[];
  disabled: boolean;
  globalSpeedBpm: number;
  globalSpeedLocked: boolean;
  selectedPresets: EmergencyPresetId[];
  onSelectedPresetsChange: (presets: EmergencyPresetId[]) => void;
  onApplyControls: (controls: EmergencyControls, summary?: string, recommendedMode?: EmergencyPlaybackMode) => void;
}

function SequenceMiniBar({ sequencer, accent = 'bg-[#5B8FD9]' }: { sequencer: number; accent?: string }) {
  return (
    <div className="flex gap-[1px] h-1.5 w-full bg-[#141414] p-[1px] rounded overflow-hidden" aria-hidden="true">
      {Array.from({ length: 32 }, (_, bit) => {
        const lit = !!((sequencer >>> bit) & 1);
        return <span key={bit} className={`flex-1 rounded-[1px] ${lit ? accent : 'bg-[#242424]'}`} />;
      })}
    </div>
  );
}

function DualTierPreviewBar({ upper, lower }: { upper: number; lower: number }) {
  return (
    <div className="space-y-[2px] mt-1" aria-hidden="true">
      <div className="flex items-center gap-1">
        <span className="text-[8px] font-mono text-[#7FA6DE] w-4 shrink-0">UP</span>
        <SequenceMiniBar sequencer={upper} accent="bg-[#5B8FD9]" />
      </div>
      <div className="flex items-center gap-1">
        <span className="text-[8px] font-mono text-[#E09B4B] w-4 shrink-0">DN</span>
        <SequenceMiniBar sequencer={lower} accent="bg-[#FF8800]" />
      </div>
    </div>
  );
}

const PRESET_CATEGORIES: Array<{ id: 'all' | EmergencyPresetCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'eu', label: 'EU / Patrol' },
  { id: 'pursuit', label: 'Pursuit / US' },
  { id: 'steady', label: 'Steady' },
  { id: 'sync', label: 'Sync / Traffic' },
];

export function EmergencyPresetsAndSyncSection({
  lights,
  selected,
  controls,
  convertedSirens,
  disabled,
  globalSpeedBpm,
  globalSpeedLocked,
  selectedPresets,
  onSelectedPresetsChange,
  onApplyControls,
}: EmergencyPresetsAndSyncSectionProps) {
  const editableSirens = useMemo(
    () => lights.filter(l => l.kind === 'siren' && l.configuration?.editable).sort((a, b) => (a.sirenIndex ?? 99) - (b.sirenIndex ?? 99)),
    [lights]
  );
  const upperCount = useMemo(() => editableSirens.filter(l => resolveLightTier(l, editableSirens) === 'upper').length, [editableSirens]);
  const lowerCount = editableSirens.length - upperCount;

  const [categoryFilter, setCategoryFilter] = useState<'all' | EmergencyPresetCategory>('all');
  const [steadyBuilderOpen, setSteadyBuilderOpen] = useState<boolean>(true);
  const [syncOpen, setSyncOpen] = useState<boolean>(true);
  const [steadyBaseSeq, setSteadyBaseSeq] = useState<number>(0xffffffff);
  const [customTargetSeq, setCustomTargetSeq] = useState<number>(0x00150015);
  const [customTarget, setCustomTarget] = useState<'converted' | 'lower' | 'selected' | 'all'>(
    convertedSirens.length > 0 ? 'converted' : lowerCount > 0 ? 'lower' : 'all'
  );
  const [forceSteadyMode, setForceSteadyMode] = useState<boolean>(false);
  const [lastFeedback, setLastFeedback] = useState<string>('');

  useEffect(() => {
    if (convertedSirens.length > 0) {
      setCustomTarget('converted');
      setSteadyBuilderOpen(true);
    }
  }, [convertedSirens.join(',')]);

  const canEdit = !disabled && editableSirens.length > 0;
  const convertedLabel = convertedSirens.length > 0
    ? `Converted (${convertedSirens.map(n => `S${n}`).join(', ')})`
    : `Lower / Grille (${lowerCount})`;

  const presetApplyOptions = (presetId?: EmergencyPresetId, explicitBpm?: number) => ({
    upperSequencer: presetId === 'steady-custom'
      ? steadyBaseSeq
      : (presetId === 'full-sync-up-down' || presetId === 'counter-up-down' ? customTargetSeq : undefined),
    lowerSequencer: customTargetSeq,
    customTarget,
    selectedIds: selected,
    convertedSirens,
    bpm: explicitBpm,
  });

  const applySelectedPresets = (nextPresets: EmergencyPresetId[], bpmToUse: number) => {
    onSelectedPresetsChange(nextPresets);
    if (!nextPresets.length) {
      setLastFeedback('Cleared preset selection.');
      return;
    }
    const result = synchronizePresetsSpeed(nextPresets, lights, controls, bpmToUse, {
      upperSequencer: nextPresets.includes('steady-custom') ? steadyBaseSeq : customTargetSeq,
      lowerSequencer: customTargetSeq,
      customTarget,
      selectedIds: selected,
      convertedSirens,
    });
    const mode: EmergencyPlaybackMode =
      nextPresets.length === 1 && nextPresets[0] === 'steady-custom' && forceSteadyMode
        ? 'steady'
        : result.playbackMode;
    setLastFeedback(result.summary);
    onApplyControls(result.controls, result.summary, mode);
  };

  const handleTogglePresetSelection = (presetId: EmergencyPresetId) => {
    const exists = selectedPresets.includes(presetId);
    const nextPresets = exists
      ? selectedPresets.filter(id => id !== presetId)
      : [...selectedPresets, presetId];
    applySelectedPresets(nextPresets, globalSpeedBpm);
  };

  const handleApplySteadyPreset = () => {
    const presetDef = EMERGENCY_LIGHT_PRESETS.find(p => p.id === 'steady-custom');
    const targetBpm = globalSpeedLocked ? globalSpeedBpm : (presetDef?.bpm ?? globalSpeedBpm);
    const result = applyEmergencyLightPreset('steady-custom', lights, controls, presetApplyOptions('steady-custom', targetBpm));
    const mode: EmergencyPlaybackMode = forceSteadyMode ? 'steady' : result.playbackMode;
    onSelectedPresetsChange(['steady-custom']);
    setLastFeedback(result.summary);
    onApplyControls(result.controls, result.summary, mode);
  };

  const handleQuickPreset = (presetId: EmergencyPresetId) => {
    const presetDef = EMERGENCY_LIGHT_PRESETS.find(p => p.id === presetId);
    const targetBpm = globalSpeedLocked ? globalSpeedBpm : (presetDef?.bpm ?? globalSpeedBpm);
    const result = applyEmergencyLightPreset(presetId, lights, controls, presetApplyOptions(presetId, targetBpm));
    onSelectedPresetsChange([presetId]);
    setLastFeedback(result.summary);
    onApplyControls(result.controls, result.summary, result.playbackMode);
  };

  const handleSync = (mode: EmergencySyncMode) => {
    const result = applyEmergencySyncMode(mode, lights, controls, selected);
    setLastFeedback(result.summary);
    onApplyControls(result.controls, result.summary);
  };

  const quickPresets = useMemo(() => {
    const list = EMERGENCY_LIGHT_PRESETS.filter(p => p.id !== 'steady-custom');
    if (categoryFilter === 'all') return list;
    return list.filter(p => p.category === categoryFilter);
  }, [categoryFilter]);

  const isSteadySelected = selectedPresets.includes('steady-custom');

  return (
    <div className="space-y-2.5" data-testid="emergency-presets-sync">
      {!editableSirens.length && (
        <div className="rounded border border-[#444444] bg-[#222222] px-2.5 py-2 text-[10px] text-[#BBBBBB]">
          Import a Non-ELS vehicle with carcols.meta + carvariations.meta (or convert ELS extras in Convert) to apply presets.
        </div>
      )}

      {/* Multi-Preset Synchronized Speed Status Bar */}
      {selectedPresets.length > 0 && (
        <div
          data-testid="multi-preset-sync-bar"
          className="rounded border border-[#38BDF8]/50 bg-[#1B2632] px-2.5 py-1.5 flex items-center justify-between gap-2 text-[10px]"
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <Gauge size={12} className="text-[#38BDF8] shrink-0" />
            <span className="text-[#E0F2FE] font-medium truncate">
              {selectedPresets.length > 1
                ? `${selectedPresets.length} presets synced @ ${Math.round(globalSpeedBpm)} BPM`
                : `1 preset synced @ ${Math.round(globalSpeedBpm)} BPM`}
            </span>
          </div>
          <button
            type="button"
            disabled={!canEdit}
            onClick={() => onSelectedPresetsChange([])}
            className="px-1.5 py-0.5 rounded bg-[#273647] hover:bg-[#33485E] text-[#BAE6FD] shrink-0"
          >
            Clear
          </button>
        </div>
      )}

      {/* 1. Categorized Beacon Presets Library */}
      <div className="space-y-1.5" data-testid="emergency-preset-grid">
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-[#EEEEEE]">Beacon Presets ({quickPresets.length})</span>
          <span className="text-[9px] text-[#9A9A9A]">Check 2+ to sync speed</span>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex flex-wrap gap-1" role="group" aria-label="Preset categories">
          {PRESET_CATEGORIES.map(cat => {
            const count = cat.id === 'all'
              ? EMERGENCY_LIGHT_PRESETS.length - 1
              : EMERGENCY_LIGHT_PRESETS.filter(p => p.id !== 'steady-custom' && p.category === cat.id).length;
            const active = categoryFilter === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                data-testid={`preset-cat-${cat.id}`}
                aria-pressed={active}
                onClick={() => setCategoryFilter(cat.id)}
                className={`px-2 py-0.5 rounded text-[10px] border transition-colors ${
                  active
                    ? 'bg-[#4772B3] border-[#7AA7E8] text-white font-medium'
                    : 'bg-[#222222] border-[#3D3D3D] text-[#BBBBBB] hover:bg-[#303030]'
                }`}
              >
                {cat.label} <span className="opacity-70">{count}</span>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 gap-1">
          {quickPresets.map(preset => {
            const isSelected = selectedPresets.includes(preset.id);
            const displayBpm = isSelected ? Math.round(globalSpeedBpm) : preset.bpm;
            return (
              <div
                key={preset.id}
                className={`rounded border transition-colors flex items-start gap-2 px-2 py-1.5 ${
                  isSelected
                    ? 'border-[#38BDF8]/80 bg-[#233042]'
                    : 'border-[#3D3D3D] bg-[#232323] hover:border-[#5A7EB8] hover:bg-[#2A2A2A]'
                }`}
              >
                <input
                  type="checkbox"
                  aria-label={`Select preset ${preset.name}`}
                  data-testid={`preset-select-${preset.id}`}
                  checked={isSelected}
                  disabled={!canEdit}
                  onChange={() => handleTogglePresetSelection(preset.id)}
                  className="mt-0.5 accent-[#38BDF8] shrink-0 cursor-pointer"
                />
                <button
                  type="button"
                  data-testid={`preset-btn-${preset.id}`}
                  title={preset.description}
                  disabled={!canEdit}
                  onClick={() => handleQuickPreset(preset.id)}
                  className="flex-1 min-w-0 text-left disabled:opacity-45"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="font-medium text-[#F0F0F0] truncate">{preset.name}</span>
                    <div className="flex items-center gap-1 shrink-0">
                      <span
                        data-testid={`preset-bpm-${preset.id}`}
                        className={`text-[9px] px-1.5 py-0.5 rounded font-mono ${
                          isSelected
                            ? 'bg-[#38BDF8]/20 text-[#7DD3FC] border border-[#38BDF8]/40'
                            : 'bg-[#303030] text-[#CCCCCC]'
                        }`}
                      >
                        {displayBpm} BPM
                      </span>
                      <span className={`text-[9px] px-1.5 py-0.5 rounded ${
                        preset.category === 'steady'
                          ? 'bg-[#FF8800]/20 text-[#FFB35C]'
                          : preset.category === 'sync'
                            ? 'bg-[#38BDF8]/20 text-[#7DD3FC]'
                            : preset.category === 'eu'
                              ? 'bg-[#4772B3]/30 text-[#B8D2F8]'
                              : 'bg-rose-500/20 text-rose-200'
                      }`}>{preset.badge}</span>
                    </div>
                  </div>
                  <p className="text-[10px] text-[#A6A6A6] mt-0.5 truncate">{preset.description}</p>
                  <DualTierPreviewBar upper={preset.previewUpper} lower={preset.previewLower} />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* 2. Compact Collapsible Steady Mode + Pattern Sequence Builder */}
      <div
        className={`rounded border ${
          isSteadySelected
            ? 'border-[#38BDF8]/80 bg-[#212A38]'
            : 'border-[#4772B3]/60 bg-[#202733]'
        }`}
        data-testid="steady-preset-builder"
      >
        <div className="flex items-center justify-between gap-1.5 px-2.5 py-1.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <input
              type="checkbox"
              aria-label="Select preset Steady + Pattern Sequence"
              data-testid="preset-select-steady-custom"
              checked={isSteadySelected}
              disabled={!canEdit}
              onChange={() => handleTogglePresetSelection('steady-custom')}
              className="accent-[#38BDF8] shrink-0"
            />
            <button
              type="button"
              onClick={() => setSteadyBuilderOpen(v => !v)}
              aria-expanded={steadyBuilderOpen}
              className="flex items-center gap-1 font-semibold text-[#F0F4FA] text-left min-w-0 hover:text-white"
            >
              {steadyBuilderOpen ? <ChevronDown size={12} className="shrink-0 text-[#9AB8E8]" /> : <ChevronRight size={12} className="shrink-0 text-[#9AB8E8]" />}
              <Sun size={12} className="text-[#FF8800] shrink-0" />
              <span className="truncate">Steady + Pattern Builder</span>
            </button>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <span
              data-testid="preset-bpm-steady-custom"
              className={`text-[9px] px-1.5 py-0.5 rounded font-mono ${
                isSteadySelected
                  ? 'bg-[#38BDF8]/20 text-[#7DD3FC] border border-[#38BDF8]/40'
                  : 'bg-[#303030] text-[#CCCCCC]'
              }`}
            >
              {Math.round(isSteadySelected ? globalSpeedBpm : 540)} BPM
            </span>
          </div>
        </div>

        {steadyBuilderOpen && (
          <div className="px-2.5 pb-2.5 pt-1 space-y-2 border-t border-[#32435C]/60">
            <div className="grid grid-cols-2 gap-1.5 text-[10px]">
              <label className="space-y-0.5">
                <span className="text-[#B8C4D4] block">Roof / Primary</span>
                <select
                  aria-label="Steady base pattern"
                  value={String(steadyBaseSeq)}
                  disabled={!canEdit}
                  onChange={e => setSteadyBaseSeq(Number(e.target.value) >>> 0)}
                  className="w-full bg-[#181818] border border-[#484848] rounded px-1.5 py-1 text-[#E5E5E5]"
                >
                  {EMERGENCY_PATTERNS.filter(p => p.category === 'steady' && p.sequencer !== 0).map(p => (
                    <option key={p.id} value={String(p.sequencer)}>{p.name}</option>
                  ))}
                </select>
              </label>

              <label className="space-y-0.5">
                <span className="text-[#B8C4D4] block">Apply sequence to</span>
                <select
                  aria-label="Steady preset target sirens"
                  value={customTarget}
                  disabled={!canEdit}
                  onChange={e => setCustomTarget(e.target.value as 'converted' | 'lower' | 'selected' | 'all')}
                  className="w-full bg-[#181818] border border-[#484848] rounded px-1.5 py-1 text-[#E5E5E5]"
                >
                  <option value="converted">{convertedLabel}</option>
                  <option value="lower">Lower / Front &amp; Rear ({lowerCount})</option>
                  <option value="selected">Selected ({selected.length})</option>
                  <option value="all">All sirens ({editableSirens.length})</option>
                </select>
              </label>
            </div>

            <label className="flex items-center justify-between gap-2 text-[10px]">
              <span className="text-[#B8C4D4] shrink-0">Target pattern</span>
              <select
                aria-label="Converted siren pattern sequence"
                data-testid="steady-target-sequence-select"
                value={String(customTargetSeq)}
                disabled={!canEdit}
                onChange={e => setCustomTargetSeq(Number(e.target.value) >>> 0)}
                className="bg-[#181818] border border-[#484848] rounded px-1.5 py-1 min-w-0 flex-1 text-[#E5E5E5]"
              >
                {EMERGENCY_PATTERNS.map(p => (
                  <option key={p.id} value={String(p.sequencer)}>{p.name}</option>
                ))}
              </select>
            </label>

            <DualTierPreviewBar upper={steadyBaseSeq} lower={customTargetSeq} />

            <div className="flex items-center justify-between gap-2 pt-0.5">
              <label className="flex items-center gap-1.5 text-[10px] text-[#C8D4E6] cursor-pointer min-w-0">
                <input
                  type="checkbox"
                  checked={forceSteadyMode}
                  disabled={!canEdit}
                  onChange={e => setForceSteadyMode(e.target.checked)}
                  className="accent-[#4772B3] shrink-0"
                />
                <span className="truncate">Lock Steady preview</span>
              </label>
              <button
                type="button"
                data-testid="apply-steady-preset"
                disabled={!canEdit}
                onClick={handleApplySteadyPreset}
                className="py-1 px-2.5 rounded bg-[#4772B3] hover:bg-[#5684C4] disabled:opacity-40 text-white font-medium flex items-center justify-center gap-1 shrink-0"
              >
                <Sparkles size={11} />Apply Steady
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 3. Complete Sync Matrix (Collapsible, with Center-Out & X-Cross) */}
      <div className="rounded border border-[#404040] bg-[#222222]" data-testid="emergency-sync-matrix">
        <button
          type="button"
          onClick={() => setSyncOpen(v => !v)}
          aria-expanded={syncOpen}
          className="w-full px-2.5 py-1.5 flex items-center justify-between text-left hover:bg-[#2A2A2A] rounded-t"
        >
          <div className="flex items-center gap-1.5 font-semibold text-[#EEEEEE]">
            {syncOpen ? <ChevronDown size={12} className="text-[#9A9A9A]" /> : <ChevronRight size={12} className="text-[#9A9A9A]" />}
            <Link2 size={12} className="text-[#38BDF8]" />
            <span>Complete Light Sync</span>
          </div>
          <span className="text-[10px] text-[#9A9A9A]">{upperCount} up · {lowerCount} down</span>
        </button>

        {syncOpen && (
          <div className="px-2.5 pb-2.5 pt-1 border-t border-[#333333] grid grid-cols-2 gap-1.5">
            <button
              type="button"
              data-testid="sync-up-to-down"
              disabled={!canEdit}
              onClick={() => handleSync('copy-upper-to-lower')}
              title="Copy upper/roof pattern and phase onto all lower lights (on up = on down)"
              className="px-2 py-1.5 rounded bg-[#2D2D2D] hover:bg-[#4772B3] border border-[#404040] disabled:opacity-40 text-left flex items-center gap-1.5"
            >
              <ArrowDown size={12} className="text-[#38BDF8] shrink-0" />
              <span className="truncate font-medium">Up = Down</span>
            </button>
            <button
              type="button"
              data-testid="sync-down-to-up"
              disabled={!canEdit}
              onClick={() => handleSync('copy-lower-to-upper')}
              title="Copy lower/grille pattern and phase up onto all roof lights"
              className="px-2 py-1.5 rounded bg-[#2D2D2D] hover:bg-[#4772B3] border border-[#404040] disabled:opacity-40 text-left flex items-center gap-1.5"
            >
              <ArrowUp size={12} className="text-[#38BDF8] shrink-0" />
              <span className="truncate font-medium">Down → Up</span>
            </button>
            <button
              type="button"
              data-testid="sync-alt-up-down"
              disabled={!canEdit}
              onClick={() => handleSync('alternate-upper-lower')}
              title="Upper roof and lower lights alternate in exact half-cycle counter-phase"
              className="px-2 py-1.5 rounded bg-[#2D2D2D] hover:bg-[#4772B3] border border-[#404040] disabled:opacity-40 text-left flex items-center gap-1.5"
            >
              <ArrowUpDown size={12} className="text-[#FF8800] shrink-0" />
              <span className="truncate font-medium">Up ↔ Down Alt</span>
            </button>
            <button
              type="button"
              data-testid="sync-all-together"
              disabled={!canEdit}
              onClick={() => handleSync('together')}
              title="Lock all selected (or all) sirens to the exact same sequence and phase"
              className="px-2 py-1.5 rounded bg-[#2D2D2D] hover:bg-[#4772B3] border border-[#404040] disabled:opacity-40 text-left flex items-center gap-1.5"
            >
              <Layers size={12} className="text-[#A8C7FA] shrink-0" />
              <span className="truncate font-medium">All Together</span>
            </button>
            <button
              type="button"
              data-testid="sync-odd-even"
              disabled={!canEdit}
              onClick={() => handleSync('alternate-odd-even')}
              title="Alternate odd and even siren slots (classic wig-wag)"
              className="px-2 py-1.5 rounded bg-[#2D2D2D] hover:bg-[#4772B3] border border-[#404040] disabled:opacity-40 text-left flex items-center gap-1.5"
            >
              <Zap size={12} className="text-[#FF8800] shrink-0" />
              <span className="truncate">Odd / Even</span>
            </button>
            <button
              type="button"
              data-testid="sync-mirror-lr"
              disabled={!canEdit}
              onClick={() => handleSync('mirror-left-right')}
              title="Symmetrical left-right outer-to-inner mirror timing"
              className="px-2 py-1.5 rounded bg-[#2D2D2D] hover:bg-[#4772B3] border border-[#404040] disabled:opacity-40 text-left flex items-center gap-1.5"
            >
              <Link2 size={12} className="text-[#9EC5FE] shrink-0" />
              <span className="truncate">Mirror L ↔ R</span>
            </button>
            <button
              type="button"
              data-testid="sync-center-out"
              disabled={!canEdit}
              onClick={() => handleSync('center-out')}
              title="Symmetrical wave expanding from center sirens outward"
              className="px-2 py-1.5 rounded bg-[#2D2D2D] hover:bg-[#4772B3] border border-[#404040] disabled:opacity-40 text-left flex items-center gap-1.5"
            >
              <Crosshair size={12} className="text-[#38BDF8] shrink-0" />
              <span className="truncate">Center → Out</span>
            </button>
            <button
              type="button"
              data-testid="sync-cross-diagonal"
              disabled={!canEdit}
              onClick={() => handleSync('cross-diagonal')}
              title="Diagonal X-Cross alternation between roof and lower corners"
              className="px-2 py-1.5 rounded bg-[#2D2D2D] hover:bg-[#4772B3] border border-[#404040] disabled:opacity-40 text-left flex items-center gap-1.5"
            >
              <Shuffle size={12} className="text-[#FF8800] shrink-0" />
              <span className="truncate">X-Cross</span>
            </button>
            <button
              type="button"
              data-testid="sync-wave-sweep"
              disabled={!canEdit}
              onClick={() => handleSync('wave-sweep')}
              title="Stagger phase sequentially across sirens for a sweeping wave"
              className="px-2 py-1.5 rounded bg-[#2D2D2D] hover:bg-[#4772B3] border border-[#404040] disabled:opacity-40 text-left flex items-center gap-1.5"
            >
              <Waves size={12} className="text-[#38BDF8] shrink-0" />
              <span className="truncate">Wave Sweep</span>
            </button>
            <button
              type="button"
              data-testid="sync-invert-phase"
              disabled={!canEdit}
              onClick={() => handleSync('invert-phase')}
              title="Shift phase by +16 steps (exact opposite half of cycle)"
              className="px-2 py-1.5 rounded bg-[#2D2D2D] hover:bg-[#4772B3] border border-[#404040] disabled:opacity-40 text-left flex items-center gap-1.5"
            >
              <ArrowUpDown size={12} className="text-[#BBBBBB] shrink-0" />
              <span className="truncate">Invert +16</span>
            </button>
          </div>
        )}
      </div>

      {lastFeedback && (
        <p role="status" className="text-[10px] text-[#A8C7FA] bg-[#1E2633] border border-[#4772B3]/40 rounded px-2 py-1.5">
          {lastFeedback}
        </p>
      )}
    </div>
  );
}
