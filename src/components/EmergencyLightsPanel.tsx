import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Check, Download, Lightbulb, Power, RotateCcw, Sliders, Sparkles, Wand2, X } from 'lucide-react';
import { emergencyPlaybackLights, type EmergencyPlaybackMode } from '../utils/emergencyPlayback';
import { EMERGENCY_COLORS, colorFamily, colorRgb, type EmergencyInspection, type EmergencyLight } from '../utils/emergencyLights';
import { EmergencyPatternControls } from './EmergencyPatternControls';
import { EmergencyPresetsAndSyncSection } from './EmergencyPresetsAndSyncSection';
import {
  GLOBAL_SPEED_DEFAULT_BPM,
  GLOBAL_SPEED_MAX_BPM,
  GLOBAL_SPEED_MIN_BPM,
  clampGlobalAnimationSpeed,
  describeEmergencyPattern,
  effectiveEmergencyPlayback,
  resolveLightTier,
  synchronizePresetsSpeed,
  type EmergencyControls,
  type EmergencyPresetId,
} from '../utils/emergencyConfiguration';
import { ResizableSection } from './ResizablePanels';
import { StudioSlider } from './StudioSlider';
import { ElsToNonElsConverterSection } from './ElsToNonElsConverterSection';
import type { ElsExtraCandidate, ElsExtraPickRequest, ElsExtraPreview, ElsVcfParsed } from '../utils/elsToNonEls';
import type { ElsConversionRequestOptions } from '../utils/emergencyLightsClient';

type LightsPanelTab = 'lights' | 'presets' | 'patterns' | 'convert';
const EMPTY_ELS_EXTRAS: ElsExtraCandidate[] = [];

export function EmergencyLightsPanel({ inspection, lights, selected, edits, scanning, busy, error, model, acknowledgeShared, matchShade,
  onAcknowledgeShared, onMatchShade, onSelect, onApply, onReset, onApplyChanges, onExportFullVehicle, onClose, onImport, onRescan,
  playbackEnabled, playbackMode, playbackStrength, onPlaybackEnabled, onPlaybackMode, onPlaybackStrength,
  controls, onControls, onSaveConfiguration, onLoadConfiguration, metaFiles = [], onRemoveMetaFile,
  elsVcf = null, onRemoveElsVcf, onConvertEls, onPreviewElsExtras, convertedSirens = [], onStatusMessage,
  viewportElsPick, onViewportElsPickHandled,
  nonElsShowcase = null, onLoadNonElsShowcase, onDownloadNonElsShowcaseZip }: {
  inspection: EmergencyInspection | null; lights: EmergencyLight[]; selected: string[]; edits: Record<string, string>;
  scanning: boolean; busy: boolean; error: string; model: string | null; acknowledgeShared: boolean;
  matchShade: boolean; onMatchShade: (value: boolean) => void;
  onAcknowledgeShared: (value: boolean) => void; onSelect: (ids: string[]) => void;
  onApply: (color: string) => void; onReset: () => void; onApplyChanges: () => void; onExportFullVehicle?: () => void;
  onClose: () => void; onImport: () => void; onRescan: () => void;
  playbackEnabled: boolean; playbackMode: EmergencyPlaybackMode;
  onPlaybackEnabled: (enabled: boolean) => void; onPlaybackMode: (mode: EmergencyPlaybackMode) => void;
  playbackStrength: number; onPlaybackStrength: (strength: number) => void;
  controls: EmergencyControls; onControls: (controls: EmergencyControls) => void;
  onSaveConfiguration: () => void; onLoadConfiguration: (file: File) => void;
  metaFiles?: string[]; onRemoveMetaFile?: (name: string) => void;
  elsVcf?: { name: string; parsed: ElsVcfParsed } | null;
  onRemoveElsVcf?: () => void;
  onConvertEls?: (options: ElsConversionRequestOptions) => void;
  onPreviewElsExtras?: (extras: ElsExtraPreview[]) => void;
  viewportElsPick?: ElsExtraPickRequest | null;
  onViewportElsPickHandled?: (request: ElsExtraPickRequest) => void;
  convertedSirens?: number[];
  onStatusMessage?: (message: string) => void;
  nonElsShowcase?: { available: boolean; title?: string; subtitle?: string; files?: string[]; extraFiles?: string[]; zipUrl?: string } | null;
  onLoadNonElsShowcase?: () => void;
  onDownloadNonElsShowcaseZip?: () => void;
}) {
  const [color, setColor] = useState('#0000FF');
  const [activeTab, setActiveTab] = useState<LightsPanelTab>('lights');
  const [zoneFilter, setZoneFilter] = useState<'all' | 'upper' | 'lower' | 'Roof' | 'Front' | 'Rear'>('all');
  const [selectedPresets, setSelectedPresets] = useState<EmergencyPresetId[]>([]);

  const chosen = lights.filter(l => selected.includes(l.id));
  const editable = chosen.length > 0 && chosen.every(l => l.editable);
  const shared = chosen.some(l => l.shared);
  const disabled = busy || scanning;
  const previewLights = emergencyPlaybackLights(lights);
  const sirenLights = useMemo(() => lights.filter(l => l.kind === 'siren'), [lights]);
  const occupiedSirenSlots = useMemo(() => sirenLights.flatMap(light => light.sirenIndex ? [light.sirenIndex] : []), [sirenLights]);
  const editableSirens = useMemo(() => sirenLights.filter(l => l.configuration?.editable), [sirenLights]);
  const controlDraft = controls.edits.length > 0 || controls.bpm !== undefined;
  const groups = [...new Set(lights.flatMap(light => light.configuration?.group === undefined ? [] : [light.configuration.group]))].sort((a, b) => a - b);
  const sharedDraft = controlDraft && (controls.bpm !== undefined ? lights.some(light => light.kind === 'siren' && light.shared) : controls.edits.some(edit => lights.find(light => light.id === edit.id)?.shared));
  const elsExtraCount = inspection?.elsExtras?.length ?? 0;
  const activeElsPick = viewportElsPick?.assetFingerprint === inspection?.assetFingerprint ? viewportElsPick : null;
  const baseBpm = clampGlobalAnimationSpeed(inspection?.sequencerBpm ?? sirenLights[0]?.playback?.bpm ?? GLOBAL_SPEED_DEFAULT_BPM);
  const activeBpm = controls.bpm ?? baseBpm;
  const canGlobalSpeed = !disabled && sirenLights.length > 0 && sirenLights.every(light => light.configuration?.editable);

  // Reset multi-preset selection and auto-open Convert tab on a newly scanned asset.
  useEffect(() => {
    setSelectedPresets([]);
    if (inspection && elsExtraCount > 0 && sirenLights.length === 0 && inspection.elsExtras?.some(e => e.emissive)) {
      setActiveTab('convert');
    }
  }, [inspection?.assetFingerprint]);

  useEffect(() => {
    if (activeElsPick) setActiveTab('convert');
  }, [activeElsPick]);

  const filteredLights = useMemo(() => {
    if (zoneFilter === 'all') return lights;
    return lights.filter(light => {
      if (zoneFilter === 'upper' || zoneFilter === 'lower') {
        return resolveLightTier(light, sirenLights) === zoneFilter;
      }
      return light.zone === zoneFilter;
    });
  }, [lights, sirenLights, zoneFilter]);

  const selectByTier = (tier: 'upper' | 'lower') => {
    const ids = sirenLights.filter(l => l.editable && resolveLightTier(l, sirenLights) === tier).map(l => l.id);
    if (ids.length) onSelect(ids);
  };

  const handlePresetApplyControls = (
    nextControls: EmergencyControls,
    summary?: string,
    recommendedMode?: EmergencyPlaybackMode
  ) => {
    onControls(nextControls);
    if (recommendedMode) onPlaybackMode(recommendedMode);
    if (!playbackEnabled && previewLights.length > 0) onPlaybackEnabled(true);
    if (summary && onStatusMessage) onStatusMessage(summary);
  };

  const handleGlobalSpeedChange = (nextBpm: number) => {
    if (!canGlobalSpeed) return;
    const bpm = clampGlobalAnimationSpeed(nextBpm);
    if (selectedPresets.length > 0 && controls.edits.length === 0) {
      const synced = synchronizePresetsSpeed(selectedPresets, lights, controls, bpm, {
        selectedIds: selected,
        convertedSirens,
      });
      handlePresetApplyControls(synced.controls, synced.summary, synced.playbackMode);
      return;
    }
    onControls({ ...controls, bpm });
    if (onStatusMessage) {
      onStatusMessage(
        selectedPresets.length > 1
          ? `Synchronized ${selectedPresets.length} selected presets @ ${bpm} BPM.`
          : `Global animation speed set to ${bpm} BPM.`
      );
    }
  };

  const renderShowcaseCard = () => {
    if (!nonElsShowcase?.available || !onLoadNonElsShowcase) return null;
    return (
      <div className="rounded border border-[#4772B3]/60 bg-[#222833] px-2.5 py-2 space-y-1.5" data-testid="non-els-showcase-card">
        <div className="text-[11px] font-medium text-[#E5E5E5]">{nonElsShowcase.title || 'Converted Non-ELS Showcase'}</div>
        {nonElsShowcase.subtitle && <div className="text-[10px] text-[#B5C6E0]">{nonElsShowcase.subtitle}</div>}
        <div className="flex gap-1.5 pt-0.5">
          <button
            type="button"
            data-testid="load-non-els-showcase"
            disabled={disabled}
            onClick={onLoadNonElsShowcase}
            className="flex-1 px-2 py-1 rounded bg-[#4772B3] hover:bg-[#5684C4] disabled:opacity-40 text-white font-medium"
          >
            Load converted Mercedes
          </button>
          {onDownloadNonElsShowcaseZip && (
            <button
              type="button"
              data-testid="download-non-els-showcase-zip"
              disabled={disabled}
              onClick={onDownloadNonElsShowcaseZip}
              className="px-2 py-1 rounded bg-[#3D3D3D] hover:bg-[#4D4D4D] disabled:opacity-40 text-[#E5E5E5] inline-flex items-center gap-1"
              title="Download verified FiveM Non-ELS ZIP resource"
            >
              <Download size={11} />ZIP
            </button>
          )}
        </div>
      </div>
    );
  };

  return <section aria-label="Emergency Lights editor" className="h-full min-h-0 flex flex-col bg-[#282828] text-[#DDDDDD] text-[11px]">
    {/* Panel Header */}
    <div className="flex items-center gap-2 px-2.5 py-1.5 bg-[#303030] border-b border-[#181818] shrink-0">
      <Lightbulb size={13} className="text-[#FF8800] shrink-0" />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5">
          <h2 className="font-semibold leading-tight">Emergency Lights</h2>
          {inspection && (
            <span className="text-[9px] text-[#AAAAAA] truncate">
              {sirenLights.length}s{activeBpm ? ` · ${Math.round(activeBpm)} BPM` : ''}{inspection.sirenSettingId ? ` · #${inspection.sirenSettingId}` : ''}
            </span>
          )}
        </div>
        <p className="text-[10px] text-[#9A9A9A] truncate leading-tight">{model || 'No native vehicle imported'}</p>
      </div>
      <button type="button" aria-label="Close Emergency Lights" onClick={onClose} className="p-1 hover:bg-[#3D3D3D] rounded"><X size={13} /></button>
    </div>

    {/* Always-visible Compact Live Preview & Mode Control Strip */}
    {inspection && (
      <div className="px-2.5 py-1.5 bg-[#232323] border-b border-[#181818] space-y-1 shrink-0" data-testid="emergency-live-preview">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            data-testid="toggle-emergency-playback"
            aria-pressed={playbackEnabled}
            disabled={disabled || !previewLights.length}
            onClick={() => onPlaybackEnabled(!playbackEnabled)}
            className={`flex-1 flex items-center justify-center gap-1.5 rounded px-2 py-1 font-medium disabled:opacity-40 transition-colors ${
              playbackEnabled ? 'bg-[#4772B3] text-white' : 'bg-[#3D3D3D] hover:bg-[#4772B3] text-[#EEEEEE]'
            }`}
          >
            <Power size={12} />{playbackEnabled ? 'Turn lights off' : 'Turn lights on'}
          </button>
          <div className="flex rounded overflow-hidden border border-[#444444] bg-[#181818]" role="group" aria-label="Playback mode">
            <button
              type="button"
              data-testid="playback-mode-flashing"
              aria-pressed={playbackMode === 'flashing'}
              disabled={disabled || !previewLights.length}
              onClick={() => onPlaybackMode('flashing')}
              className={`px-2 py-1 text-[10px] font-medium disabled:opacity-40 ${
                playbackMode === 'flashing' ? 'bg-[#4772B3] text-white' : 'text-[#BBBBBB] hover:bg-[#303030]'
              }`}
            >
              Flashing
            </button>
            <button
              type="button"
              data-testid="playback-mode-steady"
              aria-pressed={playbackMode === 'steady'}
              disabled={disabled || !previewLights.length}
              onClick={() => onPlaybackMode('steady')}
              className={`px-2 py-1 text-[10px] font-medium disabled:opacity-40 ${
                playbackMode === 'steady' ? 'bg-[#FF8800] text-[#181818]' : 'text-[#BBBBBB] hover:bg-[#303030]'
              }`}
            >
              Steady
            </button>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-1.5 items-end">
          <StudioSlider
            label="Brightness"
            ariaLabel="Emergency preview brightness"
            min={0.5}
            max={6}
            step={0.5}
            value={playbackStrength}
            defaultValue={2}
            disabled={disabled || !previewLights.length}
            formatValue={(v) => `${v}×`}
            onChange={onPlaybackStrength}
          />
          <div data-testid="global-animation-speed-control">
            <StudioSlider
              label={selectedPresets.length > 1 ? `Speed (${selectedPresets.length})` : 'Global speed'}
              ariaLabel="Global animation speed"
              min={GLOBAL_SPEED_MIN_BPM}
              max={GLOBAL_SPEED_MAX_BPM}
              step={10}
              value={activeBpm}
              defaultValue={baseBpm}
              disabled={!canGlobalSpeed}
              accentColor="#38BDF8"
              formatValue={(v) => `${Math.round(v)} BPM`}
              onChange={handleGlobalSpeedChange}
            />
          </div>
        </div>
      </div>
    )}

    {/* Clean 4-Tab Navigation Bar */}
    <div className="grid grid-cols-4 bg-[#1E1E1E] border-b border-[#181818] shrink-0" role="tablist" aria-label="Emergency Lights sections">
      {([
        { id: 'lights', label: 'Lights', icon: Lightbulb, count: sirenLights.length || undefined },
        { id: 'presets', label: 'Presets', icon: Sparkles, count: undefined },
        { id: 'patterns', label: 'Patterns', icon: Sliders, count: controls.edits.length || undefined },
        { id: 'convert', label: 'Convert', icon: Wand2, count: elsExtraCount || undefined },
      ] as const).map(tab => {
        const Icon = tab.icon;
        const active = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            data-testid={`lights-tab-${tab.id}`}
            aria-selected={active}
            onClick={() => setActiveTab(tab.id)}
            className={`py-1.5 px-1 text-[10px] font-medium flex items-center justify-center gap-1 border-b-2 transition-colors ${
              active
                ? 'border-[#FF8800] bg-[#282828] text-white'
                : 'border-transparent text-[#AAAAAA] hover:text-[#E5E5E5] hover:bg-[#242424]'
            }`}
          >
            <Icon size={11} className={active ? 'text-[#FF8800]' : ''} />
            <span>{tab.label}</span>
            {tab.count !== undefined && tab.count > 0 && (
              <span className={`px-1 rounded text-[9px] leading-tight ${
                tab.id === 'convert' ? 'bg-[#FF8800]/25 text-[#FFB35C]' : 'bg-[#3D3D3D] text-[#DDDDDD]'
              }`}>{tab.count}</span>
            )}
          </button>
        );
      })}
    </div>

    {/* Tab Body */}
    <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-2">
      {scanning && <p role="status" className="text-[#A8C7FA]">Scanning original vehicle lights…</p>}
      {error && <p role="alert" className="text-amber-300 break-words flex gap-1"><AlertTriangle size={14} className="shrink-0" />{error}</p>}

      {/* Empty state: quick import + showcase right at top */}
      {!model && (
        <div className="space-y-2.5">
          <div className="flex gap-2">
            <button type="button" onClick={onImport} disabled={disabled} className="flex-1 px-2.5 py-1.5 rounded bg-[#3D3D3D] hover:bg-[#4772B3] disabled:opacity-40 font-medium">Import vehicle / META</button>
          </div>
          {renderShowcaseCard()}
        </div>
      )}

      {/* TAB 1: LIGHTS & COLOR */}
      {activeTab === 'lights' && inspection && <>
        {/* Quick spatial & group selection bar */}
        <div className="space-y-1">
          <div className="flex flex-wrap gap-1">
            {([
              { key: 'all', label: `All (${lights.length})` },
              { key: 'upper', label: 'Roof' },
              { key: 'lower', label: 'Lower' },
              { key: 'Front', label: 'Front' },
              { key: 'Rear', label: 'Rear' },
            ] as const).map(f => (
              <button
                key={f.key}
                type="button"
                onClick={() => setZoneFilter(f.key)}
                className={`px-1.5 py-0.5 rounded text-[10px] border ${
                  zoneFilter === f.key
                    ? 'bg-[#4772B3] border-[#6A97D8] text-white'
                    : 'bg-[#222222] border-[#404040] text-[#BBBBBB] hover:bg-[#303030]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-1 text-[10px]">
            <button type="button" disabled={disabled} onClick={() => onSelect(lights.filter(l => l.editable).map(l => l.id))} className="px-1.5 py-0.5 rounded bg-[#303030] hover:bg-[#4772B3] disabled:opacity-40">All</button>
            <button type="button" disabled={disabled} onClick={() => selectByTier('upper')} className="px-1.5 py-0.5 rounded bg-[#303030] hover:bg-[#4772B3] disabled:opacity-40">Roof</button>
            <button type="button" disabled={disabled} onClick={() => selectByTier('lower')} className="px-1.5 py-0.5 rounded bg-[#303030] hover:bg-[#4772B3] disabled:opacity-40">Lower</button>
            <button type="button" disabled={disabled} onClick={() => onSelect(lights.filter(l => l.editable && colorFamily(...colorRgb(l.sourceColor || l.color)) === 'Red').map(l => l.id))} className="px-1.5 py-0.5 rounded bg-[#303030] hover:bg-[#4772B3] disabled:opacity-40">Red</button>
            {groups.length > 0 && (
              <select aria-label="Select light group" value="" disabled={disabled} className="bg-[#181818] border border-[#444444] rounded px-1.5 py-0.5 text-[10px] min-w-0 ml-auto"
                onChange={event => onSelect(lights.filter(light => event.target.value === 'configured' ? light.configuration?.editable : event.target.value === 'emitters' ? previewLights.includes(light) : light.kind === 'siren' && light.configuration?.group === Number(event.target.value)).map(light => light.id))}>
                <option value="" disabled>Group…</option>
                <option value="configured">All configured sirens</option>
                <option value="emitters">All preview emitters</option>
                {groups.map(group => <option key={group} value={group}>Group {group}</option>)}
              </select>
            )}
            {selected.length > 0 && (
              <button type="button" disabled={disabled} onClick={() => onSelect([])} className="px-1.5 py-0.5 rounded bg-[#242424] text-[#AAAAAA] hover:text-white">Clear</button>
            )}
          </div>
        </div>

        {!filteredLights.length && <p className="text-[#AAAAAA] text-[10px] py-2">No lights in this zone filter.</p>}
        {!!filteredLights.length && (
          <ResizableSection id="emergency-light-list-height" label="Resize detected lights" defaultHeight={250} className="overflow-y-auto">
            <ul className="space-y-1" aria-label="Detected lights">
              {filteredLights.map(light => {
                const eff = effectiveEmergencyPlayback(light, controls);
                const isDisabled = controls.edits.find(edit => edit.id === light.id)?.enabled === false;
                const patternLabel = eff ? describeEmergencyPattern(eff.sequencer) : null;
                const isNewlyConverted = light.sirenIndex !== undefined && convertedSirens.includes(light.sirenIndex);
                return (
                  <li key={light.id} data-testid={`light-row-${light.id}`} className={`rounded border p-2 ${selected.includes(light.id) ? 'border-[#4772B3] bg-[#2D3A4D]' : 'border-[#3D3D3D] bg-[#222222]'}`}>
                    <div className="flex items-start gap-2">
                      <label title={[light.mechanisms.join(' · '), light.reason, light.file].filter(Boolean).join('\n')} className="flex gap-2 items-start cursor-pointer flex-1 min-w-0">
                        <input type="checkbox" aria-label={`Select ${light.label}`} checked={selected.includes(light.id)} disabled={disabled}
                          onChange={e => onSelect(e.target.checked ? [...selected, light.id] : selected.filter(id => id !== light.id))} className="mt-0.5 accent-[#4772B3]" />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-1 flex-wrap">
                            <span className="font-medium break-words text-[#EEEEEE]">{light.label}</span>
                            {light.zone && (
                              <span className={`px-1 py-0 rounded text-[9px] ${
                                light.zone === 'Roof'
                                  ? 'bg-[#4772B3]/30 text-[#A8C7FA]'
                                  : 'bg-[#FF8800]/20 text-[#FFB35C]'
                              }`}>{light.zone}</span>
                            )}
                            {isNewlyConverted && (
                              <span className="px-1 py-0 rounded text-[9px] bg-emerald-500/20 text-emerald-300">New</span>
                            )}
                          </span>
                          <span className="block text-[10px] text-[#AAAAAA] mt-0.5">
                            {patternLabel ? `${patternLabel}` : (light.editable ? 'Editable color' : 'Unsupported')}
                            {light.configuration?.group !== undefined ? ` · G${light.configuration.group}` : ''}
                          </span>
                        </span>
                      </label>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {light.configuration?.editable && (
                          <button
                            type="button"
                            aria-label={`Enable ${light.label}`}
                            aria-pressed={!isDisabled}
                            disabled={disabled}
                            onClick={() => {
                              const previous = controls.edits.find(edit => edit.id === light.id);
                              onControls({
                                ...controls,
                                edits: [
                                  ...controls.edits.filter(edit => edit.id !== light.id),
                                  { ...previous, id: light.id, enabled: isDisabled },
                                ],
                              });
                            }}
                            className={`text-[9px] px-1.5 py-0.5 rounded font-medium disabled:opacity-40 ${
                              isDisabled ? 'bg-[#303030] text-[#888888]' : 'bg-[#2C4735] text-emerald-300'
                            }`}
                          >
                            {isDisabled ? 'OFF' : 'ON'}
                          </button>
                        )}
                        <span aria-label={`Color ${edits[light.id] || light.color}`} className="w-4 h-4 rounded border border-[#888888]" style={{ backgroundColor: edits[light.id] || light.color }} />
                      </div>
                    </div>
                    {light.shared && <details className="mt-1 text-[10px]"><summary className="cursor-pointer text-blue-300">Shared users</summary>
                      <ul>{light.affected.map((user, index) => <li className="break-words" key={index}>{user}</li>)}</ul>
                    </details>}
                  </li>
                );
              })}
            </ul>
          </ResizableSection>
        )}

        {/* Compact Color Editor */}
        <div className="rounded border border-[#404040] bg-[#222222] p-2.5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[#EEEEEE]">Light Color</span>
            <span className="text-[10px] text-[#AAAAAA]" aria-live="polite">{selected.length} selected</span>
          </div>
          <div className="flex flex-wrap gap-1">{EMERGENCY_COLORS.map(preset => <button type="button" key={preset.name} disabled={disabled}
            aria-pressed={color === preset.color} onClick={() => setColor(preset.color)} className={`px-2 py-1 rounded border flex gap-1.5 items-center text-[10px] ${color === preset.color ? 'border-[#8AADE0] bg-[#3D3D3D]' : 'border-[#484848] bg-[#282828]'}`}>
            <span className="w-2 h-2 rounded-full border border-white/30" style={{ backgroundColor: preset.color }} />{preset.name}</button>)}</div>
          <label className="flex items-center justify-between text-[10px]">Custom color <input aria-label="Light color" type="color" value={color} onChange={e => setColor(e.target.value.toUpperCase())} disabled={disabled} className="w-12 h-6 bg-[#181818] cursor-pointer rounded" /></label>
          <label title="Match the existing target shade. Colored shading is flattened; alpha and flash timing stay unchanged." className="flex gap-2 text-[10px]"><input type="checkbox" checked={matchShade} onChange={e => onMatchShade(e.target.checked)} disabled={disabled} />Match shade and brightness</label>
          {(shared || sharedDraft || lights.some(light => light.kind === 'siren' && light.shared) || Object.keys(edits).some(id => lights.find(l => l.id === id)?.shared)) && <label className="flex gap-2 text-amber-200 text-[10px]"><input type="checkbox" checked={acknowledgeShared} onChange={e => onAcknowledgeShared(e.target.checked)} disabled={disabled} />I understand this changes every listed shared user.</label>}
          {chosen.some(l => !l.editable) && <p className="text-amber-200 text-[10px]">Select editable lights to change colors.</p>}
          <button type="button" disabled={disabled || !editable || (shared && !acknowledgeShared)} onClick={() => onApply(color)} className="w-full px-3 py-1.5 rounded bg-[#4772B3] hover:bg-[#5684C4] disabled:opacity-40 text-white font-medium">Preview color on selected lights</button>
        </div>
      </>}

      {/* TAB 2: PRESETS & COMPLETE SYNC */}
      {activeTab === 'presets' && (
        <EmergencyPresetsAndSyncSection
          lights={lights}
          selected={selected}
          controls={controls}
          convertedSirens={convertedSirens}
          disabled={disabled}
          globalSpeedBpm={activeBpm}
          globalSpeedLocked={controls.bpm !== undefined}
          selectedPresets={selectedPresets}
          onSelectedPresetsChange={setSelectedPresets}
          onApplyControls={handlePresetApplyControls}
        />
      )}

      {/* TAB 3: PATTERNS & 32-STEP TIMING */}
      {activeTab === 'patterns' && inspection && (
        <div className="space-y-2">
          <EmergencyPatternControls lights={lights} selected={selected} controls={controls} disabled={disabled} onChange={onControls} onSelect={onSelect} />
        </div>
      )}

      {/* TAB 4: CONVERT ELS & FILES */}
        <div hidden={activeTab !== 'convert'} className="space-y-2.5">
          {model && (
            <div className="flex gap-2">
              <button type="button" onClick={onImport} disabled={disabled} className="flex-1 px-2 py-1.5 rounded bg-[#3D3D3D] hover:bg-[#4772B3] disabled:opacity-40">Import files / META</button>
              <button type="button" onClick={onRescan} disabled={disabled || !model || !!Object.keys(edits).length || controlDraft} title="Reset drafts before rescanning" className="px-2.5 py-1.5 rounded bg-[#3D3D3D] hover:bg-[#4772B3] disabled:opacity-40">Rescan</button>
            </div>
          )}

          {model && renderShowcaseCard()}

          {inspection && onConvertEls && ((inspection.elsExtras?.length ?? 0) > 0 || elsVcf) && (
            <ElsToNonElsConverterSection
              key={inspection.assetFingerprint}
              extras={inspection.elsExtras || EMPTY_ELS_EXTRAS}
              elsVcf={elsVcf}
              existingSirens={inspection.elsOccupiedSirenSlots ?? occupiedSirenSlots}
              existingSirenSettingId={inspection.sirenSettingId}
              existingBpm={inspection.sequencerBpm}
              disabled={disabled}
              busy={busy}
              active={activeTab === 'convert'}
              defaultExpanded={true}
              viewportPick={activeElsPick}
              onViewportPickHandled={onViewportElsPickHandled}
              onRemoveElsVcf={onRemoveElsVcf}
              onPreviewExtras={onPreviewElsExtras}
              onConvert={onConvertEls}
            />
          )}

          {inspection && !elsExtraCount && !elsVcf && (
            <div className="rounded border border-emerald-500/30 bg-emerald-950/20 px-2.5 py-2 text-[10px] text-emerald-200">
              All vehicle sirens are converted and ready for Non-ELS presets and export.
            </div>
          )}

          {metaFiles.length > 0 && (
            <div className="rounded border border-[#3D3D3D] bg-[#222222] px-2 py-1.5 space-y-1" data-testid="loaded-meta-files">
              <div className="text-[10px] text-[#9A9A9A] uppercase tracking-wider">Loaded META ({metaFiles.length})</div>
              <div className="flex flex-wrap gap-1">
                {metaFiles.map(name => (
                  <span key={name} className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#303030] border border-[#444444] text-[10px] text-[#E0E0E0] font-mono">
                    <span className="truncate max-w-[160px]" title={name}>{name}</span>
                    {onRemoveMetaFile && (
                      <button
                        type="button"
                        aria-label={`Remove ${name}`}
                        disabled={disabled}
                        onClick={() => onRemoveMetaFile(name)}
                        className="text-[#999999] hover:text-white disabled:opacity-40"
                      >
                        <X size={10} />
                      </button>
                    )}
                  </span>
                ))}
              </div>
            </div>
          )}

          {inspection && (
            <>
              <div className="flex gap-2">
                <button type="button" disabled={disabled} onClick={onSaveConfiguration} className="flex-1 px-2 py-1.5 rounded bg-[#3D3D3D] hover:bg-[#4D4D4D] disabled:opacity-40">Save preset JSON</button>
                <label className={`flex-1 px-2 py-1.5 rounded bg-[#3D3D3D] hover:bg-[#4D4D4D] text-center cursor-pointer ${disabled ? 'opacity-40' : ''}`}>Load preset JSON<input type="file" aria-label="Load lighting configuration" accept=".json,application/json" disabled={disabled} className="sr-only" onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) onLoadConfiguration(file); }} /></label>
              </div>
              <details className="rounded border border-[#444444] p-2 text-[10px] text-[#BBBBBB]">
                <summary className="cursor-pointer text-amber-200">Support &amp; detection details</summary>
                <ul className="list-disc pl-4 mt-1 space-y-1">{[...new Set([...(inspection.warnings || []), ...inspection.missingFiles.map(file => `Required: ${file}`),
                  ...lights.filter(light => light.configuration?.reason).map(light => `${light.label}: ${light.configuration!.reason}`),
                  ...lights.filter(light => !light.partIds?.length && light.kind === 'siren').map(light => `${light.label}: no verified visible emissive mesh; configuration only.`),
                  ...(previewLights.some(light => light.partIds?.some(part => previewLights.some(other => other.kind === 'siren' && light.kind === 'siren' && other.id !== light.id && other.partIds?.includes(part)))) ? ['Multiple sirens share a mesh. Preview combines active channels on that mesh; independent sub-mesh flashing requires separate authored geometry.'] : [])])].map((message, index) => <li key={index}>{message}</li>)}</ul>
              </details>
              {(inspection.missingFiles.length > 0 || lights.some(light => light.kind === 'texture' && !light.editable)) && <details className="rounded border border-amber-500/40 p-2 text-amber-200 text-[10px]">
                <summary className="cursor-pointer">Some light surfaces need attention</summary>
                <p className="mt-1">Surface colors come from their actual textures. META color alone does not recolor them.</p>
                <ul className="mt-1 list-disc pl-4 space-y-1">{inspection.missingFiles.map((file, i) => <li key={`missing-${i}`}>Required: {file}</li>)}
                  {lights.filter(light => light.kind === 'texture' && !light.editable).map(light => <li key={light.id}>{light.label}: {light.reason}</li>)}</ul>
              </details>}
            </>
          )}
        </div>
    </div>

    {/* Footer Export Bar */}
    <div className="border-t border-[#404040] px-2 py-1.5 space-y-1 shrink-0 bg-[#242424]">
      <div className="flex gap-1.5">
        <button type="button" onClick={() => { setSelectedPresets([]); onReset(); }} disabled={disabled || (!Object.keys(edits).length && !controlDraft && !selectedPresets.length)} className="px-2 py-1 rounded bg-[#3D3D3D] hover:bg-[#4D4D4D] disabled:opacity-40 flex gap-1 items-center"><RotateCcw size={11} />Reset preview</button>
        <button type="button" onClick={onApplyChanges} disabled={disabled || (!Object.keys(edits).length && !controlDraft)} className="flex-1 px-2 py-1 rounded bg-[#4772B3] hover:bg-[#5684C4] disabled:opacity-40 text-white font-semibold flex gap-1 justify-center items-center"><Check size={11} />Apply light changes</button>
      </div>
      {onExportFullVehicle && (
        <button
          type="button"
          data-testid="export-full-vehicle"
          onClick={onExportFullVehicle}
          title={Object.keys(edits).length || controlDraft ? 'Apply or reset the preview before exporting.' : 'Export the current FiveM vehicle resource.'}
          disabled={disabled || !model || Boolean(Object.keys(edits).length || controlDraft)}
          className="w-full px-2.5 py-1 rounded bg-[#3D3D3D] hover:bg-[#4D4D4D] disabled:opacity-40 text-[#E6E6E6] font-medium flex gap-1.5 justify-center items-center"
        >
          <Download size={12} />
          <span>{busy ? 'Validating vehicle…' : 'Export full vehicle (YFT + YTD + META)'}</span>
        </button>
      )}
    </div>
  </section>;
}
