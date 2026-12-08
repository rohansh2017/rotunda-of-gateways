import * as THREE from 'three';
import { WALL_R as R, D2R, pol, smooth, TriBuilder, wrap, sweepFlat, fillPoly, fillRect, ringSweep, rbox, tf, frameAt, paint } from './kit.js';
import { lin } from '../materials.js';
import { instance } from '../models.js';

/* The shell of the room: wall with real window openings, dado with raised panels, fluted pilasters,
   cornice, windows with reveals, the rose window and the coffered dome. */
export const H = 8;
export const PILASTERS = [15, 45, 75, 105, 135, 165, 190, 230, 250, 290, 310, 350];
export const WINDOWS = [0, 30, 60, 120, 150, 180, 240, 300];
export const ROSE = { a: 90, y: 5.15, r: 1.6 };
const SILL = 3.45, SPRING = 5.65, WW = .95, DEPTH = .5, Y0 = 2.3;
const g1 = v => [v, v, v];
const sd = (a, a0) => (((a - a0 + 540) % 360) - 180) * D2R * R; /* signed arc length (m) from a0 */

/* baked ambient occlusion: darker where the wall meets a pilaster, the dado and the cornice */
function wallAO(a, y) {
  let d = 1e9; for (const p of PILASTERS) d = Math.min(d, Math.abs(sd(a, p)));
  let ao = 1 - .5 * Math.exp(-Math.pow(Math.max(d - .33, 0) / .28, 2));
  ao *= .7 + .3 * smooth(2.3, 3.4, y); ao *= 1 - .35 * smooth(6.2, 7.1, y); ao *= .6 + .4 * smooth(.28, 1.3, y);
  return g1(ao);
}

/* A wall as a grid of vertical strips. Strips inside a hole skip their middle quad, so the openings are really
   cut out of the wall (the old flat window discs were swallowed by the curved wall). */
function wallGrid(tb, y0, y1, holes, tile) {
  const cols = [];
  for (let i = 0; i <= 720; i++) cols.push({ a: i * .5, ord: -1 });
  holes.forEach(h => {
    const da = h.w / R / D2R, e1 = (h.a0 - da + 360) % 360, e2 = (h.a0 + da) % 360;
    cols.push({ a: e1, ord: 0, h: null }, { a: e1, ord: 1, h, dx: -h.w }, { a: e2, ord: 0, h, dx: h.w }, { a: e2, ord: 1, h: null });
  });
  cols.forEach(c => { if (c.ord === -1) for (const h of holes) if (Math.abs(sd(c.a, h.a0)) < h.w - 1e-6) { c.h = h; c.dx = sd(c.a, h.a0); } });
  cols.sort((p, q) => p.a - q.a || p.ord - q.ord);
  const mid = (y0 + y1) / 2;
  cols.forEach(c => {
    const ca = Math.cos(c.a * D2R), sa = Math.sin(c.a * D2R), [lo, hi] = c.h ? c.h.fn(c.dx) : [mid, mid];
    c.ids = [y0, lo, hi, y1].map(y => tb.v(pol(c.a, R, y), [-ca, 0, -sa], [c.a * D2R * R / tile, y / tile], wallAO(c.a, y)));
    c.hole = !!c.h;
  });
  for (let i = 0; i < cols.length - 1; i++) {
    const p = cols[i], q = cols[i + 1];
    for (let r = 0; r < 3; r++) if (!(r === 1 && p.hole && q.hole)) tb.quad(p.ids[r], q.ids[r], q.ids[r + 1], p.ids[r + 1]);
  }
}
const archFn = dx => [SILL, SPRING + Math.sqrt(Math.max(WW * WW - dx * dx, 0))];
const roseFn = dx => { const s = Math.sqrt(Math.max(ROSE.r * ROSE.r - dx * dx, 0)); return [ROSE.y - s, ROSE.y + s]; };

function archLoop() {
  const p = [[-WW, SILL], [WW, SILL], [WW, SPRING]];
  for (let i = 1; i < 16; i++) { const t = i / 16 * Math.PI; p.push([WW * Math.cos(t), SPRING + WW * Math.sin(t)]); }
  p.push([-WW, SPRING]); return p;
}
const roseLoop = () => Array.from({ length: 72 }, (_, i) => [ROSE.r * Math.cos(i / 72 * 2 * Math.PI), ROSE.y + ROSE.r * Math.sin(i / 72 * 2 * Math.PI)]);

/* flat part -> wrapped onto the wall -> batch */
const put = (arch, mat, geo, a0) => arch.add(mat, wrap(geo, a0));
const prim = (geo, x, y, z, rz) => { if (rz) geo.rotateZ(rz); geo.translate(x, y, z); return geo; };

function buildWindow(arch, M, a0) {
  const loop = archLoop(), z = -DEPTH + .1;
  let tb = new TriBuilder(); sweepFlat(tb, loop, [[0, -DEPTH], [0, 0]], g1(.7)); put(arch, M.stone, tb.geometry(), a0);
  tb = new TriBuilder(); sweepFlat(tb, loop, [[0, 0], [.04, .05], [.17, .05], [.2, .09], [.3, .09], [.34, .02], [.36, 0]], g1(1)); put(arch, M.stone, tb.geometry(), a0);
  tb = new TriBuilder(); fillPoly(tb, loop, -DEPTH + .01, g1(1)); put(arch, M.sky, tb.geometry(), a0);
  const top = SPRING + WW;
  put(arch, M.bronze, prim(new THREE.BoxGeometry(.05, top - SILL, .05), 0, (top + SILL) / 2, z), a0);
  [SILL + .8, SILL + 1.55, SPRING].forEach(y => put(arch, M.bronze, prim(new THREE.BoxGeometry(2 * WW, .05, .05), 0, y, z), a0));
  put(arch, M.bronze, prim(new THREE.TorusGeometry(WW * .55, .025, 6, 32, Math.PI), 0, SPRING, z), a0);
  [-60, -30, 30, 60].forEach(d => { const l = WW * .45 + .02, b = new THREE.BoxGeometry(.04, l, .04); b.translate(0, WW * .55 + l / 2 - .01, 0); put(arch, M.bronze, prim(b, 0, SPRING, z, d * D2R), a0); });
  put(arch, M.stone, prim(new THREE.BoxGeometry(2 * WW + .7, .14, .32), 0, SILL - .07, .13), a0);
}

/* the hero rose window: stained glass, brass tracery, stone surround */
function buildRose(arch, M) {
  const { a, y, r } = ROSE, loop = roseLoop(), z = -DEPTH + .1;
  let tb = new TriBuilder(); sweepFlat(tb, loop, [[0, -DEPTH], [0, 0]], g1(.7)); put(arch, M.stone, tb.geometry(), a);
  tb = new TriBuilder(); sweepFlat(tb, loop, [[0, 0], [.06, .08], [.18, .08], [.24, .14], [.4, .14], [.48, .06], [.5, 0]], g1(1)); put(arch, M.stone, tb.geometry(), a);
  tb = new TriBuilder(); fillPoly(tb, loop, -DEPTH + .01, g1(1)); put(arch, M.rose, tb.geometry(), a);
  [.215, .3, .55, .78, .95].forEach(f => put(arch, M.brass, prim(new THREE.TorusGeometry(f * r, .018, 6, 56), 0, y, z), a));
  for (let i = 0; i < 12; i++) { const l = .735 * r, b = new THREE.BoxGeometry(.03, l, .03); b.translate(0, .215 * r + l / 2, 0); put(arch, M.brass, prim(b, 0, y, z, i * 30 * D2R), a); }
  put(arch, M.brass, prim(new THREE.TorusGeometry(r + .02, .05, 8, 72), 0, y, .05), a);
  put(arch, M.brass, prim(new THREE.TorusGeometry(r + .44, .03, 6, 72), 0, y, .16), a);
  for (let i = 0; i < 24; i++) { const t = i / 24 * Math.PI * 2; put(arch, M.brass, prim(new THREE.SphereGeometry(.05, 8, 6), (r + .3) * Math.cos(t), y + (r + .3) * Math.sin(t), .13), a); }
}

/* fluted pilaster: shaft extruded from a cross-section with three wide concave flutes (narrow ones shimmer like corduroy) */
function flutedShaft() {
  const runs = [[[-.32, 0], [-.32, .25], [-.29, .26]]];
  for (let i = 0; i < 3; i++) { const x0 = -.29 + i * .1933, pts = []; for (let s = 0; s <= 8; s++) pts.push([x0 + .1933 * s / 8, .26 - .05 * Math.sin(Math.PI * s / 8)]); runs.push(pts); }
  runs.push([[.29, .26], [.32, .25], [.32, 0]]);
  const tb = new TriBuilder(), levels = [.55, 2.5, 4.4, 6.35];
  runs.forEach(pts => {
    const n = pts.length, seg = [];
    for (let i = 0; i < n - 1; i++) { const dx = pts[i + 1][0] - pts[i][0], dz = pts[i + 1][1] - pts[i][1], l = Math.hypot(dx, dz); seg.push([-dz / l, dx / l, l]); }
    let u = 0; const us = [0]; seg.forEach(s => us.push(u += s[2]));
    const rings = levels.map((y, li) => pts.map((p, i) => {
      const a = seg[Math.max(0, i - 1)], b = seg[Math.min(n - 2, i)], nx = a[0] + b[0], nz = a[1] + b[1], q = Math.hypot(nx, nz) || 1, t = li / 3;
      return tb.v([p[0] * (1 - .05 * t), y, p[1]], [nx / q, 0, nz / q], [us[i] * .8, y * .5], g1(.7 + .3 * smooth(.55, 1.6, y)));
    }));
    for (let li = 0; li < 3; li++) for (let i = 0; i < n - 1; i++) tb.quad(rings[li][i], rings[li][i + 1], rings[li + 1][i + 1], rings[li + 1][i]);
  });
  return tb.geometry();
}
function buildPilaster(arch, M, deg, shaft) {
  const F = frameAt(deg, R - .01, 0);
  const add = (mat, geo, x, y, z) => { geo.translate(x, y, z); arch.add(mat, geo, F); };
  const box = (mat, w, h, d, b, y) => add(mat, rbox(w, h, d, b), 0, y, d / 2 - .02);
  arch.add(M.stone, shaft, F);
  /* moulded base: plinth, torus, scotia, torus, fillet */
  box(M.stone, .94, .22, .44, .03, 0); box(M.brass, .84, .1, .4, .04, .22); box(M.brass, .72, .07, .34, .02, .32); box(M.brass, .8, .1, .37, .04, .39); box(M.stone, .68, .06, .31, .02, .49);
  /* capital: neck, bell, two rows of leaves, volutes, abacus */
  const c = 6.35;
  box(M.brass, .62, .07, .29, .02, c); box(M.stone, .7, .3, .34, .05, c + .07);
  [-.22, 0, .22].forEach(x => { const g = new THREE.SphereGeometry(1, 10, 8); g.scale(.1, .18, .05); add(M.brass, g, x, c + .24, .24); });
  [-.11, .11].forEach(x => { const g = new THREE.SphereGeometry(1, 10, 8); g.scale(.09, .16, .045); add(M.brass, g, x, c + .34, .27); });
  [-.27, .27].forEach(x => { add(M.brass, new THREE.TorusGeometry(.07, .022, 6, 14), x, c + .47, .3); add(M.brass, new THREE.SphereGeometry(.03, 6, 5), x, c + .47, .3); });
  box(M.stone, .88, .12, .42, .03, c + .58); box(M.brass, .94, .05, .46, .02, c + .7);
}

/* raised walnut panels between the pilasters */
function buildPanels(arch, M) {
  const P = [...PILASTERS].sort((p, q) => p - q), skip = [0, 60, 120, 180, 150];
  for (let i = 0; i < P.length; i++) {
    const aL = P[i], aR = i < P.length - 1 ? P[i + 1] : P[0] + 360, mid = (aL + aR) / 2;
    if ([210, 270, 330].some(d => Math.abs(sd(mid, d)) < 1)) continue;
    const L = (aR - aL) * D2R * R - .94, n = Math.max(1, Math.round(L / 1.5)), pw = (L - (n + 1) * .16) / n;
    for (let k = 0; k < n; k++) {
      const a = (aL * D2R * R + .47 + .16 + pw / 2 + k * (pw + .16)) / R / D2R;
      if (skip.some(s => Math.abs(sd(a, s)) < (s === 150 ? 1.2 : 1.5))) continue;
      const hw = pw / 2, y0 = .5, y1 = 2.0, loop = [[-hw, y0], [hw, y0], [hw, y1], [-hw, y1]], c = g1(.95);
      let tb = new TriBuilder(); sweepFlat(tb, loop, [[0, .04], [.055, 0]], c); fillRect(tb, -hw, hw, y0, y1, .04, 6, c); put(arch, M.walnut, tb.geometry(), a);
      const o = .1, loop2 = [[-hw - o, y0 - o], [hw + o, y0 - o], [hw + o, y1 + o], [-hw - o, y1 + o]];
      tb = new TriBuilder(); sweepFlat(tb, loop2, [[0, 0], [.008, .016], [.02, .016], [.028, 0]], [1, 1, 1]); put(arch, M.brass, tb.geometry(), a);
    }
  }
}

function buildMouldings(arch, M) {
  const ring = (mat, prof, col) => { const tb = new TriBuilder(); ringSweep(tb, prof, col || g1(1)); arch.add(mat, tb.geometry()); };
  ring(M.stone, [[.1, 0], [.1, .22], [.06, .26], [.04, .3], [0, .3]]); /* skirting */
  ring(M.walnut, [[0, 2.15], [.05, 2.15], [.07, 2.2], [.07, 2.3], [.04, 2.36], [0, 2.38]]); /* chair rail */
  ring(M.brass, [[.075, 2.2], [.085, 2.21], [.085, 2.28], [.075, 2.29]]);
  /* cornice: cyma crown over a dentil course */
  ring(M.plaster, [[0, 7.05], [.14, 7.05], [.14, 7.13], [.1, 7.15, 1], [.1, 7.4], [.2, 7.4], [.2, 7.48], [.3, 7.52, 1], [.42, 7.62, 1], [.5, 7.75, 1], [.5, 7.82], [.58, 7.85], [.58, 7.98], [.4, 8], [0, 8]]);
  ring(M.brass, [[.1, 7.22], [.115, 7.23], [.115, 7.32], [.1, 7.33]]);
  for (let i = 0; i < 200; i++) { const a = i / 200 * 360; arch.add(M.plaster, new THREE.BoxGeometry(.09, .12, .1), tf(...pol(a, R - .15, 7.34).slice(0, 3), -(a * D2R + Math.PI / 2))); }
}

/* the coffered dome: the surface itself is displaced into recessed coffers, so light and shadow are real */
const DOME = { b: 4.4, rows: 5, cols: 24 };
const domeR = t => 1 + (R - 1) * Math.cos(t * Math.PI / 2), domeY = t => H + DOME.b * Math.sin(t * Math.PI / 2);
const domeN = t => { const dr = -(R - 1) * Math.sin(t * Math.PI / 2), dy = DOME.b * Math.cos(t * Math.PI / 2), l = Math.hypot(dr, dy); return [dy / l, -dr / l]; };
const cof = (u, t) => {
  const cu = (u * DOME.cols) % 1, inRow = t > .07 && t < .93, rv = (t - .07) / .86 * DOME.rows, cv = rv % 1;
  return { cu, cv, inRow, s: inRow ? smooth(0, .14, cu) * smooth(0, .14, 1 - cu) * smooth(0, .12, cv) * smooth(0, .12, 1 - cv) : 0 };
};
/* the Blender-made dome (blender/make_dome.py: real coffer mouldings, stone/gilt/painted/brass materials, baked AO,
   oculus rings): its meshes go through the same Batch as the rest of the room. null -> procedural dome below. */
function addModelDome(arch) {
  const m = instance('dome'); if (!m) return false;
  m.updateMatrixWorld(true);
  m.traverse(o => { if (o.isMesh) arch.add(o.material, o.geometry, o.matrixWorld); });
  return true;
}
function buildDome(arch, M) {
  const hasModel = addModelDome(arch);
  if (hasModel) { const disc = new THREE.CircleGeometry(1.02, 40); disc.rotateX(Math.PI / 2); disc.translate(0, domeY(1) + .05, 0); arch.add(M.oculus, disc); return; }
  const nu = 192, nv = 48, pos = [], col = [], idx = [];
  const frame = [0xb59a72, 0xb59a72, 0xb59a72].map(h => h), mixc = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const hex = h => [lin((h >> 16 & 255) / 255), lin((h >> 8 & 255) / 255), lin((h & 255) / 255)];
  const cFrame = hex(0xc2a47a), cDeep = hex(0x2c3550), cGold = hex(0xd1a84a);
  for (let iv = 0; iv <= nv; iv++) for (let iu = 0; iu <= nu; iu++) {
    const t = iv / nv, u = iu / nu, f = cof(u, t), depth = .26 * f.s * (1 - .45 * t), n = domeN(t), r = domeR(t) + n[0] * depth, y = domeY(t) + n[1] * depth;
    pos.push(Math.cos(u * 2 * Math.PI) * r, y, Math.sin(u * 2 * Math.PI) * r);
    let c = mixc(cFrame, cDeep, smooth(.15, .9, f.s));
    if (f.inRow && (f.cu < .035 || f.cu > .965 || f.cv < .03 || f.cv > .97)) c = cGold;
    if (!f.inRow) c = t <= .07 ? cGold : cFrame;
    const ao = .55 + .45 * smooth(0, .35, t) * (1 - .25 * t); col.push(c[0] * ao, c[1] * ao, c[2] * ao);
  }
  for (let iv = 0; iv < nv; iv++) for (let iu = 0; iu < nu; iu++) { const a = iv * (nu + 1) + iu, b = a + 1, c = a + nu + 1, d = c + 1; idx.push(a, b, d, a, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
  /* make the faces look into the room: test one vertex normal against the direction to the room's axis */
  const k = (nv / 2) * (nu + 1), nrm = g.attributes.normal, px = pos[k * 3], py = pos[k * 3 + 1], pz = pos[k * 3 + 2];
  if (nrm.getX(k) * -px + nrm.getY(k) * (H - py) + nrm.getZ(k) * -pz < 0) { for (let i = 0; i < nrm.count; i++) nrm.setXYZ(i, -nrm.getX(i), -nrm.getY(i), -nrm.getZ(i)); for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; } g.setIndex(idx); }
  arch.add(M.dome, g);
  /* a brass rosette in the floor of every coffer */
  const ros = new THREE.SphereGeometry(1, 6, 4); ros.scale(.11, .04, .11);
  const ring = new THREE.TorusGeometry(.1, .012, 4, 10); ring.rotateX(Math.PI / 2);
  const up = new THREE.Vector3(0, 1, 0);
  for (let row = 0; row < DOME.rows; row++) for (let k2 = 0; k2 < DOME.cols; k2++) {
    const u = (k2 + .5) / DOME.cols, t = .07 + .86 * (row + .5) / DOME.rows, n = domeN(t), depth = .26 * (1 - .45 * t), r = domeR(t) + n[0] * depth, y = domeY(t) + n[1] * depth, a = u * 2 * Math.PI;
    const inward = new THREE.Vector3(-Math.cos(a) * n[0], -n[1], -Math.sin(a) * n[0]), sc = 1.15 - .6 * t;
    const m = new THREE.Matrix4().compose(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r), new THREE.Quaternion().setFromUnitVectors(up, inward), new THREE.Vector3(sc, sc, sc));
    arch.add(M.brass, ros, m); arch.add(M.brass, ring, m);
  }
  /* oculus: brass frame, stone collar, bright sky behind */
  const top = domeY(1), t1 = new THREE.TorusGeometry(1.02, .09, 8, 40); t1.rotateX(Math.PI / 2); t1.translate(0, top - .02, 0); arch.add(M.brass, t1);
  const t2 = new THREE.TorusGeometry(1.34, .12, 8, 40); t2.rotateX(Math.PI / 2); t2.translate(0, top - .12, 0); arch.add(M.stone, t2);
  const disc = new THREE.CircleGeometry(1.02, 40); disc.rotateX(Math.PI / 2); disc.translate(0, top + .05, 0); arch.add(M.oculus, disc);
}

export function buildArchitecture(arch, M) {
  const holes = WINDOWS.map(a0 => ({ a0, w: WW, fn: archFn })).concat([{ a0: ROSE.a, w: ROSE.r, fn: roseFn }]);
  let tb = new TriBuilder(); wallGrid(tb, Y0, H, holes, 2.4); arch.add(M.plaster, tb.geometry());
  tb = new TriBuilder(); wallGrid(tb, .28, Y0, [], 1.0); arch.add(M.walnut, tb.geometry());
  WINDOWS.forEach(a => buildWindow(arch, M, a)); buildRose(arch, M);
  const shaft = flutedShaft(); PILASTERS.forEach(a => buildPilaster(arch, M, a, shaft.clone()));
  buildPanels(arch, M); buildMouldings(arch, M); buildDome(arch, M);
}
