import { unzipSync, zipSync } from 'fflate';
import { postZipWithChunking, readHttpErrorMessage } from './chunkedUploadClient';

/** Native YFT downloads go through the writer before the final file or vehicle ZIP is offered. */
export async function markNativeModelsForDownload(entries: Map<string, Uint8Array>, signal: AbortSignal) {
  const models = [...entries].filter(([name]) => /\.yft$/i.test(name));
  const zip = zipSync(Object.fromEntries(models), { level: 0 });
  const response = await postZipWithChunking('/api/vehicle-export/model-mark', zip, signal, null, { retryOnConflict: true });
  if (!response.ok) throw new Error(await readHttpErrorMessage(response, 'Could not add the SKYTOOL export mark.'));
  const marked = unzipSync(new Uint8Array(await response.arrayBuffer()));
  signal.throwIfAborted();
  if (Object.keys(marked).length !== models.length || models.some(([name]) => !Object.hasOwn(marked, name) || !marked[name].length)) {
    throw new Error('The model export mark service did not return every native model.');
  }
  for (const [name] of models) entries.set(name, marked[name]);
}
