export type TextureUvChannel = 0 | 1;
export type UvChannelSelection = 'material' | TextureUvChannel;

export interface TextureUvBinding {
  textureUvChannel?: TextureUvChannel;
  textureSampler?: string;
}

export function resolveTextureUvChannel(binding: TextureUvBinding, selection: UvChannelSelection = 'material'): TextureUvChannel {
  return selection === 'material' ? binding.textureUvChannel ?? 0 : selection;
}

export function getTextureUvs(part: TextureUvBinding & { uvs: Float32Array; uvsSecondary?: Float32Array }, selection: UvChannelSelection = 'material'): Float32Array | undefined {
  return resolveTextureUvChannel(part, selection) === 1 ? part.uvsSecondary : part.uvs;
}

/** Sampler UV semantics from Sollumz/szio's GTA V shader definitions:
 * https://github.com/Sollumz/szio/blob/main/src/szio/gta5/Shaders.xml
 * The texture name and presence of an unrelated second sampler do not select a UV channel.
 */
export function shaderTextureUvChannel(shader: string, sampler: string): TextureUvChannel {
  const name = shader.toLowerCase().replace(/\.sps$/, '');
  if (name === 'vehicle_paint9' && sampler === 'DiffuseSampler') {
    throw new Error('vehicle_paint9 DiffuseSampler requires UV2, which this importer does not yet support.');
  }
  if (name === 'vehicle_paint8' && sampler === 'DiffuseSampler') return 1;
  if (/^vehicle_paint(?:3|4|5|6|7|8|9)(?:_|$)/.test(name) && sampler === 'DiffuseSampler2') return 1;
  if (name === 'vehicle_paint3_lvr' && sampler === 'DiffuseSampler3') return 1;
  return 0;
}
