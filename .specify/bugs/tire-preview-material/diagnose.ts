import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { parseUploadedVehicleBuffer } from '../../../src/utils/yftMeshParser.ts';
import { parseRsc7BinaryArchive } from '../../../src/utils/rsc7BinaryParser.ts';
for (const file of process.argv.slice(2)) {
  const bytes = await readFile(file), model = await parseUploadedVehicleBuffer(path.basename(file), bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  const source = await parseRsc7BinaryArchive(path.basename(file), bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  console.log(JSON.stringify({ rawWheels: source.meshes.filter(mesh => mesh.isWheelMesh).map(mesh => ({ bone: mesh.boneName, shader: mesh.shaderName, shaderIndex: mesh.shaderIndex, sourceShader: source.shaders[mesh.shaderIndex], diffuse: mesh.diffuseTextureName, vertices: mesh.vertexCount, triangles: mesh.triangleCount, indices: mesh.indices?.length, sources: mesh.nativeUvSources?.length })) }, null, 2));
  console.log(JSON.stringify({ file, wheels: model.parts.filter(part => /wheel|tire|tyre/i.test(part.boneName + part.authoredShader)).map(part => ({ id: part.id, bone: part.boneName, shader: part.shader, authored: part.authoredShader, diffuse: part.diffuseTextureName, triangles: part.triangleCount })) }, null, 2));
}
