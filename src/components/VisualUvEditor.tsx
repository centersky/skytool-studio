import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Move, RotateCw, Maximize2, Save, Undo2, Plus, Download } from 'lucide-react';
import type { OriginalVehicleAsset } from '../utils/readyToPaint';
import type { YtdTextureEntry } from '../utils/rageFormats';
import type { AdvancedUvInspection, NativeUvEdit } from '../utils/advancedUv';
import type { VehicleUvLayoutAnalysis } from '../utils/liveryUvMapper';
import { extractTopologicalUvIslands, findUvIslandForTriangle } from '../utils/uvTopology';
import { requestAdvancedUv } from '../utils/advancedUvClient';
import { normalizeTextureTarget } from '../utils/uvTemplateRenderer';
import { composeUv, IDENTITY_UV, islandEditBlocker, islandNativeEdits, nativeIslandFaces, previewIslandTransforms, transformUv, uvBounds, uvIslandContains,
  type NativeUvPart, type UvMatrix, type UvPreview, type VisualUvIsland } from '../utils/visualUv';

export function VisualUvEditor({ assets, edits, model, parts, entries, analysis, hit, selectedPartId, target, onSelect, onPreview, onApply, onExport, onSwitchModel }: {
  assets: OriginalVehicleAsset[]; edits: NativeUvEdit[]; model: string; parts: NativeUvPart[]; analysis: VehicleUvLayoutAnalysis | null;
  entries: YtdTextureEntry[];
  hit: { partId: string; triangleIndex: number } | null; selectedPartId: string; target: string | null;
  onSelect: (partId: string, islandId: string | null) => void; onPreview: (preview: UvPreview | null, island: VisualUvIsland | null) => void;
  onApply: (edits: NativeUvEdit[], model: string, signal: AbortSignal) => Promise<void>; onExport: () => void;
  onSwitchModel: (model: string) => Promise<void>;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [tool, setTool] = useState<'move' | 'rotate' | 'scale'>('move');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [transforms, setTransforms] = useState<Map<string, UvMatrix>>(new Map());
  const [focus, setFocus] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [inspection, setInspection] = useState<AdvancedUvInspection | null>(null);
  const [addProjection, setAddProjection] = useState<NativeUvEdit['projection']>('existing');
  const request = useRef<AbortController | null>(null);
  const drag = useRef<{ pointer: number; start: [number, number]; matrix: UvMatrix; center: [number, number]; island: VisualUvIsland } | null>(null);
  const selectedPart = parts.find(part => part.id === (hit?.partId || selectedPartId));
  const islands = useMemo<VisualUvIsland[]>(() => {
    const known = (analysis?.boneIslands || []).filter((island): island is typeof island & { partId: string; triangleIndices: Uint32Array } => Boolean(island.partId && island.triangleIndices));
    if (!selectedPart || known.some(island => island.partId === selectedPart.id)) return known;
    return [...known, ...extractTopologicalUvIslands([selectedPart]).map((island, index) => ({ ...island, id: `inspect:${island.partId}:${index}`, textureTarget: selectedPart.diffuseTextureName }))];
  }, [analysis, selectedPart]);
  const selected = islands.find(island => island.id === selectedId) || null;
  const selectedTarget = selected?.textureTarget || target;
  const texture = entries.find(entry => normalizeTextureTarget(entry.name) === normalizeTextureTarget(selectedTarget || ''));
  const canvasHeight = Math.round(1024 * (texture ? texture.height / texture.width : 1));
  const visible = useMemo(() => islands.filter(island => normalizeTextureTarget(island.textureTarget || '') === normalizeTextureTarget(selectedTarget || '')), [islands, selectedTarget]);
  const blocker = useMemo(() => selected ? islandEditBlocker(parts, selected) : null, [parts, selected]);
  const viewport = useMemo(() => {
    if (!focus || !selected) return { u: 0, v: 0, width: 1, height: 1 };
    const b = uvBounds(selected.uvTriangles, transforms.get(selected.id)), ratio = canvasHeight / 1024, span = Math.max(b.width, b.height / ratio, .015) * 1.4;
    return { u: b.u + b.width / 2 - span / 2, v: b.v + b.height / 2 - span * ratio / 2, width: span, height: span * ratio };
    // Keep the view stable throughout a drag.
  }, [focus, selectedId, islands, canvasHeight]);
  useEffect(() => {
    const controller = new AbortController(); request.current = controller;
    setInspection(null);
    requestAdvancedUv(assets, 'inspect', edits, controller.signal).then(result => setInspection(result.inspection!))
      .catch(reason => { if (!controller.signal.aborted) setError(reason.message); });
    return () => controller.abort();
  }, [assets, edits]);
  useEffect(() => {
    if (hit) { const island = findUvIslandForTriangle(islands, hit.partId, hit.triangleIndex); setSelectedId(island?.id || null); }
  }, [hit, islands]);
  useEffect(() => { setTransforms(new Map()); setFocus(false); setError(''); }, [parts]);
  useLayoutEffect(() => { onPreview(previewIslandTransforms(parts, islands, transforms), selected); }, [parts, islands, transforms, selected]);
  useEffect(() => () => { request.current?.abort(); onPreview(null, null); }, []);
  const dirty = transforms.size > 0;

  useLayoutEffect(() => {
    const element = canvas.current, context = element?.getContext('2d'); if (!element || !context) return;
    const width = element.width, height = element.height;
    const point = (u: number, v: number) => [(u - viewport.u) / viewport.width * width, (1 - (v - viewport.v) / viewport.height) * height];
    context.clearRect(0, 0, width, height); context.fillStyle = '#F7F7F7'; context.fillRect(0, 0, width, height);
    context.save(); context.beginPath(); const origin = point(0, 1); context.rect(origin[0], origin[1], width / viewport.width, height / viewport.height); context.clip();
    for (const island of visible) {
      const m = transforms.get(island.id) || IDENTITY_UV;
      if (island.id === selectedId) {
        context.fillStyle = '#FF880033'; context.beginPath();
        for (let i = 0; i < island.uvTriangles.length; i += 6) {
          for (let j = 0; j < 6; j += 2) { const p = point(...transformUv(m, island.uvTriangles[i + j], island.uvTriangles[i + j + 1])); if (!j) context.moveTo(p[0], p[1]); else context.lineTo(p[0], p[1]); } context.closePath();
        }
        context.fill();
      }
      context.strokeStyle = island.id === selectedId ? '#D76A00' : '#354052'; context.lineWidth = island.id === selectedId ? 2 : .85; context.beginPath();
      for (let i = 0; i < island.boundaryEdges.length; i += 4) {
        const a = point(...transformUv(m, island.boundaryEdges[i], island.boundaryEdges[i + 1])), b = point(...transformUv(m, island.boundaryEdges[i + 2], island.boundaryEdges[i + 3]));
        context.moveTo(a[0], a[1]); context.lineTo(b[0], b[1]);
      }
      context.stroke();
    }
    context.restore();
    context.strokeStyle = '#999999'; context.lineWidth = 1; const o = point(0, 1); context.strokeRect(o[0], o[1], width / viewport.width, height / viewport.height);
    if (selected) {
      const b = uvBounds(selected.uvTriangles, transforms.get(selected.id)), a = point(b.u, b.v + b.height), z = point(b.u + b.width, b.v);
      context.setLineDash([5, 4]); context.strokeStyle = '#FF8800'; context.strokeRect(a[0], a[1], z[0] - a[0], z[1] - a[1]); context.setLineDash([]);
      context.fillStyle = '#FF8800'; for (const x of [a[0], z[0]]) for (const y of [a[1], z[1]]) context.fillRect(x - 4, y - 4, 8, 8);
    }
  }, [visible, selected, selectedId, transforms, viewport, canvasHeight]);

  const pointerUv = (event: React.PointerEvent<HTMLCanvasElement>): [number, number] => {
    const rect = event.currentTarget.getBoundingClientRect();
    return [viewport.u + (event.clientX - rect.left) / rect.width * viewport.width, viewport.v + (1 - (event.clientY - rect.top) / rect.height) * viewport.height];
  };
  const pointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (busy || event.button !== 0) return;
    const p = pointerUv(event);
    const found = (selected && uvIslandContains(selected, ...p, transforms.get(selected.id)) ? selected : [...visible].reverse().find(island => uvIslandContains(island, ...p, transforms.get(island.id)))) || null;
    setSelectedId(found?.id || null); setError('');
    if (!found) return;
    onSelect(found.partId, found.id);
    if (islandEditBlocker(parts, found)) return;
    const matrix = transforms.get(found.id) || IDENTITY_UV, b = uvBounds(found.uvTriangles, matrix);
    drag.current = { pointer: event.pointerId, start: p, matrix, center: [b.u + b.width / 2, b.v + b.height / 2], island: found };
    event.currentTarget.setPointerCapture(event.pointerId); event.preventDefault();
  };
  const pointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const d = drag.current; if (!d || busy) return;
    const p = pointerUv(event), [cx, cy] = d.center;
    let delta: UvMatrix = [1, 0, 0, 1, p[0] - d.start[0], p[1] - d.start[1]];
    if (tool === 'rotate') {
      let angle = Math.atan2(p[1] - cy, p[0] - cx) - Math.atan2(d.start[1] - cy, d.start[0] - cx);
      if (event.shiftKey) angle = Math.round(angle / (Math.PI / 12)) * Math.PI / 12;
      const c = Math.cos(angle), s = Math.sin(angle); delta = [c, s, -s, c, cx - c * cx + s * cy, cy - s * cx - c * cy];
    } else if (tool === 'scale') {
      const scale = Math.max(.01, Math.min(100, Math.hypot(p[0] - cx, p[1] - cy) / Math.max(.0001, Math.hypot(d.start[0] - cx, d.start[1] - cy))));
      delta = [scale, 0, 0, scale, cx * (1 - scale), cy * (1 - scale)];
    }
    const matrix = composeUv(delta, d.matrix), b = uvBounds(d.island.uvTriangles, matrix);
    if (b.u < -1e-7 || b.v < -1e-7 || b.u + b.width > 1 + 1e-7 || b.v + b.height > 1 + 1e-7) { setError('Keep the island inside the texture.'); return; }
    setError(''); setTransforms(previous => new Map(previous).set(d.island.id, matrix));
  };
  const stopDrag = (event: React.PointerEvent<HTMLCanvasElement>) => { drag.current = null; if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); };
  const commit = async (operations: NativeUvEdit[]) => {
    setBusy(true); setError(''); const controller = new AbortController(); request.current = controller;
    try { await onApply([...edits, ...operations], model, controller.signal); setTransforms(new Map()); }
    catch (reason) { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'UV validation failed.'); }
    finally { if (!controller.signal.aborted) setBusy(false); }
  };
  const save = () => {
    try { const operations = islands.flatMap(island => { const matrix = transforms.get(island.id), part = parts.find(item => item.id === island.partId); return matrix && part ? islandNativeEdits(part, island, matrix, model, island.textureTarget || '') : []; }); void commit(operations); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Cannot save these islands.'); }
  };
  const activePart = parts.find(part => part.id === selected?.partId);
  const selectedComponents = selected && activePart ? (() => { try { return [...nativeIslandFaces(activePart, selected).keys()]; } catch { return []; } })() : [];
  const component = inspection?.components.find(item => item.model === model && selectedComponents.includes(item.id));
  const addTarget = component?.targets.find(name => normalizeTextureTarget(name) === normalizeTextureTarget(target || '')) || component?.targets[0];
  const region = addTarget && inspection?.suggestedRegions[addTarget];
  const button = 'px-2 py-1.5 rounded border border-[#484848] hover:bg-[#3D3D3D] disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1';
  return <div className="space-y-2" data-testid="visual-uv-editor" aria-busy={busy}>
    {assets.length > 1 && <label className="flex items-center gap-2">Model<select aria-label="UV model" value={model} disabled={dirty || busy} onChange={async event => { setBusy(true); try { await onSwitchModel(event.target.value); setSelectedId(null); } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not switch model.'); } finally { setBusy(false); } }} className="min-w-0 flex-1 bg-[#181818] border border-[#484848] rounded px-2 py-1">{assets.map(asset => <option key={asset.name} value={asset.name}>{asset.name}</option>)}</select></label>}
    <p className="text-[#BBBBBB]">Click a vehicle surface in 3D or an island below. Drag to edit its UVs.</p>
    <div className="flex flex-wrap gap-1">
      {([['move', Move, 'Move'], ['rotate', RotateCw, 'Rotate'], ['scale', Maximize2, 'Scale']] as const).map(([value, Icon, label]) => <button type="button" key={value} aria-pressed={tool === value} disabled={busy} onClick={() => setTool(value)} className={`${button} ${tool === value ? 'bg-[#4772B3] text-white' : 'bg-[#303030]'}`}><Icon size={14} />{label}</button>)}
      <button type="button" className={button} disabled={!selected || busy} onClick={() => setFocus(value => !value)}>{focus ? 'Show all' : 'Frame selected'}</button>
    </div>
    <p data-testid="uv-selection" className="text-[#FFAA50] truncate">{selected ? `${parts.find(part => part.id === selected.partId)?.boneName || selected.partId} · ${selected.triangleIndices.length} triangles · ${selectedTarget}` : 'Select a surface to begin'}</p>
    <canvas ref={canvas} width={1024} height={canvasHeight} data-testid="visual-uv-canvas" className="block w-full h-auto bg-[#F7F7F7] touch-none" style={{ cursor: blocker ? 'not-allowed' : tool === 'move' ? 'move' : 'crosshair' }} onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={stopDrag} onPointerCancel={stopDrag} onLostPointerCapture={() => { drag.current = null; }} />
    {Boolean(selected?.overlapsWithIslandIds?.length || selected?.selfOverlapping) && <p className="text-[#E5B567]">These UVs share texture pixels. Overlapping surfaces may show the same artwork.</p>}
    {blocker && <p className="text-[#E5B567]">{blocker}</p>}
    <div className="flex flex-wrap gap-2">
      <button type="button" data-testid="save-visual-uv" className={`${button} bg-[#4772B3] text-white`} disabled={!dirty || busy || !inspection} onClick={save}><Save size={14} />{busy ? 'Validating model…' : 'Save UV changes'}</button>
      <button type="button" className={button} disabled={!dirty || busy} onClick={() => { setTransforms(new Map()); setError(''); }}><Undo2 size={14} />Cancel changes</button>
      <button type="button" className={button} disabled={dirty || busy} onClick={onExport}><Download size={14} />Export vehicle</button>
    </div>
    {selected && !activePart?.isLiveryPaint && <details className="border-t border-[#484848] pt-2"><summary className="cursor-pointer">Add selected surface to paint texture</summary>
      <p className="my-2 text-[#BBBBBB]">{component ? `Native component includes: ${component.parts.join(', ')}. Destination: ${addTarget || 'unavailable'}.` : inspection ? 'No supported native component was found.' : 'Inspecting native materials…'}</p>
      {component?.unsupported.map(message => <p key={message} className="text-[#E5B567]">{message}</p>)}
      <select aria-label="Surface projection" value={addProjection} onChange={event => setAddProjection(event.target.value as NativeUvEdit['projection'])} className="my-2 bg-[#181818] border border-[#484848] rounded px-2 py-1"><option value="existing">Keep existing UV shape</option><option value="xz">Project front / back</option><option value="xy">Project top / bottom</option><option value="yz">Project left / right</option></select>
      <button type="button" className={button} disabled={busy || dirty || !region || !component || Boolean(component.unsupported.length)} onClick={() => { if (component && region && addTarget) void commit([{ model, componentId: component.id, targetTexture: addTarget, projection: addProjection, region }]); }}><Plus size={14} />Add selected surface</button>
      {inspection && !region && <p className="mt-2 text-[#E5B567]">No free supported region in this paint texture. Existing islands will not be repacked.</p>}
    </details>}
    {error && <p role="alert" className="text-[#FFAA66]">{error}</p>}
    <p className="text-[10px] text-[#999999]">Live mesh preview. Save validates and writes the real YFT UVs. Unedited islands stay in place. Shift snaps rotation to 15°.</p>
  </div>;
}
