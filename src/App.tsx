import { encodeStudioProject, decodeStudioProject } from './utils/studioProjectArchive';
import { ReadyToPaintExportDialog, type ReadyToPaintOptions } from './components/ReadyToPaintExportDialog';
import { StudioWorkspaceNavigation, StudioAccountArea } from './components/StudioWorkspaceHeader';
import { isStudioWorkspaceAvailable, workspaceDefinition, workspaceFromLegacy, type StudioWorkspaceId } from './utils/studioWorkspace';
import { creditStatus, studioFetch, StudioCreditError } from './utils/studioCredits';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { EmergencyLightsPanel } from './components/EmergencyLightsPanel';
import { VehicleExtrasPanel } from './components/VehicleExtrasPanel';
import { inspectEmergencyLights, exportEmergencyLights, exportFullVehicleResource, convertElsToNonEls, type ElsConversionRequestOptions } from './utils/emergencyLightsClient';
import { createEmergencyOperationTracker } from './utils/emergencyOperationState';
import { inspectEmergencyMeta } from './utils/emergencyMeta';
import { parseElsVcfXml, type ElsExtraPickRequest, type ElsExtraPreview, type ElsVcfParsed } from './utils/elsToNonEls';
import type { EmergencyInspection, EmergencyLight } from './utils/emergencyLights';
import { isEmergencyEmissiveShader } from './utils/emergencyLights';
import { emergencyPlaybackLights, type EmergencyPlaybackMode } from './utils/emergencyPlayback';
import { assertEmergencyControlBindings, readEmergencyConfiguration, EMPTY_EMERGENCY_CONTROLS, type EmergencyControls, type EmergencySavedConfiguration } from './utils/emergencyConfiguration';
import { hasDecalTextureUser } from './utils/vehicleTextureAlpha';
import { VisualUvEditor } from './components/VisualUvEditor';
import type { UvPreview, VisualUvIsland } from './utils/visualUv';
import { requestAdvancedUv } from './utils/advancedUvClient';
import type { NativeUvEdit } from './utils/advancedUv';
import { resetPanelLayout, WorkspacePanel, ViewportFrame } from './components/ResizablePanels';
import { PhotoStudioPanel } from './components/PhotoStudioPanel';
import type { OfflinePhotoRequest } from './utils/offlinePhotoClient';
import { DEFAULT_PHOTO_SETTINGS, photoDimensions, photoFilename, type PhotoCameraRequest, type PhotoCaptureRequest } from './utils/photoStudio';
import { fingerprintVehicleGeometry, getNativeExportBlockers, MODE_B_LIMITATION, vehicleAssetKey, type OriginalVehicleAsset } from './utils/readyToPaint';
import { requestReadyToPaintZip } from './utils/readyToPaintClient';
import { getSharedSurfaceTargets, isSurfaceColor } from './utils/surfaceTextures';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  generateCodeWalkerYftXml,
  RageMaterialSpec,
  UvProjectionMode,
  VehiclePartSpec,
  VehicleRigState,
  YftMetadataSummary,
  YtdTextureEntry,
} from './utils/rageFormats';
import {
  createInitialMaterials,
  createInitialParts,
  createInitialRigState,
  createInitialYtdDictionary,
  LiveryLayerPresetId,
  LiveryStampCommand,
  PhotoshopLiveryLayer,
  StudioEnvironmentId,
  VEHICLE_PRESETS,
  VehiclePresetConfig,
} from './utils/vehiclePresets';
import {
  createSampleUploadableYftBuffer,
  ParsedYftPartGeometry,
  parseUploadedVehicleBuffer,
} from './utils/yftMeshParser';
import {
  findBestLiveryTexture,
} from './utils/rsc7BinaryParser';
import {
  DEFAULT_LIVERY_TEXTURE_TRANSFORM,
  inspectAndCorrectVehicleUvLayout,
  LiveryTextureTransform,
  PANEL_TEMPLATE_COLORS,
  renderVehicleUvTemplateToCanvas,
  VehiclePanelId,
  VehicleUvLayoutAnalysis,
  type PaintableTextureTarget,
} from './utils/liveryUvMapper';
import {
  applyCustomPlaneCut,
  applyLoopCutAtOffset,
  applyMeshEditOperation,
  BlenderInteractionMode,
  BlenderModifierItem,
  BlenderModifierType,
  buildCustomModPartPositions,
  CustomPartPrimitiveType,
  MeshEditOperationType,
} from './utils/blenderMeshOps';
import { StudioSlider } from './components/StudioSlider';
import {
  BlenderContextMenu,
  BlenderShortcutsModal,
  type BlenderContextActionId,
} from './components/BlenderContextMenu';
import {
  CameraPresetId,
  GizmoModeId,
  ShadingModeId,
  Viewport3D,
  type LiveryViewCaptureRequest,
} from './components/Viewport3D';
import { LiveryStudioV1Panel } from './components/LiveryStudioV1Panel';
import { AlignedPhotoWrap } from './components/AlignedPhotoWrap';
import { LicensePlatePanel } from './components/LicensePlatePanel';
import type { PlatePreview, PlateSurface } from './three/licensePlatePreview';
import type { PlateMount } from './utils/licensePlates';
import { applyLicensePlates } from './utils/licensePlatesClient';
import { markNativeModelsForDownload } from './utils/modelExportMarkClient';
import { importedPartSpec, isSameVehicleAssetSet, mergeAppliedVehiclePatch, nativeTextureEntries, type AppliedVehicleChange, type VehicleAssetSet } from './utils/appliedVehicle';
import {
  bakeLiveryStudioConceptToDataUrl,
  validateLiveryStudioTarget,
  type LiveryStudioConcept,
  type VehicleIdentity,
} from './utils/liveryStudioV1';
import {
  encodeLiveryReferencePhotos,
  generateLiveryConceptsViaApi,
  identifyVehicleViaApi,
  loadLiveryEmblem,
} from './utils/liveryStudioV1Client';
import { UvMapStudio, type TemplateExportConfig } from './components/UvMapStudio';
import { bodyUvTemplateView, getUvTemplateTargets } from './utils/bodyUvTemplates';
import { PROJECTED_BODY_TARGET, serializeProjectedBodyObj } from './utils/bodyUvProjection';
import { normalizeTextureTarget } from './utils/uvTemplateRenderer';
import { useLiveryTexture } from './hooks/useLiveryTexture';
import { getBoundLiveryImage, resetMaterialUvTransforms } from './utils/textureBinding';
import { readStaticGltf } from './three/gltfImport';
import { importArchiveInWorker, importVehicleInWorker } from './utils/vehicleImportClient';
import {
  FiveMExportValidatorCard,
  LeftStudioTabId,
} from './components/AiLiveryCreativeStudio';
import {
  adaptLayersToVehicleUvLayout,
  analyzeAndReconstructReferencePhotos,
  evaluateFiveMExportReadiness,
  executeConversationalEditCommand,
  generateUvAwareLiveryVariations,
  LiveryKnowledgeEntry,
  LiveryVariationSpec,
  ReferencePhotoAnalysisResult,
  ReversibleEditorSnapshot,
} from './utils/liveryKnowledgeLibrary';
import {
  BlenderLeftToolShelf,
  BlenderPropertiesTabId,
  BlenderRightOutlinerAndProperties,
  BlenderViewportGizmoAndNav,
} from './components/BlenderToolPanels';
import {
  computePartOffsetForWorldTarget,
  computeWorldCenterFromOffset,
  toggleAxisConstraint,
  type TransformAxisConstraint,
  type TransformSpaceMode,
} from './utils/viewportFraming';
import {
  canRedoScene,
  canUndoScene,
  createEmptySceneHistory,
  recordSceneEdit,
  replaceActiveSceneSnapshot,
  stepSceneRedo,
  stepSceneUndo,
  type SceneHistoryState,
  type SceneSnapshot,
} from './utils/sceneHistory';
import {
  Box,
  Camera,
  ChevronDown,
  Circle,
  Download,
  Eye,
  FolderOpen,
  Grid,
  Layers,
  Magnet,
  Maximize2,
  Minimize2,
  Plus,
  Redo2,
  RotateCw,
  Sliders,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
  Zap,
} from 'lucide-react';

export type BlenderWorkspaceId =
  | 'Layout'
  | 'Modeling'
  | 'Sculpting'
  | 'UV Editing'
  | 'Texture Paint'
  | 'Shading'
  | 'Rendering';

const EMPTY_NATIVE_UV_EDITS: NativeUvEdit[] = [];

export default function App() {
  const [studioWorkspace, setStudioWorkspace] = useState<StudioWorkspaceId>('model');
  const activeWorkspace: BlenderWorkspaceId = studioWorkspace === 'uv' ? 'UV Editing' : studioWorkspace === 'livery' ? 'Texture Paint' : studioWorkspace === 'materials' ? 'Shading' : studioWorkspace === 'photoshoot' ? 'Rendering' : 'Layout';
  const showPhotoshooting = studioWorkspace === 'photoshoot';
  const previousWorkspace = useRef<StudioWorkspaceId>('model');
  const workspaceViews = useRef<Partial<Record<StudioWorkspaceId, { mode: BlenderInteractionMode; gizmo: GizmoModeId; tool: string; property: BlenderPropertiesTabId; dockCollapsed: boolean; sidebar: boolean }>>>({});
  const [photoSettings, setPhotoSettings] = useState(DEFAULT_PHOTO_SETTINGS);
  const [photoSelectedPartId, setPhotoSelectedPartId] = useState('');
  const [photoCameraRequest, setPhotoCameraRequest] = useState<PhotoCameraRequest | null>(null);
  const [photoCaptureRequest, setPhotoCaptureRequest] = useState<PhotoCaptureRequest | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [offlinePhotoRequest, setOfflinePhotoRequest] = useState<OfflinePhotoRequest | null>(null);
  const [photoError, setPhotoError] = useState('');
  const [photoMessage, setPhotoMessage] = useState('');
  const photoRequestId = useRef(0);
  const [activeCustomYftName, setActiveCustomYftName] = useState<string | null>(null);

  const [parts, setParts] = useState<VehiclePartSpec[]>(() => createInitialParts());
  const [materials, setMaterials] = useState<Record<string, RageMaterialSpec>>(() =>
    createInitialMaterials()
  );
  const [rigState, setRigState] = useState<VehicleRigState>(() => createInitialRigState());
  const viewportRigState = useMemo(() => showPhotoshooting ? { ...rigState, turntableSpeed: 0 } : rigState, [rigState, showPhotoshooting]);
  const [ytdEntries, setYtdEntries] = useState<YtdTextureEntry[]>(() =>
    createInitialYtdDictionary()
  );

  const [selectedPartId, setSelectedPartId] = useState<string>('Cube');
  const [activeMaterialId, setActiveMaterialId] = useState<string>('mat_paint_primary');
  const [activePropTab, setActivePropTab] = useState<BlenderPropertiesTabId>('object');
  const [isRightDockCollapsed, setIsRightDockCollapsed] = useState<boolean>(false);
  const [showNPanel, setShowNPanel] = useState<boolean>(false);

  const [interactionMode, setInteractionMode] = useState<BlenderInteractionMode>('OBJECT');
  const [activeLeftTool, setActiveLeftTool] = useState<string>('select_box');
  const [cameraPreset, setCameraPreset] = useState<CameraPresetId>('perspective');
  const [shadingMode, setShadingMode] = useState<ShadingModeId>('pbr');
  const [gizmoMode, setGizmoMode] = useState<GizmoModeId>('select');
  const [studioEnvironment, setStudioEnvironment] = useState<StudioEnvironmentId>('blender_dark');
  const [showOverlays, setShowOverlays] = useState<boolean>(true);
  const [showWheels, setShowWheels] = useState(true);
  const [xRayMode, setXRayMode] = useState<boolean>(false);
  const [showUvSeamGrid, setShowUvSeamGrid] = useState<boolean>(false);
  const [showCollisionWireframe, setShowCollisionWireframe] = useState<boolean>(false);
  const [showSkeletonBones, setShowSkeletonBones] = useState<boolean>(false);
  const [snapEnabled, setSnapEnabled] = useState<boolean>(false);

  const [addMenuOpen, setAddMenuOpen] = useState<boolean>(false);
  const [fileMenuOpen, setFileMenuOpen] = useState<boolean>(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [viewMenuOpen, setViewMenuOpen] = useState<boolean>(false);
  const [selectMenuOpen, setSelectMenuOpen] = useState<boolean>(false);
  const [objectMenuOpen, setObjectMenuOpen] = useState<boolean>(false);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    source: 'viewport' | 'outliner';
    partId: string;
  } | null>(null);
  const [shortcutsModalOpen, setShortcutsModalOpen] = useState<boolean>(false);
  const [renameModal, setRenameModal] = useState<{ partId: string; draft: string } | null>(null);
  const [clipboardPart, setClipboardPart] = useState<{
    spec: VehiclePartSpec;
    geometry: ParsedYftPartGeometry | null;
  } | null>(null);
  const [cursorPosition, setCursorPosition] = useState<[number, number, number]>([0, 0, 0]);
  const [loopCutAxis, setLoopCutAxis] = useState<'x' | 'y' | 'z'>('x');
  const [measureInfo, setMeasureInfo] = useState<{
    distance: number;
    dx: number;
    dy: number;
    dz: number;
  } | null>(null);
  const [clearAnnotationsTrigger, setClearAnnotationsTrigger] = useState(0);
  const [clearMeasureTrigger, setClearMeasureTrigger] = useState(0);
  const [frameSelectedTrigger, setFrameSelectedTrigger] = useState(0);
  const [transformSpace, setTransformSpace] = useState<TransformSpaceMode>('world');
  const [transformAxis, setTransformAxis] = useState<TransformAxisConstraint>('all');
  const [snapMenuOpen, setSnapMenuOpen] = useState(false);
  const [lastMeshOp, setLastMeshOp] = useState<{
    op: 'extrude_out' | 'inset_deflate';
    partId: string;
    amount: number;
    basePositions: Float32Array;
    baseNormals: Float32Array;
  } | null>(null);
  const [sceneHistory, setSceneHistory] = useState<SceneHistoryState>(() => createEmptySceneHistory(25));

  const [modifiers, setModifiers] = useState<BlenderModifierItem[]>([
    {
      id: 'mod_mirror_x',
      type: 'MIRROR_X',
      name: 'Mirror (X-Axis Symmetry)',
      enabled: true,
      value: 0.01,
    },
    {
      id: 'mod_subsurf',
      type: 'SUBSURF',
      name: 'Subdivision Surface',
      enabled: false,
      value: 1,
    },
  ]);

  const [customPartGeometries, setCustomPartGeometries] = useState<
    Map<string, ParsedYftPartGeometry>
  >(() => new Map());
  const [geometryRevision, setGeometryRevision] = useState<number>(0);

  const [liveryPreset, setLiveryPreset] = useState<LiveryLayerPresetId>('clean_factory');
  const [activeLiveryEntryId, setActiveLiveryEntryId] = useState<string | null>(null);
  const [liveryTextureTargetOverride, setLiveryTextureTargetOverride] = useState<string | null>(null);
  const [stamps, setStamps] = useState<LiveryStampCommand[]>([]);
  const [photoshopLayers, setPhotoshopLayers] = useState<PhotoshopLiveryLayer[]>([]);
  const { binding: customTextureBinding, clear: clearCustomTexture, load: loadLiveryTexture, restore: restoreLiveryTexture } = useLiveryTexture();
  const [textureTransform, setTextureTransform] = useState<LiveryTextureTransform>(
    () => ({ ...DEFAULT_LIVERY_TEXTURE_TRANSFORM })
  );
  const [uvLayoutAnalysis, setUvLayoutAnalysis] = useState<VehicleUvLayoutAnalysis | null>(null);
  const [importedGlbFile, setImportedGlbFile] = useState<File | null>(null);
  const [lastImportedSummary, setLastImportedSummary] = useState<YftMetadataSummary | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(
    'Ready · Skytool Scene (Cube) · Import .YFT, .YTD, .OBJ, or .GLB to inspect & paint 1:1'
  );
  const [isImporting, setIsImporting] = useState(false);
  const importAbortRef = useRef<AbortController | null>(null);

  const [liveryCanvas, setLiveryCanvas] = useState<HTMLCanvasElement | null>(null);
  const [textureRevision, setTextureRevision] = useState<number>(0);
  const [exportTrigger, setExportTrigger] = useState<{
    format: 'glb' | 'obj' | 'yft_xml' | 'ytd_png' | 'dds';
    timestamp: number;
  } | null>(null);

  // AI Livery Creative Studio State (collapsible via top toolbar button for a clean viewport)
  const [showAiStudioPanel, setShowAiStudioPanel] = useState<boolean>(true);
  const [liveryUvSplit, setLiveryUvSplit] = useState(false);
  const aiPanelVisible = isStudioWorkspaceAvailable('livery') && studioWorkspace === 'livery' && showAiStudioPanel;
  const [leftStudioTab, setLeftStudioTab] = useState<LeftStudioTabId>('ai_generate');
  const [selectedPanel, setSelectedPanel] = useState<VehiclePanelId | null>(null);
  const [selectedUvIslandId, setSelectedUvIslandId] = useState<string | null>(null);
  const activeLiveryTextureTarget = liveryTextureTargetOverride ||
    uvLayoutAnalysis?.paintableTextureTargets?.find((target) => normalizeTextureTarget(target.textureName) ===
      normalizeTextureTarget(ytdEntries.find((entry) => entry.id === activeLiveryEntryId)?.name || ''))?.textureName ||
    uvLayoutAnalysis?.paintableTextureTargets?.[0]?.textureName || null;
  const textureContextRef = useRef({ modelName: activeCustomYftName, analysis: uvLayoutAnalysis, entries: ytdEntries, activeTarget: activeLiveryTextureTarget });
  textureContextRef.current = { modelName: activeCustomYftName, analysis: uvLayoutAnalysis, entries: ytdEntries, activeTarget: activeLiveryTextureTarget };
  const setLiveryTextureTarget = useCallback((target: string | null) => {
    textureContextRef.current.activeTarget = target;
    setLiveryTextureTargetOverride(target);
  }, []);
  const [showReadyToPaintExport, setShowReadyToPaintExport] = useState(false);
  const [originalVehicleAssets, setOriginalVehicleAssets] = useState<OriginalVehicleAsset[]>([]);
  const showEmergencyLights = studioWorkspace === 'lights';
  const [emergencyMetaAssets, setEmergencyMetaAssets] = useState<OriginalVehicleAsset[]>([]);
  const [elsVcfAsset, setElsVcfAsset] = useState<{ name: string; parsed: ElsVcfParsed } | null>(null);
  const [elsExtraPreview, setElsExtraPreview] = useState<ElsExtraPreview[]>([]);
  const [viewportElsPick, setViewportElsPick] = useState<ElsExtraPickRequest | null>(null);
  const [nonElsShowcase, setNonElsShowcase] = useState<{
    available: boolean;
    title?: string;
    subtitle?: string;
    files?: string[];
    extraFiles?: string[];
    zipUrl?: string;
  } | null>(null);
  const [emergencyInspection, setEmergencyInspection] = useState<EmergencyInspection | null>(null);
  const [emergencySelected, setEmergencySelected] = useState<string[]>([]);
  const [emergencyEdits, setEmergencyEdits] = useState<Record<string, string>>({});
  const [emergencyControls, setEmergencyControls] = useState<EmergencyControls>(EMPTY_EMERGENCY_CONTROLS);
  const [recentlyConvertedSirens, setRecentlyConvertedSirens] = useState<number[]>([]);
  const [emergencyMatchShade, setEmergencyMatchShade] = useState(true);
  const [emergencyPlaybackEnabled, setEmergencyPlaybackEnabled] = useState(false);
  const [emergencyPlaybackMode, setEmergencyPlaybackMode] = useState<EmergencyPlaybackMode>('flashing');
  const [emergencyPlaybackStrength, setEmergencyPlaybackStrength] = useState(2);
  const [emergencyScanning, setEmergencyScanning] = useState(false);
  const [emergencyBusy, setEmergencyBusy] = useState(false);
  const [emergencyError, setEmergencyError] = useState('');
  const [emergencyShared, setEmergencyShared] = useState(false);
  const [emergencyScanRevision, setEmergencyScanRevision] = useState(0);
  const emergencyOpTrackerRef = useRef(createEmergencyOperationTracker());
  const emergencyOriginalGeometryRef = useRef('');
  const emergencyVisualBaselineRef = useRef<{ assets: OriginalVehicleAsset[]; value: string } | null>(null);
  const resumeAppliedLightPlayback = useRef<VehicleAssetSet | null>(null);
  const [showAdvancedUv, setShowAdvancedUv] = useState(false);
  const [uvEditHit, setUvEditHit] = useState<{ partId: string; triangleIndex: number } | null>(null);
  const [uvEditPreview, setUvEditPreview] = useState<UvPreview | null>(null);
  const [uvEditSelection, setUvEditSelection] = useState<VisualUvIsland | null>(null);
  const updateUvEditPreview = useCallback((preview: UvPreview | null, island: VisualUvIsland | null) => { setUvEditPreview(preview); setUvEditSelection(island); }, []);
  const [nativeUvSession, setNativeUvSession] = useState<{ originals: OriginalVehicleAsset[]; edits: NativeUvEdit[]; targets: PaintableTextureTarget[]; warnings: string[]; report: unknown } | null>(null);
  const nativeUvApplyingRef = useRef(false);
  const [surfaceColorEdits, setSurfaceColorEdits] = useState<Record<string, string>>({});
  const originalVehicleAssetsRef = useRef<OriginalVehicleAsset[]>([]);
  const setPreservedVehicleAssets = useCallback((assets: OriginalVehicleAsset[]) => {
    const previousModel = originalVehicleAssetsRef.current.find(asset => /\.yft$/i.test(asset.name));
    const nextModel = assets.find(asset => /\.yft$/i.test(asset.name));
    if (!nextModel || (previousModel && vehicleAssetKey(previousModel.name) !== vehicleAssetKey(nextModel.name))) setEmergencyMetaAssets([]);
    if (!assets.some((asset) => /\.yft$/i.test(asset.name))) { setSurfaceColorEdits({}); setNativeUvSession(null); setShowAdvancedUv(false); setUvEditHit(null); setUvEditPreview(null); setUvEditSelection(null); }
    originalVehicleAssetsRef.current = assets;
    setOriginalVehicleAssets(assets);
  }, []);
  const [originalYftBuffer, setOriginalYftBuffer] = useState<ArrayBuffer | null>(null);
  const [originalYtdBuffer, setOriginalYtdBuffer] = useState<ArrayBuffer | null>(null);
  const [plateToolOpen, setPlateToolOpen] = useState(false);
  const [platePreview, setPlatePreview] = useState<PlatePreview | null>(null);
  const [platePreviewError, setPlatePreviewError] = useState('');
  const [appliedVehicleHistory, setAppliedVehicleHistory] = useState<AppliedVehicleChange[]>([]);
  const vehicleChangeInFlight = useRef<AbortController | null>(null);
  const [platePicking, setPlatePicking] = useState(false);
  const [plateCameraRequest, setPlateCameraRequest] = useState<{ side: 'front' | 'rear' } | null>(null);
  const platePickRef = useRef<((surface: PlateSurface) => boolean) | null>(null);
  const selectPlateSurface = useCallback((handler: ((surface: PlateSurface) => boolean) | null) => {
    platePickRef.current = handler;
    setPlatePicking(Boolean(handler));
  }, []);
  const pickPlateSurface = useCallback((surface: PlateSurface) => {
    if (platePickRef.current?.(surface)) selectPlateSurface(null);
  }, [selectPlateSurface]);
  const updatePlatePreview = useCallback((preview: PlatePreview | null) => {
    setPlatePreviewError('');
    setPlatePreview(preview);
  }, []);
  const showPlateTool = plateToolOpen && (studioWorkspace === 'model' || studioWorkspace === 'livery');
  const plateModel = originalVehicleAssets.find(asset => asset.name === activeCustomYftName && /\.yft$/i.test(asset.name));
  const plateAssets = useMemo(() => [...originalVehicleAssets, ...emergencyMetaAssets], [originalVehicleAssets, emergencyMetaAssets]);
  const lastAppliedVehicleChange = appliedVehicleHistory.at(-1);
  const canUndoVehicleChange = Boolean(lastAppliedVehicleChange
    && isSameVehicleAssetSet(lastAppliedVehicleChange.after, { assets: originalVehicleAssets, meta: emergencyMetaAssets }));
  useEffect(() => {
    if (lastAppliedVehicleChange && !canUndoVehicleChange) setAppliedVehicleHistory([]);
  }, [lastAppliedVehicleChange, canUndoVehicleChange]);
  const framePlateSide = useCallback((side: 'front' | 'rear') => {
    setCameraPreset(side);
    setPlateCameraRequest({ side });
  }, []);

  const [aiPrompt, setAiPrompt] = useState<string>(
    'Generate a realistic Slovak police livery for this vehicle, using modern blue, yellow, and white graphics.'
  );
  const [aiLoading, setAiLoading] = useState<boolean>(false);
  const initialAiPack = React.useMemo(
    () =>
      generateUvAwareLiveryVariations(
        'Generate a realistic Slovak police livery for this vehicle, using modern blue, yellow, and white graphics.',
        'kodiaqpz_hi',
        null
      ),
    []
  );
  const [variations, setVariations] = useState<LiveryVariationSpec[]>(
    () => initialAiPack.variations
  );
  const [activeVariationIndex, setActiveVariationIndex] = useState<number>(0);
  const [retrievedReferences, setRetrievedReferences] = useState<
    Array<{ entry: LiveryKnowledgeEntry; score: number }>
  >(() => initialAiPack.retrievedReferences);

  const [referenceMode, setReferenceMode] = useState<'faithful' | 'creative'>('faithful');
  const [referenceAnalysis, setReferenceAnalysis] = useState<ReferencePhotoAnalysisResult | null>(
    () =>
      analyzeAndReconstructReferencePhotos(
        'Polícia SR — Škoda Kodiaq 158 (3 Reference Photos)',
        ['sk_kodiaq_pz_side.jpg', 'sk_kodiaq_pz_front34.jpg', 'sk_kodiaq_pz_rear.jpg'],
        'POLÍCIA 158 POMÁHAŤ A CHRÁNIŤ Slovak Police blue yellow white battenburg',
        ['#F4F7FB', '#0D2B6B', '#D8FF00'],
        null
      )
  );

  const [commandInput, setCommandInput] = useState<string>('');
  const [lastAssistantFeedback, setLastAssistantFeedback] = useState<string | null>(
    'AI Livery Studio Ready · Select a panel in 3D or describe a livery below.'
  );
  const [historyStack, setHistoryStack] = useState<ReversibleEditorSnapshot[]>(() => {
    const primaryMaterial = createInitialMaterials().mat_paint_primary;
    return [{
      id: 'snap_initial',
      timestamp: '00:00:00',
      commandText: 'Initial State',
      summary: 'Initial studio state',
      layers: [],
      baseCoatHex: '#CCCCCC',
      secondaryCoatHex: primaryMaterial.secondaryColor,
      pearlescentHex: primaryMaterial.pearlescentColor,
      metalness: primaryMaterial.metalness,
      roughness: primaryMaterial.roughness,
      textureTransform: { ...DEFAULT_LIVERY_TEXTURE_TRANSFORM },
    }];
  });
  const [historyIndex, setHistoryIndex] = useState<number>(0);

  const selectedMeshPositionsRef = useRef<Float32Array>(new Float32Array(0));
  const selectedMeshNormalsRef = useRef<Float32Array>(new Float32Array(0));
  const topBarFileInputRef = useRef<HTMLInputElement | null>(null);

  const selectedPart = parts.find((p) => p.id === selectedPartId) || parts[0];
  const sceneSnapshotRef = useRef<SceneSnapshot>({
    label: 'Initial State',
    parts,
    customPartGeometries,
    selectedPartId,
    cursorPosition,
  });
  sceneSnapshotRef.current = {
    label: 'Current',
    parts,
    customPartGeometries,
    selectedPartId,
    cursorPosition,
  };

  const pushSceneHistoryEntry = useCallback(
    (
      label: string,
      nextParts: VehiclePartSpec[],
      nextGeos: Map<string, ParsedYftPartGeometry>,
      nextSelectedPartId: string,
      nextCursor: [number, number, number] = sceneSnapshotRef.current.cursorPosition,
      replaceInPlace = false
    ) => {
      const before = sceneSnapshotRef.current;
      const after: SceneSnapshot = {
        label,
        parts: nextParts,
        customPartGeometries: nextGeos,
        selectedPartId: nextSelectedPartId,
        cursorPosition: nextCursor,
      };
      setSceneHistory((prev) =>
        replaceInPlace ? replaceActiveSceneSnapshot(prev, after) : recordSceneEdit(prev, before, after)
      );
    },
    []
  );

  const applyRestoredSceneSnapshot = useCallback((snap: SceneSnapshot) => {
    setParts(snap.parts);
    setCustomPartGeometries(snap.customPartGeometries);
    setSelectedPartId(snap.selectedPartId);
    setCursorPosition(snap.cursorPosition);
    setLastMeshOp(null);
    setGeometryRevision((r) => r + 1);
  }, []);

  const handleSceneUndo = useCallback(() => {
    const res = stepSceneUndo(sceneHistory);
    if (!res.snapshot) return;
    setSceneHistory(res.history);
    applyRestoredSceneSnapshot(res.snapshot);
    setStatusMessage(`Undo: ${res.undoneLabel || 'Scene change'} (Ctrl+Z)`);
  }, [sceneHistory, applyRestoredSceneSnapshot]);

  const handleSceneRedo = useCallback(() => {
    const res = stepSceneRedo(sceneHistory);
    if (!res.snapshot) return;
    setSceneHistory(res.history);
    applyRestoredSceneSnapshot(res.snapshot);
    setStatusMessage(`Redo: ${res.redoneLabel || 'Scene change'} (Ctrl+Y)`);
  }, [sceneHistory, applyRestoredSceneSnapshot]);
  const importedSurfaceParts = React.useMemo(() => [...customPartGeometries].filter(([id]) => id !== '__full_custom_vehicle__').map(([, part]) => part), [customPartGeometries]);
  const sharedSurfaceTargets = React.useMemo(() => getSharedSurfaceTargets(importedSurfaceParts), [importedSurfaceParts]);

  // Livery Studio V1 state (Gemini Vision vehicle ID + deterministic 3D-to-UV projection)
  const [liveryCaptureRequest, setLiveryCaptureRequest] = useState<LiveryViewCaptureRequest | null>(null);
  const liveryCaptureIdRef = useRef(0);
  const liveryV1IdentifyAbortRef = useRef<AbortController | null>(null);
  const liveryV1GenerateAbortRef = useRef<AbortController | null>(null);
  const liveryV1AutoScannedKeyRef = useRef<string | null>(null);
  const [liveryV1Captures, setLiveryV1Captures] = useState<{ front: string; side: string; rear: string } | null>(null);
  const [liveryV1Identity, setLiveryV1Identity] = useState<VehicleIdentity | null>(null);
  const [liveryV1Identifying, setLiveryV1Identifying] = useState(false);
  const defaultLiveryV1Prompt = 'Modern police patrol livery in silver with continuous blue and yellow diagonal stripes and POLÍCIA lettering';
  const [liveryV1Prompt, setLiveryV1Prompt] = useState(defaultLiveryV1Prompt);
  const [liveryV1References, setLiveryV1References] = useState<{ photos: File[]; emblem: File | null }>({ photos: [], emblem: null });
  const [liveryV1Generating, setLiveryV1Generating] = useState(false);
  const [photoWrapBusy, setPhotoWrapBusy] = useState(false);
  const photoWrapOpeningRef = useRef(false);
  const [liveryV1Concepts, setLiveryV1Concepts] = useState<LiveryStudioConcept[]>([]);
  const [liveryV1ConceptSource, setLiveryV1ConceptSource] = useState<string | null>(null);
  const [liveryV1BakingConceptId, setLiveryV1BakingConceptId] = useState<string | null>(null);
  const [liveryV1PreviewWarnings, setLiveryV1PreviewWarnings] = useState<string[]>([]);
  const [liveryV1Error, setLiveryV1Error] = useState('');
  const liveryV1Context = useMemo(() => ({}), [activeCustomYftName, originalVehicleAssets, uvLayoutAnalysis, importedSurfaceParts, activeLiveryTextureTarget]);
  const liveryV1ContextRef = useRef(liveryV1Context);
  liveryV1ContextRef.current = liveryV1Context;
  const liveryV1PreviewAbortRef = useRef<AbortController | null>(null);
  const [liveryV1Draft, setLiveryV1Draft] = useState<{
    context: typeof liveryV1Context;
    concept: LiveryStudioConcept;
    image: HTMLImageElement;
    targetTextureName: string;
  } | null>(null);
  const liveryV1Preview = aiPanelVisible && !isImporting && liveryV1Draft?.context === liveryV1Context ? liveryV1Draft : null;
  const discardLiveryV1Draft = useCallback(() => {
    liveryV1PreviewAbortRef.current?.abort();
    liveryV1PreviewAbortRef.current = null;
    setLiveryV1Draft(null);
    setLiveryV1BakingConceptId(null);
    setLiveryV1PreviewWarnings([]);
  }, []);
  const liveryV1Validation = useMemo(
    () => validateLiveryStudioTarget(importedSurfaceParts, uvLayoutAnalysis, activeLiveryTextureTarget, ytdEntries),
    [importedSurfaceParts, uvLayoutAnalysis, activeLiveryTextureTarget, ytdEntries]
  );
  const liveryV1AvailableTargets = useMemo(
    () => (uvLayoutAnalysis?.paintableTextureTargets || []).map((target) => target.textureName),
    [uvLayoutAnalysis]
  );
  const cancelLiveryV1Identification = useCallback(() => {
    if (!liveryV1IdentifyAbortRef.current) return;
    liveryV1IdentifyAbortRef.current.abort();
    liveryV1IdentifyAbortRef.current = null;
    liveryV1AutoScannedKeyRef.current = null;
    setLiveryV1Identifying(false);
    setLiveryCaptureRequest(null);
  }, []);
  const cancelLiveryV1Generation = useCallback(() => {
    liveryV1GenerateAbortRef.current?.abort();
    liveryV1GenerateAbortRef.current = null;
    setLiveryV1Generating(false);
  }, []);
  const resetLiveryV1State = useCallback(() => {
    cancelLiveryV1Identification();
    cancelLiveryV1Generation();
    liveryV1AutoScannedKeyRef.current = null;
    discardLiveryV1Draft();
    setLiveryV1Captures(null);
    setLiveryV1Identity(null);
    if (!photoWrapOpeningRef.current) setLiveryV1References({ photos: [], emblem: null });
    setLiveryV1Concepts([]);
    setLiveryV1ConceptSource(null);
    setLiveryV1Error('');
  }, [discardLiveryV1Draft, cancelLiveryV1Identification, cancelLiveryV1Generation]);
  useEffect(() => {
    resetLiveryV1State();
  }, [activeCustomYftName, originalVehicleAssets, resetLiveryV1State]);
  useEffect(() => {
    if (!isImporting) photoWrapOpeningRef.current = false;
  }, [isImporting]);
  useEffect(() => {
    cancelLiveryV1Generation();
    discardLiveryV1Draft();
    setLiveryV1Concepts([]);
    setLiveryV1ConceptSource(null);
    setLiveryV1Error('');
  }, [liveryV1Context, discardLiveryV1Draft, cancelLiveryV1Generation]);
  useEffect(() => {
    if (aiPanelVisible && !isImporting) return;
    discardLiveryV1Draft();
    cancelLiveryV1Identification();
    cancelLiveryV1Generation();
  }, [aiPanelVisible, isImporting, discardLiveryV1Draft, cancelLiveryV1Identification, cancelLiveryV1Generation]);

  const captureLiveryViewportViews = useCallback(
    (signal: AbortSignal) =>
      new Promise<{ front: string; side: string; rear: string }>((resolve, reject) => {
        signal.throwIfAborted();
        const abort = () => reject(signal.reason);
        signal.addEventListener('abort', abort, { once: true });
        setLiveryCaptureRequest({
          id: ++liveryCaptureIdRef.current,
          resolve: (views) => { signal.removeEventListener('abort', abort); resolve(views); },
          reject: (error) => { signal.removeEventListener('abort', abort); reject(error); },
        });
      }),
    []
  );
  const handleIdentifyLiveryVehicle = useCallback(async () => {
    if (!activeCustomYftName || importedSurfaceParts.length === 0 || liveryV1IdentifyAbortRef.current) return;
    const controller = new AbortController();
    liveryV1IdentifyAbortRef.current = controller;
    setLiveryV1Identifying(true);
    setLiveryV1Error('');
    try {
      const views = await captureLiveryViewportViews(controller.signal);
      if (controller.signal.aborted) return;
      setLiveryV1Captures(views);
      const response = await identifyVehicleViaApi(
        {
          frontImage: views.front,
          sideImage: views.side,
          rearImage: views.rear,
          vehicleFilename: activeCustomYftName,
          partNames: importedSurfaceParts.slice(0, 48).map((part) => part.boneName || part.name),
        },
        controller.signal
      );
      if (controller.signal.aborted) return;
      setLiveryV1Identity(response.identity);
      const description = `${response.identity.make} ${response.identity.model} (${response.identity.bodyType})`;
      setStatusMessage(response.source === 'gemini_vision'
        ? `Livery Studio identified ${description}.`
        : `Filename suggestion: ${description}. Confirm or edit the vehicle details.`);
    } catch (error) {
      if (controller.signal.aborted || (error instanceof Error && error.name === 'AbortError')) return;
      setLiveryV1Error(error instanceof Error ? error.message : 'Vehicle identification failed.');
    } finally {
      if (liveryV1IdentifyAbortRef.current === controller) {
        liveryV1IdentifyAbortRef.current = null;
        setLiveryV1Identifying(false);
        setLiveryCaptureRequest(null);
      }
    }
  }, [activeCustomYftName, importedSurfaceParts, captureLiveryViewportViews]);
  useEffect(() => {
    if (studioWorkspace !== 'livery' || !showAiStudioPanel || !activeCustomYftName || isImporting || importedSurfaceParts.length === 0) return;
    const scanKey = `${activeCustomYftName}:${importedSurfaceParts.length}`;
    if (liveryV1AutoScannedKeyRef.current === scanKey) return;
    const raf = window.requestAnimationFrame(() => {
      liveryV1AutoScannedKeyRef.current = scanKey;
      void handleIdentifyLiveryVehicle();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [studioWorkspace, showAiStudioPanel, activeCustomYftName, isImporting, importedSurfaceParts.length, handleIdentifyLiveryVehicle]);
  const handleUpdateLiveryV1Identity = useCallback((patch: Partial<VehicleIdentity>) => {
    cancelLiveryV1Identification();
    setLiveryV1Identity((prev) => ({
      make: prev?.make ?? 'Unknown',
      model: prev?.model ?? 'Unknown',
      bodyType: prev?.bodyType ?? 'unknown',
      confidence: 'high',
      notes: '',
      ...patch,
      source: 'manual',
    }));
  }, [cancelLiveryV1Identification]);
  const handleLiveryV1References = (references: typeof liveryV1References) => {
    if (references.photos.length > 6) {
      setLiveryV1Error('Choose up to 6 livery reference photos.');
      return;
    }
    if (references.photos.length && !liveryV1References.photos.length && liveryV1Prompt === defaultLiveryV1Prompt) {
      setLiveryV1Prompt('');
    }
    setLiveryV1References(references);
    setLiveryV1Concepts([]);
    setLiveryV1ConceptSource(null);
    setLiveryV1Error('');
  };
  const handleGenerateLiveryV1Concepts = useCallback(async () => {
    if (!activeCustomYftName || liveryV1GenerateAbortRef.current || liveryV1Preview || photoWrapBusy) return;
    if (!liveryV1Validation.canBake) {
      setLiveryV1Error(liveryV1Validation.blockers[0] || 'This vehicle UV layout cannot be safely baked.');
      return;
    }
    const trimmedPrompt = liveryV1Prompt.trim();
    if (!trimmedPrompt && !liveryV1References.photos.length) {
      setLiveryV1Error('Enter a livery design prompt first.');
      return;
    }
    const controller = new AbortController();
    liveryV1GenerateAbortRef.current = controller;
    setLiveryV1Generating(true);
    setLiveryV1Error('');
    try {
      const referenceImages = await encodeLiveryReferencePhotos(liveryV1References.photos, controller.signal);
      const response = await generateLiveryConceptsViaApi(
        {
          prompt: trimmedPrompt,
          vehicle: {
            make: liveryV1Identity?.make?.trim() || 'Unknown',
            model: liveryV1Identity?.model?.trim() || 'Unknown',
            bodyType: liveryV1Identity?.bodyType || 'unknown',
          },
          availablePanels: liveryV1Validation.availablePanels,
          textEligiblePanels: liveryV1Validation.textEligiblePanels,
          rejectedPanels: liveryV1Validation.rejectedPanels,
          vehicleFilename: activeCustomYftName,
          referenceImages,
          hasEmblem: Boolean(liveryV1References.emblem),
        },
        controller.signal
      );
      if (controller.signal.aborted || liveryV1ContextRef.current !== liveryV1Context) return;
      setLiveryV1Concepts(response.concepts);
      const source = response.model === 'gemini-4-neon' ? 'Gemini 4 Neon'
        : response.model === 'gemini-4-hydrogen' ? 'Gemini 4 Hydrogen'
        : response.model === 'gemini-3.5-flash-lite' ? 'Gemini 3.5 Flash-Lite'
        : response.source === 'photo_palette' ? 'Local color draft'
        : response.source === 'gemini' ? 'Gemini AI' : 'Deterministic';
      setLiveryV1ConceptSource(response.thinkingLevel ? `${source} · ${response.thinkingLevel}` : source);
      setStatusMessage(response.source === 'photo_palette'
        ? `Created a local color draft for ${activeCustomYftName}.`
        : referenceImages.length
          ? `Created a concept from ${referenceImages.length} photos for ${activeCustomYftName}.`
          : `Generated ${response.concepts.length} Livery Studio V1 concepts for ${activeCustomYftName}.`);
    } catch (error) {
      if (controller.signal.aborted || liveryV1ContextRef.current !== liveryV1Context) return;
      setLiveryV1Error(error instanceof Error ? error.message : 'Livery concept generation failed.');
    } finally {
      if (liveryV1GenerateAbortRef.current === controller) {
        liveryV1GenerateAbortRef.current = null;
        setLiveryV1Generating(false);
      }
    }
  }, [activeCustomYftName, liveryV1Validation, liveryV1Prompt, liveryV1Identity, liveryV1Context, liveryV1Preview, liveryV1References, photoWrapBusy]);
  const handlePreviewLiveryV1Concept = useCallback(async (concept: LiveryStudioConcept) => {
    const target = liveryV1Validation.targetTextureName;
    if (!liveryV1Validation.canBake || !target || uvEditPreview?.size) {
      setLiveryV1Error(uvEditPreview?.size
        ? 'Save or cancel the UV draft before projecting a livery.'
        : liveryV1Validation.blockers[0] || 'This vehicle UV layout cannot be safely baked.');
      return;
    }
    const controller = new AbortController();
    liveryV1PreviewAbortRef.current?.abort();
    liveryV1PreviewAbortRef.current = controller;
    setLiveryV1BakingConceptId(concept.id);
    setLiveryV1Error('');
    try {
      let sourceImage = getBoundLiveryImage(customTextureBinding, target);
      const entry = ytdEntries.find((item) => normalizeTextureTarget(item.name) === normalizeTextureTarget(target));
      if (!sourceImage && entry?.dataUrl) {
        sourceImage = new Image();
        sourceImage.src = entry.dataUrl;
        await sourceImage.decode();
      }
      const emblem = liveryV1References.emblem && concept.texts.some((placement) => placement.artwork === 'emblem')
        ? await loadLiveryEmblem(liveryV1References.emblem)
        : undefined;
      if (controller.signal.aborted || liveryV1ContextRef.current !== liveryV1Context) return;
      const baked = bakeLiveryStudioConceptToDataUrl(concept, importedSurfaceParts, uvLayoutAnalysis, target, ytdEntries, sourceImage, emblem);
      const image = new Image();
      image.src = baked.dataUrl;
      await image.decode();
      if (controller.signal.aborted || liveryV1ContextRef.current !== liveryV1Context) return;
      setLiveryV1Draft({ context: liveryV1Context, concept, image, targetTextureName: target });
      setLiveryV1PreviewWarnings([
        ...baked.validation.warnings,
        ...baked.skippedTexts.map((item) => `${item.panel}: skipped "${item.text}" (${item.reason})`),
      ]);
      setStatusMessage(`Previewing "${concept.title}" on ${target} (${baked.width}×${baked.height}).`);
    } catch (error) {
      if (!controller.signal.aborted && liveryV1ContextRef.current === liveryV1Context) {
        setLiveryV1Error(error instanceof Error ? error.message : 'Failed to project livery onto vehicle UVs.');
      }
    } finally {
      if (liveryV1PreviewAbortRef.current === controller) {
        liveryV1PreviewAbortRef.current = null;
        setLiveryV1BakingConceptId(null);
      }
    }
  }, [liveryV1Validation, uvEditPreview, liveryV1Context, customTextureBinding, importedSurfaceParts, uvLayoutAnalysis, ytdEntries, liveryV1References.emblem]);

  const handleCancelLiveryV1Preview = useCallback(() => {
    discardLiveryV1Draft();
    setLiveryV1Error('');
    setStatusMessage('Cancelled Livery Studio preview.');
  }, [discardLiveryV1Draft]);
  const handleApplyLiveryV1Preview = useCallback(() => {
    if (!liveryV1Preview || liveryV1PreviewAbortRef.current || uvEditPreview?.size) return;
    const { image, targetTextureName, concept } = liveryV1Preview;
    const normalized = normalizeTextureTarget(targetTextureName);
    const matchesTarget = (name: string) => normalizeTextureTarget(name) === normalized;
    restoreLiveryTexture({ image, targetTextureName });
    setYtdEntries((entries) => {
      const current = entries.find((entry) => matchesTarget(entry.name));
      const artwork = { dataUrl: image.src, width: image.naturalWidth, height: image.naturalHeight };
      return current
        ? entries.map((entry) => entry === current ? { ...entry, ...artwork } : entry)
        : [...entries, { id: `livery-studio:${normalized}`, name: targetTextureName, compression: 'A8R8G8B8', mipLevels: 1, srgb: true, sourceFile: 'Livery Studio', ...artwork }];
    });
    setLiveryTextureTarget(targetTextureName);
    setLiveryPreset('clean_factory');
    setPhotoshopLayers((layers) => layers.filter((layer) => layer.targetTextureName && !matchesTarget(layer.targetTextureName)));
    setStamps((stamps) => stamps.filter((stamp) => stamp.targetTextureName && !matchesTarget(stamp.targetTextureName)));
    setTextureTransform({ ...DEFAULT_LIVERY_TEXTURE_TRANSFORM });
    setTextureRevision((r) => r + 1);
    discardLiveryV1Draft();
    setLiveryV1Error('');
    setStatusMessage(`Applied "${concept.title}" to ${targetTextureName} (${image.naturalWidth}×${image.naturalHeight}).`);
  }, [liveryV1Preview, uvEditPreview, restoreLiveryTexture, setLiveryTextureTarget, discardLiveryV1Draft]);

  const emergencyLights = React.useMemo<EmergencyLight[]>(() => (emergencyInspection?.lights || []).map(light => ({ ...light,
    partIds: importedSurfaceParts.filter(part => light.kind === 'siren'
      ? light.boneNames.some(bone => bone.toLowerCase() === part.boneName.toLowerCase()) && isEmergencyEmissiveShader(part.authoredShader || '')
      : light.model === activeCustomYftName && part.nativeUvSources?.some(source => light.componentIds.includes(source.componentId))
        && (!['native', 'unsupported'].includes(light.kind) || (light.boneNames.some(bone => bone.toLowerCase() === part.boneName.toLowerCase()) && isEmergencyEmissiveShader(part.authoredShader || ''))))
      .map(part => part.id),
  })), [emergencyInspection, importedSurfaceParts, activeCustomYftName]);
  const emergencyVisualState = JSON.stringify({ materials, textureTransform, stamps, photoshopLayers, liveryPreset,
    binding: customTextureBinding ? [customTextureBinding.targetTextureName, customTextureBinding.image.src] : null, surfaceColorEdits });
  const emergencyNativeState = JSON.stringify({ parts, rigState, uvDraft: !!(showAdvancedUv && uvEditPreview?.size) });
  const emergencyDraftState = JSON.stringify({ colors: emergencyEdits, controls: emergencyControls, matchShade: emergencyMatchShade });
  const hasLightDraft = Object.keys(emergencyEdits).length > 0 || emergencyControls.edits.length > 0 || emergencyControls.bpm !== undefined;
  const emergencySceneRef = useRef({ assets: originalVehicleAssets, meta: emergencyMetaAssets, model: activeCustomYftName, visual: emergencyVisualState, geometry: customPartGeometries, nativeState: emergencyNativeState, importBusy: isImporting, inspection: emergencyInspection, draft: emergencyDraftState });
  emergencySceneRef.current = { assets: originalVehicleAssets, meta: emergencyMetaAssets, model: activeCustomYftName, visual: emergencyVisualState, geometry: customPartGeometries, nativeState: emergencyNativeState, importBusy: isImporting, inspection: emergencyInspection, draft: emergencyDraftState };
  useEffect(() => {
    const tracker = emergencyOpTrackerRef.current;
    if (nativeUvApplyingRef.current) return;
    tracker.cancelAll();
    if (!resumeAppliedLightPlayback.current || !isSameVehicleAssetSet(resumeAppliedLightPlayback.current, { assets: originalVehicleAssets, meta: emergencyMetaAssets })) {
      setEmergencyPlaybackEnabled(false);
    }
    resumeAppliedLightPlayback.current = null;
    setViewportElsPick(null);
    setEmergencyInspection(null); setEmergencyEdits({}); setEmergencyControls(EMPTY_EMERGENCY_CONTROLS); setEmergencySelected([]); setEmergencyShared(false); setEmergencyError(''); setEmergencyBusy(false);
    if (isImporting || !activeCustomYftName || !originalVehicleAssets.some(a => a.name === activeCustomYftName && /\.yft$/i.test(a.name))) { setEmergencyScanning(false); return; }
    if (emergencyVisualBaselineRef.current?.assets !== originalVehicleAssets)
      emergencyVisualBaselineRef.current = { assets: originalVehicleAssets, value: emergencySceneRef.current.visual };
    const op = tracker.begin();
    setEmergencyScanning(true);
    inspectEmergencyLights([...originalVehicleAssets, ...emergencyMetaAssets], activeCustomYftName, op.controller.signal)
      .then(result => {
        if (!tracker.isCurrent(op)) return;
        setEmergencyError('');
        setEmergencyInspection(result);
      })
      .catch(error => {
        if (tracker.shouldReportError(op, error)) {
          setEmergencyError(error instanceof Error ? error.message : 'Emergency light detection failed.');
        }
      })
      .finally(() => {
        if (tracker.isCurrent(op)) setEmergencyScanning(false);
        tracker.release(op);
      });
    return () => {
      op.controller.abort();
      tracker.release(op);
    };
  }, [originalVehicleAssets, emergencyMetaAssets, activeCustomYftName, isImporting, emergencyScanRevision]);
  const activeMaterial =
    materials[activeMaterialId] ||
    (selectedPart ? materials[selectedPart.materialId] : undefined) ||
    Object.values(materials)[0];

  // Reset to clean Blender Default Cube Scene (File -> New)
  const handleResetToDefaultCubeScene = useCallback(() => {
    setActiveCustomYftName(null);
    setRecentlyConvertedSirens([]);
    setCustomPartGeometries(new Map());
    setParts(createInitialParts());
    setMaterials(createInitialMaterials());
    setRigState(createInitialRigState());
    setYtdEntries([]);
    setSurfaceColorEdits({});
    setActiveLiveryEntryId(null);
    setLiveryTextureTarget(null);
    setLiveryPreset('clean_factory');
    setStamps([]);
    setPhotoshopLayers([]);
    clearCustomTexture();
    setTextureTransform({ ...DEFAULT_LIVERY_TEXTURE_TRANSFORM });
    setUvLayoutAnalysis(null);
    setImportedGlbFile(null);
    setLastImportedSummary(null);
    setOriginalYftBuffer(null);
    setPreservedVehicleAssets([]);
    setEmergencyMetaAssets([]);
    setElsVcfAsset(null);
    setOriginalYtdBuffer(null);
    setSelectedPanel(null);
    setSelectedUvIslandId(null);
    setExportTrigger(null);
    setSelectedPartId('Cube');
    setActiveMaterialId('mat_paint_primary');
    setInteractionMode('OBJECT');
    setGizmoMode('select');
    setActiveLeftTool('select_box');
    setCursorPosition([0, 0, 0]);
    setMeasureInfo(null);
    setLastMeshOp(null);
    setSceneHistory(createEmptySceneHistory(25));
    setClearAnnotationsTrigger((v) => v + 1);
    setClearMeasureTrigger((v) => v + 1);
    setShowCollisionWireframe(false);
    setShowSkeletonBones(false);
    const primaryMaterial = createInitialMaterials().mat_paint_primary;
    setHistoryStack([{
      id: 'snap_initial',
      timestamp: '00:00:00',
      commandText: 'New Scene',
      summary: 'Initial studio state',
      layers: [],
      baseCoatHex: primaryMaterial.baseColor,
      secondaryCoatHex: primaryMaterial.secondaryColor,
      pearlescentHex: primaryMaterial.pearlescentColor,
      metalness: primaryMaterial.metalness,
      roughness: primaryMaterial.roughness,
      textureTransform: { ...DEFAULT_LIVERY_TEXTURE_TRANSFORM },
    }]);
    setHistoryIndex(0);
    resetLiveryV1State();
    setLastAssistantFeedback('New scene ready · Import a vehicle or create a livery.');
    setGeometryRevision((r) => r + 1);
    setTextureRevision((r) => r + 1);
    setStatusMessage('Created New Skytool Scene (Default Cube)');
  }, [resetLiveryV1State]);

  const handleSelectPart = useCallback(
    (partId: string) => {
      setSelectedPartId(partId);
      const found = parts.find((p) => p.id === partId);
      if (found) {
        setActiveMaterialId(found.materialId);
      }
    },
    [parts]
  );

  // Store view preferences only. Switching never replaces scene, texture or native UV state.
  const handleSelectStudioWorkspace = useCallback((next: StudioWorkspaceId) => {
    if (!isStudioWorkspaceAvailable(next) || next === studioWorkspace || photoBusy || isImporting) return;
    workspaceViews.current[studioWorkspace] = { mode: interactionMode, gizmo: gizmoMode, tool: activeLeftTool,
      property: activePropTab, dockCollapsed: isRightDockCollapsed, sidebar: showNPanel };
    previousWorkspace.current = studioWorkspace;
    const definition = workspaceDefinition(next), view = workspaceViews.current[next];
    setInteractionMode(view?.mode || definition.mode); setGizmoMode(view?.gizmo || 'select'); setActiveLeftTool(view?.tool || 'select_box');
    setActivePropTab(view && definition.properties.includes(view.property) ? view.property : definition.defaultProperty);
    setIsRightDockCollapsed(view?.dockCollapsed || false); setShowNPanel(view?.sidebar || false);
    if (next === 'photoshoot' && !parts.some(part => part.id === photoSelectedPartId)) setPhotoSelectedPartId(selectedPartId);
    setFileMenuOpen(false); setExportMenuOpen(false); setViewMenuOpen(false); setSelectMenuOpen(false); setAddMenuOpen(false); setObjectMenuOpen(false);
    setStudioWorkspace(next);
  }, [studioWorkspace, photoBusy, isImporting, interactionMode, gizmoMode, activeLeftTool, activePropTab, isRightDockCollapsed, showNPanel, parts, photoSelectedPartId, selectedPartId]);
  const handleSelectWorkspace = useCallback((ws: BlenderWorkspaceId) => handleSelectStudioWorkspace(workspaceFromLegacy(ws)), [handleSelectStudioWorkspace]);

  const commitUpdatedPartGeometry = useCallback(
    (
      targetPart: VehiclePartSpec,
      result: { positions: Float32Array; normals: Float32Array; uvs: Float32Array },
      opLabel: string,
      existingCustom?: ParsedYftPartGeometry,
      replaceHistoryInPlace = false
    ) => {
      const newVertCount = Math.floor(result.positions.length / 3);
      const newTriCount = Math.floor(newVertCount / 3);
      const preservedUvs =
        existingCustom?.hasAuthoredUvs && existingCustom.uvs.length === newVertCount * 2
          ? existingCustom.uvs
          : result.uvs;

      const updatedGeo: ParsedYftPartGeometry = {
        id: targetPart.id,
        name: targetPart.name,
        boneName: targetPart.boneName,
        category: targetPart.category,
        shader: activeMaterial.shader,
        positions: result.positions,
        normals: result.normals,
        uvs: preservedUvs,
        uvsSecondary: existingCustom?.uvsSecondary,
        textureUvChannel: existingCustom?.textureUvChannel,
        textureSampler: existingCustom?.textureSampler,
        hasAuthoredUvs: existingCustom?.hasAuthoredUvs,
        vertexCount: newVertCount,
        triangleCount: newTriCount,
        explodeVector: targetPart.explodeVector,
      };

      const nextGeos = new Map(customPartGeometries);
      nextGeos.set(targetPart.id, updatedGeo);
      const nextParts = parts.map((p) =>
        p.id === targetPart.id ? { ...p, vertexCount: newVertCount, triangleCount: newTriCount } : p
      );
      pushSceneHistoryEntry(opLabel, nextParts, nextGeos, targetPart.id, sceneSnapshotRef.current.cursorPosition, replaceHistoryInPlace);
      setCustomPartGeometries(nextGeos);
      setParts(nextParts);
      setGeometryRevision((r) => r + 1);
      setStatusMessage(
        `${opLabel} applied to ${targetPart.boneName} (${newVertCount.toLocaleString()} verts / ${newTriCount.toLocaleString()} tris)`
      );
    },
    [activeMaterial.shader, customPartGeometries, parts, pushSceneHistoryEntry]
  );

  // Real 3D Mesh Edit Operation Handler (Extrude Out, Inset/Shrink, Bevel Smooth, Subdivide, Loop/Knife Cut, Mirror X, Shade Smooth/Flat, Flip Normals, Snap to Ground)
  const handleMeshOperation = useCallback(
    (op: MeshEditOperationType, customAmount?: number) => {
      if (!selectedPart) return;
      const existingCustom = customPartGeometries.get(selectedPart.id);
      const currentPositions = existingCustom?.positions || selectedMeshPositionsRef.current;
      const currentNormals = existingCustom?.normals || selectedMeshNormalsRef.current;
      if (!currentPositions || currentPositions.length < 9) return;

      const amount = customAmount ?? 0.04;
      const result = applyMeshEditOperation(
        currentPositions,
        currentNormals,
        op,
        amount,
        selectedPart.uvProjection
      );
      if ((op === 'loop_cut' || op === 'knife_cut' || op === 'subdivide') && currentPositions.length > 180000) {
        setStatusMessage(`Mesh "${selectedPart.boneName}" exceeds interactive cut budget (${Math.floor(currentPositions.length / 9).toLocaleString()} tris)`);
        return;
      }
      if (op === 'extrude_out' || op === 'inset_deflate') {
        setLastMeshOp({
          op,
          partId: selectedPart.id,
          amount,
          basePositions: new Float32Array(currentPositions),
          baseNormals: new Float32Array(currentNormals),
        });
      } else {
        setLastMeshOp(null);
      }
      commitUpdatedPartGeometry(selectedPart, result, `Mesh Op [${op.toUpperCase()}]`, existingCustom);
    },
    [selectedPart, customPartGeometries, commitUpdatedPartGeometry]
  );

  const handleAdjustLastMeshOp = useCallback(
    (nextAmount: number) => {
      if (!lastMeshOp) return;
      const targetPart = parts.find((p) => p.id === lastMeshOp.partId);
      if (!targetPart) return;
      const existingCustom = customPartGeometries.get(targetPart.id);
      const result = applyMeshEditOperation(
        lastMeshOp.basePositions,
        lastMeshOp.baseNormals,
        lastMeshOp.op,
        nextAmount,
        targetPart.uvProjection
      );
      setLastMeshOp((prev) => (prev ? { ...prev, amount: nextAmount } : null));
      commitUpdatedPartGeometry(targetPart, result, `Adjust [${lastMeshOp.op.toUpperCase()}]`, existingCustom, true);
    },
    [lastMeshOp, parts, customPartGeometries, commitUpdatedPartGeometry]
  );

  const handleLoopCutCommit = useCallback(
    (axis: 'x' | 'y' | 'z', localOffset: number) => {
      if (!selectedPart) return;
      const existingCustom = customPartGeometries.get(selectedPart.id);
      const currentPositions = existingCustom?.positions || selectedMeshPositionsRef.current;
      const currentNormals = existingCustom?.normals || selectedMeshNormalsRef.current;
      if (!currentPositions || currentPositions.length < 9) return;
      const result = applyLoopCutAtOffset(
        currentPositions,
        currentNormals,
        axis,
        localOffset,
        selectedPart.uvProjection
      );
      commitUpdatedPartGeometry(selectedPart, result, `Loop Cut (${axis.toUpperCase()})`, existingCustom);
      setActiveLeftTool('select_box');
    },
    [selectedPart, customPartGeometries, commitUpdatedPartGeometry]
  );

  const handleKnifeCutCommit = useCallback(
    (
      pointA: [number, number, number],
      pointB: [number, number, number],
      viewDir: [number, number, number]
    ) => {
      if (!selectedPart) return;
      const existingCustom = customPartGeometries.get(selectedPart.id);
      const currentPositions = existingCustom?.positions || selectedMeshPositionsRef.current;
      const currentNormals = existingCustom?.normals || selectedMeshNormalsRef.current;
      if (!currentPositions || currentPositions.length < 9) return;
      const result = applyCustomPlaneCut(
        currentPositions,
        currentNormals,
        pointA,
        pointB,
        viewDir,
        selectedPart.uvProjection
      );
      commitUpdatedPartGeometry(selectedPart, result, 'Knife Cut', existingCustom);
      setActiveLeftTool('select_box');
    },
    [selectedPart, customPartGeometries, commitUpdatedPartGeometry]
  );

  const handleResetPartMesh = useCallback(() => {
    if (!selectedPart) return;
    setLastMeshOp(null);
    const nextGeos = new Map(customPartGeometries);
    nextGeos.delete(selectedPartId);
    nextGeos.delete('__full_custom_vehicle__');
    pushSceneHistoryEntry(`Reset Mesh ${selectedPart.boneName}`, parts, nextGeos, selectedPartId);
    setCustomPartGeometries(nextGeos);
    setGeometryRevision((r) => r + 1);
    setStatusMessage(`Reset ${selectedPart.boneName} geometry to base mesh`);
  }, [selectedPartId, selectedPart, customPartGeometries, parts, pushSceneHistoryEntry]);

  // Duplicate Selected Object (Shift+D in Blender)
  const handleDuplicateSelectedPart = useCallback(() => {
    if (!selectedPart) return;
    const dupId = `${selectedPart.boneName}_copy_${Date.now().toString().slice(-4)}`;
    const dupBoneName = `${selectedPart.boneName}.001`;
    const newSpec: VehiclePartSpec = {
      ...selectedPart,
      id: dupId,
      name: `${selectedPart.name} (.001)`,
      boneName: dupBoneName,
      positionOffset: [
        Number((selectedPart.positionOffset[0] + 0.15).toFixed(3)),
        selectedPart.positionOffset[1],
        selectedPart.positionOffset[2],
      ],
    };

    const nextGeos = new Map(customPartGeometries);
    const existingGeo = customPartGeometries.get(selectedPart.id);
    if (existingGeo) {
      nextGeos.set(dupId, {
        ...existingGeo,
        id: dupId,
        name: newSpec.name,
        boneName: dupBoneName,
        positions: new Float32Array(existingGeo.positions),
        normals: new Float32Array(existingGeo.normals),
        uvs: new Float32Array(existingGeo.uvs),
      });
    }
    const nextParts = [...parts, newSpec];
    pushSceneHistoryEntry(`Duplicate ${selectedPart.boneName}`, nextParts, nextGeos, dupId);
    setCustomPartGeometries(nextGeos);
    setParts(nextParts);
    setSelectedPartId(dupId);
    setGeometryRevision((r) => r + 1);
    setStatusMessage(`Duplicated object "${selectedPart.boneName}" -> "${dupBoneName}"`);
  }, [selectedPart, customPartGeometries, parts, pushSceneHistoryEntry]);

  // Toggle Local View / Isolate Selected Object (Numpad / in Blender)
  const handleIsolateSelectedPart = useCallback(() => {
    if (!selectedPart) return;
    setParts((prev) => {
      const othersVisible = prev.some((p) => p.id !== selectedPart.id && p.visible);
      if (othersVisible) {
        setStatusMessage(`Local View (/): Isolated "${selectedPart.boneName}"`);
        return prev.map((p) => ({ ...p, visible: p.id === selectedPart.id }));
      } else {
        setStatusMessage('Exited Local View (/): Showing all scene objects');
        return prev.map((p) => ({ ...p, visible: true }));
      }
    });
  }, [selectedPart]);

  const handleShowAllParts = useCallback(() => {
    setParts((prev) => prev.map((p) => ({ ...p, visible: true })));
    setStatusMessage('Unhid all objects in Scene Collection (Alt+H)');
  }, []);

  // Rename Bone / Mesh Object in Outliner or N-Panel (F2 / Double-Click in Blender)
  const handleRenameBone = useCallback((partId: string, newBoneName: string) => {
    const clean = newBoneName.trim().replace(/\.mesh$/i, '');
    if (!clean) return;
    const nextParts = parts.map((p) =>
      p.id === partId ? { ...p, boneName: clean, name: `${clean}.mesh` } : p
    );
    const nextGeos = new Map(customPartGeometries);
    const existing = nextGeos.get(partId);
    if (existing) {
      nextGeos.set(partId, { ...existing, boneName: clean, name: `${clean}.mesh` });
    }
    pushSceneHistoryEntry(`Rename to ${clean}`, nextParts, nextGeos, selectedPartId);
    setParts(nextParts);
    setCustomPartGeometries(nextGeos);
    setStatusMessage(`Renamed bone to "${clean}" (${clean}.mesh)`);
  }, [parts, customPartGeometries, selectedPartId, pushSceneHistoryEntry]);

  // Delete Object (X / Delete in Blender)
  const handleDeletePart = useCallback(
    (partId: string) => {
      if (parts.length <= 1) {
        setStatusMessage('Cannot delete the only remaining scene object');
        return;
      }
      const nextParts = parts.filter((p) => p.id !== partId);
      const nextSelected = selectedPartId === partId && nextParts.length > 0 ? nextParts[0].id : selectedPartId;
      const nextGeos = new Map(customPartGeometries);
      nextGeos.delete(partId);
      pushSceneHistoryEntry(`Delete ${partId}`, nextParts, nextGeos, nextSelected);
      setParts(nextParts);
      setSelectedPartId(nextSelected);
      setCustomPartGeometries(nextGeos);
      setGeometryRevision((r) => r + 1);
      setStatusMessage(`Deleted object "${partId}" from Scene Collection`);
    },
    [parts, selectedPartId, customPartGeometries, pushSceneHistoryEntry]
  );

  const clonePartForClipboard = useCallback(
    (part: VehiclePartSpec): { spec: VehiclePartSpec; geometry: ParsedYftPartGeometry | null } => {
      const existingGeo = customPartGeometries.get(part.id);
      const geometry: ParsedYftPartGeometry | null = existingGeo
        ? {
            ...existingGeo,
            positions: new Float32Array(existingGeo.positions),
            normals: new Float32Array(existingGeo.normals),
            uvs: new Float32Array(existingGeo.uvs),
            uvsSecondary: existingGeo.uvsSecondary ? new Float32Array(existingGeo.uvsSecondary) : undefined,
            indices: existingGeo.indices ? new Uint32Array(existingGeo.indices) : undefined,
          }
        : part.id === selectedPart?.id && selectedMeshPositionsRef.current && selectedMeshPositionsRef.current.length >= 9
          ? {
              id: part.id,
              name: part.name,
              boneName: part.boneName,
              category: part.category,
              shader: materials[part.materialId]?.shader || 'vehicle_paint3.sps',
              positions: new Float32Array(selectedMeshPositionsRef.current),
              normals: new Float32Array(selectedMeshNormalsRef.current || selectedMeshPositionsRef.current.length),
              uvs: new Float32Array(Math.floor(selectedMeshPositionsRef.current.length / 3) * 2),
              vertexCount: part.vertexCount,
              triangleCount: part.triangleCount,
              explodeVector: part.explodeVector,
            }
          : null;
      return {
        spec: {
          ...part,
          positionOffset: [...part.positionOffset] as [number, number, number],
          rotationOffset: [...part.rotationOffset] as [number, number, number],
          scaleMultiplier: [...part.scaleMultiplier] as [number, number, number],
          explodeVector: [...part.explodeVector] as [number, number, number],
        },
        geometry,
      };
    },
    [customPartGeometries, materials, selectedPart?.id]
  );

  const handleCopySelectedPart = useCallback(() => {
    if (!selectedPart) return;
    setClipboardPart(clonePartForClipboard(selectedPart));
    setStatusMessage(`Copied "${selectedPart.boneName}" to clipboard (Ctrl+V to paste)`);
  }, [selectedPart, clonePartForClipboard]);

  const handleCutSelectedPart = useCallback(() => {
    if (!selectedPart) return;
    if (parts.length <= 1) {
      setStatusMessage('Cannot cut the only remaining scene object');
      return;
    }
    setClipboardPart(clonePartForClipboard(selectedPart));
    handleDeletePart(selectedPart.id);
    setStatusMessage(`Cut "${selectedPart.boneName}" to clipboard (Ctrl+V to paste)`);
  }, [selectedPart, parts.length, clonePartForClipboard, handleDeletePart]);

  const handlePastePart = useCallback(() => {
    if (!clipboardPart) {
      setStatusMessage('Clipboard is empty');
      return;
    }
    const baseBone = clipboardPart.spec.boneName.replace(/\.\d{3}$/, '');
    const suffix = Date.now().toString().slice(-4);
    const pasteId = `${baseBone}_paste_${suffix}`;
    const pasteBoneName = `${baseBone}.001`;
    const pastedSpec: VehiclePartSpec = {
      ...clipboardPart.spec,
      id: pasteId,
      name: `${pasteBoneName}.mesh`,
      boneName: pasteBoneName,
      visible: true,
      positionOffset: [
        Number((clipboardPart.spec.positionOffset[0] + 0.15).toFixed(3)),
        clipboardPart.spec.positionOffset[1],
        clipboardPart.spec.positionOffset[2],
      ],
    };
    const nextGeos = new Map(customPartGeometries);
    if (clipboardPart.geometry) {
      const geo = clipboardPart.geometry;
      nextGeos.set(pasteId, {
        ...geo,
        id: pasteId,
        name: pastedSpec.name,
        boneName: pasteBoneName,
        positions: new Float32Array(geo.positions),
        normals: new Float32Array(geo.normals),
        uvs: new Float32Array(geo.uvs),
        uvsSecondary: geo.uvsSecondary ? new Float32Array(geo.uvsSecondary) : undefined,
        indices: geo.indices ? new Uint32Array(geo.indices) : undefined,
      });
    }
    const nextParts = [...parts, pastedSpec];
    pushSceneHistoryEntry(`Paste ${pasteBoneName}`, nextParts, nextGeos, pasteId);
    setCustomPartGeometries(nextGeos);
    setParts(nextParts);
    setSelectedPartId(pasteId);
    setGeometryRevision((r) => r + 1);
    setStatusMessage(`Pasted "${pasteBoneName}" into Scene Collection`);
  }, [clipboardPart, customPartGeometries, parts, pushSceneHistoryEntry]);

  const handleHideSelectedPart = useCallback(() => {
    if (!selectedPart) return;
    setParts((prev) => prev.map((p) => (p.id === selectedPart.id ? { ...p, visible: false } : p)));
    setStatusMessage(`Hid "${selectedPart.boneName}" (Alt+H to unhide all)`);
  }, [selectedPart]);

  const handlePartTransformChange = useCallback(
    (
      partId: string,
      posOffset: [number, number, number],
      rotOffset: [number, number, number],
      scaleMult: [number, number, number]
    ) => {
      const nextParts = parts.map((p) =>
        p.id === partId
          ? {
              ...p,
              positionOffset: posOffset,
              rotationOffset: rotOffset,
              scaleMultiplier: scaleMult,
            }
          : p
      );
      pushSceneHistoryEntry(`Transform ${partId}`, nextParts, customPartGeometries, selectedPartId);
      setParts(nextParts);
    },
    [parts, customPartGeometries, selectedPartId, pushSceneHistoryEntry]
  );

  const handleContextMenuAction = useCallback(
    (action: BlenderContextActionId) => {
      const targetPart = (contextMenu && parts.find((p) => p.id === contextMenu.partId)) || selectedPart;
      switch (action) {
        case 'shade_smooth':
          handleMeshOperation('shade_smooth');
          break;
        case 'shade_flat':
          handleMeshOperation('shade_flat');
          break;
        case 'gizmo_move':
          setActiveLeftTool('move');
          setGizmoMode('translate');
          break;
        case 'gizmo_rotate':
          setActiveLeftTool('rotate');
          setGizmoMode('rotate');
          break;
        case 'gizmo_scale':
          setActiveLeftTool('scale');
          setGizmoMode('scale');
          break;
        case 'clear_location':
          if (targetPart) handlePartTransformChange(targetPart.id, [0, 0, 0], targetPart.rotationOffset, targetPart.scaleMultiplier);
          break;
        case 'clear_rotation':
          if (targetPart) handlePartTransformChange(targetPart.id, targetPart.positionOffset, [0, 0, 0], targetPart.scaleMultiplier);
          break;
        case 'clear_scale':
          if (targetPart) handlePartTransformChange(targetPart.id, targetPart.positionOffset, targetPart.rotationOffset, [1, 1, 1]);
          break;
        case 'snap_to_ground':
          handleMeshOperation('snap_to_ground');
          break;
        case 'open_snap_menu':
          setSnapMenuOpen(true);
          break;
        case 'duplicate':
          handleDuplicateSelectedPart();
          break;
        case 'cut_object':
          handleCutSelectedPart();
          break;
        case 'copy_object':
          handleCopySelectedPart();
          break;
        case 'paste_object':
          handlePastePart();
          break;
        case 'extrude':
          handleMeshOperation('extrude_out');
          break;
        case 'inset':
          handleMeshOperation('inset_deflate');
          break;
        case 'bevel':
          handleMeshOperation('bevel_chamfer');
          break;
        case 'loop_cut':
          handleMeshOperation('loop_cut');
          break;
        case 'knife_cut':
          handleMeshOperation('knife_cut');
          break;
        case 'subdivide':
          handleMeshOperation('subdivide');
          break;
        case 'flip_normals':
          handleMeshOperation('flip_normals');
          break;
        case 'mirror_x':
          handleMeshOperation('mirror_x');
          break;
        case 'reset_mesh':
          handleResetPartMesh();
          break;
        case 'open_add_menu':
          setAddMenuOpen(true);
          break;
        case 'rename':
          if (targetPart) setRenameModal({ partId: targetPart.id, draft: targetPart.boneName });
          break;
        case 'toggle_hide':
          if (targetPart) {
            setParts((prev) => prev.map((p) => (p.id === targetPart.id ? { ...p, visible: !p.visible } : p)));
            setStatusMessage(targetPart.visible ? `Hid "${targetPart.boneName}" (Alt+H to unhide all)` : `Showed "${targetPart.boneName}"`);
          }
          break;
        case 'unhide_all':
          handleShowAllParts();
          break;
        case 'isolate':
          handleIsolateSelectedPart();
          break;
        case 'frame_selected':
          setFrameSelectedTrigger((v) => v + 1);
          break;
        case 'toggle_mode':
          setInteractionMode((prev) => (prev === 'OBJECT' ? 'EDIT' : 'OBJECT'));
          break;
        case 'delete':
          if (targetPart && parts.length > 1) handleDeletePart(targetPart.id);
          break;
        case 'open_shortcuts':
          setShortcutsModalOpen(true);
          break;
      }
    },
    [
      contextMenu,
      parts,
      selectedPart,
      handleMeshOperation,
      handleDuplicateSelectedPart,
      handleCutSelectedPart,
      handleCopySelectedPart,
      handlePastePart,
      handleResetPartMesh,
      handlePartTransformChange,
      handleShowAllParts,
      handleIsolateSelectedPart,
      handleDeletePart,
    ]
  );

  // Add Mesh Primitive or Sollumz Mod Part (Shift+A in Blender)
  const handleAddCustomModPart = useCallback((modType: CustomPartPrimitiveType) => {
    const builtMod = buildCustomModPartPositions(modType);
    const vCount = Math.floor(builtMod.positions.length / 3);
    const tCount = Math.floor(vCount / 3);

    const newPartSpec: VehiclePartSpec = {
      id: builtMod.id,
      name: builtMod.name,
      boneName: builtMod.boneName,
      category: builtMod.category,
      materialId: 'mat_paint_primary',
      visible: true,
      locked: false,
      vertexCount: vCount,
      triangleCount: tCount,
      uvProjection: 'smart_livery',
      explodeVector: builtMod.explodeVector,
      positionOffset: [...cursorPosition] as [number, number, number],
      rotationOffset: [0, 0, 0],
      scaleMultiplier: [1, 1, 1],
    };

    const customGeo: ParsedYftPartGeometry = {
      id: builtMod.id,
      name: builtMod.name,
      boneName: builtMod.boneName,
      category: builtMod.category,
      shader: 'vehicle_paint3.sps',
      positions: builtMod.positions,
      normals: builtMod.normals,
      uvs: builtMod.uvs,
      vertexCount: vCount,
      triangleCount: tCount,
      explodeVector: builtMod.explodeVector,
    };

    // If user is still on the initial unmodified default Cube and adds a new primitive, keep existing objects just like Blender Shift+A
    const nextGeos = new Map(customPartGeometries);
    nextGeos.set(builtMod.id, customGeo);
    const nextParts = [...parts, newPartSpec];
    pushSceneHistoryEntry(`Add ${builtMod.boneName}`, nextParts, nextGeos, builtMod.id);
    setCustomPartGeometries(nextGeos);
    setParts(nextParts);
    setSelectedPartId(builtMod.id);
    setGeometryRevision((r) => r + 1);
    setAddMenuOpen(false);
    setStatusMessage(`Added Mesh "${builtMod.boneName}" (${vCount} verts)`);
  }, [cursorPosition, customPartGeometries, parts, pushSceneHistoryEntry]);

  // Generate a new procedural texture when clicking "+ New" in Blender Texture Properties or UV Editor
  const handleCreateNewTexture = useCallback(
    (kind: 'uv_grid' | 'color_grid' | 'blank_paint') => {
      const canvas = document.createElement('canvas');
      canvas.width = 1024;
      canvas.height = 1024;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      if (kind === 'blank_paint') {
        ctx.fillStyle = activeMaterial.baseColor || '#CCCCCC';
        ctx.fillRect(0, 0, 1024, 1024);
      } else if (kind === 'uv_grid') {
        const tiles = 16;
        const size = 1024 / tiles;
        for (let y = 0; y < tiles; y++) {
          for (let x = 0; x < tiles; x++) {
            ctx.fillStyle = (x + y) % 2 === 0 ? '#262626' : '#3C3C3C';
            ctx.fillRect(x * size, y * size, size, size);
            ctx.strokeStyle = '#555555';
            ctx.lineWidth = 1;
            ctx.strokeRect(x * size, y * size, size, size);
          }
        }
      } else {
        // Color Grid
        const tiles = 16;
        const size = 1024 / tiles;
        const palette = [
          '#E06C75',
          '#61AFEF',
          '#98C379',
          '#E5C07B',
          '#C678DD',
          '#56B6C2',
          '#D19A66',
          '#4772B3',
        ];
        for (let y = 0; y < tiles; y++) {
          for (let x = 0; x < tiles; x++) {
            ctx.fillStyle = palette[(x + y * 3) % palette.length];
            ctx.fillRect(x * size, y * size, size, size);
            ctx.fillStyle = 'rgba(0,0,0,0.22)';
            if ((x + y) % 2 === 1) ctx.fillRect(x * size, y * size, size, size);
          }
        }
      }

      const dataUrl = canvas.toDataURL('image/png');
      void loadLiveryTexture(dataUrl, activeLiveryTextureTarget, () => {
        const texName =
          kind === 'uv_grid'
            ? 'Skytool_UV_Grid'
            : kind === 'color_grid'
              ? 'Skytool_Color_Grid'
              : 'Untitled_Livery';
        const newId = `tex_${Date.now()}`;
        setLiveryPreset('clean_factory');
        setActiveLiveryEntryId(newId);
        setYtdEntries((prev) => [
          {
            id: newId,
            name: activeLiveryTextureTarget || texName,
            width: 1024,
            height: 1024,
            compression: 'BC7',
            mipLevels: 10,
            srgb: true,
            sourceFile: `${texName}.png`,
            dataUrl,
          },
          ...prev.filter((entry) => !activeLiveryTextureTarget || normalizeTextureTarget(entry.name) !== normalizeTextureTarget(activeLiveryTextureTarget)),
        ]);
        setTextureRevision((r) => r + 1);
        setStatusMessage(`Created new 1024x1024 Skytool texture "${texName}"`);
      }).catch((error) => setStatusMessage(error.message));
    },
    [activeMaterial.baseColor, activeLiveryTextureTarget, loadLiveryTexture]
  );

  // Inspecting a texture slot must not apply equipment or interior textures to body paint.
  const handleSelectYtdTextureEntry = useCallback((entry: YtdTextureEntry) => {
    setActiveLiveryEntryId(entry.id);
    const target = uvLayoutAnalysis?.paintableTextureTargets?.find((item) => normalizeTextureTarget(item.textureName) === normalizeTextureTarget(entry.name));
    if (!target) {
      setStatusMessage(`Inspecting texture "${entry.name}"; vehicle material assignments are unchanged`);
      return;
    }
    setLiveryTextureTarget(target.textureName);
    if (!entry.dataUrl) { clearCustomTexture(); return; }
    void loadLiveryTexture(entry.dataUrl, target.textureName, () => {
      setLiveryPreset('clean_factory');
      setTextureRevision((r) => r + 1);
      setStatusMessage(`Activated livery texture "${entry.name}" (${entry.width}x${entry.height})`);
    }).catch((error) => setStatusMessage(error.message));
  }, [uvLayoutAnalysis, clearCustomTexture, loadLiveryTexture]);

  const handleSelectLiveryTextureTarget = useCallback((name: string) => {
    if (name === activeLiveryTextureTarget) return;
    clearCustomTexture();
    setLiveryTextureTarget(name);
    const entry = ytdEntries.find((item) => normalizeTextureTarget(item.name) === normalizeTextureTarget(name));
    if (entry?.dataUrl) handleSelectYtdTextureEntry(entry);
    else setActiveLiveryEntryId(null);
  }, [activeLiveryTextureTarget, ytdEntries, handleSelectYtdTextureEntry, clearCustomTexture]);

  const handleSharedSurfaceColor = (partId: string, color: string) => {
    const target = sharedSurfaceTargets.find((target) => target.partIds.includes(partId));
    const entry = ytdEntries.find((entry) => normalizeTextureTarget(entry.name) === normalizeTextureTarget(target?.textureName || ''));
    if (!target || !entry || !isSurfaceColor(color)) return;
    const canvas = document.createElement('canvas'); canvas.width = entry.width; canvas.height = entry.height;
    const ctx = canvas.getContext('2d')!; ctx.fillStyle = color; ctx.fillRect(0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/png');
    setYtdEntries((prev) => prev.map((item) => item.id === entry.id ? { ...item, dataUrl } : item));
    setSurfaceColorEdits((prev) => ({ ...prev, [target.textureName]: color }));
    setShowUvSeamGrid(false);
    setTextureRevision((revision) => revision + 1);
    setStatusMessage(`Changed shared texture ${target.textureName}: ${target.boneNames.join(', ')}. Include it in Export Ready-to-Paint.`);
  };

  useEffect(() => {
    if (!isStudioWorkspaceAvailable(studioWorkspace)) handleSelectStudioWorkspace('model');
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && exportMenuOpen) { setExportMenuOpen(false); return; }
      if (e.key === 'Escape' && contextMenu) { setContextMenu(null); return; }
      if (e.key === 'Escape' && snapMenuOpen) { setSnapMenuOpen(false); return; }
      if (e.key === 'Escape' && shortcutsModalOpen) { setShortcutsModalOpen(false); return; }
      if (e.key === 'Escape' && renameModal) { setRenameModal(null); return; }
      if (showPhotoshooting) { if (e.key === 'Escape') handleSelectStudioWorkspace(previousWorkspace.current); return; }
      const targetEl = e.target as HTMLElement | null;
      const tag = targetEl?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' ||
          targetEl?.closest('[data-workspace-tab], [role="menu"], [role="dialog"]') || (tag === 'BUTTON' && e.key === 'Tab') ||
          targetEl?.isContentEditable) return;

      const key = e.key.toLowerCase();
      const ctrlOrMeta = e.ctrlKey || e.metaKey;
      const isModelWorkspace = studioWorkspace === 'model';

      if (ctrlOrMeta) {
        if (e.code === 'Numpad1') {
          e.preventDefault();
          setCameraPreset('rear');
          return;
        }
        if (e.code === 'Numpad3') {
          e.preventDefault();
          setCameraPreset('side');
          return;
        }
        if (e.code === 'Numpad7') {
          e.preventDefault();
          setCameraPreset('top');
          return;
        }
        if (showAdvancedUv) return;
        const selectedText = window.getSelection()?.toString();
        if (key === 'c' && !e.shiftKey && !selectedText && isModelWorkspace) {
          e.preventDefault();
          handleCopySelectedPart();
          return;
        }
        if (key === 'x' && !e.shiftKey && !selectedText && isModelWorkspace) {
          e.preventDefault();
          handleCutSelectedPart();
          return;
        }
        if (key === 'v' && !e.shiftKey && isModelWorkspace) {
          e.preventDefault();
          handlePastePart();
          return;
        }
        if (key === 'd' && !e.shiftKey && isModelWorkspace) {
          e.preventDefault();
          handleDuplicateSelectedPart();
          return;
        }
        if (key === 'b' && !e.shiftKey && isModelWorkspace) {
          e.preventDefault();
          handleMeshOperation('bevel_chamfer');
          return;
        }
        if (key === 'r' && !e.shiftKey && isModelWorkspace) {
          e.preventDefault();
          setGizmoMode('select');
          setActiveLeftTool((prev) => (prev === 'loop_cut' ? 'select_box' : 'loop_cut'));
          return;
        }
        if (key === 'm' && !e.shiftKey && isModelWorkspace) {
          e.preventDefault();
          handleMeshOperation('mirror_x');
          return;
        }
        return;
      }

      if (showAdvancedUv && ['tab', 'a', 'd', 'x', 'delete', 'g', 'r', 's', 'w', 'e', 'i', 'b', 'k', 'h'].includes(key)) return;

      if (e.key === '?' || e.key === 'F1') {
        e.preventDefault();
        setShortcutsModalOpen((v) => !v);
      } else if (e.key === 'F2') {
        if (selectedPart) {
          e.preventDefault();
          setRenameModal({ partId: selectedPart.id, draft: selectedPart.boneName });
        }
      } else if (e.code === 'Numpad1') {
        e.preventDefault();
        setCameraPreset('front');
      } else if (e.code === 'Numpad3') {
        e.preventDefault();
        setCameraPreset('side');
      } else if (e.code === 'Numpad7') {
        e.preventDefault();
        setCameraPreset('top');
      } else if (e.code === 'Numpad5' || e.code === 'Numpad0') {
        e.preventDefault();
        setCameraPreset('perspective');
      } else if (e.code === 'NumpadDecimal' || (key === 'f' && !e.shiftKey && !e.altKey)) {
        e.preventDefault();
        setFrameSelectedTrigger((v) => v + 1);
        if (selectedPart) setStatusMessage(`Framed "${selectedPart.boneName}"`);
      } else if (key === 'tab') {
        e.preventDefault();
        setInteractionMode((prev) => (prev === 'OBJECT' ? 'EDIT' : 'OBJECT'));
      } else if (key === 'a' && e.shiftKey) {
        e.preventDefault();
        setAddMenuOpen((v) => !v);
      } else if (key === 'a' && !e.altKey) {
        if (parts.length > 1) {
          const idx = parts.findIndex((p) => p.id === selectedPartId);
          const next = parts[(idx + 1) % parts.length];
          if (next) handleSelectPart(next.id);
        }
      } else if (e.code === 'Space' && e.shiftKey) {
        e.preventDefault();
        setGizmoMode('select');
        setActiveLeftTool((prev) => (prev === 'cursor' ? 'select_box' : 'cursor'));
      } else if (key === 'c' && e.shiftKey) {
        e.preventDefault();
        setCursorPosition([0, 0, 0]);
        setStatusMessage('Reset 3D Cursor to (0, 0, 0) (Shift+C)');
      } else if (key === 'd' && e.shiftKey) {
        e.preventDefault();
        handleDuplicateSelectedPart();
      } else if (key === 'd' && !e.altKey) {
        setGizmoMode('select');
        setActiveLeftTool((prev) => (prev === 'annotate' ? 'select_box' : 'annotate'));
      } else if (key === 'm' && !e.altKey && !e.shiftKey) {
        setGizmoMode('select');
        setActiveLeftTool((prev) => (prev === 'measure' ? 'select_box' : 'measure'));
      } else if (key === 'enter' && (activeLeftTool === 'loop_cut' || activeLeftTool === 'knife_cut')) {
        e.preventDefault();
        handleMeshOperation(activeLeftTool);
        setActiveLeftTool('select_box');
      } else if (activeLeftTool === 'loop_cut' && ['x', 'y', 'z'].includes(key) && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        setLoopCutAxis(key as 'x' | 'y' | 'z');
        setStatusMessage(`Loop Cut Axis: ${key.toUpperCase()} — click on mesh to slice`);
        return;
      } else if (key === '/' || (key === 'h' && e.shiftKey)) {
        e.preventDefault();
        handleIsolateSelectedPart();
      } else if (key === 'h' && e.altKey) {
        e.preventDefault();
        handleShowAllParts();
      } else if (key === 'h') {
        handleHideSelectedPart();
      } else if (key === 'x' || key === 'delete') {
        if (selectedPart && parts.length > 1) {
          handleDeletePart(selectedPart.id);
        }
      } else if (key === 'g' && e.altKey) {
        e.preventDefault();
        if (selectedPart) handlePartTransformChange(selectedPart.id, [0, 0, 0], selectedPart.rotationOffset, selectedPart.scaleMultiplier);
      } else if (key === 'r' && e.altKey) {
        e.preventDefault();
        if (selectedPart) handlePartTransformChange(selectedPart.id, selectedPart.positionOffset, [0, 0, 0], selectedPart.scaleMultiplier);
      } else if (key === 's' && e.altKey) {
        e.preventDefault();
        if (selectedPart) handlePartTransformChange(selectedPart.id, selectedPart.positionOffset, selectedPart.rotationOffset, [1, 1, 1]);
      } else if (key === 's' && e.shiftKey) {
        e.preventDefault();
        if (isModelWorkspace) setSnapMenuOpen((v) => !v);
      } else if (e.shiftKey && !e.altKey && ['x', 'y', 'z'].includes(key) && gizmoMode !== 'select') {
        e.preventDefault();
        const nextAxis = toggleAxisConstraint(transformAxis, key as 'x' | 'y' | 'z');
        setTransformAxis(nextAxis);
        setStatusMessage(`Transform Axis: ${nextAxis.toUpperCase()}`);
      } else if (key === 'n' && e.altKey) {
        e.preventDefault();
        if (isModelWorkspace) handleMeshOperation('flip_normals');
      } else if (key === 'g') {
        setActiveLeftTool('move');
        setGizmoMode('translate');
      } else if (key === 'r') {
        setActiveLeftTool('rotate');
        setGizmoMode('rotate');
      } else if (key === 's') {
        setActiveLeftTool('scale');
        setGizmoMode('scale');
      } else if (key === 'w') {
        setActiveLeftTool('select_box');
        setGizmoMode('select');
      } else if (key === 't') {
        if (activeLeftTool === 'transform') {
          setGizmoMode((prev) => (prev === 'translate' ? 'rotate' : prev === 'rotate' ? 'scale' : 'translate'));
        } else {
          setActiveLeftTool('transform');
          setGizmoMode('translate');
        }
      } else if (key === 'escape') {
        setGizmoMode('select');
        setActiveLeftTool('select_box');
        setLastMeshOp(null);
        setContextMenu(null);
        setAddMenuOpen(false);
        setFileMenuOpen(false);
        setViewMenuOpen(false);
        setSelectMenuOpen(false);
        setObjectMenuOpen(false);
      } else if (key === 'n') {
        setShowNPanel((prev) => !prev);
      } else if (key === 'e' && isModelWorkspace) {
        handleMeshOperation('extrude_out');
      } else if (key === 'i' && isModelWorkspace) {
        handleMeshOperation('inset_deflate');
      } else if (key === 'b' && isModelWorkspace) {
        handleMeshOperation('bevel_chamfer');
      } else if (key === 'k' && isModelWorkspace) {
        setGizmoMode('select');
        setActiveLeftTool((prev) => (prev === 'knife_cut' ? 'select_box' : 'knife_cut'));
      } else if (key === 'z' && e.altKey && e.shiftKey) {
        e.preventDefault();
        setShowOverlays((prev) => !prev);
      } else if (key === 'z' && e.altKey) {
        e.preventDefault();
        setXRayMode((prev) => !prev);
      } else if (key === 'z' && e.shiftKey) {
        e.preventDefault();
        setShadingMode((prev) => (prev === 'wireframe' ? 'pbr' : 'wireframe'));
      } else if (key === 'z') {
        const order: ShadingModeId[] = ['pbr', 'clay', 'wireframe', 'uv_checker'];
        setShadingMode((prev) => order[(order.indexOf(prev) + 1) % order.length]);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    studioWorkspace,
    showPhotoshooting,
    exportMenuOpen,
    contextMenu,
    snapMenuOpen,
    shortcutsModalOpen,
    renameModal,
    gizmoMode,
    transformAxis,
    handleSelectStudioWorkspace,
    showAdvancedUv,
    handleMeshOperation,
    handleDuplicateSelectedPart,
    handleCopySelectedPart,
    handleCutSelectedPart,
    handlePastePart,
    handlePartTransformChange,
    handleIsolateSelectedPart,
    handleShowAllParts,
    handleHideSelectedPart,
    handleDeletePart,
    handleSelectPart,
    selectedPart,
    selectedPartId,
    activeLeftTool,
    parts,
  ]);

  const handleUpdateMaterialSpec = (matId: string, patch: Partial<RageMaterialSpec>) => {
    setMaterials((prev) => ({
      ...prev,
      [matId]: {
        ...prev[matId],
        ...patch,
      },
    }));
    setTextureRevision((r) => r + 1);
  };

  const handleAssignPartMaterial = (partId: string, matId: string) => {
    setParts((prev) => prev.map((p) => (p.id === partId ? { ...p, materialId: matId } : p)));
    setActiveMaterialId(matId);
  };

  const handleUpdatePartUvProjection = (partId: string, mode: UvProjectionMode) => {
    setParts((prev) => prev.map((p) => (p.id === partId ? { ...p, uvProjection: mode } : p)));
    setTextureRevision((r) => r + 1);
  };

  const handleTogglePartVisibility = (partId: string) => {
    setParts((prev) => prev.map((p) => (p.id === partId ? { ...p, visible: !p.visible } : p)));
  };

  const handleSetPartsVisibility = (partIds: string[], visible: boolean) => {
    const targets = new Set(partIds);
    setParts(prev => prev.map(part => targets.has(part.id) && part.visible !== visible ? { ...part, visible } : part));
  };

  const handleUpdateRigState = (patch: Partial<VehicleRigState>) => {
    setRigState((prev) => ({ ...prev, ...patch }));
  };

  const handleSelectedMeshUpdated = useCallback(
    (
      canvas: HTMLCanvasElement,
      meshPositions: Float32Array,
      meshNormals: Float32Array
    ) => {
      setLiveryCanvas(canvas);
      selectedMeshPositionsRef.current = meshPositions;
      selectedMeshNormalsRef.current = meshNormals;
      setTextureRevision((r) => r + 1);
    },
    []
  );

  const handleAutoAlignVehicleUvs = useCallback(() => {
    setCustomPartGeometries((prev) => {
      const next = new Map<string, ParsedYftPartGeometry>();
      const mappableList: ParsedYftPartGeometry[] = [];
      prev.forEach((geo, key) => {
        if (key === '__full_custom_vehicle__') return;
        const cloned: ParsedYftPartGeometry = {
          ...geo,
          uvs: new Float32Array(geo.uvs),
        };
        next.set(key, cloned);
        mappableList.push(cloned);
      });
      if (mappableList.length > 0) {
        const analysis = inspectAndCorrectVehicleUvLayout(mappableList);
        setUvLayoutAnalysis(analysis);
        setStatusMessage(
          analysis.autoCorrectionsApplied.length > 0
            ? `Auto-Aligned Vehicle UVs: ${analysis.autoCorrectionsApplied.join(' · ')}`
            : `All vehicle UV panels verified aligned (Chirality ${(analysis.overallChiralityScore * 100).toFixed(0)}%)`
        );
      }
      return next;
    });
      setGeometryRevision((r) => r + 1);
      setTextureRevision((r) => r + 1);
    },
    []
  );

  // Export a separate template without changing authored UVs or the active livery.
  const handleExportUvTemplatePng = useCallback(
    async (background: 'white' | 'transparent', options: TemplateExportConfig) => {
      const target = options.targetTextureName;
      const projection = target === PROJECTED_BODY_TARGET && uvLayoutAnalysis?.bodyUvTemplates?.needsProjection
        ? options.projectedBody : undefined;
      const selectedTemplate = getUvTemplateTargets(uvLayoutAnalysis).find(item => item.id === target);
      if (!selectedTemplate && !projection) return;
      const canvas = document.createElement('canvas');
      canvas.width = options.width || 2048;
      canvas.height = options.height || 2048;
      const analysis = projection && uvLayoutAnalysis ? { ...uvLayoutAnalysis, boneIslands: projection.islands } : bodyUvTemplateView(uvLayoutAnalysis);
      renderVehicleUvTemplateToCanvas(canvas, null, analysis, {
        uvDisplayMode: options.uvDisplayMode || 'clean_template',
        templateStyle: background,
        wireframeColor: options.wireframeColor,
        showPanelLabels: options.showLabels ?? false,
        showBeltlineGuides: options.showGuides ?? false,
        guidesOnlyOverlay: options.guidesOnlyOverlay,
        targetTextureName: target,
      });
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) {
        setStatusMessage('Template export failed. Please try again.');
        return;
      }
      const sanitizePart = (value: string) => value.replace(/[<>:"/\\|?*\x00-\x1f]+/g, '_').trim() || 'template';
      const vehicle = sanitizePart((activeCustomYftName || 'vehicle').replace(/\.(yft\.xml|yft|ydr|obj|glb)$/i, ''));
      const safeTarget = sanitizePart(selectedTemplate?.textureName || target);
      const style = options.guidesOnlyOverlay ? 'guides_overlay' : background;
      const base = `${vehicle}_${safeTarget}`;
      const pngName = `${base}_uv_template_${style}_${canvas.width}x${canvas.height}.png`;
      let fileName = pngName, download: Blob = blob;
      if (projection && options.includeMesh) {
        const meshName = base.replace(/[^\w.-]/g, '_');
        const textureName = `${meshName}.png`;
        const materialName = `${meshName}.mtl`;
        const archive = zipSync({
          [textureName]: new Uint8Array(await blob.arrayBuffer()),
          [`${meshName}.obj`]: strToU8(serializeProjectedBodyObj(projection, materialName)),
          [materialName]: strToU8(`newmtl projected_body\nKd 1 1 1\nmap_Kd ${textureName}\n`),
          'README.txt': strToU8('Projected body template\n\nOpen the OBJ with the MTL and PNG from this folder. Paint over the PNG at its original dimensions and use it as the diffuse map. Each projection can share pixels between faces. Installing this artwork on a YFT requires importing the projected UVs and configuring a compatible paint material in an external model editor.\n'),
        }, { level: 1 });
        fileName = `${meshName}.zip`;
        download = new Blob([archive.slice().buffer], { type: 'application/zip' });
      }
      const url = URL.createObjectURL(download);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
      setStatusMessage(`Exported UV template: ${fileName}`);
    },
    [uvLayoutAnalysis, activeCustomYftName]
  );

  // Process a single uploaded file (.yft, .ydr, .yft.xml, .ytd, .dds, .obj, .glb, .png, .jpg)
  const handleUploadSingleFile = async (file: File, signal?: AbortSignal) => {
    const lower = file.name.toLowerCase();
    signal?.throwIfAborted();
    const importOptions = { signal, onProgress: (message: string) => setStatusMessage(`Importing ${file.name} · ${message}`) };
    if (lower.endsWith('.meta')) {
      if (file.size > 2 * 1024 * 1024) throw new Error('META exceeds the 2 MiB import limit.');
      const buffer = await file.arrayBuffer(); signal?.throwIfAborted();
      const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(buffer);
      inspectEmergencyMeta(textureContextRef.current.modelName || 'vehicle.yft', [{ name: file.name, text }]);
      setEmergencyMetaAssets(previous => [...previous.filter(asset => asset.name.toLowerCase() !== lower), { name: file.name, buffer }]);
      setStatusMessage(`Imported ${file.name} · Emergency Lights metadata retained`); return;
    }
    if (lower.endsWith('.xml') && !lower.endsWith('.yft.xml') && file.size <= 2 * 1024 * 1024) {
      const text = await file.text(); signal?.throwIfAborted();
      if (/<vcfroot\b/i.test(text)) {
        const parsed = parseElsVcfXml(text);
        setElsVcfAsset({ name: file.name, parsed });
        setStatusMessage(`Imported ELS config "${file.name}" · ${parsed.extras.length} extra definitions loaded`);
        return;
      }
    }

    // 1. Standard Image Texture (.png, .jpg, .webp)
    if (
      lower.endsWith('.png') ||
      lower.endsWith('.jpg') ||
      lower.endsWith('.jpeg') ||
      lower.endsWith('.webp')
    ) {
      const url = URL.createObjectURL(file);
      const target = textureContextRef.current.activeTarget;
      await loadLiveryTexture(url, target, (img) => {
        const entryId = `tex_${Date.now()}`;
        setLiveryPreset('clean_factory');
        setPhotoshopLayers([]);
        setStamps([]);
        setTextureTransform((prev) => ({
          ...prev,
          flipHorizontal: false,
          flipVertical: false,
          rotationDeg: 0,
        }));
        setActiveLiveryEntryId(entryId);
        setYtdEntries((prev) => [
          {
            id: entryId,
            name: target || file.name.replace(/\.[^.]+$/, ''),
            width: img.naturalWidth || 1024,
            height: img.naturalHeight || 1024,
            compression: 'BC7',
            mipLevels: 10,
            srgb: true,
            sourceFile: file.name,
            dataUrl: url,
          },
          ...prev.filter((item) => !target || normalizeTextureTarget(item.name) !== normalizeTextureTarget(target)),
        ]);
        setTextureRevision((r) => r + 1);
        setStatusMessage(
          `Loaded image texture "${file.name}" (${img.naturalWidth}x${img.naturalHeight}) · Live Livery Active`
        );
      }, signal);
      return;
    }

    const buffer = await file.arrayBuffer();

    // 2. GTA V .YTD (RSC7 Texture Dictionary) or .DDS
    if (lower.endsWith('.ytd') || lower.endsWith('.dds')) {
      const rsc7TexResult = await importArchiveInWorker(file.name, buffer, importOptions);
      if (!rsc7TexResult.textures.length || (lower.endsWith('.ytd') && (!rsc7TexResult.isRsc7 || !rsc7TexResult.decompressedByteLength))) {
        throw new Error(`Could not import original texture dictionary "${file.name}". ${rsc7TexResult.diagnosticMessage} No source dictionary or textures were replaced.`);
      }
      if (rsc7TexResult.textures.length > 0) {
        if (lower.endsWith('.ytd') && rsc7TexResult.isRsc7) {
          const restoredNames = new Set(rsc7TexResult.textures.map((texture) => normalizeTextureTarget(texture.name)));
          setSurfaceColorEdits((prev) => Object.fromEntries(Object.entries(prev).filter(([name]) => !restoredNames.has(normalizeTextureTarget(name)))));
          setOriginalYtdBuffer(buffer);
          setPreservedVehicleAssets([...originalVehicleAssetsRef.current.filter((asset) => asset.name.toLowerCase() !== lower), { name: file.name, buffer }]);
        }
        const targets = textureContextRef.current.analysis?.paintableTextureTargets || [];
        const primaryCandidate = targets.length
          ? targets.map((target) => rsc7TexResult.textures.find((texture) => texture.dataUrl && normalizeTextureTarget(texture.name) === normalizeTextureTarget(target.textureName))).find(Boolean)
          : !textureContextRef.current.modelName ? findBestLiveryTexture(rsc7TexResult.textures, false) : undefined;

        const sortedTextures = [...rsc7TexResult.textures].sort((a, b) =>
          a.id === primaryCandidate?.id ? -1 : b.id === primaryCandidate?.id ? 1 : 0
        );
        const extractedEntries = nativeTextureEntries(file.name, sortedTextures);
        setYtdEntries((prev) => {
          const existingNames = new Set(extractedEntries.map((e) => e.name.toLowerCase()));
          return [
            ...extractedEntries,
            ...prev.filter(
              (item) =>
                !item.id.startsWith('imported_livery_') &&
                !existingNames.has(item.name.toLowerCase())
            ),
          ];
        });

        if (primaryCandidate?.dataUrl) {
          // A texture dictionary binds images; it must not reclassify authored mesh materials.
          setActiveLiveryEntryId(primaryCandidate.id);
          setLiveryTextureTarget(primaryCandidate.name);
          await loadLiveryTexture(primaryCandidate.dataUrl, primaryCandidate.name, () => {
            setLiveryPreset('clean_factory');
            setPhotoshopLayers([]);
            setStamps([]);
            setTextureTransform((prev) => ({
              ...prev,
              flipHorizontal: false,
              flipVertical: false,
              rotationDeg: 0,
              uvChannel: 'material',
            }));
            setMaterials((prev) => ({
              ...prev,
              mat_paint_primary: {
                ...prev.mat_paint_primary,
                baseColor: '#FFFFFF',
                pearlescentColor: '#FFFFFF',
              },
            }));
            setTextureRevision((r) => r + 1);
          }, signal);
        } else {
          setTextureRevision((r) => r + 1);
        }

        setStatusMessage(
          `Extracted ${extractedEntries.length} DirectX textures from "${file.name}"${
            primaryCandidate
              ? ` · Applied Live Livery "${primaryCandidate.name}" (${primaryCandidate.width}x${primaryCandidate.height})`
              : ' · Bound submesh textures to 3D vehicle materials'
          }`
        );
        return;
      }

      return;
    }

    // 3. Binary glTF (.GLB / .GLTF)
    if (lower.endsWith('.glb') || lower.endsWith('.gltf')) {
      const asset = await readStaticGltf(file, buffer); signal?.throwIfAborted();
      let vertices = 0, triangles = 0;
      asset.scene.traverse(object => {
        const mesh = object as import('three').Mesh; if (!mesh.isMesh) return;
        vertices += mesh.geometry.getAttribute('position').count;
        triangles += (mesh.geometry.index?.count || mesh.geometry.getAttribute('position').count) / 3;
      });
      handleResetToDefaultCubeScene();
      setParts([{ ...createInitialParts()[0], name: file.name, vertexCount: vertices, triangleCount: triangles, uvProjection: 'smart_livery' }]);
      setLastImportedSummary({ filename: file.name, formatType: 'GLTF_BINARY', magicHeader: 'glTF 2.0', version: 2,
        boneCount: 0, lodHighVerts: vertices, lodMedVerts: 0, lodLowVerts: 0, massKg: 0, detectedBones: [], detectedShaders: [],
        warnings: ['Static glTF preview; native YFT export requires an original supported vehicle.'] });
      setActiveCustomYftName(file.name);
      setOriginalYftBuffer(null);
      setPreservedVehicleAssets([]);
      setOriginalYtdBuffer(null);
      setUvLayoutAnalysis(null);
      setSelectedPanel(null);
      setActiveLiveryEntryId(null);
      clearCustomTexture();
      setYtdEntries([]);
      setImportedGlbFile(file);
      setLiveryPreset('clean_factory');

      setMaterials((prev) => ({
        ...prev,
        mat_paint_primary: {
          ...prev.mat_paint_primary,
          baseColor: '#FFFFFF',
          secondaryColor: '#1D4ED8',
        },
      }));
      setPhotoshopLayers([]);
      setStamps([]);
      setStatusMessage(
        `Imported static glTF "${file.name}" · ${vertices.toLocaleString()} verts · ${triangles.toLocaleString()} triangles`
      );
      return;
    }

    // 4. GTA V .YFT / .YDR (RSC7 Binary), CodeWalker .YFT.XML, or Wavefront .OBJ
    const parsedVehicle = await importVehicleInWorker(file.name, buffer, importOptions);
    const lightGeometryFingerprint = await fingerprintVehicleGeometry(parsedVehicle.parts); signal?.throwIfAborted();
    emergencyOriginalGeometryRef.current = lightGeometryFingerprint;
    if (!nativeUvApplyingRef.current) { setNativeUvSession(null); setShowAdvancedUv(false); setUvEditHit(null); setUvEditPreview(null); setUvEditSelection(null); }
    setSurfaceColorEdits({});
    clearCustomTexture();
    setLiveryTextureTarget(null);
    setSelectedUvIslandId(null);
    setOriginalYftBuffer(lower.endsWith('.yft') && parsedVehicle.summary.formatType === 'RSC7_BINARY_YFT'
      ? buffer
      : null);
    setLastImportedSummary(parsedVehicle.summary);
    setUvLayoutAnalysis(parsedVehicle.uvLayoutAnalysis || null);
    setTextureTransform({ ...DEFAULT_LIVERY_TEXTURE_TRANSFORM });
    setActiveCustomYftName(file.name);
    setImportedGlbFile(null);
    setSceneHistory(createEmptySceneHistory(25));
    setLastMeshOp(null);

    const sourceKey = (name: string) => name.toLowerCase().replace(/\.(yft\.xml|yft|ytd|ydr|xml)$/i, '').replace(/_hi$/, '');
    const previous = textureContextRef.current;
    const sameVehicle = !previous.modelName || vehicleAssetKey(previous.modelName) === vehicleAssetKey(file.name);
    const retainedAssets = originalVehicleAssetsRef.current.filter((asset) => /\.yft$/i.test(asset.name)
      ? vehicleAssetKey(asset.name) === vehicleAssetKey(file.name)
      : sameVehicle || vehicleAssetKey(asset.name) === vehicleAssetKey(file.name));
    const nativeAssets = lower.endsWith('.yft') && parsedVehicle.extractionMode === 'RSC7_EXACT_GEOMETRY'
      ? [...retainedAssets.filter((asset) => asset.name.toLowerCase() !== lower), { name: file.name, buffer }]
      : [];
    if (!nativeUvApplyingRef.current) {
      setPreservedVehicleAssets(nativeAssets);
    }
    setOriginalYtdBuffer(nativeAssets.find((asset) => /\.ytd$/i.test(asset.name))?.buffer || null);
    const existingEntries = previous.modelName && sourceKey(previous.modelName) !== sourceKey(file.name)
      ? previous.entries.filter((entry) => sourceKey(entry.sourceFile) === sourceKey(file.name))
      : previous.entries;
    textureContextRef.current = { modelName: file.name, analysis: parsedVehicle.uvLayoutAnalysis || null, entries: existingEntries, activeTarget: parsedVehicle.uvLayoutAnalysis?.paintableTextureTargets?.[0]?.textureName || null };
    setYtdEntries(existingEntries);

    const geoMap = new Map<string, ParsedYftPartGeometry>();
    geoMap.set('__full_custom_vehicle__', parsedVehicle.parts[0]);

    const requestedLiveryNames = new Set<string>();
    const newPartSpecs: VehiclePartSpec[] = parsedVehicle.parts.map((partGeo) => {
      geoMap.set(partGeo.id, partGeo);
      if (partGeo.isLiveryPaint !== false && partGeo.liveryTextureName) {
        requestedLiveryNames.add(
          partGeo.liveryTextureName.toLowerCase().replace(/\.(dds|png|jpg|tga)$/i, '')
        );
      } else if (partGeo.isLiveryPaint && partGeo.diffuseTextureName) {
        requestedLiveryNames.add(
          partGeo.diffuseTextureName.toLowerCase().replace(/\.(dds|png|jpg|tga)$/i, '')
        );
      }

      return importedPartSpec(partGeo);
    });

    setPhotoshopLayers([]);
    setStamps([]);
    setLiveryPreset('clean_factory');

    const shaderMatchedEmbedded = parsedVehicle.extractedTextures.find((t) => {
      if (!t.dataUrl) return false;
      const clean = t.name.toLowerCase().replace(/\.(dds|png|jpg|tga)$/i, '');
      return requestedLiveryNames.has(clean);
    });

    const bestEmbedded = shaderMatchedEmbedded;

    if (parsedVehicle.extractedTextures.length > 0) {
      const sortedEmbedded = [...parsedVehicle.extractedTextures].sort((a, b) =>
        a.id === bestEmbedded?.id ? -1 : b.id === bestEmbedded?.id ? 1 : 0
      );
      const embeddedEntries = nativeTextureEntries(file.name, sortedEmbedded);
      // Merge imported vehicle's embedded textures with any already-uploaded .YTD textures
      setYtdEntries((prev) => {
        const embeddedNames = new Set(embeddedEntries.map((e) => e.name.toLowerCase()));
        return [
          ...embeddedEntries,
          ...existingEntries.filter((e) => !embeddedNames.has(e.name.toLowerCase())),
        ];
      });

      if (bestEmbedded?.dataUrl) {
        setActiveLiveryEntryId(bestEmbedded.id);
        setLiveryTextureTarget(bestEmbedded.name);
        await loadLiveryTexture(bestEmbedded.dataUrl, bestEmbedded.name, () => {
          setLiveryPreset('clean_factory');
          setTextureRevision((r) => r + 1);
        }, signal);
      }
    } else if (existingEntries.length > 0) {
      // Check if an already-uploaded .YTD dictionary has the vehicle's livery texture
      const matchedFromExistingYtd = existingEntries.find((entry) => {
        if (!entry.dataUrl) return false;
        const clean = entry.name.toLowerCase().replace(/\.(dds|png|jpg|tga)$/i, '');
        return requestedLiveryNames.has(clean);
      });
      if (matchedFromExistingYtd?.dataUrl) {
        setActiveLiveryEntryId(matchedFromExistingYtd.id);
        setLiveryTextureTarget(matchedFromExistingYtd.name);
        await loadLiveryTexture(matchedFromExistingYtd.dataUrl, matchedFromExistingYtd.name, () => {
          setLiveryPreset('clean_factory');
          setTextureRevision((r) => r + 1);
        }, signal);
      }
    } else {
      // No embedded livery and no .YTD loaded yet: clear any stale texture so car uses clean factory paint
      clearCustomTexture();
    }

    setMaterials((prev) => {
      const authored = resetMaterialUvTransforms(prev);
      return {
        ...authored,
        mat_paint_primary: {
          ...authored.mat_paint_primary,
          baseColor: '#FFFFFF',
          secondaryColor: '#1E293B',
          pearlescentColor: '#FFFFFF',
        },
      };
    });

    const primaryBodyPart =
      newPartSpecs.find(
        (p) =>
          p.boneName.toLowerCase() === 'karoseria' ||
          p.boneName.toLowerCase() === 'chassis' ||
          p.boneName.toLowerCase() === 'bodyshell'
      ) ||
      newPartSpecs.find((p) => p.category === 'primary') ||
      newPartSpecs[0];

    setCustomPartGeometries(geoMap);
    setParts(newPartSpecs);
    setSelectedPartId(primaryBodyPart?.id || 'Cube');
    setShowSkeletonBones(false);
    setGeometryRevision((r) => r + 1);
    setTextureRevision((r) => r + 1);
    setStatusMessage(
      `${parsedVehicle.diagnosticMessage} · ${
        bestEmbedded ? `Live Livery Active (${bestEmbedded.name})` : `Model Loaded (${file.name})`
      }`
    );
  };

  // Multi-file upload orchestrator (handles uploading *.yft + *.ytd together)
  const handleUploadFiles = async (fileList: FileList | File[], options?: { strict?: boolean; photoWrapTransition?: boolean }) => {
    if (vehicleChangeInFlight.current) {
      const message = 'Wait for the current vehicle change to finish before importing.';
      setStatusMessage(message);
      if (options?.strict) throw new Error(message);
      return;
    }
    const files = Array.from(fileList);
    if (files.length === 0) return;
    if (importAbortRef.current) {
      if (options?.strict) throw new Error('Wait for the current vehicle import to finish.');
      return;
    }
    const controller = new AbortController();
    importAbortRef.current = controller;
    photoWrapOpeningRef.current = options?.photoWrapTransition === true;
    setIsImporting(true);

    const companions = files.filter((file) => /\.yft$/i.test(file.name) && !/_hi\.yft$/i.test(file.name) &&
      files.some((other) => /_hi\.yft$/i.test(other.name) && vehicleAssetKey(other.name) === vehicleAssetKey(file.name)));
    const filtered = files.filter((file) => !companions.includes(file));

    // Process .YFT geometry first so its grmShaderGroup texture names are known, then .YTD texture dictionary
    const sorted = [...filtered].sort((a, b) => {
      const aIsTex = /\.meta$/i.test(a.name) ? 2 : /\.(ytd|dds|png|jpg|jpeg|webp)$/i.test(a.name) ? 1 : 0;
      const bIsTex = /\.meta$/i.test(b.name) ? 2 : /\.(ytd|dds|png|jpg|jpeg|webp)$/i.test(b.name) ? 1 : 0;
      return aIsTex - bIsTex;
    });

    try {
      for (const file of sorted) {
        if (controller.signal.aborted) break;
        if (!/\.(yft|ydr|xml|ytd|dds|obj|glb|gltf|png|jpg|jpeg|webp|meta)$/i.test(file.name)) {
          setStatusMessage(`Unsupported file "${file.name}" · Import a vehicle model or texture`);
          continue;
        }
        try {
          setStatusMessage(`Importing ${file.name} · Reading file…`);
          await handleUploadSingleFile(file, controller.signal);
        } catch (err) {
          if (controller.signal.aborted) {
            setStatusMessage('Import cancelled');
            if (options?.strict) throw new Error('Import cancelled.');
            break;
          }
          setStatusMessage(`Import failed for "${file.name}": ${err instanceof Error ? err.message : String(err)}`);
          if (options?.strict) throw err;
        }
      }
      for (const companion of companions) {
        if (controller.signal.aborted || vehicleAssetKey(companion.name) !== vehicleAssetKey(textureContextRef.current.modelName || '')) continue;
        const buffer = await companion.arrayBuffer();
        if (controller.signal.aborted) break;
        setPreservedVehicleAssets([...originalVehicleAssetsRef.current.filter((asset) => asset.name.toLowerCase() !== companion.name.toLowerCase()), { name: companion.name, buffer }]);
      }
    } finally {
      importAbortRef.current = null;
      setIsImporting(false);
    }
  };

  // Trigger Export (.yft.xml, .obj, .glb, .ytd_png, .dds)
  const handleTriggerExport = (format: 'glb' | 'obj' | 'yft_xml' | 'ytd_png' | 'dds') => {
    if (liveryV1Preview) {
      setStatusMessage('Apply or cancel the livery preview before exporting.');
      return;
    }
    const baseExportName = (activeCustomYftName || 'skytool_scene').replace(
      /\.(yft\.xml|yft|ydr|obj|glb)$/i,
      ''
    );

    if (format === 'yft_xml') {
      const xml = generateCodeWalkerYftXml(baseExportName, parts, materials, rigState);
      const blob = new Blob([xml], { type: 'application/xml' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${baseExportName}_custom.yft.xml`;
      a.click();
      URL.revokeObjectURL(url);
      setStatusMessage(`Exported XML metadata (${baseExportName}_custom.yft.xml); this is not a native YFT`);
      return;
    }

    setExportTrigger({ format, timestamp: Date.now() });
  };

  const totalVerts = parts.reduce((acc, p) => acc + (p.visible ? p.vertexCount : 0), 0);
  const totalTris = parts.reduce((acc, p) => acc + (p.visible ? p.triangleCount : 0), 0);
  const showUvSplitEditor = studioWorkspace === 'uv' || isStudioWorkspaceAvailable('livery') && studioWorkspace === 'livery' && liveryUvSplit;

  const activePreset =
    VEHICLE_PRESETS.find((p) => p.id === rigState.presetId) || VEHICLE_PRESETS[0];

  const pushEditorSnapshot = useCallback(
    (
      commandText: string,
      summary: string,
      nextState: {
        layers: PhotoshopLiveryLayer[];
        baseCoatHex: string;
        secondaryCoatHex: string;
        pearlescentHex: string;
        metalness: number;
        roughness: number;
        textureTransform: LiveryTextureTransform;
      }
    ) => {
      const snap: ReversibleEditorSnapshot = {
        id: `snap_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toLocaleTimeString(),
        commandText,
        summary,
        layers: nextState.layers.map((l) => ({ ...l })),
        baseCoatHex: nextState.baseCoatHex,
        secondaryCoatHex: nextState.secondaryCoatHex,
        pearlescentHex: nextState.pearlescentHex,
        metalness: nextState.metalness,
        roughness: nextState.roughness,
        textureTransform: { ...nextState.textureTransform },
      };
      setHistoryStack((prev) => {
        const sliced = prev.slice(0, historyIndex + 1);
        const updated = [...sliced, snap];
        setHistoryIndex(updated.length - 1);
        return updated;
      });
    },
    [historyIndex]
  );

  const applyEditorStateSnapshot = useCallback((snap: ReversibleEditorSnapshot) => {
    setPhotoshopLayers(snap.layers.map((l) => ({ ...l })));
    setMaterials((prev) => ({
      ...prev,
      mat_paint_primary: {
        ...prev.mat_paint_primary,
        baseColor: snap.baseCoatHex,
        secondaryColor: snap.secondaryCoatHex,
        pearlescentColor: snap.pearlescentHex,
        metalness: snap.metalness,
        roughness: snap.roughness,
      },
    }));
    setTextureTransform({ ...snap.textureTransform });
    setLiveryPreset('custom_painted');
    setTextureRevision((r) => r + 1);
  }, []);

  const handleUndo = useCallback(() => {
    if (historyIndex <= 0) return;
    const targetIdx = historyIndex - 1;
    const snap = historyStack[targetIdx];
    if (snap) {
      setHistoryIndex(targetIdx);
      applyEditorStateSnapshot(snap);
      setLastAssistantFeedback(`Undid operation → Restored: ${snap.summary}`);
      setStatusMessage(`Undo: ${snap.summary}`);
    }
  }, [historyIndex, historyStack, applyEditorStateSnapshot]);

  const handleRedo = useCallback(() => {
    if (historyIndex >= historyStack.length - 1) return;
    const targetIdx = historyIndex + 1;
    const snap = historyStack[targetIdx];
    if (snap) {
      setHistoryIndex(targetIdx);
      applyEditorStateSnapshot(snap);
      setLastAssistantFeedback(`Redid operation → Applied: ${snap.summary}`);
      setStatusMessage(`Redo: ${snap.summary}`);
    }
  }, [historyIndex, historyStack, applyEditorStateSnapshot]);

  useEffect(() => {
    const handleHistoryKeyDown = (e: KeyboardEvent) => {
      if (showPhotoshooting) return;
      const target = e.target as HTMLElement;
      if (target?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target?.tagName)) return;
      if (!e.ctrlKey && !e.metaKey) return;
      const key = e.key.toLowerCase();
      if (key === 'z' || key === 'y') {
        e.preventDefault();
        if (aiPanelVisible) {
          if (key === 'y' || e.shiftKey) handleRedo();
          else handleUndo();
        } else {
          if (key === 'y' || e.shiftKey) handleSceneRedo();
          else handleSceneUndo();
        }
      }
    };
    window.addEventListener('keydown', handleHistoryKeyDown);
    return () => window.removeEventListener('keydown', handleHistoryKeyDown);
  }, [handleUndo, handleRedo, handleSceneUndo, handleSceneRedo, aiPanelVisible, showPhotoshooting]);

  const isLegacyLiveryGeneratorEnabled = (): boolean => false;

  const applyLiveryVariationSpec = useCallback(
    async (spec: LiveryVariationSpec, actionLabel: string) => {
      // Legacy unreliable livery generator remains permanently disabled in favor of Livery Studio V1.
      if (!isLegacyLiveryGeneratorEnabled()) return;
      let targetUvAnalysis = uvLayoutAnalysis;
      if (parts.length <= 1) {
        const yftBuf = createSampleUploadableYftBuffer('kodiaqpz_hi');
        const parsedVehicle = await parseUploadedVehicleBuffer('kodiaqpz_hi.yft', yftBuf);
        if (parsedVehicle.parts && parsedVehicle.parts.length > 0) {
          targetUvAnalysis = parsedVehicle.uvLayoutAnalysis || null;
          setOriginalYftBuffer(yftBuf);
          setLastImportedSummary(parsedVehicle.summary);
          setUvLayoutAnalysis(parsedVehicle.uvLayoutAnalysis || null);
          setActiveCustomYftName('kodiaqpz_hi.yft');

          const geoMap = new Map<string, ParsedYftPartGeometry>();
          geoMap.set('__full_custom_vehicle__', parsedVehicle.parts[0]);
          const newPartSpecs: VehiclePartSpec[] = parsedVehicle.parts.map((partGeo) => {
            geoMap.set(partGeo.id, partGeo);
            const matId =
              partGeo.shader === 'vehicle_vehglass.sps'
                ? 'mat_vehglass'
                : partGeo.shader === 'vehicle_tire.sps'
                  ? 'mat_tire_rubber'
                  : partGeo.shader === 'vehicle_carbon.sps'
                    ? 'mat_carbon_secondary'
                    : partGeo.shader === 'vehicle_lightsemissive.sps'
                      ? 'mat_lights_emissive'
                      : partGeo.category === 'wheel' ||
                          partGeo.shader === 'vehicle_mesh.sps' ||
                          (partGeo.shader === 'vehicle_badges.sps' && !partGeo.isLiveryPaint)
                        ? 'mat_rim_alloy'
                        : 'mat_paint_primary';
            return {
              id: partGeo.id,
              name: partGeo.name,
              boneName: partGeo.boneName,
              category: partGeo.category,
              materialId: matId,
              visible: true,
              locked: false,
              vertexCount: partGeo.vertexCount,
              triangleCount: partGeo.triangleCount,
              uvProjection: 'smart_livery',
              explodeVector: partGeo.explodeVector,
              positionOffset: [0, 0, 0],
              rotationOffset: [0, 0, 0],
              scaleMultiplier: [1, 1, 1],
            };
          });
          setCustomPartGeometries(geoMap);
          setParts(newPartSpecs);
          setSelectedPartId(newPartSpecs[0]?.id || 'chassis_shell');
          setGeometryRevision((r) => r + 1);
        }
      }
      const adaptedLayers = adaptLayersToVehicleUvLayout(spec.layers, targetUvAnalysis);
      clearCustomTexture();
      setLiveryPreset('custom_painted');
      setPhotoshopLayers(adaptedLayers);
      setMaterials((prev) => ({
        ...prev,
        mat_paint_primary: {
          ...prev.mat_paint_primary,
          baseColor: spec.baseCoatHex,
          secondaryColor: spec.secondaryCoatHex,
          pearlescentColor: spec.pearlescentHex,
          metalness: spec.metalness,
          roughness: spec.roughness,
        },
      }));
      setTextureRevision((r) => r + 1);
      pushEditorSnapshot(actionLabel, `Applied "${spec.liveryTitle}" (${adaptedLayers.length} UV layers)`, {
        layers: adaptedLayers,
        baseCoatHex: spec.baseCoatHex,
        secondaryCoatHex: spec.secondaryCoatHex,
        pearlescentHex: spec.pearlescentHex,
        metalness: spec.metalness,
        roughness: spec.roughness,
        textureTransform,
      });
      setLastAssistantFeedback(
        `Applied "${spec.liveryTitle}" · ${adaptedLayers.length} UV-calibrated layers active on 3D preview.`
      );
      setStatusMessage(`Applied AI Livery Variation: ${spec.liveryTitle}`);
    },
    [parts, activeCustomYftName, customPartGeometries.size, importedGlbFile,
      uvLayoutAnalysis, textureTransform, pushEditorSnapshot]
  );

  const handleRunAiGenerate = useCallback(
    async (promptOverride?: string) => {
      // Legacy unreliable livery generator remains permanently disabled in favor of Livery Studio V1.
      if (!isLegacyLiveryGeneratorEnabled()) return;
      const activePromptText = (promptOverride ?? aiPrompt).trim();
      if (!activePromptText) return;
      setAiLoading(true);
      const targetVehName = activeCustomYftName || activePreset.yftFile;

      const applyLocalFallback = async () => {
        const local = generateUvAwareLiveryVariations(activePromptText, targetVehName, uvLayoutAnalysis);
        setRetrievedReferences(local.retrievedReferences); setVariations(local.variations); setActiveVariationIndex(0);
        await applyLiveryVariationSpec(local.variations[0], `AI Generate: ${activePromptText}`);
      };

      try {
        const res = await studioFetch('/api/ai/livery', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: activePromptText,
            vehicleName: targetVehName,
            uvAnalysis: uvLayoutAnalysis,
          }),
        }, 'ai.livery');
        if (!res.ok) throw new Error('Livery generation failed.');
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.variations) && data.variations.length > 0) {
            setVariations(data.variations);
            setActiveVariationIndex(0);
            await applyLiveryVariationSpec(data.variations[0], `AI Generate: ${activePromptText}`);
          }
          if (Array.isArray(data.retrievedReferences)) {
            setRetrievedReferences(data.retrievedReferences);
          }
        }
      } catch (_err) {
        if (_err instanceof StudioCreditError) setStatusMessage(_err.message);
        else await applyLocalFallback();
      } finally {
        setAiLoading(false);
      }
    },
    [aiPrompt, activeCustomYftName, activePreset.yftFile, uvLayoutAnalysis, applyLiveryVariationSpec]
  );

  const handleSelectVariation = useCallback(
    (idx: number) => {
      const spec = variations[idx];
      if (!spec) return;
      setActiveVariationIndex(idx);
      applyLiveryVariationSpec(spec, `Select ${spec.variationLabel}`);
    },
    [variations, applyLiveryVariationSpec]
  );

  const handleRunReferenceAnalysis = useCallback(
    async (params: {
      title: string;
      photoNames: string[];
      hintText: string;
      dominantHexes: string[];
      imageDataUrls?: string[];
    }) => {
      // Legacy unreliable reference analyzer remains permanently disabled in favor of Livery Studio V1.
      if (!isLegacyLiveryGeneratorEnabled()) return;
      setAiLoading(true);
      try {
        const res = await studioFetch('/api/ai/reference-analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            referenceTitle: params.title,
            photoNames: params.photoNames,
            extractedHintText: params.hintText,
            dominantHexes: params.dominantHexes,
            imageDataUrls: params.imageDataUrls || [],
            uvAnalysis: uvLayoutAnalysis,
          }),
        }, 'ai.reference');
        if (res.ok) {
          const data = await res.json();
          if (data.analysis) {
            setReferenceAnalysis(data.analysis);
            setLastAssistantFeedback(
              `Analyzed ${params.photoNames.length} reference photo(s) · Overall Confidence ${data.analysis.overallConfidence}%`
            );
            setAiLoading(false);
            return;
          }
        }
      } catch (_err) {
        if (_err instanceof StudioCreditError) { setStatusMessage(_err.message); setAiLoading(false); return; }
        // Fallback to local deterministic reconstruction
      }

      const localAnalysis = analyzeAndReconstructReferencePhotos(
        params.title,
        params.photoNames,
        params.hintText,
        params.dominantHexes,
        uvLayoutAnalysis
      );
      setReferenceAnalysis(localAnalysis);
      setLastAssistantFeedback(
        `Analyzed ${params.photoNames.length} reference photo(s) · Overall Confidence ${localAnalysis.overallConfidence}%`
      );
      setAiLoading(false);
    },
    [uvLayoutAnalysis]
  );

  const handleApplyReferenceAnalysis = useCallback(
    (
      analysis: ReferencePhotoAnalysisResult,
      mode: 'faithful' | 'creative',
      manualOverrides?: {
        stripeVOffset?: number;
        stripeThickness?: number;
        callsignOverride?: string;
      }
    ) => {
      const baseSpec = mode === 'faithful' ? analysis.faithfulSpec : analysis.creativeSpec;
      const adjustedLayers = baseSpec.layers.map((l) => {
        const copy = { ...l };
        if (
          (copy.type === 'stripe' || copy.type === 'battenburg' || copy.type === 'gradient_fade') &&
          manualOverrides
        ) {
          if (manualOverrides.stripeVOffset !== undefined) {
            copy.v = Math.max(0.08, Math.min(0.92, copy.v + manualOverrides.stripeVOffset));
          }
          if (manualOverrides.stripeThickness !== undefined && copy.type === 'stripe') {
            copy.height = manualOverrides.stripeThickness;
          }
        }
        if (copy.type === 'text_decal' && manualOverrides?.callsignOverride) {
          copy.text = manualOverrides.callsignOverride;
        }
        return copy;
      });

      applyLiveryVariationSpec(
        {
          ...baseSpec,
          layers: adjustedLayers,
        },
        `Reference-to-Livery (${mode})`
      );
    },
    [applyLiveryVariationSpec]
  );

  const handleApplyLibraryEntry = useCallback(
    (entry: LiveryKnowledgeEntry) => {
      const spec: LiveryVariationSpec = {
        variationId: `lib_${entry.id}`,
        variationLabel: entry.title,
        styleBadge: entry.categoryLabel,
        liveryTitle: entry.title,
        rationale: entry.description,
        referencedEntryIds: [entry.id],
        baseCoatHex: entry.baseCoatHex,
        secondaryCoatHex: entry.secondaryCoatHex,
        pearlescentHex: entry.pearlescentHex,
        metalness: entry.metalness,
        roughness: entry.roughness,
        layers: entry.designLayers.map((l) => ({ ...l })),
      };
      applyLiveryVariationSpec(spec, `Library Apply: ${entry.title}`);
    },
    [applyLiveryVariationSpec]
  );

  const handleRunConversationalEdit = useCallback(
    async (cmdOverride?: string) => {
      // Legacy unreliable conversational livery editor remains permanently disabled in favor of Livery Studio V1.
      if (!isLegacyLiveryGeneratorEnabled()) return;
      const cmd = (cmdOverride ?? commandInput).trim();
      if (!cmd) return;

      const primaryMat = materials.mat_paint_primary || Object.values(materials)[0];
      const currentState = {
        layers: photoshopLayers.length > 0 ? photoshopLayers : variations[activeVariationIndex]?.layers || [],
        baseCoatHex: primaryMat.baseColor,
        secondaryCoatHex: primaryMat.secondaryColor,
        pearlescentHex: primaryMat.pearlescentColor,
        metalness: primaryMat.metalness,
        roughness: primaryMat.roughness,
        textureTransform,
      };

      const refSpec =
        referenceMode === 'faithful'
          ? referenceAnalysis?.faithfulSpec
          : referenceAnalysis?.creativeSpec;

      let result = executeConversationalEditCommand(cmd, currentState, refSpec);

      if (result.triggerGenerateThreeAlternatives) {
        await handleRunAiGenerate(aiPrompt);
        setLastAssistantFeedback(result.operationSummary);
        return;
      }

      // Intent routing above is local and free; a billable edit must finish on the server
      // before any editor state changes. Disabled billing retains the original local path.
      try {
        if ((await creditStatus()).enabled) {
          const response = await studioFetch('/api/ai/edit-command', { method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ command: cmd, currentState, referenceOrLibrarySpec: refSpec || null }) }, 'ai.edit');
          if (!response.ok) throw new Error('The edit command failed. No editor changes were applied.');
          result = await response.json() as typeof result;
        }
      } catch (error) { setStatusMessage(error instanceof Error ? error.message : 'Edit command failed.'); return; }

      if (result.triggerRepairMirroredUvs) {
        handleAutoAlignVehicleUvs();
      }

      clearCustomTexture();
      setLiveryPreset('custom_painted');
      setPhotoshopLayers(result.nextState.layers);
      setMaterials((prev) => ({
        ...prev,
        mat_paint_primary: {
          ...prev.mat_paint_primary,
          baseColor: result.nextState.baseCoatHex,
          secondaryColor: result.nextState.secondaryCoatHex,
          pearlescentColor: result.nextState.pearlescentHex,
          metalness: result.nextState.metalness,
          roughness: result.nextState.roughness,
        },
      }));
      setTextureTransform(result.nextState.textureTransform);
      setTextureRevision((r) => r + 1);

      pushEditorSnapshot(cmd, result.operationSummary, result.nextState);
      setLastAssistantFeedback(result.operationSummary);
      setStatusMessage(result.operationSummary);
    },
    [
      commandInput,
      materials,
      photoshopLayers,
      variations,
      activeVariationIndex,
      textureTransform,
      referenceMode,
      referenceAnalysis,
      aiPrompt,
      handleRunAiGenerate,
      handleAutoAlignVehicleUvs,
      pushEditorSnapshot,
    ]
  );

  const handleSimulateSampleYft = useCallback((sampleName: string) => {
    const buffer = createSampleUploadableYftBuffer(sampleName);
    const file = new File([buffer], `${sampleName}.yft`, {
      type: 'application/octet-stream',
    });
    handleUploadFiles([file]);
  }, []);

  const handleSelectPanelAndPart = useCallback(
    (panelId: VehiclePanelId | null) => {
      setSelectedPanel(panelId);
      if (!panelId) return;
      // Also select the corresponding 3D sub-mesh part if present
      const boneMatcher: Record<VehiclePanelId, RegExp> = {
        left_side: /door_dside|wing_lf|chassis_shell/i,
        right_side: /door_pside|wing_rf|chassis_shell/i,
        hood: /bonnet|hood/i,
        roof: /chassis_shell|roof/i,
        trunk: /boot|trunk|tailgate/i,
        bumper_front: /bumper_f|grille_f/i,
        bumper_rear: /bumper_r/i,
        other: /chassis/i,
      };
      const matchedPart = parts.find((p) => boneMatcher[panelId].test(p.boneName));
      if (matchedPart) {
        setSelectedPartId(matchedPart.id);
      }
      setStatusMessage(
        `Selected 3D Vehicle Panel: ${PANEL_TEMPLATE_COLORS[panelId].shortLabel} · Synchronized with 2D UV Map`
      );
    },
    [parts]
  );

  const handleDownloadSourceYft = useCallback(async () => {
    if (!originalYftBuffer || emergencyBusy || emergencyScanning || isImporting) return;
    const original = nativeUvSession?.originals.find(asset => asset.name === activeCustomYftName)?.buffer || originalYftBuffer;
    const name = activeCustomYftName || 'vehicle.yft';
    const entries = new Map([[name, new Uint8Array(original)]]);
    const tracker = emergencyOpTrackerRef.current, op = tracker.begin();
    setEmergencyBusy(true);
    try {
      await markNativeModelsForDownload(entries, op.controller.signal);
      if (!tracker.isCurrent(op)) return;
      const bytes = Uint8Array.from(entries.get(name)!);
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = name;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setStatusMessage(`Downloaded ${name} with the SKYTOOL export mark.`);
    } catch (error) {
      if (tracker.shouldReportError(op, error)) setStatusMessage(error instanceof Error ? error.message : 'Could not mark the source YFT.');
    } finally {
      if (tracker.isCurrent(op)) setEmergencyBusy(false);
      tracker.release(op);
    }
  }, [originalYftBuffer, activeCustomYftName, nativeUvSession, emergencyBusy, emergencyScanning, isImporting]);

  const advancedUvSources = React.useMemo(() => nativeUvSession?.originals || originalVehicleAssets.filter(asset => /\.yft$/i.test(asset.name)), [nativeUvSession, originalVehicleAssets]);
  const openAdvancedUv = () => {
    if (showAdvancedUv) {
      if (uvEditPreview?.size) { setStatusMessage('Save UV changes or cancel the draft before leaving Edit Template.'); return; }
      setShowAdvancedUv(false); return;
    }
    const geometry = [...customPartGeometries].filter(([id]) => id !== '__full_custom_vehicle__').map(([, part]) => part);
    const blockers = getNativeExportBlockers(parts, geometry, materials, textureTransform, rigState);
    if (blockers.length) { setStatusMessage(`Restore other model edits before Advanced UV Editing: ${blockers.join(' ')}`); return; }
    setShowAdvancedUv(true);
  };
  const installNativeUvPreview = async (models: OriginalVehicleAsset[], modelName: string, target: string | null, signal?: AbortSignal) => {
    const active = models.find(asset => asset.name === modelName); if (!active) throw new Error('Modified active model is missing.');
    const dictionaries = originalVehicleAssetsRef.current.filter(asset => /\.ytd$/i.test(asset.name));
    nativeUvApplyingRef.current = true;
    try {
      // Existing worker import rebuilds the real mesh and UV topology. Restore paint
      // state afterwards so model edits do not replace the creator's loaded artwork.
      await handleUploadSingleFile(new File([active.buffer], active.name), signal);
      setPreservedVehicleAssets([...models, ...dictionaries]);
      setYtdEntries(ytdEntries); setActiveLiveryEntryId(activeLiveryEntryId);
      setMaterials(materials); setRigState(rigState); setLiveryPreset(liveryPreset);
      if (modelName === activeCustomYftName) setSelectedPartId(selectedPartId);
      setPhotoshopLayers(photoshopLayers); setStamps(stamps); setSurfaceColorEdits(surfaceColorEdits);
      restoreLiveryTexture(customTextureBinding); setLiveryTextureTarget(target); setTextureTransform(textureTransform);
      textureContextRef.current.entries = ytdEntries;
      setTextureRevision(revision => revision + 1);
    } finally { nativeUvApplyingRef.current = false; }
  };
  const applyAdvancedUv = async (edits: NativeUvEdit[], modelName: string, signal: AbortSignal) => {
    const blockers = getNativeExportBlockers(parts, importedSurfaceParts, materials, textureTransform, rigState);
    if (blockers.length) throw new Error(`Restore other model changes before saving UVs: ${blockers.join(' ')}`);
    const current = originalVehicleAssetsRef.current;
    const result = await requestAdvancedUv(advancedUvSources, 'apply', edits, signal);
    signal.throwIfAborted();
    if (originalVehicleAssetsRef.current !== current) throw new Error('The vehicle changed while native UVs were being validated. Try again.');
    await installNativeUvPreview(result.assets!, modelName, edits.at(-1)!.targetTexture, signal);
    const warnings = result.report.models.flatMap((model: { uvDiagnostics?: Array<{ warnings: string[] }> }) => model.uvDiagnostics?.flatMap(item => item.warnings) || []);
    setNativeUvSession({ originals: advancedUvSources, edits, targets: result.report.paintTargets || [], warnings, report: result.report });
    setStatusMessage(`Applied ${edits.length} native UV edit(s). Model reopened and validated; export Ready-to-Paint to include modified YFT/YTD files.`);
  };
  const revertAdvancedUv = async () => {
    if (!nativeUvSession || !activeCustomYftName) return;
    try {
      await installNativeUvPreview(nativeUvSession.originals, activeCustomYftName, activeLiveryTextureTarget);
      setNativeUvSession(null); setStatusMessage('Restored original vehicle UVs and material assignments; livery artwork retained.');
    } catch (reason) { setStatusMessage(reason instanceof Error ? reason.message : 'Could not restore the original model.'); }
  };

  const handleEmergencyPick = useCallback((partId: string, additive: boolean) => {
    const ids = emergencyLights.filter(light => light.partIds?.includes(partId)).map(light => light.id);
    // A click targets the most precise binding; texture-wide rows remain explicit list choices.
    const sirens = ids.filter(id => emergencyLights.find(l => l.id === id)?.kind === 'siren');
    const precise = sirens.length ? sirens : ids.filter(id => emergencyLights.find(l => l.id === id)?.kind !== 'texture');
    const picked = precise.length ? precise : ids;
    if (!picked.length) { setEmergencyError('No verified light binding on this mesh. Select a detected entry or import its lighting configuration.'); return; }
    setEmergencyError(''); setSelectedPartId(partId);
    setEmergencySelected(previous => additive ? [...new Set([...previous, ...picked])] : picked);
  }, [emergencyLights]);
  const handleViewportElsPick = useCallback((bone: string) => {
    if (!emergencyInspection) return;
    setEmergencyError('');
    setViewportElsPick({ bone, assetFingerprint: emergencyInspection.assetFingerprint });
  }, [emergencyInspection]);
  const handleViewportElsPickHandled = useCallback((request: ElsExtraPickRequest) => {
    setViewportElsPick(previous => previous === request ? null : previous);
  }, []);
  const handleEmergencyApply = (color: string) => {
    const selected = emergencyLights.filter(light => emergencySelected.includes(light.id));
    if (!selected.length || selected.some(light => !light.editable || (light.shared && !emergencyShared))) return;
    setEmergencyEdits(previous => ({ ...previous, ...Object.fromEntries(selected.map(light => [light.id, color])) })); setEmergencyError('');
  };

  const assertCurrentVehicle = (current: typeof emergencySceneRef.current) => {
    const latest = emergencySceneRef.current;
    if (!isSameVehicleAssetSet(current, latest) || latest.model !== current.model || latest.visual !== current.visual
      || latest.geometry !== current.geometry || latest.nativeState !== current.nativeState || latest.draft !== current.draft || latest.importBusy) {
      throw new Error('The active vehicle changed during validation. Try again on the current vehicle.');
    }
  };

  const validateVehicleForApply = async () => {
    if (nativeUvSession || uvEditPreview?.size || liveryV1Preview) throw new Error('Finish and reimport the saved UV or livery changes before applying vehicle changes.');
    if (emergencyVisualBaselineRef.current?.assets === originalVehicleAssets && emergencyVisualBaselineRef.current.value !== emergencySceneRef.current.visual) {
      throw new Error('Save and reimport pending paint or material changes before applying a native vehicle update.');
    }
    const blockers = getNativeExportBlockers(parts, importedSurfaceParts, materials, textureTransform, rigState);
    if (blockers.length || await fingerprintVehicleGeometry(importedSurfaceParts) !== emergencyOriginalGeometryRef.current) {
      throw new Error('Restore the imported vehicle geometry before applying this change.');
    }
  };

  const prepareAppliedVehicle = async (before: typeof emergencySceneRef.current, after: VehicleAssetSet, signal: AbortSignal) => {
    const active = after.assets.find(asset => asset.name === before.model);
    if (!active) throw new Error('The update did not retain the active vehicle model.');
    const replacingModel = active !== before.assets.find(asset => asset.name === before.model);
    const changedDictionaries = after.assets.filter(asset => /\.ytd$/i.test(asset.name) && !before.assets.includes(asset));
    const options = { signal, onProgress: (message: string) => setStatusMessage(`Updating vehicle · ${message}`) };
    const model = replacingModel ? await importVehicleInWorker(active.name, active.buffer, options) : null;
    if (model && model.extractionMode !== 'RSC7_EXACT_GEOMETRY') throw new Error('The updated model did not reopen as exact native vehicle geometry.');
    const geometryFingerprint = model ? await fingerprintVehicleGeometry(model.parts) : null;
    const replacementEntries: YtdTextureEntry[] = [];
    for (const dictionary of changedDictionaries) {
      const archive = await importArchiveInWorker(dictionary.name, dictionary.buffer, options);
      if (!archive.isRsc7 || !archive.decompressedByteLength || !archive.textures.length) {
        throw new Error(`The updated texture dictionary could not reopen (${dictionary.name}).`);
      }
      replacementEntries.push(...nativeTextureEntries(dictionary.name, archive.textures));
    }
    if (model) replacementEntries.push(...nativeTextureEntries(active.name, model.extractedTextures));
    signal.throwIfAborted();
    assertCurrentVehicle(before);
    const sources = new Set(changedDictionaries.map(asset => asset.name.toLowerCase()));
    if (model) sources.add(active.name.toLowerCase());
    const oldEntries = textureContextRef.current.entries;
    const replacements = new Map(replacementEntries.map(entry => [
      `${entry.sourceFile.toLowerCase()}:${normalizeTextureTarget(entry.name)}`, entry,
    ]));
    const entries = oldEntries.flatMap(entry => {
      const name = entry.sourceFile.toLowerCase();
      if (!sources.has(name)) return [entry];
      const key = `${name}:${normalizeTextureTarget(entry.name)}`;
      const replacement = replacements.get(key);
      replacements.delete(key);
      return replacement ? [replacement] : [];
    }).concat([...replacements.values()]);

    return () => {
      if (model) {
        const geometries = new Map(model.parts.map(geometry => [geometry.id, geometry]));
        geometries.set('__full_custom_vehicle__', model.parts[0]);
        const nextParts = model.parts.map(importedPartSpec);
        const selected = nextParts.find(part => part.id === selectedPartId);
        setSelectedPartId(selected?.id || nextParts[0]?.id || 'Cube');
        setSelectedUvIslandId(null);
        setCustomPartGeometries(geometries);
        setParts(nextParts);
        setLastImportedSummary(model.summary);
        setUvLayoutAnalysis(model.uvLayoutAnalysis || null);
        setOriginalYftBuffer(active.buffer);
        setSceneHistory(createEmptySceneHistory(25));
        setLastMeshOp(null);
        setGeometryRevision(value => value + 1);
        emergencyOriginalGeometryRef.current = geometryFingerprint!;
      }
      if (sources.size) {
        const boundImage = customTextureBinding?.image.src;
        if (boundImage && oldEntries.some(entry => sources.has(entry.sourceFile.toLowerCase()) && entry.dataUrl === boundImage)
          && !entries.some(entry => entry.dataUrl === boundImage)) clearCustomTexture();
        textureContextRef.current = {
          ...textureContextRef.current, entries, ...(model ? { analysis: model.uvLayoutAnalysis || null } : {}),
        };
        setYtdEntries(entries);
        setActiveLiveryEntryId(value => entries.some(entry => entry.id === value) ? value : null);
        setOriginalYtdBuffer(after.assets.find(asset => /\.ytd$/i.test(asset.name))?.buffer || null);
        setTextureRevision(value => value + 1);
      }
      resumeAppliedLightPlayback.current = after;
      setPreservedVehicleAssets(after.assets);
      setEmergencyMetaAssets(after.meta);
      updatePlatePreview(null);
    };
  };

  const runVehicleChange = async (prepare: (current: typeof emergencySceneRef.current, signal: AbortSignal) => Promise<void>) => {
    if (vehicleChangeInFlight.current || emergencyBusy || emergencyScanning || isImporting) throw new Error('Wait for the current vehicle operation to finish.');
    const current = emergencySceneRef.current;
    if (!current.model) throw new Error('Import a native vehicle first.');
    const progress = new AbortController();
    vehicleChangeInFlight.current = progress;
    setEmergencyBusy(true);
    setEmergencyError('');
    try {
      await validateVehicleForApply();
      assertCurrentVehicle(current);
      await prepare(current, progress.signal);
    } finally {
      vehicleChangeInFlight.current = null;
      setEmergencyBusy(false);
    }
  };

  const applyVehicleUpdate = async (label: string, produce: (current: typeof emergencySceneRef.current, signal: AbortSignal) => Promise<Uint8Array>, sirens?: number[]) => {
    await runVehicleChange(async (current, signal) => {
      setStatusMessage(`Applying ${label.toLowerCase()} to the vehicle…`);
      const after = mergeAppliedVehiclePatch(current, await produce(current, signal));
      if (!isSameVehicleAssetSet(current, after)) {
        const commit = await prepareAppliedVehicle(current, after, signal);
        commit();
        const before = { assets: current.assets, meta: current.meta };
        setAppliedVehicleHistory(previous => [...previous.slice(-7), { label, before, after, previousSirens: recentlyConvertedSirens }]);
        if (sirens) setRecentlyConvertedSirens(sirens);
      } else {
        assertCurrentVehicle(current);
      }
      setStatusMessage(`Applied ${label.toLowerCase()}. Export the vehicle when ready.`);
    });
  };

  const handleApplyPlates = async (mounts: PlateMount[]) => {
    if (hasLightDraft) throw new Error('Apply or reset the changes in Lights before installing the plates.');
    const model = plateModel;
    if (!model) throw new Error('Import the original vehicle YFT first.');
    await applyVehicleUpdate('license plates', (current, signal) => applyLicensePlates(model, [...current.assets, ...current.meta], mounts, signal));
  };

  const handleUndoVehicleChange = async () => {
    if (!lastAppliedVehicleChange || !canUndoVehicleChange) return;
    try {
      if (platePreview || hasLightDraft) throw new Error('Apply or cancel the current preview before undoing an applied change.');
      await runVehicleChange(async (current, signal) => {
        const commit = await prepareAppliedVehicle(current, lastAppliedVehicleChange.before, signal);
        commit();
        setAppliedVehicleHistory(previous => previous.slice(0, -1));
        setRecentlyConvertedSirens(lastAppliedVehicleChange.previousSirens);
        setPlateToolOpen(false);
        setStatusMessage(`Undid ${lastAppliedVehicleChange.label.toLowerCase()}.`);
      });
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : 'Could not undo the applied vehicle change.');
    }
  };
  const handleEmergencyControls = (controls: EmergencyControls) => {
    if (emergencyBusy || emergencyScanning || isImporting) return;
    try {
      assertEmergencyControlBindings(controls, emergencyLights, emergencyShared);
      setEmergencyControls(controls); setEmergencyError('');
    } catch (reason) { setEmergencyError(reason instanceof Error ? reason.message : 'Unsupported light controls.'); }
  };
  const downloadEmergencyFile = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob), link = document.createElement('a'); link.href = url; link.download = filename; link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 60000);
  };
  const handleSaveEmergencyConfiguration = () => {
    if (!emergencyInspection) return;
    const saved: EmergencySavedConfiguration = { kind: 'skytool-emergency-lights', version: 1, assetFingerprint: emergencyInspection.assetFingerprint,
      colors: Object.entries(emergencyEdits).map(([id, color]) => ({ id, color })), controls: emergencyControls, matchShade: emergencyMatchShade,
      preview: { mode: emergencyPlaybackMode, strength: emergencyPlaybackStrength } };
    downloadEmergencyFile(new Blob([JSON.stringify(saved, null, 2)], { type: 'application/json' }), 'skytool-emergency-lights.json');
    setStatusMessage('Saved lighting configuration for these exact original assets.');
  };
  const handleLoadEmergencyConfiguration = async (file: File) => {
    if (!emergencyInspection || emergencyBusy || emergencyScanning || isImporting) return;
    const inspection = emergencyInspection, scene = emergencySceneRef.current;
    try {
      if (file.size > 256 * 1024) throw new Error('Lighting configuration exceeds 256 KiB.');
      const saved = readEmergencyConfiguration(await file.text(), inspection);
      const latest = emergencySceneRef.current;
      if (latest.assets !== scene.assets || latest.meta !== scene.meta || latest.model !== scene.model || latest.inspection !== inspection || latest.importBusy) throw new Error('Original assets changed while loading the lighting configuration.');
      setEmergencyPlaybackEnabled(false); setEmergencyControls(saved.controls); setEmergencyEdits(Object.fromEntries(saved.colors.map(edit => [edit.id, edit.color])));
      setEmergencyMatchShade(saved.matchShade); setEmergencyPlaybackMode(saved.preview.mode); setEmergencyPlaybackStrength(saved.preview.strength);
      setEmergencyShared(false); setEmergencyError(''); setStatusMessage('Loaded lighting configuration. Review shared users before exporting.');
    } catch (reason) { setEmergencyError(reason instanceof Error ? reason.message : 'Invalid lighting configuration.'); }
  };
  const handleApplyLightChanges = async () => {
    const inspection = emergencyInspection;
    if (!inspection || !hasLightDraft) return;
    try {
      await applyVehicleUpdate('light changes', async (current, signal) => {
        const blob = await exportEmergencyLights([...current.assets, ...current.meta], current.model!,
          Object.entries(emergencyEdits).map(([id, color]) => ({ id, color })), inspection, emergencyShared,
          signal, emergencyMatchShade, emergencyControls);
        return new Uint8Array(await blob.arrayBuffer());
      });
      setEmergencyEdits({});
      setEmergencyControls(EMPTY_EMERGENCY_CONTROLS);
    } catch (error) {
      setEmergencyError(error instanceof Error ? error.message : 'Could not apply the light changes.');
    }
  };

  const handleExportFullVehicle = async () => {
    if (!activeCustomYftName || emergencyBusy || emergencyScanning || isImporting || vehicleChangeInFlight.current) return;
    const current = emergencySceneRef.current;
    const tracker = emergencyOpTrackerRef.current;
    const op = tracker.begin();
    setEmergencyBusy(true); setEmergencyError('');
    try {
      if (nativeUvSession || uvEditPreview?.size) throw new Error('Save native UV changes through Ready-to-Paint before exporting the full vehicle.');
      if (hasLightDraft || platePreview || liveryV1Preview) throw new Error('Apply or cancel the current preview before exporting the vehicle.');
      if (emergencyVisualBaselineRef.current?.assets === current.assets && emergencyVisualBaselineRef.current.value !== current.visual) {
        throw new Error('Save and reimport pending paint or material changes before exporting the full vehicle.');
      }
      const blockers = getNativeExportBlockers(parts, importedSurfaceParts, materials, textureTransform, rigState);
      if (blockers.length) throw new Error(`Restore unsupported model changes before exporting: ${blockers.join(' ')}`);
      if (emergencyOriginalGeometryRef.current && await fingerprintVehicleGeometry(importedSurfaceParts) !== emergencyOriginalGeometryRef.current) {
        throw new Error('The displayed geometry/UVs differ from the imported vehicle. Reimport the saved native model before exporting.');
      }
      setStatusMessage('Validating and packaging complete FiveM vehicle (YFT + YTD + META + fxmanifest.lua)…');
      const result = await exportFullVehicleResource(
        [...current.assets, ...current.meta],
        activeCustomYftName,
        [],
        emergencyInspection,
        false,
        op.controller.signal
      );
      op.controller.signal.throwIfAborted();
      if (!tracker.isCurrent(op)) return;
      const latest = emergencySceneRef.current;
      if (latest.assets !== current.assets || latest.meta !== current.meta || latest.model !== current.model || latest.visual !== current.visual || latest.geometry !== current.geometry || latest.nativeState !== current.nativeState || latest.draft !== current.draft || latest.importBusy) {
        throw new Error('The scene changed during validation. Export the current vehicle again.');
      }
      downloadEmergencyFile(result.blob, result.filename);
      const yftCount = current.assets.filter(a => /\.yft$/i.test(a.name)).length;
      const ytdCount = current.assets.filter(a => /\.ytd$/i.test(a.name)).length;
      const metaCount = current.meta.length;
      setEmergencyError('');
      setStatusMessage(`Exported ${result.filename} (${yftCount} YFT, ${ytdCount} YTD, ${metaCount} META + fxmanifest.lua). FiveM runtime verification remains separate.`);
    } catch (error) {
      if (tracker.shouldReportError(op, error)) {
        const message = error instanceof Error ? error.message : 'Full vehicle export failed.';
        setEmergencyError(message);
        setStatusMessage(`Full vehicle export failed: ${message}`);
      }
    } finally {
      if (tracker.isCurrent(op)) setEmergencyBusy(false);
      tracker.release(op);
    }
  };

  const handleConvertElsToNonEls = async (options: ElsConversionRequestOptions) => {
    if (!emergencyInspection) return;
    try {
      if (hasLightDraft) throw new Error('Apply or reset the changes in Lights before converting these extras.');
      await applyVehicleUpdate('Non-ELS conversion', async (current, signal) => {
        const result = await convertElsToNonEls([...current.assets, ...current.meta], current.model!,
          { ...options, fivemResourceLayout: false }, signal);
        return result.bytes;
      }, options.mappings.map(mapping => mapping.targetSiren));
    } catch (error) {
      setEmergencyError(error instanceof Error ? error.message : 'ELS to Non-ELS conversion failed.');
    }
  };

  useEffect(() => {
    let active = true;
    fetch('/api/demo/non-els-showcase')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.available) setNonElsShowcase(data);
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  const handleLoadNonElsShowcase = useCallback(async () => {
    if (!nonElsShowcase?.available || !nonElsShowcase.files?.length || isImporting || emergencyBusy) return;
    const tracker = emergencyOpTrackerRef.current;
    const op = tracker.begin();
    setEmergencyBusy(true);
    setEmergencyError('');
    try {
      setStatusMessage('Loading converted Non-ELS Mercedes (YFT + YTD + META)…');
      const fetchedFiles: File[] = [];
      for (const name of nonElsShowcase.files) {
        const res = await fetch(`/api/demo/non-els-showcase/${encodeURIComponent(name)}`, { signal: op.controller.signal });
        if (!res.ok) throw new Error(`Could not load showcase file ${name}`);
        const blob = await res.blob();
        fetchedFiles.push(new File([blob], name, { type: blob.type || 'application/octet-stream' }));
      }
      if (!tracker.isCurrent(op)) return;
      setEmergencyBusy(false);
      setEmergencyError('');
      tracker.release(op);
      await handleUploadFiles(fetchedFiles);
      setStatusMessage('Loaded converted Danish police Mercedes E Klasse (Non-ELS: siren1..siren6 + extra_5 preserved). Click "Turn lights on" to showcase!');
    } catch (error) {
      if (tracker.isCurrent(op)) setEmergencyBusy(false);
      if (tracker.shouldReportError(op, error)) setEmergencyError(error instanceof Error ? error.message : 'Failed to load Non-ELS showcase.');
      tracker.release(op);
    }
  }, [nonElsShowcase, isImporting, emergencyBusy, handleUploadFiles]);

  const handleDownloadNonElsShowcaseZip = useCallback(async () => {
    if (!nonElsShowcase?.available || !nonElsShowcase.files?.length || isImporting || emergencyBusy) return;
    const tracker = emergencyOpTrackerRef.current;
    const op = tracker.begin();
    setEmergencyBusy(true);
    setEmergencyError('');
    try {
      setStatusMessage('Building verified FiveM Non-ELS ZIP (mercedespoliti)…');
      const allNames = [...nonElsShowcase.files, ...(nonElsShowcase.extraFiles || [])];
      const entries: Record<string, Uint8Array> = {};
      for (const name of allNames) {
        const res = await fetch(`/api/demo/non-els-showcase/${encodeURIComponent(name)}`, { cache: 'no-store', signal: op.controller.signal });
        if (!res.ok) throw new Error(`Failed to fetch showcase asset ${name} (HTTP ${res.status}).`);
        const bytes = new Uint8Array(await res.arrayBuffer());
        if (/\.(yft|ytd)$/i.test(name)) {
          if (bytes.length < 16 || bytes[0] !== 0x52 || bytes[1] !== 0x53 || bytes[2] !== 0x43 || bytes[3] !== 0x37) {
            throw new Error(`Invalid native RSC7 payload for ${name}.`);
          }
          entries[`mercedespoliti/stream/${name}`] = bytes;
        } else {
          entries[`mercedespoliti/${name}`] = bytes;
        }
      }
      const models = new Map(allNames.filter(name => /\.yft$/i.test(name)).map(name => [name, entries[`mercedespoliti/stream/${name}`]]));
      await markNativeModelsForDownload(models, op.controller.signal);
      if (!tracker.isCurrent(op)) return;
      for (const [name, bytes] of models) entries[`mercedespoliti/stream/${name}`] = bytes;
      const fxmanifest = `fx_version 'cerulean'\ngame 'gta5'\n\nfiles {\n  'vehicles.meta',\n  'carvariations.meta',\n  'carcols.meta',\n}\n\ndata_file 'VEHICLE_METADATA_FILE' 'vehicles.meta'\ndata_file 'CARCOLS_FILE' 'carcols.meta'\ndata_file 'VEHICLE_VARIATION_FILE' 'carvariations.meta'\n`;
      entries['mercedespoliti/fxmanifest.lua'] = strToU8(fxmanifest);
      const packed = zipSync(entries, { level: 0 });
      if (packed.length < 22 || packed[0] !== 0x50 || packed[1] !== 0x4b || packed[2] !== 0x03 || packed[3] !== 0x04) {
        throw new Error('ZIP packing verification failed.');
      }
      const blob = new Blob([packed as Uint8Array<ArrayBuffer>], { type: 'application/zip' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'mercedespoliti_non_els.zip';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
      setEmergencyError('');
      setStatusMessage('Downloaded verified FiveM Non-ELS resource: mercedespoliti_non_els.zip (stream + meta + fxmanifest.lua)');
    } catch (error) {
      if (tracker.shouldReportError(op, error)) setEmergencyError(error instanceof Error ? error.message : 'Failed to build Non-ELS ZIP.');
    } finally {
      if (tracker.isCurrent(op)) setEmergencyBusy(false);
      tracker.release(op);
    }
  }, [nonElsShowcase, isImporting, emergencyBusy]);

  const showcaseAutoLoadedRef = useRef(false);
  useEffect(() => {
    if (showcaseAutoLoadedRef.current || !nonElsShowcase?.available) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('showcase') === 'non-els') {
      showcaseAutoLoadedRef.current = true;
      setStudioWorkspace('lights');
      void handleLoadNonElsShowcase();
    }
  }, [nonElsShowcase, handleLoadNonElsShowcase]);

  const handleExportReadyToPaint = async (options: ReadyToPaintOptions, signal: AbortSignal) => {
    if (vehicleChangeInFlight.current || hasLightDraft || platePreview || liveryV1Preview) {
      throw new Error('Apply or cancel the current preview before exporting the vehicle.');
    }
    if (Object.keys(emergencyEdits).length || emergencyControls.edits.length || emergencyControls.bpm !== undefined) throw new Error('Use "Export Full FiveM Vehicle ZIP" to include Emergency Light / Non-ELS changes, or reset light drafts before Ready-to-Paint export.');
    if (showAdvancedUv && uvEditPreview?.size) throw new Error('Save UV changes or cancel the draft before exporting the vehicle.');
    if (!activeCustomYftName || !uvLayoutAnalysis) throw new Error('Import a native vehicle first.');
    const geometries = [...customPartGeometries].filter(([id]) => id !== '__full_custom_vehicle__').map(([, geometry]) => geometry);
    const blockers = getNativeExportBlockers(parts, geometries, materials, textureTransform, rigState);
    if (blockers.length) throw new Error(`${MODE_B_LIMITATION} ${blockers.join(' ')}`);
    const modelName = activeCustomYftName;
    const geometryFingerprint = await fingerprintVehicleGeometry(geometries);
    const assets = nativeUvSession ? [...nativeUvSession.originals, ...originalVehicleAssetsRef.current.filter(asset => /\.ytd$/i.test(asset.name))] : originalVehicleAssetsRef.current;
    const result = await requestReadyToPaintZip({
      request: { version: 1, mode: nativeUvSession ? 'advanced_uv' : 'preserve', nativeUvEdits: nativeUvSession?.edits, activeModel: modelName, geometryFingerprint,
        models: assets.filter((asset) => /\.yft$/i.test(asset.name)).map((asset) => asset.name),
        dictionaries: assets.filter((asset) => /\.ytd$/i.test(asset.name)).map((asset) => asset.name),
        templateBackground: options.background, templateResolution: options.resolution, allowNewDictionary: options.allowNewDictionary,
        surfaceColors: Object.fromEntries(Object.entries(surfaceColorEdits).filter(([name]) => options.targets.includes(name))) },
      targets: options.targets, assets, entries: ytdEntries, activeTarget: activeLiveryTextureTarget, binding: customTextureBinding,
      paint: materials.mat_paint_primary || Object.values(materials)[0], liveryPreset, stamps, layers: photoshopLayers,
      decalTargets: options.targets.filter(target => hasDecalTextureUser(importedSurfaceParts, target)
        || nativeUvSession?.targets.some(item => item.preserveSourceAlpha && normalizeTextureTarget(item.textureName) === normalizeTextureTarget(target))),
      transform: textureTransform, analysis: uvLayoutAnalysis, signal,
    });
    signal.throwIfAborted();
    if (textureContextRef.current.modelName !== modelName) throw new Error('The active vehicle changed during export. Export the new scene again.');
    const url = URL.createObjectURL(result.blob), link = document.createElement('a');
    link.href = url; link.download = result.filename; link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 60000);
    setStatusMessage(`Exported ${result.filename} · SKYTOOL-marked YFT, native YTD, PNG templates and validation report.`);
  };

  const fiveMExportReadiness = React.useMemo(
    () =>
      evaluateFiveMExportReadiness({
        hasOriginalYftBinary: Boolean(originalYftBuffer),
        hasOriginalYtdBinary: Boolean(originalYtdBuffer),
        textureWidth: liveryCanvas?.width || 2048,
        textureHeight: liveryCanvas?.height || 2048,
        uvAnalysis: uvLayoutAnalysis,
      }),
    [originalYftBuffer, originalYtdBuffer, liveryCanvas, uvLayoutAnalysis, textureRevision]
  );

  const projectLive = useRef({ parts, materials, customPartGeometries, originalVehicleAssets, textureRevision, isImporting, uvEditPreview });
  projectLive.current = { parts, materials, customPartGeometries, originalVehicleAssets, textureRevision, isImporting, uvEditPreview };
  const projectSnapshot = () => ({
    activeCustomYftName, parts, materials, rigState, ytdEntries, selectedPartId, activeMaterialId, modifiers, customPartGeometries, liveryPreset, activeLiveryEntryId, liveryTextureTargetOverride, stamps, photoshopLayers, textureTransform, uvLayoutAnalysis, importedGlbFile, lastImportedSummary, originalVehicleAssets, emergencyMetaAssets, emergencySelected, emergencyEdits, emergencyControls, emergencyMatchShade, emergencyPlaybackEnabled, emergencyPlaybackMode, emergencyPlaybackStrength, nativeUvSession, surfaceColorEdits, originalYftBuffer, originalYtdBuffer, historyStack, historyIndex, photoSettings, cameraPreset, shadingMode, studioEnvironment, showWheels, showOverlays, xRayMode, showUvSeamGrid, showCollisionWireframe, showSkeletonBones, snapEnabled, customTextureBinding,
  });
  const saveAccountProject = async () => {
    if (isImporting || photoBusy || emergencyBusy || nativeUvApplyingRef.current || uvEditPreview) throw new Error('Finish the current operation and save or cancel UV drafts before saving a project.');
    return encodeStudioProject(projectSnapshot());
  };
  const loadAccountProject = async (bytes: Uint8Array, signal?: AbortSignal) => {
    if (isImporting || photoBusy || emergencyBusy || nativeUvApplyingRef.current || uvEditPreview) throw new Error('Finish the current operation and save or cancel UV drafts before opening a project.');
    const starting = projectLive.current;
    signal?.throwIfAborted();
    const decoded = await decodeStudioProject(bytes);
    signal?.throwIfAborted();
    if (Object.keys(starting).some(key => starting[key as keyof typeof starting] !== projectLive.current[key as keyof typeof starting])) throw new Error('The scene changed while opening this project. Try again when editing has finished.');
    const expected = Object.keys(projectSnapshot());
    if (expected.some(key => !Object.hasOwn(decoded, key)) || Object.keys(decoded).length !== expected.length || !Array.isArray(decoded.parts) || !decoded.parts.length || !(decoded.customPartGeometries instanceof Map) || !Array.isArray(decoded.originalVehicleAssets) || !Array.isArray(decoded.ytdEntries)) throw new Error('Project does not contain a complete supported editor snapshot.');
    const saved = decoded as ReturnType<typeof projectSnapshot>;
    for (const geometry of saved.customPartGeometries.values()) {
      if (!(geometry.positions instanceof Float32Array) || !(geometry.uvs instanceof Float32Array) || !(geometry.normals instanceof Float32Array) || geometry.positions.length % 3 || geometry.normals.length !== geometry.positions.length || (geometry.indices && !(geometry.indices instanceof Uint32Array))) throw new Error('Invalid saved geometry.');
    }
    for (const asset of [...saved.originalVehicleAssets, ...saved.emergencyMetaAssets]) if (typeof asset.name !== 'string' || !(asset.buffer instanceof ArrayBuffer)) throw new Error('Invalid original vehicle asset.');
    // Commit only after the entire archive and all images have decoded successfully.
    clearCustomTexture();
    originalVehicleAssetsRef.current = saved.originalVehicleAssets;
    setActiveCustomYftName(saved.activeCustomYftName);
    setParts(saved.parts);
    setMaterials(saved.materials);
    setRigState(saved.rigState);
    setYtdEntries(saved.ytdEntries);
    setSelectedPartId(saved.selectedPartId);
    setActiveMaterialId(saved.activeMaterialId);
    setModifiers(saved.modifiers);
    setCustomPartGeometries(saved.customPartGeometries);
    setLiveryPreset(saved.liveryPreset);
    setActiveLiveryEntryId(saved.activeLiveryEntryId);
    setLiveryTextureTargetOverride(saved.liveryTextureTargetOverride);
    setStamps(saved.stamps);
    setPhotoshopLayers(saved.photoshopLayers);
    setTextureTransform(saved.textureTransform);
    setUvLayoutAnalysis(saved.uvLayoutAnalysis);
    setImportedGlbFile(saved.importedGlbFile);
    setLastImportedSummary(saved.lastImportedSummary);
    setOriginalVehicleAssets(saved.originalVehicleAssets);
    setEmergencyMetaAssets(saved.emergencyMetaAssets);
    setEmergencySelected(saved.emergencySelected);
    setEmergencyEdits(saved.emergencyEdits);
    setEmergencyControls(saved.emergencyControls);
    setEmergencyMatchShade(saved.emergencyMatchShade);
    setEmergencyPlaybackEnabled(saved.emergencyPlaybackEnabled);
    setEmergencyPlaybackMode(saved.emergencyPlaybackMode);
    setEmergencyPlaybackStrength(saved.emergencyPlaybackStrength);
    setNativeUvSession(saved.nativeUvSession);
    setSurfaceColorEdits(saved.surfaceColorEdits);
    setOriginalYftBuffer(saved.originalYftBuffer);
    setOriginalYtdBuffer(saved.originalYtdBuffer);
    setHistoryStack(saved.historyStack);
    setHistoryIndex(saved.historyIndex);
    setPhotoSettings(saved.photoSettings);
    setCameraPreset(saved.cameraPreset);
    setShadingMode(saved.shadingMode);
    setStudioEnvironment(saved.studioEnvironment);
    setShowWheels(saved.showWheels);
    setShowOverlays(saved.showOverlays);
    setXRayMode(saved.xRayMode);
    setShowUvSeamGrid(saved.showUvSeamGrid);
    setShowCollisionWireframe(saved.showCollisionWireframe);
    setShowSkeletonBones(saved.showSkeletonBones);
    setSnapEnabled(saved.snapEnabled);
    restoreLiveryTexture(saved.customTextureBinding);
    setUvEditPreview(null); setUvEditSelection(null); setUvEditHit(null); setShowAdvancedUv(false);
    setEmergencyInspection(null); setEmergencyError(''); setEmergencyScanRevision(value => value + 1);
    setGeometryRevision(value => value + 1); setTextureRevision(value => value + 1);
    setStudioWorkspace('model'); setStatusMessage('Account project restored.');
  };


  return (
    <div className="w-screen h-screen bg-[#181818] text-[#E5E5E5] flex flex-col overflow-hidden select-none font-sans">
      {/* ===================================================================== */}
      {/* 1. BLENDER 4.X TOP SYSTEM & WORKSPACE MENU BAR (#181818)              */}
      {/* ===================================================================== */}
      <header data-testid="studio-header" className="h-11 px-2 bg-[#202020] border-b border-[#111] flex items-center gap-2 z-40 shrink-0 text-[11px]">
        <div className="flex items-center gap-1 shrink-0">
          <button type="button" aria-label="Skytool menu" title="Skytool vehicle studio" onClick={() => setFileMenuOpen(value => !value)} className="flex items-center gap-2 px-1.5 py-1 text-white font-semibold">
            <img src="/skytool.svg" alt="" className="w-5 h-5" /><span className="hidden lg:inline tracking-wide">Skytool</span>
          </button>
          {/* File Dropdown Menu */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setFileMenuOpen((v) => !v)}
              className={`px-2 py-0.5 rounded transition-colors ${
                fileMenuOpen ? 'bg-[#4772B3] text-white' : 'text-[#CCCCCC] hover:bg-[#2E2E2E]'
              }`}
            >
              File
            </button>
            {fileMenuOpen && (
              <div className="absolute left-0 top-6 w-56 bg-[#282828] border border-[#444444] rounded shadow-2xl py-1 z-50 text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    handleResetToDefaultCubeScene();
                    setFileMenuOpen(false);
                  }}
                  className="w-full px-3 py-1.5 text-left text-[#E5E5E5] hover:bg-[#4772B3] flex items-center justify-between"
                >
                  <span>New Scene (Default Cube)</span>
                  <span className="text-[9px] text-[#999999]">Ctrl+N</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    topBarFileInputRef.current?.click();
                    setFileMenuOpen(false);
                  }}
                  className="w-full px-3 py-1.5 text-left text-[#E5E5E5] hover:bg-[#4772B3] flex items-center justify-between"
                >
                  <span>Import .YFT / .YTD / .OBJ / .GLB...</span>
                  <Upload className="w-3 h-3" />
                </button>
                <div className="my-1 border-t border-[#383838]" />
                <button
                  type="button"
                  onClick={() => {
                    handleTriggerExport('yft_xml');
                    setFileMenuOpen(false);
                  }}
                  className="w-full px-3 py-1.5 text-left text-[#E5E5E5] hover:bg-[#4772B3] flex items-center justify-between"
                >
                  <span>Export CodeWalker (.yft.xml)</span>
                  <Download className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleTriggerExport('glb');
                    setFileMenuOpen(false);
                  }}
                  className="w-full px-3 py-1.5 text-left text-[#E5E5E5] hover:bg-[#4772B3] flex items-center justify-between"
                >
                  <span>Export Binary glTF (.glb)</span>
                  <Download className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleTriggerExport('obj');
                    setFileMenuOpen(false);
                  }}
                  className="w-full px-3 py-1.5 text-left text-[#E5E5E5] hover:bg-[#4772B3] flex items-center justify-between"
                >
                  <span>Export Wavefront (.obj)</span>
                  <Download className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleTriggerExport('ytd_png');
                    setFileMenuOpen(false);
                  }}
                  className="w-full px-3 py-1.5 text-left text-[#E5E5E5] hover:bg-[#4772B3] flex items-center justify-between"
                >
                  <span>Save Livery Texture (.png)</span>
                  <Download className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>

        </div>
        <StudioWorkspaceNavigation active={studioWorkspace} onSelect={handleSelectStudioWorkspace} locked={photoBusy || isImporting} />
        <button type="button" aria-label="Toggle Scene Outliner and Properties" aria-pressed={!isRightDockCollapsed} onClick={() => setIsRightDockCollapsed(value => !value)} title="Scene Outliner and Properties" className="p-1.5 text-[#AAA] hover:text-white hover:bg-[#303030] rounded"><Sliders size={14} /></button>
        <StudioAccountArea onSaveProject={saveAccountProject} onLoadProject={loadAccountProject} projectName={activeCustomYftName || 'Skytool Scene (Cube)'} onImport={() => topBarFileInputRef.current?.click()} importLocked={isImporting || photoBusy} dockVisible={!isRightDockCollapsed} onToggleDock={() => setIsRightDockCollapsed(value => !value)} />
          <input
            ref={topBarFileInputRef}
            type="file"
            multiple
            data-testid="topbar-yft-upload-input"
            accept=".yft,.ydr,.xml,.ytd,.dds,.obj,.glb,.gltf,.png,.jpg,.jpeg,.webp,.meta"
            className="hidden"
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                handleUploadFiles(e.target.files);
              }
              e.target.value = '';
            }}
          />
      </header>

      {/* ===================================================================== */}
      {/* 2. BLENDER 3D VIEWPORT HEADER BAR (#282828 / #303030)                 */}
      {/* ===================================================================== */}
      <div style={{ display: showPhotoshooting ? 'none' : undefined }} className="h-8 px-2 bg-[#2D2D2D] border-b border-[#181818] flex items-center justify-between gap-2 z-30 shrink-0 text-[11px]">
        {/* Left: Interaction Mode Dropdown + View / Select / Add / Object Menus */}
        <div className="flex items-center gap-1.5">
          {/* Interaction Mode Dropdown matching Blender 4.x */}
          <select
            aria-label="Interaction Mode"
            style={{ display: studioWorkspace === 'model' || studioWorkspace === 'livery' ? undefined : 'none' }}
            value={interactionMode}
            onChange={(e) => setInteractionMode(e.target.value as BlenderInteractionMode)}
            className="bg-[#222222] hover:bg-[#383838] border border-[#444444] rounded px-2 py-0.5 text-[11px] text-white font-medium focus:outline-none focus:border-[#4772B3] cursor-pointer"
          >
            <option value="OBJECT">Object Mode</option>
            <option value="EDIT">Edit Mode</option>
            <option value="SCULPT">Sculpt Mode</option>
            <option value="VERTEX_PAINT">Vertex Paint</option>
            <option value="WEIGHT_PAINT">Weight Paint</option>
            <option value="UV_PAINT">Texture Paint</option>
          </select>

          {(studioWorkspace === 'model' || studioWorkspace === 'livery') && (
            <button type="button" aria-pressed={showPlateTool} title="Slovak license plates"
              className={`rounded px-2 py-0.5 text-[10px] ${showPlateTool ? 'bg-[#4772B3] text-white' : 'bg-[#222] text-[#ccc] hover:bg-[#383838]'}`}
              onClick={() => setPlateToolOpen(open => !open)}>EČV / ŠPZ</button>
          )}
          {isStudioWorkspaceAvailable('livery') && studioWorkspace === 'livery' && <>
            <button type="button" aria-pressed={showAiStudioPanel} aria-label="Toggle livery tools" onClick={() => setShowAiStudioPanel(value => !value)} className={`rounded px-2 py-0.5 text-[10px] ${showAiStudioPanel ? 'bg-[#4772B3]/40 text-white' : 'text-[#AAA]'}`}>Livery tools</button>
            <button type="button" aria-label="Split 3D and UV view" aria-pressed={liveryUvSplit} onClick={() => setLiveryUvSplit(value => !value)} className={`rounded px-2 py-0.5 text-[10px] ${liveryUvSplit ? 'bg-[#4772B3]/40 text-white' : 'text-[#AAA]'}`}>Split UV</button>
          </>}

          {/* View / Select / Add / Object Interactive Blender Header Menus */}
          <div className="hidden sm:flex items-center gap-0.5 relative">
            {/* View Dropdown Menu */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setViewMenuOpen((v) => !v);
                  setSelectMenuOpen(false);
                  setAddMenuOpen(false);
                  setObjectMenuOpen(false);
                }}
                className={`px-2 py-0.5 rounded ${
                  viewMenuOpen ? 'bg-[#4772B3] text-white' : 'text-[#D8D8D8] hover:bg-[#3D3D3D]'
                }`}
              >
                View
              </button>
              {viewMenuOpen && (
                <div className="absolute left-0 top-6 w-52 bg-[#282828] border border-[#444444] rounded shadow-2xl py-1 z-50 text-[11px]">
                  {(
                    [
                      { id: 'perspective', label: 'User Perspective', shortcut: 'Numpad 5' },
                      { id: 'front', label: 'Front Orthographic', shortcut: 'Numpad 1' },
                      { id: 'side', label: 'Right Orthographic', shortcut: 'Numpad 3' },
                      { id: 'top', label: 'Top Orthographic', shortcut: 'Numpad 7' },
                      { id: 'rear', label: 'Back View', shortcut: 'Ctrl+Numpad 1' },
                    ] as const
                  ).map((cam) => (
                    <button
                      key={cam.id}
                      type="button"
                      onClick={() => {
                        setCameraPreset(cam.id);
                        setViewMenuOpen(false);
                      }}
                      className="w-full px-3 py-1 text-left text-[#E5E5E5] hover:bg-[#4772B3] flex items-center justify-between"
                    >
                      <span>{cam.label}</span>
                      <span className="text-[9px] text-[#999999]">{cam.shortcut}</span>
                    </button>
                  ))}
                  <div className="my-1 border-t border-[#383838]" />
                  <button
                    type="button"
                    onClick={() => {
                      setFrameSelectedTrigger((v) => v + 1);
                      setViewMenuOpen(false);
                    }}
                    className="w-full px-3 py-1 text-left text-[#E5E5E5] hover:bg-[#4772B3] flex items-center justify-between"
                  >
                    <span>Frame Selected</span>
                    <span className="text-[9px] text-[#999999]">F / .</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleIsolateSelectedPart();
                      setViewMenuOpen(false);
                    }}
                    className="w-full px-3 py-1 text-left text-[#E5E5E5] hover:bg-[#4772B3] flex items-center justify-between"
                  >
                    <span>Toggle Local View (Isolate)</span>
                    <span className="text-[9px] text-[#999999]">/</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowNPanel((v) => !v);
                      setViewMenuOpen(false);
                    }}
                    className="w-full px-3 py-1 text-left text-[#E5E5E5] hover:bg-[#4772B3] flex items-center justify-between"
                  >
                    <span>Toggle Sidebar (N-Panel)</span>
                    <span className="text-[9px] text-[#999999]">N</span>
                  </button>
                  <div className="my-1 border-t border-[#383838]" />
                  <button type="button" onClick={() => { setShortcutsModalOpen(true); setViewMenuOpen(false); }}
                    className="w-full px-3 py-1 text-left text-[#E5E5E5] hover:bg-[#4772B3] flex items-center justify-between">
                    <span>Keyboard Shortcuts</span>
                    <span className="text-[9px] text-[#999999]">?</span>
                  </button>
                  <button type="button" onClick={() => { resetPanelLayout(); setViewMenuOpen(false); }}
                    className="w-full px-3 py-1 text-left text-[#E5E5E5] hover:bg-[#4772B3]">
                    Reset Panel Layout
                  </button>
                </div>
              )}
            </div>

            {/* Select Dropdown Menu */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setSelectMenuOpen((v) => !v);
                  setViewMenuOpen(false);
                  setAddMenuOpen(false);
                  setObjectMenuOpen(false);
                }}
                className={`px-2 py-0.5 rounded ${
                  selectMenuOpen ? 'bg-[#4772B3] text-white' : 'text-[#D8D8D8] hover:bg-[#3D3D3D]'
                }`}
              >
                Select
              </button>
              {selectMenuOpen && (
                <div className="absolute left-0 top-6 w-52 bg-[#282828] border border-[#444444] rounded shadow-2xl py-1 z-50 text-[11px]">
                  <button
                    type="button"
                    onClick={() => {
                      const idx = parts.findIndex((p) => p.id === selectedPartId);
                      const next = parts[(idx + 1) % parts.length];
                      if (next) handleSelectPart(next.id);
                      setSelectMenuOpen(false);
                    }}
                    className="w-full px-3 py-1 text-left text-[#E5E5E5] hover:bg-[#4772B3] flex items-center justify-between"
                  >
                    <span>Select Next Object</span>
                    <span className="text-[9px] text-[#999999]">Tab+Next</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const bodyPart = parts.find((p) => p.category === 'primary');
                      if (bodyPart) handleSelectPart(bodyPart.id);
                      setSelectMenuOpen(false);
                    }}
                    className="w-full px-3 py-1 text-left text-[#E5E5E5] hover:bg-[#4772B3]"
                  >
                    Select Primary Bodywork (Painted)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const wheelPart = parts.find((p) => p.category === 'wheel');
                      if (wheelPart) handleSelectPart(wheelPart.id);
                      setSelectMenuOpen(false);
                    }}
                    className="w-full px-3 py-1 text-left text-[#E5E5E5] hover:bg-[#4772B3]"
                  >
                    Select Wheel / Rim Mesh
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleShowAllParts();
                      setSelectMenuOpen(false);
                    }}
                    className="w-full px-3 py-1 text-left text-[#E5E5E5] hover:bg-[#4772B3] flex items-center justify-between"
                  >
                    <span>Unhide All Objects</span>
                    <span className="text-[9px] text-[#999999]">Alt+H</span>
                  </button>
                </div>
              )}
            </div>

            {/* Add (Shift+A) Dropdown Menu */}
            <div className="relative" style={{ display: studioWorkspace === 'model' ? undefined : 'none' }}>
              <button
                type="button"
                onClick={() => {
                  setAddMenuOpen((v) => !v);
                  setViewMenuOpen(false);
                  setSelectMenuOpen(false);
                  setObjectMenuOpen(false);
                }}
                className={`px-2 py-0.5 rounded flex items-center gap-1 ${
                  addMenuOpen ? 'bg-[#4772B3] text-white' : 'text-[#D8D8D8] hover:bg-[#3D3D3D]'
                }`}
              >
                <Plus className="w-3 h-3" />
                <span>Add</span>
                <ChevronDown className="w-2.5 h-2.5" />
              </button>

              {addMenuOpen && (
                <div className="absolute left-0 top-6 w-52 bg-[#282828] border border-[#444444] rounded shadow-2xl py-1 z-50 text-[11px]">
                  <div className="px-2.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-[#888888]">
                    Mesh Primitives (Shift+A)
                  </div>
                  {(
                    [
                      { id: 'blender_cube', label: 'Cube' },
                      { id: 'blender_plane', label: 'Plane' },
                      { id: 'blender_circle', label: 'Circle' },
                      { id: 'blender_sphere', label: 'UV Sphere' },
                      { id: 'blender_icosphere', label: 'Ico Sphere' },
                      { id: 'blender_cylinder', label: 'Cylinder' },
                      { id: 'blender_cone', label: 'Cone' },
                      { id: 'blender_torus', label: 'Torus' },
                      { id: 'blender_monkey', label: 'Monkey (Suzanne)' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleAddCustomModPart(item.id)}
                      className="w-full px-3 py-1 text-left text-[#E5E5E5] hover:bg-[#4772B3] flex items-center gap-2"
                    >
                      <Box className="w-3 h-3 text-[#FF8800]" />
                      <span>{item.label}</span>
                    </button>
                  ))}

                  <div className="my-1 border-t border-[#383838]" />
                  <div className="px-2.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-[#888888]">
                    Sollumz RAGE Vehicle Parts
                  </div>
                  {(
                    [
                      { id: 'gt_wing', label: 'GT Carbon Wing (boot)' },
                      { id: 'roof_scoop', label: 'Roof Air Scoop (roof)' },
                      { id: 'front_splitter', label: 'Front Splitter (bumper_f)' },
                      { id: 'bullbar_police', label: 'Police Pushbar (bumper_f)' },
                      { id: 'roof_led_bar', label: 'Emergency Lightbar (siren)' },
                      { id: 'widebody_fenders', label: 'Widebody Fenders (chassis)' },
                      { id: 'twin_turbo_intercooler', label: 'Twin-Turbo Intercooler (bumper_f)' },
                      { id: 'rollcage_tube', label: 'Motorsport Rollcage (chassis)' },
                      { id: 'hood_scoop', label: 'Supercharger Hood Scoop (bonnet)' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleAddCustomModPart(item.id)}
                      className="w-full px-3 py-1 text-left text-[#E5E5E5] hover:bg-[#4772B3] flex items-center gap-2"
                    >
                      <Plus className="w-3 h-3 text-[#4772B3]" />
                      <span>{item.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Object / Mesh Dropdown Menu */}
            <div className="relative" style={{ display: studioWorkspace === 'model' ? undefined : 'none' }}>
              <button
                type="button"
                onClick={() => {
                  setObjectMenuOpen((v) => !v);
                  setViewMenuOpen(false);
                  setSelectMenuOpen(false);
                  setAddMenuOpen(false);
                }}
                className={`px-2 py-0.5 rounded flex items-center gap-1 ${
                  objectMenuOpen ? 'bg-[#4772B3] text-white' : 'text-[#D8D8D8] hover:bg-[#3D3D3D]'
                }`}
              >
                <span>{interactionMode === 'EDIT' ? 'Mesh' : 'Object'}</span>
                <ChevronDown className="w-2.5 h-2.5" />
              </button>
              {objectMenuOpen && (
                <div className="absolute left-0 top-6 w-56 bg-[#282828] border border-[#444444] rounded shadow-2xl py-1 z-50 text-[11px]">
                  <button
                    type="button"
                    onClick={() => {
                      handleDuplicateSelectedPart();
                      setObjectMenuOpen(false);
                    }}
                    className="w-full px-3 py-1 text-left text-[#E5E5E5] hover:bg-[#4772B3] flex items-center justify-between"
                  >
                    <span>Duplicate Object</span>
                    <span className="text-[9px] text-[#999999]">Shift+D</span>
                  </button>
                  <button
                    type="button"
                    disabled={parts.length <= 1}
                    onClick={() => {
                      handleCutSelectedPart();
                      setObjectMenuOpen(false);
                    }}
                    className="w-full px-3 py-1 text-left text-[#E5E5E5] hover:bg-[#4772B3] disabled:opacity-40 flex items-center justify-between"
                  >
                    <span>Cut Object</span>
                    <span className="text-[9px] text-[#999999]">Ctrl+X</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleCopySelectedPart();
                      setObjectMenuOpen(false);
                    }}
                    className="w-full px-3 py-1 text-left text-[#E5E5E5] hover:bg-[#4772B3] flex items-center justify-between"
                  >
                    <span>Copy Object</span>
                    <span className="text-[9px] text-[#999999]">Ctrl+C</span>
                  </button>
                  <button
                    type="button"
                    disabled={!clipboardPart}
                    onClick={() => {
                      handlePastePart();
                      setObjectMenuOpen(false);
                    }}
                    className="w-full px-3 py-1 text-left text-[#E5E5E5] hover:bg-[#4772B3] disabled:opacity-40 flex items-center justify-between"
                  >
                    <span>Paste Object</span>
                    <span className="text-[9px] text-[#999999]">Ctrl+V</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleMeshOperation('shade_smooth');
                      setObjectMenuOpen(false);
                    }}
                    className="w-full px-3 py-1 text-left text-[#E5E5E5] hover:bg-[#4772B3]"
                  >
                    Shade Smooth
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleMeshOperation('shade_flat');
                      setObjectMenuOpen(false);
                    }}
                    className="w-full px-3 py-1 text-left text-[#E5E5E5] hover:bg-[#4772B3]"
                  >
                    Shade Flat
                  </button>
                  <div className="my-1 border-t border-[#383838]" />
                  <button
                    type="button"
                    onClick={() => {
                      handleMeshOperation('extrude_out');
                      setObjectMenuOpen(false);
                    }}
                    className="w-full px-3 py-1 text-left text-[#E5E5E5] hover:bg-[#4772B3] flex items-center justify-between"
                  >
                    <span>Extrude Region</span>
                    <span className="text-[9px] text-[#999999]">E</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleMeshOperation('inset_deflate');
                      setObjectMenuOpen(false);
                    }}
                    className="w-full px-3 py-1 text-left text-[#E5E5E5] hover:bg-[#4772B3] flex items-center justify-between"
                  >
                    <span>Inset Faces</span>
                    <span className="text-[9px] text-[#999999]">I</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleMeshOperation('bevel_chamfer');
                      setObjectMenuOpen(false);
                    }}
                    className="w-full px-3 py-1 text-left text-[#E5E5E5] hover:bg-[#4772B3] flex items-center justify-between"
                  >
                    <span>Bevel Edges</span>
                    <span className="text-[9px] text-[#999999]">Ctrl+B</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleMeshOperation('loop_cut');
                      setObjectMenuOpen(false);
                    }}
                    className="w-full px-3 py-1 text-left text-[#E5E5E5] hover:bg-[#4772B3] flex items-center justify-between"
                  >
                    <span>Loop Cut (Bisect)</span>
                    <span className="text-[9px] text-[#999999]">Ctrl+R</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleMeshOperation('knife_cut');
                      setObjectMenuOpen(false);
                    }}
                    className="w-full px-3 py-1 text-left text-[#E5E5E5] hover:bg-[#4772B3] flex items-center justify-between"
                  >
                    <span>Knife Cut (Diagonal)</span>
                    <span className="text-[9px] text-[#999999]">K</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleMeshOperation('subdivide');
                      setObjectMenuOpen(false);
                    }}
                    className="w-full px-3 py-1 text-left text-[#E5E5E5] hover:bg-[#4772B3]"
                  >
                    Subdivide Mesh
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleMeshOperation('mirror_x');
                      setObjectMenuOpen(false);
                    }}
                    className="w-full px-3 py-1 text-left text-[#E5E5E5] hover:bg-[#4772B3]"
                  >
                    Mirror on X-Axis
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleMeshOperation('flip_normals');
                      setObjectMenuOpen(false);
                    }}
                    className="w-full px-3 py-1 text-left text-[#E5E5E5] hover:bg-[#4772B3]"
                  >
                    Flip Normals
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleMeshOperation('snap_to_ground');
                      setObjectMenuOpen(false);
                    }}
                    className="w-full px-3 py-1 text-left text-[#E5E5E5] hover:bg-[#4772B3]"
                  >
                    Snap Object to Ground Floor
                  </button>
                  {parts.length > 1 && selectedPart && (
                    <>
                      <div className="my-1 border-t border-[#383838]" />
                      <button
                        type="button"
                        onClick={() => {
                          handleDeletePart(selectedPart.id);
                          setObjectMenuOpen(false);
                        }}
                        className="w-full px-3 py-1 text-left text-[#E06C75] hover:bg-[#4772B3] hover:text-white flex items-center justify-between"
                      >
                        <span>Delete Object</span>
                        <span className="text-[9px]">X</span>
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>

            {studioWorkspace === 'model' && parts.length > 1 && selectedPart && (
              <button
                type="button"
                onClick={() => handleDeletePart(selectedPart.id)}
                className="px-1.5 py-0.5 rounded text-[#E06C75] hover:bg-[#3D3D3D] flex items-center gap-1"
                title="Delete Selected Object (X)"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            )}
            <div className="flex items-center gap-0.5 pl-1 border-l border-[#363636]">
              <button
                type="button"
                data-testid="scene-undo-btn"
                disabled={!canUndoScene(sceneHistory)}
                onClick={handleSceneUndo}
                title={canUndoScene(sceneHistory) ? `Undo: ${sceneHistory.entries[sceneHistory.index]?.label} (Ctrl+Z)` : 'Nothing to Undo (Ctrl+Z)'}
                aria-label="Undo 3D Change"
                className="p-1 rounded text-[#CCCCCC] hover:bg-[#3D3D3D] hover:text-white disabled:opacity-30 disabled:pointer-events-none"
              >
                <Undo2 className="w-3 h-3" />
              </button>
              <button
                type="button"
                data-testid="scene-redo-btn"
                disabled={!canRedoScene(sceneHistory)}
                onClick={handleSceneRedo}
                title={canRedoScene(sceneHistory) ? `Redo: ${sceneHistory.entries[sceneHistory.index + 1]?.label} (Ctrl+Y)` : 'Nothing to Redo (Ctrl+Y)'}
                aria-label="Redo 3D Change"
                className="p-1 rounded text-[#CCCCCC] hover:bg-[#3D3D3D] hover:text-white disabled:opacity-30 disabled:pointer-events-none"
              >
                <Redo2 className="w-3 h-3" />
              </button>
            </div>
          </div>
        </div>

        {/* Center: Transform Orientation (Global/Local), Axis Lock, Snap Magnet, Turntable */}
        <div className="hidden lg:flex items-center gap-1">
          <button
            type="button"
            data-testid="transform-space-toggle"
            onClick={() => {
              const next: TransformSpaceMode = transformSpace === 'world' ? 'local' : 'world';
              setTransformSpace(next);
              setStatusMessage(`Transform Orientation: ${next === 'world' ? 'Global' : 'Local'}`);
            }}
            title="Toggle Transform Orientation (Global / Local)"
            className="flex items-center bg-[#222222] hover:bg-[#333333] border border-[#3D3D3D] rounded px-2 py-0.5 text-[10px] text-[#CCCCCC] gap-1"
          >
            <Grid className="w-3 h-3 text-[#4772B3]" />
            <span>{transformSpace === 'world' ? 'Global' : 'Local'}</span>
          </button>

          {gizmoMode !== 'select' && (
            <div className="flex items-center bg-[#222222] border border-[#3D3D3D] rounded p-0.5 gap-0.5 text-[9px] font-mono">
              {(['all', 'x', 'y', 'z'] as const).map((axis) => (
                <button
                  key={axis}
                  type="button"
                  onClick={() => setTransformAxis(axis)}
                  title={`Transform Axis: ${axis.toUpperCase()}`}
                  className={`px-1.5 py-0 rounded uppercase transition-colors ${
                    transformAxis === axis
                      ? axis === 'x'
                        ? 'bg-[#E23D49] text-white font-bold'
                        : axis === 'y'
                          ? 'bg-[#63B62A] text-white font-bold'
                          : axis === 'z'
                            ? 'bg-[#3E82F7] text-white font-bold'
                            : 'bg-[#4772B3] text-white font-bold'
                      : 'text-[#AAAAAA] hover:text-white'
                  }`}
                >
                  {axis}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => setSnapEnabled((v) => !v)}
            title="Snap during transform (Shift+Tab)"
            className={`p-1 rounded border ${
              snapEnabled
                ? 'bg-[#4772B3] border-[#5682C4] text-white'
                : 'bg-[#222222] border-[#3D3D3D] text-[#AAAAAA] hover:text-white'
            }`}
          >
            <Magnet className="w-3 h-3" />
          </button>

          <button
            type="button"
            onClick={() =>
              handleUpdateRigState({
                turntableSpeed: rigState.turntableSpeed > 0 ? 0 : 0.45,
              })
            }
            className={`px-2 py-0.5 rounded border text-[10px] flex items-center gap-1 transition-colors ${
              rigState.turntableSpeed > 0
                ? 'bg-[#4772B3] border-[#5682C4] text-white font-medium'
                : 'bg-[#222222] border-[#3D3D3D] text-[#CCCCCC] hover:text-white'
            }`}
          >
            <RotateCw className="w-3 h-3" />
            <span>Turntable</span>
          </button>
        </div>

        {/* Right: Overlays Toggle, X-Ray Toggle, and Blender's 4 Viewport Shading Spheres */}
        <div className="flex items-center gap-1.5 shrink-0">
          {parts.some(part => part.category === 'wheel' || part.boneName.toLowerCase().startsWith('wheel_')) && <label className="flex items-center gap-1 text-[10px] text-[#CCCCCC]" title="Viewport only. Hidden removes complete wheel assemblies from the preview.">
            Wheels<select aria-label="Wheel display" value={showWheels ? 'normal' : 'hidden'} onChange={event => setShowWheels(event.target.value === 'normal')} className="bg-[#222222] border border-[#3D3D3D] rounded px-1 py-0.5">
              <option value="normal">Normal</option><option value="hidden">Hidden</option>
            </select>
          </label>}
          {/* Show Overlays Toggle */}
          <button
            type="button"
            onClick={() => setShowOverlays((v) => !v)}
            title="Show Overlays (Floor Grid, Axes, 3D Cursor, Camera/Light)"
            className={`px-1.5 py-0.5 rounded border text-[10px] flex items-center gap-1 ${
              showOverlays
                ? 'bg-[#4772B3] border-[#5682C4] text-white'
                : 'bg-[#222222] border-[#3D3D3D] text-[#888888]'
            }`}
          >
            <Eye className="w-3 h-3" />
            <span className="hidden md:inline">Overlays</span>
          </button>

          {/* Toggle X-Ray (Alt+Z) */}
          <button
            type="button"
            onClick={() => setXRayMode((v) => !v)}
            title="Toggle X-Ray (Alt+Z)"
            className={`px-1.5 py-0.5 rounded border text-[10px] flex items-center gap-1 ${
              xRayMode
                ? 'bg-[#4772B3] border-[#5682C4] text-white'
                : 'bg-[#222222] border-[#3D3D3D] text-[#888888]'
            }`}
          >
            <Box className="w-3 h-3" />
            <span className="hidden md:inline">X-Ray</span>
          </button>

          {/* Toggle 3D UV Seam Visualization Grid (highlighted in Texture Paint & UV Editing workspaces) */}
          <button
            type="button"
            data-testid="viewport-header-uv-seam-toggle"
            aria-pressed={showUvSeamGrid}
            onClick={() => setShowUvSeamGrid((v) => !v)}
            title="Overlay UV Seam & Distortion Visualization Grid on 3D Viewport"
            className={`px-1.5 py-0.5 rounded border text-[10px] flex items-center gap-1 transition-colors ${
              showUvSeamGrid
                ? 'bg-[#FF3B30] border-[#FF6B60] text-white font-semibold'
                : studioWorkspace === 'livery' || studioWorkspace === 'uv'
                  ? 'bg-[#2A2020] border-[#FF3B30]/60 text-[#FCA5A5] hover:bg-[#FF3B30] hover:text-white'
                  : 'bg-[#222222] border-[#3D3D3D] text-[#888888] hover:text-white'
            }`}
          >
            <Grid className="w-3 h-3" />
            <span className="hidden sm:inline">UV Seam Grid</span>
          </button>

          {/* 4 Viewport Shading Spheres matching Blender top-right bar */}
          <div
            className="flex items-center bg-[#202020] border border-[#3D3D3D] rounded p-0.5 gap-0.5"
            role="group"
            aria-label="Viewport Shading"
          >
            {(
              [
                { id: 'wireframe', label: 'Wireframe', title: 'Viewport Shading: Wireframe' },
                { id: 'clay', label: 'Solid', title: 'Viewport Shading: Solid (MatCap)' },
                {
                  id: 'uv_checker',
                  label: 'UV Grid',
                  title: 'Viewport Shading: UV Calibration Grid',
                },
                {
                  id: 'pbr',
                  label: 'Rendered',
                  title: 'Viewport Shading: Material Preview / Rendered PBR',
                },
              ] as const
            ).map((m) => {
              const active = shadingMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  title={m.title}
                  onClick={() => setShadingMode(m.id)}
                  className={`px-1.5 py-0.5 rounded text-[10px] flex items-center gap-1 transition-colors ${
                    active
                      ? 'bg-[#4772B3] text-white font-semibold'
                      : 'text-[#AAAAAA] hover:text-white hover:bg-[#333333]'
                  }`}
                >
                  <Circle className="w-2.5 h-2.5" />
                  <span className="hidden sm:inline">{m.label}</span>
                </button>
              );
            })}
          </div>

          {/* Collapse/Expand Right Outliner & Properties Dock */}
          <button
            type="button"
            onClick={() => setIsRightDockCollapsed((v) => !v)}
            title={isRightDockCollapsed ? 'Show Outliner & Properties' : 'Maximize 3D Viewport'}
            className="p-1 rounded bg-[#222222] hover:bg-[#383838] border border-[#3D3D3D] text-[#CCCCCC]"
          >
            {isRightDockCollapsed ? (
              <Minimize2 className="w-3 h-3" />
            ) : (
              <Maximize2 className="w-3 h-3" />
            )}
          </button>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* 3. MAIN AI LIVERY CREATIVE STUDIO & BLENDER SPLIT WORKSPACE           */}
      {/* ===================================================================== */}
      <main id="studio-workspace" data-workspace={studioWorkspace} data-legacy-workspace={activeWorkspace} aria-label={`${workspaceDefinition(studioWorkspace).label} workspace`} aria-labelledby={`workspace-tab-${studioWorkspace}`}
        data-side-panels={Number(aiPanelVisible || showPlateTool) + Number(showUvSplitEditor) + Number(!isRightDockCollapsed)}
        style={{ '--workspace-side-limit': `${80 / Math.max(1, Number(aiPanelVisible || showPlateTool) + Number(showUvSplitEditor) + Number(!isRightDockCollapsed))}%` } as React.CSSProperties}
        className="flex-1 min-h-0 flex flex-col md:flex-row w-full overflow-hidden relative bg-[#3D3D3D]">
        {/* Left Sidebar: Livery Studio V1 */}
        <WorkspacePanel id="ai" label={showPlateTool ? 'Resize license plate panel' : 'Resize Livery Studio panel'} defaultWidth="340px" concealed={!aiPanelVisible && !showPlateTool}>
          {showPlateTool ? (
            <LicensePlatePanel model={plateModel} assets={plateAssets}
              onClose={() => setPlateToolOpen(false)} onImport={() => topBarFileInputRef.current?.click()}
              onPreview={updatePlatePreview} onView={framePlateSide} onPick={selectPlateSurface} previewError={platePreviewError}
              blocker={isImporting ? 'Wait for the vehicle to finish loading.' : nativeUvSession || uvEditPreview?.size || liveryV1Preview
                ? 'Finish and reimport the saved UV or livery changes before installing the plates.'
                : plateModel && getNativeExportBlockers(parts, importedSurfaceParts, materials, textureTransform, rigState).length
                  ? 'Restore the original model and transforms before fitting the plates.' : ''}
              onApply={handleApplyPlates} onExportVehicle={handleExportFullVehicle} vehicleBusy={emergencyBusy || emergencyScanning || isImporting}
            />
          ) : isStudioWorkspaceAvailable('livery') && (
            <LiveryStudioV1Panel
              vehicleFilename={activeCustomYftName}
              validation={liveryV1Validation}
              availableTargets={liveryV1AvailableTargets}
              activeTarget={activeLiveryTextureTarget}
              onSelectTarget={handleSelectLiveryTextureTarget}
              onImportVehicle={() => topBarFileInputRef.current?.click()}
              captures={liveryV1Captures}
              identity={liveryV1Identity}
              identifying={liveryV1Identifying}
              onIdentifyVehicle={() => { void handleIdentifyLiveryVehicle(); }}
              onUpdateIdentity={handleUpdateLiveryV1Identity}
              prompt={liveryV1Prompt}
              onChangePrompt={setLiveryV1Prompt}
              references={liveryV1References}
              onChangeReferences={handleLiveryV1References}
              alignedPhotoWrap={activeCustomYftName && (
                <AlignedPhotoWrap
                  model={activeCustomYftName} assets={originalVehicleAssets}
                  photos={liveryV1References.photos} prompt={liveryV1Prompt}
                  disabled={isImporting || liveryV1Identifying || liveryV1Generating || Boolean(liveryV1BakingConceptId) || Boolean(liveryV1Preview) || Boolean(uvEditPreview?.size)}
                  onBusyChange={setPhotoWrapBusy}
                  onStart={() => setLiveryV1Error('')}
                  onOpen={(files) => handleUploadFiles(files, { strict: true, photoWrapTransition: true })}
                />
              )}
              generating={liveryV1Generating}
              photoWrapBusy={photoWrapBusy}
              onGenerateConcepts={() => { void handleGenerateLiveryV1Concepts(); }}
              onCancelGeneration={cancelLiveryV1Generation}
              concepts={liveryV1Concepts}
              conceptSource={liveryV1ConceptSource}
              previewConceptId={liveryV1Preview?.concept.id ?? null}
              bakingConceptId={liveryV1BakingConceptId}
              previewWarnings={liveryV1PreviewWarnings}
              hasPendingPreview={Boolean(liveryV1Preview)}
              onPreviewConcept={(concept) => { void handlePreviewLiveryV1Concept(concept); }}
              onApplyPreview={handleApplyLiveryV1Preview}
              onCancelPreview={handleCancelLiveryV1Preview}
              error={liveryV1Error}
            />
          )}
        </WorkspacePanel>

        {/* Optional Split: 2D UV / Image & Texture Paint Editor */}
        <WorkspacePanel id="uv" label="Resize UV editor" defaultWidth="30%" concealed={!showUvSplitEditor}>
            <UvMapStudio
              ytdEntries={ytdEntries}
              vehicleName={activeCustomYftName || 'Scene'}
              uvLayoutAnalysis={uvLayoutAnalysis}
              selectedUvIslandId={selectedUvIslandId}
              surfaceParts={importedSurfaceParts}
              selectedPartId={selectedPartId}
              surfaceColors={surfaceColorEdits}
              onSelectPart={(id) => { setSelectedPartId(id); const part = customPartGeometries.get(id); const texture = part?.liveryTextureName || part?.diffuseTextureName; if (part?.isLiveryPaint && texture) handleSelectLiveryTextureTarget(texture); }}
              onSharedSurfaceColor={handleSharedSurfaceColor}
              activeTextureTarget={activeLiveryTextureTarget}
              onSelectTextureTarget={handleSelectLiveryTextureTarget}
              onExportUvTemplatePng={handleExportUvTemplatePng}
              onOpenAdvancedUv={openAdvancedUv}
              onRevertAdvancedUv={revertAdvancedUv}
              advancedEditCount={nativeUvSession?.edits.length || 0}
              advancedWarnings={nativeUvSession?.warnings || []}
              nativeModelAvailable={advancedUvSources.length > 0}
              editMode={showAdvancedUv}
              visualEditor={activeCustomYftName && <VisualUvEditor assets={advancedUvSources} edits={nativeUvSession?.edits || EMPTY_NATIVE_UV_EDITS} model={activeCustomYftName}
                parts={importedSurfaceParts} entries={ytdEntries} analysis={uvLayoutAnalysis} hit={uvEditHit} selectedPartId={selectedPartId} target={activeLiveryTextureTarget}
                onSelect={(partId, islandId) => { setSelectedPartId(partId); setSelectedUvIslandId(islandId); }} onPreview={updateUvEditPreview}
                onApply={applyAdvancedUv} onExport={() => setShowReadyToPaintExport(true)}
                onSwitchModel={async name => { await installNativeUvPreview(originalVehicleAssetsRef.current.filter(asset => /\.yft$/i.test(asset.name)), name, activeLiveryTextureTarget); setUvEditHit(null); }} />}
            />
          </WorkspacePanel>

        {/* Center: Interactive 3D Vehicle Viewport */}
        <div data-testid="workspace-viewport" className="relative flex-1 min-w-0 min-h-0 overflow-hidden">
          <ViewportFrame aspect={showPhotoshooting ? photoDimensions(photoSettings).width / photoDimensions(photoSettings).height : null}>
          <Viewport3D
            platePreview={showPlateTool ? platePreview : null}
            plateCameraRequest={showPlateTool ? plateCameraRequest : null}
            onPickPlateSurface={showPlateTool && platePicking ? pickPlateSurface : undefined}
            onPlatePreviewError={setPlatePreviewError}
            photoSettings={showPhotoshooting ? photoSettings : null} photoCameraRequest={photoCameraRequest} photoCaptureRequest={photoCaptureRequest}
            offlinePhotoRequest={offlinePhotoRequest}
            liveryCaptureRequest={liveryCaptureRequest}
            onPhotoComplete={error => { setPhotoBusy(false); setPhotoError(error || ''); setPhotoMessage(error ? '' : 'Photo saved.'); }}
            emergencyPlaybackEnabled={(showPhotoshooting ? photoSettings.beacons : showEmergencyLights && emergencyPlaybackEnabled) && !emergencyScanning && !emergencyBusy && !isImporting} emergencyPlaybackMode={showPhotoshooting ? 'steady' : emergencyPlaybackMode}
            emergencyPlaybackStrength={showPhotoshooting ? photoSettings.beaconStrength : emergencyPlaybackStrength}
            emergencyControls={emergencyControls}
            emergencyLights={emergencyLights} emergencyEdits={emergencyEdits} emergencySelected={!showPhotoshooting && showEmergencyLights ? emergencySelected : []} emergencyMatchShade={emergencyMatchShade}
            elsExtraPreview={showEmergencyLights && emergencyInspection && !emergencyScanning && !emergencyBusy && !isImporting ? elsExtraPreview : null}
            elsExtraCandidates={showEmergencyLights && !emergencyScanning && !emergencyBusy && !isImporting ? emergencyInspection?.elsExtras : undefined}
            onPickElsExtra={showEmergencyLights ? handleViewportElsPick : undefined}
            onSelectEmergencyPart={!showPhotoshooting && showEmergencyLights ? handleEmergencyPick : undefined}
            uvEditPreview={showAdvancedUv ? uvEditPreview : null}
            uvEditSelection={showUvSplitEditor && showAdvancedUv ? uvEditSelection : null}
            onSelectUvTriangle={showUvSplitEditor && showAdvancedUv ? setUvEditHit : undefined}
            parts={parts}
            materials={materials}
            rigState={viewportRigState}
            selectedPartId={showPhotoshooting ? photoSelectedPartId : selectedPartId}
            interactionMode={showPhotoshooting || showAdvancedUv ? 'OBJECT' : interactionMode}
            cameraPreset={cameraPreset}
            shadingMode={showPhotoshooting ? 'pbr' : shadingMode}
            gizmoMode={showPhotoshooting || showAdvancedUv ? 'select' : gizmoMode}
            liveryPreset={liveryPreset}
            stamps={stamps}
            photoshopLayers={photoshopLayers}
            studioEnvironment={studioEnvironment}
            showOverlays={!showPhotoshooting && showOverlays}
            showWheels={showWheels}
            xRayMode={!showPhotoshooting && xRayMode}
            showUvSeamGrid={!showPhotoshooting && showUvSeamGrid}
            showCollisionWireframe={!showPhotoshooting && showCollisionWireframe}
            showSkeletonBones={!showPhotoshooting && showSkeletonBones}
            ytdEntries={ytdEntries}
            customTextureBinding={customTextureBinding}
            activeLiveryTextureTarget={activeLiveryTextureTarget}
            textureTransform={textureTransform}
            liveryStudioPreview={liveryV1Preview}
            uvLayoutAnalysis={uvLayoutAnalysis}
            showBodyUvTemplates={showUvSplitEditor && !showAdvancedUv}
            customPartGeometries={customPartGeometries}
            geometryRevision={geometryRevision}
            importedGlbFile={importedGlbFile}
            exportName={(activeCustomYftName || 'skytool_scene').replace(/\.(yft\.xml|yft|ydr|obj|glb|gltf|xml)$/i, '')}
            exportTrigger={exportTrigger}
            onSelectPart={showPhotoshooting ? setPhotoSelectedPartId : handleSelectPart}
            onSelectPanel={showPhotoshooting ? undefined : setSelectedPanel}
            onSelectUvIsland={showPhotoshooting ? undefined : (id) => {
              setSelectedUvIslandId(id);
              if (showUvSplitEditor && !showAdvancedUv && uvLayoutAnalysis?.bodyUvTemplates) return;
              const target = uvLayoutAnalysis?.boneIslands?.find((island) => island.id === id)?.textureTarget;
              if (target && target !== activeLiveryTextureTarget) {
                handleSelectLiveryTextureTarget(target);
              }
            }}
            onPartTransformChange={handlePartTransformChange}
            onSelectedMeshUpdated={handleSelectedMeshUpdated}
            onExportComplete={(msg) => setStatusMessage(msg)}
            onDropFiles={(files) => handleUploadFiles(files)}
            onContextMenuRequest={showPhotoshooting || showAdvancedUv ? undefined : ({ x, y, partId }) => {
              const resolvedId = partId || selectedPart?.id || parts[0]?.id || 'Cube';
              setContextMenu({ x, y, source: 'viewport', partId: resolvedId });
            }}
            activeLeftTool={showPhotoshooting || showAdvancedUv ? 'select_box' : activeLeftTool}
            snapEnabled={snapEnabled}
            transformSpace={transformSpace}
            transformAxis={transformAxis}
            cursorPosition={cursorPosition}
            onCursorChange={(pos) => {
              setCursorPosition(pos);
              setStatusMessage(`3D Cursor moved to (${pos[0]}, ${pos[1]}, ${pos[2]})`);
            }}
            loopCutAxis={loopCutAxis}
            onLoopCutCommit={handleLoopCutCommit}
            onKnifeCutCommit={handleKnifeCutCommit}
            onMeasureChange={setMeasureInfo}
            clearAnnotationsTrigger={clearAnnotationsTrigger}
            clearMeasureTrigger={clearMeasureTrigger}
            frameSelectedTrigger={frameSelectedTrigger}
          />

          {/* Top-Left Viewport Info Overlay + Active Selected 3D Panel Badge */}
          {!showPhotoshooting && showOverlays && (
            <div className="absolute top-3 left-14 z-10 pointer-events-none text-[11px] leading-relaxed text-[#D8D8D8] drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)] font-sans space-y-1">
              <div>
                {cameraPreset === 'perspective'
                  ? 'User Perspective'
                  : cameraPreset === 'top'
                    ? 'Top Orthographic'
                    : cameraPreset === 'front'
                      ? 'Front Orthographic'
                      : cameraPreset === 'side'
                        ? 'Right Orthographic'
                        : 'Camera Perspective'}
              </div>
              <div className="text-[#CCCCCC]">
                (1) {activeCustomYftName || 'Collection'} | {selectedPart?.boneName || 'Cube'}
              </div>
              {selectedPanel && (
                <div
                  data-testid="viewport-selected-panel-badge"
                  className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-amber-500/90 text-slate-950 font-mono font-bold text-[10px] shadow"
                >
                  <span>3D PANEL: {PANEL_TEMPLATE_COLORS[selectedPanel].shortLabel}</span>
                </div>
              )}
            </div>
          )}

          {/* Left Blender Vertical Icon Toolbar (T-Panel) */}
          <div style={{ display: showPhotoshooting ? 'none' : undefined }}>
          <BlenderLeftToolShelf
            workspace={studioWorkspace}
            interactionMode={interactionMode}
            gizmoMode={gizmoMode}
            activeLeftTool={activeLeftTool}
            onSelectLeftTool={setActiveLeftTool}
            onChangeInteractionMode={setInteractionMode}
            onChangeGizmoMode={setGizmoMode}
            onMeshOperation={handleMeshOperation}
            onResetPartMesh={handleResetPartMesh}
            onAddCustomModPart={handleAddCustomModPart}
          />

          {/* Top-Right Blender X/Y/Z Axis Orientation Gizmo + 4 Circular Nav Buttons + N-Panel */}
          <BlenderViewportGizmoAndNav
            cameraPreset={cameraPreset}
            onSelectCameraPreset={setCameraPreset}
            showNPanel={showNPanel}
            onToggleNPanel={() => setShowNPanel((v) => !v)}
            selectedPart={selectedPart}
            onUpdatePartTransform={handlePartTransformChange}
            showCollisionWireframe={showCollisionWireframe}
            showSkeletonBones={showSkeletonBones}
            onToggleCollisionWireframe={() => setShowCollisionWireframe((v) => !v)}
            onToggleSkeletonBones={() => setShowSkeletonBones((v) => !v)}
            onRenameBone={handleRenameBone}
            rigState={rigState}
            onUpdateRigState={handleUpdateRigState}
            vehicleName={activeCustomYftName || 'Scene'}
            partsCount={parts.length}
          />

          {/* Interactive Left-Tool Mode HUD Banner (Knife, Loop Cut, 3D Cursor, Annotate, Measure) */}
          {(['knife_cut', 'loop_cut', 'cursor', 'annotate', 'measure'].includes(activeLeftTool) || measureInfo !== null) && (
            <div
              data-testid="interactive-tool-hud"
              className="absolute top-2.5 left-1/2 -translate-x-1/2 z-20 flex flex-wrap items-center gap-2 px-3 py-1.5 rounded bg-[#1E1E1E]/95 border border-[#444444] shadow-xl text-[11px] text-[#E5E5E5] font-sans"
            >
              {activeLeftTool === 'knife_cut' && (
                <>
                  <span className="font-semibold text-[#FF6B35]">Knife Tool</span>
                  <span className="text-[#CCCCCC]">Click 2 points on mesh to cut</span>
                  <button
                    type="button"
                    onClick={() => { handleMeshOperation('knife_cut'); setActiveLeftTool('select_box'); }}
                    className="px-2 py-0.5 rounded bg-[#4772B3] hover:bg-[#5684C4] text-white text-[10px]"
                  >
                    Quick Center Cut
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveLeftTool('select_box')}
                    className="px-2 py-0.5 rounded bg-[#333333] hover:bg-[#444444] text-[#CCCCCC] text-[10px]"
                  >
                    Cancel (Esc)
                  </button>
                </>
              )}
              {activeLeftTool === 'loop_cut' && (
                <>
                  <span className="font-semibold text-[#FACC15]">Loop Cut</span>
                  <span className="text-[#CCCCCC]">Hover mesh & click to slice</span>
                  <div className="flex items-center gap-0.5 bg-[#141414] rounded p-0.5">
                    {(['x', 'y', 'z'] as const).map((axis) => (
                      <button
                        key={axis}
                        type="button"
                        onClick={() => setLoopCutAxis(axis)}
                        className={`px-1.5 py-0.5 rounded text-[10px] font-mono uppercase ${
                          loopCutAxis === axis ? 'bg-[#FACC15] text-[#181818] font-bold' : 'text-[#AAAAAA] hover:text-white'
                        }`}
                      >
                        {axis}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => { handleMeshOperation('loop_cut'); setActiveLeftTool('select_box'); }}
                    className="px-2 py-0.5 rounded bg-[#4772B3] hover:bg-[#5684C4] text-white text-[10px]"
                  >
                    Cut Center
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveLeftTool('select_box')}
                    className="px-2 py-0.5 rounded bg-[#333333] hover:bg-[#444444] text-[#CCCCCC] text-[10px]"
                  >
                    Cancel (Esc)
                  </button>
                </>
              )}
              {activeLeftTool === 'cursor' && (
                <>
                  <span className="font-semibold text-[#EF4444]">3D Cursor</span>
                  <span className="font-mono text-[10px] text-[#CCCCCC]">
                    ({cursorPosition[0].toFixed(2)}, {cursorPosition[1].toFixed(2)}, {cursorPosition[2].toFixed(2)})
                  </span>
                  <button
                    type="button"
                    onClick={() => setCursorPosition([0, 0, 0])}
                    className="px-2 py-0.5 rounded bg-[#333333] hover:bg-[#444444] text-[#CCCCCC] text-[10px]"
                  >
                    Reset (Shift+C)
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveLeftTool('select_box')}
                    className="px-2 py-0.5 rounded bg-[#4772B3] text-white text-[10px]"
                  >
                    Done
                  </button>
                </>
              )}
              {activeLeftTool === 'annotate' && (
                <>
                  <span className="font-semibold text-[#FF8800]">Annotate</span>
                  <span className="text-[#CCCCCC]">Hold Left Mouse and drag in 3D</span>
                  <button
                    type="button"
                    onClick={() => setClearAnnotationsTrigger((v) => v + 1)}
                    className="px-2 py-0.5 rounded bg-[#333333] hover:bg-[#444444] text-[#CCCCCC] text-[10px]"
                  >
                    Clear Strokes
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveLeftTool('select_box')}
                    className="px-2 py-0.5 rounded bg-[#4772B3] text-white text-[10px]"
                  >
                    Done
                  </button>
                </>
              )}
              {(activeLeftTool === 'measure' || measureInfo !== null) && activeLeftTool !== 'knife_cut' && activeLeftTool !== 'loop_cut' && activeLeftTool !== 'cursor' && activeLeftTool !== 'annotate' && (
                <>
                  <span className="font-semibold text-[#38BDF8]">Measure</span>
                  {measureInfo ? (
                    <span className="font-mono text-[10px] text-[#BAE6FD]">
                      {measureInfo.distance.toFixed(3)} m (ΔX {measureInfo.dx.toFixed(2)} · ΔY {measureInfo.dy.toFixed(2)} · ΔZ {measureInfo.dz.toFixed(2)})
                    </span>
                  ) : (
                    <span className="text-[#CCCCCC]">Click 2 points in 3D</span>
                  )}
                  {measureInfo && (
                    <button
                      type="button"
                      onClick={() => setClearMeasureTrigger((v) => v + 1)}
                      className="px-2 py-0.5 rounded bg-[#333333] hover:bg-[#444444] text-[#CCCCCC] text-[10px]"
                    >
                      Clear
                    </button>
                  )}
                  {activeLeftTool === 'measure' && (
                    <button
                      type="button"
                      onClick={() => setActiveLeftTool('select_box')}
                      className="px-2 py-0.5 rounded bg-[#4772B3] text-white text-[10px]"
                    >
                      Done
                    </button>
                  )}
                </>
              )}
            </div>
          )}

          {/* Blender "Adjust Last Operation" Mini-HUD for Extrude / Inset */}
          {lastMeshOp && studioWorkspace === 'model' && (
            <div
              data-testid="adjust-last-operation-hud"
              className="absolute bottom-3 left-14 z-20 w-56 bg-[#242424]/95 border border-[#444444] rounded shadow-xl p-2 text-[10px] text-[#E5E5E5] space-y-1.5"
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#FF8800]">
                  Adjust: {lastMeshOp.op === 'extrude_out' ? 'Extrude Region' : 'Inset Faces'}
                </span>
                <button
                  type="button"
                  onClick={() => setLastMeshOp(null)}
                  className="text-[#999999] hover:text-white px-1"
                  aria-label="Close Adjust Last Operation"
                >
                  ×
                </button>
              </div>
              <StudioSlider
                label="Offset"
                value={lastMeshOp.amount}
                min={0.005}
                max={0.25}
                step={0.005}
                defaultValue={0.04}
                accentColor="#FF8800"
                formatValue={(v) => `${v.toFixed(3)} m`}
                onChange={handleAdjustLastMeshOp}
              />
            </div>
          )}
          </div>
          </ViewportFrame>
        </div>

        {/* Right: Outliner + Properties Editor + FiveM Export Readiness Validator */}
        <WorkspacePanel id="properties" label="Resize Outliner and Properties panel" defaultWidth="360px" side="right" concealed={isRightDockCollapsed}>
            <BlenderRightOutlinerAndProperties
              allowedProperties={workspaceDefinition(studioWorkspace).properties}
              contextContent={<>
                {studioWorkspace === 'extras' && (
                  <VehicleExtrasPanel model={activeCustomYftName} busy={isImporting}
                    parts={parts} geometries={customPartGeometries} onVisibilityChange={handleSetPartsVisibility} />
                )}
                <div className="flex-1 min-w-0 min-h-0 h-full" style={{ display: showEmergencyLights ? undefined : 'none' }}>
          <EmergencyLightsPanel inspection={emergencyInspection} lights={emergencyLights} selected={emergencySelected} edits={emergencyEdits}
            metaFiles={emergencyMetaAssets.map(a => a.name)}
            onRemoveMetaFile={(name) => setEmergencyMetaAssets(prev => prev.filter(a => a.name !== name))}
            elsVcf={elsVcfAsset}
            onRemoveElsVcf={() => setElsVcfAsset(null)}
            onConvertEls={handleConvertElsToNonEls}
            onPreviewElsExtras={setElsExtraPreview}
            viewportElsPick={viewportElsPick} onViewportElsPickHandled={handleViewportElsPickHandled}
            convertedSirens={recentlyConvertedSirens}
            onStatusMessage={setStatusMessage}
            nonElsShowcase={nonElsShowcase}
            onLoadNonElsShowcase={handleLoadNonElsShowcase}
            onDownloadNonElsShowcaseZip={handleDownloadNonElsShowcaseZip}
            controls={emergencyControls} onControls={handleEmergencyControls} onSaveConfiguration={handleSaveEmergencyConfiguration} onLoadConfiguration={handleLoadEmergencyConfiguration}
            playbackEnabled={emergencyPlaybackEnabled} playbackMode={emergencyPlaybackMode} onPlaybackEnabled={setEmergencyPlaybackEnabled} onPlaybackMode={setEmergencyPlaybackMode}
            playbackStrength={emergencyPlaybackStrength} onPlaybackStrength={setEmergencyPlaybackStrength}
            matchShade={emergencyMatchShade} onMatchShade={setEmergencyMatchShade}
            scanning={emergencyScanning} busy={emergencyBusy || isImporting} error={emergencyError} model={activeCustomYftName} acknowledgeShared={emergencyShared}
            onAcknowledgeShared={setEmergencyShared} onSelect={ids => { setEmergencySelected(ids); const partId = emergencyLights.find(l => ids.includes(l.id))?.partIds?.[0]; if (partId) setSelectedPartId(partId); }}
            onApply={handleEmergencyApply} onReset={() => { setEmergencyEdits({}); setEmergencyControls(EMPTY_EMERGENCY_CONTROLS); setEmergencyError(''); }} onApplyChanges={handleApplyLightChanges} onExportFullVehicle={handleExportFullVehicle}
            onClose={() => handleSelectStudioWorkspace(previousWorkspace.current === 'lights' ? 'model' : previousWorkspace.current)} onImport={() => topBarFileInputRef.current?.click()} onRescan={() => setEmergencyScanRevision(value => value + 1)} />
                </div>
                <div className="flex-1 min-w-0 min-h-0 h-full" style={{ display: showPhotoshooting ? undefined : 'none' }}>
          <PhotoStudioPanel settings={photoSettings} onChange={patch => { setPhotoSettings(value => ({ ...value, ...patch })); setPhotoError(''); setPhotoMessage(''); }}
            onOfflineSnapshot={signal => new Promise((resolve, reject) => setOfflinePhotoRequest({ id: ++photoRequestId.current, signal, resolve, reject }))}
            onView={view => { setPhotoError(''); setPhotoCameraRequest({ id: ++photoRequestId.current, view }); }}
            onClose={() => handleSelectStudioWorkspace(previousWorkspace.current === 'photoshoot' ? 'model' : previousWorkspace.current)} busy={photoBusy} error={photoError} message={photoMessage}
            selectedName={parts.find(part => part.id === photoSelectedPartId)?.boneName || ''}
            canUseBeacons={emergencyPlaybackLights(emergencyLights).length > 0 && !emergencyScanning && !emergencyBusy && !isImporting}
            onCapture={() => { setPhotoBusy(true); setPhotoError(''); setPhotoMessage(''); setPhotoCaptureRequest({ id: ++photoRequestId.current, ...photoDimensions(photoSettings), filename: photoFilename(activeCustomYftName || 'skytool_scene', photoSettings.background) }); }} />
                </div>
              </>}
              parts={parts}
              selectedPart={showPhotoshooting ? parts.find(part => part.id === photoSelectedPartId) : selectedPart}
              materials={materials}
              activeMaterial={activeMaterial}
              rigState={rigState}
              modifiers={modifiers}
              ytdEntries={ytdEntries}
              activePropTab={activePropTab}
              shadingMode={shadingMode}
              studioEnvironment={studioEnvironment}
              showOverlays={showOverlays}
              xRayMode={xRayMode}
              showCollisionWireframe={showCollisionWireframe}
              showSkeletonBones={showSkeletonBones}
              vehicleName={activeCustomYftName || 'Cube'}
              lastImportedSummary={lastImportedSummary}
              statusMessage={statusMessage}
              liveryCanvas={liveryCanvas}
              activeLiveryEntryId={activeLiveryEntryId}
              onMeshOperation={handleMeshOperation}
              onPartContextMenu={(e, partId) => {
                setContextMenu({ x: e.clientX, y: e.clientY, source: 'outliner', partId });
              }}
              onDuplicatePart={handleDuplicateSelectedPart}
              onIsolateSelectedPart={handleIsolateSelectedPart}
              onShowAllParts={handleShowAllParts}
              onRenameBone={handleRenameBone}
              onToggleCollisionWireframe={() => setShowCollisionWireframe((v) => !v)}
              onToggleSkeletonBones={() => setShowSkeletonBones((v) => !v)}
              onSelectPropTab={setActivePropTab}
              onSelectPart={showPhotoshooting ? setPhotoSelectedPartId : handleSelectPart}
              onTogglePartVisibility={handleTogglePartVisibility}
              onDeletePart={handleDeletePart}
              onUpdatePartTransform={handlePartTransformChange}
              onSelectMaterialId={setActiveMaterialId}
              onAssignPartMaterial={handleAssignPartMaterial}
              onUpdateMaterialSpec={handleUpdateMaterialSpec}
              onUpdatePartUvProjection={handleUpdatePartUvProjection}
              onUpdateRigState={handleUpdateRigState}
              onAddModifier={(type: BlenderModifierType) => {
                const labels: Record<BlenderModifierType, string> = {
                  MIRROR_X: 'Mirror (X-Axis Symmetry)',
                  SOLIDIFY_WIDEBODY: 'Solidify Extrusion',
                  SUBSURF: 'Subdivision Surface',
                  DECIMATE: 'Decimate Planar LOD',
                  BEVEL: 'Bevel Chamfer',
                  ARRAY: 'Array Linear Instance',
                };
                setModifiers((prev) => [
                  ...prev,
                  {
                    id: `mod_${Date.now()}`,
                    type,
                    name: labels[type],
                    enabled: true,
                    value:
                      type === 'SUBSURF'
                        ? 1
                        : type === 'DECIMATE'
                          ? 0.5
                          : type === 'ARRAY'
                            ? 1.5
                            : 0.04,
                  },
                ]);
              }}
              onToggleModifier={(id) =>
                setModifiers((prev) =>
                  prev.map((m) => (m.id === id ? { ...m, enabled: !m.enabled } : m))
                )
              }
              onUpdateModifierValue={(id, value) =>
                setModifiers((prev) =>
                  prev.map((m) => (m.id === id ? { ...m, value } : m))
                )
              }
              onApplyModifierToMesh={(id) => {
                const mod = modifiers.find((m) => m.id === id);
                if (!mod) return;
                if (mod.type === 'SOLIDIFY_WIDEBODY') {
                  handleMeshOperation('extrude_out', mod.value);
                } else if (mod.type === 'SUBSURF') {
                  handleMeshOperation('subdivide', mod.value);
                } else if (mod.type === 'MIRROR_X') {
                  handleMeshOperation('mirror_x');
                } else if (mod.type === 'DECIMATE') {
                  handleMeshOperation('decimate_collapse', mod.value);
                } else if (mod.type === 'ARRAY') {
                  handleMeshOperation('array_linear', mod.value);
                } else {
                  handleMeshOperation('bevel_chamfer', mod.value);
                }
              }}
              onRemoveModifier={(id) =>
                setModifiers((prev) => prev.filter((m) => m.id !== id))
              }
              onAddCustomModPart={handleAddCustomModPart}
              onUploadFiles={handleUploadFiles}
              onSelectYtdTextureEntry={handleSelectYtdTextureEntry}
              onCreateNewTexture={handleCreateNewTexture}
              onClearActiveTexture={() => {
                const entry = ytdEntries.find((item) => item.id === activeLiveryEntryId);
                if (!entry) return;
                if (normalizeTextureTarget(entry.name) === normalizeTextureTarget(activeLiveryTextureTarget || '')) clearCustomTexture();
                setYtdEntries((prev) => prev.filter((item) => item.id !== entry.id));
                setSurfaceColorEdits((prev) => Object.fromEntries(Object.entries(prev).filter(([name]) => normalizeTextureTarget(name) !== normalizeTextureTarget(entry.name))));
                setActiveLiveryEntryId(null);
                setTextureRevision((r) => r + 1);
              }}
              onTriggerExport={handleTriggerExport}
              onChangeShadingMode={setShadingMode}
              onChangeStudioEnvironment={setStudioEnvironment}
              onToggleOverlays={() => setShowOverlays((v) => !v)}
              onToggleXRay={() => setXRayMode((v) => !v)}
              onOpenUvWorkspace={() => handleSelectWorkspace('Texture Paint')}
            />
            {aiPanelVisible && (
              <details className="p-2 border-t border-black/60 bg-[#282828] shrink-0 max-h-[40%] overflow-y-auto text-[11px]">
                <summary className="cursor-pointer text-[#AAA] hover:text-white">Export validation</summary>
                <FiveMExportValidatorCard
                  readiness={fiveMExportReadiness}
                  onTriggerExport={handleTriggerExport}
                  onDownloadSourceYft={handleDownloadSourceYft}
                />
              </details>
            )}
          </WorkspacePanel>
      </main>

      {/* Legacy AiStudioBottomBar remains permanently disabled; Livery Studio V1 uses inline Generate / Preview / Apply / Cancel controls. */}

      {/* ===================================================================== */}
      {/* 4. BLENDER BOTTOM STATUS BAR (#181818)                                */}
      {/* ===================================================================== */}
      <footer className="h-10 px-3 bg-[#202020] border-t border-[#111111] flex items-center justify-between gap-3 text-[10px] text-[#AAAAAA] z-40 shrink-0 font-mono">
        <div className="flex min-w-0 items-center gap-3 truncate">
          <span role="status" data-testid="studio-status" className="text-[#CCCCCC] truncate">{statusMessage}</span>
          {isImporting && (
            <button type="button" data-testid="cancel-import" onClick={() => {
              importAbortRef.current?.abort();
              setStatusMessage('Import cancelled');
            }} className="shrink-0 px-1.5 rounded border border-[#4772B3] text-[#CCCCCC] hover:bg-[#303030]">
              Cancel Import
            </button>
          )}
          <span className="hidden lg:inline text-[#777777]">
            [LMB] Select · [RMB] Menu · [G/R/S] Transform · [Tab] Mode ·{' '}
            <button
              type="button"
              onClick={() => setShortcutsModalOpen(true)}
              className="text-[#AAAAAA] hover:text-[#FF8800] underline decoration-dotted"
            >
              [?] Shortcuts
            </button>
          </span>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {lastImportedSummary?.exportMark && (
            <span data-testid="model-export-provenance" title="SKYTOOL mark embedded in the native model" className="text-[#aaa]">
              {lastImportedSummary.exportMark}
            </span>
          )}
          <span className="hidden lg:inline">
            Objects: {parts.filter((p) => p.visible).length}/{parts.length}
          </span>
          <span className="hidden xl:inline">Verts: {totalVerts.toLocaleString()}</span>
          <span className="hidden md:inline">Tris: {totalTris.toLocaleString()}</span>
          {!!uvEditPreview?.size && <button type="button" onClick={() => handleSelectStudioWorkspace('uv')} title="Return to unsaved native UV changes" className="text-[#E5B567] hover:text-white text-[10px]">Unsaved UV</button>}
          {plateModel && (
            <button type="button" aria-label="Undo vehicle change" title={canUndoVehicleChange ? `Undo ${lastAppliedVehicleChange?.label}` : 'Undo vehicle change'}
              disabled={!canUndoVehicleChange || emergencyBusy || emergencyScanning || isImporting}
              onClick={() => void handleUndoVehicleChange()}
              className="rounded border border-[#454545] p-1.5 text-[#ddd] hover:bg-[#404040] disabled:opacity-40">
              <Undo2 size={15} />
            </button>
          )}
          <div data-testid="studio-export-actions" className="relative flex items-center font-sans">
            <button type="button" data-testid={canUndoVehicleChange ? 'export-applied-vehicle' : 'open-ready-paint-export'}
              aria-label={canUndoVehicleChange ? 'Export applied vehicle' : 'Export Ready-to-Paint'}
              title={hasLightDraft || platePreview ? 'Apply or cancel the preview before exporting.' : 'Export vehicle'}
              disabled={isImporting || photoBusy || emergencyBusy || (canUndoVehicleChange && emergencyScanning) || hasLightDraft || Boolean(platePreview)}
              onClick={() => {
                setExportMenuOpen(false);
                if (canUndoVehicleChange) void handleExportFullVehicle();
                else setShowReadyToPaintExport(true);
              }}
              className="flex items-center gap-2 rounded-l bg-[#4772B3] hover:bg-[#5684C4] text-white px-3 py-1.5 text-[11px] font-semibold disabled:opacity-40"><Download size={13} /><span>Export vehicle</span></button>
            <button type="button" aria-label="More export formats" aria-expanded={exportMenuOpen} onClick={() => { setFileMenuOpen(false); setExportMenuOpen(value => !value); }} disabled={isImporting || photoBusy} className="rounded-r border-l border-[#7193C5] bg-[#4772B3] hover:bg-[#5684C4] text-white px-1.5 py-1.5 disabled:opacity-40"><ChevronDown size={16} /></button>
            {exportMenuOpen && <div role="menu" aria-label="Export formats" className="absolute bottom-full right-0 mb-2 w-72 bg-[#282828] border border-[#484848] rounded shadow-2xl py-1 text-[11px]">
              <button
                type="button"
                role="menuitem"
                data-testid="menu-export-full-vehicle"
                disabled={!activeCustomYftName || emergencyBusy || emergencyScanning || isImporting || hasLightDraft || Boolean(platePreview)}
                onClick={() => { setExportMenuOpen(false); void handleExportFullVehicle(); }}
                className="w-full text-left px-3 py-2 hover:bg-[#4772B3] disabled:opacity-40 font-semibold text-white flex items-center justify-between gap-2"
              >
                <span>Export Full FiveM Vehicle (YFT + YTD + META)</span>
              </button>
              {canUndoVehicleChange && <button type="button" role="menuitem" className="w-full text-left px-3 py-2 hover:bg-[#4772B3] disabled:opacity-40"
                disabled={emergencyBusy || hasLightDraft || Boolean(platePreview)}
                onClick={() => { setExportMenuOpen(false); setShowReadyToPaintExport(true); }}>Export Ready-to-Paint</button>}
              <div className="my-1 border-t border-[#3D3D3D]" />
              {([
                ['glb', 'Export Binary glTF (.glb)'], ['obj', 'Export Wavefront (.obj)'], ['yft_xml', 'Export CodeWalker (.yft.xml)'], ['ytd_png', 'Save Livery Texture (.png)'], ['dds', 'Export Livery Texture (.dds)'],
              ] as const).map(([format, label]) => <button key={format} type="button" role="menuitem" className="w-full text-left px-3 py-2 hover:bg-[#4772B3]" onClick={() => { setExportMenuOpen(false); handleTriggerExport(format); }}>{label}</button>)}
            </div>}
          </div>
        </div>
      </footer>
      {showReadyToPaintExport && <ReadyToPaintExportDialog
        advancedEditCount={nativeUvSession?.edits.length || 0}
        targets={[...new Map([...(uvLayoutAnalysis?.paintableTextureTargets || []), ...(nativeUvSession?.targets || []), ...sharedSurfaceTargets.filter((target) => Object.hasOwn(surfaceColorEdits, target.textureName))].map(target => [normalizeTextureTarget(target.textureName), target])).values()]}
        editedUvTargets={[...new Set(nativeUvSession?.edits.map(edit => edit.targetTexture) || [])]}
        editedSurfaceTargets={Object.keys(surfaceColorEdits)}
        assets={originalVehicleAssets}
        activeTarget={activeLiveryTextureTarget}
        hasAppliedVehicleChanges={canUndoVehicleChange}
        hasPendingPreview={hasLightDraft || Boolean(platePreview || liveryV1Preview)}
        metaCount={emergencyMetaAssets.length}
        onExportFullVehicle={() => { void handleExportFullVehicle(); }}
        onClose={() => setShowReadyToPaintExport(false)}
        onExport={handleExportReadyToPaint}
      />}
      {contextMenu && (
        <BlenderContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          source={contextMenu.source}
          interactionMode={interactionMode}
          partName={(parts.find((p) => p.id === contextMenu.partId) || selectedPart)?.boneName || 'Cube'}
          partVisible={(parts.find((p) => p.id === contextMenu.partId) || selectedPart)?.visible ?? true}
          canDelete={parts.length > 1}
          hasClipboard={clipboardPart !== null}
          modelWorkspace={studioWorkspace === 'model'}
          onAction={handleContextMenuAction}
          onClose={() => setContextMenu(null)}
        />
      )}
      {shortcutsModalOpen && (
        <BlenderShortcutsModal onClose={() => setShortcutsModalOpen(false)} />
      )}
      {snapMenuOpen && selectedPart && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Snap Menu"
          data-testid="blender-snap-menu"
          className="fixed inset-0 z-[95] bg-black/30 flex items-center justify-center p-4"
          onClick={() => setSnapMenuOpen(false)}
        >
          <div
            role="menu"
            className="w-60 bg-[#252525] border border-[#444444] rounded shadow-2xl py-1 text-[11px] text-[#E5E5E5]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-3 py-1 border-b border-[#383838] flex items-center justify-between">
              <span className="font-semibold text-[#FF8800]">Snap (Shift+S)</span>
              <span className="text-[9px] font-mono text-[#999999]">{selectedPart.boneName}</span>
            </div>
            {(() => {
              const partBase: [number, number, number] =
                selectedPart.id === 'Cube' && !customPartGeometries.has(selectedPart.id) ? [0, 0.8, 0] : [0, 0.02, 0];
              return (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      const nextOffset = computePartOffsetForWorldTarget(cursorPosition, partBase);
                      handlePartTransformChange(selectedPart.id, nextOffset, selectedPart.rotationOffset, selectedPart.scaleMultiplier);
                      setSnapMenuOpen(false);
                      setStatusMessage(`Snapped "${selectedPart.boneName}" to 3D Cursor`);
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-[#4772B3] flex items-center justify-between"
                  >
                    <span>Selection to Cursor</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      const nextOffset = computePartOffsetForWorldTarget([0, partBase[1], 0], partBase);
                      handlePartTransformChange(selectedPart.id, nextOffset, selectedPart.rotationOffset, selectedPart.scaleMultiplier);
                      setSnapMenuOpen(false);
                      setStatusMessage(`Snapped "${selectedPart.boneName}" to World Origin`);
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-[#4772B3] flex items-center justify-between"
                  >
                    <span>Selection to World Origin</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      handleMeshOperation('snap_to_ground');
                      setSnapMenuOpen(false);
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-[#4772B3] flex items-center justify-between"
                  >
                    <span>Selection to Ground</span>
                  </button>
                  <div className="my-1 border-t border-[#383838]" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      const nextCursor = computeWorldCenterFromOffset(partBase, selectedPart.positionOffset);
                      setCursorPosition(nextCursor);
                      setSnapMenuOpen(false);
                      setStatusMessage(`Snapped 3D Cursor to "${selectedPart.boneName}"`);
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-[#4772B3] flex items-center justify-between"
                  >
                    <span>Cursor to Selected</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setCursorPosition([0, 0, 0]);
                      setSnapMenuOpen(false);
                      setStatusMessage('Reset 3D Cursor to World Origin (Shift+C)');
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-[#4772B3] flex items-center justify-between"
                  >
                    <span>Cursor to World Origin</span>
                    <span className="text-[9px] text-[#999999]">Shift+C</span>
                  </button>
                </>
              );
            })()}
          </div>
        </div>
      )}
      {renameModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Rename Object"
          className="fixed inset-0 z-[95] bg-black/50 flex items-center justify-center p-4"
          onClick={() => setRenameModal(null)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              if (renameModal.draft.trim()) {
                handleRenameBone(renameModal.partId, renameModal.draft.trim());
              }
              setRenameModal(null);
            }}
            className="w-80 bg-[#252525] border border-[#444444] rounded shadow-2xl p-3 space-y-2.5 text-[11px] text-[#E5E5E5]"
          >
            <div className="font-semibold text-[#FF8800]">Rename Object / Bone (F2)</div>
            <input
              type="text"
              autoFocus
              value={renameModal.draft}
              onChange={(e) => setRenameModal({ ...renameModal, draft: e.target.value })}
              className="w-full bg-[#181818] border border-[#4772B3] rounded px-2 py-1 text-[11px] text-white focus:outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRenameModal(null)}
                className="px-2.5 py-1 rounded bg-[#353535] hover:bg-[#444444] text-[#CCCCCC]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-2.5 py-1 rounded bg-[#4772B3] hover:bg-[#5684C4] text-white font-medium"
              >
                Rename
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
