import { parseUploadedVehicleBuffer } from '../utils/yftMeshParser.ts';
import { parseRsc7BinaryArchive, type ExtractedRsc7Texture } from '../utils/rsc7BinaryParser.ts';
import type { VehicleImportRequest, VehicleImportResponse } from '../utils/vehicleImportClient.ts';
import { encodeRgbaPngDataUrl } from '../utils/pngEncoding.ts';
import { buildBodyUvTemplates } from '../utils/bodyUvTemplates.ts';

const scope = globalThis as unknown as {
  onmessage: ((event: MessageEvent<VehicleImportRequest>) => void) | null;
  postMessage: (message: VehicleImportResponse, transfer?: ArrayBuffer[]) => void;
};

function encodeTexture(texture: ExtractedRsc7Texture): void {
  if (texture.dataUrl || !texture.rgbaPixels) return;
  texture.dataUrl = encodeRgbaPngDataUrl(texture.rgbaPixels, texture.width, texture.height);
  delete texture.rgbaPixels;
}

function collectBuffers(value: unknown, buffers: Set<ArrayBuffer>, seen = new Set<unknown>()): void {
  if (!value || typeof value !== 'object' || seen.has(value)) return;
  seen.add(value);
  if (ArrayBuffer.isView(value)) { if (value.buffer instanceof ArrayBuffer) buffers.add(value.buffer); return; }
  if (value instanceof ArrayBuffer) { buffers.add(value); return; }
  for (const child of Object.values(value)) collectBuffers(child, buffers, seen);
}

scope.onmessage = async ({ data }) => {
  try {
    scope.postMessage({ type: 'progress', message: 'Decoding model and UV mapping…' });
    const result = data.kind === 'vehicle'
      ? await parseUploadedVehicleBuffer(data.filename, data.buffer)
      : await parseRsc7BinaryArchive(data.filename, data.buffer);
    if ('parts' in result && result.uvLayoutAnalysis && result.extractionMode !== 'HIGH_DETAIL_YFT_RECONSTRUCTION') {
      result.uvLayoutAnalysis.bodyUvTemplates = buildBodyUvTemplates(result.parts, result.uvLayoutAnalysis);
    }
    const textures = 'extractedTextures' in result ? result.extractedTextures : result.textures;
    for (let i=0;i<textures.length;i++) {
      scope.postMessage({ type: 'progress', message: `Preparing texture ${i+1}/${textures.length}…` });
      encodeTexture(textures[i]);
    }
    const buffers = new Set<ArrayBuffer>();
    collectBuffers(result, buffers);
    scope.postMessage({ type: 'result', result }, [...buffers]);
  } catch (error) {
    scope.postMessage({ type: 'error', message: error instanceof Error ? error.message : String(error) });
  }
};
