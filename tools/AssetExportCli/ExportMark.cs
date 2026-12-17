using System.Security.Cryptography;
using System.Text;
using CodeWalker.GameFiles;

static class ExportMark
{
    public sealed record Job(string Input, string Output);
    public sealed record Result(string SourceSha256, string Sha256, string Mark, bool Added);

    const string Suffix = "[SKYTOOL]";
    // FragDrawable::NamePointer. The fragment archetype name and shader, bone and
    // texture names are separate fields and are left intact.
    const long DrawableNamePointerOffset = 0x130;

    static string Hash(byte[] bytes) => Convert.ToHexString(SHA256.HashData(bytes)).ToLowerInvariant();

    static FragType Load(byte[] bytes)
    {
        var file = new YftFile();
        file.Load(bytes);
        if (file.Fragment?.Drawable is null)
            throw new InvalidDataException("A native SKYTOOL mark requires a readable PC vehicle fragment.");
        return file.Fragment;
    }

    public static Result Apply(Job job)
    {
        var original = File.ReadAllBytes(job.Input);
        var source = Load(original);
        var drawable = source.Drawable;
        var authoredName = drawable.Name ?? "";
        var sourceHash = Hash(original);
        if (authoredName == Suffix || authoredName.EndsWith(" " + Suffix, StringComparison.Ordinal))
        {
            File.WriteAllBytes(job.Output, original);
            return new Result(sourceHash, sourceHash, "SKYTOOL", false);
        }

        var name = authoredName.Length == 0 ? Suffix : authoredName + " " + Suffix;
        if (source.FilePagesInfo is null)
            throw new InvalidDataException("The original vehicle has no readable RSC7 page table.");
        using var resource = new PlateResource(original, appendBudget: 8 * 1024, minimumPageSize: 4 * 1024);
        var pointer = checked((long)source.DrawablePointer + DrawableNamePointerOffset);
        if (resource.Pointer(pointer) != drawable.NamePointer)
            throw new InvalidDataException("The original drawable does not use the expected PC RSC7 name field.");

        var authoredBytes = resource.ReadOriginalString(drawable.NamePointer, 2048);
        var suffix = Encoding.ASCII.GetBytes((authoredBytes.IsEmpty ? "" : " ") + Suffix + "\0");
        var length = authoredBytes.Length + suffix.Length;
        if (length > 2048)
            throw new InvalidDataException("The original drawable name is too large to add the SKYTOOL mark safely.");
        var offset = resource.Allocate(length);
        resource.Writer.Position = offset;
        resource.Writer.Write(authoredBytes.ToArray());
        resource.Writer.Write(suffix);
        resource.Patch(pointer, sizeof(ulong), writer => writer.Write((ulong)offset));
        var marked = resource.Finish(source.FilePagesInfo);
        var reopened = Load(marked);
        if (reopened.Drawable.Name != name || reopened.Name != source.Name || reopened.DrawablePointer != source.DrawablePointer)
            throw new InvalidDataException("CodeWalker could not verify the SKYTOOL mark on the original drawable.");

        File.WriteAllBytes(job.Output, marked);
        return new Result(sourceHash, Hash(marked), "SKYTOOL", true);
    }
}
