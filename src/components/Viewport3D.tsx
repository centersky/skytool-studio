import React, { useEffect, useRef } from 'react';
import type { EmergencyLight } from '../utils/emergencyLights';
import type { ElsExtraCandidate, ElsExtraPreview } from '../utils/elsToNonEls';
import { applyEmergencyLightPreview } from '../three/emergencyLights';
import { createElsExtraOverlay, findVisibleElsExtra, ELS_EXTRA_LABEL_HEIGHT, ELS_EXTRA_LABEL_WIDTH } from '../three/elsExtraOverlay';
import { hasDecalTextureUser, isDecalTextureTarget, isVehicleDecalShader } from '../utils/vehicleTextureAlpha';
import { createEmergencyPlayback, stripEmergencyPlaybackFromExport, type EmergencyPlaybackController } from '../three/emergencyPlayback';
import { createEmergencyBloom } from '../three/emergencyBloom';
import type { EmergencyPlaybackMode } from '../utils/emergencyPlayback';
import { EMPTY_EMERGENCY_CONTROLS, type EmergencyControls } from '../utils/emergencyConfiguration';
import { applyMeshUvDraft, restoreMeshUvDrafts, type UvDraftOriginals } from '../three/uvDraft';
import {
  computeFramingTarget,
  pickClosestMarqueeCandidate,
  type MarqueePartCandidate,
  type TransformAxisConstraint,
  type TransformSpaceMode,
} from '../utils/viewportFraming';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import {
  RageMaterialSpec,
  VehiclePartSpec,
  VehicleRigState,
  YtdTextureEntry,
} from '../utils/rageFormats';
import {
  LiveryLayerPresetId,
  LiveryStampCommand,
  PhotoshopLiveryLayer,
  StudioEnvironmentId,
} from '../utils/vehiclePresets';
import { findExactTexture, getBoundLiveryImage } from '../utils/textureBinding';
import { bindImportedTextureMaterial, configureVehicleColorPreview } from '../three/textureMaterials';
import { readStaticGltf } from '../three/gltfImport';
import { ParsedYftPartGeometry } from '../utils/yftMeshParser';
import { BlenderInteractionMode } from '../utils/blenderMeshOps';
import {
  createCarbonWeaveTexture,
  createTireTreadTexture,
  renderLiveryToCanvas,
} from '../three/proceduralTextures';
import {
  applyPartUvProjectionToMesh,
  buildProceduralVehicleRig,
  disposeVehicleScene,
  BuiltVehicleSceneNodes,
  extractMergedPartPositionsAndNormals,
  syncThreeMaterialWithSpec,
  updateBlenderEditModeOverlay,
  updateSollumzCollisionAndSkeletonOverlays,
  updateUvSeamOverlay,
  updateVehicleRigKinematics,
} from '../three/vehicleBuilder';
import {
  classifyTriangleVehiclePanel,
  DEFAULT_LIVERY_TEXTURE_TRANSFORM,
  LiveryTextureTransform,
  VehiclePanelId,
  VehicleUvLayoutAnalysis,
} from '../utils/liveryUvMapper';
import { encodeRgbaToDdsBinary } from '../utils/liveryKnowledgeLibrary';
import { exportSceneToWavefrontObj } from '../three/sceneExport';
import { SKYTOOL_EXPORT_MARK } from '../utils/skytoolExportMark';
import { findUvIslandForTriangle } from '../utils/uvTopology';
import { normalizeTextureTarget } from '../utils/uvTemplateRenderer';
import { createPhotoStage, photoSubjectBounds, fitPhotoCamera, withoutPhotoHelpers, capturePhotoPng } from '../three/photoStudio';
import { withPhotoStageView } from '../three/photoStageVisibility';
import { createPhotoLook } from '../three/photoLook';
import type { OfflinePhotoRequest } from '../utils/offlinePhotoClient';
import { photoDimensions, type PhotoSettings, type PhotoCameraRequest, type PhotoCaptureRequest } from '../utils/photoStudio';
import { buildPlatePreview, type PlatePreview, type PlateSurface } from '../three/licensePlatePreview';

export type CameraPresetId = 'perspective' | 'front' | 'side' | 'rear' | 'top' | 'wheel';
export type ShadingModeId = 'pbr' | 'clay' | 'uv_checker' | 'wireframe';
export type GizmoModeId = 'select' | 'translate' | 'rotate' | 'scale';

export interface LiveryViewCaptureRequest {
  id: number;
  resolve: (views: { front: string; side: string; rear: string }) => void;
  reject: (error: Error) => void;
}

interface Viewport3DProps {
  photoSettings?: PhotoSettings | null;
  photoCameraRequest?: PhotoCameraRequest | null;
  photoCaptureRequest?: PhotoCaptureRequest | null;
  onPhotoComplete?: (error: string | null) => void;
  offlinePhotoRequest?: OfflinePhotoRequest | null;
  liveryCaptureRequest?: LiveryViewCaptureRequest | null;
  elsExtraPreview?: ElsExtraPreview[] | null;
  elsExtraCandidates?: ElsExtraCandidate[];
  onPickElsExtra?: (bone: string) => void;
  platePreview?: PlatePreview | null;
  onPickPlateSurface?: (surface: PlateSurface) => void;
  onPlatePreviewError?: (error: string) => void;
  plateCameraRequest?: { side: 'front' | 'rear' } | null;
  emergencyPlaybackEnabled?: boolean;
  emergencyPlaybackMode?: EmergencyPlaybackMode;
  emergencyPlaybackStrength?: number;
  emergencyControls?: EmergencyControls;
  emergencyLights?: EmergencyLight[];
  emergencyEdits?: Record<string, string>;
  emergencySelected?: string[];
  emergencyMatchShade?: boolean;
  onSelectEmergencyPart?: (partId: string, additive: boolean) => void;
  uvEditPreview?: import('../utils/visualUv').UvPreview | null;
  uvEditSelection?: import('../utils/visualUv').VisualUvIsland | null;
  onSelectUvTriangle?: (hit: { partId: string; triangleIndex: number }) => void;
  parts: VehiclePartSpec[];
  materials: Record<string, RageMaterialSpec>;
  rigState: VehicleRigState;
  selectedPartId: string;
  interactionMode: BlenderInteractionMode;
  cameraPreset: CameraPresetId;
  shadingMode: ShadingModeId;
  gizmoMode: GizmoModeId;
  liveryPreset: LiveryLayerPresetId;
  stamps: LiveryStampCommand[];
  photoshopLayers?: PhotoshopLiveryLayer[];
  studioEnvironment?: StudioEnvironmentId;
  showOverlays?: boolean;
  showWheels?: boolean;
  xRayMode?: boolean;
  showUvSeamGrid?: boolean;
  showCollisionWireframe?: boolean;
  showSkeletonBones?: boolean;
  ytdEntries?: YtdTextureEntry[];
  customTextureBinding: { image: HTMLImageElement; targetTextureName: string | null } | null;
  activeLiveryTextureTarget?: string | null;
  liveryStudioPreview?: { image: HTMLImageElement; targetTextureName: string } | null;
  textureTransform?: LiveryTextureTransform;
  uvLayoutAnalysis?: VehicleUvLayoutAnalysis | null;
  showBodyUvTemplates?: boolean;
  customPartGeometries: Map<string, ParsedYftPartGeometry>;
  geometryRevision: number;
  importedGlbFile: File | null;
  exportName?: string;
  exportTrigger: { format: 'glb' | 'obj' | 'yft_xml' | 'ytd_png' | 'dds'; timestamp: number } | null;
  onSelectPart: (partId: string) => void;
  onSelectPanel?: (panelId: VehiclePanelId) => void;
  onSelectUvIsland?: (islandId: string | null) => void;
  onPartTransformChange: (
    partId: string,
    posOffset: [number, number, number],
    rotOffset: [number, number, number],
    scaleMult: [number, number, number]
  ) => void;
  onSelectedMeshUpdated: (
    liveryCanvas: HTMLCanvasElement,
    selectedMeshPositions: Float32Array,
    selectedMeshNormals: Float32Array
  ) => void;
  onExportComplete: (message: string) => void;
  onDropFiles: (files: FileList) => void;
  onContextMenuRequest?: (req: { x: number; y: number; partId: string | null }) => void;
  activeLeftTool?: string;
  snapEnabled?: boolean;
  transformSpace?: TransformSpaceMode;
  transformAxis?: TransformAxisConstraint;
  cursorPosition?: [number, number, number];
  onCursorChange?: (pos: [number, number, number]) => void;
  loopCutAxis?: 'x' | 'y' | 'z';
  onLoopCutCommit?: (axis: 'x' | 'y' | 'z', localOffset: number) => void;
  onKnifeCutCommit?: (
    pointA: [number, number, number],
    pointB: [number, number, number],
    viewDir: [number, number, number]
  ) => void;
  onMeasureChange?: (info: { distance: number; dx: number; dy: number; dz: number } | null) => void;
  clearAnnotationsTrigger?: number;
  clearMeasureTrigger?: number;
  frameSelectedTrigger?: number;
}

const _targetCameraPos = new THREE.Vector3(3.8, 1.85, 4.2);
const _targetLookAt = new THREE.Vector3(0, 0.55, 0);

export const Viewport3D: React.FC<Viewport3DProps> = ({
  photoSettings = null, photoCameraRequest = null, photoCaptureRequest = null, onPhotoComplete, offlinePhotoRequest = null, liveryCaptureRequest = null,
  emergencyPlaybackEnabled = false, emergencyPlaybackMode = 'flashing', emergencyPlaybackStrength = 2,
  emergencyControls = EMPTY_EMERGENCY_CONTROLS,
  emergencyLights = [], emergencyEdits = {}, emergencySelected = [], emergencyMatchShade = false, onSelectEmergencyPart,
  elsExtraPreview = null, elsExtraCandidates, onPickElsExtra,
  platePreview = null, onPickPlateSurface, onPlatePreviewError, plateCameraRequest = null,
  uvEditPreview = null, uvEditSelection = null, onSelectUvTriangle,
  parts,
  materials,
  rigState,
  selectedPartId,
  interactionMode,
  cameraPreset,
  shadingMode,
  gizmoMode,
  liveryPreset,
  stamps,
  photoshopLayers = [],
  studioEnvironment = 'blender_dark',
  showOverlays = true,
  showWheels = true,
  xRayMode = false,
  showUvSeamGrid = false,
  showCollisionWireframe = false,
  showSkeletonBones = false,
  ytdEntries = [],
  customTextureBinding,
  activeLiveryTextureTarget = null,
  liveryStudioPreview = null,
  textureTransform = DEFAULT_LIVERY_TEXTURE_TRANSFORM,
  uvLayoutAnalysis = null,
  showBodyUvTemplates = false,
  customPartGeometries,
  geometryRevision,
  importedGlbFile,
  exportName = 'blender_scene',
  exportTrigger,
  onSelectPart,
  onSelectPanel,
  onSelectUvIsland,
  onPartTransformChange,
  onSelectedMeshUpdated,
  onExportComplete,
  onDropFiles,
  onContextMenuRequest,
  activeLeftTool = 'select_box',
  snapEnabled = false,
  transformSpace = 'world',
  transformAxis = 'all',
  cursorPosition = [0, 0, 0],
  onCursorChange,
  loopCutAxis = 'x',
  onLoopCutCommit,
  onKnifeCutCommit,
  onMeasureChange,
  clearAnnotationsTrigger = 0,
  clearMeasureTrigger = 0,
  frameSelectedTrigger = 0,
}) => {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const elsExtraLabelsRef = useRef(new Map<string, SVGGElement>());
  const elsExtraLeadersRef = useRef(new Map<string, SVGGElement>());
  const elsExtraBones = React.useMemo(() =>
    new Map(elsExtraCandidates?.map(({ bone }) => [bone.toLowerCase(), bone])), [elsExtraCandidates]);
  const [marqueeBox, setMarqueeBox] = React.useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);

  const customTextureImage = getBoundLiveryImage(customTextureBinding, activeLiveryTextureTarget);
  const stateRef = useRef({
    photoSettings,
    onSelectEmergencyPart,
    emergencyLights,
    elsExtraPreview,
    elsExtraBones,
    onPickElsExtra,
    onPickPlateSurface,
    uvEditPreview,
    onSelectUvTriangle,
    parts,
    materials,
    rigState,
    selectedPartId,
    interactionMode,
    cameraPreset,
    shadingMode,
    gizmoMode,
    liveryPreset,
    stamps,
    photoshopLayers,
    studioEnvironment,
    showOverlays,
    showWheels,
    xRayMode,
    showUvSeamGrid,
    ytdEntries,
    customTextureBinding,
    customTextureImage,
    textureTransform,
    customPartGeometries,
    geometryRevision,
    onSelectPart,
    onSelectPanel,
    onSelectUvIsland,
    uvLayoutAnalysis,
    showBodyUvTemplates,
    onPartTransformChange,
    onSelectedMeshUpdated,
    onContextMenuRequest,
    activeLeftTool,
    snapEnabled,
    cursorPosition,
    onCursorChange,
    loopCutAxis,
    onLoopCutCommit,
    onKnifeCutCommit,
    onMeasureChange,
  });
  stateRef.current = {
    photoSettings,
    onSelectEmergencyPart,
    emergencyLights,
    elsExtraPreview,
    elsExtraBones,
    onPickElsExtra,
    onPickPlateSurface,
    uvEditPreview,
    onSelectUvTriangle,
    parts,
    materials,
    rigState,
    selectedPartId,
    interactionMode,
    cameraPreset,
    shadingMode,
    gizmoMode,
    liveryPreset,
    stamps,
    photoshopLayers,
    studioEnvironment,
    showOverlays,
    showWheels,
    xRayMode,
    showUvSeamGrid,
    ytdEntries,
    customTextureBinding,
    customTextureImage,
    textureTransform,
    customPartGeometries,
    geometryRevision,
    onSelectPart,
    onSelectPanel,
    onSelectUvIsland,
    uvLayoutAnalysis,
    showBodyUvTemplates,
    onPartTransformChange,
    onSelectedMeshUpdated,
    onContextMenuRequest,
    activeLeftTool,
    snapEnabled,
    cursorPosition,
    onCursorChange,
    loopCutAxis,
    onLoopCutCommit,
    onKnifeCutCommit,
    onMeasureChange,
  };

  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const orbitRef = useRef<OrbitControls | null>(null);
  const drawRef = useRef<(() => void) | null>(null);
  const photoStageRef = useRef<ReturnType<typeof createPhotoStage> | null>(null);
  const photoLookRef = useRef<ReturnType<typeof createPhotoLook> | null>(null);
  const photoLightRef = useRef<number | null>(null);
  const editorLightsRef = useRef<THREE.Light[]>([]);
  const photoSessionRef = useRef<{ camera: THREE.PerspectiveCamera; target: THREE.Vector3; min: number; max: number; damping: boolean; transitioning: boolean; background: THREE.Scene['background']; fog: THREE.Scene['fog'] } | null>(null);
  const photoCaptureIdRef = useRef(0);
  const offlinePhotoIdRef = useRef(0);
  const photoTextureDecodeReadyRef = useRef(true);
  const photoCameraIdRef = useRef(0);
  const overlaysGroupRef = useRef<THREE.Group | null>(null);
  const cursorGroupRef = useRef<THREE.Group | null>(null);
  const annotationsGroupRef = useRef<THREE.Group | null>(null);
  const measureGroupRef = useRef<THREE.Group | null>(null);
  const cutPreviewGroupRef = useRef<THREE.Group | null>(null);
  const resetCutStateRef = useRef<(() => void) | null>(null);
  const resetMeasureStateRef = useRef<(() => void) | null>(null);
  const nodesRef = useRef<BuiltVehicleSceneNodes | null>(null);
  const uvDraftOriginalsRef = useRef<UvDraftOriginals>(new Map());
  const transformControlsRef = useRef<TransformControls | null>(null);
  const liveryCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const liveryTextureRef = useRef<THREE.CanvasTexture | null>(null);
  const carbonTextureRef = useRef<THREE.CanvasTexture | null>(null);
  const tireTextureRef = useRef<THREE.CanvasTexture | null>(null);
  const ytdTexturesMapRef = useRef<Map<string, THREE.Texture>>(new Map());
  const targetLiveryTexturesRef = useRef(new Map<string, { canvas: HTMLCanvasElement; texture: THREE.CanvasTexture }>());
  const [ytdTexLoadedCount, setYtdTexLoadedCount] = React.useState(0);
  const selectionBoxHelperRef = useRef<THREE.BoxHelper | null>(null);
  const isTransformDraggingRef = useRef(false);
  const cameraPresetTransitionRef = useRef(false);
  const currentBuildSignatureRef = useRef<string>('');
  const dirtyFramesRef = useRef<number>(2);
  const emergencyPlaybackRef = useRef<EmergencyPlaybackController | null>(null);
  const emergencyBloomRef = useRef<ReturnType<typeof createEmergencyBloom> | null>(null);
  const bloomProfileRef = useRef('');
  const emergencyPlaybackStartedRef = useRef(0);

  // 1. Initialize WebGLRenderer, Studio Scene, Lights, Floor & Controls ONCE
  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    const isHeadless =
      navigator.webdriver || /HeadlessChrome/i.test(navigator.userAgent);

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#3D3D3D');
    scene.fog = new THREE.FogExp2('#3D3D3D', 0.018);
    sceneRef.current = scene;
    const elsExtraOverlay = createElsExtraOverlay();
    scene.add(elsExtraOverlay.group);

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 150);
    cameraRef.current = camera;
    camera.position.set(3.8, 1.85, 4.2);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isHeadless,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    rendererRef.current = renderer;
    renderer.setSize(width, height);
    renderer.setPixelRatio(isHeadless ? 1 : Math.min(window.devicePixelRatio, 2));
    configureVehicleColorPreview(renderer);
    renderer.shadowMap.enabled = !isHeadless;
    renderer.shadowMap.type = THREE.PCFShadowMap;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Use the same neutral color pipeline in interactive and automated previews.
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    const environment = pmremGenerator.fromScene(room, 0.04);
    scene.environment = environment.texture;
    scene.environmentIntensity = 0.45;
    room.dispose();
    pmremGenerator.dispose();

    RectAreaLightUniformsLib.init();

    const hemiLight = new THREE.HemisphereLight('#FFFFFF', '#292929', 0.9);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#FFFFFF', 2);
    keyLight.position.set(5.5, 8.5, 6.0);
    if (!isHeadless) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 25;
      const d = 4.2;
      keyLight.shadow.camera.left = -d;
      keyLight.shadow.camera.right = d;
      keyLight.shadow.camera.top = d;
      keyLight.shadow.camera.bottom = -d;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#FFFFFF', 0.7);
    rimLight.position.set(-6.0, 4.5, -5.5);
    scene.add(rimLight);

    const softbox = new THREE.RectAreaLight('#FFFFFF', 2, 5.0, 2.2);
    softbox.position.set(0, 4.2, 0);
    softbox.lookAt(0, 0.5, 0);
    scene.add(softbox);
    editorLightsRef.current = [hemiLight, keyLight, rimLight, softbox];

    // Authentic Blender 3D Viewport Floor Grid, Red X / Green Y Coordinate Axes, 3D Cursor & Scene Gizmos
    const overlaysGroup = new THREE.Group();
    overlaysGroup.name = 'blender_viewport_overlays';
    overlaysGroupRef.current = overlaysGroup;
    scene.add(overlaysGroup);

    const gridHelper = new THREE.GridHelper(24, 24, '#525252', '#474747');
    gridHelper.position.y = 0.0;
    overlaysGroup.add(gridHelper);

    // Red X Axis Line (#E23D49) & Green Y Axis Line (#63B62A)
    const xAxisGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-12, 0.003, 0),
      new THREE.Vector3(12, 0.003, 0),
    ]);
    const xAxisLine = new THREE.Line(
      xAxisGeo,
      new THREE.LineBasicMaterial({ color: '#E23D49', linewidth: 2 })
    );
    overlaysGroup.add(xAxisLine);

    const yAxisGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0.003, -12),
      new THREE.Vector3(0, 0.003, 12),
    ]);
    const yAxisLine = new THREE.Line(
      yAxisGeo,
      new THREE.LineBasicMaterial({ color: '#63B62A', linewidth: 2 })
    );
    overlaysGroup.add(yAxisLine);

    // Blender 3D Cursor (movable via Cursor tool, reset via Shift+C)
    const cursorGroup = new THREE.Group();
    cursorGroup.name = 'blender_3d_cursor';
    cursorGroupRef.current = cursorGroup;
    const cursorRingGeo = new THREE.RingGeometry(0.14, 0.175, 24);
    cursorRingGeo.rotateX(-Math.PI / 2);
    const cursorRing = new THREE.Mesh(
      cursorRingGeo,
      new THREE.MeshBasicMaterial({ color: '#EF4444', side: THREE.DoubleSide })
    );
    cursorRing.position.y = 0.006;
    cursorGroup.add(cursorRing);

    const cursorInnerGeo = new THREE.RingGeometry(0.11, 0.14, 16);
    cursorInnerGeo.rotateX(-Math.PI / 2);
    const cursorInner = new THREE.Mesh(
      cursorInnerGeo,
      new THREE.MeshBasicMaterial({ color: '#FFFFFF', side: THREE.DoubleSide })
    );
    cursorInner.position.y = 0.005;
    cursorGroup.add(cursorInner);

    const cursorCrossGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-0.24, 0.007, 0), new THREE.Vector3(0.24, 0.007, 0),
      new THREE.Vector3(0, 0.007, -0.24), new THREE.Vector3(0, 0.007, 0.24),
      new THREE.Vector3(0, -0.18, 0), new THREE.Vector3(0, 0.18, 0),
    ]);
    cursorGroup.add(new THREE.LineSegments(cursorCrossGeo, new THREE.LineBasicMaterial({ color: '#E5E5E5', transparent: true, opacity: 0.85 })));
    overlaysGroup.add(cursorGroup);

    const annotationsGroup = new THREE.Group();
    annotationsGroup.userData.editorOverlay = true;
    annotationsGroupRef.current = annotationsGroup;
    scene.add(annotationsGroup);

    const measureGroup = new THREE.Group();
    measureGroup.userData.editorOverlay = true;
    measureGroupRef.current = measureGroup;
    scene.add(measureGroup);

    const cutPreviewGroup = new THREE.Group();
    cutPreviewGroup.userData.editorOverlay = true;
    cutPreviewGroupRef.current = cutPreviewGroup;
    scene.add(cutPreviewGroup);

    // Blender Point Light Wireframe Gizmo in Scene
    const lightGizmoGroup = new THREE.Group();
    lightGizmoGroup.position.set(2.4, 2.6, 1.8);
    const lightBulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.07, 12, 12),
      new THREE.MeshBasicMaterial({ color: '#181818', wireframe: true })
    );
    lightGizmoGroup.add(lightBulb);
    const lightStalkGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, -2.6, 0),
    ]);
    lightGizmoGroup.add(
      new THREE.Line(
        lightStalkGeo,
        new THREE.LineBasicMaterial({ color: '#222222', transparent: true, opacity: 0.6 })
      )
    );
    overlaysGroup.add(lightGizmoGroup);

    // Soft radial contact shadow under active object
    const shadowCanvas = document.createElement('canvas');
    shadowCanvas.width = 128;
    shadowCanvas.height = 128;
    const sCtx = shadowCanvas.getContext('2d');
    if (sCtx) {
      const grad = sCtx.createRadialGradient(64, 64, 10, 64, 64, 60);
      grad.addColorStop(0, 'rgba(0,0,0,0.55)');
      grad.addColorStop(0.65, 'rgba(0,0,0,0.22)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      sCtx.fillStyle = grad;
      sCtx.fillRect(0, 0, 128, 128);
    }
    const shadowTex = new THREE.CanvasTexture(shadowCanvas);
    const contactShadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 5.6),
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.65,
      })
    );
    contactShadowPlane.rotation.x = -Math.PI / 2;
    contactShadowPlane.position.y = 0.002;
    contactShadowPlane.userData.editorOverlay = true;
    scene.add(contactShadowPlane);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const liveryCanvas = document.createElement('canvas');
    liveryCanvas.width = 1024;
    liveryCanvas.height = 1024;
    liveryCanvasRef.current = liveryCanvas;

    const liveryTex = new THREE.CanvasTexture(liveryCanvas);
    liveryTex.colorSpace = THREE.SRGBColorSpace;
    liveryTex.wrapS = THREE.RepeatWrapping;
    liveryTex.wrapT = THREE.RepeatWrapping;
    liveryTex.anisotropy = maxAniso;
    liveryTextureRef.current = liveryTex;

    const carbonTex = createCarbonWeaveTexture(maxAniso);
    carbonTextureRef.current = carbonTex;

    const tireTex = createTireTreadTexture(maxAniso);
    tireTextureRef.current = tireTex;

    const built = buildProceduralVehicleRig(
      stateRef.current.rigState.presetId,
      stateRef.current.parts,
      stateRef.current.materials,
      liveryTex,
      carbonTex,
      tireTex,
      stateRef.current.customPartGeometries
    );
    currentBuildSignatureRef.current = `${stateRef.current.rigState.presetId}_${stateRef.current.geometryRevision}`;
    nodesRef.current = built;
    scene.add(built.rootGroup);

    const boxHelper = new THREE.BoxHelper(built.rootGroup, 0xf59e0b);
    boxHelper.visible = true;
    selectionBoxHelperRef.current = boxHelper;
    scene.add(boxHelper);

    const orbitControls = new OrbitControls(camera, renderer.domElement);
    orbitRef.current = orbitControls;
    orbitControls.enableDamping = true;
    orbitControls.dampingFactor = 0.07;
    // Allow the full viewing sphere, including underneath the vehicle.
    orbitControls.maxPolarAngle = Math.PI;
    orbitControls.minDistance = 1.4;
    orbitControls.maxDistance = 18;
    orbitControls.target.set(0, 0.55, 0);
    orbitControls.addEventListener('change', () => {
      dirtyFramesRef.current = Math.max(dirtyFramesRef.current, 2);
    });

    const transformControls = new TransformControls(camera, renderer.domElement);
    transformControls.setSize(0.75);
    transformControlsRef.current = transformControls;
    const gizmoHelper = transformControls.getHelper();
    scene.add(gizmoHelper);

    transformControls.addEventListener('change', () => {
      dirtyFramesRef.current = Math.max(dirtyFramesRef.current, 2);
    });

    transformControls.addEventListener('dragging-changed', (event) => {
      const dragging = Boolean(event.value);
      isTransformDraggingRef.current = dragging;
      orbitControls.enabled = !dragging;
      dirtyFramesRef.current = 2;

      if (!dragging && transformControls.object && nodesRef.current) {
        const obj = transformControls.object;
        const partId = obj.userData.partId;
        const basePos = nodesRef.current.partBasePositions.get(partId);
        if (partId && basePos) {
          const posOffset: [number, number, number] = [
            Number((obj.position.x - basePos.x).toFixed(3)),
            Number((obj.position.y - basePos.y - stateRef.current.rigState.rideHeight).toFixed(3)),
            Number((obj.position.z - basePos.z).toFixed(3)),
          ];
          const rotOffset: [number, number, number] = [
            Number(THREE.MathUtils.radToDeg(obj.rotation.x).toFixed(1)),
            Number(THREE.MathUtils.radToDeg(obj.rotation.y).toFixed(1)),
            Number(THREE.MathUtils.radToDeg(obj.rotation.z).toFixed(1)),
          ];
          const scaleMult: [number, number, number] = [
            Number(obj.scale.x.toFixed(2)),
            Number(obj.scale.y.toFixed(2)),
            Number(obj.scale.z.toFixed(2)),
          ];
          stateRef.current.onPartTransformChange(partId, posOffset, rotOffset, scaleMult);
        }
      }
    });

    const raycaster = new THREE.Raycaster();
    const pointerDownPos = new THREE.Vector2();
    const mouseNormalized = new THREE.Vector2();
    const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

    const clearGroupChildren = (group: THREE.Group | null) => {
      if (!group) return;
      while (group.children.length > 0) {
        const child = group.children[0];
        group.remove(child);
        if (child instanceof THREE.Mesh || child instanceof THREE.Line || child instanceof THREE.LineSegments) {
          child.geometry.dispose();
          const mat = child.material;
          if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
          else mat.dispose();
        }
      }
    };

    const collectVisibleMeshes = (preferSelected = false): THREE.Mesh[] => {
      if (!nodesRef.current) return [];
      if (preferSelected) {
        const selGrp = nodesRef.current.partGroups.get(stateRef.current.selectedPartId);
        const selMeshes = nodesRef.current.partMeshes.get(stateRef.current.selectedPartId);
        if (selGrp && selGrp.visible && selMeshes?.length) return [...selMeshes];
      }
      const list: THREE.Mesh[] = [];
      nodesRef.current.partMeshes.forEach((meshes, partId) => {
        const grp = nodesRef.current?.partGroups.get(partId);
        if (grp && grp.visible) list.push(...meshes);
      });
      return list;
    };

    const raycastSurfaceOrPlane = (clientX: number, clientY: number, preferSelected = false): { point: THREE.Vector3; hits: THREE.Intersection[] } | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      mouseNormalized.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      mouseNormalized.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(mouseNormalized, camera);
      const hits = raycaster.intersectObjects(collectVisibleMeshes(preferSelected), false);
      if (hits.length > 0) {
        return { point: hits[0].point.clone(), hits };
      }
      const targetPt = new THREE.Vector3();
      if (raycaster.ray.intersectPlane(floorPlane, targetPt)) {
        return { point: targetPt, hits: [] };
      }
      const fallbackCenter = new THREE.Vector3(0, 0.55, 0);
      const selGrp = nodesRef.current?.partGroups.get(stateRef.current.selectedPartId);
      if (selGrp) selGrp.getWorldPosition(fallbackCenter);
      const viewNormal = new THREE.Vector3();
      camera.getWorldDirection(viewNormal);
      const camPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(viewNormal, fallbackCenter);
      if (raycaster.ray.intersectPlane(camPlane, targetPt)) {
        return { point: targetPt, hits: [] };
      }
      return null;
    };

    let activeAnnotationLine: THREE.Line | null = null;
    let activeAnnotationPoints: THREE.Vector3[] = [];
    let marqueeOrigin: { x: number; y: number } | null = null;
    let measureStart: THREE.Vector3 | null = null;
    let measureComplete = false;
    let knifeStartWorld: THREE.Vector3 | null = null;
    let loopPreviewAxis: 'x' | 'y' | 'z' = 'x';
    let loopPreviewOffset = 0;
    let loopPreviewValid = false;

    const renderMeasureVisual = (start: THREE.Vector3, end: THREE.Vector3) => {
      clearGroupChildren(measureGroup);
      const lineGeo = new THREE.BufferGeometry().setFromPoints([start, end]);
      const line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: '#38BDF8', depthTest: false }));
      line.renderOrder = 999;
      line.userData.editorOverlay = true;
      measureGroup.add(line);
      const dotGeo = new THREE.SphereGeometry(0.035, 10, 10);
      const dotMat = new THREE.MeshBasicMaterial({ color: '#38BDF8', depthTest: false });
      for (const pt of [start, end]) {
        const dot = new THREE.Mesh(dotGeo.clone(), dotMat.clone());
        dot.position.copy(pt);
        dot.renderOrder = 999;
        dot.userData.editorOverlay = true;
        measureGroup.add(dot);
      }
      dotGeo.dispose();
      dotMat.dispose();
      const dx = Math.abs(end.x - start.x);
      const dy = Math.abs(end.y - start.y);
      const dz = Math.abs(end.z - start.z);
      stateRef.current.onMeasureChange?.({
        distance: start.distanceTo(end),
        dx,
        dy,
        dz,
      });
      dirtyFramesRef.current = Math.max(dirtyFramesRef.current, 2);
    };

    const renderKnifePreview = (start: THREE.Vector3, end: THREE.Vector3) => {
      clearGroupChildren(cutPreviewGroup);
      const lineGeo = new THREE.BufferGeometry().setFromPoints([start, end]);
      const line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: '#FF6B35', depthTest: false }));
      line.renderOrder = 999;
      line.userData.editorOverlay = true;
      cutPreviewGroup.add(line);
      const dotGeo = new THREE.SphereGeometry(0.032, 10, 10);
      for (const [pt, col] of [[start, '#FACC15'], [end, '#FF6B35']] as const) {
        const dot = new THREE.Mesh(dotGeo.clone(), new THREE.MeshBasicMaterial({ color: col, depthTest: false }));
        dot.position.copy(pt);
        dot.renderOrder = 999;
        dot.userData.editorOverlay = true;
        cutPreviewGroup.add(dot);
      }
      dotGeo.dispose();
      dirtyFramesRef.current = Math.max(dirtyFramesRef.current, 2);
    };

    const renderLoopPreview = (grp: THREE.Group, axis: 'x' | 'y' | 'z', localPos: number) => {
      clearGroupChildren(cutPreviewGroup);
      const box = new THREE.Box3();
      const meshes = nodesRef.current?.partMeshes.get(stateRef.current.selectedPartId) || [];
      for (const m of meshes) {
        m.geometry.computeBoundingBox();
        if (m.geometry.boundingBox) box.union(m.geometry.boundingBox);
      }
      if (box.isEmpty()) return;
      const pad = 0.02;
      const minX = box.min.x - pad, maxX = box.max.x + pad;
      const minY = box.min.y - pad, maxY = box.max.y + pad;
      const minZ = box.min.z - pad, maxZ = box.max.z + pad;
      const pts: THREE.Vector3[] =
        axis === 'x'
          ? [
              new THREE.Vector3(localPos, minY, minZ),
              new THREE.Vector3(localPos, maxY, minZ),
              new THREE.Vector3(localPos, maxY, maxZ),
              new THREE.Vector3(localPos, minY, maxZ),
              new THREE.Vector3(localPos, minY, minZ),
            ]
          : axis === 'y'
            ? [
                new THREE.Vector3(minX, localPos, minZ),
                new THREE.Vector3(maxX, localPos, minZ),
                new THREE.Vector3(maxX, localPos, maxZ),
                new THREE.Vector3(minX, localPos, maxZ),
                new THREE.Vector3(minX, localPos, minZ),
              ]
            : [
                new THREE.Vector3(minX, minY, localPos),
                new THREE.Vector3(maxX, minY, localPos),
                new THREE.Vector3(maxX, maxY, localPos),
                new THREE.Vector3(minX, maxY, localPos),
                new THREE.Vector3(minX, minY, localPos),
              ];
      grp.updateMatrixWorld();
      const worldPts = pts.map((p) => p.applyMatrix4(grp.matrixWorld));
      const loopGeo = new THREE.BufferGeometry().setFromPoints(worldPts);
      const loopLine = new THREE.Line(loopGeo, new THREE.LineBasicMaterial({ color: '#FACC15', depthTest: false }));
      loopLine.renderOrder = 999;
      loopLine.userData.editorOverlay = true;
      cutPreviewGroup.add(loopLine);
      dirtyFramesRef.current = Math.max(dirtyFramesRef.current, 2);
    };

    resetCutStateRef.current = () => {
      knifeStartWorld = null;
      loopPreviewValid = false;
      clearGroupChildren(cutPreviewGroup);
      dirtyFramesRef.current = Math.max(dirtyFramesRef.current, 2);
    };

    resetMeasureStateRef.current = () => {
      measureStart = null;
      measureComplete = false;
      clearGroupChildren(measureGroup);
      stateRef.current.onMeasureChange?.(null);
      dirtyFramesRef.current = Math.max(dirtyFramesRef.current, 2);
    };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos.set(e.clientX, e.clientY);
      cameraPresetTransitionRef.current = false;
      dirtyFramesRef.current = Math.max(dirtyFramesRef.current, 2);

      const tool = stateRef.current.activeLeftTool;
      if (e.button === 0 && !stateRef.current.photoSettings && tool === 'select_box' && e.shiftKey) {
        orbitControls.enabled = false;
        const rect = renderer.domElement.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        marqueeOrigin = { x, y };
        setMarqueeBox({ x1: x, y1: y, x2: x, y2: y });
        return;
      }
      if (e.button === 0 && !stateRef.current.photoSettings && tool === 'annotate') {
        orbitControls.enabled = false;
        const picked = raycastSurfaceOrPlane(e.clientX, e.clientY, false);
        if (picked) {
          activeAnnotationPoints = [picked.point];
          const geo = new THREE.BufferGeometry().setFromPoints([picked.point, picked.point.clone().add(new THREE.Vector3(0.001, 0, 0))]);
          activeAnnotationLine = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: '#FF8800', depthTest: false }));
          activeAnnotationLine.renderOrder = 998;
          activeAnnotationLine.userData.editorOverlay = true;
          annotationsGroup.add(activeAnnotationLine);
        }
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (stateRef.current.photoSettings || isTransformDraggingRef.current) return;
      const tool = stateRef.current.activeLeftTool;

      if (marqueeOrigin) {
        const rect = renderer.domElement.getBoundingClientRect();
        setMarqueeBox({
          x1: marqueeOrigin.x,
          y1: marqueeOrigin.y,
          x2: e.clientX - rect.left,
          y2: e.clientY - rect.top,
        });
        return;
      }

      if (tool === 'annotate' && activeAnnotationLine) {
        const picked = raycastSurfaceOrPlane(e.clientX, e.clientY, false);
        if (picked) {
          const last = activeAnnotationPoints[activeAnnotationPoints.length - 1];
          if (!last || last.distanceTo(picked.point) >= 0.025) {
            activeAnnotationPoints.push(picked.point);
            activeAnnotationLine.geometry.dispose();
            activeAnnotationLine.geometry = new THREE.BufferGeometry().setFromPoints(activeAnnotationPoints);
            dirtyFramesRef.current = Math.max(dirtyFramesRef.current, 2);
          }
        }
        return;
      }

      if (tool === 'measure' && measureStart && !measureComplete) {
        const picked = raycastSurfaceOrPlane(e.clientX, e.clientY, false);
        if (picked) renderMeasureVisual(measureStart, picked.point);
        return;
      }

      if (tool === 'knife_cut' && knifeStartWorld) {
        const picked = raycastSurfaceOrPlane(e.clientX, e.clientY, true);
        if (picked) renderKnifePreview(knifeStartWorld, picked.point);
        return;
      }

      if (tool === 'loop_cut') {
        const grp = nodesRef.current?.partGroups.get(stateRef.current.selectedPartId);
        if (!grp) return;
        const picked = raycastSurfaceOrPlane(e.clientX, e.clientY, true);
        if (!picked) return;
        const localPt = grp.worldToLocal(picked.point.clone());
        loopPreviewAxis = stateRef.current.loopCutAxis || 'x';
        loopPreviewOffset = loopPreviewAxis === 'x' ? localPt.x : loopPreviewAxis === 'y' ? localPt.y : localPt.z;
        loopPreviewValid = true;
        renderLoopPreview(grp, loopPreviewAxis, loopPreviewOffset);
      }
    };

    const onContextMenu = (e: MouseEvent) => {
      if (stateRef.current.onContextMenuRequest && !stateRef.current.photoSettings) {
        e.preventDefault();
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (marqueeOrigin) {
        const rect = renderer.domElement.getBoundingClientRect();
        const endX = e.clientX - rect.left;
        const endY = e.clientY - rect.top;
        const rMinX = Math.min(marqueeOrigin.x, endX);
        const rMaxX = Math.max(marqueeOrigin.x, endX);
        const rMinY = Math.min(marqueeOrigin.y, endY);
        const rMaxY = Math.max(marqueeOrigin.y, endY);
        marqueeOrigin = null;
        setMarqueeBox(null);
        orbitControls.enabled = !isTransformDraggingRef.current;

        if ((rMaxX - rMinX > 6 || rMaxY - rMinY > 6) && nodesRef.current) {
          camera.updateMatrixWorld();
          const candidates: MarqueePartCandidate[] = [];
          const corner = new THREE.Vector3();
          const partBox = new THREE.Box3();
          nodesRef.current.partGroups.forEach((grp, partId) => {
            if (!grp.visible) return;
            partBox.setFromObject(grp);
            if (partBox.isEmpty()) return;
            let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, minDepth = Infinity;
            for (const x of [partBox.min.x, partBox.max.x]) {
              for (const y of [partBox.min.y, partBox.max.y]) {
                for (const z of [partBox.min.z, partBox.max.z]) {
                  corner.set(x, y, z).project(camera);
                  const sx = (corner.x * 0.5 + 0.5) * rect.width;
                  const sy = (-corner.y * 0.5 + 0.5) * rect.height;
                  if (sx < minX) minX = sx;
                  if (sx > maxX) maxX = sx;
                  if (sy < minY) minY = sy;
                  if (sy > maxY) maxY = sy;
                  if (corner.z < minDepth) minDepth = corner.z;
                }
              }
            }
            candidates.push({ partId, minX, minY, maxX, maxY, depth: minDepth });
          });
          const hitId = pickClosestMarqueeCandidate(candidates, rMinX, rMinY, rMaxX, rMaxY);
          if (hitId) {
            dirtyFramesRef.current = 2;
            stateRef.current.onSelectPart(hitId);
          }
        }
        return;
      }

      if (activeAnnotationLine) {
        activeAnnotationLine = null;
        activeAnnotationPoints = [];
        orbitControls.enabled = !isTransformDraggingRef.current;
        dirtyFramesRef.current = Math.max(dirtyFramesRef.current, 2);
        return;
      }
      if (isTransformDraggingRef.current) return;
      const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (dist > 6) return;

      const rect = renderer.domElement.getBoundingClientRect();
      mouseNormalized.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      mouseNormalized.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(mouseNormalized, camera);
      if (!nodesRef.current) return;

      const allMeshes = collectVisibleMeshes(false);
      const hits = raycaster.intersectObjects(allMeshes, false);

      if (e.button === 0 && stateRef.current.onPickPlateSurface) {
        const hit = hits.find(item => item.face && item.object.userData.isImportedVehicleMesh);
        if (hit?.face) {
          const point = hit.object.worldToLocal(hit.point.clone());
          const normal = hit.face.normal.clone().normalize();
          stateRef.current.onPickPlateSurface({ center: [point.x, point.y, point.z], normal: [normal.x, normal.y, normal.z],
            bone: hit.object.userData.boneName || '' });
        }
        return;
      }

      if (e.button === 2) {
        if (!stateRef.current.photoSettings && stateRef.current.onContextMenuRequest && !stateRef.current.onSelectUvTriangle) {
          const hitPartId = (hits[0]?.object.userData.partId as string | undefined) || null;
          if (hitPartId && !stateRef.current.onSelectEmergencyPart) {
            dirtyFramesRef.current = 2;
            stateRef.current.onSelectPart(hitPartId);
          }
          stateRef.current.onContextMenuRequest({ x: e.clientX, y: e.clientY, partId: hitPartId });
        }
        return;
      }

      const tool = stateRef.current.activeLeftTool;
      const { elsExtraBones, onPickElsExtra } = stateRef.current;
      if (e.button === 0 && onPickElsExtra && elsExtraBones.size) {
        const visibleExtra = findVisibleElsExtra(hits, elsExtraBones);
        // The diagnostic preview draws these exact triangles through their housing.
        // An already-highlighted emitter can be picked where that overlay is visible.
        const overlayHit = visibleExtra ? undefined
          : raycaster.intersectObjects(elsExtraOverlay.group.children.filter(mesh => mesh.visible), false)[0];
        const bone = visibleExtra ?? (overlayHit && elsExtraBones.get(overlayHit.object.name.toLowerCase()));
        if (bone) { onPickElsExtra(bone); return; }
      }
      if (!stateRef.current.photoSettings && !stateRef.current.onSelectEmergencyPart && !stateRef.current.onSelectUvTriangle) {
        if (tool === 'cursor') {
          const picked = raycastSurfaceOrPlane(e.clientX, e.clientY, false);
          if (picked) {
            cursorGroup.position.copy(picked.point);
            stateRef.current.onCursorChange?.([
              Number(picked.point.x.toFixed(3)),
              Number(picked.point.y.toFixed(3)),
              Number(picked.point.z.toFixed(3)),
            ]);
            dirtyFramesRef.current = Math.max(dirtyFramesRef.current, 2);
          }
          return;
        }
        if (tool === 'measure') {
          const picked = raycastSurfaceOrPlane(e.clientX, e.clientY, false);
          if (picked) {
            if (!measureStart || measureComplete) {
              measureStart = picked.point;
              measureComplete = false;
              renderMeasureVisual(picked.point, picked.point);
            } else {
              measureComplete = true;
              renderMeasureVisual(measureStart, picked.point);
            }
          }
          return;
        }
        if (tool === 'knife_cut') {
          const picked = raycastSurfaceOrPlane(e.clientX, e.clientY, true);
          const grp = nodesRef.current?.partGroups.get(stateRef.current.selectedPartId);
          if (picked && grp) {
            if (!knifeStartWorld) {
              knifeStartWorld = picked.point;
              renderKnifePreview(knifeStartWorld, picked.point);
            } else {
              const localA = grp.worldToLocal(knifeStartWorld.clone());
              const localB = grp.worldToLocal(picked.point.clone());
              const camDirWorld = new THREE.Vector3();
              camera.getWorldDirection(camDirWorld);
              const originWorld = new THREE.Vector3();
              const dirTipWorld = camDirWorld.clone();
              const localOrigin = grp.worldToLocal(originWorld);
              const localTip = grp.worldToLocal(dirTipWorld);
              const localViewDir = localTip.sub(localOrigin).normalize();
              knifeStartWorld = null;
              clearGroupChildren(cutPreviewGroup);
              stateRef.current.onKnifeCutCommit?.(
                [localA.x, localA.y, localA.z],
                [localB.x, localB.y, localB.z],
                [localViewDir.x, localViewDir.y, localViewDir.z]
              );
            }
          }
          return;
        }
        if (tool === 'loop_cut') {
          const grp = nodesRef.current?.partGroups.get(stateRef.current.selectedPartId);
          if (grp) {
            const axis = stateRef.current.loopCutAxis || 'x';
            let offset = loopPreviewOffset;
            if (!loopPreviewValid) {
              const picked = raycastSurfaceOrPlane(e.clientX, e.clientY, true);
              if (picked) {
                const localPt = grp.worldToLocal(picked.point.clone());
                offset = axis === 'x' ? localPt.x : axis === 'y' ? localPt.y : localPt.z;
              }
            }
            loopPreviewValid = false;
            clearGroupChildren(cutPreviewGroup);
            stateRef.current.onLoopCutCommit?.(axis, offset);
          }
          return;
        }
      }

      if (hits.length > 0) {
        let hit = hits[0];
        if (stateRef.current.onSelectEmergencyPart) {
          const boundParts = new Set(stateRef.current.emergencyLights.flatMap(light => light.partIds || []));
          for (const candidate of hits) {
            if (boundParts.has(candidate.object.userData.partId)) { hit = candidate; break; }
            const material = (candidate.object as THREE.Mesh).material;
            const surfaces = Array.isArray(material) ? material : [material];
            if (!surfaces.every(surface => surface.transparent || (surface instanceof THREE.MeshPhysicalMaterial && surface.transmission > 0))) break;
          }
        }
        const hitPartId = hit.object.userData.partId;
        if (hitPartId && stateRef.current.onSelectEmergencyPart) {
          dirtyFramesRef.current = 2;
          stateRef.current.onSelectEmergencyPart(hitPartId, e.shiftKey || e.ctrlKey || e.metaKey); return;
        }
        if (hitPartId) stateRef.current.onSelectUvTriangle?.({ partId: hitPartId, triangleIndex: hit.faceIndex ?? -1 });
        const { uvLayoutAnalysis, showBodyUvTemplates } = stateRef.current;
        const islands = (showBodyUvTemplates ? uvLayoutAnalysis?.bodyUvTemplates?.islands : undefined) ?? uvLayoutAnalysis?.boneIslands ?? [];
        const island = findUvIslandForTriangle(islands, hitPartId, hit.faceIndex ?? -1);
        stateRef.current.onSelectUvIsland?.(island?.id || null);
        if (hitPartId) {
          dirtyFramesRef.current = 2;
          stateRef.current.onSelectPart(hitPartId);
        }
        if (stateRef.current.onSelectPanel) {
          const boneName = String(hit.object.userData.boneName || hitPartId || 'chassis_shell');
          const globalBounds = hit.object.userData.globalBounds || {
            minX: -0.95,
            maxX: 0.95,
            minY: 0.15,
            maxY: 1.45,
            minZ: -2.25,
            maxZ: 2.25,
            halfW: 0.95,
            halfL: 2.25,
            sillY: 0.2,
            beltY: 0.92,
            roofY: 1.45,
          };
          const pt = hit.object.worldToLocal(hit.point.clone());
          const n = hit.face?.normal || new THREE.Vector3(0, 1, 0);
          const detectedPanel = classifyTriangleVehiclePanel(
            pt.x,
            pt.y,
            pt.z,
            n.x,
            n.y,
            n.z,
            boneName,
            globalBounds
          );
          if (detectedPanel !== 'other') {
            stateRef.current.onSelectPanel(detectedPanel);
          }
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('contextmenu', onContextMenu);

    // Compile on the actual first draw. Eager helper-only compilation after PMREM
    // disposal can query deleted environment programs on ANGLE/D3D11.

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      const photo = stateRef.current.photoSettings;
      const size = photo ? photoDimensions(photo) : null;
      camera.aspect = size ? size.width / size.height : w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      emergencyBloomRef.current?.setSize(w, h);
      dirtyFramesRef.current = 2;
    };
    window.addEventListener('resize', handleResize);
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    let lastTime = performance.now();
    let animId = 0;

    const draw = () => {
      const stage = photoStageRef.current;
      if (stage && stateRef.current.photoSettings) {
        scene.background = new THREE.Color(stage.color); scene.fog = null;
      }
      const render = () => {
        if (emergencyPlaybackRef.current?.emitterCount || stateRef.current.photoSettings) {
          const profile = stateRef.current.photoSettings ? 'photo' : 'editor';
          if (bloomProfileRef.current !== profile) { emergencyBloomRef.current?.dispose(); emergencyBloomRef.current = null; bloomProfileRef.current = profile; }
          if (!emergencyBloomRef.current) emergencyBloomRef.current = createEmergencyBloom(renderer, scene, camera, profile === 'photo' ? { strength: .035, radius: 0, threshold: 1 } : undefined);
          emergencyBloomRef.current.render(emergencyPlaybackRef.current?.originalMaterials || new Map(), stateRef.current.photoSettings ? stage?.glowMaterials : undefined);
        } else {
          emergencyBloomRef.current?.dispose(); emergencyBloomRef.current = null;
          renderer.render(scene, camera);
        }
      };
      if (stateRef.current.photoSettings) {
        const nodes = nodesRef.current;
        withoutPhotoHelpers(scene, [overlaysGroup, selectionBoxHelperRef.current, transformControls.getHelper(), nodes?.editModeOverlayGroup, nodes?.uvSeamOverlayGroup].filter(Boolean) as THREE.Object3D[], () => {
          if (photoLookRef.current) photoLookRef.current.render(nodes || null, render);
          else if (stage && nodes) withPhotoStageView(stage.group, camera, photoSubjectBounds(nodes).getCenter(new THREE.Vector3()), render);
          else render();
        });
      } else render();
    };
    drawRef.current = draw;

    const animate = (now: number) => {
      animId = requestAnimationFrame(animate);
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const current = stateRef.current;

      let moving = false;
      const dt = isHeadless ? 0.12 : Math.min(rawDt, 0.1);

      if (nodesRef.current) {
        if (current.rigState.turntableSpeed > 0) {
          nodesRef.current.rootGroup.rotation.y += dt * current.rigState.turntableSpeed * 0.65;
          moving = true;
        }

        moving = updateVehicleRigKinematics(
          nodesRef.current,
          current.parts,
          current.rigState,
          current.selectedPartId,
          isTransformDraggingRef.current,
          dt,
          current.showWheels
        ) || moving;

      }

      if (cameraPresetTransitionRef.current) {
        moving = true;
        camera.position.lerp(_targetCameraPos, isHeadless ? 0.5 : 1 - Math.exp(-8 * dt));
        orbitControls.target.lerp(_targetLookAt, isHeadless ? 0.5 : 1 - Math.exp(-8 * dt));
        if (camera.position.distanceToSquared(_targetCameraPos) < 0.002) {
          cameraPresetTransitionRef.current = false;
        }
      }

      const controlsChanged = orbitControls.update();
      moving = emergencyPlaybackRef.current?.update((now - emergencyPlaybackStartedRef.current) / 1000) || moving;
      if (!moving && !controlsChanged && !isTransformDraggingRef.current && dirtyFramesRef.current <= 0) return;
      dirtyFramesRef.current = Math.max(0, dirtyFramesRef.current-1);
      const placements = elsExtraOverlay.update(nodesRef.current, current.elsExtraPreview, camera, container.clientWidth, container.clientHeight);
      for (const [bone, label] of elsExtraLabelsRef.current) {
        const placement = placements.find(item => item.bone === bone);
        const leader = elsExtraLeadersRef.current.get(bone);
        const visibility = placement ? 'visible' : 'hidden';
        label.setAttribute('visibility', visibility);
        leader?.setAttribute('visibility', visibility);
        if (!placement) continue;
        const { left, top, x, y } = placement;
        label.setAttribute('transform', `translate(${left}, ${top})`);
        if (leader) {
          const line = leader.children[0], dot = leader.children[1];
          line.setAttribute('x1', String(left + ELS_EXTRA_LABEL_WIDTH / 2));
          line.setAttribute('y1', String(top + ELS_EXTRA_LABEL_HEIGHT / 2));
          line.setAttribute('x2', String(x)); line.setAttribute('y2', String(y));
          dot.setAttribute('cx', String(x)); dot.setAttribute('cy', String(y));
        }
      }
      const selectedGroup = nodesRef.current?.partGroups.get(current.selectedPartId);
      const highlightingExtras = elsExtraOverlay.group.children.some(mesh => mesh.visible);
      const selectionOutline = nodesRef.current?.rootGroup.children.find(object => object.name === '__blender_selection_outline__');
      if (selectionOutline) selectionOutline.visible = !highlightingExtras;
      const box = selectionBoxHelperRef.current;
      if (box) {
        box.visible = Boolean(current.showOverlays && !highlightingExtras && selectedGroup?.visible);
        if (box.visible && selectedGroup) box.setFromObject(selectedGroup);
      }
      draw();
    };

    animId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(animId);
      photoLookRef.current?.dispose(); photoLookRef.current = null;
      photoStageRef.current?.dispose(); photoStageRef.current = null;
      rendererRef.current = null; cameraRef.current = null; orbitRef.current = null; drawRef.current = null;
      emergencyPlaybackRef.current?.dispose(); emergencyPlaybackRef.current = null;
      emergencyBloomRef.current?.dispose(); emergencyBloomRef.current = null;
      elsExtraOverlay.dispose();
      resizeObserver.disconnect();
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('contextmenu', onContextMenu);
      clearGroupChildren(annotationsGroup);
      clearGroupChildren(measureGroup);
      clearGroupChildren(cutPreviewGroup);
      transformControls.dispose();
      orbitControls.dispose();
      if (nodesRef.current) { disposeVehicleScene(nodesRef.current); nodesRef.current = null; }
      for (const texture of ytdTexturesMapRef.current.values()) texture.dispose();
      ytdTexturesMapRef.current.clear();
      liveryTextureRef.current?.dispose();
      carbonTextureRef.current?.dispose();
      tireTextureRef.current?.dispose();
      shadowTex.dispose();
      environment.dispose();
      renderer.dispose();
      for (const { texture } of targetLiveryTexturesRef.current.values()) texture.dispose();
      targetLiveryTexturesRef.current.clear();
    };
  }, []);

  useEffect(() => { dirtyFramesRef.current = 2; }, [elsExtraPreview]);

  // 2. Rebuild vehicle / scene geometry when part list OR uploaded YFT/OBJ geometryRevision changes
  useEffect(() => {
    dirtyFramesRef.current = 2;
    const scene = sceneRef.current;
    const liveryTex = liveryTextureRef.current;
    const carbonTex = carbonTextureRef.current;
    const tireTex = tireTextureRef.current;
    if (!scene || !liveryTex || !carbonTex || !tireTex) return;

    const partIdsSig = parts.map((p) => p.id).join('|');
    const nextSig = `${rigState.presetId}_${geometryRevision}_${partIdsSig}`;
    if (currentBuildSignatureRef.current !== nextSig) {
      if (nodesRef.current) {
        if (transformControlsRef.current) {
          transformControlsRef.current.detach();
        }
        disposeVehicleScene(nodesRef.current);
      }
      const built = buildProceduralVehicleRig(
        rigState.presetId,
        parts,
        materials,
        liveryTex,
        carbonTex,
        tireTex,
        customPartGeometries
      );
      currentBuildSignatureRef.current = nextSig;
      nodesRef.current = built;
      scene.add(built.rootGroup);
    }
  }, [rigState.presetId, geometryRevision, parts, materials, customPartGeometries]);

  useEffect(() => {
    const nodes = nodesRef.current;
    if (!nodes || !platePreview?.mounts.length) return;
    let active = true;
    let installed: Awaited<ReturnType<typeof buildPlatePreview>> | undefined;
    void buildPlatePreview(platePreview).then(preview => {
      if (!active || nodesRef.current !== nodes) { preview.dispose(); return; }
      installed = preview;
      const base = nodes.partBasePositions.values().next().value;
      if (base) preview.root.position.copy(base);
      nodes.rootGroup.add(preview.root);
      dirtyFramesRef.current = 2;
    }).catch(error => { if (active) onPlatePreviewError?.(error instanceof Error ? error.message : 'Slovak plate preview failed.'); });
    return () => { active = false; installed?.dispose(); dirtyFramesRef.current = 2; };
  }, [platePreview, geometryRevision, rigState.presetId, parts, onPlatePreviewError]);

  // 2b. Decode & cache THREE.Texture objects for all uploaded .YTD / .YFT texture dictionary entries
  useEffect(() => {
    photoTextureDecodeReadyRef.current = false;
    let cancelled = false;
    const pending: Promise<void>[] = [];
    const validSources = new Map(ytdEntries.filter((entry) => entry.dataUrl).map((entry) => [normalizeTextureTarget(entry.name), entry.dataUrl]));
    for (const [name, texture] of ytdTexturesMapRef.current) {
      if (validSources.get(name) !== texture.userData.dataUrl) { texture.dispose(); ytdTexturesMapRef.current.delete(name); }
    }
    for (const entry of ytdEntries) {
      if (!entry.dataUrl) continue;
      const cleanKey = normalizeTextureTarget(entry.name);
      const existing = ytdTexturesMapRef.current.get(cleanKey);
      if (existing && existing.userData?.dataUrl === entry.dataUrl) continue;

      pending.push(new Promise<void>((resolve) => {
        const img = new Image();
        img.onload = () => {
          if (!cancelled) {
            const tex = new THREE.Texture(img);
            tex.colorSpace = THREE.SRGBColorSpace;
            tex.wrapS = THREE.RepeatWrapping;
            tex.wrapT = THREE.RepeatWrapping;
            tex.flipY = true;
            tex.anisotropy = liveryTextureRef.current?.anisotropy || 1;
            tex.userData = { dataUrl: entry.dataUrl, name: cleanKey };
            tex.needsUpdate = true;
            ytdTexturesMapRef.current.get(cleanKey)?.dispose();
            ytdTexturesMapRef.current.set(cleanKey, tex);
          }
          resolve();
        };
        img.onerror = () => resolve();
        img.src = entry.dataUrl!;
      }));
    }
    // Upload the dictionary in one scene update instead of rebuilding overlays and
    // extracting all UVs again for every individual image load event.
    if (pending.length) void Promise.all(pending).then(() => {
      if (!cancelled) { photoTextureDecodeReadyRef.current = true; dirtyFramesRef.current = 2; setYtdTexLoadedCount((count) => count+1); }
    });
    else { photoTextureDecodeReadyRef.current = true; setYtdTexLoadedCount((count) => count+1); }
    return () => { cancelled = true; };
  }, [ytdEntries]);

  // 3. Redraw Livery Canvas, Sync Materials, Update Blender Edit Mode & UV Seam Overlays, & Extract UVs
  useEffect(() => {
    dirtyFramesRef.current = 2;
    const scene = sceneRef.current;
    if (scene) {
      const bgMap: Record<StudioEnvironmentId, string> = {
        blender_dark: '#3D3D3D',
        sunset_chill: '#241B2F',
        tokyo_midnight: '#141B2D',
        daylight_showroom: '#4B5563',
      };
      const hex = bgMap[studioEnvironment] || '#3D3D3D';
      scene.background = new THREE.Color(hex);
      scene.fog = new THREE.FogExp2(hex, 0.018);
    }

    if (overlaysGroupRef.current) {
      overlaysGroupRef.current.visible = showOverlays;
    }
    if (selectionBoxHelperRef.current) {
      selectionBoxHelperRef.current.visible = showOverlays;
    }

    const liveryCanvas = liveryCanvasRef.current;
    const liveryTex = liveryTextureRef.current;
    const carbonTex = carbonTextureRef.current;
    const tireTex = tireTextureRef.current;
    const nodes = nodesRef.current;
    if (!liveryCanvas || !liveryTex || !carbonTex || !tireTex || !nodes) return;

    const renderTarget = liveryStudioPreview?.targetTextureName ?? activeLiveryTextureTarget;
    const activeImage = liveryStudioPreview?.image || customTextureImage || findExactTexture(ytdTexturesMapRef.current, renderTarget)?.image as HTMLImageElement | undefined;
    // Preserve native dimensions, including non-square images.
    const targetResW =
      activeImage && activeImage.naturalWidth > 0
        ? activeImage.naturalWidth
        : 1024;
    const targetResH =
      activeImage && activeImage.naturalHeight > 0
        ? activeImage.naturalHeight
        : 1024;

    if (liveryCanvas.width !== targetResW || liveryCanvas.height !== targetResH) {
      liveryCanvas.width = targetResW;
      liveryCanvas.height = targetResH;
      liveryTex.dispose();
    }

    const primaryPaint = materials.mat_paint_primary || Object.values(materials)[0];
    const sourceParts = [...customPartGeometries].filter(([id]) => id !== '__full_custom_vehicle__').map(([, part]) => part);
    renderLiveryToCanvas(liveryCanvas, {
      baseColor: primaryPaint.baseColor,
      secondaryColor: primaryPaint.secondaryColor,
      pearlescentColor: primaryPaint.pearlescentColor,
      dirtLevel: primaryPaint.dirtLevel,
      liveryPreset: liveryStudioPreview ? 'clean_factory' : liveryPreset,
      stamps: liveryStudioPreview ? [] : stamps,
      photoshopLayers: liveryStudioPreview ? [] : photoshopLayers,
      customImage: activeImage || null,
      textureTransform: liveryStudioPreview ? undefined : textureTransform,
      uvAnalysis: uvLayoutAnalysis,
      targetTextureName: renderTarget,
      showUvCheckerOnModel: shadingMode === 'uv_checker',
      showUvSeamGridOverlay: showUvSeamGrid,
      preserveSourceAlpha: isDecalTextureTarget(sourceParts, renderTarget),
    });
    liveryTex.needsUpdate = true;

    // Separate texture domains prevent island edits bleeding into another material's texture.
    const targetTextures = new Map<string, THREE.Texture>();
    const decalTextures = new Map<string, THREE.Texture>();
    if (renderTarget) targetTextures.set(normalizeTextureTarget(renderTarget), liveryTex);
    const validTargets = new Set<string>();
    for (const target of uvLayoutAnalysis?.paintableTextureTargets || []) {
      const name = normalizeTextureTarget(target.textureName);
      validTargets.add(name);
      if (targetTextures.has(name)) continue;
      const sourceImage = ytdTexturesMapRef.current.get(name)?.image as HTMLImageElement | undefined;
      const width = sourceImage?.naturalWidth || sourceImage?.width || 1024;
      const height = sourceImage?.naturalHeight || sourceImage?.height || 1024;
      let cached = targetLiveryTexturesRef.current.get(name);
      if (!cached) {
        const canvas = document.createElement('canvas');
        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.wrapS = THREE.RepeatWrapping;
        texture.wrapT = THREE.RepeatWrapping;
        texture.anisotropy = liveryTex.anisotropy;
        cached = { canvas, texture };
        targetLiveryTexturesRef.current.set(name, cached);
      }
      if (cached.canvas.width !== width || cached.canvas.height !== height) {
        cached.canvas.width = width;
        cached.canvas.height = height;
        cached.texture.dispose();
      }
      renderLiveryToCanvas(cached.canvas, {
        baseColor: primaryPaint.baseColor, secondaryColor: primaryPaint.secondaryColor,
        pearlescentColor: primaryPaint.pearlescentColor, dirtLevel: primaryPaint.dirtLevel,
        liveryPreset, stamps, photoshopLayers, customImage: sourceImage || null,
        uvAnalysis: uvLayoutAnalysis, targetTextureName: target.textureName,
        preserveSourceAlpha: isDecalTextureTarget(sourceParts, target.textureName),
      });
      cached.texture.needsUpdate = true;
      targetTextures.set(name, cached.texture);
    }
    // A texture can be shared by paint and decal shaders. Keep both material views local.
    for (const part of sourceParts.filter(part => isVehicleDecalShader(part.authoredShader))) {
      const name = normalizeTextureTarget(part.liveryTextureName || part.diffuseTextureName || '');
      if (!name || decalTextures.has(name)) continue;
      if (isDecalTextureTarget(sourceParts, name)) { const texture = targetTextures.get(name); if (texture) decalTextures.set(name, texture); continue; }
      const cacheKey = `decal:${name}`; validTargets.add(cacheKey);
      const isActiveTarget = name === normalizeTextureTarget(renderTarget || '');
      const isDraft = Boolean(liveryStudioPreview && isActiveTarget);
      const image = isActiveTarget ? activeImage : ytdTexturesMapRef.current.get(name)?.image as HTMLImageElement | undefined;
      let cached = targetLiveryTexturesRef.current.get(cacheKey);
      if (!cached) { const canvas = document.createElement('canvas'), texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; texture.wrapS = texture.wrapT = THREE.RepeatWrapping; cached = { canvas, texture }; targetLiveryTexturesRef.current.set(cacheKey, cached); }
      cached.canvas.width = image?.naturalWidth || image?.width || 1024; cached.canvas.height = image?.naturalHeight || image?.height || 1024;
      renderLiveryToCanvas(cached.canvas, { baseColor: primaryPaint.baseColor, secondaryColor: primaryPaint.secondaryColor, pearlescentColor: primaryPaint.pearlescentColor, dirtLevel: primaryPaint.dirtLevel,
        liveryPreset: isDraft ? 'clean_factory' : liveryPreset,
        stamps: isDraft ? [] : stamps,
        photoshopLayers: isDraft ? [] : photoshopLayers,
        customImage: image || null, uvAnalysis: uvLayoutAnalysis, targetTextureName: name, preserveSourceAlpha: true,
        textureTransform: isActiveTarget && !isDraft ? textureTransform : undefined });
      cached.texture.needsUpdate = true; decalTextures.set(name, cached.texture);
    }
    for (const [name, cached] of targetLiveryTexturesRef.current) {
      if (!validTargets.has(name)) { cached.texture.dispose(); targetLiveryTexturesRef.current.delete(name); }
    }

    for (const [matId, spec] of Object.entries(materials)) {
      const threeMat = nodes.materialsMap.get(matId);
      if (threeMat) {
        syncThreeMaterialWithSpec(
          threeMat,
          spec,
          liveryTex,
          carbonTex,
          tireTex,
          rigState.headlightsOn,
          shadingMode,
          showUvSeamGrid
        );
        if (xRayMode) {
          threeMat.transparent = true;
          threeMat.opacity = 0.48;
          threeMat.depthWrite = false;
          threeMat.needsUpdate = true;
        }
      }
    }

    for (const part of parts) {
      const meshes = nodes.partMeshes.get(part.id);
      const matSpec = materials[part.materialId] || primaryPaint;
      const threeMat = nodes.materialsMap.get(part.materialId);
      if (meshes && matSpec) {
        for (const m of meshes) {
          const explicitDiff = (m.userData.diffuseTextureName as string | undefined) || '';
          const isExplicitNonLiveryDiff =
            explicitDiff.length > 0 &&
            !/(sign|livery|remap|template|skin|wrap|body_d|paint_d|karoser|decal)/i.test(
              explicitDiff
            ) &&
            /(rampa|siren|lightbar|beacon|majak|boden|ktw|interior|^int_|_int_|cockpit|dash|cabin|seat|wheel|tire|tyre|pneu|rim|glass|window|chrome|grill|engine|exhaust|underbody)/i.test(
              explicitDiff
            );
          const isLiveryMesh =
            !isExplicitNonLiveryDiff &&
            (m.userData.isLiveryPaint !== undefined ? m.userData.isLiveryPaint === true : part.materialId === 'mat_paint_primary');
          const targetName = normalizeTextureTarget(m.userData.liveryTextureName || explicitDiff || 'sign_1');
          const ytdDiffuseTex = isLiveryMesh
            ? (isVehicleDecalShader(m.userData.authoredShader) ? decalTextures.get(targetName) : targetTextures.get(targetName))
            : findExactTexture(ytdTexturesMapRef.current, m.userData.diffuseTextureName);

          if (shadingMode === 'pbr' && (!showUvSeamGrid || matSpec.shader === 'vehicle_vehglass.sps') && threeMat && (m.userData.isImportedVehicleMesh || ytdDiffuseTex)) {
            bindImportedTextureMaterial(m, threeMat, matSpec, ytdDiffuseTex, isLiveryMesh, xRayMode);
          } else if (threeMat) {
            m.material = threeMat;
            m.castShadow = true;
            m.receiveShadow = true;
          }

          applyPartUvProjectionToMesh(
            m,
            part.uvProjection,
            matSpec.uvScale,
            matSpec.uvOffsetU,
            matSpec.uvOffsetV,
            matSpec.uvRotationDeg,
            isLiveryMesh ? textureTransform.uvChannel : 'material'
          );
          applyMeshUvDraft(m, stateRef.current.uvEditPreview?.get(part.id), uvDraftOriginalsRef.current);
        }
      }
    }

    // Update Blender Edit Mode vertex points & edge lines overlay
    updateBlenderEditModeOverlay(nodes, selectedPartId, interactionMode === 'EDIT');

    // Update 3D UV Seam & Distortion Visualization Grid Overlay
    updateUvSeamOverlay(nodes, selectedPartId, Boolean(showUvSeamGrid));

    // Update Sollumz Collision (.col) yellow wireframe, 3D Skeleton bone joints, & Blender #FF8800 selection outline
    updateSollumzCollisionAndSkeletonOverlays(
      nodes,
      parts,
      selectedPartId,
      Boolean(showOverlays && showCollisionWireframe),
      Boolean(showOverlays && showSkeletonBones),
      Boolean(showOverlays && interactionMode !== 'EDIT')
    );

    if (selectionBoxHelperRef.current) {
      selectionBoxHelperRef.current.visible = false;
    }

    const selectedMeshes = nodes.partMeshes.get(selectedPartId) || [];
    const { positions, normals } = extractMergedPartPositionsAndNormals(selectedMeshes);
    onSelectedMeshUpdated(liveryCanvas, positions, normals);
  }, [
    materials,
    parts,
    selectedPartId,
    interactionMode,
    liveryPreset,
    stamps,
    photoshopLayers,
    studioEnvironment,
    showOverlays,
    xRayMode,
    showUvSeamGrid,
    showCollisionWireframe,
    showSkeletonBones,
    ytdEntries,
    ytdTexLoadedCount,
    customTextureBinding,
    activeLiveryTextureTarget,
    liveryStudioPreview,
    textureTransform,
    uvLayoutAnalysis,
    shadingMode,
    rigState.headlightsOn,
    rigState.presetId,
    geometryRevision,
  ]);

  // Light drafts update local GPU materials without rebuilding geometry or requesting idle frames.
  useEffect(() => { emergencyPlaybackStartedRef.current = performance.now(); }, [emergencyPlaybackEnabled, emergencyPlaybackMode]);
  useEffect(() => {
    if (!nodesRef.current) return;
    const restore = applyEmergencyLightPreview(nodesRef.current, emergencyLights, emergencyEdits, emergencySelected, !!onSelectEmergencyPart, emergencyMatchShade);
    const playback = emergencyPlaybackEnabled ? createEmergencyPlayback(nodesRef.current, emergencyLights, emergencyEdits, emergencyPlaybackMode, emergencyPlaybackStrength, emergencyControls) : null;
    emergencyPlaybackRef.current = playback;
    playback?.update((performance.now() - emergencyPlaybackStartedRef.current) / 1000);
    dirtyFramesRef.current = 2;
    return () => { playback?.dispose(); if (emergencyPlaybackRef.current === playback) emergencyPlaybackRef.current = null; restore(); dirtyFramesRef.current = 2; };
  }, [emergencyLights, emergencyEdits, emergencySelected, emergencyMatchShade, emergencyPlaybackEnabled, emergencyPlaybackMode, emergencyPlaybackStrength, emergencyControls, materials, parts, selectedPartId, geometryRevision,
    ytdTexLoadedCount, ytdEntries, customTextureBinding, activeLiveryTextureTarget, shadingMode, showUvSeamGrid, xRayMode,
    textureTransform, uvLayoutAnalysis, photoshopLayers, liveryPreset, stamps, showOverlays, showCollisionWireframe, showSkeletonBones,
    interactionMode, studioEnvironment, rigState.headlightsOn, rigState.presetId, onSelectEmergencyPart]);

  // Draft UVs update GPU buffers directly; pointer movement never rebuilds the vehicle.
  React.useLayoutEffect(() => {
    restoreMeshUvDrafts(uvDraftOriginalsRef.current);
    if (uvEditPreview) for (const [partId, draft] of uvEditPreview) {
      for (const mesh of nodesRef.current?.partMeshes.get(partId) || []) {
        applyMeshUvDraft(mesh, draft, uvDraftOriginalsRef.current);
      }
    }
    dirtyFramesRef.current = 2;
  }, [uvEditPreview, geometryRevision, selectedPartId, materials, textureTransform, ytdTexLoadedCount, shadingMode, parts, uvLayoutAnalysis, customTextureBinding, activeLiveryTextureTarget, liveryStudioPreview, rigState, showUvSeamGrid, showOverlays, xRayMode]);

  useEffect(() => {
    const overlays: THREE.Mesh[] = [];
    if (uvEditSelection) for (const mesh of nodesRef.current?.partMeshes.get(uvEditSelection.partId) || []) {
      const source = mesh.geometry.getAttribute('position'), index = mesh.geometry.index;
      if (!source) continue;
      const positions: number[] = [];
      for (const triangle of uvEditSelection.triangleIndices) for (let corner = 0; corner < 3; corner++) {
        const vertex = index ? index.getX(triangle * 3 + corner) : triangle * 3 + corner;
        if (vertex < source.count) positions.push(source.getX(vertex), source.getY(vertex), source.getZ(vertex));
      }
      const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      const overlay = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: '#FF8800', transparent: true, opacity: .32, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
      overlay.userData.editorOverlay = true;
      overlay.raycast = () => {}; mesh.add(overlay); overlays.push(overlay);
    }
    dirtyFramesRef.current = 2;
    return () => { for (const overlay of overlays) { overlay.removeFromParent(); overlay.geometry.dispose(); (overlay.material as THREE.Material).dispose(); } dirtyFramesRef.current = 2; };
  }, [uvEditSelection, geometryRevision]);

  // 4. Attach TransformControls Gizmo + Snapping
  useEffect(() => {
    dirtyFramesRef.current = 2;
    const tc = transformControlsRef.current;
    const nodes = nodesRef.current;
    if (!tc || !nodes) return;

    tc.setTranslationSnap(snapEnabled ? 0.1 : null);
    tc.setRotationSnap(snapEnabled ? THREE.MathUtils.degToRad(15) : null);
    tc.setScaleSnap(snapEnabled ? 0.1 : null);
    tc.setSpace(transformSpace);
    tc.showX = transformAxis === 'all' || transformAxis === 'x';
    tc.showY = transformAxis === 'all' || transformAxis === 'y';
    tc.showZ = transformAxis === 'all' || transformAxis === 'z';

    if (gizmoMode === 'select') {
      tc.detach();
      return;
    }

    const grp = nodes.partGroups.get(selectedPartId);
    if (grp && grp.visible) {
      tc.setMode(gizmoMode);
      tc.attach(grp);
    } else {
      tc.detach();
    }
  }, [selectedPartId, gizmoMode, snapEnabled, transformSpace, transformAxis, rigState.presetId, geometryRevision]);

  // 4b. Sync 3D Cursor Position, Cut Tool Reset, and Clear Triggers
  useEffect(() => {
    if (cursorGroupRef.current) {
      cursorGroupRef.current.position.set(cursorPosition[0], cursorPosition[1], cursorPosition[2]);
      dirtyFramesRef.current = 2;
    }
  }, [cursorPosition]);

  useEffect(() => {
    if (activeLeftTool !== 'knife_cut' && activeLeftTool !== 'loop_cut') {
      resetCutStateRef.current?.();
    }
  }, [activeLeftTool]);

  useEffect(() => {
    if (!clearAnnotationsTrigger || !annotationsGroupRef.current) return;
    while (annotationsGroupRef.current.children.length > 0) {
      const child = annotationsGroupRef.current.children[0];
      annotationsGroupRef.current.remove(child);
      if (child instanceof THREE.Line) {
        child.geometry.dispose();
        (child.material as THREE.Material).dispose();
      }
    }
    dirtyFramesRef.current = 2;
  }, [clearAnnotationsTrigger]);

  useEffect(() => {
    if (!clearMeasureTrigger) return;
    resetMeasureStateRef.current?.();
  }, [clearMeasureTrigger]);

  // 5. Camera Preset Transitions
  useEffect(() => {
    dirtyFramesRef.current = 2;
    if (cameraPreset === 'perspective') {
      _targetCameraPos.set(3.8, 1.85, 4.2);
      _targetLookAt.set(0, 0.55, 0);
    } else if (cameraPreset === 'front') {
      _targetCameraPos.set(0, 1.05, 5.2);
      _targetLookAt.set(0, 0.5, 0);
    } else if (cameraPreset === 'side') {
      _targetCameraPos.set(5.4, 1.05, 0);
      _targetLookAt.set(0, 0.55, 0);
    } else if (cameraPreset === 'rear') {
      _targetCameraPos.set(0, 1.15, -5.2);
      _targetLookAt.set(0, 0.55, 0);
    } else if (cameraPreset === 'top') {
      _targetCameraPos.set(0.01, 6.4, 0.01);
      _targetLookAt.set(0, 0, 0);
    } else if (cameraPreset === 'wheel') {
      _targetCameraPos.set(2.15, 0.52, 1.55);
      _targetLookAt.set(0.85, 0.36, 1.32);
    }
    cameraPresetTransitionRef.current = true;
  }, [cameraPreset]);

  useEffect(() => {
    const camera = cameraRef.current, controls = orbitRef.current, nodes = nodesRef.current;
    if (!plateCameraRequest || !camera || !controls || !nodes) return;
    const bounds = photoSubjectBounds(nodes);
    if (bounds.isEmpty()) return;
    const fitted = camera.clone();
    const target = fitPhotoCamera(fitted, bounds, plateCameraRequest.side);
    cameraPresetTransitionRef.current = false;
    camera.position.copy(fitted.position).lerp(target, .13);
    controls.target.copy(target);
    controls.update();
    dirtyFramesRef.current = 2;
  }, [plateCameraRequest]);

  // 5b. Frame Selected Part (Numpad . / F)
  useEffect(() => {
    if (!frameSelectedTrigger || photoSettings) return;
    const camera = cameraRef.current;
    const controls = orbitRef.current;
    const nodes = nodesRef.current;
    if (!camera || !controls || !nodes) return;
    const targetObj = nodes.partGroups.get(selectedPartId) || nodes.rootGroup;
    const box = new THREE.Box3().setFromObject(targetObj);
    if (box.isEmpty()) return;
    const framed = computeFramingTarget(
      [box.min.x, box.min.y, box.min.z],
      [box.max.x, box.max.y, box.max.z],
      [camera.position.x, camera.position.y, camera.position.z],
      [controls.target.x, controls.target.y, controls.target.z],
      camera.fov,
      controls.minDistance,
      controls.maxDistance
    );
    _targetLookAt.set(...framed.target);
    _targetCameraPos.set(...framed.cameraPos);
    cameraPresetTransitionRef.current = true;
    dirtyFramesRef.current = 2;
  }, [frameSelectedTrigger, selectedPartId, photoSettings]);

  // 6. Handle Imported .GLB / .GLTF binary scene replacement
  useEffect(() => {
    if (!importedGlbFile || !nodesRef.current || !liveryTextureRef.current) return;
    const nodes = nodesRef.current;
    let cancelled = false;
    void readStaticGltf(importedGlbFile).then(gltf => {
      if (cancelled || nodesRef.current !== nodes) return;
      const importedMeshes: THREE.Mesh[] = [];
      gltf.scene.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const m = (child as THREE.Mesh).clone(false);
          m.geometry = m.geometry.clone();
          m.geometry.applyMatrix4(child.matrixWorld);
          if (!m.geometry.getAttribute('normal')) m.geometry.computeVertexNormals();
          m.position.set(0, 0, 0); m.rotation.set(0, 0, 0); m.scale.set(1, 1, 1); m.updateMatrix();
          m.userData.isImportedVehicleMesh = true;
          const uv = m.geometry.getAttribute('uv');
          m.userData.baseGlobalUvs = uv ? new Float32Array(uv.array) : new Float32Array(m.geometry.getAttribute('position').count * 2);
          importedMeshes.push(m);
        }
      });
      if (importedMeshes.length === 0) return;

      const box = new THREE.Box3().setFromObject(gltf.scene);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const maxDim = Math.max(size.x, size.y, size.z, 0.001);
      const scaleFactor = 4.2 / maxDim;

      const targetPartId = nodes.partGroups.has('chassis_shell')
        ? 'chassis_shell'
        : Array.from(nodes.partGroups.keys())[0] || 'Cube';
      const chassisGroup = nodes.partGroups.get(targetPartId);
      const primaryMat = nodes.materialsMap.get('mat_paint_primary');
      if (!chassisGroup || !primaryMat) return;

      for (const mesh of nodes.partMeshes.get(targetPartId) || []) { mesh.geometry.dispose(); if (mesh.userData.boundYtdMaterial instanceof THREE.Material) mesh.userData.boundYtdMaterial.dispose(); }
      chassisGroup.clear();
      chassisGroup.position.set(0, 0.02, 0);
      for (const mesh of importedMeshes) {
        mesh.geometry.translate(-center.x, -box.min.y, -center.z);
        mesh.geometry.scale(scaleFactor, scaleFactor, scaleFactor);
        mesh.userData.partId = targetPartId;
        mesh.material = primaryMat;
        applyPartUvProjectionToMesh(mesh, 'smart_livery', 1, 0, 0, 0);
        chassisGroup.add(mesh);
      }
      nodes.partMeshes.set(targetPartId, importedMeshes);
      dirtyFramesRef.current = 2;
    }).catch(error => { if (!cancelled) onExportComplete(`GLB import failed: ${error instanceof Error ? error.message : String(error)}`); });
    return () => { cancelled = true; };
  }, [importedGlbFile]);

  // 7. Handle 3D Export Triggers (.GLB, .PNG Livery)
  useEffect(() => {
    if (!exportTrigger || !nodesRef.current) return;
    const { format } = exportTrigger;
    const preserveExportAlpha = !!activeLiveryTextureTarget && hasDecalTextureUser(
      [...customPartGeometries].filter(([id]) => id !== '__full_custom_vehicle__').map(([, part]) => part), activeLiveryTextureTarget);

    if (format === 'obj') {
      try {
        const fileName = `${exportName}_custom`.replace(/[^a-zA-Z0-9_-]/g, '_');
        const { obj, mtl } = exportSceneToWavefrontObj(fileName, nodesRef.current, parts, materials);
        for (const [extension, contents] of [['obj', obj], ['mtl', mtl]]) {
          const url = URL.createObjectURL(new Blob([contents], { type: 'text/plain' }));
          const a = document.createElement('a');
          a.href = url;
          a.download = `${fileName}.${extension}`;
          a.click();
          URL.revokeObjectURL(url);
        }
        onExportComplete(`Exported Wavefront model and materials (${fileName}.obj + .mtl)`);
      } catch (err) {
        onExportComplete(`OBJ export failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    } else if (format === 'glb') {
      const exportRoot = nodesRef.current.rootGroup.clone(true);
      exportRoot.userData = { ...exportRoot.userData, exportProvenance: SKYTOOL_EXPORT_MARK };
      exportRoot.getObjectByName('__license_plate_preview__')?.removeFromParent();
      stripEmergencyPlaybackFromExport(exportRoot, emergencyPlaybackRef.current?.originalMaterials);
      void import('three/addons/exporters/GLTFExporter.js').then(({ GLTFExporter }) => new GLTFExporter().parse(
        exportRoot,
        (result) => {
          const blob =
            result instanceof ArrayBuffer
              ? new Blob([result], { type: 'model/gltf-binary' })
              : new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `${exportName}_custom.glb`;
          a.click();
          URL.revokeObjectURL(url);
          onExportComplete(`Exported binary glTF 2.0 (${exportName}_custom.glb)`);
        },
        (err) => {
          onExportComplete(`GLB export failed: ${err instanceof Error ? err.message : String(err)}`);
        },
        { binary: true }
      )).catch(err => onExportComplete(`GLB export failed: ${err instanceof Error ? err.message : String(err)}`));
    } else if (format === 'ytd_png' && liveryCanvasRef.current) {
      // Render a clean export canvas matching the 3D livery preview 1:1 (without temporary diagnostic UV grid overlays)
      const srcCanvas = liveryCanvasRef.current;
      const exportCanvas = document.createElement('canvas');
      exportCanvas.width = srcCanvas.width;
      exportCanvas.height = srcCanvas.height;
      const primaryPaint = materials.mat_paint_primary || Object.values(materials)[0];
      renderLiveryToCanvas(exportCanvas, {
        baseColor: primaryPaint.baseColor,
        secondaryColor: primaryPaint.secondaryColor,
        pearlescentColor: primaryPaint.pearlescentColor,
        dirtLevel: primaryPaint.dirtLevel,
        liveryPreset,
        stamps,
        photoshopLayers,
        customImage: customTextureImage || findExactTexture(ytdTexturesMapRef.current, activeLiveryTextureTarget)?.image as HTMLImageElement || null,
        textureTransform,
        uvAnalysis: uvLayoutAnalysis,
        targetTextureName: activeLiveryTextureTarget,
        showUvCheckerOnModel: false,
        showUvSeamGridOverlay: false,
        preserveSourceAlpha: preserveExportAlpha,
      });
      const dataUrl = exportCanvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `${exportName}_livery_${activeLiveryTextureTarget || 'sign_1'}.png`;
      a.click();
      onExportComplete(
        `Exported ${exportCanvas.width}x${exportCanvas.height} livery PNG (${exportName}_livery_${activeLiveryTextureTarget || 'sign_1'}.png). Use Export Ready-to-Paint to update the original YTD.`
      );
    } else if (format === 'dds' && liveryCanvasRef.current) {
      const srcCanvas = liveryCanvasRef.current;
      const exportCanvas = document.createElement('canvas');
      exportCanvas.width = srcCanvas.width;
      exportCanvas.height = srcCanvas.height;
      const primaryPaint = materials.mat_paint_primary || Object.values(materials)[0];
      renderLiveryToCanvas(exportCanvas, {
        baseColor: primaryPaint.baseColor,
        secondaryColor: primaryPaint.secondaryColor,
        pearlescentColor: primaryPaint.pearlescentColor,
        dirtLevel: primaryPaint.dirtLevel,
        liveryPreset,
        stamps,
        photoshopLayers,
        customImage: customTextureImage || findExactTexture(ytdTexturesMapRef.current, activeLiveryTextureTarget)?.image as HTMLImageElement || null,
        textureTransform,
        uvAnalysis: uvLayoutAnalysis,
        targetTextureName: activeLiveryTextureTarget,
        showUvCheckerOnModel: false,
        showUvSeamGridOverlay: false,
        preserveSourceAlpha: preserveExportAlpha,
      });
      const ctx = exportCanvas.getContext('2d');
      if (ctx) {
        const imgData = ctx.getImageData(0, 0, exportCanvas.width, exportCanvas.height);
        const ddsBuffer = encodeRgbaToDdsBinary(
          imgData.data,
          exportCanvas.width,
          exportCanvas.height
        );
        const blob = new Blob([ddsBuffer], { type: 'application/octet-stream' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${exportName}_livery_sign_1.dds`;
        a.click();
        URL.revokeObjectURL(url);
        onExportComplete(
          `Exported FiveM DirectDraw Surface Texture (${exportName}_livery_sign_1.dds · ${exportCanvas.width}×${exportCanvas.height} RGBA8)`
        );
      }
    }
  }, [exportTrigger]);

  useEffect(() => {
    if (!offlinePhotoRequest || offlinePhotoRequest.id === offlinePhotoIdRef.current) return;
    offlinePhotoIdRef.current = offlinePhotoRequest.id;
    const request = offlinePhotoRequest;
    void (async () => {
      const { createOfflinePhotoZip } = await import('../three/offlinePhotoSnapshot');
      const nodes = nodesRef.current, stage = photoStageRef.current, camera = cameraRef.current;
      if (!photoSettings || photoSettings.aspect !== 'landscape' || !nodes || !stage || !camera) throw new Error('Open Photoshooting with a loaded vehicle in Landscape 16:9.');
      if (!photoTextureDecodeReadyRef.current) throw new Error('Vehicle textures are still loading. Wait for them to finish and retry.');
      for (const entry of ytdEntries) if (entry.dataUrl && ytdTexturesMapRef.current.get(normalizeTextureTarget(entry.name))?.userData.dataUrl !== entry.dataUrl) throw new Error(`Original texture could not be decoded: ${entry.name}. Reimport its dictionary before offline rendering.`);
      emergencyPlaybackRef.current?.update((performance.now() - emergencyPlaybackStartedRef.current) / 1000);
      return createOfflinePhotoZip(nodes, stage.group, camera, { background: photoSettings.background, light: photoSettings.light }, request.signal, new Set(emergencyPlaybackRef.current?.originalMaterials.keys()));
    })().then(request.resolve).catch(error => request.reject(error instanceof Error ? error : new Error('Offline vehicle conversion failed.')));
  }, [offlinePhotoRequest]);

  // Photo tools share the live vehicle, while keeping editor camera and assets intact.
  useEffect(() => {
    const scene = sceneRef.current, camera = cameraRef.current, controls = orbitRef.current;
    if (!scene || !camera || !controls) return;
    if (photoSettings && !photoSessionRef.current) {
      photoSessionRef.current = { camera: camera.clone(), target: controls.target.clone(), min: controls.minDistance, max: controls.maxDistance, damping: controls.enableDamping, transitioning: cameraPresetTransitionRef.current, background: scene.background, fog: scene.fog };
      cameraPresetTransitionRef.current = false;
      controls.enableDamping = false; controls.update(); controls.enableDamping = true;
      controls.minDistance = .08; controls.maxDistance = 100;
      const size = photoDimensions(photoSettings); camera.aspect = size.width / size.height;
      try { if (nodesRef.current) controls.target.copy(fitPhotoCamera(camera, photoSubjectBounds(nodesRef.current), 'front-quarter')); }
      catch (error) { onPhotoComplete?.(error instanceof Error ? error.message : 'Could not frame the vehicle.'); }
      controls.update();
    } else if (!photoSettings && photoSessionRef.current) {
      const saved = photoSessionRef.current;
      controls.enableDamping = false; controls.update(); camera.copy(saved.camera); controls.target.copy(saved.target); controls.update();
      controls.minDistance = saved.min; controls.maxDistance = saved.max; controls.enableDamping = saved.damping;
      cameraPresetTransitionRef.current = saved.transitioning;
      scene.background = saved.background; scene.fog = saved.fog; photoSessionRef.current = null;
    }
    dirtyFramesRef.current = 2;
  }, [!!photoSettings]);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || !photoSettings) return;
    const stage = createPhotoStage(photoSettings.background); photoStageRef.current = stage; scene.add(stage.group);
    stage.setAnisotropy(rendererRef.current?.capabilities.getMaxAnisotropy() || 1);
    stage.setLight(photoSettings.light);
    photoLightRef.current = photoSettings.light;
    try { if (rendererRef.current && cameraRef.current) photoLookRef.current = createPhotoLook(rendererRef.current, scene, stage, editorLightsRef.current, cameraRef.current); }
    catch (error) { onPhotoComplete?.(error instanceof Error ? error.message : 'Photo reflections could not be initialized.'); }
    dirtyFramesRef.current = 2;
    return () => {
      photoLookRef.current?.dispose(); photoLookRef.current = null;
      stage.dispose(); if (photoStageRef.current === stage) photoStageRef.current = null;
      // The bloom occlusion cache also owns temporary copies of stage materials.
      emergencyBloomRef.current?.dispose(); emergencyBloomRef.current = null;
      dirtyFramesRef.current = 2;
    };
  }, [!!photoSettings, photoSettings?.background]);

  useEffect(() => {
    if (!photoSettings) return;
    photoStageRef.current?.setLight(photoSettings.light);
    const camera = cameraRef.current, size = photoDimensions(photoSettings);
    if (camera) { camera.aspect = size.width / size.height; camera.updateProjectionMatrix(); }
    dirtyFramesRef.current = 2;
  }, [photoSettings]);

  useEffect(() => {
    if (!photoSettings || photoLightRef.current === photoSettings.light) return;
    photoLightRef.current = photoSettings.light;
    try { photoLookRef.current?.refresh(); }
    catch (error) { onPhotoComplete?.(error instanceof Error ? error.message : 'Photo lighting could not be updated.'); }
    dirtyFramesRef.current = 2;
  }, [photoSettings?.light]);

  useEffect(() => {
    if (!photoSettings || !photoCameraRequest || photoCameraRequest.id === photoCameraIdRef.current) return;
    photoCameraIdRef.current = photoCameraRequest.id;
    const camera = cameraRef.current, controls = orbitRef.current, nodes = nodesRef.current;
    if (!camera || !controls || !nodes) return;
    try {
      controls.enableDamping = false; controls.update(); controls.enableDamping = true;
      controls.target.copy(fitPhotoCamera(camera, photoSubjectBounds(nodes, photoCameraRequest.view === 'detail' ? selectedPartId : undefined), photoCameraRequest.view));
      controls.update(); dirtyFramesRef.current = 2;
    } catch (error) { onPhotoComplete?.(error instanceof Error ? error.message : 'Could not frame the selected part.'); }
  }, [photoCameraRequest, !!photoSettings]);

  useEffect(() => {
    if (!photoSettings || !photoCaptureRequest || photoCaptureRequest.id === photoCaptureIdRef.current) return;
    photoCaptureIdRef.current = photoCaptureRequest.id;
    const renderer = rendererRef.current, camera = cameraRef.current, draw = drawRef.current;
    if (!renderer || !camera || !draw) { onPhotoComplete?.('The 3D view is not ready.'); return; }
    const { width, height, filename } = photoCaptureRequest;
    // Capture copies the current frame synchronously, then restores the live renderer
    // before PNG encoding; beacons cannot switch phase between these two renders.
    emergencyPlaybackRef.current?.update((performance.now() - emergencyPlaybackStartedRef.current) / 1000);
    void capturePhotoPng(renderer, camera, width, height, draw, (w, h) => { emergencyBloomRef.current?.setSize(w, h); photoLookRef.current?.resize(w, h); }).then(blob => {
      const url = URL.createObjectURL(blob), link = document.createElement('a');
      link.href = url; link.download = filename; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
      onPhotoComplete?.(null);
    }).catch(error => onPhotoComplete?.(error instanceof Error ? error.message : 'Could not save the photo. Try HD.')).finally(() => { dirtyFramesRef.current = 2; });
  }, [photoCaptureRequest]);

  const liveryCaptureIdRef = useRef(0);
  useEffect(() => {
    if (!liveryCaptureRequest || liveryCaptureRequest.id === liveryCaptureIdRef.current) return;
    liveryCaptureIdRef.current = liveryCaptureRequest.id;
    const renderer = rendererRef.current;
    const scene = sceneRef.current;
    const nodes = nodesRef.current;
    if (!renderer || !scene || !nodes) {
      liveryCaptureRequest.reject(new Error('The 3D viewport is not ready to capture vehicle views.'));
      return;
    }
    const gl = renderer.getContext();
    if (gl.isContextLost()) {
      liveryCaptureRequest.reject(new Error('The 3D graphics context is unavailable. Reload the viewport and retry.'));
      return;
    }
    const width = 640;
    const height = 400;
    const prevSize = renderer.getSize(new THREE.Vector2());
    const prevRatio = renderer.getPixelRatio();
    const prevViewport = renderer.getViewport(new THREE.Vector4());
    const prevScissor = renderer.getScissor(new THREE.Vector4());
    const prevScissorTest = renderer.getScissorTest();
    const prevTarget = renderer.getRenderTarget();
    try {
      const bounds = photoSubjectBounds(nodes);
      const captureCamera = new THREE.PerspectiveCamera(32, width / height, 0.05, 160);
      const hiddenRoots = [
        overlaysGroupRef.current,
        selectionBoxHelperRef.current,
        transformControlsRef.current?.getHelper(),
        nodes.editModeOverlayGroup,
        nodes.uvSeamOverlayGroup,
      ].filter(Boolean) as THREE.Object3D[];

      const snapshotCanvas = document.createElement('canvas');
      snapshotCanvas.width = width;
      snapshotCanvas.height = height;
      const ctx = snapshotCanvas.getContext('2d');
      if (!ctx) throw new Error('2D snapshot canvas is unavailable.');

      renderer.setRenderTarget(null);
      renderer.setPixelRatio(1);
      renderer.setSize(width, height, false);
      renderer.setViewport(0, 0, width, height);
      renderer.setScissorTest(false);

      const views = { front: '', side: '', rear: '' };
      withoutPhotoHelpers(scene, hiddenRoots, () => {
        for (const view of ['front', 'side', 'rear'] as const) {
          fitPhotoCamera(captureCamera, bounds, view);
          renderer.render(scene, captureCamera);
          ctx.clearRect(0, 0, width, height);
          ctx.drawImage(renderer.domElement, 0, 0, width, height);
          views[view] = snapshotCanvas.toDataURL('image/jpeg', 0.86);
        }
      });
      liveryCaptureRequest.resolve(views);
    } catch (error) {
      liveryCaptureRequest.reject(error instanceof Error ? error : new Error('Failed to capture vehicle views.'));
    } finally {
      renderer.setPixelRatio(prevRatio);
      renderer.setSize(prevSize.x, prevSize.y, false);
      renderer.setRenderTarget(prevTarget);
      renderer.setViewport(prevViewport);
      renderer.setScissor(prevScissor);
      renderer.setScissorTest(prevScissorTest);
      dirtyFramesRef.current = 2;
    }
  }, [liveryCaptureRequest]);

  return (
    <div className="w-full h-full relative select-none">
      <div
        ref={canvasMountRef}
        data-testid="three-viewport-canvas"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            onDropFiles(e.dataTransfer.files);
          }
        }}
        className="w-full h-full relative select-none"
      />
      {elsExtraPreview && elsExtraPreview.length > 0 && (
        <svg className="absolute inset-0 w-full h-full pointer-events-none z-20" aria-label="ELS extras in 3D">
          {elsExtraPreview.map(({ bone }) => (
            <g key={`leader-${bone}`} visibility="hidden"
              ref={node => { if (node) elsExtraLeadersRef.current.set(bone, node); else elsExtraLeadersRef.current.delete(bone); }}>
              <line stroke="#FFB35C" strokeWidth="1.5" />
              <circle r="3" fill="#FFB35C" stroke="#181818" />
            </g>
          ))}
          {elsExtraPreview.map(({ bone, targetSiren, tentative }) => (
            <g key={bone} data-testid={`els-viewport-${bone.toLowerCase()}`} visibility="hidden"
              ref={node => { if (node) elsExtraLabelsRef.current.set(bone, node); else elsExtraLabelsRef.current.delete(bone); }}>
              <rect width={ELS_EXTRA_LABEL_WIDTH} height={ELS_EXTRA_LABEL_HEIGHT} rx="4" fill="#201C17" stroke="#FFB35C" />
              <text x={ELS_EXTRA_LABEL_WIDTH / 2} y="14.5" textAnchor="middle" fill="#FFE0BB" className="font-mono font-semibold text-[11px]">
                {bone}{targetSiren ? ` → siren${targetSiren}${tentative ? '?' : ''}` : ''}
              </text>
            </g>
          ))}
        </svg>
      )}
      {marqueeBox && (
        <div
          data-testid="viewport-marquee-box"
          style={{
            left: Math.min(marqueeBox.x1, marqueeBox.x2),
            top: Math.min(marqueeBox.y1, marqueeBox.y2),
            width: Math.abs(marqueeBox.x2 - marqueeBox.x1),
            height: Math.abs(marqueeBox.y2 - marqueeBox.y1),
          }}
          className="absolute pointer-events-none z-30 border border-dashed border-[#7AA7E9] bg-[#4772B3]/20"
        />
      )}
    </div>
  );
};
