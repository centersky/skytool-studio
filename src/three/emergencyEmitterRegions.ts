import * as THREE from 'three';

export interface EmitterRegion { center: THREE.Vector3; span: number; triangles: number[] }

/** Separate disconnected LED assemblies; a shared bone is not a physical light position. */
export function emergencyEmitterRegions(mesh: THREE.Mesh): EmitterRegion[] {
  const position = mesh.geometry.getAttribute('position'), indices = mesh.geometry.index;
  if (!position) return [];
  const count = Math.floor((indices?.count || position.count) / 3);
  if (count > 100000) return []; // Do not block the UI on unusually broad emissive assemblies.
  const parent = Int32Array.from({ length: count }, (_, i) => i);
  const root = (i: number): number => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  const vertex = (t: number, c: number) => indices ? indices.getX(t * 3 + c) : t * 3 + c;
  const owners = new Map<string, number>();
  for (let t = 0; t < count; t++) for (let c = 0; c < 3; c++) {
    const i = vertex(t, c), key = `${position.getX(i)},${position.getY(i)},${position.getZ(i)}`, previous = owners.get(key);
    if (previous === undefined) owners.set(key, t); else parent[root(t)] = root(previous);
  }
  const groups = new Map<number, number[]>();
  for (let t = 0; t < count; t++) { const key = root(t), triangles = groups.get(key) || []; triangles.push(t); groups.set(key, triangles); }
  return [...groups.values()].sort((a, b) => b.length - a.length).slice(0, 32).map(triangles => {
    const bounds = new THREE.Box3(), center = new THREE.Vector3(); let areaSum = 0;
    for (const t of triangles) {
      const p = [0, 1, 2].map(c => new THREE.Vector3().fromBufferAttribute(position, vertex(t, c)));
      p.forEach(point => bounds.expandByPoint(point));
      const area = p[1].clone().sub(p[0]).cross(p[2].clone().sub(p[0])).length();
      center.addScaledVector(p[0].clone().add(p[1]).add(p[2]).multiplyScalar(1 / 3), area); areaSum += area;
    }
    if (areaSum) center.multiplyScalar(1 / areaSum); else bounds.getCenter(center);
    return { center, span: bounds.getSize(new THREE.Vector3()).length(), triangles };
  });
}

const imagePixels = new WeakMap<object, { width: number; height: number; data: ArrayLike<number> }>();

/** Sample actual mapped LED texels, including current appearance drafts. No texture-name color guesses. */
export function sampleEmergencyEmitterColor(mesh: THREE.Mesh, texture: THREE.Texture | null, region: EmitterRegion): THREE.Color | null {
  if (!texture?.image) return null;
  const image = texture.image as { width: number; height: number; data?: ArrayLike<number> };
  let pixels = imagePixels.get(image);
  if (!pixels) {
    if (image.data) pixels = { width: image.width, height: image.height, data: image.data };
    else if (typeof document !== 'undefined') {
      const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
      try { const ctx = canvas.getContext('2d'); if (!ctx) return null; ctx.drawImage(image as unknown as CanvasImageSource, 0, 0); pixels = { width: image.width, height: image.height, data: ctx.getImageData(0, 0, image.width, image.height).data }; }
      catch { return null; }
    }
    if (!pixels) return null;
    imagePixels.set(image, pixels);
  }
  const uv = mesh.geometry.getAttribute(texture.channel ? `uv${texture.channel}` : 'uv'), index = mesh.geometry.index;
  if (!uv) return null;
  texture.updateMatrix();
  const result = new THREE.Color(0, 0, 0); let weight = 0;
  const step = Math.max(1, Math.floor(region.triangles.length / 128));
  for (let t = 0; t < region.triangles.length; t += step) {
    const point = new THREE.Vector2();
    for (let c = 0; c < 3; c++) { const i = index ? index.getX(region.triangles[t] * 3 + c) : region.triangles[t] * 3 + c; point.add(new THREE.Vector2(uv.getX(i), uv.getY(i))); }
    point.multiplyScalar(1 / 3); texture.transformUv(point);
    const x = Math.min(pixels.width - 1, Math.max(0, Math.floor(point.x * pixels.width))), y = Math.min(pixels.height - 1, Math.max(0, Math.floor(point.y * pixels.height)));
    const at = (y * pixels.width + x) * 4, r = pixels.data[at], g = pixels.data[at + 1], b = pixels.data[at + 2];
    const alpha = pixels.data[at + 3], brightness = Math.max(r, g, b);
    if (alpha <= 16 || brightness < 24) continue;
    const color = new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
    const contribution = brightness * alpha;
    result.r += color.r * contribution; result.g += color.g * contribution; result.b += color.b * contribution;
    weight += contribution;
  }
  return weight ? result.multiplyScalar(1 / weight) : null;
}
