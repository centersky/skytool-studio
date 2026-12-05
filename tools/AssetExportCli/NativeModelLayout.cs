using CodeWalker.GameFiles;

// Read-only native descriptors. The web server's bounded writer uses original
// resource addresses; it never serializes fragments through YftFile.Save().
static class NativeModelLayout
{
    public static object Describe(IEnumerable<IResourceBlock> blocks, DrawableBase root)
    {
        var result = new List<object>();
        foreach (var drawable in blocks.OfType<DrawableBase>())
        {
            var group = drawable.ShaderGroup ?? root.ShaderGroup;
            var shaders = group?.Shaders?.data_items ?? Array.Empty<ShaderFX>();
            var assignments = shaders.Select((shader, index) => {
                var textures = new List<object>();
                var parameters = shader?.ParametersList?.Parameters;
                var hashes = shader?.ParametersList?.Hashes;
                if (parameters != null && hashes != null)
                    for (int i = 0; i < Math.Min(parameters.Length, hashes.Length); i++)
                        if (parameters[i].Data is TextureBase texture)
                            textures.Add(new { samplerHash = (uint)hashes[i], texture = texture.Name, embeddedAddress = EmbeddedTextureLayout.Address(group, texture) });
                return new { index, shaderHash = shader?.FileName.Hash ?? 0, textures };
            }).ToArray();
            foreach (var model in drawable.AllModels ?? Array.Empty<DrawableModel>())
            {
                var geometries = model.Geometries ?? Array.Empty<DrawableGeometry>();
                for (int slot = 0; slot < geometries.Length; slot++)
                {
                    var geometry = geometries[slot];
                    var vb = geometry?.VertexBuffer;
                    var data = vb?.Data1 ?? vb?.Data2;
                    if (geometry == null || data?.Info == null || geometry.IndexBuffer == null) continue;
                    var channels = Enumerable.Range(0, 16).Where(c => (((uint)data.Info.Flags) & (1u << c)) != 0)
                        .Select(c => new { channel = c, offset = data.Info.GetComponentOffset(c), type = (int)data.Info.GetComponentType(c) }).ToArray();
                    var bones = (drawable.Skeleton ?? root.Skeleton)?.Bones?.Items;
                    var usedBones = new HashSet<int>();
                    foreach (var vertex in (geometry.IndexBuffer.Indices ?? Array.Empty<ushort>()).Distinct())
                    {
                        int bone = model.BoneIndex;
                        if ((((uint)data.Info.Flags) & 4u) != 0)
                        {
                            int offset = vertex * data.VertexStride + data.Info.GetComponentOffset(2), lane = 0;
                            if ((((uint)data.Info.Flags) & 2u) != 0)
                            {
                                int weights = vertex * data.VertexStride + data.Info.GetComponentOffset(1);
                                for (int candidate = 1; candidate < 4; candidate++)
                                    if (data.VertexBytes[weights + candidate] > data.VertexBytes[weights + lane]) lane = candidate;
                            }
                            int palette = data.VertexBytes[offset + lane];
                            bone = geometry.BoneIds != null && palette < geometry.BoneIds.Length ? geometry.BoneIds[palette] : palette;
                        }
                        usedBones.Add(bone);
                    }
                    result.Add(new {
                        id = $"{model.ShaderMappingPointer:x}:{slot}",
                        drawable = drawable.ShaderGroupPointer != 0 ? drawable.ShaderGroupPointer : root.ShaderGroupPointer,
                        geometry = model.GeometryPointers?[slot] ?? 0,
                        shaderMapping = model.ShaderMappingPointer, slot, shaderIndex = geometry.ShaderID,
                        bone = bones != null && model.BoneIndex < bones.Length ? bones[model.BoneIndex].Name : $"bone_{model.BoneIndex}",
                        boneNames = usedBones.Order().Select(b => bones != null && b < bones.Length ? bones[b].Name : $"bone_{b}").ToArray(),
                        vertexBuffer = geometry.VertexBufferPointer, dataAddresses = new[] { vb!.DataPointer1, vb.DataPointer2 }.Where(a => a != 0).Distinct().ToArray(),
                        vertices = data.VertexCount, stride = data.VertexStride, channels,
                        indices = geometry.IndexBuffer.IndicesPointer, indexCount = geometry.IndexBuffer.Indices?.Length ?? 0,
                        assignments
                    });
                }
            }
        }
        return result;
    }
}
