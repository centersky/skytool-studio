import type { UvTemplateDisplayMode, VehiclePanelId, VehicleUvLayoutAnalysis } from './liveryUvMapper.ts';
import { extractUvBoundaryEdges } from './uvTopology.ts';
import type { YtdTextureEntry } from './rageFormats.ts';

export interface UvTemplateRenderOptions {
  uvDisplayMode?: UvTemplateDisplayMode;
  selectedPanel?: VehiclePanelId | null;
  selectedIslandId?: string | null;
  targetTextureName?: string | null;
  templateStyle?: 'clean_white' | 'transparent_uv' | 'studio_bones' | 'studio_white_ao' | 'dark' | 'white' | 'transparent';
  showGrid?: boolean;
  showPanelZones?: boolean;
  showPanelLabels?: boolean;
  showBeltlineGuides?: boolean;
  showWireframe?: boolean;
  guidesOnlyOverlay?: boolean;
  transparentBackground?: boolean;
  backgroundColor?: string;
  wireframeColor?: string;
  backgroundImage?: HTMLCanvasElement;
  vehicleName?: string;
}

export const normalizeTextureTarget = (name: string) => name.trim().toLowerCase().replace(/\s*\(livery target\)$/, '').replace(/\.(dds|png|jpe?g|tga|bmp|webp)$/i, '');

export function findUvTemplateSourceTexture(entries: YtdTextureEntry[], target?: string | null): YtdTextureEntry | undefined {
  const sources = entries.filter((entry) => !entry.name.includes('_uv_template_'));
  return target && target !== 'all'
    ? sources.find((entry) => normalizeTextureTarget(entry.name) === normalizeTextureTarget(target))
    : sources[0];
}

export function getUvTemplateExportSize(resolution: number | 'original', entries: YtdTextureEntry[], target?: string | null): { width: number; height: number } {
  if (resolution !== 'original') return { width: resolution, height: resolution };
  const source = findUvTemplateSourceTexture(entries, target);
  return { width: source?.width || 2048, height: source?.height || 2048 };
}

export function traceUvTrianglesPath(ctx: CanvasRenderingContext2D, triangles: Float32Array, width: number, height: number): void {
  for (let i = 0; i + 5 < triangles.length; i += 6) {
    const b = (triangles[i+2]-triangles[i])*(triangles[i+5]-triangles[i+1])-(triangles[i+4]-triangles[i])*(triangles[i+3]-triangles[i+1]) < 0 ? i+4 : i+2;
    const c = b === i+2 ? i+4 : i+2;
    ctx.moveTo(triangles[i]*width, (1-triangles[i+1])*height);
    ctx.lineTo(triangles[b]*width, (1-triangles[b+1])*height);
    ctx.lineTo(triangles[c]*width, (1-triangles[c+1])*height);
    ctx.closePath();
  }
}

/** One renderer for the editor, template-on-model preview, and PNG export. Coordinates are never transformed or packed. */
export function renderVehicleUvTemplateToCanvas(
  canvas: HTMLCanvasElement,
  uvTriangles: Float32Array | null,
  analysis: VehicleUvLayoutAnalysis | null | undefined,
  options: UvTemplateRenderOptions = {}
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width, h = canvas.height;
  const mode = options.uvDisplayMode ?? (options.showWireframe ? 'technical_wireframe' : options.templateStyle === 'studio_bones' ? 'panel_guides' : 'clean_template');
  const overlay = Boolean(options.guidesOnlyOverlay);
  const transparent = overlay || options.transparentBackground || ['transparent_uv', 'transparent'].includes(options.templateStyle || '');
  const target = options.targetTextureName && options.targetTextureName !== 'all' ? normalizeTextureTarget(options.targetTextureName) : null;
  const islands = (analysis?.boneIslands || []).filter((island) => !target || normalizeTextureTarget(island.textureTarget || 'sign_1') === target);
  const labels = options.showPanelLabels ?? mode === 'panel_guides';
  const beltlines = options.showBeltlineGuides ?? mode === 'panel_guides';
  const lineWidth = Math.max(1, Math.max(w, h) / 2048);
  const selected = (island: typeof islands[number]) => options.selectedIslandId
    ? island.id === options.selectedIslandId : Boolean(options.selectedPanel && island.panelId === options.selectedPanel);
  const isLightLineColor = (color?: string) => {
    const match = /^#([0-9a-f]{6})$/i.exec((color || '').trim());
    if (!match) return false;
    const n = parseInt(match[1], 16);
    const lum = 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
    return lum >= 180;
  };
  const technicalStroke = isLightLineColor(options.wireframeColor) ? 'rgba(226, 232, 240, 0.55)' : '#64748B';

  const TRIANGLE_BATCH_FLOATS = 4096 * 6;
  const EDGE_BATCH_COUNT = 8192;
  const traceTriangles = (triangles: Float32Array) => {
    ctx.beginPath();
    traceUvTrianglesPath(ctx, triangles, w, h);
  };
  const strokeTrianglesBatched = (triangles: Float32Array) => {
    for (let start = 0; start < triangles.length; start += TRIANGLE_BATCH_FLOATS) {
      ctx.beginPath();
      traceUvTrianglesPath(ctx, triangles.subarray(start, Math.min(start + TRIANGLE_BATCH_FLOATS, triangles.length)), w, h);
      ctx.stroke();
    }
  };
  const strokeEdges = (edges: Float32Array) => {
    const drawn = new Set<string>();
    let pending = 0;
    ctx.beginPath();
    for (let i = 0; i + 3 < edges.length; i += 4) {
      const key = [`${edges[i]},${edges[i+1]}`, `${edges[i+2]},${edges[i+3]}`].sort().join('|');
      if (drawn.has(key)) continue;
      drawn.add(key);
      ctx.moveTo(edges[i]*w, (1-edges[i+1])*h);
      ctx.lineTo(edges[i+2]*w, (1-edges[i+3])*h);
      pending++;
      if (pending >= EDGE_BATCH_COUNT) {
        ctx.stroke();
        ctx.beginPath();
        pending = 0;
      }
    }
    if (pending > 0) ctx.stroke();
  };

  ctx.save();
  ctx.clearRect(0, 0, w, h);
  if (options.backgroundImage && !overlay) ctx.drawImage(options.backgroundImage, 0, 0, w, h);
  else if (!transparent) { ctx.fillStyle = options.backgroundColor || '#FFFFFF'; ctx.fillRect(0, 0, w, h); }
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (options.showGrid && !overlay && !transparent) {
    ctx.strokeStyle = '#E5E7EB'; ctx.lineWidth = lineWidth;
    ctx.beginPath();
    for (let i = 1; i < 16; i++) {
      ctx.moveTo(i*w/16, 0); ctx.lineTo(i*w/16, h);
      ctx.moveTo(0, i*h/16); ctx.lineTo(w, i*h/16);
    }
    ctx.stroke();
  }

  for (const island of islands) {
    if (selected(island) && !overlay) {
      traceTriangles(island.uvTriangles); ctx.fillStyle = 'rgba(245,158,11,0.22)'; ctx.fill();
    }
    if (mode === 'technical_wireframe' && !overlay) {
      ctx.strokeStyle = technicalStroke; ctx.lineWidth = lineWidth*0.65;
      strokeTrianglesBatched(island.uvTriangles);
    }
    ctx.strokeStyle = selected(island) ? '#D97706' : mode === 'panel_guides' || overlay ? island.colorHex : options.wireframeColor || '#1F2937';
    ctx.lineWidth = selected(island) ? lineWidth*1.8 : lineWidth;
    strokeEdges(island.boundaryEdges);
  }

  // An unlabelled stream can still produce exact UV boundaries, but never invented panel rectangles.
  if (!islands.length && !analysis?.boneIslands?.length && !target && uvTriangles?.length && !overlay) {
    ctx.strokeStyle = options.wireframeColor || '#1F2937'; ctx.lineWidth = lineWidth;
    if (mode === 'technical_wireframe') strokeTrianglesBatched(uvTriangles);
    else strokeEdges(extractUvBoundaryEdges(uvTriangles));
  }

  const largestLabelIsland = new Map<string, typeof islands[number]>();
  for (const island of islands) {
    const key = `${island.boneName}:${island.panelId}`;
    const previous = largestLabelIsland.get(key);
    if (!previous || island.triangleCount > previous.triangleCount) largestLabelIsland.set(key, island);
    if (beltlines && island.panelConfidence === 'high' && island.beltlineEdges?.length) {
      ctx.strokeStyle = '#DC2626'; ctx.lineWidth = lineWidth; ctx.setLineDash([lineWidth*5, lineWidth*4]);
      strokeEdges(island.beltlineEdges); ctx.setLineDash([]);
    }
  }
  if (labels) for (const island of largestLabelIsland.values()) {
    if (island.panelConfidence !== 'high' || island.uvBounds.spanU*w < 70 || island.uvBounds.spanV*h < 30) continue;
    const fontSize = Math.max(10, Math.round(w/160));
    const door = island.boneName.match(/door_(dside|pside)_([fr])(?:_|$)/i);
    const shortLabels: Record<VehiclePanelId, string> = {
      left_side: 'Left Side', right_side: 'Right Side', hood: 'Hood', roof: 'Roof', trunk: 'Trunk',
      bumper_front: 'Front Bumper', bumper_rear: 'Rear Bumper', other: island.boneName,
    };
    const text = door ? `${door[1].toLowerCase() === 'dside' ? 'Left' : 'Right'} ${door[2].toLowerCase() === 'f' ? 'Front' : 'Rear'} Door` : shortLabels[island.panelId];
    ctx.font = `600 ${fontSize}px sans-serif`;
    const pillWidth = ctx.measureText(text).width+12;
    if (pillWidth > island.uvBounds.spanU*w) continue;
    const x = island.uvBounds.minU*w, y = Math.max(0, (1-island.uvBounds.maxV)*h-fontSize-8);
    ctx.fillStyle = island.colorHex; ctx.fillRect(x, y, pillWidth, fontSize+6);
    ctx.fillStyle = '#FFFFFF'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(text, x+4, y+(fontSize+6)/2, pillWidth-8);
  }
  ctx.restore();
}
