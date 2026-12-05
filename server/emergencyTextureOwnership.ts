export interface EmergencyTextureReference { texture: string; embeddedAddress?: number }
export interface EmergencyTextureOwner { file: string; address: number; embedded: boolean }

/** The independent reader resolves the shader-local dictionary, never a name-only global match. */
export function emergencyTextureOwner(model: string, ref: EmergencyTextureReference,
  embedded: Array<{ name: string; address: number }>, dictionaries: Array<{ file: string; textures: Array<{ name: string; address: number }> }>): EmergencyTextureOwner | null {
  if (ref.embeddedAddress) {
    const matches = embedded.filter(t => t.address === ref.embeddedAddress && t.name.toLowerCase() === ref.texture.toLowerCase());
    if (matches.length !== 1) throw new Error('Ambiguous or missing shader-local embedded texture descriptor.');
    return { file: model, address: matches[0].address, embedded: true };
  }
  const owners = dictionaries.flatMap(d => d.textures.filter(t => t.name.toLowerCase() === ref.texture.toLowerCase())
    .map(t => ({ file: d.file, address: t.address, embedded: false })));
  if (owners.length > 1) throw new Error('Texture exists in multiple original dictionaries; import an unambiguous set.');
  return owners[0] || null;
}

export const emergencyTextureOwnerKey = (owner: EmergencyTextureOwner | null, texture: string) => owner
  ? `${owner.file}:${owner.address}` : `missing:${texture.toLowerCase()}`;
