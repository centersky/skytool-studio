import { getPanelViewerBasis, type VehicleGlobalBounds, type VehiclePanelId } from './liveryUvMapper.ts';

export interface LiveryAtlasTriangle {
  panel: VehiclePanelId;
  panelBit: number;
  protected: boolean;
  facing: number;
  positions: [number, number, number, number, number, number, number, number, number];
  uv: [number, number, number, number, number, number];
}

export const PROTECTED_TEXEL = 128;

export function getUvTiles(uv: LiveryAtlasTriangle['uv']) {
  return {
    minU: Math.floor(Math.min(uv[0], uv[2], uv[4])),
    maxU: Math.ceil(Math.max(uv[0], uv[2], uv[4])) - 1,
    minV: Math.floor(Math.min(uv[1], uv[3], uv[5])),
    maxV: Math.ceil(Math.max(uv[1], uv[3], uv[5])) - 1,
  };
}

export function triangleWeights(uv: LiveryAtlasTriangle['uv'], u: number, v: number) {
  const [u0, v0, u1, v1, u2, v2] = uv;
  const inv = 1 / ((u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0));
  const b = ((u - u0) * (v2 - v0) - (v - v0) * (u2 - u0)) * inv;
  const c = ((u1 - u0) * (v - v0) - (v1 - v0) * (u - u0)) * inv;
  return [1 - b - c, b, c] as const;
}

export function trianglePosition(triangle: LiveryAtlasTriangle, a: number, b: number, c: number): [number, number, number] {
  const p = triangle.positions;
  return [a * p[0] + b * p[3] + c * p[6], a * p[1] + b * p[4] + c * p[7], a * p[2] + b * p[5] + c * p[8]];
}

/** Rasterize the actual triangles at texel centres, including UV copies created by RepeatWrapping. */
export function rasterizeLiveryUv(
  uv: LiveryAtlasTriangle['uv'], width: number, height: number,
  visit: (pixel: number, a: number, b: number, c: number, u: number, v: number, tiled: boolean) => void
): void {
  const [u0, v0, u1, v1, u2, v2] = uv;
  const abx = u1 - u0, aby = v1 - v0, acx = u2 - u0, acy = v2 - v0;
  const area = abx * acy - aby * acx;
  if (Math.abs(area) <= 1e-14) return;
  const inv = 1 / area;
  const tiles = getUvTiles(uv);
  const tiled = Object.values(tiles).some((tile) => tile !== 0);
  for (let tileV = tiles.minV; tileV <= tiles.maxV; tileV++) {
    const minY = Math.max(0, Math.floor((1 + tileV - Math.max(v0, v1, v2)) * height));
    const maxY = Math.min(height - 1, Math.ceil((1 + tileV - Math.min(v0, v1, v2)) * height));
    for (let tileU = tiles.minU; tileU <= tiles.maxU; tileU++) {
      const minX = Math.max(0, Math.floor((Math.min(u0, u1, u2) - tileU) * width));
      const maxX = Math.min(width - 1, Math.ceil((Math.max(u0, u1, u2) - tileU) * width));
      for (let y = minY; y <= maxY; y++) {
        const v = 1 - (y + 0.5) / height;
        const dy = v + tileV - v0;
        for (let x = minX; x <= maxX; x++) {
          const u = (x + 0.5) / width;
          const dx = u + tileU - u0;
          const b = (dx * acy - dy * acx) * inv;
          const c = (abx * dy - aby * dx) * inv;
          const a = 1 - b - c;
          if (a >= -1e-8 && b >= -1e-8 && c >= -1e-8) visit(y * width + x, a, b, c, u, v, tiled);
        }
      }
    }
  }
}

export function mapLiveryAtlas(triangles: LiveryAtlasTriangle[], width: number, height: number, bounds: VehicleGlobalBounds) {
  const regions = new Uint8Array(width * height);
  // A positive owner can carry graphics. A negative owner can only receive the common base color.
  const owners = new Int32Array(width * height);
  const limits = [
    Math.max(0.008, (bounds.maxX - bounds.minX) * 0.004),
    Math.max(0.008, (bounds.maxY - bounds.minY) * 0.004),
    Math.max(0.008, (bounds.maxZ - bounds.minZ) * 0.004),
  ];
  for (let i = 0; i < triangles.length; i++) {
    const triangle = triangles[i];
    const { right, up } = getPanelViewerBasis(triangle.panel);
    const rightLimit = right.reduce((value, component, axis) => value + Math.abs(component) * limits[axis], 0);
    const upLimit = up.reduce((value, component, axis) => value + Math.abs(component) * limits[axis], 0);
    rasterizeLiveryUv(triangle.uv, width, height, (pixel, a, b, c, u, v, tiled) => {
      regions[pixel] |= triangle.panelBit;
      if (triangle.protected || tiled) regions[pixel] |= PROTECTED_TEXEL;
      if (regions[pixel] !== triangle.panelBit) return;

      const owner = owners[pixel];
      if (!owner) {
        owners[pixel] = i + 1;
        return;
      }
      if (owner < 0) return;
      const previous = triangles[owner - 1];
      if (previous.facing > 0.25 && triangle.facing > 0.25) {
        const point = trianglePosition(triangle, a, b, c);
        const earlier = trianglePosition(previous, ...triangleWeights(previous.uv, u, v));
        const dx = point[0] - earlier[0], dy = point[1] - earlier[1], dz = point[2] - earlier[2];
        if (Math.abs(dx * right[0] + dy * right[1] + dz * right[2]) > rightLimit ||
            Math.abs(dx * up[0] + dy * up[1] + dz * up[2]) > upLimit) {
          owners[pixel] = -owner;
          return;
        }
      }
      if (triangle.facing > previous.facing) owners[pixel] = i + 1;
    });
  }
  return { regions, owners, width, height };
}
