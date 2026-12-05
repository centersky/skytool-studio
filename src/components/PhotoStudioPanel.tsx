import React from 'react';
import { Camera, Power, X, Focus, AlertTriangle } from 'lucide-react';
import { photoDimensions, type PhotoSettings, type PhotoView } from '../utils/photoStudio';
import { OfflinePhotoRender } from './OfflinePhotoRender';
import { StudioSlider } from './StudioSlider';

export function PhotoStudioPanel({ settings, onChange, onView, onCapture, onClose, busy, error, message, selectedName, canUseBeacons, onOfflineSnapshot }: {
  settings: PhotoSettings; onChange: (patch: Partial<PhotoSettings>) => void; onView: (view: PhotoView) => void;
  onCapture: () => void; onClose: () => void; busy: boolean; error: string; message: string;
  selectedName: string; canUseBeacons: boolean;
  onOfflineSnapshot: (signal: AbortSignal) => Promise<Uint8Array>;
}) {
  const size = photoDimensions(settings);
  return <section aria-label="Photoshooting studio" className="h-full min-h-0 flex flex-col bg-[#282828] text-[#DDDDDD] text-[11px]">
    <div className="flex items-center gap-2 px-3 py-2 bg-[#303030] border-b border-[#181818] shrink-0">
      <Camera size={14} className="text-[#FF8800]" /><h2 className="flex-1 font-semibold">Photoshooting</h2>
      <button type="button" aria-label="Close Photoshooting" onClick={onClose} className="p-1 hover:bg-[#3D3D3D]"><X size={14} /></button>
    </div>
    <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-4">
      <div className="space-y-2">
        <label className="flex items-center justify-between gap-2">Background<select aria-label="Photo background" value={settings.background} disabled={busy} onChange={event => onChange({ background: event.target.value as PhotoSettings['background'] })} className="bg-[#181818] border border-[#484848] rounded px-2 py-1"><option value="garage">Detail garage</option><option value="studio">Dark studio</option></select></label>
        <StudioSlider
          label="Lighting"
          ariaLabel="Photo lighting"
          min={0.5}
          max={1.5}
          step={0.05}
          value={settings.light}
          defaultValue={1}
          disabled={busy}
          formatValue={(v) => `${Math.round(v * 100)}%`}
          onChange={(v) => onChange({ light: v })}
        />
      </div>
      <div className="space-y-2 border-t border-[#444444] pt-3">
        <h3 className="font-medium">Camera</h3>
        <div className="grid grid-cols-2 gap-1.5">{([
          ['front-quarter', 'Front ¾'], ['rear-quarter', 'Rear ¾'], ['front-left-quarter', 'Front left ¾'], ['rear-left-quarter', 'Rear left ¾'],
          ['front', 'Front'], ['rear', 'Rear'], ['side', 'Right side'], ['left', 'Left side'], ['detail', 'Detail'],
        ] as [PhotoView, string][]).map(([view, label]) => <button type="button" key={view} disabled={busy || (view === 'detail' && !selectedName)} onClick={() => onView(view)} className="rounded px-2 py-1.5 border border-[#484848] bg-[#303030] hover:bg-[#4772B3] disabled:opacity-40 flex items-center justify-center gap-1">{view === 'detail' && <Focus size={12} />}{label}</button>)}</div>
        <p className="text-[#999999]">Orbit / zoom · Click a part for detail</p>
        <p className="text-[#999999]">Camera-side walls open automatically. 32° photo lens.</p>
        <p className="truncate text-[#BBBBBB]" title={selectedName}>{selectedName || 'No part selected'}</p>
      </div>
      <div className="space-y-2 border-t border-[#444444] pt-3">
        <button type="button" aria-pressed={settings.beacons} aria-label="Photo beacons" disabled={busy || !canUseBeacons} onClick={() => onChange({ beacons: !settings.beacons })} className={`w-full rounded px-2 py-2 flex items-center justify-center gap-2 disabled:opacity-40 ${settings.beacons && canUseBeacons ? 'bg-[#4772B3] text-white' : 'bg-[#3D3D3D]'}`}><Power size={13} />Beacons {settings.beacons && canUseBeacons ? 'on' : 'off'}</button>
        {!canUseBeacons && <p className="text-[#999999]">No mapped emergency emitters</p>}
        {settings.beacons && canUseBeacons && (
          <StudioSlider
            label="Light strength"
            ariaLabel="Photo beacon strength"
            min={0.5}
            max={6}
            step={0.5}
            value={settings.beaconStrength}
            defaultValue={2}
            disabled={busy}
            accentColor="#FF8800"
            formatValue={(v) => `${v}×`}
            onChange={(v) => onChange({ beaconStrength: v })}
          />
        )}
      </div>
      <div className="space-y-2 border-t border-[#444444] pt-3">
        <label className="flex items-center justify-between gap-2">Frame<select aria-label="Photo aspect" disabled={busy} value={settings.aspect} onChange={event => onChange({ aspect: event.target.value as PhotoSettings['aspect'] })} className="bg-[#181818] border border-[#484848] rounded px-2 py-1"><option value="landscape">Landscape 16:9</option><option value="square">Square 1:1</option><option value="portrait">Portrait 3:4</option></select></label>
        <label className="flex items-center justify-between gap-2">Resolution<select aria-label="Photo resolution" disabled={busy} value={settings.resolution} onChange={event => onChange({ resolution: event.target.value as PhotoSettings['resolution'] })} className="bg-[#181818] border border-[#484848] rounded px-2 py-1"><option value="hd">HD</option><option value="4k">4K</option></select></label>
        <p className="font-mono text-[#999999]">PNG · {size.width} × {size.height}</p>
      </div>
      {error && <p role="alert" className="text-amber-300 flex gap-1 break-words"><AlertTriangle size={14} className="shrink-0" />{error}</p>}
      {message && <p role="status" className="text-[#A9BDDA] break-words">{message}</p>}
      <OfflinePhotoRender onSnapshot={onOfflineSnapshot} landscape={settings.aspect === 'landscape'} disabled={busy} />
    </div>
    <div className="p-3 border-t border-[#444444]"><button type="button" onClick={onCapture} disabled={busy} aria-busy={busy} className="w-full rounded bg-[#4772B3] hover:bg-[#5684C4] px-3 py-2 font-medium text-white disabled:opacity-50 flex items-center justify-center gap-2"><Camera size={14} />{busy ? 'Rendering…' : 'Capture PNG'}</button></div>
  </section>;
}
