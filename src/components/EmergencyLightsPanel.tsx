import React, { useState } from 'react';
import { AlertTriangle, Download, Lightbulb, Power, RotateCcw, X } from 'lucide-react';
import { emergencyPlaybackLights, type EmergencyPlaybackMode } from '../utils/emergencyPlayback';
import { EMERGENCY_COLORS, colorFamily, colorRgb, type EmergencyInspection, type EmergencyLight } from '../utils/emergencyLights';
import { EmergencyPatternControls } from './EmergencyPatternControls';
import type { EmergencyControls } from '../utils/emergencyConfiguration';
import { ResizableSection } from './ResizablePanels';
import { StudioSlider } from './StudioSlider';

export function EmergencyLightsPanel({ inspection, lights, selected, edits, scanning, busy, error, model, acknowledgeShared, matchShade,
  onAcknowledgeShared, onMatchShade, onSelect, onApply, onReset, onExport, onClose, onImport, onRescan,
  playbackEnabled, playbackMode, playbackStrength, onPlaybackEnabled, onPlaybackMode, onPlaybackStrength,
  controls, onControls, onSaveConfiguration, onLoadConfiguration }: {
  inspection: EmergencyInspection | null; lights: EmergencyLight[]; selected: string[]; edits: Record<string, string>;
  scanning: boolean; busy: boolean; error: string; model: string | null; acknowledgeShared: boolean;
  matchShade: boolean; onMatchShade: (value: boolean) => void;
  onAcknowledgeShared: (value: boolean) => void; onSelect: (ids: string[]) => void;
  onApply: (color: string) => void; onReset: () => void; onExport: () => void;
  onClose: () => void; onImport: () => void; onRescan: () => void;
  playbackEnabled: boolean; playbackMode: EmergencyPlaybackMode;
  onPlaybackEnabled: (enabled: boolean) => void; onPlaybackMode: (mode: EmergencyPlaybackMode) => void;
  playbackStrength: number; onPlaybackStrength: (strength: number) => void;
  controls: EmergencyControls; onControls: (controls: EmergencyControls) => void;
  onSaveConfiguration: () => void; onLoadConfiguration: (file: File) => void;
}) {
  const [color, setColor] = useState('#0000FF');
  const chosen = lights.filter(l => selected.includes(l.id)), editable = chosen.length > 0 && chosen.every(l => l.editable);
  const shared = chosen.some(l => l.shared), disabled = busy || scanning;
  const previewLights = emergencyPlaybackLights(lights);
  const controlDraft = controls.edits.length > 0 || controls.bpm !== undefined;
  const groups = [...new Set(lights.flatMap(light => light.configuration?.group === undefined ? [] : [light.configuration.group]))].sort((a, b) => a - b);
  const sharedDraft = controlDraft && (controls.bpm !== undefined ? lights.some(light => light.kind === 'siren' && light.shared) : controls.edits.some(edit => lights.find(light => light.id === edit.id)?.shared));
  return <section aria-label="Emergency Lights editor" className="h-full min-h-0 flex flex-col bg-[#282828] text-[#DDDDDD] text-[11px]">
    <div className="flex items-center gap-2 px-3 py-2 bg-[#303030] border-b border-[#181818] shrink-0">
      <Lightbulb size={14} className="text-[#FF8800]" /><h2 className="font-semibold flex-1">Emergency Lights</h2>
      <button type="button" aria-label="Close Emergency Lights" onClick={onClose} className="p-1 hover:bg-[#3D3D3D]"><X size={14} /></button>
    </div>
    <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3">
      <p className="text-[#BBBBBB]">Select lights in 3D or below.</p>
      <p className="truncate text-[#AAAAAA]">{model || 'No native vehicle imported'}</p>
      <div className="flex gap-2">
        <button type="button" onClick={onImport} disabled={disabled} className="px-2 py-1 rounded bg-[#3D3D3D] hover:bg-[#4772B3] disabled:opacity-40">Import files / META</button>
        <button type="button" onClick={onRescan} disabled={disabled || !model || !!Object.keys(edits).length || controlDraft} title="Reset drafts before rescanning" className="px-2 py-1 rounded bg-[#3D3D3D] hover:bg-[#4772B3] disabled:opacity-40">Rescan</button>
      </div>
      {scanning && <p role="status">Scanning original vehicle lights…</p>}
      {error && <p role="alert" className="text-amber-300 break-words flex gap-1"><AlertTriangle size={14} className="shrink-0" />{error}</p>}
      {inspection && <>
        <button type="button" disabled={disabled} onClick={() => onSelect(lights.filter(l => l.editable
          && colorFamily(...colorRgb(l.sourceColor || l.color)) === 'Red').map(l => l.id))}
          className="w-full px-2 py-1.5 rounded bg-[#3D3D3D] hover:bg-[#4772B3] disabled:opacity-40">Select red lights + appearance</button>
        <div className="flex items-center justify-between"><span>{lights.length} bindings · {lights.filter(l => l.editable).length} editable</span>
          <button type="button" disabled={disabled} onClick={() => onSelect(lights.filter(l => l.editable).map(l => l.id))} className="text-blue-300 hover:underline">Select editable</button></div>
        {!lights.length && <p>No lights found.</p>}
        <label className="flex items-center justify-between gap-2">Select group<select aria-label="Select light group" value="" disabled={disabled} className="bg-[#181818] border border-[#484848] rounded px-2 py-1 min-w-0"
          onChange={event => onSelect(lights.filter(light => event.target.value === 'configured' ? light.configuration?.editable : event.target.value === 'emitters' ? previewLights.includes(light) : light.kind === 'siren' && light.configuration?.group === Number(event.target.value)).map(light => light.id))}>
          <option value="" disabled>Choose…</option><option value="configured">All configured sirens</option><option value="emitters">All preview emitters</option>{groups.map(group => <option key={group} value={group}>Original group {group}</option>)}</select></label>
        <details className="rounded border border-[#484848] p-2 text-[10px] text-[#BBBBBB]">
          <summary className="cursor-pointer text-amber-200">Support & detection details</summary>
          <ul className="list-disc pl-4 mt-1 space-y-1">{[...new Set([...(inspection.warnings || []), ...inspection.missingFiles.map(file => `Required: ${file}`),
            ...lights.filter(light => light.configuration?.reason).map(light => `${light.label}: ${light.configuration!.reason}`),
            ...lights.filter(light => !light.partIds?.length && light.kind === 'siren').map(light => `${light.label}: no verified visible emissive mesh; configuration only.`),
            ...(previewLights.some(light => light.partIds?.some(part => previewLights.some(other => other.kind === 'siren' && light.kind === 'siren' && other.id !== light.id && other.partIds?.includes(part)))) ? ['Multiple sirens share a mesh. Preview combines active channels on that mesh; independent sub-mesh flashing requires separate authored geometry.'] : [])])].map((message, index) => <li key={index}>{message}</li>)}</ul>
        </details>
        {(inspection.missingFiles.length > 0 || lights.some(light => light.kind === 'texture' && !light.editable)) && <details className="rounded border border-amber-500/40 p-2 text-amber-200">
          <summary className="cursor-pointer">Some light surfaces need attention</summary>
          <p className="mt-1">Surface colors come from their actual textures. META color alone does not recolor them.</p>
          <ul className="mt-1 list-disc pl-4 space-y-1">{inspection.missingFiles.map((file, i) => <li key={`missing-${i}`}>Required: {file}</li>)}
            {lights.filter(light => light.kind === 'texture' && !light.editable).map(light => <li key={light.id}>{light.label}: {light.reason}</li>)}</ul>
        </details>}
        {!!lights.length && <ResizableSection id="emergency-light-list-height" label="Resize detected lights" defaultHeight={256} className="overflow-y-auto">
        <ul className="space-y-1" aria-label="Detected lights">{lights.map(light => <li key={light.id} className={`rounded border p-2 ${selected.includes(light.id) ? 'border-[#4772B3] bg-[#303D50]' : 'border-[#444444] bg-[#242424]'}`}>
          <label title={[light.mechanisms.join(' · '), light.reason, light.file].filter(Boolean).join('\n')} className="flex gap-2 items-start cursor-pointer">
            <input type="checkbox" aria-label={`Select ${light.label}`} checked={selected.includes(light.id)} disabled={disabled}
              onChange={e => onSelect(e.target.checked ? [...selected, light.id] : selected.filter(id => id !== light.id))} className="mt-0.5 accent-[#4772B3]" />
            <span className="min-w-0 flex-1"><span className="font-medium break-words">{light.label}</span>
              <span className="block text-[10px] text-[#BBBBBB]">{light.editable ? 'Editable color' : 'Unsupported color'}{light.configuration?.editable ? ' · Flash controls' : ''}{light.configuration?.group !== undefined ? ` · Group ${light.configuration.group}` : ''}</span></span>
            <span aria-label={`Color ${edits[light.id] || light.color}`} className="w-4 h-4 rounded border border-[#888888] shrink-0" style={{ backgroundColor: edits[light.id] || light.color }} />
          </label>
          {light.configuration?.editable && <button type="button" aria-label={`Enable ${light.label}`} aria-pressed={controls.edits.find(edit => edit.id === light.id)?.enabled !== false} disabled={disabled}
            onClick={() => { const previous = controls.edits.find(edit => edit.id === light.id); onControls({ ...controls, edits: [...controls.edits.filter(edit => edit.id !== light.id), { ...previous, id: light.id, enabled: previous?.enabled === false }] }); }}
            className="text-[10px] px-2 py-0.5 rounded bg-[#3D3D3D] mt-1 disabled:opacity-40">{controls.edits.find(edit => edit.id === light.id)?.enabled === false ? 'Disabled' : 'Enabled'}</button>}
          {light.shared && <details className="mt-1 text-[10px]"><summary className="cursor-pointer text-blue-300">Shared users</summary>
            <ul>{light.affected.map((user, index) => <li className="break-words" key={index}>{user}</li>)}</ul>
          </details>}
        </li>)}</ul></ResizableSection>}
        <div className="border-t border-[#444444] pt-3 space-y-2">
          <p className="font-medium" aria-live="polite">{selected.length} selected</p>
          <div className="flex flex-wrap gap-1">{EMERGENCY_COLORS.map(preset => <button type="button" key={preset.name} disabled={disabled}
            aria-pressed={color === preset.color} onClick={() => setColor(preset.color)} className={`px-2 py-1 rounded border flex gap-1.5 items-center ${color === preset.color ? 'border-[#8AADE0] bg-[#3D3D3D]' : 'border-[#555555]'}`}>
            <span className="w-2 h-2 rounded-full border border-white/30" style={{ backgroundColor: preset.color }} />{preset.name}</button>)}</div>
          <label className="flex items-center justify-between">Custom color <input aria-label="Light color" type="color" value={color} onChange={e => setColor(e.target.value.toUpperCase())} disabled={disabled} className="w-12 h-7 bg-[#181818] cursor-pointer" /></label>
          <label title="Match the existing target shade. Colored shading is flattened; alpha and flash timing stay unchanged." className="flex gap-2"><input type="checkbox" checked={matchShade} onChange={e => onMatchShade(e.target.checked)} disabled={disabled} />Match shade and brightness</label>
          {(shared || sharedDraft || lights.some(light => light.kind === 'siren' && light.shared) || Object.keys(edits).some(id => lights.find(l => l.id === id)?.shared)) && <label className="flex gap-2 text-amber-200"><input type="checkbox" checked={acknowledgeShared} onChange={e => onAcknowledgeShared(e.target.checked)} disabled={disabled} />I understand this changes every listed shared user.</label>}
          {chosen.some(l => !l.editable) && <p className="text-amber-200">Select editable lights to change colors.</p>}
          <button type="button" disabled={disabled || !editable || (shared && !acknowledgeShared)} onClick={() => onApply(color)} className="w-full px-3 py-1.5 rounded bg-[#4772B3] hover:bg-[#5684C4] disabled:opacity-40 text-white">Apply to selected</button>
        </div>
        <fieldset className="border border-[#484848] rounded p-2 space-y-2" data-testid="emergency-live-preview">
          <legend className="px-1 font-semibold text-[#EEEEEE]">Live 3D preview</legend>
          <button type="button" data-testid="toggle-emergency-playback" aria-pressed={playbackEnabled} disabled={disabled || !previewLights.length}
            onClick={() => onPlaybackEnabled(!playbackEnabled)} className={`w-full flex items-center justify-center gap-2 rounded px-3 py-2 font-medium disabled:opacity-40 ${playbackEnabled ? 'bg-[#4772B3] text-white' : 'bg-[#3D3D3D] hover:bg-[#4772B3]'}`}>
            <Power size={14} />{playbackEnabled ? 'Turn lights off' : 'Turn lights on'}
          </button>
          <label className="flex items-center justify-between gap-2">Playback mode<select aria-label="Emergency playback mode" value={playbackMode} disabled={disabled || !previewLights.length}
            onChange={event => onPlaybackMode(event.target.value as EmergencyPlaybackMode)} className="bg-[#181818] border border-[#484848] rounded px-2 py-1"><option value="flashing">Flashing</option><option value="steady">Steady inspection</option></select></label>
          <StudioSlider
            label="Preview brightness"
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
          {!previewLights.length && <p className="text-[#BBBBBB]" role="status">No preview lights found.</p>}
        </fieldset>
        <EmergencyPatternControls lights={lights} selected={selected} controls={controls} disabled={disabled} onChange={onControls} />
        <div className="flex gap-2">
          <button type="button" disabled={disabled} onClick={onSaveConfiguration} className="flex-1 px-2 py-1.5 rounded bg-[#3D3D3D] disabled:opacity-40">Save configuration</button>
          <label className={`flex-1 px-2 py-1.5 rounded bg-[#3D3D3D] text-center cursor-pointer ${disabled ? 'opacity-40' : ''}`}>Load configuration<input type="file" aria-label="Load lighting configuration" accept=".json,application/json" disabled={disabled} className="sr-only" onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) onLoadConfiguration(file); }} /></label>
        </div>
      </>}
    </div>
    <p className="px-2 pt-2 text-[10px] text-[#BBBBBB] shrink-0">Export updates changed light files only. Apply over the complete original resource.</p>
    <div className="border-t border-[#444444] p-2 flex gap-2 shrink-0">
      <button type="button" onClick={onReset} disabled={disabled || !Object.keys(edits).length} className="px-2 py-1.5 rounded bg-[#3D3D3D] disabled:opacity-40 flex gap-1 items-center"><RotateCcw size={12} />Reset colors</button>
      <button type="button" onClick={onExport} disabled={disabled || (!Object.keys(edits).length && !controlDraft)} className="flex-1 px-2 py-1.5 rounded bg-[#4772B3] hover:bg-[#5684C4] disabled:opacity-40 text-white flex gap-1 justify-center items-center"><Download size={12} />{busy ? 'Validating…' : 'Export light changes'}</button>
    </div>
  </section>;
}
