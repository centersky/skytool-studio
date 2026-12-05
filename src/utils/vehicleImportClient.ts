import type { ParsedYftVehicleModel } from './yftMeshParser.ts';
import type { Rsc7ParseResult } from './rsc7BinaryParser.ts';

export type VehicleImportRequest = { kind: 'vehicle' | 'archive'; filename: string; buffer: ArrayBuffer };
export type VehicleImportResponse =
  | { type: 'progress'; message: string }
  | { type: 'result'; result: ParsedYftVehicleModel | Rsc7ParseResult }
  | { type: 'error'; message: string };

export interface VehicleImportOptions {
  signal?: AbortSignal;
  onProgress?: (message: string) => void;
}

function runImportWorker(request: VehicleImportRequest, options: VehicleImportOptions = {}): Promise<ParsedYftVehicleModel | Rsc7ParseResult> {
  return new Promise((resolve, reject) => {
    if (options.signal?.aborted) { reject(new DOMException('Import cancelled', 'AbortError')); return; }
    const worker = new Worker(new URL('../workers/vehicleImport.worker.ts', import.meta.url), { type: 'module' });
    const cleanup = () => { worker.terminate(); options.signal?.removeEventListener('abort', abort); };
    const abort = () => { cleanup(); reject(new DOMException('Import cancelled', 'AbortError')); };
    options.signal?.addEventListener('abort', abort, { once: true });
    worker.onmessage = (event: MessageEvent<VehicleImportResponse>) => {
      const message = event.data;
      if (message.type === 'progress') { options.onProgress?.(message.message); return; }
      cleanup();
      if (message.type === 'result') resolve(message.result);
      else reject(new Error(message.message));
    };
    worker.onerror = (event) => { event.preventDefault(); cleanup(); reject(new Error(event.message || 'Vehicle import worker failed')); };
    // Keep the original buffer intact for the preserved YFT/YTD download.
    const buffer = request.buffer.slice(0);
    try { worker.postMessage({ ...request, buffer }, [buffer]); }
    catch (error) { cleanup(); reject(error); }
  });
}

export async function importVehicleInWorker(filename: string, buffer: ArrayBuffer, options?: VehicleImportOptions): Promise<ParsedYftVehicleModel> {
  return await runImportWorker({ kind: 'vehicle', filename, buffer }, options) as ParsedYftVehicleModel;
}

export async function importArchiveInWorker(filename: string, buffer: ArrayBuffer, options?: VehicleImportOptions): Promise<Rsc7ParseResult> {
  return await runImportWorker({ kind: 'archive', filename, buffer }, options) as Rsc7ParseResult;
}
