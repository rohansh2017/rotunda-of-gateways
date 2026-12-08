import * as THREE from 'three';
import { BufferGeometryUtils } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { srgb } from '../materials.js';
import { canvasTex } from '../util.js';

/* Helpers shared by Neon Rooftop, Nebula Dais and Mirror Dimension. */

/* move/rotate a geometry in place and return it */
export function at(geo, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z);
  return geo.applyMatrix4(m);
}
export const boxAt = (w, h, d, x, y, z, ry = 0) => at(new THREE.BoxGeometry(w, h, d), x, y, z, 0, ry, 0);
export const cylAt = (rt, rb, h, x, y, z, seg = 12) => at(new THREE.CylinderGeometry(rt, rb, h, seg), x, y, z);

/* thin cylinder between two points (pipes, braces, cables, ladder rails) */
export function rod(a, b, r = .05, seg = 6) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), dir = B.clone().sub(A), geo = new THREE.CylinderGeometry(r, r, dir.length(), seg);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return geo.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(q).setPosition(A.add(B).multiplyScalar(.5)));
}

/* Merge [{g, c}] into one geometry with a linear vertex colour per part (c = sRGB hex, or [r,g,b] used as-is
   so an emitter can exceed 1). One draw call for a whole set of props. */
export function mergeParts(parts) {
  const geos = parts.map(({ g, c }) => {
    const col = Array.isArray(c) ? c : srgb(c).toArray(), n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) a.set(col, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    return g;
  });
  return BufferGeometryUtils.mergeBufferGeometries(geos);
}

/* Soft dark decal under an object: a cheap contact shadow that works at any quality. */
const blobTex = canvasTex(64, 64, (g, w) => {
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(0,0,0,.9)'); gr.addColorStop(.6, 'rgba(0,0,0,.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, w, w);
}, { srgb: false });
export function blobShadow(x, z, rx, rz, opacity = .6, y = .012) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(rx * 2, rz * 2), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, opacity, depthWrite: false, color: 0x000000 }));
  m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); return m;
}

/* GLSL 3D value noise on the sphere of directions: no seam anywhere, unlike atan/asin lookups. */
export const GLSL_NOISE3 = [
  'float h31(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}',
  'float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);',
  'return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),',
  'mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}',
  'float fbm3(vec3 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*n3(p);p=p*2.02+7.1;a*=.5;}return v;}',
].join('\n');

export const SKY_VS = 'varying vec3 vD;void main(){vD=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';
