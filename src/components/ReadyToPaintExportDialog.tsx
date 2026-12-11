import React, { useEffect, useRef, useState } from 'react';
import { Download, X } from 'lucide-react';
import type { PaintableTextureTarget } from '../utils/liveryUvMapper';
import { MODE_B_LIMITATION, type OriginalVehicleAsset, type ReadyToPaintRequest } from '../utils/readyToPaint';

export interface ReadyToPaintOptions {
  targets: string[];
  background: ReadyToPaintRequest['templateBackground'];
  resolution: ReadyToPaintRequest['templateResolution'];
  allowNewDictionary: boolean;
}

export function ReadyToPaintExportDialog({ targets, assets, activeTarget, editedSurfaceTargets = [], editedUvTargets = [], advancedEditCount = 0, hasEmergencyDrafts = false, metaCount = 0, onExportFullVehicle, onClose, onExport }: {
  targets: PaintableTextureTarget[]; assets: OriginalVehicleAsset[]; activeTarget: string | null;
  editedSurfaceTargets?: string[];
  advancedEditCount?: number;
  editedUvTargets?: string[];
  hasEmergencyDrafts?: boolean;
  metaCount?: number;
  onExportFullVehicle?: () => void;
  onClose: () => void; onExport: (options: ReadyToPaintOptions, signal: AbortSignal) => Promise<void>;
}) {
  const [capability, setCapability] = useState<{ modeA: boolean; advancedUv?: boolean; reason?: string } | null>(null);
  const [selected, setSelected] = useState<string[]>(() => [...new Set([...(activeTarget ? [activeTarget] : []), ...editedSurfaceTargets, ...editedUvTargets])]);
  const [background, setBackground] = useState<ReadyToPaintOptions['background']>('white');
  const [resolution, setResolution] = useState<ReadyToPaintOptions['resolution']>('original');
  const [allowNewDictionary, setAllowNewDictionary] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const running = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/vehicle-export/capabilities', { signal: controller.signal }).then((r) => r.json()).then(setCapability).catch((error) => { if (!controller.signal.aborted) setError(error.message); });
    return () => { controller.abort(); running.current?.abort(); };
  }, []);
  const hasBase = assets.some((asset) => /\.yft$/i.test(asset.name) && !/_hi\.yft$/i.test(asset.name));
  const hasDictionary = assets.some((asset) => /\.ytd$/i.test(asset.name));
  const run = async () => {
    setBusy(true); setError('');
    const controller = new AbortController(); running.current = controller;
    try { await onExport({ targets: selected, background, resolution, allowNewDictionary }, controller.signal); onClose(); }
    catch (error) { setError(error instanceof Error ? error.message : 'Export failed. No vehicle was downloaded.'); }
    finally { setBusy(false); }
  };
  return <div className="fixed inset-0 z-[100] bg-black/60 flex items-center justify-center p-4" onKeyDown={(event) => event.stopPropagation()}>
    <div role="dialog" aria-modal="true" aria-labelledby="ready-paint-title" className="w-full max-w-lg max-h-[calc(100dvh-2rem)] flex flex-col bg-[#282828] border border-[#444444] rounded shadow-2xl text-[#DDDDDD] text-xs">
      <div className="px-4 py-3 border-b border-[#444444] flex items-center justify-between shrink-0">
        <h2 id="ready-paint-title" className="font-semibold text-white">Export Ready-to-Paint Vehicle</h2>
        <button aria-label="Close export" onClick={onClose} className="p-1 hover:bg-[#444444] rounded"><X className="w-4 h-4" /></button>
      </div>
      <div className="p-4 space-y-4 overflow-y-auto min-h-0">
        <label className="block"><input type="radio" checked readOnly /> <strong>{advancedEditCount ? 'Advanced UV — Validated native edits' : 'Mode A — Preserve Existing UVs'}</strong></label>
        <p className="text-[#AAAAAA]">{advancedEditCount ? `Exports ${advancedEditCount} explicit native UV/material edit(s), modified supplied YFT files, native YTDs, matching templates and validation. Unrelated resource data is preserved.` : 'Exports original YFT files, native YTD dictionaries, livery PNGs, UV templates and an offline validation report.'}</p>
        <p className="text-[#AAAAAA]" title={MODE_B_LIMITATION}>General topology changes, new UV attributes and shader cloning remain unsupported.</p>
        {onExportFullVehicle && hasBase && (hasEmergencyDrafts || metaCount > 0) && (
          <div className="bg-[#1F2733] border border-[#4772B3] rounded p-2.5 space-y-2">
            <div className="font-semibold text-white">Complete FiveM Vehicle Resource (YFT + YTD + META)</div>
            <p className="text-[#CCCCCC] text-[11px]">
              {hasEmergencyDrafts
                ? 'Active Emergency Light / Non-ELS changes are ready. Export the full FiveM resource ZIP with stream/*.yft, stream/*.ytd, updated *.meta files, and fxmanifest.lua.'
                : `Bundle all supplied YFT, YTD, and ${metaCount} META file(s) with fxmanifest.lua in a single FiveM resource ZIP.`}
            </p>
            <button
              type="button"
              data-testid="dialog-export-full-vehicle"
              disabled={busy}
              onClick={() => { onClose(); onExportFullVehicle(); }}
              className="px-3 py-1.5 rounded bg-[#4772B3] hover:bg-[#5684C4] text-white font-semibold disabled:opacity-40 flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Full FiveM Vehicle ZIP</span>
            </button>
          </div>
        )}
        <div className="bg-[#202020] border border-[#3D3D3D] rounded p-2">
          <div className="text-white mb-1">Original vehicle assets</div>
          {assets.length ? assets.map((asset) => <div key={asset.name} className="font-mono text-[11px]">{asset.name}</div>) : <div>Import a native YFT first.</div>}
          {!hasBase && <p className="mt-2 text-amber-300">Import the base .yft. An _hi.yft alone is not a complete vehicle.</p>}
        </div>
        {!hasDictionary && <div className="space-y-2 text-amber-300">
          <p>Import the original YTD to retain all existing vehicle textures.</p>
          <label className="flex items-start gap-2"><input type="checkbox" disabled={busy} checked={allowNewDictionary} onChange={(event) => setAllowNewDictionary(event.target.checked)} />Create a new YTD (original textures are not included)</label>
        </div>}
        <fieldset disabled={busy} className="space-y-1 max-h-32 overflow-auto"><legend className="mb-1 text-white">Livery textures to replace</legend>
          {targets.map((target) => <label key={target.textureName} className="flex items-center gap-2"><input type="checkbox" checked={selected.includes(target.textureName)} onChange={(event) => setSelected((prev) => event.target.checked ? [...prev, target.textureName] : prev.filter((name) => name !== target.textureName))} />{target.textureName}{editedSurfaceTargets.includes(target.textureName) && <span className="text-amber-300">Shared color: {target.boneNames.join(', ')}</span>}</label>)}
        </fieldset>
        <div className="grid grid-cols-2 gap-3">
          <label>Template size<select disabled={busy} value={resolution} onChange={(event) => setResolution(event.target.value === 'original' ? 'original' : Number(event.target.value) as 2048 | 4096)} className="block w-full mt-1 p-1.5 bg-[#181818] border border-[#444444] rounded"><option value="original">Texture resolution</option><option value="2048">2048 px</option><option value="4096">4096 px</option></select></label>
          <label>Template background<select disabled={busy} value={background} onChange={(event) => setBackground(event.target.value as 'white' | 'transparent')} className="block w-full mt-1 p-1.5 bg-[#181818] border border-[#444444] rounded"><option value="white">White</option><option value="transparent">Transparent</option></select></label>
        </div>
        <p className="text-[#AAAAAA]">Only checked livery textures are replaced. All other textures and their mipmaps stay intact in the original YTD. The UV template is exported as a separate PNG.</p>
        {capability && !capability.modeA && <p role="alert" className="text-amber-300 break-words">{capability.reason}</p>}
        {advancedEditCount > 0 && capability && !capability.advancedUv && <p role="alert" className="text-amber-300">Update the native UV inspector with scripts/setup-asset-export.ps1 before exporting edited models.</p>}
        {error && <p role="alert" className="text-red-300 break-words">{error}</p>}
        <p className="text-[#999999] text-[11px]">CodeWalker.Core validates files offline. OpenIV, CodeWalker GUI and FiveM runtime checks remain separate.</p>
      </div>
      <div className="px-4 py-3 border-t border-[#444444] flex justify-end gap-2 shrink-0">
        <button onClick={onClose} className="px-3 py-1.5 rounded bg-[#3D3D3D]">{busy ? 'Cancel' : 'Close'}</button>
        <button data-testid="export-ready-paint-zip" disabled={busy || !hasBase || (!hasDictionary && !allowNewDictionary) || !selected.length || !capability?.modeA || (advancedEditCount > 0 && !capability?.advancedUv)} onClick={run} className="px-3 py-1.5 rounded bg-[#4772B3] hover:bg-[#5684C4] text-white disabled:opacity-40 flex gap-2 items-center"><Download className="w-4 h-4" />{busy ? 'Validating assets…' : 'Export vehicle ZIP'}</button>
      </div>
    </div>
  </div>;
}
