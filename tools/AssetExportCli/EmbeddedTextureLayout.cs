using CodeWalker.GameFiles;

// Resolve the original shader-local dictionary before considering external YTDs.
static class EmbeddedTextureLayout
{
    public static ulong Address(ShaderGroup? group, TextureBase texture)
    {
        if (texture is Texture direct && direct.Data?.FullData?.Length > 0) return direct.DataPointer;
        var matches = group?.TextureDictionary?.Textures?.data_items?
            .Where(t => string.Equals(t.Name, texture.Name, StringComparison.OrdinalIgnoreCase)).ToArray() ?? Array.Empty<Texture>();
        if (matches.Length > 1) throw new Exception("Ambiguous shader-local embedded texture: " + texture.Name);
        return matches.SingleOrDefault()?.DataPointer ?? 0;
    }
}
