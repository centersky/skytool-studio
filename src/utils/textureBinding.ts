import { normalizeTextureTarget } from './uvTemplateRenderer';
import type { RageMaterialSpec } from './rageFormats';

export function resetMaterialUvTransforms(materials: Record<string, RageMaterialSpec>): Record<string, RageMaterialSpec> {
  return Object.fromEntries(Object.entries(materials).map(([id, material]) => [id, {
    ...material, uvScale: 1, uvOffsetU: 0, uvOffsetV: 0, uvRotationDeg: 0,
  }]));
}

/** Authored material names are identities. Similar names can refer to different atlases. */
export function findExactTexture<T>(textures: ReadonlyMap<string, T>, name?: string | null): T | undefined {
  return name ? textures.get(normalizeTextureTarget(name)) : undefined;
}

export function getBoundLiveryImage<T>(binding: { image: T; targetTextureName: string | null } | null, target: string | null): T | null {
  if (!binding) return null;
  return normalizeTextureTarget(binding.targetTextureName || '') === normalizeTextureTarget(target || '') ? binding.image : null;
}

/** A late image response must never commit after another selection, import, or scene reset. */
export class LatestTextureLoad {
  private revision = 0;

  cancel(): void { this.revision++; }

  async run<T>(load: () => Promise<T>, commit: (value: T) => void, signal?: AbortSignal): Promise<boolean> {
    const revision = ++this.revision;
    try {
      const value = await load();
      if (revision !== this.revision || signal?.aborted) return false;
      commit(value);
      return true;
    } catch (error) {
      if (revision !== this.revision || signal?.aborted) return false;
      throw error;
    }
  }
}
