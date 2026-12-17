using System.Security.Cryptography;
using System.Text.Json;
using CodeWalker.GameFiles;
using BCnEncoder.Encoder;
using BCnEncoder.Shared;

// YFT writes are limited to independently reopened, bounded patches. Never call YftFile.Save().
static class Program
{
    static readonly JsonSerializerOptions Json = new() { PropertyNameCaseInsensitive = true, PropertyNamingPolicy = JsonNamingPolicy.CamelCase, WriteIndented = true };
    static string Hash(byte[] bytes) => Convert.ToHexString(SHA256.HashData(bytes)).ToLowerInvariant();
    sealed record Update(string Name, string File, int Width, int Height, int Levels);
    sealed record DictionaryJob(string? Input, string Output, Update[] Updates);
    sealed record Job(string[] Models, DictionaryJob[] Dictionaries, string[]? Inventories = null, string[]? Metadata = null, LicensePlates.Job[]? Plates = null, ExportMark.Job[]? Marks = null);

    static object InspectSirenMeta(string file)
    {
        var bytes = File.ReadAllBytes(file);
        if (bytes.Length > 2 * 1024 * 1024) throw new Exception("META exceeds independent reader budget.");
        var xml = new System.Xml.XmlDocument { XmlResolver = null };
        using var reader = System.Xml.XmlReader.Create(new MemoryStream(bytes), new System.Xml.XmlReaderSettings { DtdProcessing = System.Xml.DtdProcessing.Prohibit, XmlResolver = null });
        xml.Load(reader);
        if (xml.DocumentElement?.Name != "CVehicleModelInfoVarGlobal") return new { file = Path.GetFileName(file), settings = Array.Empty<object>() };
        var settings = new CVehicleModelInfoVarGlobal(xml.DocumentElement).Sirens ?? Array.Empty<sirenSettings>();
        var originals = xml.SelectNodes("/CVehicleModelInfoVarGlobal/Sirens/Item");
        if (originals?.Count != settings.Length) throw new Exception("Independent META setting inventory mismatch.");
        return new { file = Path.GetFileName(file), settings = settings.Select((setting, index) => {
            var value = originals[index]?.SelectSingleNode("id")?.Attributes?["value"]?.Value ?? throw new Exception("Missing original META setting ID.");
            var id = value.StartsWith("0x", StringComparison.OrdinalIgnoreCase) ? Convert.ToUInt32(value[2..], 16) : uint.Parse(value);
            return new { id, bpm = setting.sequencerBpm, timeMultiplier = setting.timeMultiplier,
                lights = (setting.sirens ?? Array.Empty<sirenLight>()).Select(light => new { color = "#" + (light.color & 0xffffff).ToString("X6"),
                    sequencer = light.flashiness?.sequencer, multiples = light.flashiness?.multiples, light.flash, light.intensity }) };
        }) };
    }

    static IEnumerable<IResourceBlock> Blocks(IResourceBlock root)
    {
        var seen = new HashSet<IResourceBlock>(ReferenceEqualityComparer.Instance);
        var pending = new Stack<IResourceBlock>(); pending.Push(root);
        while (pending.Count > 0)
        {
            var block = pending.Pop();
            if (block == null || !seen.Add(block)) continue;
            yield return block;
            if (block is IResourceSystemBlock system)
            {
                foreach (var child in system.GetReferences()) if (child != null) pending.Push(child);
                foreach (var child in system.GetParts()) if (child.Item2 != null) pending.Push(child.Item2);
            }
        }
    }

    static object InspectModel(string file)
    {
        var bytes = File.ReadAllBytes(file);
        var yft = new YftFile(); yft.Load(bytes);
        if (yft.Fragment?.Drawable == null) throw new Exception("CodeWalker could not reopen the vehicle fragment: " + Path.GetFileName(file));
        var blocks = Blocks(yft.Fragment).ToArray();
        var refs = new List<object>();
        foreach (var group in blocks.OfType<ShaderGroup>())
        foreach (var shader in group.Shaders?.data_items ?? Array.Empty<ShaderFX>())
        {
            var parameters = shader.ParametersList?.Parameters;
            var hashes = shader.ParametersList?.Hashes;
            if (parameters == null || hashes == null) continue;
            for (int i = 0; i < Math.Min(parameters.Length, hashes.Length); i++)
            {
                if (parameters[i].Data is not TextureBase texture || string.IsNullOrEmpty(texture.Name)) continue;
                refs.Add(new { shaderHash = shader.FileName.Hash, samplerHash = (uint)hashes[i], texture = texture.Name,
                    embedded = EmbeddedTextureLayout.Address(group, texture) != 0,
                    embeddedAddress = EmbeddedTextureLayout.Address(group, texture),
                    diffuseReuse = Enumerable.Range(0, Math.Min(parameters.Length, hashes.Length)).Any(j =>
                        new uint[] { 4059966321, 726757629, 3370697346 }.Contains((uint)hashes[j]) // DiffuseSampler / TextureSampler / diffuseTex
                        && parameters[j].Data is TextureBase diffuse
                        && string.Equals(diffuse.Name, texture.Name, StringComparison.OrdinalIgnoreCase)
                        && EmbeddedTextureLayout.Address(group, diffuse) == EmbeddedTextureLayout.Address(group, texture)) });
            }
        }
        // Independent reader evidence includes the exact vertex bytes and decoded UV channels.
        var vertices = blocks.OfType<VertexBuffer>().SelectMany(buffer => new[] { (data: buffer.Data1, address: buffer.DataPointer1), (data: buffer.Data2, address: buffer.DataPointer2) })
            .Where(entry => entry.data?.Info != null && entry.data.VertexBytes != null && entry.address != 0).DistinctBy(entry => entry.address).Select(entry => {
            var v = entry.data;
            var channels = new List<object>();
            for (int c = 6; c <= 7; c++)
            {
                if ((((uint)v.Info.Flags) & (1u << c)) == 0) continue;
                using var stream = new MemoryStream(); using var writer = new BinaryWriter(stream);
                for (int i = 0; i < v.VertexCount; i++)
                {
                    float u, tv;
                    if (v.Info.GetComponentType(c) == VertexComponentType.Half2) { var uv = v.GetHalf2(i, c); u = (float)uv.X; tv = (float)uv.Y; }
                    else if (v.Info.GetComponentType(c) == VertexComponentType.Float2) { var uv = v.GetVector2(i, c); u = uv.X; tv = uv.Y; }
                    else throw new Exception("Unsupported CodeWalker UV component type.");
                    writer.Write(u); writer.Write(1f - tv);
                }
                channels.Add(new { channel = c - 6, sha256 = Hash(stream.ToArray()) });
            }
            return new { address = entry.address, count = v.VertexCount, stride = v.VertexStride, sha256 = Hash(v.VertexBytes), channels };
        }).ToArray();
        var bones = yft.Fragment.Drawable.Skeleton?.Bones?.Items;
        var skeletonFingerprint = Hash(System.Text.Encoding.UTF8.GetBytes(JsonSerializer.Serialize(bones?.Select(b => new {
            b.Name, b.Tag, b.Index, b.ParentIndex,
            translation = new[] { b.Translation.X, b.Translation.Y, b.Translation.Z },
            rotation = new[] { b.Rotation.X, b.Rotation.Y, b.Rotation.Z, b.Rotation.W }, scale = new[] { b.Scale.X, b.Scale.Y, b.Scale.Z }
        }), Json)));
        return new { file = Path.GetFileName(file), sha256 = Hash(bytes), drawableName = yft.Fragment.Drawable.Name, skeletonFingerprint, drawables = blocks.OfType<DrawableBase>().Count(),
            geometries = blocks.OfType<DrawableGeometry>().Count(), skeletons = blocks.OfType<Skeleton>().Count(), textureReferences = refs, vertexBuffers = vertices,
            nativeLayout = NativeModelLayout.Describe(blocks, yft.Fragment.Drawable),
            emergencyLights = EmergencyLightLayout.Describe(blocks, yft.Fragment),
            embeddedTextures = blocks.OfType<Texture>().Where(t => t.Data?.FullData?.Length > 0).Select(DescribeTexture).ToArray() };
    }

    static object InspectDictionary(string file)
    {
        var ytd = new YtdFile(); ytd.Load(File.ReadAllBytes(file));
        var textures = ytd.TextureDict?.Textures?.data_items ?? throw new Exception("Cannot independently open original YTD.");
        if (textures.Any(t => t?.Data?.FullData == null || string.IsNullOrEmpty(t.Name)) ||
            textures.GroupBy(t => t.Name.ToLowerInvariant()).Any(g => g.Count() > 1))
            throw new Exception("Incomplete or ambiguous original dictionary.");
        return new { file = Path.GetFileName(file), sha256 = Hash(File.ReadAllBytes(file)),
            textures = textures.Select(DescribeTexture).ToArray() };
    }

    static object DescribeTexture(Texture t) => new { name = t.Name, address = t.DataPointer,
                length = t.Data.FullData.Length, width = t.Width, height = t.Height,
                levels = t.Levels, stride = t.Stride, format = t.Format.ToString(),
                payloadHash = Hash(t.Data.FullData), identity = TextureIdentity(t),
                metadata = JsonSerializer.Serialize(new { t.Name, t.Width, t.Height, t.Depth,
                    t.Stride, t.Levels, t.Format, t.UsageData, t.ExtraFlags }, Json) };

    static string TextureIdentity(Texture texture) => JsonSerializer.Serialize(new {
        texture.Name, texture.Width, texture.Height, texture.Depth, texture.Stride, texture.Levels, texture.Format,
        texture.UsageData, texture.ExtraFlags, data = Hash(texture.Data.FullData)
    });

    static object WriteDictionary(DictionaryJob job)
    {
        var ytd = new YtdFile();
        if (job.Input != null) ytd.Load(File.ReadAllBytes(job.Input));
        var textures = ytd.TextureDict?.Textures?.data_items?.ToList() ?? new List<Texture>();
        if (textures.Any(t => t == null || string.IsNullOrEmpty(t.Name) || t.Data?.FullData == null)) throw new Exception("Incomplete source texture dictionary.");
        if (textures.GroupBy(t => t.Name.ToLowerInvariant()).Any(g => g.Count() > 1)) throw new Exception("Duplicate texture names in source dictionary.");
        var before = textures.ToDictionary(t => t.Name.ToLowerInvariant(), TextureIdentity);
        var originalPayloads = textures.ToDictionary(t => t.Name.ToLowerInvariant(), t => Hash(t.Data.FullData));
        var expected = new Dictionary<string, string>();
        var sourcePixels = new Dictionary<string, string>();
        foreach (var update in job.Updates)
        {
            var texture = textures.SingleOrDefault(t => string.Equals(t.Name, update.Name, StringComparison.OrdinalIgnoreCase));
            if (texture == null) { texture = new Texture { Name = update.Name, NameHash = JenkHash.GenHash(update.Name.ToLowerInvariant()) }; textures.Add(texture); }
            texture.Width = checked((ushort)update.Width); texture.Height = checked((ushort)update.Height);
            texture.Depth = 1; texture.Stride = checked((ushort)update.Width);
            texture.Format = TextureFormat.D3DFMT_DXT5;
            var raw = File.ReadAllBytes(update.File);
            sourcePixels[update.Name.ToLowerInvariant()] = Hash(raw.Take(update.Width * update.Height * 4).ToArray());
            var encoder = new BcEncoder(CompressionFormat.Bc3);
            encoder.OutputOptions.Quality = CompressionQuality.Balanced;
            encoder.OutputOptions.GenerateMipMaps = false;
            // Explicit alpha-aware mip pixels come from the server. Legacy RAGE strides
            // require block-aligned levels. NPOT sizes may retain just the top mip;
            // do not write incompatible padded lower levels or compressed 2x2 tails.
            using var encoded = new MemoryStream();
            int w = update.Width, h = update.Height, offset = 0, levels = 0;
            while (Math.Min(w, h) >= 4 && w % 4 == 0 && h % 4 == 0)
            {
                int length = w * h * 4;
                encoded.Write(encoder.EncodeToRawBytes(raw.AsSpan(offset, length), w, h, PixelFormat.Bgra32)[0]);
                offset += length; w /= 2; h /= 2; levels++;
            }
            texture.Levels = checked((byte)levels);
            texture.Data = new TextureData { FullData = encoded.ToArray() };
            expected[update.Name.ToLowerInvariant()] = TextureIdentity(texture);
        }
        ytd.TextureDict ??= new TextureDictionary();
        ytd.TextureDict.BuildFromTextureList(textures);
        File.WriteAllBytes(job.Output, ytd.Save());
        // A separate reader instance must reopen the completed native resource before it is released.
        var reopened = new YtdFile(); reopened.Load(File.ReadAllBytes(job.Output));
        var written = reopened.TextureDict?.Textures?.data_items ?? throw new Exception("Exported YTD cannot be reopened.");
        if (written.Length != textures.Count) throw new Exception("YTD round trip lost textures.");
        foreach (var texture in written)
        {
            string key = texture.Name.ToLowerInvariant(), identity = TextureIdentity(texture);
            if (expected.TryGetValue(key, out var updated)) { if (identity != updated) throw new Exception("Updated texture changed during YTD round trip: " + key); }
            else if (!before.TryGetValue(key, out var original) || identity != original) throw new Exception("Unrelated texture changed: " + key);
        }
        return new { file = Path.GetFileName(job.Output), sha256 = Hash(File.ReadAllBytes(job.Output)), sourceTextures = before.Count, exportedTextures = written.Length, preservedTextures = before.Count - job.Updates.Count(u => before.ContainsKey(u.Name.ToLowerInvariant())),
            textures = written.Select(t => new { name = t.Name, width = t.Width, height = t.Height, levels = t.Levels, format = t.Format.ToString(), sha256 = Hash(t.Data.FullData),
                originalSha256 = originalPayloads.GetValueOrDefault(t.Name.ToLowerInvariant()),
                sourcePixelSha256 = sourcePixels.GetValueOrDefault(t.Name.ToLowerInvariant()), updated = expected.ContainsKey(t.Name.ToLowerInvariant()) }).ToArray() };
    }

    static int Main(string[] args)
    {
        try
        {
            RpfManager.IsGen9 = false;
            var job = JsonSerializer.Deserialize<Job>(File.ReadAllText(args[0]), Json) ?? throw new Exception("Invalid export job.");
            var models = job.Models.Select(InspectModel).ToArray();
            var dictionaries = job.Dictionaries.Select(WriteDictionary).ToArray();
            var inventories = (job.Inventories ?? Array.Empty<string>()).Select(InspectDictionary).ToArray();
            var metaSettings = (job.Metadata ?? Array.Empty<string>()).Select(InspectSirenMeta).ToArray();
            var plates = (job.Plates ?? Array.Empty<LicensePlates.Job>()).Select(LicensePlates.Install).ToArray();
            var marks = (job.Marks ?? Array.Empty<ExportMark.Job>()).Select(ExportMark.Apply).ToArray();
            File.WriteAllText(args[1], JsonSerializer.Serialize(new { protocolVersion = 2, emergencyLightsVersion = 2, emergencyControlsVersion = 1, licensePlatesVersion = 1, exportMarkVersion = 1, reader = "CodeWalker.Core", sourceCommit = "485d56bec00262ed7fa472261cce7bbc6202b96e", models, dictionaries, inventories, metaSettings, plates, marks }, Json));
            return 0;
        }
        catch (Exception error) { Console.Error.WriteLine(error.Message); return 1; }
    }
}
