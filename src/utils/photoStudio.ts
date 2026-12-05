export type PhotoBackground = 'garage' | 'studio';
export type PhotoAspect = 'landscape' | 'square' | 'portrait';
export type PhotoView = 'front-quarter' | 'rear-quarter' | 'front-left-quarter' | 'rear-left-quarter' | 'front' | 'rear' | 'side' | 'left' | 'detail';

export interface PhotoSettings {
  background: PhotoBackground;
  light: number;
  aspect: PhotoAspect;
  resolution: 'hd' | '4k';
  beacons: boolean;
  beaconStrength: number;
}

export interface PhotoCameraRequest { id: number; view: PhotoView; }
export interface PhotoCaptureRequest { id: number; width: number; height: number; filename: string; }

export const DEFAULT_PHOTO_SETTINGS: PhotoSettings = {
  background: 'garage', light: 1, aspect: 'landscape', resolution: '4k', beacons: false, beaconStrength: 2,
};

export function photoDimensions(settings: Pick<PhotoSettings, 'aspect' | 'resolution'>) {
  const edge = settings.resolution === '4k' ? 3840 : 1920;
  if (settings.aspect === 'square') return { width: edge, height: edge };
  if (settings.aspect === 'portrait') return { width: edge * 3 / 4, height: edge };
  return { width: edge, height: edge * 9 / 16 };
}

export function fitPhotoFrame(width: number, height: number, aspect: number) {
  if (width <= 0 || height <= 0 || !Number.isFinite(aspect) || aspect <= 0) return { width: 0, height: 0 };
  const fittedWidth = Math.min(width, height * aspect);
  return { width: fittedWidth, height: fittedWidth / aspect };
}

export function validatePhotoDimensions(width: number, height: number, maxDimension: number) {
  if (![width, height, maxDimension].every(Number.isFinite) || !Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) throw new Error('Invalid photo dimensions.');
  if (width > maxDimension || height > maxDimension || width * height > 16_000_000) throw new Error('This photo size exceeds the GPU limit. Choose HD.');
}

/** Extra samples improve edges/artwork without changing the selected PNG resolution. */
export function photoRenderDimensions(width: number, height: number, maxDimension: number) {
  validatePhotoDimensions(width, height, maxDimension);
  const desired = Math.max(width, height) <= 1920 ? 2 : 1.25;
  const scale = Math.min(desired, maxDimension / Math.max(width, height), Math.sqrt(16_000_000 / (width * height)));
  return { width: Math.floor(width * scale), height: Math.floor(height * scale) };
}

export function photoFilename(model: string, background: PhotoBackground) {
  return `${model.replace(/\.(yft\.xml|yft|ydr|glb|gltf|obj|xml)$/i, '').replace(/[^a-zA-Z0-9_-]/g, '_') || 'skytool'}_${background}_photo.png`;
}
