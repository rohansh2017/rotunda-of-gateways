import * as THREE from 'three';
import { SHARED } from './portal.js';

/* live portal views: a virtual camera behind the destination gate renders into the source gate's render target */
const { Matrix4: M, Vector3: V, Quaternion: Q } = THREE;
const vcam = new THREE.PerspectiveCamera(), fr = new THREE.Frustum(), pl = new THREE.Plane(), c4 = new THREE.Vector4(), q4 = new THREE.Vector4();
const m1 = new M(), m2 = new M(), p = new V(), cp = new V(), n = new V(), q = new Q(), sz = new THREE.Vector2();
const ROT = new M().makeRotationY(Math.PI), ONE = new V(1, 1, 1);
vcam.matrixAutoUpdate = false;
const pose = (g, m) => m.compose(g.getWorldPosition(p), g.getWorldQuaternion(q), ONE); /* position + rotation only: 1:1 metres */

/* world transform taking a point seen through gate a to the matching point beside gate b */
export function xform(a, b, out) { pose(b.group, out).multiply(ROT); return out.multiply(pose(a.group, m2).invert()); }

/* Lengyel oblique near plane: clip everything on the far side of the destination gate's plane */
function oblique(cam, g) {
  g.group.getWorldQuaternion(q); n.set(0, 0, 1).applyQuaternion(q); g.group.getWorldPosition(p);
  pl.setFromNormalAndCoplanarPoint(n, p).applyMatrix4(cam.matrixWorldInverse);
  const e = cam.projectionMatrix.elements;
  c4.set(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant);
  q4.set((Math.sign(c4.x) + e[8]) / e[0], (Math.sign(c4.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
  c4.multiplyScalar(2 / c4.dot(q4));
  e[2] = c4.x; e[6] = c4.y; e[10] = c4.z + 1; e[14] = c4.w;
}

/* renders scene as seen through src into src.rt, if src is on screen and the camera is in front of it;
   pre() runs just before (animate the scene), followers are the scene's camera-centred sky meshes */
export function renderPortal(renderer, camera, src, dst, scene, followers, low, pre) {
  fr.setFromProjectionMatrix(m1.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  if (!fr.intersectsObject(src.portal)) return;
  src.group.getWorldQuaternion(q); n.set(0, 0, 1).applyQuaternion(q); src.group.getWorldPosition(p);
  if (n.dot(cp.setFromMatrixPosition(camera.matrixWorld).sub(p)) <= 0) return;
  vcam.matrixWorld.multiplyMatrices(xform(src, dst, m1), camera.matrixWorld);
  vcam.matrixWorldInverse.copy(vcam.matrixWorld).invert();
  vcam.projectionMatrix.copy(camera.projectionMatrix); oblique(vcam, dst);
  cp.setFromMatrixPosition(vcam.matrixWorld); followers.forEach(f => f.position.copy(cp));
  renderer.getDrawingBufferSize(sz);
  const s = low ? .5 : 1, w = Math.max(1, sz.x * s | 0), h = Math.max(1, sz.y * s | 0);
  let rt = src.rt;
  if (!rt) { rt = src.rt = new THREE.WebGLRenderTarget(w, h); rt.texture.encoding = THREE.sRGBEncoding; src.u.uRT.value = rt.texture; }
  if (rt.width !== w || rt.height !== h) rt.setSize(w, h);
  SHARED.uSkip.value = 1; dst.group.visible = false; pre();
  renderer.setRenderTarget(rt); renderer.render(scene, vcam); renderer.setRenderTarget(null);
  dst.group.visible = true; SHARED.uSkip.value = 0;
}
