// Imported GLB models: loaded once per file, then copied for every layer that uses them.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { emit } from './model.js';
import { getAsset } from './assets.js';

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), cache = new Map();
export async function parseModel(blob) {
  const buf = await blob.arrayBuffer(); let g;
  if (new DataView(buf).byteLength < 12 || new DataView(buf).getUint32(0, true) !== 0x46546c67) throw new Error('That is not a GLB file. Export the model as .glb (binary glTF).');
  try { g = await loader.parseAsync(buf, ''); } catch (e) { throw new Error(/draco/i.test(e.message) ? 'This model uses Draco compression. Export it again without Draco.' : 'This model could not be read. ' + e.message); }
  const scene = g.scene, drop = []; let tris = 0;
  scene.traverse((x) => { if (x.isLight || x.isCamera || x.isLine || x.isPoints) drop.push(x); if (x.isMesh) { if (!x.geometry.attributes.normal) x.geometry.computeVertexNormals(); tris += (x.geometry.index?.count ?? x.geometry.attributes.position.count) / 3; } });
  drop.forEach((x) => x.removeFromParent()); if (!tris) throw new Error('This file has no 3D shapes in it.');
  scene.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(scene), c = b.getCenter(new THREE.Vector3()), size = b.getSize(new THREE.Vector3()).toArray();
  if (!(Math.max(...size) > 0)) throw new Error('This model has no size.');
  const root = new THREE.Group(); scene.position.x -= c.x; scene.position.z -= c.z; scene.position.y -= b.min.y; root.add(scene); // stand it on the floor, centered
  return { state: 'ready', root, size, tris };
}
export const keepModel = (id, m) => cache.set(id, m);
export function modelFor(id) {
  if (!id) return { state: 'missing' };
  let m = cache.get(id);
  if (!m) {
    cache.set(id, m = { state: 'loading' });
    m.wait = getAsset(id).then((a) => (a ? parseModel(a.blob) : { state: 'missing' })).catch(() => ({ state: 'missing' })).then((r) => { cache.set(id, r); emit('opts'); });
  }
  return m;
}
export const copyModel = (m) => clone(m.root);
// Export must never run with a placeholder box standing in for a model that is still loading.
export const modelsReady = (ids) => Promise.all(ids.map((id) => modelFor(id).wait));
export const forgetModel = (id) => cache.delete(id);
