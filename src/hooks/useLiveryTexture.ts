import { useCallback, useEffect, useRef, useState } from 'react';
import { LatestTextureLoad } from '../utils/textureBinding';

export function useLiveryTexture() {
  const [binding, setBinding] = useState<{ image: HTMLImageElement; targetTextureName: string | null } | null>(null);
  const requests = useRef(new LatestTextureLoad());
  useEffect(() => () => requests.current.cancel(), []);

  const clear = useCallback(() => {
    requests.current.cancel();
    setBinding(null);
  }, []);

  const load = useCallback((source: string, targetTextureName: string | null, onLoaded?: (image: HTMLImageElement) => void, signal?: AbortSignal) => {
    return requests.current.run(() => new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      const abort = () => { image.src = ''; reject(new DOMException('Import cancelled', 'AbortError')); };
      signal?.addEventListener('abort', abort, { once: true });
      image.onload = () => { signal?.removeEventListener('abort', abort); resolve(image); };
      image.onerror = () => { signal?.removeEventListener('abort', abort); reject(new Error('Image texture could not be decoded')); };
      if (signal?.aborted) abort();
      else image.src = source;
    }), (image) => {
      setBinding({ image, targetTextureName });
      onLoaded?.(image);
    }, signal).then((applied) => { signal?.throwIfAborted(); return applied; });
  }, []);

  const restore = useCallback((snapshot: typeof binding) => {
    requests.current.cancel();
    setBinding(snapshot);
  }, []);

  return { binding, clear, load, restore };
}
