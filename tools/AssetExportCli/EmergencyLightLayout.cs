using CodeWalker.GameFiles;

// Read-only addresses. The bounded TypeScript writer never serializes a YFT.
static class EmergencyLightLayout
{
    public static object Describe(IEnumerable<IResourceBlock> blocks, FragType fragment)
    {
        var all = blocks.ToArray();
        var lights = new List<(LightAttributes light, Skeleton? skeleton)>();
        lights.AddRange((fragment.LightAttributes?.data_items ?? Array.Empty<LightAttributes>())
            .Select(l => (l, fragment.Drawable?.Skeleton)));
        foreach (var drawable in all.OfType<Drawable>())
            lights.AddRange((drawable.LightAttributes?.data_items ?? Array.Empty<LightAttributes>())
                .Select(l => (l, drawable.Skeleton ?? fragment.Drawable?.Skeleton)));
        return lights.GroupBy(entry => entry.light.FilePosition).Select(group => {
            var entry = group.First();
            var l = entry.light;
            var bone = entry.skeleton?.Bones?.Items?.SingleOrDefault(b => b.Tag == l.BoneId);
            var boneNames = group.Select(owner => owner.skeleton?.Bones?.Items?.SingleOrDefault(b => b.Tag == owner.light.BoneId)?.Name)
                .Where(name => !string.IsNullOrEmpty(name)).Distinct().ToArray();
            return new {
                address = l.FilePosition, length = l.BlockLength,
                owners = group.Count(), boneNames,
                color = $"#{l.ColorR:X2}{l.ColorG:X2}{l.ColorB:X2}",
                volumeColor = $"#{l.VolumeOuterColorR:X2}{l.VolumeOuterColorG:X2}{l.VolumeOuterColorB:X2}",
                boneId = l.BoneId, bone = bone?.Name,
                position = new[] { l.Position.X, l.Position.Y, l.Position.Z },
                l.Flashiness, l.Flags, l.Intensity, l.GroupId, l.LightHash,
                type = l.Type.ToString()
            };
        }).ToArray();
    }
}
