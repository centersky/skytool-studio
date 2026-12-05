import type { BufferAttribute, InterleavedBufferAttribute, Mesh } from 'three';

export type UvDraftOriginals = Map<Mesh, { attribute: BufferAttribute | InterleavedBufferAttribute; values: Float32Array }>;

export function applyMeshUvDraft(mesh: Mesh, draft: { uvs: Float32Array; channel: 0 | 1 } | undefined, originals: UvDraftOriginals): void {
  const attribute = mesh.geometry.getAttribute('uv');
  if (!draft || !attribute || attribute.count * 2 !== draft.uvs.length || (mesh.userData.uvChannel ?? mesh.userData.textureUvChannel ?? 0) !== draft.channel) return;
  // Material/shading updates may replace the attribute with fresh authored UVs.
  // Keep that exact replacement as the restoration source, never a stale draft.
  if (originals.get(mesh)?.attribute !== attribute) originals.set(mesh, { attribute, values: new Float32Array(attribute.array) });
  (attribute.array as Float32Array).set(draft.uvs); attribute.needsUpdate = true;
}

export function restoreMeshUvDrafts(originals: UvDraftOriginals): void {
  for (const [mesh, saved] of originals) {
    if (mesh.geometry.getAttribute('uv') !== saved.attribute) continue;
    (saved.attribute.array as Float32Array).set(saved.values); saved.attribute.needsUpdate = true;
  }
  originals.clear();
}
