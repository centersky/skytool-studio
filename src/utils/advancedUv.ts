export interface NativeUvEdit {
  model: string;
  componentId: string;
  targetTexture: string;
  projection: 'existing' | 'xy' | 'xz' | 'yz';
  region: { u: number; v: number; width: number; height: number };
  island?: { triangles: number[]; matrix: [number, number, number, number, number, number] };
}

export interface NativeUvSource {
  componentId: string;
  vertexOffset: number;
  vertexIndices: Uint32Array;
  triangleIndices: Uint32Array;
}

export interface NativeUvComponent {
  id: string;
  model: string;
  parts: string[];
  triangles: number;
  texture: string | null;
  targets: string[];
  unsupported: string[];
}

export interface AdvancedUvInspection {
  components: NativeUvComponent[];
  suggestedRegion: NativeUvEdit['region'] | null;
  suggestedRegions: Record<string, NativeUvEdit['region'] | null>;
  limitations: string[];
}

export const ADVANCED_UV_LIMITATIONS = [
  'Edits use existing native geometry, UV channels and compatible paint materials. New geometry, vertex channels and shader cloning are unsupported.',
  'Visual transforms affect only selected native island vertices. Adding a surface may affect all listed parts of its native component.',
  'Shared vertex buffers cannot be edited independently. Existing mirrored/overlapping UVs stay shared.',
  'Base and hi models must be supplied and edited explicitly; missing companions are never generated.',
];

export function validateNativeUvEdit(edit: NativeUvEdit): void {
  if (!edit || typeof edit.model !== 'string' || typeof edit.componentId !== 'string' || typeof edit.targetTexture !== 'string'
    || !['existing', 'xy', 'xz', 'yz'].includes(edit.projection)) throw new Error('Invalid native UV edit.');
  const r = edit.region;
  if (edit.island) {
    const { triangles, matrix } = edit.island;
    if (!Array.isArray(triangles) || !triangles.length || triangles.length > 200000 || !triangles.every(index => Number.isSafeInteger(index) && index >= 0)
      || new Set(triangles).size !== triangles.length || !Array.isArray(matrix) || matrix.length !== 6 || !matrix.every(value => Number.isFinite(value) && Math.abs(value) < 10000)
      || Math.abs(matrix[0] * matrix[3] - matrix[1] * matrix[2]) < 1e-10) throw new Error('Invalid native island transform.');
  }
  const minSize = edit.island ? 1e-10 : .002;
  if (!r || ![r.u, r.v, r.width, r.height].every(Number.isFinite) || r.u < -1e-7 || r.v < -1e-7 || r.width < minSize || r.height < minSize
    || r.u + r.width > 1 + 1e-7 || r.v + r.height > 1 + 1e-7) throw new Error('UV region must fit inside 0–1 and have a positive size.');
}
