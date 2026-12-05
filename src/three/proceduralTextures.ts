import * as THREE from 'three';
import { normalizeTextureTarget, traceUvTrianglesPath } from '../utils/uvTemplateRenderer';
import { canEditUvIslandIndependently } from '../utils/uvTopology';
import {
  LiveryLayerPresetId,
  LiveryStampCommand,
  PhotoshopLiveryLayer,
} from '../utils/vehiclePresets';
import {
  projectPanelNormalizedToUv,
  PANEL_TEMPLATE_COLORS,
  type LiveryTextureTransform,
  type VehiclePanelId,
  type VehicleUvLayoutAnalysis,
} from '../utils/liveryUvMapper';

const decalImageCache = new Map<string, HTMLImageElement>();

export function preloadLayerDecalImage(
  dataUrl: string,
  onLoaded?: (img: HTMLImageElement) => void
): HTMLImageElement | null {
  if (!dataUrl) return null;
  const cached = decalImageCache.get(dataUrl);
  if (cached && cached.complete && cached.naturalWidth > 0) {
    return cached;
  }
  if (typeof Image !== 'undefined' && !cached) {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (onLoaded) onLoaded(img);
    };
    img.src = dataUrl;
    decalImageCache.set(dataUrl, img);
    return img;
  }
  return cached || null;
}

/**
 * Draws the GTA V Livery & Paint texture onto a 2D HTMLCanvasElement using the vehicle's
 * real measured UV layout (`uvAnalysis`) for panel projection, orientation compensation, and island clipping.
 */
export function renderLiveryToCanvas(
  canvas: HTMLCanvasElement,
  options: {
    baseColor: string;
    secondaryColor: string;
    pearlescentColor: string;
    dirtLevel: number;
    liveryPreset: LiveryLayerPresetId;
    stamps: LiveryStampCommand[];
    photoshopLayers?: PhotoshopLiveryLayer[];
    customImage: HTMLImageElement | null;
    textureTransform?: LiveryTextureTransform;
    uvAnalysis?: VehicleUvLayoutAnalysis | null;
    targetTextureName?: string | null;
    showUvCheckerOnModel?: boolean;
    showUvSeamGridOverlay?: boolean;
    preserveSourceAlpha?: boolean;
  }
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  const uvAnalysis = options.targetTextureName && options.uvAnalysis ? {
    ...options.uvAnalysis,
    boneIslands: options.uvAnalysis.boneIslands?.filter((island) =>
      normalizeTextureTarget(island.textureTarget || 'sign_1') === normalizeTextureTarget(options.targetTextureName!)),
  } : options.uvAnalysis;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.clearRect(0, 0, w, h);

  if (options.showUvCheckerOnModel) {
    drawUvCheckerboard(ctx, w, h, uvAnalysis);
    if (options.showUvSeamGridOverlay) {
      drawUvSeamDistortionGridOverlay(ctx, w, h);
    }
    return;
  }

  // 1. Base coat fill
  if (!options.preserveSourceAlpha) {
    ctx.fillStyle = options.baseColor;
    ctx.fillRect(0, 0, w, h);
  }

  // 2. If user uploaded or extracted a real model texture (.ytd / .yft / .dds / .png / .jpg), draw it with accurate orientation & aspect preservation
  if (options.customImage) {
    const img = options.customImage;
    const t = options.textureTransform;
    const flipH = Boolean(t?.flipHorizontal);
    const flipV = Boolean(t?.flipVertical);
    const rotDeg = t?.rotationDeg ?? 0;
    const preserveAspect = t?.scaleMode === 'preserve_aspect';

    ctx.save();
    ctx.translate(w / 2, h / 2);
    if (rotDeg !== 0) {
      ctx.rotate((rotDeg * Math.PI) / 180);
    }
    if (flipH || flipV) {
      ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
    }

    const isQuarterTurn = rotDeg === 90 || rotDeg === 270;
    const targetBoxW = isQuarterTurn ? h : w;
    const targetBoxH = isQuarterTurn ? w : h;

    let drawW = targetBoxW;
    let drawH = targetBoxH;

    if (preserveAspect && img.naturalWidth > 0 && img.naturalHeight > 0) {
      const imgAspect = img.naturalWidth / img.naturalHeight;
      const boxAspect = targetBoxW / targetBoxH;
      if (imgAspect > boxAspect) {
        drawW = targetBoxW;
        drawH = targetBoxW / imgAspect;
      } else {
        drawH = targetBoxH;
        drawW = targetBoxH * imgAspect;
      }
    }

    ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();
  }

  // Helper to execute panel-projected drawing clipped to a real vehicle panel's UV island
  const drawOnVehiclePanel = (
    panelId: VehiclePanelId,
    uNorm: number,
    vNorm: number,
    extraRotationDeg: number,
    extraFlipH: boolean,
    drawFn: (panelWidthPx: number, panelHeightPx: number) => void
  ) => {
    const proj = projectPanelNormalizedToUv(panelId, uNorm, vNorm, uvAnalysis);
    const diag = uvAnalysis?.panels[panelId];
    const cx = proj.u * w;
    const cy = (1 - proj.v) * h;

    ctx.save();
    // Clip to actual triangle silhouettes, never to panel bounding rectangles.
    const islands = uvAnalysis?.boneIslands?.filter((island) => island.panelId === panelId) || [];
    if (islands.length) {
      ctx.beginPath();
      for (const island of islands) traceUvTrianglesPath(ctx, island.uvTriangles, w, h);
      ctx.clip();
    }

    ctx.translate(cx, cy);
    const totalRot = proj.canvasRotationRad + (extraRotationDeg * Math.PI) / 180;
    if (Math.abs(totalRot) > 1e-4) {
      ctx.rotate(totalRot);
    }
    const shouldFlipX = proj.flipCanvasX !== extraFlipH;
    if (shouldFlipX || proj.flipCanvasY) {
      ctx.scale(shouldFlipX ? -1 : 1, proj.flipCanvasY ? -1 : 1);
    }

    const panelW = Math.max(48, proj.spanU * w);
    const panelH = Math.max(36, proj.spanV * h);
    drawFn(panelW, panelH);
    ctx.restore();
  };

  const flanksShareUv = uvAnalysis?.layoutType === 'overlapping_mirrored';
  const activeFlankPanels: VehiclePanelId[] = flanksShareUv
    ? ['left_side']
    : ['left_side', 'right_side'];

  // 3. Built-in GTA V Livery Preset layers (projected via real vehicle panel UV bounds)
  if (options.liveryPreset === 'gt_racing_stripes') {
    for (const topPanel of ['hood', 'roof', 'trunk'] as VehiclePanelId[]) {
      drawOnVehiclePanel(topPanel, 0.5, 0.5, 0, false, (pw, ph) => {
        ctx.fillStyle = options.secondaryColor;
        ctx.fillRect(-pw * 0.14, -ph * 0.5, pw * 0.1, ph);
        ctx.fillRect(pw * 0.04, -ph * 0.5, pw * 0.1, ph);
        ctx.fillStyle = '#F8FAFC';
        ctx.fillRect(-pw * 0.17, -ph * 0.5, pw * 0.015, ph);
        ctx.fillRect(pw * 0.155, -ph * 0.5, pw * 0.015, ph);
      });
    }
    for (const flank of activeFlankPanels) {
      drawOnVehiclePanel(flank, 0.5, 0.25, 0, false, (pw, ph) => {
        ctx.fillStyle = options.secondaryColor;
        ctx.fillRect(-pw * 0.46, -ph * 0.08, pw * 0.92, ph * 0.16);
      });
      drawOnVehiclePanel(flank, 0.5, 0.52, 0, false, (pw, ph) => {
        drawDoorNumberBox(ctx, 0, 0, pw * 0.16, ph * 0.42, '77', 'PFISTER GT');
      });
    }
  } else if (options.liveryPreset === 'drift_sponsor_kit') {
    drawOnVehiclePanel('hood', 0.5, 0.5, 0, false, (pw, ph) => {
      ctx.fillStyle = '#0F141C';
      ctx.fillRect(-pw * 0.46, -ph * 0.46, pw * 0.92, ph * 0.92);
    });
    for (const flank of activeFlankPanels) {
      drawOnVehiclePanel(flank, 0.5, 0.5, 0, false, (pw, ph) => {
        ctx.fillStyle = options.secondaryColor;
        ctx.beginPath();
        ctx.moveTo(-pw * 0.28, -ph * 0.32);
        ctx.lineTo(pw * 0.12, -ph * 0.32);
        ctx.lineTo(-pw * 0.06, ph * 0.32);
        ctx.lineTo(-pw * 0.38, ph * 0.32);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#F8FAFC';
        ctx.font = `700 ${Math.round(ph * 0.18)}px "Chakra Petch", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('ANNIS // SPEEDHUNTERS', 0, 0);
      });
    }
  } else if (options.liveryPreset === 'baja_offroad_mud') {
    for (const flank of activeFlankPanels) {
      drawOnVehiclePanel(flank, 0.5, 0.5, 0, false, (pw, ph) => {
        ctx.fillStyle = '#181C24';
        ctx.fillRect(-pw * 0.48, ph * 0.18, pw * 0.96, ph * 0.26);
        const colors = ['#F59E0B', '#F97316', '#EF4444'];
        colors.forEach((c, idx) => {
          ctx.fillStyle = c;
          ctx.fillRect(-pw * 0.35 + idx * pw * 0.045, -ph * 0.36, pw * 0.032, ph * 0.65);
        });
        drawDoorNumberBox(ctx, pw * 0.04, 0, pw * 0.18, ph * 0.42, '404', 'VAPID BAJA');
      });
    }
  } else if (options.liveryPreset === 'police_pz_interceptor') {
    // Project Hood Shield onto real hood UV island
    drawOnVehiclePanel('hood', 0.5, 0.5, 0, false, (pw, ph) => {
      const boxW = pw * 0.78;
      const boxH = ph * 0.68;
      ctx.fillStyle = '#0D2B6B';
      ctx.fillRect(-boxW / 2, -boxH / 2, boxW, boxH);
      ctx.fillStyle = '#D4FF00';
      ctx.fillRect(-boxW / 2, -boxH * 0.62, boxW, boxH * 0.12);
      ctx.fillRect(-boxW / 2, boxH * 0.5, boxW, boxH * 0.12);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 ${Math.max(14, Math.round(Math.min(boxW, boxH) * 0.26))}px "Chakra Petch", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('POLÍCIA', 0, -boxH * 0.12);
      ctx.fillStyle = '#D4FF00';
      ctx.font = `700 ${Math.max(12, Math.round(Math.min(boxW, boxH) * 0.22))}px "IBM Plex Mono", monospace`;
      ctx.fillText('158', 0, boxH * 0.22);
    });

    // Project Rear Tailgate Chevrons onto real trunk UV island
    drawOnVehiclePanel('trunk', 0.5, 0.5, 0, false, (pw, ph) => {
      const stripes = 6;
      const sh = (ph * 0.84) / stripes;
      for (let c = 0; c < stripes; c++) {
        ctx.fillStyle = c % 2 === 0 ? '#EF4444' : '#D4FF00';
        ctx.fillRect(-pw * 0.42, -ph * 0.42 + c * sh, pw * 0.84, sh * 0.88);
      }
    });

    const hasCustomCallsignLayer = Boolean(
      options.photoshopLayers?.some((l) => l.visible && (l.type === 'text_decal' || l.type === 'door_number'))
    );
    const hasCustomBattenburgLayer = Boolean(
      options.photoshopLayers?.some((l) => l.visible && l.type === 'battenburg')
    );

    for (const flank of activeFlankPanels) {
      drawOnVehiclePanel(flank, 0.5, 0.5, 0, false, (pw, ph) => {
        ctx.fillStyle = '#0D2B6B';
        ctx.fillRect(-pw * 0.48, -ph * 0.18, pw * 0.96, ph * 0.36);

        if (!hasCustomBattenburgLayer) {
          ctx.fillStyle = '#D4FF00';
          for (let b = 0; b < 14; b++) {
            if (b % 2 === 0) {
              const bx = -pw * 0.46 + b * (pw * 0.066);
              ctx.fillRect(bx, -ph * 0.28, pw * 0.054, ph * 0.09);
              ctx.fillRect(bx, ph * 0.19, pw * 0.054, ph * 0.09);
            }
          }
        }

        if (!hasCustomCallsignLayer) {
          ctx.fillStyle = '#FFFFFF';
          ctx.font = `700 ${Math.max(16, Math.round(ph * 0.18))}px "Chakra Petch", sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('POLÍCIA   158', 0, -ph * 0.02);

          ctx.fillStyle = '#D4FF00';
          ctx.font = `600 ${Math.max(10, Math.round(ph * 0.07))}px "IBM Plex Mono", monospace`;
          ctx.fillText('POMÁHAŤ A CHRÁNIŤ', 0, ph * 0.11);
        }
      });
    }
  } else if (options.liveryPreset === 'carbon_two_tone') {
    for (const topPanel of ['hood', 'roof', 'trunk'] as VehiclePanelId[]) {
      drawOnVehiclePanel(topPanel, 0.5, 0.5, 0, false, (pw, ph) => {
        ctx.fillStyle = options.secondaryColor;
        ctx.fillRect(-pw * 0.48, -ph * 0.48, pw * 0.96, ph * 0.96);
        ctx.fillStyle = options.pearlescentColor;
        ctx.fillRect(-pw * 0.48, -ph * 0.48, pw * 0.03, ph * 0.96);
        ctx.fillRect(pw * 0.45, -ph * 0.48, pw * 0.03, ph * 0.96);
      });
    }
  }

  // 4. Render Photoshop / Manual Editor Livery Layers (bottom-to-top stack)
  if (options.photoshopLayers && options.photoshopLayers.length > 0) {
    for (const layer of options.photoshopLayers) {
      if (!layer.visible || layer.opacity <= 0.01) continue;
      if (options.targetTextureName && layer.targetTextureName && normalizeTextureTarget(layer.targetTextureName) !== normalizeTextureTarget(options.targetTextureName)) continue;
      renderSinglePhotoshopLayer(ctx, layer, w, h, uvAnalysis, drawOnVehiclePanel);
    }
  }

  // 5. Render custom user-placed stamps and brush strokes (note: stamp.y is in UV space where v=0 is bottom, v=1 is top)
  for (const stamp of options.stamps) {
    if (options.targetTextureName && stamp.targetTextureName && normalizeTextureTarget(stamp.targetTextureName) !== normalizeTextureTarget(options.targetTextureName)) continue;
    const island = stamp.targetIslandId ? uvAnalysis?.boneIslands?.find((item) => item.id === stamp.targetIslandId) : undefined;
    if (stamp.targetIslandId && (!island || !canEditUvIslandIndependently(island))) continue;
    const sx = stamp.x * w;
    const sy = (1 - stamp.y) * h;
    const sz = stamp.size * w;

    ctx.save();
    if (island) {
      ctx.beginPath(); traceUvTrianglesPath(ctx, island.uvTriangles, w, h); ctx.clip();
    }
    if (stamp.type === 'stripe') {
      ctx.fillStyle = stamp.color;
      ctx.fillRect(0, sy - sz * 0.25, w, sz * 0.5);
    } else if (stamp.type === 'number_plate') {
      drawDoorNumberBox(ctx, sx, sy, sz * 1.3, sz * 0.95, stamp.text || '99', 'LS CUSTOMS');
    } else if (stamp.type === 'badge_text') {
      ctx.fillStyle = stamp.color;
      ctx.font = `700 ${Math.max(18, Math.round(sz * 0.45))}px "Chakra Petch", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(stamp.text || 'LS CUSTOMS', sx, sy);
    } else if (stamp.type === 'checker_flag') {
      const cells = 6;
      const cellSize = sz / cells;
      for (let r = 0; r < cells; r++) {
        for (let c = 0; c < cells; c++) {
          ctx.fillStyle = (r + c) % 2 === 0 ? stamp.color : '#0F172A';
          ctx.fillRect(sx - sz / 2 + c * cellSize, sy - sz / 2 + r * cellSize, cellSize, cellSize);
        }
      }
    } else if (stamp.type === 'brush_stroke' && stamp.points && stamp.points.length > 0) {
      ctx.strokeStyle = stamp.color;
      ctx.lineWidth = Math.max(4, sz * 0.25);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      stamp.points.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x * w, (1 - pt.y) * h);
        else ctx.lineTo(pt.x * w, (1 - pt.y) * h);
      });
      ctx.stroke();
    }
    ctx.restore();
  }

  // 6. GTA V Dirt / Road Wear Layer (`DirtLevelMod` shader uniform simulation)
  if (options.dirtLevel > 0.01) {
    ctx.save();
    const alpha = Math.min(0.75, options.dirtLevel * 0.65);
    ctx.fillStyle = `rgba(58, 48, 38, ${alpha.toFixed(3)})`;
    for (let i = 0; i < 220; i++) {
      const seed = (i * 9301 + 49297) % 233280;
      const rx = (seed / 233280) * w;
      const ryBand = i % 2 === 0 ? 0.22 + ((i * 37) % 100) * 0.0012 : 0.78 + ((i * 53) % 100) * 0.0012;
      const radius = (4 + (i % 18)) * (0.5 + options.dirtLevel);
      ctx.beginPath();
      ctx.arc(rx, ryBand * h, radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 7. Standard UV Seam & Distortion Visualization Grid Overlay (when toggled in Texture Paint workspace)
  if (options.showUvSeamGridOverlay) {
    drawUvSeamDistortionGridOverlay(ctx, w, h);
  }
}

function renderSinglePhotoshopLayer(
  ctx: CanvasRenderingContext2D,
  layer: PhotoshopLiveryLayer,
  w: number,
  h: number,
  uvAnalysis: VehicleUvLayoutAnalysis | null | undefined,
  drawOnVehiclePanel: (
    panelId: VehiclePanelId,
    uNorm: number,
    vNorm: number,
    extraRotationDeg: number,
    extraFlipH: boolean,
    drawFn: (panelWidthPx: number, panelHeightPx: number) => void
  ) => void
): void {
  const drawLayerContent = (lw: number, lh: number) => {
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, layer.opacity));
    ctx.globalCompositeOperation = layer.blendMode || 'source-over';

    if (layer.type === 'image_decal' && layer.imageDataUrl) {
      const img = preloadLayerDecalImage(layer.imageDataUrl);
      if (img && img.complete && img.naturalWidth > 0) {
        if (layer.targetPanel === 'uv_raw') {
          // Exact 1:1 UV-to-texture coordinate mapping for imported full-canvas PNG liveries
          ctx.drawImage(img, -lw / 2, -lh / 2, lw, lh);
        } else {
          const aspect = img.naturalWidth / Math.max(1, img.naturalHeight);
          let drawW = lw;
          let drawH = lw / aspect;
          if (drawH > lh * 1.35) {
            drawH = lh * 1.35;
            drawW = drawH * aspect;
          }
          ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
        }
      } else {
        ctx.fillStyle = layer.color || '#38BDF8';
        ctx.fillRect(-lw / 2, -lh / 2, lw, lh);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `700 ${Math.max(12, Math.round(lh * 0.25))}px "IBM Plex Mono", monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(layer.text || 'IMAGE DECAL', 0, 0);
      }
    } else if (layer.type === 'stripe') {
      ctx.fillStyle = layer.color;
      ctx.fillRect(-lw / 2, -lh * 0.35, lw, lh * 0.7);
      if (layer.secondaryColor) {
        ctx.fillStyle = layer.secondaryColor;
        ctx.fillRect(-lw / 2, -lh * 0.48, lw, lh * 0.08);
        ctx.fillRect(-lw / 2, lh * 0.4, lw, lh * 0.08);
      }
    } else if (layer.type === 'battenburg') {
      const blocks = 12;
      const bw = lw / blocks;
      for (let i = 0; i < blocks; i++) {
        ctx.fillStyle = i % 2 === 0 ? layer.color : layer.secondaryColor || '#0D2B6B';
        ctx.fillRect(-lw / 2 + i * bw, -lh / 2, bw * 0.92, lh);
      }
    } else if (layer.type === 'hood_wrap' || layer.type === 'roof_wrap') {
      ctx.fillStyle = layer.color;
      ctx.fillRect(-lw / 2, -lh / 2, lw, lh);
      ctx.strokeStyle = layer.secondaryColor || '#F59E0B';
      ctx.lineWidth = Math.max(3, lh * 0.04);
      ctx.strokeRect(-lw / 2, -lh / 2, lw, lh);
      if (layer.text) {
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `700 ${Math.round(Math.min(lw, lh) * 0.22)}px "Chakra Petch", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(layer.text, 0, layer.subtext ? -Math.min(lw, lh) * 0.09 : 0);
      }
      if (layer.subtext) {
        ctx.fillStyle = layer.secondaryColor || '#D4FF00';
        ctx.font = `700 ${Math.round(Math.min(lw, lh) * 0.14)}px "IBM Plex Mono", monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(layer.subtext, 0, Math.min(lw, lh) * 0.16);
      }
    } else if (layer.type === 'door_number') {
      drawDoorNumberBox(ctx, 0, 0, lw, lh, layer.text || '77', layer.subtext || 'LS CUSTOMS');
    } else if (layer.type === 'text_decal' || layer.type === 'sponsor_stack') {
      ctx.fillStyle = layer.color || '#FFFFFF';
      ctx.font = `700 ${Math.max(16, Math.round(lh * 0.44))}px "Chakra Petch", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(layer.text || 'POLÍCIA 158', 0, layer.subtext ? -lh * 0.12 : 0);
      if (layer.subtext) {
        ctx.fillStyle = layer.secondaryColor || '#D4FF00';
        ctx.font = `600 ${Math.max(11, Math.round(lh * 0.22))}px "IBM Plex Mono", monospace`;
        ctx.fillText(layer.subtext, 0, lh * 0.26);
      }
    } else if (layer.type === 'chevron_rear') {
      const stripes = 6;
      const sh = lh / stripes;
      for (let s = 0; s < stripes; s++) {
        ctx.fillStyle = s % 2 === 0 ? layer.color : layer.secondaryColor || '#D4FF00';
        ctx.fillRect(-lw / 2, -lh / 2 + s * sh, lw, sh * 0.88);
      }
    } else if (layer.type === 'gradient_fade') {
      const g = ctx.createLinearGradient(-lw / 2, 0, lw / 2, 0);
      g.addColorStop(0, layer.color);
      g.addColorStop(1, layer.secondaryColor || '#EC4899');
      ctx.fillStyle = g;
      ctx.fillRect(-lw / 2, -lh / 2, lw, lh);
    }
    ctx.restore();
  };

  if (layer.targetPanel === 'uv_raw') {
    const cx = layer.u * w;
    const cy = (1 - layer.v) * h;
    ctx.save();
    if (layer.targetIslandId) {
      const island = uvAnalysis?.boneIslands?.find((item) => item.id === layer.targetIslandId);
      if (!island || !canEditUvIslandIndependently(island)) { ctx.restore(); return; }
      ctx.beginPath(); traceUvTrianglesPath(ctx, island.uvTriangles, w, h); ctx.clip();
    }
    ctx.translate(cx, cy);
    if (layer.rotation) ctx.rotate((layer.rotation * Math.PI) / 180);
    if (layer.flipHorizontal) ctx.scale(-1, 1);
    drawLayerContent(Math.max(24, layer.width * w), Math.max(16, layer.height * h));
    ctx.restore();
    return;
  }

  // Determine target vehicle panel(s)
  let targetPanels: VehiclePanelId[] = [];
  if (layer.targetPanel === 'both_sides') {
    targetPanels = uvAnalysis?.layoutType === 'overlapping_mirrored' ? ['left_side'] : ['left_side', 'right_side'];
  } else if (layer.targetPanel) {
    targetPanels = [layer.targetPanel];
  } else if (layer.type === 'hood_wrap') {
    targetPanels = ['hood'];
  } else if (layer.type === 'roof_wrap') {
    targetPanels = ['roof'];
  } else if (layer.type === 'chevron_rear') {
    targetPanels = ['trunk'];
  } else if (layer.mirrorFlanks) {
    targetPanels = uvAnalysis?.layoutType === 'overlapping_mirrored' ? ['left_side'] : ['left_side', 'right_side'];
  } else if (layer.v > 0.65) {
    targetPanels = ['left_side'];
  } else if (layer.v < 0.35) {
    targetPanels = ['right_side'];
  } else {
    targetPanels = uvAnalysis?.layoutType === 'overlapping_mirrored' ? ['left_side'] : ['left_side', 'right_side'];
  }

  for (const pid of targetPanels) {
    let uNorm = Math.max(0.02, Math.min(0.98, layer.u));
    let vNorm = Math.max(0.02, Math.min(0.98, layer.v));

    if (!layer.targetPanel) {
      if (pid === 'hood' || pid === 'roof' || pid === 'trunk') {
        uNorm = 0.5;
        vNorm = 0.5;
      } else if (pid === 'left_side' || pid === 'right_side') {
        const leftBounds = uvAnalysis?.panels.left_side?.uvBounds;
        const rightBounds = uvAnalysis?.panels.right_side?.uvBounds;
        if (
          leftBounds &&
          leftBounds.spanV > 0.05 &&
          layer.v >= leftBounds.minV - 0.03 &&
          layer.v <= leftBounds.maxV + 0.03
        ) {
          vNorm = Math.max(0.06, Math.min(0.94, (layer.v - leftBounds.minV) / leftBounds.spanV));
        } else if (
          rightBounds &&
          rightBounds.spanV > 0.05 &&
          layer.v >= rightBounds.minV - 0.03 &&
          layer.v <= rightBounds.maxV + 0.03
        ) {
          vNorm = Math.max(0.06, Math.min(0.94, (layer.v - rightBounds.minV) / rightBounds.spanV));
        } else {
          // Treat layer.v as direct panel-normalized height [0..1] (e.g. 0.34 = beltline, 0.55 = upper body)
          vNorm = Math.max(0.08, Math.min(0.92, layer.v));
        }
      }
    }

    drawOnVehiclePanel(
      pid,
      uNorm,
      vNorm,
      layer.rotation || 0,
      Boolean(layer.flipHorizontal),
      (panelW, panelH) => {
        // Scale graphic dimensions relative to the target panel's UV island size
        const isFlank = pid === 'left_side' || pid === 'right_side';
        const lw = isFlank
          ? Math.max(24, layer.width * panelW)
          : Math.max(20, Math.min(panelW * 0.94, layer.width * panelW));
        const lh = isFlank
          ? Math.max(12, layer.height * panelH)
          : Math.max(14, Math.min(panelH * 0.92, layer.height * panelH));
        drawLayerContent(lw, lh);
      }
    );
  }
}

function drawDoorNumberBox(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  boxW: number,
  boxH: number,
  numberText: string,
  headerText: string
): void {
  ctx.save();
  const x = cx - boxW / 2;
  const y = cy - boxH / 2;
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(x, y, boxW, boxH);
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = Math.max(2, boxW * 0.03);
  ctx.strokeRect(x, y, boxW, boxH);

  ctx.fillStyle = '#0F172A';
  ctx.fillRect(x, y, boxW, boxH * 0.24);

  ctx.fillStyle = '#F59E0B';
  ctx.font = `700 ${Math.round(boxH * 0.16)}px "Chakra Petch", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(headerText, cx, y + boxH * 0.12);

  ctx.fillStyle = '#0F172A';
  ctx.font = `700 ${Math.round(boxH * 0.58)}px "IBM Plex Mono", monospace`;
  ctx.fillText(numberText, cx, y + boxH * 0.64);
  ctx.restore();
}

export function drawUvCheckerboard(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  uvAnalysis?: VehicleUvLayoutAnalysis | null
): void {
  const cells = 16;
  const cw = w / cells;
  const ch = h / cells;
  const palette = ['#0F172A', '#1E293B'];

  for (let row = 0; row < cells; row++) {
    for (let col = 0; col < cells; col++) {
      ctx.fillStyle = palette[(row + col) % 2];
      ctx.fillRect(col * cw, row * ch, cw, ch);

      const uNorm = col / cells;
      const vNorm = 1 - row / cells;
      ctx.strokeStyle = `rgba(${Math.round(uNorm * 245)}, ${Math.round(vNorm * 180 + 50)}, 240, 0.42)`;
      ctx.lineWidth = 1;
      ctx.strokeRect(col * cw + 0.5, row * ch + 0.5, cw - 1, ch - 1);

      const cx = (col + 0.5) * cw;
      const cy = (row + 0.5) * ch;

      // Numbered orientation marker + directional arrows (`▲` up, `►` right) to immediately spot mirrored or rotated UVs
      ctx.fillStyle = '#E2E8F0';
      ctx.font = `700 ${Math.max(8, Math.round(cw * 0.22))}px "IBM Plex Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const rowLetter = String.fromCharCode(65 + row);
      ctx.fillText(`${rowLetter}${col + 1}►`, cx, cy - ch * 0.12);
      ctx.fillStyle = '#38BDF8';
      ctx.font = `600 ${Math.max(7, Math.round(cw * 0.16))}px "IBM Plex Mono", monospace`;
      ctx.fillText('▲UP', cx, cy + ch * 0.22);
    }
  }

  // Overlay real detected vehicle panel UV island boundaries & orientation badges
  if (uvAnalysis) {
    const order: VehiclePanelId[] = [
      'left_side',
      'right_side',
      'hood',
      'roof',
      'trunk',
      'bumper_front',
      'bumper_rear',
    ];
    for (const pid of order) {
      const diag = uvAnalysis.panels[pid];
      if (!diag || diag.triangleCount === 0) continue;
      const style = PANEL_TEMPLATE_COLORS[pid];
      const rx = diag.uvBounds.minU * w;
      const ry = (1 - diag.uvBounds.maxV) * h;
      const rw = Math.max(8, diag.uvBounds.spanU * w);
      const rh = Math.max(8, diag.uvBounds.spanV * h);

      ctx.save();
      ctx.strokeStyle = diag.isMirrored ? '#EF4444' : style.stroke;
      ctx.lineWidth = Math.max(2, w / 380);
      ctx.strokeRect(rx, ry, rw, rh);

      const cx = diag.uvBounds.centerU * w;
      const cy = (1 - diag.uvBounds.centerV) * h;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      const tag = `${style.shortLabel.split(' ')[0]} · ${diag.islandOrientationDeg}°${diag.isMirrored ? ' [MIRRORED]' : ''}`;
      ctx.font = `700 ${Math.max(10, Math.round(w * 0.015))}px "IBM Plex Mono", monospace`;
      const tw = ctx.measureText(tag).width + 12;
      const th = Math.max(18, Math.round(w * 0.022));
      ctx.fillRect(cx - tw / 2, cy - th / 2, tw, th);
      ctx.strokeStyle = diag.isMirrored ? '#EF4444' : style.stroke;
      ctx.strokeRect(cx - tw / 2, cy - th / 2, tw, th);
      ctx.fillStyle = diag.isMirrored ? '#FCA5A5' : '#F8FAFC';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tag, cx, cy);
      ctx.restore();
    }
  }
}

/**
 * Overlays a standard Blender / Substance UV Seam & Distortion Visualization Grid (A1..H8 with isotropic circles,
 * sub-grid lines, and high-visibility red/orange UV seam boundary markers) directly onto the 3D viewport texture canvas
 * so users can identify mesh stretching, skewing, and seam discontinuities before final texture application.
 */
export function drawUvSeamDistortionGridOverlay(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number
): void {
  ctx.save();

  const majorCells = 8;
  const subCells = 32;
  const subW = w / subCells;
  const subH = h / subCells;
  const cellW = w / majorCells;
  const cellH = h / majorCells;

  // 1. Subtle alternating semi-transparent checker cells so live livery remains visible underneath
  for (let r = 0; r < subCells; r++) {
    for (let c = 0; c < subCells; c++) {
      ctx.fillStyle =
        (r + c) % 2 === 0 ? 'rgba(15, 23, 42, 0.28)' : 'rgba(248, 250, 252, 0.12)';
      ctx.fillRect(c * subW, r * subH, subW, subH);
    }
  }

  // 2. Fine sub-grid lines
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 1; i < subCells; i++) {
    const x = Math.round(i * subW) + 0.5;
    const y = Math.round(i * subH) + 0.5;
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
  }
  ctx.stroke();

  // 3. Major A1..H8 UV grid cells with isotropic distortion test circles & crosshairs
  const rowLabels = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
  for (let r = 0; r < majorCells; r++) {
    for (let c = 0; c < majorCells; c++) {
      const x0 = c * cellW;
      const y0 = r * cellH;
      const cx = x0 + cellW * 0.5;
      const cy = y0 + cellH * 0.5;
      const radius = Math.min(cellW, cellH) * 0.34;

      // Major cell border
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x0 + 0.5, y0 + 0.5, cellW - 1, cellH - 1);

      // Isotropic circle to visually reveal UV stretching / non-uniform aspect ratio on 3D mesh
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.78)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.stroke();

      // Center crosshair ticks
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx - radius * 0.45, cy);
      ctx.lineTo(cx + radius * 0.45, cy);
      ctx.moveTo(cx, cy - radius * 0.45);
      ctx.lineTo(cx, cy + radius * 0.45);
      ctx.stroke();

      // Coordinate label (A1..H8)
      ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
      ctx.fillRect(x0 + 5, y0 + 5, 28, 16);
      ctx.fillStyle = '#F8FAFC';
      ctx.font = `700 ${Math.max(10, Math.round(cellW * 0.11))}px "IBM Plex Mono", monospace`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(`${rowLabels[r]}${c + 1}`, x0 + 8, y0 + 7);
    }
  }

  // 4. Blender UV Seam Boundary & Island Split Highlight Lines (#FF3B30)
  ctx.strokeStyle = '#FF3B30';
  ctx.lineWidth = 3.5;
  ctx.strokeRect(2, 2, w - 4, h - 4);

  ctx.setLineDash([8, 5]);
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  // Primary UV island seam boundaries (Left Flank / Roof-Hood / Right Flank & Center symmetry seam)
  ctx.moveTo(0, h * 0.34);
  ctx.lineTo(w, h * 0.34);
  ctx.moveTo(0, h * 0.66);
  ctx.lineTo(w, h * 0.66);
  ctx.moveTo(w * 0.5, 0);
  ctx.lineTo(w * 0.5, h);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.restore();
}

/**
 * Generates a tileable 256x256 Carbon Fiber Twill bump/roughness map for `vehicle_carbon.sps`.
 */
export function createCarbonWeaveTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#404040';
    ctx.fillRect(0, 0, 128, 128);
    const step = 8;
    for (let y = 0; y < 128; y += step) {
      for (let x = 0; x < 128; x += step) {
        const diag = ((x + y) / step) % 4;
        ctx.fillStyle = diag < 2 ? '#B0B0B0' : '#282828';
        ctx.fillRect(x, y, step - 1, step - 1);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(24, 24);
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a tileable tire tread bump texture for `vehicle_tire.sps`.
 */
export function createTireTreadTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#303030';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#909090';
    // Longitudinal grooves
    ctx.fillRect(48, 0, 18, 256);
    ctx.fillRect(118, 0, 20, 256);
    ctx.fillRect(190, 0, 18, 256);
    // Chevron tread blocks
    for (let y = 0; y < 256; y += 24) {
      ctx.fillRect(8, y, 34, 14);
      ctx.fillRect(72, y + 6, 40, 14);
      ctx.fillRect(144, y + 6, 40, 14);
      ctx.fillRect(214, y, 34, 14);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 2);
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function hexWithAlpha(hex: string, alpha: number): string {
  const cleaned = hex.replace('#', '').trim();
  const num = parseInt(cleaned.length === 6 ? cleaned : 'f59e0b', 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
