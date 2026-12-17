import { studioFetch } from './studioCredits';
import { zip, unzip, strToU8, strFromU8 } from 'fflate';
import { postZipWithChunking } from './chunkedUploadClient';
import type { OriginalVehicleAsset } from './readyToPaint';
import type {
  LiveryStudioConcept,
  LiveryStudioPanelId,
  TextBitmap,
  VehicleBodyType,
  VehicleIdentity,
} from './liveryStudioV1';

export interface IdentifyVehicleResponse {
  identity: VehicleIdentity;
  source: 'gemini_vision' | 'heuristic';
}

export interface GenerateConceptsResponse {
  concepts: LiveryStudioConcept[];
  source: 'gemini' | 'deterministic_v1' | 'photo_palette';
  model?: string;
  thinkingLevel?: 'high' | 'xhigh';
}

async function prepareImage(file: File, maxDimension: number): Promise<HTMLCanvasElement> {
  const image = await createImageBitmap(file).catch(() => {
    throw new Error(`Could not open "${file.name}" as an image.`);
  });
  try {
    const scale = Math.min(1, maxDimension / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Image processing is unavailable in this browser.');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    image.close();
  }
}

export async function encodeLiveryReferencePhotos(files: File[], signal: AbortSignal): Promise<string[]> {
  const images: string[] = [];
  for (const file of files) {
    signal.throwIfAborted();
    const canvas = await prepareImage(file, 1800);
    images.push(canvas.toDataURL('image/jpeg', 0.9));
  }
  signal.throwIfAborted();
  return images;
}

export async function loadLiveryEmblem(file: File): Promise<TextBitmap> {
  const canvas = await prepareImage(file, 768);
  return canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
}

async function readError(response: Response, fallback: string): Promise<string> {
  const payload = await response.json().catch(() => null);
  if (payload && typeof payload.error === 'string' && payload.error.trim()) {
    return payload.error.trim();
  }
  return `${fallback} (HTTP ${response.status}).`;
}

export async function identifyVehicleViaApi(
  payload: {
    frontImage: string;
    sideImage: string;
    rearImage: string;
    vehicleFilename?: string;
    partNames?: string[];
  },
  signal?: AbortSignal
): Promise<IdentifyVehicleResponse> {
  const response = await fetch('/api/livery-studio/identify', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });
  if (!response.ok) {
    throw new Error(await readError(response, 'Vehicle identification failed'));
  }
  return response.json();
}

export async function generateLiveryConceptsViaApi(
  payload: {
    prompt: string;
    vehicle: { make: string; model: string; bodyType: VehicleBodyType };
    availablePanels: LiveryStudioPanelId[];
    textEligiblePanels: Array<Exclude<LiveryStudioPanelId, 'bumper_front'>>;
    rejectedPanels?: Array<{ panel: LiveryStudioPanelId; reason: string }>;
    vehicleFilename?: string;
    referenceImages?: string[];
    hasEmblem?: boolean;
  },
  signal?: AbortSignal
): Promise<GenerateConceptsResponse> {
  const response = await studioFetch(
    '/api/livery-studio/concepts',
    {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    },
    'ai.livery'
  );
  if (!response.ok) {
    throw new Error(await readError(response, 'Livery concept generation failed'));
  }
  return response.json();
}

export interface PhotoWrapSummary {
  activeModel:string;
  model:string;
  thinkingLevel:string;
  photos:number;
  aligned:Array<{photo:number;inliers:number;errorPx:number}>;
  body:Array<{texture:string;pixels:number}>;
  glass:Array<{part:string;texture:string;pixels:number}>;
  notices:string[];
}

export async function requestAlignedPhotoWrap(
  model:string,assets:OriginalVehicleAsset[],photos:File[],prompt:string,signal:AbortSignal
) {
  const files:Record<string,Uint8Array>=Object.create(null);
  for(const asset of assets) files[asset.name]=new Uint8Array(asset.buffer);
  files['manifest.json']=strToU8(JSON.stringify({model,prompt}));
  const images=await encodeLiveryReferencePhotos(photos,signal);
  for(const [index,url] of images.entries()){
    const bytes=atob(url.slice(url.indexOf(',')+1));
    files[`reference-${index+1}.jpeg`]=Uint8Array.from(bytes,c=>c.charCodeAt(0));
  }
  const archive=await new Promise<Uint8Array>((resolve,reject)=>{
    signal.throwIfAborted();
    const onCancel=()=>{stop();reject(signal.reason);};
    const stop=zip(files,{level:0},(error,data)=>{
      signal.removeEventListener('abort',onCancel); error?reject(error):resolve(data);
    });
    signal.addEventListener('abort',onCancel,{once:true});
  });
  const response=await postZipWithChunking('/api/livery-studio/photo-wrap',archive,signal,'ai.livery',{cancelLabel:'Photo reconstruction cancelled'});
  if(!response.ok)throw new Error(await readError(response,'Photo reconstruction failed'));
  const blob=await response.blob();
  const bytes=new Uint8Array(await blob.arrayBuffer());
  signal.throwIfAborted();
  const unpacked=await new Promise<Record<string,Uint8Array>>((resolve,reject)=>{
    unzip(bytes,(error,data)=>error?reject(error):resolve(data));
  });
  signal.throwIfAborted();
  if(!unpacked['photo-wrap-report.json']||assets.some(asset=>!unpacked[asset.name])){
    throw new Error('The reconstructed archive is missing the vehicle or its verification report.');
  }
  const report=JSON.parse(strFromU8(unpacked['photo-wrap-report.json'])) as PhotoWrapSummary;
  const result=assets.map(asset=>new File([unpacked[asset.name].slice().buffer as ArrayBuffer],asset.name));
  const filename=response.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1]||'photo-wrap.zip';
  return {blob,filename,report,files:result};
}
