import * as THREE from 'three';
import { BufferGeometryUtils } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
const mergeBufferGeometries = g => BufferGeometryUtils.mergeBufferGeometries(g);

/* Geometry helpers for the rotunda. Everything architectural is authored FLAT (x right, y up, z toward the room)
   and bent onto the wall cylinder with wrap(), then merged per material so the whole room costs few draw calls. */
export const WALL_R = 9.6;
export const D2R = Math.PI / 180;
export const pol = (deg, r, y) => [Math.cos(deg * D2R) * r, y, Math.sin(deg * D2R) * r];
export const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/* Collects geometry per material and builds one Mesh per material. Every geometry is normalised to
   position/normal/uv/color so that mergeBufferGeometries accepts them. */
export class Batch {
  constructor() { this.m = new Map(); }
  add(mat, geo, matrix) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (matrix) g.applyMatrix4(matrix);
    if (mat.aoMap && !g.attributes.uv2 && g.attributes.uv) g.setAttribute('uv2', g.attributes.uv.clone()); // baked AO map needs uv2
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].concat(mat.aoMap ? ['uv2'] : []).includes(k)) g.deleteAttribute(k);
    const n = g.attributes.position.count;
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    if (!g.attributes.color) g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
    if (!this.m.has(mat)) this.m.set(mat, []);
    this.m.get(mat).push(g);
    return g;
  }
  build(parent, cast) {
    for (const [mat, gs] of this.m) {
      const mesh = new THREE.Mesh(mergeBufferGeometries(gs), mat);
      mesh.castShadow = !!cast; mesh.receiveShadow = true; parent.add(mesh);
    }
    this.m.clear();
  }
}

/* Indexed triangle soup. tri() winds each triangle so its geometric normal agrees with the vertex normals,
   so builders never have to get winding right by hand. */
export class TriBuilder {
  constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; this.i = []; }
  v(p, n, uv, c) { this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]); this.uv.push(uv ? uv[0] : 0, uv ? uv[1] : 0); const k = c || [1, 1, 1]; this.c.push(k[0], k[1], k[2]); return this.p.length / 3 - 1; }
  tri(a, b, c) {
    const P = this.p, N = this.n, g = i => new THREE.Vector3(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
    const A = g(a), f = g(b).sub(A).cross(g(c).sub(A));
    const d = f.x * (N[a * 3] + N[b * 3] + N[c * 3]) + f.y * (N[a * 3 + 1] + N[b * 3 + 1] + N[c * 3 + 1]) + f.z * (N[a * 3 + 2] + N[b * 3 + 2] + N[c * 3 + 2]);
    if (d >= 0) this.i.push(a, b, c); else this.i.push(a, c, b);
  }
  quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.i); return g;
  }
}

/* bend a flat geometry (x = arc length, z = toward the room) onto the wall cylinder centred on angle a0 */
export function wrap(g, a0, r0 = WALL_R) {
  const P = g.attributes.position, N = g.attributes.normal;
  for (let i = 0; i < P.count; i++) {
    const a = (a0 + P.getX(i) / r0 / D2R) * D2R, ca = Math.cos(a), sa = Math.sin(a), r = r0 - P.getZ(i);
    const nx = N.getX(i), nz = N.getZ(i);
    P.setXYZ(i, ca * r, P.getY(i), sa * r);
    N.setXYZ(i, -sa * nx - ca * nz, N.getY(i), ca * nx - sa * nz);
  }
  return g;
}

/* Sweep a profile [[o,z],...] around a closed 2D loop (CCW, x right y up). o = offset away from the opening,
   z = height toward the room. Profile runs from the opening outward. Corners are mitred, arcs are smooth. */
export function sweepFlat(tb, loop, profile, color, uvk) {
  const n = loop.length, k = uvk || .5, seg = [];
  for (let i = 0; i < n; i++) { const a = loop[i], b = loop[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; seg.push([dy / l, -dx / l, l]); }
  const cum = [0]; for (let i = 0; i < n; i++) cum.push(cum[i] + seg[i][2]);
  const miter = i => { const s1 = seg[(i + n - 1) % n], s2 = seg[i], dt = s1[0] * s2[0] + s1[1] * s2[1], f = 1 / Math.max(.35, 1 + dt); return [(s1[0] + s2[0]) * f, (s1[1] + s2[1]) * f, dt]; };
  let pv = 0;
  for (let j = 0; j < profile.length - 1; j++) {
    const [o0, z0] = profile[j], [o1, z1] = profile[j + 1], dO = o1 - o0, dZ = z1 - z0, pl = Math.hypot(dO, dZ) || 1;
    const nO = -dZ / pl, nZ = dO / pl;
    for (let i = 0; i < n; i++) {
      const i2 = (i + 1) % n, s = seg[i];
      const vert = (idx, o, z, u, v, ci) => {
        const m = miter(idx), sm = m[2] > .9, ml = Math.hypot(m[0], m[1]) || 1;
        const n2 = sm ? [m[0] / ml, m[1] / ml] : [s[0], s[1]];
        return tb.v([loop[idx][0] + m[0] * o, loop[idx][1] + m[1] * o, z], [n2[0] * nO, n2[1] * nO, nZ], [u * k, v * k], color);
      };
      tb.quad(vert(i, o0, z0, cum[i], pv), vert(i2, o0, z0, cum[i + 1], pv), vert(i2, o1, z1, cum[i + 1], pv + pl), vert(i, o1, z1, cum[i], pv + pl));
    }
    pv += pl;
  }
}

/* flat polygon facing +z, triangulated; uv spans the bounding box */
export function fillPoly(tb, pts, z, color) {
  const v2 = pts.map(p => new THREE.Vector2(p[0], p[1]));
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; pts.forEach(p => { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); });
  const ids = pts.map(p => tb.v([p[0], p[1], z], [0, 0, 1], [(p[0] - x0) / (x1 - x0), (p[1] - y0) / (y1 - y0)], color));
  THREE.ShapeUtils.triangulateShape(v2, []).forEach(t => tb.tri(ids[t[0]], ids[t[1]], ids[t[2]]));
}

/* a subdivided flat rectangle (so it bends smoothly when wrapped) */
export function fillRect(tb, x0, x1, y0, y1, z, nx, color) {
  const rows = [];
  for (let j = 0; j <= 1; j++) { const r = []; for (let i = 0; i <= nx; i++) r.push(tb.v([x0 + (x1 - x0) * i / nx, j ? y1 : y0, z], [0, 0, 1], [(x0 + (x1 - x0) * i / nx) * .5, (j ? y1 : y0) * .5], color)); rows.push(r); }
  for (let i = 0; i < nx; i++) tb.quad(rows[0][i], rows[0][i + 1], rows[1][i + 1], rows[1][i]);
}

/* Sweep a profile [[d,y,smooth?],...] around the full wall ring: d = distance inward from the wall, traced bottom to top. */
export function ringSweep(tb, profile, color, seg) {
  const S = seg || 144, nrm = [];
  for (let j = 0; j < profile.length - 1; j++) { const dd = profile[j + 1][0] - profile[j][0], dy = profile[j + 1][1] - profile[j][1], l = Math.hypot(dd, dy) || 1; nrm.push([dy / l, -dd / l]); }
  let pv = 0;
  for (let j = 0; j < profile.length - 1; j++) {
    const [d0, y0, s0] = profile[j], [d1, y1, s1] = profile[j + 1], l = Math.hypot(d1 - d0, y1 - y0);
    const nn = (own, nb, sm) => { if (!sm || !nb) return own; const x = own[0] + nb[0], y = own[1] + nb[1], q = Math.hypot(x, y) || 1; return [x / q, y / q]; };
    const na = nn(nrm[j], nrm[j - 1], s0), nb2 = nn(nrm[j], nrm[j + 1], s1);
    const col = [];
    for (let i = 0; i <= S; i++) {
      const a = i / S * 360, ca = Math.cos(a * D2R), sa = Math.sin(a * D2R), u = a * D2R * WALL_R * .4;
      const mk = (d, y, n, v) => tb.v(pol(a, WALL_R - d, y), [-ca * n[0], n[1], -sa * n[0]], [u, v * .4], color);
      col.push([mk(d0, y0, na, pv), mk(d1, y1, nb2, pv + l)]);
    }
    for (let i = 0; i < S; i++) tb.quad(col[i][0], col[i + 1][0], col[i + 1][1], col[i][1]);
    pv += l;
  }
}

/* bevelled box centred in x/z with its base at y=0 */
export function rbox(w, h, d, b) {
  const s = new THREE.Shape(), x = w / 2 - b, z = d / 2 - b;
  s.moveTo(-x, -z); s.lineTo(x, -z); s.lineTo(x, z); s.lineTo(-x, z); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(h - 2 * b, .001), bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelSegments: 2 });
  g.rotateX(-Math.PI / 2); g.computeBoundingBox(); g.translate(0, -g.boundingBox.min.y, 0); return g;
}
export const tf = (x, y, z, ry, sx, sy, sz) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry || 0, 0)), new THREE.Vector3(sx || 1, sy || sx || 1, sz || sx || 1));
/* matrix that puts local +z toward the room centre at the wall angle (what Object3D.lookAt(0,0,0) gives) */
export function frameAt(deg, r, y) { const o = new THREE.Object3D(); const p = pol(deg, r, y || 0); o.position.set(p[0], p[1], p[2]); o.lookAt(0, p[1], 0); o.updateMatrix(); return o.matrix.clone(); }
export const paint = (g, c) => { const a = g.attributes.color; for (let i = 0; i < a.count; i++) a.setXYZ(i, c[0], c[1], c[2]); return g; };
