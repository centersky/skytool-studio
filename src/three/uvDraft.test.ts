import test from 'node:test';
import assert from 'node:assert/strict';
import { BufferGeometry, Float32BufferAttribute, Mesh } from 'three';
import { applyMeshUvDraft, restoreMeshUvDrafts, type UvDraftOriginals } from './uvDraft.ts';

test('UV drafts survive authored attribute replacements and cancel restores the latest actual mesh mapping', () => {
  const mesh = new Mesh(new BufferGeometry()); mesh.userData.textureUvChannel = 1;
  mesh.geometry.setAttribute('uv', new Float32BufferAttribute([.1, .2, .3, .4, .5, .6], 2));
  const originals: UvDraftOriginals = new Map(), draft = { channel: 1 as const, uvs: new Float32Array([.2, .3, .4, .5, .6, .7]) };
  applyMeshUvDraft(mesh, draft, originals); assert.deepEqual(mesh.geometry.getAttribute('uv').array, draft.uvs);
  const refreshed = new Float32Array([.15, .25, .35, .45, .55, .65]);
  mesh.geometry.setAttribute('uv', new Float32BufferAttribute(refreshed, 2));
  applyMeshUvDraft(mesh, draft, originals); assert.deepEqual(mesh.geometry.getAttribute('uv').array, draft.uvs);
  restoreMeshUvDrafts(originals); assert.deepEqual(mesh.geometry.getAttribute('uv').array, refreshed); assert.equal(originals.size, 0);
  applyMeshUvDraft(mesh, { ...draft, channel: 0 }, originals); assert.deepEqual(mesh.geometry.getAttribute('uv').array, refreshed);
  mesh.geometry.dispose();
});
