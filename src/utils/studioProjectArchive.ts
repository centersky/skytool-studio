import { zip, unzipSync, strToU8, strFromU8 } from 'fflate';

export const PROJECT_MAX_BYTES = 128 * 1024 * 1024;
const constructors = { Float32Array, Float64Array, Uint32Array, Int32Array, Uint16Array, Int16Array, Uint8Array, Int8Array, Uint8ClampedArray };
type Encoded = { kind: string; value?: any; name?: string; type?: string };

/** Versioned lossless scene archive. Native exports still use their independent server validation. */
export async function encodeStudioProject(state: Record<string, unknown>): Promise<Uint8Array> {
  const files: Record<string, Uint8Array> = {}; let total = 0, count = 0;
  const binary = (bytes: Uint8Array) => { total += bytes.byteLength; if (total > PROJECT_MAX_BYTES * 2) throw Error('Project exceeds the 256 MiB unpacked limit.'); const name = `buffers/${count++}`; files[name] = bytes.slice(); return name; };
  const encode = async (value: any, depth = 0): Promise<Encoded> => {
    if (depth > 80) throw Error('Project nesting limit exceeded.');
    if (value === undefined) return { kind: 'undefined' };
    if (typeof value === 'number' && !Number.isFinite(value)) throw Error('Project contains an unsupported non-finite value.');
    if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) return { kind: 'scalar', value };
    if (value instanceof ArrayBuffer) return { kind: 'buffer', name: binary(new Uint8Array(value)) };
    if (ArrayBuffer.isView(value) && value.constructor.name in constructors) return { kind: 'typed', type: value.constructor.name, name: binary(new Uint8Array(value.buffer, value.byteOffset, value.byteLength)) };
    if (typeof File !== 'undefined' && value instanceof File) return { kind: 'file', name: binary(new Uint8Array(await value.arrayBuffer())), value: { name: value.name, type: value.type } };
    if (typeof HTMLImageElement !== 'undefined' && value instanceof HTMLImageElement) {
      const canvas = document.createElement('canvas'); canvas.width = value.naturalWidth; canvas.height = value.naturalHeight;
      if (!canvas.width || !canvas.height) throw Error('Wait for textures to finish loading before saving.');
      canvas.getContext('2d')!.drawImage(value, 0, 0);
      return { kind: 'image', value: canvas.toDataURL('image/png') };
    }
    if (value instanceof Map) return { kind: 'map', value: await Promise.all([...value].map(async ([key, item]) => [await encode(key, depth + 1), await encode(item, depth + 1)])) };
    if (Array.isArray(value)) return { kind: 'array', value: await Promise.all(value.map(item => encode(item, depth + 1))) };
    if (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) throw Error(`Unsupported project value: ${value.constructor?.name}.`);
    return { kind: 'object', value: await Promise.all(Object.entries(value).map(async ([key, item]) => [key, await encode(item, depth + 1)])) };
  };
  files['project.json'] = strToU8(JSON.stringify({ format: 'skytool-project', version: 1, state: await encode(state) }));
  if (files['project.json'].byteLength + total > PROJECT_MAX_BYTES * 2) throw Error('Project exceeds the 256 MiB unpacked limit.');
  const result = await new Promise<Uint8Array>((resolve, reject) => zip(files, { level: 1 }, (error, result) => error ? reject(error) : resolve(result)));
  if (result.byteLength > PROJECT_MAX_BYTES) throw Error('Project exceeds the 128 MiB saved limit.');
  return result;
}

export function inspectProjectArchive(bytes: Uint8Array) {
  if (!bytes.byteLength || bytes.byteLength > PROJECT_MAX_BYTES) throw Error('Invalid project size.');
  let total = 0, count = 0;
  const files = unzipSync(bytes, { filter: entry => {
    total += entry.originalSize;
    if (++count > 30000 || total > PROJECT_MAX_BYTES * 2 || !/^(project\.json|buffers\/\d+)$/.test(entry.name)) throw Error('Invalid or oversized project archive.');
    return true;
  } });
  if (!files['project.json']) throw Error('Missing project manifest.');
  const manifest = JSON.parse(strFromU8(files['project.json']));
  if (manifest.format !== 'skytool-project' || manifest.version !== 1 || manifest.state?.kind !== 'object') throw Error('Unsupported Skytool project version.');
  return { files, manifest };
}

export async function decodeStudioProject(bytes: Uint8Array): Promise<Record<string, any>> {
  const { files, manifest } = inspectProjectArchive(bytes); let count = 0;
  const decode = async (node: Encoded, depth = 0): Promise<any> => {
    if (++count > 2000000 || depth > 80 || !node || typeof node.kind !== 'string') throw Error('Invalid project structure.');
    const buffer = () => { if (!node.name || !/^buffers\/\d+$/.test(node.name) || !files[node.name]) throw Error('Missing project buffer.'); return files[node.name].slice().buffer; };
    switch (node.kind) {
      case 'undefined': return undefined;
      case 'scalar': if (node.value !== null && !['string', 'number', 'boolean'].includes(typeof node.value)) throw Error('Invalid scalar.'); return node.value;
      case 'buffer': return buffer();
      case 'typed': { const Constructor = Object.hasOwn(constructors, node.type || '') ? constructors[node.type as keyof typeof constructors] : null; if (!Constructor) throw Error('Unsupported buffer type.'); return new Constructor(buffer()); }
      case 'file': return new File([buffer()], node.value.name, { type: node.value.type });
      case 'image': {
        if (typeof node.value !== 'string' || !node.value.startsWith('data:image/png;base64,')) throw Error('Invalid saved texture.');
        const image = new Image(); image.src = node.value; await image.decode(); return image;
      }
      case 'array': return Promise.all(node.value.map((item: Encoded) => decode(item, depth + 1)));
      case 'map': return new Map(await Promise.all(node.value.map(async ([key, value]: Encoded[]) => [await decode(key, depth + 1), await decode(value, depth + 1)])));
      case 'object': {
        const entries = await Promise.all(node.value.map(async ([key, value]: [string, Encoded]) => {
          if (typeof key !== 'string' || ['__proto__', 'prototype', 'constructor'].includes(key)) throw Error('Invalid project property.');
          return [key, await decode(value, depth + 1)];
        })); return Object.fromEntries(entries);
      }
      default: throw Error('Unsupported project value.');
    }
  };
  return decode(manifest.state);
}
