using System.Security.Cryptography;
using System.Text.Json;
using System.Xml;
using CodeWalker.GameFiles;
using SharpDX;

static class LicensePlates
{
    public sealed record Mount(float[] Center, float[] Normal, float Width, float Height, string Bone);
    public sealed record Job(string Input, string Output, string Geometry, string Shaders, Mount[] Mounts);
    sealed record Piece(string Kind, float[] Positions, float[] Normals, float[] Uvs, float[]? Uvs1, float[]? Tangents, ushort[] Indices);
    static readonly JsonSerializerOptions Json = new() { PropertyNameCaseInsensitive = true };
    const string Artwork = "sky_sk_plate_art";
    const string Frame = "sky_sk_plate_frame";
    const string Signature = "sky_sk_plate_signature";
    const string PlateFont = "sky_sk_plate_font";

    static void Check(bool valid, string message)
    {
        if (!valid) throw new InvalidDataException(message);
    }

    static FragType Load(byte[] bytes)
    {
        var yft = new YftFile();
        yft.Load(bytes);
        return yft.Fragment ?? throw new InvalidDataException("CodeWalker could not read the native YFT.");
    }

    static Vector3 Point(float[] source, int index = 0) => new(source[index], source[index + 1], source[index + 2]);
    static Vector3 Native(Vector3 v) => new(-v.X, v.Z, v.Y);
    static Vector3 Linear(Vector3 v, Matrix m) => Vector3.TransformNormal(v, m);
    static Vector3 Affine(Vector3 v, Matrix m) => Linear(v, m) + m.TranslationVector;
    static VertexData Data(DrawableGeometry geo) => geo.VertexBuffer.Data1 ?? geo.VertexBuffer.Data2;
    static byte[] Hash(byte[] bytes) => SHA256.HashData(bytes);

    static ShaderFX Shader(XmlElement node, string? diffuse)
    {
        var shader = new ShaderFX();
        shader.ReadXml(node);
        shader.Unknown_12h = ushort.Parse(node.GetAttribute("unknown"));
        if (diffuse is not null)
        {
            var parameters = shader.ParametersList;
            int i = Array.FindIndex(parameters.Hashes, h => (uint)h == 4059966321u);
            Check(i >= 0 && parameters.Parameters[i].Data is TextureBase, "The original plate has no diffuse sampler.");
            ((TextureBase)parameters.Parameters[i].Data).Name = diffuse;
        }
        else
        {
            var font = shader.ParametersList.Parameters.Select(p => p.Data).OfType<TextureBase>()
                .Single(texture => texture.Name == "vehicle_generic_plate_font");
            font.Name = PlateFont;
        }
        return shader;
    }

    static AABB_s Bounds(Vector3 lo, Vector3 hi) => new() { Min = new Vector4(lo, lo.X), Max = new Vector4(hi, hi.X) };

    static DrawableGeometry TemplatePiece(Piece piece, Mount position, Matrix inverse)
    {
        var center = Point(position.Center);
        var outwards = Vector3.Normalize(Point(position.Normal));
        Check(Math.Abs(outwards.Z) > .3f, "The selected surface does not face the front or rear.");
        var right = Vector3.Normalize(Vector3.Cross(Vector3.UnitY, outwards));
        var up = Vector3.Cross(outwards, right);
        Vector3 Direction(Vector3 p) => Native(right * p.X + up * p.Y + outwards * p.Z);
        var declaration = new VertexDeclaration { Types = VertexDeclarationTypes.GTAV1,
            Flags = (uint)(0x59 | (piece.Uvs1?.Length > 0 ? 1 << 7 : 0) | (piece.Tangents?.Length > 0 ? 1 << 14 : 0)) };
        declaration.UpdateCountAndStride();
        int count = piece.Positions.Length / 3, stride = declaration.Stride;
        var data = new VertexData { Info = declaration, VertexStride = stride, VertexCount = count, VertexBytes = new byte[count * stride] };
        var lo = new Vector3(float.MaxValue);
        var hi = new Vector3(float.MinValue);
        var widthScale = position.Width / .55824f;
        var heightScale = position.Height / .13586f;
        var depthScale = Math.Min(widthScale, heightScale);
        for (int i = 0; i < count; i++)
        {
            var source = Point(piece.Positions, i * 3);
            var v = Affine(Native(center) + Direction(new Vector3(source.X * widthScale, source.Y * heightScale, source.Z * depthScale + .006f)), inverse);
            var n = Vector3.Normalize(Linear(Direction(Point(piece.Normals, i * 3)), inverse));
            data.SetVector3(i, 0, v);
            data.SetVector3(i, 3, n);
            data.VertexBytes.AsSpan(i * stride + declaration.GetComponentOffset(4), 4).Fill(255);
            data.SetVector2(i, 6, new Vector2(piece.Uvs[i * 2], piece.Uvs[i * 2 + 1]));
            if (piece.Uvs1?.Length > 0) data.SetVector2(i, 7, new Vector2(piece.Uvs1[i * 2], piece.Uvs1[i * 2 + 1]));
            if (piece.Tangents?.Length > 0)
            {
                var tangent = Vector3.Normalize(Linear(Direction(Point(piece.Tangents, i * 4)), inverse));
                data.SetVector4(i, 14, new Vector4(tangent, piece.Tangents[i * 4 + 3]));
            }
            lo = Vector3.Min(lo, v);
            hi = Vector3.Max(hi, v);
        }
        return new DrawableGeometry {
            VertexStride = declaration.Stride, VertexData = data, AABB = Bounds(lo, hi),
            VertexBuffer = new VertexBuffer { VertexStride = declaration.Stride, VertexCount = (uint)count, Info = declaration, Data1 = data, Data2 = data },
            IndexBuffer = new IndexBuffer { Indices = piece.Indices, IndicesCount = (uint)piece.Indices.Length },
        };
    }

    static DrawableModel RigidPlate(Piece[] pieces, Mount mount, Skeleton skeleton, DrawableModel reference, ushort shaderOffset)
    {
        Check(mount.Center.Length == 3 && mount.Normal.Length == 3 && mount.Center.Concat(mount.Normal).All(float.IsFinite)
            && mount.Width is >= .18f and <= .85f && mount.Height is >= .045f and <= .27f, "Invalid plate dimensions or position.");
        var bones = skeleton.Bones.Items;
        int boneIndex = Array.FindIndex(bones, b => b.Name.Equals(mount.Bone, StringComparison.OrdinalIgnoreCase));
        Check(boneIndex is >= 0 and < 256, "The plate attachment bone is missing in this vehicle model.");
        var inverse = skeleton.TransformationsInverted[boneIndex];
        var items = pieces.Select(p => TemplatePiece(p, mount, inverse)).ToArray();
        var lo = items.Select(g => new Vector3(g.AABB.Min.X, g.AABB.Min.Y, g.AABB.Min.Z)).Aggregate(Vector3.Min);
        var hi = items.Select(g => new Vector3(g.AABB.Max.X, g.AABB.Max.Y, g.AABB.Max.Z)).Aggregate(Vector3.Max);
        return new DrawableModel {
            Geometries = items, GeometriesCount1 = (ushort)items.Length, GeometriesCount2 = (ushort)items.Length, GeometriesCount3 = (ushort)items.Length,
            ShaderMapping = items.Select((_, i) => checked((ushort)(shaderOffset + i))).ToArray(),
            BoundsData = items.Select(g => g.AABB).Prepend(Bounds(lo, hi)).ToArray(), RenderMaskFlags = reference.RenderMaskFlags,
            BoneIndex = (byte)boneIndex, HasSkin = 0,
        };
    }

    static DrawableGeometry CopyDescriptor(DrawableGeometry geo) => new() {
        VFT = geo.VFT, Unknown_4h = geo.Unknown_4h, Unknown_8h = geo.Unknown_8h, Unknown_10h = geo.Unknown_10h,
        Unknown_20h = geo.Unknown_20h, Unknown_28h = geo.Unknown_28h, Unknown_30h = geo.Unknown_30h,
        Unknown_40h = geo.Unknown_40h, Unknown_48h = geo.Unknown_48h, Unknown_50h = geo.Unknown_50h,
        Unknown_62h = geo.Unknown_62h, Unknown_64h = geo.Unknown_64h, Unknown_74h = geo.Unknown_74h,
        Unknown_80h = geo.Unknown_80h, Unknown_88h = geo.Unknown_88h, Unknown_90h = geo.Unknown_90h,
        VertexBuffer = geo.VertexBuffer, IndexBuffer = geo.IndexBuffer, VertexData = geo.VertexData, BoneIds = geo.BoneIds,
        AABB = geo.AABB,
    };

    static DrawableModel CopyModel(DrawableModel model) => new() {
        VFT = model.VFT, Unknown_4h = model.Unknown_4h, Unknown_14h = model.Unknown_14h,
        Geometries = model.Geometries.Select(CopyDescriptor).ToArray(), ShaderMapping = model.ShaderMapping, BoundsData = model.BoundsData,
        GeometriesCount1 = model.GeometriesCount1, GeometriesCount2 = model.GeometriesCount1, GeometriesCount3 = model.GeometriesCount1,
        SkeletonBinding = model.SkeletonBinding, RenderMaskFlags = model.RenderMaskFlags,
    };

    public static object Install(Job job)
    {
        var original = File.ReadAllBytes(job.Input);
        var frag = Load(original);
        var drawable = frag.Drawable;
        Check(drawable?.Skeleton?.Bones?.Items?.Length > 0 && drawable.DrawableModels.High?.Length > 0,
            "The target YFT is missing a native high-detail drawable or skeleton.");
        Check(job.Mounts.Length is 1 or 2, "Choose one or two plate mounting positions.");
        var old = drawable!.DrawableModels;
        var high = old.High!;
        var group = drawable.ShaderGroup;
        var originalShaders = group.Shaders.data_items;
        var pieces = JsonSerializer.Deserialize<Piece[]>(File.ReadAllText(job.Geometry), Json)!;
        Check(pieces.Select(p => p.Kind).SequenceEqual(new[] { "frame", "artwork", "registration", "signature" }), "The SK plate geometry is incomplete.");
        var xml = new XmlDocument { XmlResolver = null };
        using (var safe = XmlReader.Create(job.Shaders, new XmlReaderSettings { DtdProcessing = DtdProcessing.Prohibit, XmlResolver = null })) xml.Load(safe);
        var nodes = xml.DocumentElement!.ChildNodes.OfType<XmlElement>().ToDictionary(n => n.GetAttribute("kind"));
        ShaderFX[] newShaders = [Shader(nodes["frame"], Frame), Shader(nodes["artwork"], Artwork),
            Shader(nodes["registration"], null), Shader(nodes["frame"], Signature)];
        var firstShader = checked((ushort)originalShaders.Length);
        using var native = new PlateResource(original);

        var oldModels = new[] { old.High, old.Med, old.Low, old.VLow, old.Extra }.OfType<DrawableModel[]>().SelectMany(m => m).ToArray();
        foreach (var geo in oldModels.SelectMany(m => m.Geometries))
        {
            native.Keep(geo.VertexBuffer, geo.VertexBufferPointer);
            native.Keep(geo.IndexBuffer, geo.IndexBufferPointer);
            if (geo.VertexData != null) native.Keep(geo.VertexData, geo.VertexDataPointer != 0 ? geo.VertexDataPointer : geo.VertexBuffer.DataPointer1);
        }
        var plates = job.Mounts.Select(m => RigidPlate(pieces, m, drawable.Skeleton, high[0], firstShader)).ToArray();
        DrawableModel[]? Level(DrawableModel[]? level) => level == null ? null : level.Select(CopyModel).Concat(plates.Select(CopyModel)).ToArray();
        var lists = new DrawableModelsBlock { High = Level(old.High), Med = Level(old.Med), Low = Level(old.Low), VLow = Level(old.VLow), Extra = old.Extra?.Select(CopyModel).ToArray() };
        foreach (var shader in newShaders) native.Place(shader);
        native.Place(lists);
        native.WriteAdded();
        var total = checked((ushort)(originalShaders.Length + newShaders.Length));
        var shaderTable = native.Allocate(total * 8);
        native.Writer.Position = shaderTable;
        for (int i = 0; i < originalShaders.Length; i++) native.Writer.Write(native.Pointer((long)group.ShadersPointer + 8L * i));
        foreach (var shader in newShaders) native.Writer.Write((ulong)shader.FilePosition);
        native.Patch((long)drawable.ShaderGroupPointer + 16, 12, w => { w.Write((ulong)shaderTable); w.Write(total); w.Write(total); });

        var draw = (long)frag.DrawablePointer;
        Check(native.Pointer(draw + 0x50) == drawable.DrawableModelsHighPointer && native.Pointer(draw + 0xa0) == drawable.DrawableModelsPointer,
            "The original drawable header is unfamiliar.");
        native.Patch(draw + 0x50, 32, w => {
            w.Write(lists.High != null ? lists.HighHeader.Pointer - 16 : 0);
            w.Write(lists.Med != null ? lists.MedHeader.Pointer - 16 : 0);
            w.Write(lists.Low != null ? lists.LowHeader.Pointer - 16 : 0);
            w.Write(lists.VLow != null ? lists.VLowHeader.Pointer - 16 : 0);
        });
        native.Patch(draw + 0x9a, 2, w => w.Write(checked((ushort)((lists.BlockLength + 15) / 16))));
        native.Patch(draw + 0xa0, 8, w => w.Write((ulong)lists.FilePosition));
        var shared = new HashSet<ulong>();
        foreach (var lod in new[] { frag.PhysicsLODGroup?.PhysicsLOD1, frag.PhysicsLODGroup?.PhysicsLOD2, frag.PhysicsLODGroup?.PhysicsLOD3 })
        foreach (var child in lod?.Children?.data_items ?? [])
        foreach (var item in new[] { child.Drawable1, child.Drawable2 }.OfType<FragDrawable>())
        foreach (var geometry in item.AllModels.SelectMany(m => m.GeometryPointers)) shared.Add(geometry);
        foreach (var pointer in oldModels.SelectMany(m => m.GeometryPointers).Distinct().Where(p => !shared.Contains(p)))
            native.Patch((long)pointer + 0x18, 8, w => w.Write(0ul));
        var updated = native.Finish(frag.FilePagesInfo);
        var reopened = Load(updated).Drawable;
        Check(reopened.Skeleton.Bones.Items.Select(b => b.Name).SequenceEqual(drawable.Skeleton.Bones.Items.Select(b => b.Name)),
            "The original vehicle skeleton did not survive the round trip.");
        Check(reopened.ShaderGroup.Shaders.data_items.Length == total, "The native plate shader table could not be reopened.");
        var expectedLevels = new[] { lists.High, lists.Med, lists.Low, lists.VLow, lists.Extra };
        var actualLevels = new[] { reopened.DrawableModels.High, reopened.DrawableModels.Med, reopened.DrawableModels.Low, reopened.DrawableModels.VLow, reopened.DrawableModels.Extra };
        for (int level = 0; level < expectedLevels.Length; level++)
        {
            var expected = expectedLevels[level];
            var actual = actualLevels[level];
            Check(expected?.Length == actual?.Length, "The native drawable LOD structure changed during reopening.");
            if (expected is null || actual is null) continue;
            for (int m = 0; m < expected.Length; m++)
            {
                var a = actual[m]; var b = expected[m];
                Check(a.SkeletonBinding == b.SkeletonBinding && a.ShaderMapping.SequenceEqual(b.ShaderMapping), "A model binding changed during plate export.");
                for (int i = 0; i < a.Geometries.Length; i++)
                {
                    var av = a.Geometries[i]; var bv = b.Geometries[i];
                    Check(Data(av).VertexBytes.SequenceEqual(Data(bv).VertexBytes) && av.IndexBuffer.Indices.SequenceEqual(bv.IndexBuffer.Indices)
                        && (av.BoneIds ?? []).SequenceEqual(bv.BoneIds ?? []), "An existing or new geometry did not round-trip.");
                }
            }
        }
        File.WriteAllBytes(job.Output, updated);
        return new { sha256 = Convert.ToHexString(Hash(updated)).ToLowerInvariant(), mounts = job.Mounts.Length,
            highModels = reopened.DrawableModels.High.Length, preservedModels = oldModels.Length };
    }
}
