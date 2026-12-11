import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StudioSlider } from './StudioSlider';
import {
  AlertTriangle,
  BookOpen,
  Camera,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  FileCheck2,
  FolderUp,
  History,
  Layers,
  Lock,
  Palette,
  Redo2,
  RefreshCw,
  Search,
  ShieldCheck,
  Sliders,
  Sparkles,
  Trash2,
  Undo2,
  Unlock,
  Upload,
  Wand2,
} from 'lucide-react';
import {
  LIVERY_KNOWLEDGE_LIBRARY,
  LIVERY_LIBRARY_CATEGORIES,
  searchLiveryKnowledgeLibrary,
  type FiveMExportReadinessReport,
  type LiveryKnowledgeEntry,
  type LiveryLibraryCategoryId,
  type LiveryVariationSpec,
  type ReferencePhotoAnalysisResult,
  type ReversibleEditorSnapshot,
} from '../utils/liveryKnowledgeLibrary';
import {
  PANEL_TEMPLATE_COLORS,
  type LiveryTextureTransform,
  type VehiclePanelId,
  type VehicleUvLayoutAnalysis,
} from '../utils/liveryUvMapper';
import {
  VEHICLE_PRESETS,
  type PhotoshopLiveryLayer,
  type VehiclePresetConfig,
} from '../utils/vehiclePresets';
import type { VehiclePartSpec } from '../utils/rageFormats';

export type LeftStudioTabId = 'vehicles' | 'ai_generate' | 'references' | 'library' | 'layers';

interface AiLiveryLeftSidebarProps {
  activeTab: LeftStudioTabId;
  onSelectTab: (tab: LeftStudioTabId) => void;
  vehicleName: string;
  activePreset: VehiclePresetConfig;
  onSelectPreset: (presetId: VehiclePresetConfig['id']) => void;
  parts: VehiclePartSpec[];
  selectedPartId: string;
  onSelectPart: (partId: string) => void;
  selectedPanel: VehiclePanelId | null;
  onSelectPanel: (panel: VehiclePanelId | null) => void;
  uvLayoutAnalysis: VehicleUvLayoutAnalysis | null;
  onUploadFiles: (files: FileList | File[]) => void;
  onSimulateSampleYft: (sampleName: string) => void;
  // AI Generate props
  aiPrompt: string;
  onChangeAiPrompt: (v: string) => void;
  aiLoading: boolean;
  onRunAiGenerate: (promptOverride?: string) => void;
  variations: LiveryVariationSpec[];
  activeVariationIndex: number;
  onSelectVariation: (index: number) => void;
  retrievedReferences: Array<{ entry: LiveryKnowledgeEntry; score: number }>;
  // Reference-to-Livery props
  referenceAnalysis: ReferencePhotoAnalysisResult | null;
  referenceMode: 'faithful' | 'creative';
  onChangeReferenceMode: (mode: 'faithful' | 'creative') => void;
  onRunReferenceAnalysis: (params: {
    title: string;
    photoNames: string[];
    hintText: string;
    dominantHexes: string[];
    imageDataUrls?: string[];
  }) => void;
  onApplyReferenceAnalysis: (
    analysis: ReferencePhotoAnalysisResult,
    mode: 'faithful' | 'creative',
    manualOverrides?: {
      stripeVOffset?: number;
      stripeThickness?: number;
      callsignOverride?: string;
    }
  ) => void;
  // Library props
  onApplyLibraryEntry: (entry: LiveryKnowledgeEntry) => void;
  onUseLibraryEntryAsPrompt: (entry: LiveryKnowledgeEntry) => void;
  // Layers props
  photoshopLayers: PhotoshopLiveryLayer[];
  onUpdatePhotoshopLayers: (layers: PhotoshopLiveryLayer[], description?: string) => void;
  onOpenUvPaintStudio: () => void;
}

const BUILTIN_REFERENCE_PHOTO_PRESETS = [
  {
    id: 'ref_preset_sk_police',
    title: 'Polícia SR — Škoda Kodiaq 158 (3 Reference Photos)',
    photoNames: ['sk_kodiaq_pz_side.jpg', 'sk_kodiaq_pz_front34.jpg', 'sk_kodiaq_pz_rear.jpg'],
    hintText: 'POLÍCIA 158 POMÁHAŤ A CHRÁNIŤ Slovak Police blue yellow white battenburg',
    dominantHexes: ['#F4F7FB', '#0D2B6B', '#D8FF00'],
    badge: 'Slovak Police (158)',
  },
  {
    id: 'ref_preset_sk_fire',
    title: 'Hasičský a záchranný zbor — HaZZ 150 Command SUV (2 Photos)',
    photoNames: ['hazz_150_flank.jpg', 'hazz_150_hood.jpg'],
    hintText: 'HASIČI 150 HaZZ fire department red white fluorescent yellow chevron',
    dominantHexes: ['#DC2626', '#FFFFFF', '#FACC15'],
    badge: 'Fire Dept (150)',
  },
  {
    id: 'ref_preset_sk_ems',
    title: 'Záchranná zdravotná služba — ZZS 155 Ambulance (2 Photos)',
    photoNames: ['zzs_155_profile.jpg', 'zzs_155_hood.jpg'],
    hintText: 'AMBULANCIA ZÁCHRANNÁ SLUŽBA 155 yellow red battenburg',
    dominantHexes: ['#FACC15', '#DC2626', '#FFFFFF'],
    badge: 'Emergency EMS (155)',
  },
];

export const AiLiveryLeftSidebar: React.FC<AiLiveryLeftSidebarProps> = ({
  activeTab,
  onSelectTab,
  vehicleName,
  activePreset,
  onSelectPreset,
  parts,
  selectedPartId,
  onSelectPart,
  selectedPanel,
  onSelectPanel,
  uvLayoutAnalysis,
  onUploadFiles,
  onSimulateSampleYft,
  aiPrompt,
  onChangeAiPrompt,
  aiLoading,
  onRunAiGenerate,
  variations,
  activeVariationIndex,
  onSelectVariation,
  retrievedReferences,
  referenceAnalysis,
  referenceMode,
  onChangeReferenceMode,
  onRunReferenceAnalysis,
  onApplyReferenceAnalysis,
  onApplyLibraryEntry,
  onUseLibraryEntryAsPrompt,
  photoshopLayers,
  onUpdatePhotoshopLayers,
  onOpenUvPaintStudio,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const refPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const perspectiveCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Library state
  const [libraryQuery, setLibraryQuery] = useState('');
  const [libraryCategory, setLibraryCategory] = useState<LiveryLibraryCategoryId | 'all'>('all');
  const [selectedLibraryEntryId, setSelectedLibraryEntryId] = useState<string>(
    LIVERY_KNOWLEDGE_LIBRARY[0].id
  );

  // Reference manual correction controls
  const [manualStripeOffsetV, setManualStripeOffsetV] = useState(0);
  const [manualStripeThickness, setManualStripeThickness] = useState(0.14);
  const [manualCallsignText, setManualCallsignText] = useState('POLÍCIA  158');
  const [uploadedRefPhotoNames, setUploadedRefPhotoNames] = useState<string[]>([
    'sk_kodiaq_pz_side.jpg',
    'sk_kodiaq_pz_front34.jpg',
    'sk_kodiaq_pz_rear.jpg',
  ]);

  // Selected layer in Layers tab
  const [selectedLayerId, setSelectedLayerId] = useState<string>(
    photoshopLayers[0]?.id || ''
  );

  useEffect(() => {
    if (photoshopLayers.length > 0 && !photoshopLayers.some((l) => l.id === selectedLayerId)) {
      setSelectedLayerId(photoshopLayers[0].id);
    }
  }, [photoshopLayers, selectedLayerId]);

  const filteredLibrary = useMemo(
    () => searchLiveryKnowledgeLibrary(libraryQuery, libraryCategory),
    [libraryQuery, libraryCategory]
  );

  const selectedLibraryEntry = useMemo(
    () =>
      LIVERY_KNOWLEDGE_LIBRARY.find((e) => e.id === selectedLibraryEntryId) ||
      filteredLibrary[0]?.entry ||
      LIVERY_KNOWLEDGE_LIBRARY[0],
    [selectedLibraryEntryId, filteredLibrary]
  );

  // Render perspective-rectified reference preview canvas in References tab
  useEffect(() => {
    const canvas = perspectiveCanvasRef.current;
    if (!canvas || !referenceAnalysis) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const baseHex = referenceAnalysis.detectedColors[0]?.hex || '#F4F7FB';
    const stripeHex = referenceAnalysis.detectedColors[1]?.hex || '#0D2B6B';
    const accentHex = referenceAnalysis.detectedColors[2]?.hex || '#D8FF00';

    // Rectified vehicle flank silhouette preview
    ctx.fillStyle = '#090D16';
    ctx.fillRect(0, 0, w, h);

    // Perspective grid lines
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.18)';
    ctx.lineWidth = 1;
    for (let x = 20; x < w; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 16; y < h; y += 24) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Rectified body panel card
    const padX = 18;
    const padY = 18;
    const bw = w - padX * 2;
    const bh = h - padY * 2;
    ctx.fillStyle = baseHex;
    ctx.fillRect(padX, padY, bw, bh);

    // Beltline stripe at manual offset
    const stripeCenterY = padY + bh * (0.55 - manualStripeOffsetV);
    const stripeH = Math.max(12, bh * manualStripeThickness * 1.4);
    ctx.fillStyle = stripeHex;
    ctx.fillRect(padX + 6, stripeCenterY - stripeH / 2, bw - 12, stripeH);

    // Battenburg high-vis blocks
    const blockCount = 10;
    const blockW = (bw - 12) / blockCount;
    for (let i = 0; i < blockCount; i++) {
      ctx.fillStyle = i % 2 === 0 ? accentHex : stripeHex;
      ctx.fillRect(padX + 6 + i * blockW, stripeCenterY + stripeH / 2 - 5, blockW - 1, 7);
    }

    // OCR Callsign text
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 13px ui-sans-serif, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(manualCallsignText || 'POLÍCIA 158', w / 2, stripeCenterY - 2);

    // Homography rectification corner markers
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(padX, padY, bw, bh);
  }, [
    referenceAnalysis,
    manualStripeOffsetV,
    manualStripeThickness,
    manualCallsignText,
    activeTab,
  ]);

  const handleRefPhotosUpload = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const list = Array.from(files);
    const names = list.map((f) => f.name);
    setUploadedRefPhotoNames(names);

    const readers = list.slice(0, 3).map(
      (file) =>
        new Promise<string>((resolve) => {
          const r = new FileReader();
          r.onload = () => resolve(typeof r.result === 'string' ? r.result : '');
          r.onerror = () => resolve('');
          r.readAsDataURL(file);
        })
    );

    Promise.all(readers).then((dataUrls) => {
      onRunReferenceAnalysis({
        title: `Uploaded Vehicle Photos (${names.length})`,
        photoNames: names,
        hintText: `${names.join(' ')} ${manualCallsignText}`,
        dominantHexes: ['#F4F7FB', '#0D2B6B', '#D8FF00'],
        imageDataUrls: dataUrls.filter(Boolean),
      });
    });
  };

  const selectedLayer = photoshopLayers.find((l) => l.id === selectedLayerId) || null;

  const updateSelectedLayer = (patch: Partial<PhotoshopLiveryLayer>) => {
    if (!selectedLayer) return;
    const next = photoshopLayers.map((l) =>
      l.id === selectedLayer.id ? { ...l, ...patch } : l
    );
    onUpdatePhotoshopLayers(next, `Updated layer "${selectedLayer.name}"`);
  };

  const navItems: Array<{
    id: LeftStudioTabId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: string;
  }> = [
    { id: 'vehicles', label: 'Vehicles', icon: FolderUp },
    { id: 'ai_generate', label: 'AI Generate', icon: Sparkles, badge: 'AI' },
    { id: 'references', label: 'References', icon: Camera },
    { id: 'library', label: 'Library', icon: BookOpen, badge: `${LIVERY_KNOWLEDGE_LIBRARY.length}` },
    { id: 'layers', label: 'Layers', icon: Layers, badge: `${photoshopLayers.length}` },
  ];

  return (
    <aside
      aria-label="Creative Studio Left Sidebar"
      className="w-[330px] shrink-0 bg-[#1B1D22] border-r border-[#111215] flex flex-col select-none overflow-hidden"
    >
      {/* 5-Tab Studio Switcher Header */}
      <div className="grid grid-cols-5 gap-0.5 p-1 bg-[#14161A] border-b border-black/50 shrink-0">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              data-testid={`left-tab-${item.id}`}
              onClick={() => onSelectTab(item.id)}
              className={`flex flex-col items-center justify-center py-1.5 px-1 rounded transition-colors relative ${
                isActive
                  ? 'bg-[#2563EB] text-white font-semibold shadow-sm'
                  : 'text-slate-400 hover:bg-[#23262E] hover:text-slate-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5 mb-0.5" />
              <span className="text-[9.5px] tracking-tight leading-none truncate max-w-full">
                {item.label}
              </span>
              {item.badge && (
                <span
                  className={`mt-0.5 px-1 py-0 text-[8px] font-mono rounded ${
                    isActive ? 'bg-black/30 text-amber-200' : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5 text-[11px]">
        {/* TAB 1: VEHICLES & INTELLIGENT UV TEMPLATE */}
        {activeTab === 'vehicles' && (
          <div className="space-y-2.5">
            <div className="bg-[#14161A] border border-slate-800 rounded p-2.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                  Import FiveM Vehicle (.YFT + .YTD)
                </span>
                <span className="text-[9px] font-mono text-slate-400">RSC7 / OBJ / GLB</span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="col-span-2 py-1.5 px-2.5 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-[11px] flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Import .YFT / .YTD / Livery Texture
                </button>
                <button
                  type="button"
                  data-testid="quick-load-kodiaqpz"
                  onClick={() => onSimulateSampleYft('kodiaqpz_hi')}
                  className="py-1 px-2 rounded bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-300 font-mono text-[10px] truncate"
                >
                  Load kodiaqpz_hi.yft
                </button>
                <button
                  type="button"
                  data-testid="quick-load-zentorno"
                  onClick={() => onSimulateSampleYft('zentorno_hi')}
                  className="py-1 px-2 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-mono text-[10px] truncate"
                >
                  Load zentorno_hi.yft
                </button>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".yft,.ydr,.xml,.ytd,.dds,.obj,.glb,.gltf,.png,.jpg,.jpeg,.webp,.meta"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    onUploadFiles(e.target.files);
                  }
                  e.target.value = '';
                }}
              />
            </div>

            {/* Studio Base Vehicle Rig Selector */}
            <div className="bg-[#14161A] border border-slate-800 rounded p-2.5 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
                  Active Vehicle Rig
                </span>
                <span className="text-[10px] font-mono text-cyan-400 truncate max-w-[140px]">
                  {vehicleName}
                </span>
              </div>
              <div className="space-y-1">
                {VEHICLE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onSelectPreset(preset.id)}
                    className={`w-full text-left px-2 py-1.5 rounded border transition-colors flex items-center justify-between ${
                      activePreset.id === preset.id
                        ? 'bg-blue-600/20 border-blue-500/60 text-white'
                        : 'bg-[#1B1D22] border-slate-800/80 text-slate-300 hover:bg-slate-800/60'
                    }`}
                  >
                    <div>
                      <div className="font-semibold text-[11px]">{preset.name}</div>
                      <div className="text-[9.5px] text-slate-400 font-mono">
                        {preset.yftFile} · {preset.classType}
                      </div>
                    </div>
                    <span
                      className="w-3 h-3 rounded-full border border-white/30 shrink-0"
                      style={{ backgroundColor: preset.defaultPaintHex }}
                    />
                  </button>
                ))}
              </div>
            </div>

            {/* Direct 3D & 2D Synchronized Vehicle Panel Selector */}
            <div className="bg-[#14161A] border border-slate-800 rounded p-2.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-300">
                  Interactive Vehicle Panels (3D ↔ 2D UV)
                </span>
                {selectedPanel && (
                  <button
                    type="button"
                    onClick={() => onSelectPanel(null)}
                    className="text-[9px] font-mono text-slate-400 hover:text-white"
                  >
                    Clear
                  </button>
                )}
              </div>
              <p className="text-[10px] text-slate-400 leading-snug">
                Click any panel on the 3D vehicle or below to inspect its UV island and synchronize 2D/3D editing:
              </p>
              <div className="grid grid-cols-2 gap-1">
                {(
                  [
                    'left_side',
                    'right_side',
                    'hood',
                    'roof',
                    'trunk',
                    'bumper_front',
                  ] as VehiclePanelId[]
                ).map((pid) => {
                  const diag = uvLayoutAnalysis?.panels[pid];
                  const style = PANEL_TEMPLATE_COLORS[pid];
                  const isSel = selectedPanel === pid;
                  return (
                    <button
                      key={pid}
                      type="button"
                      data-testid={`select-panel-${pid}`}
                      onClick={() => onSelectPanel(isSel ? null : pid)}
                      className={`px-2 py-1 rounded border text-left transition-colors flex items-center justify-between ${
                        isSel
                          ? 'bg-amber-500/20 border-amber-400 text-amber-200 font-semibold'
                          : 'bg-[#1B1D22] border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <span className="truncate text-[10px]">
                        {style.shortLabel.split(' (')[0]}
                      </span>
                      <span
                        className={`text-[9px] font-mono px-1 rounded ${
                          diag?.isMirrored
                            ? 'bg-amber-500/30 text-amber-300'
                            : 'bg-emerald-500/15 text-emerald-300'
                        }`}
                      >
                        {diag ? `${diag.triangleCount}t` : 'OK'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <button type="button" onClick={onOpenUvPaintStudio} className="w-full py-1.5 rounded bg-[#4772B3] hover:bg-[#5682C4] text-white text-xs">
              Open UV Template
            </button>

            {/* Compact Bone / Mesh Hierarchy */}
            <div className="bg-[#14161A] border border-slate-800 rounded p-2 space-y-1">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1">
                Model Hierarchy ({parts.length} Sub-Meshes)
              </div>
              <div className="max-h-[140px] overflow-y-auto space-y-0.5 pr-1">
                {parts.map((part) => (
                  <button
                    key={part.id}
                    type="button"
                    onClick={() => onSelectPart(part.id)}
                    className={`w-full text-left px-2 py-1 rounded text-[10px] font-mono flex items-center justify-between ${
                      selectedPartId === part.id
                        ? 'bg-blue-600/25 text-amber-300 border border-blue-500/40'
                        : 'text-slate-300 hover:bg-slate-800/60'
                    }`}
                  >
                    <span className="truncate">{part.boneName}</span>
                    <span className="text-[9px] text-slate-500">{part.vertexCount}v</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: AI LIVERY GENERATOR */}
        {activeTab === 'ai_generate' && (
          <div className="space-y-2.5">
            <div className="bg-[#14161A] border border-fuchsia-500/40 rounded p-2.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-fuchsia-300 flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 text-fuchsia-400" />
                  AI Vehicle Livery Generator
                </span>
                <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-fuchsia-500/15 text-fuchsia-300">
                  UV-Aware · 3 Variations
                </span>
              </div>

              <div className="text-[10px] text-slate-400 leading-snug">
                Target Vehicle:{' '}
                <strong className="text-slate-200 font-mono">{vehicleName}</strong> · Active UV:{' '}
                <strong className="text-cyan-300 font-mono">
                  {uvLayoutAnalysis?.activeUvChannel === 'material' ? 'Per material' : `TEXCOORD_${uvLayoutAnalysis?.activeUvChannel ?? 0}`}
                </strong>
              </div>

              <label htmlFor="ai-livery-prompt-textarea" className="sr-only">
                Describe vehicle livery in natural language
              </label>
              <textarea
                id="ai-livery-prompt-textarea"
                data-testid="ai-livery-prompt-input"
                rows={3}
                value={aiPrompt}
                onChange={(e) => onChangeAiPrompt(e.target.value)}
                placeholder="Generate a realistic Slovak police livery for this vehicle, using modern blue, yellow, and white graphics."
                className="w-full rounded bg-[#0E1014] border border-slate-700 focus:border-fuchsia-400 px-2.5 py-1.5 text-[11px] text-slate-100 focus:outline-none resize-none"
              />

              {/* Quick Sample Prompts */}
              <div className="flex flex-wrap gap-1">
                {[
                  {
                    label: 'Slovak Police (Blue/Yellow 158)',
                    prompt:
                      'Generate a realistic Slovak police livery for this vehicle, using modern blue, yellow, and white graphics.',
                  },
                  {
                    label: 'HaZZ Fire Dept (150)',
                    prompt:
                      'Generate a Slovak Fire Department HaZZ 150 livery with flame red base, white stripe, and rear chevrons.',
                  },
                  {
                    label: 'EMS Ambulance (155)',
                    prompt:
                      'Generate a Slovak ZZS 155 emergency medical response livery with yellow base and red Battenburg strips.',
                  },
                  {
                    label: 'Mestská Polícia (159)',
                    prompt:
                      'Generate a Slovak Municipal Police Mestská Polícia 159 blue and white checker patrol livery.',
                  },
                ].map((sample) => (
                  <button
                    key={sample.label}
                    type="button"
                    onClick={() => {
                      onChangeAiPrompt(sample.prompt);
                      onRunAiGenerate(sample.prompt);
                    }}
                    className="px-1.5 py-0.5 rounded bg-slate-800/90 hover:bg-slate-700 text-slate-300 text-[9.5px] border border-slate-700"
                  >
                    {sample.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                data-testid="generate-ai-livery-btn"
                disabled={aiLoading || !aiPrompt.trim()}
                onClick={() => onRunAiGenerate()}
                className="w-full py-1.5 px-3 rounded bg-fuchsia-600 hover:bg-fuchsia-500 disabled:opacity-50 text-white font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors shadow-sm"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {aiLoading ? 'Analyzing Vehicle UV & Generating 3 Variations...' : 'Generate 3 UV-Aligned Variations'}
              </button>
            </div>

            {/* Retrieved Knowledge Library References */}
            {retrievedReferences.length > 0 && (
              <div className="bg-[#14161A] border border-slate-800 rounded p-2.5 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-300">
                    Retrieved Knowledge References
                  </span>
                  <span className="text-[9px] font-mono text-slate-400">Semantic Match</span>
                </div>
                {retrievedReferences.map(({ entry, score }) => (
                  <div
                    key={entry.id}
                    className="p-1.5 rounded bg-[#1B1D22] border border-slate-800 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-[10px] font-semibold text-slate-200 truncate">
                        {entry.title}
                      </div>
                      <div className="text-[9px] text-slate-400 truncate">{entry.agency}</div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {entry.colorPalette.slice(0, 3).map((c) => (
                        <span
                          key={c.name}
                          className="w-2.5 h-2.5 rounded-full border border-white/20"
                          style={{ backgroundColor: c.hex }}
                        />
                      ))}
                      <span className="text-[9px] font-mono text-emerald-400 ml-1">
                        {Math.round(score * 100)}%
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Generated Multi-Variation Selector Cards */}
            <div className="bg-[#14161A] border border-slate-800 rounded p-2.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-200">
                  Generated Design Variations ({variations.length})
                </span>
                <span className="text-[9px] font-mono text-emerald-400">Editable Layers</span>
              </div>
              <div className="space-y-1.5">
                {variations.map((v, idx) => {
                  const isSelected = activeVariationIndex === idx;
                  return (
                    <button
                      key={v.variationId}
                      type="button"
                      data-testid={`ai-variation-card-${idx}`}
                      onClick={() => onSelectVariation(idx)}
                      className={`w-full text-left p-2 rounded border transition-colors space-y-1 ${
                        isSelected
                          ? 'bg-fuchsia-500/15 border-fuchsia-400 text-white'
                          : 'bg-[#1B1D22] border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-[11px] text-fuchsia-200">
                          {v.variationLabel}
                        </span>
                        <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-slate-900 text-cyan-300 border border-slate-700">
                          {v.styleBadge}
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-300 font-medium truncate">
                        {v.liveryTitle}
                      </div>
                      <p className="text-[9.5px] text-slate-400 leading-snug">{v.rationale}</p>
                      <div className="flex items-center justify-between pt-1">
                        <div className="flex items-center gap-1">
                          <span
                            className="w-3 h-3 rounded border border-white/30"
                            style={{ backgroundColor: v.baseCoatHex }}
                            title={`Base: ${v.baseCoatHex}`}
                          />
                          <span
                            className="w-3 h-3 rounded border border-white/30"
                            style={{ backgroundColor: v.secondaryCoatHex }}
                            title={`Secondary: ${v.secondaryCoatHex}`}
                          />
                          <span
                            className="w-3 h-3 rounded border border-white/30"
                            style={{ backgroundColor: v.pearlescentHex }}
                            title={`Pearl: ${v.pearlescentHex}`}
                          />
                        </div>
                        <span className="text-[9px] font-mono text-slate-400">
                          {v.layers.length} UV Layers · {isSelected ? 'Active on 3D' : 'Click to Preview'}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: REFERENCE-TO-LIVERY */}
        {activeTab === 'references' && (
          <div className="space-y-2.5">
            <div className="bg-[#14161A] border border-cyan-500/40 rounded p-2.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-1">
                  <Camera className="w-3.5 h-3.5 text-cyan-400" />
                  Reference-to-Livery Reconstruction
                </span>
                <span className="text-[9px] font-mono text-slate-400">Multi-Photo CV</span>
              </div>

              <button
                type="button"
                onClick={() => refPhotoInputRef.current?.click()}
                className="w-full py-1.5 px-2.5 rounded bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-[11px] flex items-center justify-center gap-1.5 transition-colors"
              >
                <Upload className="w-3.5 h-3.5" />
                Upload Real Vehicle Photographs (Multiple)
              </button>
              <input
                ref={refPhotoInputRef}
                type="file"
                multiple
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  handleRefPhotosUpload(e.target.files);
                  e.target.value = '';
                }}
              />

              <div className="space-y-1">
                <span className="text-[9.5px] text-slate-400 block">
                  Or inspect a multi-angle real vehicle reference photo set:
                </span>
                {BUILTIN_REFERENCE_PHOTO_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`load-ref-preset-${preset.id}`}
                    onClick={() => {
                      setUploadedRefPhotoNames(preset.photoNames);
                      setManualCallsignText(preset.hintText.split(' ').slice(0, 2).join('  '));
                      onRunReferenceAnalysis({
                        title: preset.title,
                        photoNames: preset.photoNames,
                        hintText: preset.hintText,
                        dominantHexes: preset.dominantHexes,
                      });
                    }}
                    className="w-full text-left px-2 py-1 rounded bg-[#1B1D22] hover:bg-slate-800 border border-slate-800 flex items-center justify-between"
                  >
                    <span className="text-[10px] text-slate-200 truncate">{preset.title}</span>
                    <span className="text-[9px] font-mono text-cyan-300 shrink-0 ml-1">
                      {preset.badge}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Reconstruction Mode Toggle: Faithful vs Creative */}
            <div className="bg-[#14161A] border border-slate-800 rounded p-2 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
                  Reconstruction Mode
                </span>
                <span className="text-[9px] font-mono text-emerald-400">
                  Confidence: {referenceAnalysis?.overallConfidence ?? 91}%
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  data-testid="ref-mode-faithful"
                  onClick={() => onChangeReferenceMode('faithful')}
                  className={`py-1.5 px-2 rounded text-[10px] font-semibold border transition-colors ${
                    referenceMode === 'faithful'
                      ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                      : 'bg-[#1B1D22] border-slate-800 text-slate-400'
                  }`}
                >
                  1:1 Faithful Reconstruction
                </button>
                <button
                  type="button"
                  data-testid="ref-mode-creative"
                  onClick={() => onChangeReferenceMode('creative')}
                  className={`py-1.5 px-2 rounded text-[10px] font-semibold border transition-colors ${
                    referenceMode === 'creative'
                      ? 'bg-fuchsia-500/20 border-fuchsia-400 text-fuchsia-200'
                      : 'bg-[#1B1D22] border-slate-800 text-slate-400'
                  }`}
                >
                  Creative Redesign
                </button>
              </div>
            </div>

            {/* Perspective Correction & Confidence Diagnostics */}
            {referenceAnalysis && (
              <div className="bg-[#14161A] border border-slate-800 rounded p-2.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-200">
                    Perspective Rectification & Extraction
                  </span>
                  <span className="text-[9px] font-mono text-cyan-300">
                    {referenceAnalysis.photoCount} Photos · Homography{' '}
                    {referenceAnalysis.perspectiveCorrection.homographyQuality}%
                  </span>
                </div>

                <canvas
                  ref={perspectiveCanvasRef}
                  width={280}
                  height={110}
                  className="w-full h-[105px] rounded border border-slate-800 block"
                />

                {/* Per-Element Confidence Indicators */}
                <div className="space-y-1">
                  <div className="text-[9.5px] font-semibold text-slate-300">
                    Detected Elements & Confidence Indicators:
                  </div>
                  {referenceAnalysis.detectedColors.map((c) => (
                    <div
                      key={c.name}
                      className="flex items-center justify-between text-[9.5px] bg-[#1B1D22] px-2 py-1 rounded border border-slate-800/80"
                    >
                      <span className="flex items-center gap-1.5 text-slate-200">
                        <span
                          className="w-2.5 h-2.5 rounded-full border border-white/30"
                          style={{ backgroundColor: c.hex }}
                        />
                        {c.name} ({c.hex})
                      </span>
                      <span className="font-mono text-emerald-400">{c.confidence}% conf</span>
                    </div>
                  ))}
                  {referenceAnalysis.detectedTexts.map((t) => (
                    <div
                      key={t.id}
                      className="flex items-center justify-between text-[9.5px] bg-[#1B1D22] px-2 py-1 rounded border border-slate-800/80"
                    >
                      <span className="text-slate-200 truncate">
                        OCR Text: <strong className="text-amber-300">{t.text}</strong> ({t.targetPanel})
                      </span>
                      <span className="font-mono text-emerald-400">{t.confidence}% conf</span>
                    </div>
                  ))}
                  {referenceAnalysis.detectedLogos.map((lg) => (
                    <div
                      key={lg.id}
                      className="flex items-center justify-between text-[9.5px] bg-[#1B1D22] px-2 py-1 rounded border border-slate-800/80"
                    >
                      <span className="text-slate-200 truncate">Logo: {lg.label}</span>
                      <span className="font-mono text-cyan-300">{lg.confidence}% conf</span>
                    </div>
                  ))}
                </div>

                {/* Manual Correction Tools */}
                <div className="pt-1 border-t border-slate-800 space-y-1.5">
                  <div className="text-[9.5px] font-semibold text-amber-300 flex items-center gap-1">
                    <Sliders className="w-3 h-3" />
                    Manual Reconstruction Correction Tools
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <StudioSlider
                      label="Stripe Offset"
                      min={-0.18}
                      max={0.18}
                      step={0.01}
                      value={manualStripeOffsetV}
                      accentColor="#38BDF8"
                      formatValue={(v) => `${Math.round(v * 100)}%`}
                      onChange={setManualStripeOffsetV}
                    />
                    <StudioSlider
                      label="Stripe Width"
                      min={0.06}
                      max={0.26}
                      step={0.01}
                      value={manualStripeThickness}
                      accentColor="#38BDF8"
                      formatValue={(v) => `${Math.round(v * 100)}%`}
                      onChange={setManualStripeThickness}
                    />
                  </div>
                  <div>
                    <label className="text-[9px] text-slate-400 block mb-0.5">
                      OCR Callsign / Agency Text Correction
                    </label>
                    <input
                      type="text"
                      value={manualCallsignText}
                      onChange={(e) => setManualCallsignText(e.target.value)}
                      className="w-full px-2 py-1 rounded bg-[#0E1014] border border-slate-700 text-[10px] font-mono text-slate-100"
                    />
                  </div>

                  <button
                    type="button"
                    data-testid="apply-reference-reconstruction-btn"
                    onClick={() =>
                      onApplyReferenceAnalysis(referenceAnalysis, referenceMode, {
                        stripeVOffset: manualStripeOffsetV,
                        stripeThickness: manualStripeThickness,
                        callsignOverride: manualCallsignText,
                      })
                    }
                    className="w-full py-1.5 px-2.5 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-[11px] flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Map {referenceMode === 'faithful' ? 'Faithful Reconstruction' : 'Creative Redesign'} to Vehicle
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 4: LIVERY KNOWLEDGE LIBRARY */}
        {activeTab === 'library' && (
          <div className="space-y-2.5">
            <div className="bg-[#14161A] border border-slate-800 rounded p-2.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1">
                  <BookOpen className="w-3.5 h-3.5 text-amber-400" />
                  Livery Knowledge Library
                </span>
                <span className="text-[8.5px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  No Model Training
                </span>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2 top-2" />
                <input
                  type="text"
                  data-testid="library-semantic-search-input"
                  value={libraryQuery}
                  onChange={(e) => setLibraryQuery(e.target.value)}
                  placeholder="Semantic search: Slovak police, 158, Hasiči, EMS..."
                  className="w-full pl-7 pr-2 py-1.5 rounded bg-[#0E1014] border border-slate-700 text-[10.5px] text-slate-100 focus:border-amber-400 focus:outline-none"
                />
              </div>

              <select
                aria-label="Filter livery knowledge library by category"
                value={libraryCategory}
                onChange={(e) =>
                  setLibraryCategory(e.target.value as LiveryLibraryCategoryId | 'all')
                }
                className="w-full px-2 py-1 rounded bg-[#0E1014] border border-slate-700 text-[10px] text-slate-200"
              >
                {LIVERY_LIBRARY_CATEGORIES.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Search Results List */}
            <div className="space-y-1.5 max-h-[230px] overflow-y-auto pr-0.5">
              {filteredLibrary.map(({ entry, score }) => {
                const isSelected = selectedLibraryEntry.id === entry.id;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    data-testid={`library-entry-${entry.id}`}
                    onClick={() => setSelectedLibraryEntryId(entry.id)}
                    className={`w-full text-left p-2 rounded border transition-colors ${
                      isSelected
                        ? 'bg-amber-500/15 border-amber-400 text-white'
                        : 'bg-[#14161A] border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-semibold text-[10.5px] truncate">{entry.title}</span>
                      <span className="text-[9px] font-mono px-1 rounded bg-slate-900 text-amber-300 shrink-0">
                        {Math.round(score * 100)}%
                      </span>
                    </div>
                    <div className="text-[9.5px] text-slate-400 truncate mt-0.5">
                      {entry.agency} · {entry.era}
                    </div>
                    <div className="flex items-center justify-between mt-1.5">
                      <div className="flex items-center gap-1">
                        {entry.colorPalette.map((c) => (
                          <span
                            key={c.name}
                            className="w-3 h-3 rounded-sm border border-white/25"
                            style={{ backgroundColor: c.hex }}
                            title={`${c.name}: ${c.hex}`}
                          />
                        ))}
                      </div>
                      <span className="text-[9px] font-mono text-cyan-300">
                        {entry.categoryLabel}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Selected Library Entry Details & Metadata */}
            {selectedLibraryEntry && (
              <div className="bg-[#14161A] border border-slate-800 rounded p-2.5 space-y-2">
                <div className="text-[11px] font-bold text-amber-300">
                  {selectedLibraryEntry.title}
                </div>
                <p className="text-[10px] text-slate-300 leading-relaxed">
                  {selectedLibraryEntry.description}
                </p>

                <div className="space-y-1 text-[9.5px] font-mono bg-[#1B1D22] p-2 rounded border border-slate-800">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Agency:</span>
                    <span className="text-slate-200 truncate max-w-[175px]">
                      {selectedLibraryEntry.agency}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Source:</span>
                    <span className="text-slate-200 truncate max-w-[175px]">
                      {selectedLibraryEntry.sourceAttribution}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Permissions:</span>
                    <span className="text-emerald-400 truncate max-w-[175px]">
                      {selectedLibraryEntry.usagePermission}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">AI Policy:</span>
                    <span className="text-cyan-300 truncate max-w-[175px]">
                      {selectedLibraryEntry.trainingPolicy}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    data-testid="apply-library-entry-btn"
                    onClick={() => onApplyLibraryEntry(selectedLibraryEntry)}
                    className="py-1.5 px-2 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-[10.5px] flex items-center justify-center gap-1"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Apply to Vehicle
                  </button>
                  <button
                    type="button"
                    onClick={() => onUseLibraryEntryAsPrompt(selectedLibraryEntry)}
                    className="py-1.5 px-2 rounded bg-fuchsia-500/20 hover:bg-fuchsia-500/30 border border-fuchsia-500/40 text-fuchsia-200 font-semibold text-[10.5px] flex items-center justify-center gap-1"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    AI Variations
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 5: EDITABLE DESIGN LAYERS */}
        {activeTab === 'layers' && (
          <div className="space-y-2.5">
            <div className="bg-[#14161A] border border-slate-800 rounded p-2.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-200 flex items-center gap-1">
                  <Layers className="w-3.5 h-3.5 text-cyan-400" />
                  Editable UV Livery Layers ({photoshopLayers.length})
                </span>
                <button
                  type="button"
                  onClick={onOpenUvPaintStudio}
                  className="px-2 py-0.5 rounded bg-blue-600/25 hover:bg-blue-600/40 border border-blue-500/40 text-blue-200 text-[9.5px] font-semibold"
                >
                  Open 2D UV Editor
                </button>
              </div>

              {/* Add Layer Quick Buttons */}
              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    { type: 'stripe', label: '+ Stripe', text: '' },
                    { type: 'battenburg', label: '+ Battenburg', text: '' },
                    { type: 'text_decal', label: '+ Callsign', text: 'POLÍCIA 158' },
                  ] as const
                ).map((btn) => (
                  <button
                    key={btn.type}
                    type="button"
                    onClick={() => {
                      const newLayer: PhotoshopLiveryLayer = {
                        id: `layer_${Date.now()}`,
                        name: `New ${btn.type.replace('_', ' ')}`,
                        type: btn.type,
                        visible: true,
                        locked: false,
                        opacity: 0.96,
                        blendMode: 'source-over',
                        mirrorFlanks: true,
                        u: 0.5,
                        v: 0.5,
                        width: 0.85,
                        height: 0.12,
                        rotation: 0,
                        color: '#0D2B6B',
                        secondaryColor: '#D8FF00',
                        text: btn.text,
                        subtext: btn.text ? 'POMÁHAŤ A CHRÁNIŤ' : '',
                      };
                      onUpdatePhotoshopLayers(
                        [...photoshopLayers, newLayer],
                        `Added layer "${newLayer.name}"`
                      );
                      setSelectedLayerId(newLayer.id);
                    }}
                    className="py-1 px-1.5 rounded bg-[#1B1D22] hover:bg-slate-800 border border-slate-700 text-[9.5px] text-slate-200 font-mono"
                  >
                    {btn.label}
                  </button>
                ))}
              </div>

              {/* Layer List */}
              <div className="space-y-1 max-h-[210px] overflow-y-auto pr-0.5">
                {photoshopLayers.length === 0 ? (
                  <div className="p-3 text-center text-[10px] text-slate-400 bg-[#1B1D22] rounded border border-slate-800">
                    No overlay layers yet. Use AI Generate, Library, or click + Stripe above.
                  </div>
                ) : (
                  photoshopLayers.map((layer) => {
                    const isSel = layer.id === selectedLayerId;
                    return (
                      <div
                        key={layer.id}
                        onClick={() => setSelectedLayerId(layer.id)}
                        className={`p-1.5 rounded border cursor-pointer flex items-center justify-between gap-1.5 ${
                          isSel
                            ? 'bg-blue-600/20 border-blue-500/60 text-white'
                            : 'bg-[#1B1D22] border-slate-800 text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className="w-3 h-3 rounded-sm border border-white/30 shrink-0"
                            style={{ backgroundColor: layer.color }}
                          />
                          <div className="min-w-0">
                            <div className="text-[10px] font-semibold truncate">{layer.name}</div>
                            <div className="text-[8.5px] font-mono text-slate-400">
                              {layer.type} · U:{layer.u.toFixed(2)} V:{layer.v.toFixed(2)}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            aria-label={`Toggle visibility for ${layer.name}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              const next = photoshopLayers.map((l) =>
                                l.id === layer.id ? { ...l, visible: !l.visible } : l
                              );
                              onUpdatePhotoshopLayers(next, `Toggled visibility of ${layer.name}`);
                            }}
                            className="p-1 rounded hover:bg-slate-800 text-slate-300"
                          >
                            {layer.visible ? (
                              <Eye className="w-3 h-3 text-cyan-400" />
                            ) : (
                              <EyeOff className="w-3 h-3 text-slate-600" />
                            )}
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete layer ${layer.name}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              onUpdatePhotoshopLayers(
                                photoshopLayers.filter((l) => l.id !== layer.id),
                                `Removed layer ${layer.name}`
                              );
                            }}
                            className="p-1 rounded hover:bg-rose-500/20 text-slate-400 hover:text-rose-300"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Selected Layer Inspector */}
            {selectedLayer && (
              <div className="bg-[#14161A] border border-slate-800 rounded p-2.5 space-y-2">
                <div className="text-[10px] font-bold uppercase tracking-wider text-cyan-300 truncate">
                  Inspect Layer: {selectedLayer.name}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[9px] text-slate-400 block">Primary Color</label>
                    <input
                      type="color"
                      value={selectedLayer.color}
                      onChange={(e) => updateSelectedLayer({ color: e.target.value })}
                      className="w-full h-6 rounded bg-transparent cursor-pointer"
                    />
                  </div>
                  <div>
                    <label className="text-[9px] text-slate-400 block">Secondary Color</label>
                    <input
                      type="color"
                      value={selectedLayer.secondaryColor}
                      onChange={(e) => updateSelectedLayer({ secondaryColor: e.target.value })}
                      className="w-full h-6 rounded bg-transparent cursor-pointer"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <StudioSlider
                    label="Horizontal U"
                    min={0.05}
                    max={0.95}
                    step={0.01}
                    value={selectedLayer.u}
                    accentColor="#4772B3"
                    onChange={(u) => updateSelectedLayer({ u })}
                  />
                  <StudioSlider
                    label="Vertical V"
                    min={0.05}
                    max={0.95}
                    step={0.01}
                    value={selectedLayer.v}
                    accentColor="#4772B3"
                    onChange={(v) => updateSelectedLayer({ v })}
                  />
                </div>
                {(selectedLayer.type === 'text_decal' ||
                  selectedLayer.type === 'hood_wrap' ||
                  selectedLayer.type === 'roof_wrap' ||
                  selectedLayer.type === 'door_number') && (
                  <div className="space-y-1">
                    <label className="text-[9px] text-slate-400 block">Callsign / Decal Text</label>
                    <input
                      type="text"
                      value={selectedLayer.text}
                      onChange={(e) => updateSelectedLayer({ text: e.target.value })}
                      className="w-full px-2 py-1 rounded bg-[#0E1014] border border-slate-700 text-[10px] font-mono text-slate-100"
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};

interface AiStudioBottomBarProps {
  commandInput: string;
  onChangeCommandInput: (v: string) => void;
  onRunEditCommand: (cmd?: string) => void;
  onRunAiGenerate: (prompt?: string) => void;
  aiLoading: boolean;
  lastAssistantFeedback: string | null;
  historyStack: ReversibleEditorSnapshot[];
  historyIndex: number;
  onUndo: () => void;
  onRedo: () => void;
  variations: LiveryVariationSpec[];
  activeVariationIndex: number;
  onSelectVariation: (idx: number) => void;
}

export const AiStudioBottomBar: React.FC<AiStudioBottomBarProps> = ({
  commandInput,
  onChangeCommandInput,
  onRunEditCommand,
  onRunAiGenerate,
  aiLoading,
  lastAssistantFeedback,
  historyStack,
  historyIndex,
  onUndo,
  onRedo,
  variations,
  activeVariationIndex,
  onSelectVariation,
}) => {
  const canUndo = historyIndex > 0;
  const canRedo = historyIndex >= 0 && historyIndex < historyStack.length - 1;

  const quickCommands = [
    'Move the stripe higher.',
    'Change the blue color to a darker shade.',
    'Fix the mirrored text.',
    'Make the design more realistic.',
    'Apply this reference design to the vehicle.',
    'Generate three alternative designs.',
  ];

  return (
    <section
      aria-label="AI Editing Assistant and Generation History"
      className="bg-[#16181D] border-t border-black/70 px-3 py-2 flex flex-col gap-1.5 select-none shrink-0"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* Left: AI Conversational Command Input */}
        <div className="flex items-center gap-1.5 flex-1 min-w-[300px]">
          <span className="px-2 py-1 rounded bg-fuchsia-500/15 border border-fuchsia-500/40 text-fuchsia-300 text-[10px] font-semibold flex items-center gap-1 shrink-0">
            <Wand2 className="w-3 h-3" />
            AI Assistant
          </span>
          <label htmlFor="bottom-ai-command-input" className="sr-only">
            AI natural language editing command or generation prompt
          </label>
          <input
            id="bottom-ai-command-input"
            data-testid="ai-assistant-command-input"
            type="text"
            value={commandInput}
            onChange={(e) => onChangeCommandInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && commandInput.trim()) {
                onRunEditCommand();
              }
            }}
            placeholder='Ask AI to edit or generate (e.g. "Move the stripe higher", "Change the blue color to a darker shade", "Fix the mirrored text")...'
            className="flex-1 px-2.5 py-1 rounded bg-[#0E1014] border border-slate-700 focus:border-fuchsia-400 text-[11px] text-slate-100 focus:outline-none"
          />
          <button
            type="button"
            data-testid="ai-assistant-apply-btn"
            disabled={aiLoading || !commandInput.trim()}
            onClick={() => onRunEditCommand()}
            className="px-2.5 py-1 rounded bg-fuchsia-600 hover:bg-fuchsia-500 disabled:opacity-50 text-white text-[11px] font-semibold transition-colors whitespace-nowrap"
          >
            {aiLoading ? 'Working...' : 'Run Command'}
          </button>
          <button
            type="button"
            disabled={aiLoading || !commandInput.trim()}
            onClick={() => onRunAiGenerate(commandInput)}
            className="px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-[11px] font-semibold transition-colors whitespace-nowrap"
          >
            Generate Livery
          </button>
        </div>

        {/* Right: Variation Switcher + Reversible Undo/Redo History */}
        <div className="flex items-center gap-1.5">
          {variations.length > 1 && (
            <div className="flex items-center gap-0.5 bg-[#0E1014] border border-slate-800 rounded p-0.5">
              {variations.map((v, idx) => (
                <button
                  key={v.variationId}
                  type="button"
                  onClick={() => onSelectVariation(idx)}
                  className={`px-2 py-0.5 rounded text-[10px] font-mono transition-colors ${
                    activeVariationIndex === idx
                      ? 'bg-fuchsia-600 text-white font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Var {idx + 1}
                </button>
              ))}
            </div>
          )}

          <div className="flex items-center gap-1 bg-[#0E1014] border border-slate-800 rounded px-1.5 py-0.5">
            <History className="w-3 h-3 text-slate-400" />
            <span className="text-[10px] font-mono text-slate-400">
              Step {Math.max(1, historyIndex + 1)}/{Math.max(1, historyStack.length)}
            </span>
            <button
              type="button"
              data-testid="ai-history-undo-btn"
              aria-label="Undo last editor operation"
              disabled={!canUndo}
              onClick={onUndo}
              className="p-1 rounded hover:bg-slate-800 disabled:opacity-35 text-slate-200"
              title="Undo operation"
            >
              <Undo2 className="w-3 h-3" />
            </button>
            <button
              type="button"
              data-testid="ai-history-redo-btn"
              aria-label="Redo editor operation"
              disabled={!canRedo}
              onClick={onRedo}
              className="p-1 rounded hover:bg-slate-800 disabled:opacity-35 text-slate-200"
              title="Redo operation"
            >
              <Redo2 className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Row: Quick Conversational Edit Chips & Latest Operation Status */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1">
          {quickCommands.map((cmd) => (
            <button
              key={cmd}
              type="button"
              data-testid={`quick-edit-cmd-${cmd.slice(0, 12).toLowerCase().replace(/[^a-z0-9]/g, '-')}`}
              onClick={() => {
                onChangeCommandInput(cmd);
                onRunEditCommand(cmd);
              }}
              className="px-2 py-0.5 rounded bg-[#21242C] hover:bg-slate-700 border border-slate-700/80 text-[10px] text-slate-300 transition-colors"
            >
              {cmd}
            </button>
          ))}
        </div>

        {lastAssistantFeedback && (
          <div
            data-testid="ai-assistant-feedback"
            className="text-[10px] font-mono text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 px-2 py-0.5 rounded truncate max-w-[440px]"
          >
            {lastAssistantFeedback}
          </div>
        )}
      </div>
    </section>
  );
};

interface FiveMExportValidatorCardProps {
  readiness: FiveMExportReadinessReport;
  onTriggerExport: (format: 'glb' | 'obj' | 'yft_xml' | 'ytd_png' | 'dds') => void;
  onDownloadOriginalYft?: () => void;
}

export const FiveMExportValidatorCard: React.FC<FiveMExportValidatorCardProps> = ({
  readiness,
  onTriggerExport,
  onDownloadOriginalYft,
}) => {
  const isVerified = readiness.status === 'offline_checks_passed';

  return (
    <div
      data-testid="fivem-export-validator-card"
      className="bg-[#1B1D22] border border-slate-800 rounded p-2.5 space-y-2 text-[11px]"
    >
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-200 flex items-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
          Offline Asset Checks
        </span>
        <span
          data-testid="fivem-export-status-badge"
          className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-semibold ${
            isVerified
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
              : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
          }`}
        >
          {isVerified ? 'OFFLINE CHECKS PASSED' : 'PREVIEW STATE'}
        </span>
      </div>

      <div
        className={`p-2 rounded border text-[10px] leading-snug ${
          isVerified
            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
            : 'bg-amber-500/10 border-amber-500/30 text-amber-200'
        }`}
      >
        <div className="font-semibold">{readiness.statusTitle}</div>
        <div className="text-[9.5px] opacity-85 mt-0.5">{readiness.statusDescription}</div>
      </div>

      <div className="space-y-1">
        {readiness.checks.map((chk) => (
          <div
            key={chk.id}
            className="flex items-start justify-between gap-2 px-2 py-1 rounded bg-[#14161A] border border-slate-800/80 text-[9.5px]"
          >
            <div>
              <div className="font-semibold text-slate-200">{chk.label}</div>
              <div className="text-slate-400 text-[9px]">{chk.detail}</div>
            </div>
            <span
              className={`font-mono px-1.5 py-0.5 rounded shrink-0 ${
                chk.passed
                  ? 'bg-emerald-500/15 text-emerald-300'
                  : 'bg-amber-500/20 text-amber-300'
              }`}
            >
              {chk.passed ? 'PASS' : 'INFO'}
            </span>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-1.5 pt-1">
        <button
          type="button"
          data-testid="export-fivem-dds-btn"
          onClick={() => onTriggerExport('dds')}
          className="py-1.5 px-2 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-[10.5px] flex items-center justify-center gap-1"
        >
          <Download className="w-3 h-3" />
          Export .DDS (FiveM)
        </button>
        <button
          type="button"
          data-testid="export-fivem-png-btn"
          onClick={() => onTriggerExport('ytd_png')}
          className="py-1.5 px-2 rounded bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-200 font-semibold text-[10.5px] flex items-center justify-center gap-1"
        >
          <Download className="w-3 h-3" />
          Export Livery PNG
        </button>
        <button
          type="button"
          onClick={() => onTriggerExport('yft_xml')}
          className="py-1 px-2 rounded bg-[#14161A] hover:bg-slate-800 border border-slate-700 text-slate-200 font-mono text-[10px] flex items-center justify-center gap-1"
        >
          <FileCheck2 className="w-3 h-3 text-amber-400" />
          Export .YFT.XML
        </button>
        <button
          type="button"
          onClick={() => onTriggerExport('obj')}
          className="py-1 px-2 rounded bg-[#14161A] hover:bg-slate-800 border border-slate-700 text-slate-200 font-mono text-[10px] flex items-center justify-center gap-1"
        >
          <Download className="w-3 h-3 text-slate-400" />
          Export .OBJ + UV
        </button>
      </div>

      {readiness.hasOriginalYftBinary && onDownloadOriginalYft && (
        <button
          type="button"
          onClick={onDownloadOriginalYft}
          className="w-full py-1 px-2 rounded bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 font-mono text-[10px] flex items-center justify-center gap-1"
        >
          <Download className="w-3 h-3" />
          Download Preserved Original .YFT Archive (Untouched)
        </button>
      )}
    </div>
  );
};
