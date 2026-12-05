import React, { useEffect, useMemo, useState } from 'react';
import type { UvMappablePart, VehicleUvLayoutAnalysis } from '../utils/liveryUvMapper';
import type { YtdTextureEntry } from '../utils/rageFormats';
import { getSharedSurfaceTargets } from '../utils/surfaceTextures';
import { normalizeTextureTarget } from '../utils/uvTemplateRenderer';

export function SurfaceMaterialControls({ parts, entries, selectedPartId, activeTarget, analysis, colors, focused, onSelectPart, onFocus, onColor }: {
  parts: UvMappablePart[]; entries: YtdTextureEntry[]; selectedPartId: string; analysis: VehicleUvLayoutAnalysis | null;
  activeTarget: string | undefined;
  colors: Record<string, string>; focused: boolean; onSelectPart: (id: string) => void;
  onFocus: (id: string | null) => void; onColor: (id: string, color: string) => void;
}) {
  const targets = useMemo(() => getSharedSurfaceTargets(parts), [parts]);
  const available = parts.filter((part) => part.isLiveryPaint || targets.some((target) => target.partIds.includes(part.id)));
  const part = available.find((part) => part.id === selectedPartId);
  const texture = part?.liveryTextureName || part?.diffuseTextureName || '';
  const sharedTarget = targets.find((target) => target.partIds.includes(selectedPartId));
  const source = entries.find((entry) => normalizeTextureTarget(entry.name) === normalizeTextureTarget(texture));
  const canFocus = analysis?.boneIslands?.some((island) => island.partId === selectedPartId && normalizeTextureTarget(island.textureTarget || '') === normalizeTextureTarget(activeTarget || '') && island.boundaryEdges.length);
  const [color, setColor] = useState('#808080');
  useEffect(() => { setColor(Object.hasOwn(colors, texture) ? colors[texture] : '#808080'); }, [texture, colors]);
  if (!parts.length) return null;
  return <details className="border-t border-[#3D3D3D] pt-2" data-testid="surface-material-tools">
    <summary className="cursor-pointer text-[#CCCCCC]">Surface detail &amp; material color</summary>
    <div className="pt-2 space-y-2">
      <label className="block">Surface part<select aria-label="Surface part" value={part?.id || ''} onChange={(event) => { onSelectPart(event.target.value); onFocus(null); }} className="w-full mt-1 bg-[#1D1D1D] border border-[#484848] rounded px-2 py-1.5">
        <option value="">Select a mesh in 3D or choose a surface</option>
        {available.map((item) => <option key={item.id} value={item.id}>{item.boneName} — {item.liveryTextureName || item.diffuseTextureName}</option>)}
      </select></label>
      {part && <>
        <p className="text-[#AAAAAA]">Texture: {texture}{source ? ` (${source.width} × ${source.height})` : ' — load the matching YTD'}.</p>
        {canFocus ? <button type="button" data-testid="focus-surface-uv" onClick={() => onFocus(focused ? null : part.id)} className="w-full rounded px-2 py-1.5 border border-[#4772B3] hover:bg-[#3D3D3D]">{focused ? 'Show full template' : 'Zoom to this surface'}</button>
          : <p className="text-amber-300">{part.isLiveryPaint ? 'Choose this surface texture in Livery texture above to view its UVs.' : 'This surface uses a different material texture. Adding it to the main livery requires a validated YFT writer and new material / UV assignments.'}</p>}
        {sharedTarget && <>
          <p role="note" className="text-amber-300">Shared texture: changes affect {sharedTarget.boneNames.join(', ')} ({sharedTarget.partIds.length} meshes). It does not provide an independent livery for this part.</p>
          <p className="text-[#AAAAAA] text-[10px]">This replaces the whole selected diffuse texture with a solid opaque color.</p>
          <label className="flex items-center justify-between gap-2">New shared color<input aria-label="New shared color" type="color" value={color} onChange={(event) => setColor(event.target.value)} className="w-12 h-7 bg-[#181818]" /></label>
          <button type="button" data-testid="apply-shared-surface-color" disabled={!source} onClick={() => onColor(part.id, color)} className="w-full rounded bg-[#4772B3] disabled:opacity-40 px-2 py-1.5">Apply solid color to shared texture</button>
        </>}
        <p className="text-[#999999] text-[10px]">Zoom changes this preview only. PNG exports retain the full original UV layout.</p>
      </>}
    </div>
  </details>;
}
