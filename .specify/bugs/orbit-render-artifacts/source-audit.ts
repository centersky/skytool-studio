import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { parseRsc7BinaryArchive } from '../../../src/utils/rsc7BinaryParser.ts';
import path from 'node:path';
const file = process.argv[2], bytes = await readFile(file);
const model = await parseRsc7BinaryArchive(path.basename(file), bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
const faces = new Map<string, string[]>();
const orientations = new Map<string, Set<number>>();
let degenerate = 0;
for (const mesh of model.meshes.filter(mesh => !mesh.isWheelMesh)) for (let triangle = 0; triangle < mesh.indices.length; triangle += 3) {
  const offsets = [0, 1, 2].map(corner => mesh.indices[triangle + corner] * 3);
  const a = offsets[0], b = offsets[1], c = offsets[2], p = mesh.positions;
  const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
  const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
  if (Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) < 1e-10) { degenerate++; continue; }
  const corners = [0, 1, 2].map(corner => {
    const offset = mesh.indices[triangle + corner] * 3;
    return Array.from(mesh.positions.subarray(offset, offset + 3)).join(',');
  });
  const ordered = [...corners].sort(), points = ordered.join('|'), start = corners.indexOf(ordered[0]);
  const signs = orientations.get(points) || new Set<number>(); signs.add(corners[(start + 1) % 3] === ordered[1] ? 1 : -1); orientations.set(points, signs);
  const users = faces.get(points) || []; users.push(`${mesh.boneName}:${mesh.shaderIndex}:${mesh.diffuseTextureName || '-'}`); faces.set(points, users);
}
const repeated = [...faces.values()].filter(users => users.length > 1);
const groups = new Map<string, number>(); for (const users of repeated) { const key = [...new Set(users)].sort().join(' | '); groups.set(key, (groups.get(key) || 0) + 1); }
const result = { sourceTriangles: model.meshes.reduce((sum, mesh) => sum + mesh.triangleCount, 0), degenerate, oppositeWindingFaces: [...orientations.values()].filter(signs => signs.size > 1).length, identicalPositionFaces: repeated.length,
  groups: [...groups].sort((a, b) => b[1] - a[1]).slice(0, 30), shaders: model.shaders.map(shader => ({ index: shader.index, name: shader.name, texture: shader.diffuseTextureName, bucket: shader.drawBucket })) };
await mkdir('.local/orbit-render-artifacts', { recursive: true }); await writeFile('.local/orbit-render-artifacts/source-audit.json', JSON.stringify(result, null, 2));
console.log(JSON.stringify({ identicalPositionFaces: result.identicalPositionFaces, degenerate, oppositeWindingFaces: result.oppositeWindingFaces, groups: result.groups.slice(0, 9) }, null, 2));
