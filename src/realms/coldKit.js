import * as THREE from 'three';
import { BufferGeometryUtils } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
const mergeBufferGeometries = g => BufferGeometryUtils.mergeBufferGeometries(g);
import { srgb, lin } from '../materials.js';
import { TAU, clamp, lerp, mulberry, vnoise, fbm, canvasTex } from '../util.js';

/* Helpers shared by the three cold realms (Snow Peak, Aurora Lake, Ice Cavern). */

export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/* Ridged noise: 1 - |2n-1| makes sharp crests; squaring keeps valleys wide. Gives mountain ranges instead of lumps. */
export function ridge(x, y, oct = 5) {
  let v = 0, a = .5, w = 1;
  for (let i = 0; i < oct; i++) {
    const n = 1 - Math.abs(2 * vnoise(x, y) - 1), s = n * n * w;
    v += s * a; w = clamp(s * 2, 0, 1); x *= 2.1; y *= 2.1; a *= .5;
  }
  return v;
}

/* One merged geometry from many small parts. A part is a geometry plus a colour (sRGB hex) and a transform,
   so a whole shrine or dock becomes one draw call with vertex colours. */
export function part(geo, hex, pos, rot, scale) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(...(pos || [0, 0, 0])), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(rot || [0, 0, 0]))),
    scale ? (scale.length ? new THREE.Vector3(...scale) : new THREE.Vector3(scale, scale, scale)) : new THREE.Vector3(1, 1, 1));
  g.applyMatrix4(m);
  g.deleteAttribute('uv');
  const c = srgb(hex), n = g.attributes.position.count, col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
export const merge = parts => mergeBufferGeometries(parts);

/* Polar heightfield: rings get farther apart with distance (fine detail near, big ranges far).
   The noise is sampled in world x,z so there is no seam. colorFn(h, normalY, x, z) -> [r,g,b] sRGB 0..1. */
export function polarTerrain({ rMax, nT, nR, height, colorFn }) {
  const nV = (nR + 1) * nT, pos = new Float32Array(nV * 3), uv = new Float32Array(nV * 2), idx = [];
  for (let k = 0; k <= nR; k++) {
    const r = rMax * Math.pow(k / nR, 2.2) + .001;
    for (let j = 0; j < nT; j++) {
      const a = j / nT * TAU, x = Math.cos(a) * r, z = Math.sin(a) * r, i = k * nT + j;
      pos.set([x, height(x, z, r), z], i * 3); uv.set([x / 8, z / 8], i * 2);
    }
  }
  for (let k = 0; k < nR; k++) for (let j = 0; j < nT; j++) {
    const a = k * nT + j, b = k * nT + (j + 1) % nT, c = a + nT, d = b + nT;
    idx.push(a, c, b, b, c, d);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx); geo.computeVertexNormals();
  const col = new Float32Array(nV * 3), nm = geo.attributes.normal;
  for (let i = 0; i < nV; i++) {
    const c = colorFn(pos[i * 3 + 1], nm.getY(i), pos[i * 3], pos[i * 3 + 2]);
    col[i * 3] = lin(c[0]); col[i * 3 + 1] = lin(c[1]); col[i * 3 + 2] = lin(c[2]);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

/* A layered snow pine: scalloped skirts (tiers), dark green below, snow lying on the upper side of each tier. */
export function pineGeo(seed, tiers = 5) {
  const r = mulberry(seed), parts = [part(new THREE.CylinderGeometry(.1, .2, 1.2, 6), 0x3a2a22, [0, .6, 0])];
  for (let t = 0; t < tiers; t++) {
    const f = t / tiers, rad = 1.15 * (1 - f * .8), h = 1.0 + .15 * (1 - f), y = .8 + f * 2.6;
    const g = new THREE.ConeGeometry(rad, h, 9, 2, true), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const py = p.getY(i), low = py < -h * .4, k = low ? 1 + (r() - .5) * .35 : 1;
      p.setXYZ(i, p.getX(i) * k, py + (low ? -(r()) * .18 : 0), p.getZ(i) * k);
    }
    g.computeVertexNormals();
    const q = part(g, 0xffffff, [0, y, 0], [(r() - .5) * .06, r() * TAU, 0]), c = q.attributes.color, pp = q.attributes.position;
    for (let i = 0; i < c.count; i++) {
      const u = clamp((pp.getY(i) - y) / h + .5, 0, 1) + (r() - .5) * .3, s = smooth(.15, .6, u);
      const m = srgb(0x1c3d33).lerp(srgb(0xe6f0fa), s * .9);
      c.setXYZ(i, m.r, m.g, m.b);
    }
    parts.push(q);
  }
  return merge(parts);
}

/* Instanced meshes from [{x,y,z,s,ry}] placements */
export function instances(geo, mat, list, shadow = true) {
  const m = new THREE.InstancedMesh(geo, mat, list.length), d = new THREE.Object3D();
  list.forEach((p, i) => { d.position.set(p.x, p.y || 0, p.z); d.rotation.set(p.rx || 0, p.ry || 0, 0); d.scale.set(p.s, p.sy || p.s, p.s); d.updateMatrix(); m.setMatrixAt(i, d.matrix); });
  m.castShadow = shadow; m.receiveShadow = true; m.frustumCulled = false; return m;
}

/* Soft contact shadow: a dark radial blob merged into one mesh, so objects sit on the ground */
const blobTex = canvasTex(64, 64, (g, w, h) => {
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
}, { srgb: false });
export function blobShadows(list, hex, opacity, y = .03) {
  const parts = list.map(b => { const g = new THREE.PlaneGeometry(b.r * 2, b.r * 2); g.rotateX(-Math.PI / 2); g.translate(b.x, y, b.z); return g; });
  return new THREE.Mesh(mergeBufferGeometries(parts), new THREE.MeshBasicMaterial({ color: srgb(hex), alphaMap: blobTex, transparent: true, opacity, depthWrite: false }));
}

/* Real hexagonal crystal: 6-sided prism, then a bevel ring and a pointed tip. Flat facets (non-indexed normals). */
export function hexCrystal(radius, len, tip) {
  const pts = [[0, 0], [radius, 0], [radius, len], [radius * .55, len + tip * .45], [0, len + tip]].map(p => new THREE.Vector2(p[0], p[1]));
  const g = new THREE.LatheGeometry(pts, 6).toNonIndexed(); g.rotateY(Math.PI / 6); g.computeVertexNormals(); return g;
}

/* Twinkling sparkle points: each one flashes on its own phase, HDR so the bloom picks it up */
export function sparkles(places, size, tint) {
  const n = places.length, pos = new Float32Array(n * 3), ph = new Float32Array(n), r = mulberry(5);
  places.forEach((p, i) => { pos.set(p, i * 3); ph[i] = r() * 100; });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('ph', new THREE.BufferAttribute(ph, 1));
  const u = { uT: { value: 0 }, uSize: { value: size }, uC: { value: srgb(tint) } };
  const m = new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'attribute float ph;uniform float uT,uSize;varying float vK;void main(){vK=pow(max(sin(uT*1.7+ph*7.),0.),12.);vec4 mv=modelViewMatrix*vec4(position,1.);gl_PointSize=uSize*vK*(300./-mv.z);gl_Position=projectionMatrix*mv;}',
    fragmentShader: 'uniform vec3 uC;varying float vK;void main(){float d=length(gl_PointCoord-.5)*2.;float a=max(1.-d,0.);gl_FragColor=vec4(uC*a*a*vK*3.,1.);}' });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.userData.u = u; return pts;
}

/* Square hip roof with a concave profile and up-turned corners: a 4-sided lathe, scaled to a rectangle */
export function hipRoof(R, y0, sx, sz, hex) {
  const pts = [[R, y0 + .5], [R * .93, y0], [R * .7, y0 + .35], [R * .4, y0 + 1.0], [R * .15, y0 + 1.9], [.02, y0 + 2.4]].map(p => new THREE.Vector2(...p));
  const g = new THREE.LatheGeometry(pts, 4).toNonIndexed(); g.rotateY(Math.PI / 4); g.computeVertexNormals();
  return part(g, hex, [0, 0, 0], [0, 0, 0], [sx, 1, sz]);
}
