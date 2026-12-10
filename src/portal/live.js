import * as THREE from 'three';

/* Live portal views. A virtual camera (the player's camera carried through the pair of gates) renders the destination scene
   into a per-gate render target; the portal shader samples it in screen space. Walking through the gate swaps the scene and
   applies the same transform to the player (main.js cross()), so the picture before and after the switch is the same.
   While a virtual view renders, SHARED.uSkip is 1: every portal falls back to its cube map, so there is no recursion. */
const { Matrix4: M, Vector3: V, Quaternion: Q } = THREE;
export const SHARED = { uRes: { value: new THREE.Vector2(1, 1) }, uSkip: { value: 0 }, uCap: { value: 1e4 } }; /* uCap: ceiling for the live view's brightest channel (main.js: keeps the rotunda under the realm's bloom threshold) */
const vcam = new THREE.PerspectiveCamera(), fr = new THREE.Frustum(), pl = new THREE.Plane(), c4 = new THREE.Vector4(), q4 = new THREE.Vector4();
const m1 = new M(), m2 = new M(), p = new V(), cp = new V(), n = new V(), q = new Q(), sz = new THREE.Vector2(), ndc = new V();
const ROT = new M().makeRotationY(Math.PI), ONE = new V(1, 1, 1);
vcam.matrixAutoUpdate = false;
const pose = (g, m) => m.compose(g.getWorldPosition(p), g.getWorldQuaternion(q), ONE); /* position + rotation only: 1:1 metres */

/* world transform taking a point seen through gate a to the matching point beside gate b */
export function xform(a, b, out) { pose(b.group, out).multiply(ROT); return out.multiply(pose(a.group, m2).invert()); }

/* r128 does not recompile materials when the tone mapping mode changes: flag a scene once per mode (same as render.js) */
export function syncMode(scene, low) {
  const mode = low ? 'direct' : 'post';
  if (scene.userData.pipelineMode === mode) return;
  scene.userData.pipelineMode = mode;
  scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => { m.needsUpdate = true; }); });
}

/* Lengyel oblique near plane: clip everything on the near side of the destination gate's plane */
function oblique(cam, g) {
  g.group.getWorldQuaternion(q); n.set(0, 0, 1).applyQuaternion(q); g.group.getWorldPosition(p);
  pl.setFromNormalAndCoplanarPoint(n, p).applyMatrix4(cam.matrixWorldInverse);
  const e = cam.projectionMatrix.elements;
  c4.set(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant);
  q4.set((Math.sign(c4.x) + e[8]) / e[0], (Math.sign(c4.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
  c4.multiplyScalar(2 / c4.dot(q4));
  e[2] = c4.x; e[6] = c4.y; e[10] = c4.z + 1; e[14] = c4.w;
}

/* screen rectangle [x, y, w, h] (0..1) covering the opening plus room for the rim lens; null if a corner is behind the camera, false if off screen */
function screenRect(camera, src) {
  const D = src.dims; let x0 = 9, y0 = 9, x1 = -9, y1 = -9;
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    ndc.set(sx * D.w / 2, D.cy + sy * D.h / 2, 0).applyMatrix4(src.group.matrixWorld);
    if (cp.copy(ndc).applyMatrix4(camera.matrixWorldInverse).z > -camera.near) return null;
    ndc.project(camera); x0 = Math.min(x0, ndc.x); x1 = Math.max(x1, ndc.x); y0 = Math.min(y0, ndc.y); y1 = Math.max(y1, ndc.y);
  }
  const px = (x1 - x0) * .12 + .03, py = (y1 - y0) * .12 + .03;
  x0 = Math.max(-1, x0 - px); x1 = Math.min(1, x1 + px); y0 = Math.max(-1, y0 - py); y1 = Math.min(1, y1 + py);
  return x1 > x0 && y1 > y0 ? [(x0 + 1) / 2, (y0 + 1) / 2, (x1 - x0) / 2, (y1 - y0) / 2] : false;
}

/* Render targets: slot 0 lives with its gate; the incoming slot 1 of a dial switch comes from a one-target pool that is allocated
   (reserveTarget, during the loading veil) before it is needed and handed back when the switch ends (releaseSlot). */
const newTarget = (w, h, low) => { const rt = new THREE.WebGLMultisampleRenderTarget(w, h, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); rt.samples = low ? 0 : 4; return rt; };
let spare = null, ret = null; /* ret: the one target every realm's return ring renders into (only the active realm's is ever visible) */
const takeSpare = (w, h, low) => { const rt = spare || newTarget(w, h, low); spare = null; return rt; };
export function reserveTarget(renderer, low) {
  renderer.getDrawingBufferSize(sz);
  const prev = renderer.getRenderTarget(), mk = () => { const rt = newTarget(Math.max(1, sz.x * (low ? .5 : 1) | 0), Math.max(1, sz.y * (low ? .5 : 1) | 0), low); renderer.setRenderTarget(rt); return rt; }; /* setRenderTarget allocates the storage now */
  if (!spare) spare = mk();
  if (!ret) ret = mk();
  renderer.setRenderTarget(prev);
}
export function releaseSlot(g) { const S = g.live; if (S && S.rt[1]) { if (!spare) spare = S.rt[1]; else S.rt[1].dispose(); S.rt[1] = null; } }

/* Renders `scene` as seen through gate src (looking out of gate dst) into src's live target, when src is on screen and faced
   from the front; otherwise the live view drops out and the shader uses its cube map.
   o: { low, dt, mult (colour scale between the two scenes' exposures), exposure (of scene, low path), pre() animates scene } */
export function renderPortal(renderer, camera, src, dst, scene, followers, o) {
  /* o.slot 1 = the incoming realm of a dial switch: its own target (uRTB); both are rendered live every frame of the switch */
  const slot = o.slot || 0, S = src.live || (src.live = { rt: [null, null], amt: 0 }), u = src.u;
  let rect = false;
  src.group.getWorldQuaternion(q); n.set(0, 0, 1).applyQuaternion(q); src.group.getWorldPosition(p);
  const facing = n.dot(cp.setFromMatrixPosition(camera.matrixWorld).sub(p)) > 0;
  if (facing) {
    fr.setFromProjectionMatrix(m1.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    if (fr.intersectsObject(src.portal)) rect = screenRect(camera, src);
  }
  if (rect === false) { if (slot) u.uLiveB.value = 0; else S.amt = u.uLive.value = 0; return; }

  vcam.matrixWorld.multiplyMatrices(xform(src, dst, m1), camera.matrixWorld);
  vcam.matrixWorld.decompose(vcam.position, vcam.quaternion, vcam.scale);
  vcam.matrixWorldInverse.copy(vcam.matrixWorld).invert();
  vcam.projectionMatrix.copy(camera.projectionMatrix); oblique(vcam, dst);
  followers.forEach(f => f.position.copy(vcam.position));
  renderer.getDrawingBufferSize(sz);
  const s = o.low ? .5 : 1, w = Math.max(1, sz.x * s | 0), h = Math.max(1, sz.y * s | 0);
  const rt = o.shared ? (ret || (ret = newTarget(w, h, o.low))) : S.rt[slot] || (S.rt[slot] = slot ? takeSpare(w, h, o.low) : newTarget(w, h, o.low));
  u[slot ? 'uRTB' : 'uRT'].value = rt.texture;
  const ss = o.low ? 0 : 4; if (rt.samples !== ss) { rt.samples = ss; rt.dispose(); }
  if (rt.width !== w || rt.height !== h) rt.setSize(w, h);
  if (rect) { rt.scissorTest = true; rt.scissor.set(rect[0] * w | 0, rect[1] * h | 0, Math.ceil(rect[2] * w) + 1, Math.ceil(rect[3] * h) + 1); } else rt.scissorTest = false;

  /* hide the destination gate (we look out of it); its light stays so the lit scene does not change */
  const kids = dst.group.children.filter(c => c !== dst.light && c.visible);
  kids.forEach(c => { c.visible = false; });
  const skip = SHARED.uSkip.value, exp = renderer.toneMappingExposure; SHARED.uSkip.value = 1;
  syncMode(scene, o.low);
  o.pre();
  if (o.low) renderer.toneMappingExposure = o.exposure;
  const prev = renderer.getRenderTarget();
  renderer.setRenderTarget(rt); renderer.render(scene, vcam); renderer.setRenderTarget(prev);
  renderer.toneMappingExposure = exp; SHARED.uSkip.value = skip;
  kids.forEach(c => { c.visible = true; });

  if (slot) { u.uLiveB.value = 1; u.uMultLB.value = o.mult; } else { S.amt = Math.min(1, S.amt + o.dt * 3); u.uLive.value = S.amt; u.uMultL.value = o.mult; }
}

