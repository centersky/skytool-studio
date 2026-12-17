using System.Buffers.Binary;
using System.IO.Compression;
using CodeWalker.GameFiles;

sealed class PlateResource : IDisposable
{
    const long SystemBase = 0x50000000;
    const long GraphicsBase = 0x60000000;
    readonly byte[] header;
    readonly byte[] original;
    readonly byte[] graphics;
    readonly MemoryStream system;
    readonly MemoryStream graphicsWriter = new();
    readonly HashSet<IResourceBlock> seen = new(ReferenceEqualityComparer.Instance);
    readonly List<IResourceBlock> added = [];
    readonly List<(int Start, int Length)> edits = [];
    readonly RpfResourcePageFlags originalFlags;
    readonly uint[] counts;
    readonly int pageIndex, pageSize;
    readonly long prefix;
    long cursor;
    public ResourceDataWriter Writer { get; }
    public int GraphicsPages { get; }

    static void Check(bool valid, string message)
    {
        if (!valid) throw new InvalidDataException(message);
    }

    public PlateResource(byte[] bytes, int appendBudget = 512 * 1024, int minimumPageSize = 128 * 1024)
    {
        Check(bytes.Length >= 16 && BinaryPrimitives.ReadUInt32LittleEndian(bytes) == 0x37435352
            && BinaryPrimitives.ReadUInt32LittleEndian(bytes.AsSpan(4)) == 162, "Expected a PC RSC7 vehicle.");
        header=bytes[..16];
        originalFlags=new RpfResourcePageFlags(BinaryPrimitives.ReadUInt32LittleEndian(header.AsSpan(8)));
        var gfxFlags=new RpfResourcePageFlags(BinaryPrimitives.ReadUInt32LittleEndian(header.AsSpan(12)));
        GraphicsPages=(int)gfxFlags.Count;
        var length=checked((int)(originalFlags.Size+gfxFlags.Size));
        Check(length>0&&length<=128*1024*1024,"The native vehicle exceeds the resource budget.");
        var inflated=Unpack(bytes,length);
        original=inflated[..(int)originalFlags.Size];
        graphics=inflated[(int)originalFlags.Size..];
        system=new MemoryStream(original.Length+768*1024);
        system.Write(original);
        cursor=original.Length;
        Writer=new ResourceDataWriter(system,graphicsWriter);

        var oldCounts=originalFlags.PageCounts;
        var pageSizes=originalFlags.BaseSizes;
        int[] limits=[1,3,15,63,127,1,1,1,1];
        int choice=-1;
        for(int i=8;i>=0;i--)
        {
            long first=oldCounts.Take(i+1).Select((v,j)=>(long)v*pageSizes[j]).Sum();
            if(pageSizes[i]<minimumPageSize||pageSizes[i]>8*1024*1024|| first+(limits[i]-oldCounts[i])*pageSizes[i] < cursor+appendBudget)continue;
            if(!originalFlags.Pages.Where(p=>p.Offset>=first).All(p=>
                (p.Offset-first)%pageSizes[i]+p.Size<=pageSizes[i]))continue;
            if(oldCounts.Take(i+1).Sum(v=>(int)v)+(cursor+appendBudget-first+pageSizes[i]-1)/pageSizes[i]+GraphicsPages>128)continue;
            choice=i;prefix=first;break;
        }
        Check(choice>=0,"The original RSC7 page layout does not have room for the native update.");
        pageIndex=choice;
        pageSize=(int)pageSizes[choice];
        counts=oldCounts.Take(choice+1).Concat(new uint[8-choice]).ToArray();
    }

    static byte[] Unpack(byte[] bytes,int size)
    {
        foreach(bool zlib in new[]{false,true})
        {
            try
            {
                using var input=new MemoryStream(bytes,16,bytes.Length-16);
                using Stream decoded=zlib ? new ZLibStream(input,CompressionMode.Decompress) : new DeflateStream(input,CompressionMode.Decompress);
                var output=new byte[size];
                decoded.ReadExactly(output);
                if(decoded.ReadByte()==-1)return output;
            }
            catch(Exception error) when (error is IOException or InvalidDataException) { }
        }
        throw new InvalidDataException("The YFT is encrypted, incomplete, or has invalid resource flags.");
    }

    public long Allocate(long size)
    {
        Check(size>0&&size<=pageSize,"A drawable block cannot fit in one native page.");
        cursor=(cursor+15)&~15L;
        long offset=(cursor-prefix)%pageSize;
        if(offset+size>pageSize)cursor+=pageSize-offset;
        long address=SystemBase+cursor;
        cursor+=size;
        return address;
    }

    public void Keep(IResourceBlock block,ulong address)
    {
        Check((address>=(ulong)SystemBase&&address-(ulong)SystemBase<(ulong)original.Length)||
            (address>=(ulong)GraphicsBase&&address-(ulong)GraphicsBase<(ulong)graphics.Length),"An existing resource pointer is outside its original segment.");
        if(!seen.Add(block))Check(block.FilePosition==(long)address,"A retained buffer points at two addresses.");
        block.FilePosition=(long)address;
    }

    public ulong Pointer(long address)=>BinaryPrimitives.ReadUInt64LittleEndian(original.AsSpan(checked((int)(address-SystemBase)),8));

    public ReadOnlySpan<byte> ReadOriginalString(ulong address, int limit)
    {
        if (address == 0) return ReadOnlySpan<byte>.Empty;
        var physical = address >= (ulong)GraphicsBase;
        var start = physical ? (ulong)GraphicsBase : (ulong)SystemBase;
        var segment = physical ? graphics : original;
        Check(address >= start && address - start < (ulong)segment.Length, "A native string pointer is outside its original segment.");
        var offset = (int)(address - start);
        var bytes = segment.AsSpan(offset, Math.Min(limit, segment.Length - offset));
        var end = bytes.IndexOf((byte)0);
        Check(end >= 0, "A native string is unterminated or too long.");
        return bytes[..end];
    }

    public void Place(IResourceBlock block)
    {
        if(!seen.Add(block))return;
        block.FilePosition=Allocate(block.BlockLength);
        added.Add(block);
        if(block is IResourceSystemBlock parent)PlaceChildren(parent);
    }

    void PlaceChildren(IResourceSystemBlock parent)
    {
        foreach(var reference in parent.GetReferences().OfType<IResourceBlock>())Place(reference);
        foreach(var part in parent.GetParts())
        {
            Check(seen.Add(part.Item2),"A drawable descriptor was allocated twice.");
            part.Item2.FilePosition=parent.FilePosition+part.Item1;
            if(part.Item2 is IResourceSystemBlock child)PlaceChildren(child);
        }
    }

    public void WriteAdded()
    {
        foreach(var block in added)
        {
            Writer.Position=block.FilePosition;
            block.Write(Writer);
            Check(Writer.Position==block.FilePosition+block.BlockLength,"A native drawable block did not match its declared size.");
        }
    }

    public void Patch(long address,int size,Action<ResourceDataWriter> write)
    {
        int start=checked((int)(address-SystemBase));
        Check(start>=0&&start+size<=original.Length,"A native patch escaped the original system segment.");
        edits.Add((start,size));
        Writer.Position=address;write(Writer);
        Check(Writer.Position==address+size,"A native patch exceeded its declared range.");
    }

    public byte[] Finish(ResourcePagesInfo originalPages)
    {
        long pageInfo=Allocate(16+(128*8));
        counts[pageIndex]+=checked((uint)((cursor-prefix+pageSize-1)/pageSize));
        var flags=new RpfResourcePageFlags(counts,originalFlags.BaseShift);
        flags.Value|=originalFlags.Value&0xf0000000;
        Check(flags.Size>=cursor&&flags.Count+GraphicsPages<=128&&flags.Size<=128*1024*1024,"The extended native page map exceeds a format limit.");
        originalPages.SystemPagesCount=checked((byte)flags.Count);
        originalPages.GraphicsPagesCount=checked((byte)GraphicsPages);
        Writer.Position=pageInfo;originalPages.Write(Writer);
        Patch(SystemBase+8,8,w=>w.Write((ulong)pageInfo));
        system.SetLength(flags.Size);
        var next=system.GetBuffer();
        int i=0;
        foreach(var range in edits.OrderBy(r=>r.Start))
        {
            Check(range.Start>=i&&next.AsSpan(i,range.Start-i).SequenceEqual(original.AsSpan(i,range.Start-i)),
                "Unrelated native YFT bytes were modified.");
            i=range.Start+range.Length;
        }
        Check(next.AsSpan(i,original.Length-i).SequenceEqual(original.AsSpan(i)),"Unrelated native YFT bytes were modified.");
        BinaryPrimitives.WriteUInt32LittleEndian(header.AsSpan(8),flags.Value);
        using var output=new MemoryStream();
        output.Write(header);
        using(var compressor=new DeflateStream(output,CompressionLevel.Optimal,true))
        {
            compressor.Write(next.AsSpan(0,(int)flags.Size));
            compressor.Write(graphics);
        }
        return output.ToArray();
    }

    public void Dispose()
    {
        system.Dispose();
        graphicsWriter.Dispose();
    }
}
