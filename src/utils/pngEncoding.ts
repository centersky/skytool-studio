import { unzlibSync, zlibSync } from 'fflate';

const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit=0;bit<8;bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});

function chunk(type: string, data: Uint8Array): Uint8Array {
  const result = new Uint8Array(data.length+12);
  const view = new DataView(result.buffer);
  view.setUint32(0, data.length);
  for (let i=0;i<4;i++) result[4+i] = type.charCodeAt(i);
  result.set(data,8);
  let crc = 0xffffffff;
  for (let i=4;i<result.length-4;i++) crc = crcTable[(crc ^ result[i]) & 255] ^ (crc >>> 8);
  view.setUint32(result.length-4, (crc ^ 0xffffffff) >>> 0);
  return result;
}

/** Lossless RGBA PNG encoding for import workers; avoids GPU-backed canvas encoding queues. */
export function encodeRgbaPng(pixels: Uint8Array | Uint8ClampedArray, width: number, height: number): Uint8Array {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || pixels.length !== width*height*4) {
    throw new Error('Invalid RGBA texture dimensions');
  }
  const rowSize = width*4;
  const scanlines = new Uint8Array((rowSize+1)*height);
  for (let row=0;row<height;row++) scanlines.set(pixels.subarray(row*rowSize,(row+1)*rowSize), row*(rowSize+1)+1);
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0,width);
  view.setUint32(4,height);
  header[8] = 8;
  header[9] = 6; // 8-bit RGBA, no interlace.
  const chunks = [new Uint8Array([137,80,78,71,13,10,26,10]), chunk('IHDR',header), chunk('IDAT',zlibSync(scanlines,{level:1})), chunk('IEND',new Uint8Array())];
  const result = new Uint8Array(chunks.reduce((length, bytes) => length + bytes.length, 0));
  let offset = 0;
  for (const bytes of chunks) { result.set(bytes, offset); offset += bytes.length; }
  return result;
}

export function encodeRgbaPngDataUrl(pixels: Uint8ClampedArray, width: number, height: number): string {
  const bytes = encodeRgbaPng(pixels, width, height);
  const binary: string[] = [];
  for (let i=0;i<bytes.length;i+=8192) binary.push(String.fromCharCode(...bytes.subarray(i,i+8192)));
  return `data:image/png;base64,${btoa(binary.join(''))}`;
}

/** Read the studio's unfiltered RGBA PNGs without canvas alpha premultiplication. */
export function readStudioRgbaPng(dataUrl: string, width: number, height: number): Uint8ClampedArray | undefined {
  const prefix = 'data:image/png;base64,';
  if (!dataUrl.startsWith(prefix)) return;
  let png: Uint8Array;
  try {
    const binary = atob(dataUrl.slice(prefix.length));
    png = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  } catch {
    return;
  }
  if (png.length < 57) return;
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  if (view.getUint32(0) !== 0x89504e47 || view.getUint32(4) !== 0x0d0a1a0a ||
      view.getUint32(8) !== 13 || view.getUint32(12) !== 0x49484452 ||
      view.getUint32(16) !== width || view.getUint32(20) !== height ||
      view.getUint32(24) !== 0x08060000 || png[28] !== 0 || view.getUint32(37) !== 0x49444154) return;

  const dataLength = view.getUint32(33);
  if (png.length !== dataLength + 57 || view.getUint32(png.length - 12) !== 0 ||
      view.getUint32(png.length - 8) !== 0x49454e44) return;
  const rowSize = width * 4;
  const rowStride = rowSize + 1;
  let scanlines: Uint8Array;
  try {
    scanlines = unzlibSync(png.subarray(41, 41 + dataLength), { out: new Uint8Array(rowStride * height + 1) });
  } catch {
    return;
  }
  if (scanlines.length !== rowStride * height) return;
  const pixels = new Uint8ClampedArray(rowSize * height);
  for (let row = 0; row < height; row++) {
    const start = row * rowStride;
    if (scanlines[start] !== 0) return;
    pixels.set(scanlines.subarray(start + 1, start + rowStride), row * rowSize);
  }
  return pixels;
}
