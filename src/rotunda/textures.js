import * as THREE from 'three';
import { canvasTex, mulberry, TAU } from '../util.js';
import { WALL_R as R } from './kit.js';

/* All textures are painted procedurally on canvases. Colour maps are sRGB; bump maps are data (srgb:false). */
const hash = (x, y, s) => { let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1442695041); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/* value noise that tiles every p cells, so the textures repeat without seams */
function pn(x, y, p, s) {
  const xi = Math.floor(x), yi = Math.floor(y); let xf = x - xi, yf = y - yi; xf = xf * xf * (3 - 2 * xf); yf = yf * yf * (3 - 2 * yf);
  const w = v => ((v % p) + p) % p, a = hash(w(xi), w(yi), s), b = hash(w(xi + 1), w(yi), s), c = hash(w(xi), w(yi + 1), s), d = hash(w(xi + 1), w(yi + 1), s);
  return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
}
function fbm(x, y, p, s, o) { let v = 0, a = .5, f = 1; for (let i = 0; i < (o || 4); i++) { v += a * pn(x * f, y * f, p * f, s + i); f *= 2; a *= .5; } return v; }

/* colour + bump pair from one per-pixel function fn(u,v) -> [r,g,b,height] */
function surface(size, fn, w2) {
  const W = size, H = w2 || size, col = new Uint8ClampedArray(W * H * 4), hei = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = fn(x / W, y / H), i = (y * W + x) * 4;
    col[i] = o[0]; col[i + 1] = o[1]; col[i + 2] = o[2]; col[i + 3] = 255;
    hei[i] = hei[i + 1] = hei[i + 2] = o[3] * 255; hei[i + 3] = 255;
  }
  const mk = (d, srgb) => canvasTex(W, H, g => g.putImageData(new ImageData(d, W, H), 0, 0), { srgb });
  const map = mk(col, true), bump = mk(hei, false);
  [map, bump].forEach(t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; });
  return { map, bump };
}
export const plaster = surface(512, (u, v) => {
  const n = fbm(u * 6, v * 6, 6, 1), f = fbm(u * 48, v * 48, 48, 5, 2), s = fbm(u * 3, v * 3, 3, 9);
  /* calm and deep: the portals must be the brightest things in the room */
  const k = .6 + .2 * n + .04 * f - .08 * s * s;
  return [150 * k, 112 * k, 84 * k, n * .6 + f * .2];
});
export const walnut = surface(512, (u, v) => {
  /* straight, subtle grain: noise stretched along the board (fine across, slow along), at a quarter of the old contrast */
  const g = fbm(u * 70, v * 2, 70, 3, 2), k = .82 + .2 * g + .05 * fbm(u * 12, v * 1, 12, 4, 2);
  return [92 * k, 52 * k, 30 * k, g * .5];
});
export const stone = surface(512, (u, v) => {
  const w = fbm(u * 3, v * 3, 3, 21), vein = Math.pow(1 - Math.abs(2 * fbm(u * 4 + w * .7, v * 4 + w * .7, 4, 31, 3) - 1), 10), g = fbm(u * 60, v * 60, 60, 41, 2);
  const k = .82 + .16 * w + .04 * g - .1 * vein; /* plain stone: only a faint vein, no sparkle */
  return [176 * k, 156 * k, 128 * k, w * .3 + g * .15 + vein * .1];
});

/* ---- floor: polished parquet rings, marble border, crisp brass inlay ---- */
export const floorTex = canvasTex(3072, 3072, (g, W) => {
  const c = W / 2, k = c / (R + .15), rnd = mulberry(11);
  g.fillStyle = '#150c07'; g.fillRect(0, 0, W, W);
  const sector = (r0, r1, a0, a1, fill) => { g.beginPath(); g.arc(c, c, r0 * k, a0, a1); g.arc(c, c, r1 * k, a1, a0, true); g.closePath(); g.fillStyle = fill; g.fill(); };
  /* parquet: rings of planks, every ring offset by half a plank (brick bond) */
  let ri = 0;
  for (let r = 1.6; r < 8.4; r += .5, ri++) {
    const mid = r + .25, n = Math.round(TAU * mid / 1.05), off = (ri % 2) * .5;
    for (let t = 0; t < n; t++) {
      const a0 = (t + off) / n * TAU, a1 = (t + off + 1) / n * TAU, l = ((ri + t) % 2 ? 17 : 12) + rnd() * 7;
      sector(r, r + .5, a0, a1, 'hsl(' + (21 + rnd() * 9) + ',' + (42 + rnd() * 16) + '%,' + l + '%)');
      for (let s = 0; s < 16; s++) {
        const rr = r + .5 * rnd();
        g.strokeStyle = rnd() < .5 ? 'rgba(255,200,140,' + (.04 + rnd() * .07) + ')' : 'rgba(0,0,0,' + (.08 + rnd() * .1) + ')'; g.lineWidth = 1 + rnd() * 2;
        g.beginPath(); g.arc(c, c, rr * k, a0 + (a1 - a0) * rnd() * .3, a1 - (a1 - a0) * rnd() * .3); g.stroke();
      }
      g.strokeStyle = 'rgba(0,0,0,.65)'; g.lineWidth = 2.2; g.beginPath(); g.arc(c, c, r * k, a0, a1); g.moveTo(c + Math.cos(a0) * r * k, c + Math.sin(a0) * r * k); g.lineTo(c + Math.cos(a0) * (r + .5) * k, c + Math.sin(a0) * (r + .5) * k); g.stroke();
    }
  }
  /* marble centre and border */
  const marble = (r0, r1, base) => {
    sector(r0, r1, 0, TAU, base);
    for (let i = 0; i < 70; i++) { const a = rnd() * TAU, rr = r0 + (r1 - r0) * rnd(); g.strokeStyle = 'rgba(190,170,140,' + (.05 + rnd() * .1) + ')'; g.lineWidth = 1 + rnd() * 3; g.beginPath(); g.arc(c, c, rr * k, a, a + .1 + rnd() * .5); g.stroke(); }
  };
  marble(0, 1.6, '#1d1814'); marble(8.4, R + .15, '#241d18');
  /* brass inlay: dark gap line, brass, thin highlight */
  const brassStyle = (w, f) => { g.lineCap = 'round'; g.strokeStyle = '#0c0705'; g.lineWidth = w * k + 4; f(); g.strokeStyle = '#a8792f'; g.lineWidth = w * k; f(); g.strokeStyle = '#e8c97e'; g.lineWidth = Math.max(1, w * k * .3); f(); };
  const ring = (r, w) => brassStyle(w, () => { g.beginPath(); g.arc(c, c, r * k, 0, TAU); g.stroke(); });
  const star = (r, n, step, w) => brassStyle(w, () => { g.beginPath(); for (let i = 0; i <= n; i++) { const a = i * step * TAU / n - Math.PI / 2; const x = c + Math.cos(a) * r * k, y = c + Math.sin(a) * r * k; i ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); });
  ring(1.6, .05); ring(1.45, .016); ring(3.45, .035); ring(6.05, .05); ring(6.22, .016); ring(8.4, .06); ring(8.58, .018); ring(9.3, .05); ring(9.52, .016);
  star(6.05, 8, 3, .03); star(3.45, 6, 2, .026); star(1.45, 8, 3, .02);
  for (let i = 0; i < 24; i++) { const a = i / 24 * TAU; brassStyle(.02, () => { g.beginPath(); g.arc(c + Math.cos(a) * 7.3 * k, c + Math.sin(a) * 7.3 * k, .15 * k, 0, TAU); g.stroke(); }); }
  for (let i = 0; i < 96; i++) { const a = i / 96 * TAU; brassStyle(.014, () => { g.beginPath(); g.moveTo(c + Math.cos(a) * 8.78 * k, c + Math.sin(a) * 8.78 * k); g.lineTo(c + Math.cos(a) * 9.1 * k, c + Math.sin(a) * 9.1 * k); g.stroke(); }); }
  for (let i = 0; i < 3; i++) { const a = i / 3 * TAU - Math.PI / 2; brassStyle(.02, () => { g.beginPath(); g.arc(c + Math.cos(a) * .35 * k, c + Math.sin(a) * .35 * k, .5 * k, 0, TAU); g.stroke(); }); }
  /* contact darkening along the wall foot */
  const gr = g.createRadialGradient(c, c, 8.7 * k, c, c, (R + .15) * k); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.8)');
  g.fillStyle = gr; g.fillRect(0, 0, W, W);
});

/* ---- window sky (soft dusk gradient with faint cloud) ---- */
export const skyTex = canvasTex(128, 256, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#6f93c9'); gr.addColorStop(.55, '#a9c3e4'); gr.addColorStop(1, '#e3d9c6');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  const r = mulberry(5);
  for (let i = 0; i < 14; i++) { const x = r() * w, y = h * (.15 + r() * .6), rad = 16 + r() * 30, cg = g.createRadialGradient(x, y, 0, x, y, rad); cg.addColorStop(0, 'rgba(255,255,255,.35)'); cg.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = cg; g.fillRect(x - rad, y - rad, rad * 2, rad * 2); }
});

/* ---- rose window: stained glass in the Sanctum seal pattern (12 spokes, ringed bands, trefoil centre) ---- */
export const roseTex = canvasTex(1024, 1024, (g, W) => {
  const c = W / 2, k = c - 6, cols = ['#e9a63a', '#c9441f', '#2f8f86', '#f3cd72', '#a82b2e', '#3b6fae'], r = mulberry(8);
  g.fillStyle = '#e9b04a'; g.fillRect(0, 0, W, W);
  const bands = [[.215, .3], [.3, .55], [.55, .78], [.78, .95]];
  bands.forEach((b, bi) => { const n = bi === 0 ? 12 : 12; for (let s = 0; s < n; s++) {
    const a0 = s / n * TAU, a1 = (s + 1) / n * TAU; g.beginPath(); g.arc(c, c, b[0] * k, a0, a1); g.arc(c, c, b[1] * k, a1, a0, true); g.closePath();
    g.fillStyle = cols[(s * (bi % 2 ? 1 : 2) + bi) % cols.length]; g.fill(); g.fillStyle = 'rgba(255,240,200,' + (.1 + r() * .18) + ')'; g.fill(); } });
  const lead = '#1b110b'; g.strokeStyle = lead; g.lineWidth = 9;
  [.215, .3, .55, .78, .95].forEach(f => { g.beginPath(); g.arc(c, c, f * k, 0, TAU); g.stroke(); });
  for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; g.beginPath(); g.moveTo(c + Math.cos(a) * .215 * k, c + Math.sin(a) * .215 * k); g.lineTo(c + Math.cos(a) * .95 * k, c + Math.sin(a) * .95 * k); g.stroke(); }
  for (let i = 0; i < 12; i++) { const a = (i + .5) / 12 * TAU, x = c + Math.cos(a) * .665 * k, y = c + Math.sin(a) * .665 * k; g.beginPath(); g.arc(x, y, .085 * k, 0, TAU); g.fillStyle = '#f6dc8e'; g.fill(); g.stroke(); }
  g.fillStyle = '#e9b04a'; g.beginPath(); g.arc(c, c, .215 * k, 0, TAU); g.fill();
  for (let i = 0; i < 3; i++) { const a = i / 3 * TAU - Math.PI / 2, x = c + Math.cos(a) * .105 * k, y = c + Math.sin(a) * .105 * k; g.beginPath(); g.arc(x, y, .1 * k, 0, TAU); g.fillStyle = cols[(i * 2 + 1) % 6]; g.fill(); g.stroke(); }
  g.beginPath(); g.arc(c, c, .04 * k, 0, TAU); g.fillStyle = '#fff1c4'; g.fill();
  const gl = g.createRadialGradient(c, c, 0, c, c, k); gl.addColorStop(0, 'rgba(255,245,210,.55)'); gl.addColorStop(1, 'rgba(255,200,120,0)'); g.fillStyle = gl; g.fillRect(0, 0, W, W);
});

/* ---- decals ---- */
export const blobTex = canvasTex(128, 128, g => { const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(0,0,0,.9)'); gr.addColorStop(.5, 'rgba(0,0,0,.45)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); }, { srgb: false });
