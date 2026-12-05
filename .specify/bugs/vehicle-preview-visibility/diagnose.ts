import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { computeRsc7SegmentSize, inflateRsc7Stream, parseRsc7BinaryArchive } from '../../../src/utils/rsc7BinaryParser.ts';
import { parseUploadedVehicleBuffer } from '../../../src/utils/yftMeshParser.ts';
import { decodeEmergencyTexture } from '../../../src/utils/emergencyLights.ts';
import { chromium, expect } from '@playwright/test';

const [modelPath, texturePath] = process.argv.slice(2);
const ab = (bytes: Uint8Array) => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
const model = await parseUploadedVehicleBuffer(path.basename(modelPath), ab(await readFile(modelPath)));
const input = new Uint8Array(await readFile(texturePath)), header = new DataView(ab(input));
const system = computeRsc7SegmentSize(header.getUint32(8, true)), bytes = (await inflateRsc7Stream(input, system + computeRsc7SegmentSize(header.getUint32(12, true))))!;
const view = new DataView(ab(bytes)), pointer = (at: number) => { const value = view.getUint32(at, true); return (value >>> 28) === 6 ? system + (value & 0xfffffff) : value & 0xfffffff; };
const parsed = await parseRsc7BinaryArchive(path.basename(texturePath), ab(input)), targets = model.uvLayoutAnalysis!.paintableTextureTargets!.map(item => item.textureName);
const alpha: unknown[] = [];
for (let i = 0; i < view.getUint16(0x38, true); i++) {
  const at = pointer(pointer(0x30) + i * 8), nameAt = pointer(at + 0x28);
  let end = nameAt; while (bytes[end]) end++; const name = new TextDecoder().decode(bytes.subarray(nameAt, end)); if (!targets.includes(name)) continue;
  const w = view.getUint16(at + 0x50, true), h = view.getUint16(at + 0x52, true), format = view.getUint32(at + 0x58, true);
  const fmt = format === 0x35545844 ? 'D3DFMT_DXT5' : format === 0x33545844 ? 'D3DFMT_DXT3' : format === 21 ? 'D3DFMT_A8R8G8B8' : null;
  if (!fmt) { alpha.push({ name, format }); continue; }
  const raw = decodeEmergencyTexture(bytes.subarray(pointer(at + 0x70)), fmt, w, h), actual = parsed.textures.find(texture => texture.name === name)!.rgbaPixels!;
  let transparent = 0, blackTransparent = 0, changed = 0, becameOpaqueBlack = 0;
  for (let p = 0; p < raw.length; p += 4) {
    if (raw[p + 3] < 255) transparent++;
    if (raw[p + 3] < 8 && raw[p] < 8 && raw[p + 1] < 8 && raw[p + 2] < 8) blackTransparent++;
    if (raw[p + 3] !== actual[p + 3]) changed++;
    if (raw[p + 3] < 8 && actual[p + 3] === 255 && actual[p] < 8 && actual[p + 1] < 8 && actual[p + 2] < 8) becameOpaqueBlack++;
  }
  alpha.push({ name, w, h, transparent, blackTransparent, changed, becameOpaqueBlack });
}
console.log(JSON.stringify({ alpha }, null, 2));
const destination = path.resolve(process.env.VERIFY_OUTPUT_DIR || '.local/preview-visibility'); await mkdir(destination, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] });
try {
  const page = await browser.newPage({ viewport: { width: 1450, height: 1000 }, deviceScaleFactor: .65 }); page.setDefaultTimeout(180000);
  await page.addInitScript('globalThis.__name = target => target;'); await page.routeWebSocket('**', () => {});
  await page.route('**/src/components/Viewport3D.tsx*', async route => {
    const response = await route.fetch(), body = await response.text(), marker = 'const orbitControls = new OrbitControls(camera, renderer.domElement);';
    await route.fulfill({ response, body: body.replace(marker, `${marker}\nglobalThis.__previewDiagnosis = { nodes:()=>nodesRef.current, state:()=>stateRef.current, renderer };`) });
  });
  await page.goto('http://127.0.0.1:3000');
  await page.getByTestId('topbar-yft-upload-input').setInputFiles([modelPath, texturePath]);
  await expect(page.getByTestId('studio-status')).toContainText(path.basename(texturePath), { timeout: 300000 });
  await expect(page.getByTestId('cancel-import')).toBeHidden({ timeout: 180000 });
  await page.waitForTimeout(1500);
  const materials = await page.evaluate(() => {
    const api = (globalThis as any).__previewDiagnosis, state = api.state();
    return { active: state.customTextureBinding?.targetTextureName, paint: state.materials.mat_paint_primary, meshes: [...api.nodes().partMeshes.values()].flat().filter((m: any) => m.userData.isLiveryPaint).map((m: any) => {
      const image = m.material.map?.image, canvas = document.createElement('canvas'); canvas.width = image?.width || 1; canvas.height = image?.height || 1;
      if (image) canvas.getContext('2d')!.drawImage(image, 0, 0); const data = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
      let black = 0, white = 0; for (let i = 0; i < data.length; i += 4) { if (Math.max(data[i], data[i + 1], data[i + 2]) < 8) black++; if (Math.min(data[i], data[i + 1], data[i + 2]) > 240) white++; }
      return { part: m.userData.partId, diffuse: m.userData.diffuseTextureName, channel: m.userData.uvChannel, color: m.material.color.getHexString(), black, white, metalness: m.material.metalness, clearcoat: m.material.clearcoat };
    }).slice(0, 10) };
  });
  await page.screenshot({ path: path.join(destination, 'vehicle.png') });
  await writeFile(path.join(destination, 'diagnosis.json'), JSON.stringify({ alpha, materials }, null, 2)); console.log(JSON.stringify(materials, null, 2));
} finally { await browser.close(); }
