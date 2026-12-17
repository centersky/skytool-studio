import { projectBodyUv, type ProjectedBody } from '../utils/bodyUvProjection.ts';
import type { UvMappablePart } from '../utils/liveryUvMapper.ts';

export type BodyUvProjectionResponse = { body: ProjectedBody } | { error: string };
const scope = globalThis as unknown as {
  onmessage: ((event: MessageEvent<UvMappablePart[]>) => void) | null;
  postMessage: (message: BodyUvProjectionResponse, transfer?: ArrayBuffer[]) => void;
};

scope.onmessage = ({ data }) => {
  try {
    const body = projectBodyUv(data);
    const arrays = [
      ...body.parts.flatMap(part => [part.positions, part.normals, part.uvs]),
      ...body.islands.flatMap(island => [island.uvTriangles, island.triangleIndices, island.boundaryEdges, island.creaseEdges,
        island.beltlineEdges, island.triangleShading]),
    ];
    const buffers = new Set(arrays.flatMap(array => array?.buffer instanceof ArrayBuffer ? [array.buffer] : []));
    scope.postMessage({ body }, [...buffers]);
  } catch (error) {
    scope.postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
};
