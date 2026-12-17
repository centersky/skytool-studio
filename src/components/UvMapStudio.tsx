import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Grid } from 'lucide-react';
import type { YtdTextureEntry } from '../utils/rageFormats';
import { renderVehicleUvTemplateToCanvas, type UvTemplateDisplayMode, type VehicleUvLayoutAnalysis } from '../utils/liveryUvMapper';
import { findUvTemplateSourceTexture, getUvTemplateExportSize, normalizeTextureTarget } from '../utils/uvTemplateRenderer';
import { SurfaceMaterialControls } from './SurfaceMaterialControls';
import { bodyUvTemplateView, getUvTemplateTargets } from '../utils/bodyUvTemplates';
import { PROJECTED_BODY_TARGET, type ProjectedBody } from '../utils/bodyUvProjection';
import type { BodyUvProjectionResponse } from '../workers/bodyUvProjection.worker';
import type { UvMappablePart } from '../utils/liveryUvMapper';

export interface TemplateExportConfig {
  uvDisplayMode?: UvTemplateDisplayMode;
  width?: number;
  height?: number;
  showLabels?: boolean;
  showGuides?: boolean;
  guidesOnlyOverlay?: boolean;
  wireframeColor?: string;
  targetTextureName: string;
  projectedBody?: ProjectedBody;
  includeMesh?: boolean;
}

interface UvMapStudioProps {
  ytdEntries: YtdTextureEntry[];
  vehicleName: string;
  uvLayoutAnalysis: VehicleUvLayoutAnalysis | null;
  selectedUvIslandId: string | null;
  surfaceParts: UvMappablePart[];
  selectedPartId: string;
  surfaceColors: Record<string, string>;
  onSelectPart: (id: string) => void;
  onSharedSurfaceColor: (id: string, color: string) => void;
  activeTextureTarget: string | null;
  onSelectTextureTarget: (name: string) => void;
  onExportUvTemplatePng: (background: 'white' | 'transparent', config: TemplateExportConfig) => void;
  onOpenAdvancedUv: () => void;
  onRevertAdvancedUv: () => void;
  advancedEditCount: number;
  advancedWarnings: string[];
  nativeModelAvailable: boolean;
  editMode: boolean;
  visualEditor: React.ReactNode;
}

export const UvMapStudio: React.FC<UvMapStudioProps> = ({
  ytdEntries,
  vehicleName,
  uvLayoutAnalysis,
  selectedUvIslandId,
  surfaceParts, selectedPartId, surfaceColors, onSelectPart, onSharedSurfaceColor,
  activeTextureTarget,
  onSelectTextureTarget,
  onExportUvTemplatePng,
  onOpenAdvancedUv, onRevertAdvancedUv, advancedEditCount, advancedWarnings, nativeModelAvailable,
  editMode, visualEditor,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [resolution, setResolution] = useState<number | 'original'>('original');
  const [background, setBackground] = useState<'white' | 'transparent'>('white');
  const [mode, setMode] = useState<UvTemplateDisplayMode>('clean_template');
  const [lineColor, setLineColor] = useState<'#1F2937' | '#64748B' | '#F8FAFC'>('#1F2937');
  const [labels, setLabels] = useState(false);
  const [guides, setGuides] = useState(false);
  const [preview, setPreview] = useState<'template' | 'livery'>('template');
  const [focusedPartId, setFocusedPartId] = useState<string | null>(null);
  const [referenceTargetId, setReferenceTargetId] = useState<string | null>(null);
  const [projected, setProjected] = useState<{ source: UvMappablePart[]; body: ProjectedBody } | null>(null);
  const [projecting, setProjecting] = useState(false);
  const [projectionError, setProjectionError] = useState('');
  const workerRef = useRef<Worker | null>(null);
  const reference = uvLayoutAnalysis?.bodyUvTemplates;
  const projection = projected?.source === surfaceParts ? projected.body : null;
  const analysis = useMemo(() => projection && uvLayoutAnalysis
    ? { ...uvLayoutAnalysis, boneIslands: projection.islands }
    : bodyUvTemplateView(uvLayoutAnalysis), [uvLayoutAnalysis, projection]);
  const targets = useMemo(() => getUvTemplateTargets(uvLayoutAnalysis), [uvLayoutAnalysis]);
  const active = reference ? referenceTargetId : activeTextureTarget;
  const currentTarget = targets.find((item) => normalizeTextureTarget(item.id) === normalizeTextureTarget(active || '')) || targets[0];
  const target = projection ? PROJECTED_BODY_TARGET : currentTarget?.id;
  const sourceName = projection ? undefined : currentTarget?.textureName;
  const source = sourceName ? findUvTemplateSourceTexture(ytdEntries, sourceName) : undefined;
  const size = getUvTemplateExportSize(resolution, sourceName ? ytdEntries : [], sourceName);
  const selection = analysis?.boneIslands?.find((island) => island.id === selectedUvIslandId && normalizeTextureTarget(island.textureTarget || '') === normalizeTextureTarget(target || ''));
  const shared = selection && (selection.overlapsWithIslandIds?.length || selection.selfOverlapping);
  const fieldClass = 'w-full bg-[#1D1D1D] border border-[#484848] rounded px-2 py-1.5 text-xs text-[#EEEEEE]';
  const effectiveLineColor = background === 'white' && lineColor === '#F8FAFC' ? '#1F2937' : lineColor;
  useEffect(() => { setFocusedPartId(null); }, [selectedPartId, target, vehicleName]);
  useEffect(() => { setReferenceTargetId(null); }, [reference]);
  useEffect(() => {
    setProjecting(false);
    setProjected(null);
    setProjectionError('');
    return () => { workerRef.current?.terminate(); workerRef.current = null; };
  }, [surfaceParts]);
  useEffect(() => {
    const clicked = reference?.islands.find(island => island.id === selectedUvIslandId);
    if (clicked?.textureTarget) { setReferenceTargetId(clicked.textureTarget); setPreview('template'); }
  }, [reference, selectedUvIslandId]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !target) return;
    const detail = focusedPartId ? analysis?.boneIslands?.filter((island) => island.partId === focusedPartId && normalizeTextureTarget(island.textureTarget || '') === normalizeTextureTarget(target)) : null;
    const scale = detail?.length ? 4096 / Math.max(size.width, size.height) : Math.min(1, 1024 / Math.max(size.width, size.height));
    canvas.width = Math.max(1, Math.round(size.width * scale));
    canvas.height = Math.max(1, Math.round(size.height * scale));
    renderVehicleUvTemplateToCanvas(canvas, null, detail?.length && analysis ? { ...analysis, boneIslands: detail } : analysis, {
      uvDisplayMode: mode,
      targetTextureName: target,
      templateStyle: background,
      wireframeColor: effectiveLineColor,
      showPanelLabels: labels,
      showBeltlineGuides: guides,
      selectedIslandId: selectedUvIslandId,
    });
    if (detail?.length) {
      const minU = Math.max(0, Math.min(...detail.map((island) => island.uvBounds.minU)) - .015);
      const maxU = Math.min(1, Math.max(...detail.map((island) => island.uvBounds.maxU)) + .015);
      const minV = Math.max(0, Math.min(...detail.map((island) => island.uvBounds.minV)) - .015);
      const maxV = Math.min(1, Math.max(...detail.map((island) => island.uvBounds.maxV)) + .015);
      if (maxU > minU && maxV > minV) {
        const copy = document.createElement('canvas'); copy.width = canvas.width; copy.height = canvas.height; copy.getContext('2d')!.drawImage(canvas, 0, 0);
        const sx = minU * copy.width, sy = (1 - maxV) * copy.height, sw = (maxU - minU) * copy.width, sh = (maxV - minV) * copy.height;
        const fit = 1024 / Math.max(sw, sh); canvas.width = Math.max(1, Math.round(sw * fit)); canvas.height = Math.max(1, Math.round(sh * fit));
        canvas.getContext('2d')!.drawImage(copy, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
      }
    }
  }, [analysis, target, size.width, size.height, mode, background, effectiveLineColor, labels, guides, selectedUvIslandId, preview, focusedPartId]);

  const generateProjection = () => {
    if (workerRef.current) return;
    setProjecting(true);
    setProjectionError('');
    try {
      const worker = new Worker(new URL('../workers/bodyUvProjection.worker.ts', import.meta.url), { type: 'module' });
      workerRef.current = worker;
      const finish = (result: BodyUvProjectionResponse) => {
        if (workerRef.current !== worker) return;
        worker.terminate();
        workerRef.current = null;
        setProjecting(false);
        if ('error' in result) setProjectionError(result.error);
        else { setProjected({ source: surfaceParts, body: result.body }); setPreview('template'); }
      };
      worker.onmessage = (event: MessageEvent<BodyUvProjectionResponse>) => finish(event.data);
      worker.onerror = event => { event.preventDefault(); finish({ error: 'Body template generation failed.' }); };
      // The worker receives a copy and never takes ownership of the imported geometry buffers.
      worker.postMessage(surfaceParts);
    } catch (error) {
      workerRef.current?.terminate();
      workerRef.current = null;
      setProjecting(false);
      setProjectionError(error instanceof Error ? error.message : 'Body template generation failed.');
    }
  };

  const exportTemplate = (overlay = false, includeMesh = false) => {
    if (!target) return;
    onExportUvTemplatePng(overlay ? 'transparent' : background, {
      uvDisplayMode: mode,
      width: size.width,
      height: size.height,
      showLabels: labels,
      showGuides: guides,
      guidesOnlyOverlay: overlay,
      wireframeColor: effectiveLineColor,
      targetTextureName: target,
      projectedBody: projection || undefined,
      includeMesh,
    });
  };

  return (
    <section className="h-full overflow-y-auto bg-[#282828] text-[#DDDDDD] text-xs p-3 space-y-3" aria-label="UV template">
      <header className="flex items-center gap-2 border-b border-[#3D3D3D] pb-2">
        <Grid className="w-4 h-4 text-[#FF8800] shrink-0" />
        <h2 className="font-semibold text-sm text-white">UV Template</h2>
        <span className="ml-auto truncate text-[10px] text-[#999999]" title={vehicleName}>{vehicleName}</span>
      </header>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" data-testid="open-advanced-uv" aria-pressed={editMode} disabled={!nativeModelAvailable} onClick={onOpenAdvancedUv} className={`px-2 py-1.5 rounded hover:bg-[#4772B3] disabled:opacity-40 ${editMode ? 'bg-[#4772B3] text-white' : 'bg-[#3D3D3D]'}`}>{editMode ? 'Done editing' : 'Edit Template'}</button>
        {advancedEditCount > 0 && <><span className="text-[#E5B567]">{advancedEditCount} native UV edit(s)</span><button type="button" data-testid="revert-advanced-uv" onClick={onRevertAdvancedUv} className="px-2 py-1.5 rounded border border-[#555555] hover:bg-[#3D3D3D]">Restore original model UVs</button></>}
      </div>

      {advancedWarnings.map(warning => <p key={warning} role="note" className="text-[10px] text-[#E5B567]">{warning}</p>)}

      {editMode ? visualEditor : !target ? (
        <div className="space-y-2 py-2">
          <p className="text-[#AAAAAA]">{uvLayoutAnalysis ? 'No usable body UV outlines were found in this model.' : 'Import a YFT, YDR or OBJ model to export a template.'}</p>
          {reference?.needsProjection && (
            <button type="button" className="w-full rounded bg-[#4772B3] hover:bg-[#5682C4] disabled:opacity-40 py-2 font-semibold text-white"
              onClick={generateProjection} disabled={projecting}>{projecting ? 'Projecting body panels…' : 'Generate Body Template'}</button>
          )}
          {projectionError && <p role="alert" className="text-[#FFB35C]">{projectionError}</p>}
        </div>
      ) : (
        <>
          {projection ? <p className="font-medium text-white">Projected body template</p> : <label className="block space-y-1">
            <span>{reference ? 'Body UV map' : 'Livery texture'}</span>
            <select aria-label={reference ? 'Body UV map' : 'Livery texture'} data-testid="livery-texture-target" className={fieldClass} value={target} onChange={(event) => (reference ? setReferenceTargetId : onSelectTextureTarget)(event.target.value)}>
              {targets.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
            </select>
          </label>}
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span>Size</span>
              <select aria-label="Template size" className={fieldClass} value={!source && resolution === 2048 ? 'original' : resolution} onChange={(event) => setResolution(event.target.value === 'original' ? 'original' : Number(event.target.value))}>
                <option value="original" data-testid="tpl-res-original">{source ? `Original (${source.width} x ${source.height})` : 'Default (2048 x 2048)'}</option>
                {source && <option value={2048}>2048 px</option>}
                <option value={4096}>4096 px</option>
              </select>
            </label>
            <label className="space-y-1">
              <span>Background</span>
              <select aria-label="Template background" className={fieldClass} value={background} onChange={(event) => setBackground(event.target.value as 'white' | 'transparent')}>
                <option value="transparent">Transparent</option>
                <option value="white">White</option>
              </select>
            </label>
          </div>
          <button type="button" data-testid="btn-export-template-png" onClick={() => exportTemplate()} className="w-full rounded bg-[#4772B3] hover:bg-[#5682C4] py-2 font-semibold text-white flex items-center justify-center gap-2">
            <Download className="w-4 h-4" />Export Template PNG
          </button>
          {projection && (
            <>
              <button type="button" onClick={() => exportTemplate(false, true)} className="w-full rounded border border-[#5682C4] py-1.5 hover:bg-[#3D3D3D]">Export Mapped OBJ + PNG</button>
              <p className="text-[#AAAAAA]">The PNG fits the companion OBJ. Applying it to a YFT requires installing the new UVs and a paint material. Faces within one projection can share pixels.</p>
            </>
          )}
          {reference && !projection && <p className="text-[#AAAAAA]">{sourceName
            ? 'Body UV reference for this material. Shared or tiled UVs can reuse the same pixels.'
            : 'Body UV reference without a dedicated texture. The PNG is a guide to the existing coordinates.'}</p>}

          <div className="border border-[#3D3D3D] rounded overflow-hidden bg-[#181818]">
            <div className="flex gap-1 p-1 bg-[#303030]">
              <button type="button" aria-pressed={preview === 'template'} onClick={() => setPreview('template')} className={`flex-1 rounded py-1 ${preview === 'template' ? 'bg-[#4772B3] text-white' : 'hover:bg-[#3D3D3D]'}`}>Template</button>
              <button type="button" aria-pressed={preview === 'livery' && Boolean(source?.dataUrl)} disabled={!source?.dataUrl} onClick={() => setPreview('livery')} className={`flex-1 rounded py-1 disabled:opacity-40 ${preview === 'livery' && source?.dataUrl ? 'bg-[#4772B3] text-white' : 'hover:bg-[#3D3D3D]'}`}>{reference ? 'Source texture' : 'Existing livery'}</button>
            </div>
            <div className="p-2" style={{ backgroundImage: effectiveLineColor === '#F8FAFC' && background === 'transparent' ? 'conic-gradient(#2A2A2A 25%, #1E1E1E 0 50%, #2A2A2A 0 75%, #1E1E1E 0)' : 'conic-gradient(#EEEEEE 25%, #CCCCCC 0 50%, #EEEEEE 0 75%, #CCCCCC 0)', backgroundSize: '16px 16px' }}>
              {preview === 'livery' && source?.dataUrl ? (
                <img className="block w-full h-auto" src={source.dataUrl} alt={`${target} existing livery`} />
              ) : (
                <canvas ref={canvasRef} data-testid="uv-editor-2d-canvas" className="block w-full h-auto" />
              )}
            </div>
          </div>
          {!projection && <p className="text-[10px] text-[#999999]">{advancedEditCount ? 'Template matches the reopened edited model UVs. Export Ready-to-Paint to include the modified vehicle files.' : 'Original UV positions.'}</p>}
          {Boolean(shared) && <p className="text-[10px] text-[#E5B567]">Selected surfaces share texture pixels. Changes to those pixels affect every linked surface.</p>}

          {!reference && <SurfaceMaterialControls parts={surfaceParts} entries={ytdEntries} selectedPartId={selectedPartId} activeTarget={target} analysis={analysis} colors={surfaceColors} focused={Boolean(focusedPartId)} onSelectPart={onSelectPart} onFocus={(id) => { setPreview('template'); setFocusedPartId(id); }} onColor={onSharedSurfaceColor} />}

          <details className="border-t border-[#3D3D3D] pt-2">
            <summary className="cursor-pointer text-[#AAAAAA]">Optional guides &amp; diagnostics</summary>
            <div className="space-y-2 pt-2">
              <select aria-label="UV display mode" className={fieldClass} value={mode} onChange={(event) => setMode(event.target.value as UvTemplateDisplayMode)}>
                <option value="clean_template">Clean Template</option>
                <option value="panel_guides">Panel Guides</option>
                <option value="technical_wireframe">Technical Wireframe</option>
              </select>
              <label className="block space-y-1">
                <span>Outline color</span>
                <select aria-label="Template outline color" className={fieldClass} value={effectiveLineColor} onChange={(event) => setLineColor(event.target.value as '#1F2937' | '#64748B' | '#F8FAFC')}>
                  <option value="#1F2937">Dark (default)</option>
                  <option value="#64748B">Slate gray</option>
                  {background === 'transparent' && <option value="#F8FAFC">White (dark editors)</option>}
                </select>
              </label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={labels} onChange={(event) => setLabels(event.target.checked)} />Panel labels</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={guides} onChange={(event) => setGuides(event.target.checked)} />Body height guide</label>
              <button type="button" onClick={() => exportTemplate(true)} className="border border-[#484848] rounded px-2 py-1 hover:bg-[#383838]">Export guides as separate PNG</button>
            </div>
          </details>
        </>
      )}
    </section>
  );
};
