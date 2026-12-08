import * as THREE from 'three';
import { rotunda, look as rotundaLook } from '../rotunda.js';
import { REALMS, setPreviewImage } from '../realms/catalog.js';
import { POSTER_FS } from './shader.js';
import { SHARED, syncMode } from './live.js';

/* Captures the REAL destination scenes into small cube maps, one face per ~10 ms so nothing stalls:
   - realm view i: cube rendered at the realm's spawn point, so the window shows what you see on arrival
   - rotunda view d: cube rendered just inside door d, shown by that realm's return ring
   The portal meshes call pump() from onBeforeRender (that is where the renderer is available; main.js is untouched).
   Nested renderer.render calls are the same trick three's Reflector uses. A capture never recurses: portals skip
   their own onBeforeRender while capturing, and no portal in a scene samples the cube being written.
   realms/index.js is loaded lazily with import() to avoid an import cycle (index.js -> portal.js -> here). */
const SIZE = 256, views = {}, anchors = [];
let getEnv = null, peekEnv = null, busy = false, lastPump = 0, turbo = true, held = false;
import('../realms/index.js').then(m => { getEnv = m.getEnv; peekEnv = m.peekEnv; });
/* warm.js renders scenes itself: no capture may start inside one of those renders */
export const holdCaptures = h => { held = h; };
export const setDoorAnchor = (i, group) => { anchors[i] = group; };
export const isCapturing = () => busy;
/* The loading veil (main.js) hides the first captures: while it is up we work as fast as possible, afterwards one face per 10 ms. */
export const captureProgress = () => {
  const all = Object.values(views);
  return seeded && all.length ? all.filter(v => v.failed || (v.ready && v.face === 0)).length / all.length : 0;
};
export const endTurbo = () => { turbo = false; };

const cubeCam = new THREE.CubeCamera(0.1, 1500, new THREE.WebGLCubeRenderTarget(4));
function view(key, kind, i, prio) {
  if (!views[key]) {
    const rt = new THREE.WebGLCubeRenderTarget(SIZE, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    views[key] = { key, kind, i, prio, rt, tex: rt.texture, rot: new THREE.Matrix3(), mult: 1, ready: false, face: 0, stamp: null, failed: false, spec: null };
  }
  views[key].prio = Math.min(views[key].prio, prio);
  return views[key];
}
export const realmView = (i, prio = 1) => view('r' + i, 'realm', i, prio);
export const rotundaView = (d, prio = 2) => view('d' + d, 'rotunda', d, prio);
/* exposure of the scene the realm's own return ring is drawn in (the final pass applies it to everything) */
export const realmExposure = i => (views['r' + i] && views['r' + i].env && views['r' + i].env.look && views['r' + i].env.look.exposure) || 1;
export const rotundaExposure = () => (rotundaLook && rotundaLook.exposure) || 1;

const flip = new THREE.Matrix3().set(-1, 0, 0, 0, 1, 0, 0, 0, -1);
function prepare(v, low) {
  if (v.kind === 'realm') {
    const e = getEnv(v.i); v.env = e;
    v.spec = { scene: e.scene, pos: new THREE.Vector3(e.spawn.x, 1.7, e.spawn.z), followers: e.followers };
    v.rot.setFromMatrix4(new THREE.Matrix4().makeRotationY(e.spawn.yaw));
    v.mult = low ? 1 : ((e.look && e.look.exposure) || 1);
  } else {
    const g = anchors[v.i]; if (!g || !rotunda.parent) throw new Error('no anchor');
    g.updateWorldMatrix(true, false);
    v.spec = { scene: rotunda.parent, pos: g.localToWorld(new THREE.Vector3(0, 1.7, 2.4)), followers: [] };
    v.rot.setFromMatrix4(g.matrixWorld).multiply(flip); /* ring looks along -z into the room; the room looks along the door's +z */
    v.mult = low ? 1 : rotundaExposure();
  }
}

const posterRT = new THREE.WebGLRenderTarget(256, 384), posterBuf = new Uint8Array(256 * 384 * 4);
const posterMat = new THREE.ShaderMaterial({ uniforms: { uCube: { value: null }, uRot: { value: null }, uMult: { value: 1 }, uLow: { value: 0 } },
  vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: POSTER_FS, depthTest: false, toneMapped: false });
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), posterMat), quadScene = new THREE.Scene(), quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
quad.frustumCulled = false; quadScene.add(quad);
function poster(renderer, v, low) {
  const u = posterMat.uniforms; u.uCube.value = v.tex; u.uRot.value = v.rot; u.uMult.value = v.mult; u.uLow.value = low ? 1 : 0;
  renderer.setRenderTarget(posterRT); renderer.render(quadScene, quadCam);
  renderer.readRenderTargetPixels(posterRT, 0, 0, 256, 384, posterBuf);
  setPreviewImage(v.i, posterBuf, 256, 384); /* the picker cards read this canvas, so they match the portal */
}

function step(renderer, v, low) {
  if (v.face === 0) prepare(v, low);
  const s = v.spec; syncMode(s.scene, low);
  s.followers.forEach(f => f.position.copy(s.pos));
  cubeCam.position.copy(s.pos); cubeCam.updateMatrixWorld(true);
  const prevRT = renderer.getRenderTarget(), prevFace = renderer.getActiveCubeFace(), info = renderer.info.render;
  const keep = [info.calls, info.triangles, info.points, info.lines];
  const skip = SHARED.uSkip.value; SHARED.uSkip.value = 1; /* portals inside a capture use their cubes (their live view is screen space) */
  renderer.setRenderTarget(v.rt, v.face);
  renderer.render(s.scene, cubeCam.children[v.face]);
  SHARED.uSkip.value = skip;
  if (++v.face === 6) {
    v.face = 0; v.ready = true; v.stamp = low;
    if (v.kind === 'realm') poster(renderer, v, low);
  }
  renderer.setRenderTarget(prevRT, prevFace);
  [info.calls, info.triangles, info.points, info.lines] = keep;
}

let seeded = false;
export function pump(renderer, drawnScene) {
  const now = performance.now();
  if (busy || held || now < (turbo ? 300 : 1500) || (!turbo && now - lastPump < 10) || !getEnv) return;
  const low = renderer.toneMapping !== THREE.NoToneMapping, inRotunda = drawnScene === rotunda.parent;
  if (!seeded && inRotunda) { seeded = true; anchors.forEach((_, d) => rotundaView(d, 3)); REALMS.forEach((_, i) => realmView(i, 4)); }
  let best = null;
  for (const k in views) {
    const v = views[k]; if (v.failed || (v.ready && v.stamp === low && v.face === 0) || (v.prio > 2 && !inRotunda) || (v.kind === 'realm' && !peekEnv(v.i))) continue; /* realms are built by warm.js, never inside a frame */
    if (!best || v.prio < best.prio) best = v;
  }
  if (!best) return;
  busy = true; lastPump = now;
  try { step(renderer, best, low); } catch (err) { console.error(err); best.failed = true; best.face = 0; renderer.setRenderTarget(null); }
  busy = false;
}
