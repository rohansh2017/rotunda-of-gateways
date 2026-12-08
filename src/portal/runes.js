import { TAU, mulberry, canvasTex } from '../util.js';

/* Three thin, finely drawn rune layers for the floor circle. They turn at different speeds and directions so the
   circle feels like machinery, not a sticker. White on black masks (data textures), tinted by the gate's accent. */
const glyphs = (g, c, r0, r1, n, seed) => {
  const rnd = mulberry(seed);
  for (let i = 0; i < n; i++) {
    const a = (i + .5) / n * TAU, rm = (r0 + r1) / 2, s = (r1 - r0) * .38;
    g.save(); g.translate(c + Math.cos(a) * rm, c + Math.sin(a) * rm); g.rotate(a + Math.PI / 2); g.beginPath();
    const k = 3 + Math.floor(rnd() * 3);
    for (let j = 0; j < k; j++) { const x = (rnd() - .5) * s * 1.2, y = (rnd() - .5) * s * 2; j ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.stroke(); if (rnd() < .4) { g.beginPath(); g.arc((rnd() - .5) * s, (rnd() - .5) * s, s * .22, 0, TAU); g.stroke(); } g.restore();
  }
};
const ring = (g, c, r, lw) => { g.lineWidth = lw; g.beginPath(); g.arc(c, c, r, 0, TAU); g.stroke(); };
const ticks = (g, c, r0, r1, n, lw) => { g.lineWidth = lw; for (let i = 0; i < n; i++) { const a = i / n * TAU; g.beginPath(); g.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0); g.lineTo(c + Math.cos(a) * r1, c + Math.sin(a) * r1); g.stroke(); } };
const poly = (g, c, r, n, rot) => { g.beginPath(); for (let i = 0; i <= n; i++) { const a = rot + i / n * TAU; i ? g.lineTo(c + Math.cos(a) * r, c + Math.sin(a) * r) : g.moveTo(c + Math.cos(a) * r, c + Math.sin(a) * r); } g.stroke(); };
const layer = draw => canvasTex(1024, 1024, (g, w) => { g.strokeStyle = '#fff'; g.lineCap = g.lineJoin = 'round'; draw(g, w / 2); }, { srgb: false });

export const runeLayers = () => [
  { speed: .12, tex: layer((g, c) => { ring(g, c, c * .98, 2.5); ring(g, c, c * .93, 1); ring(g, c, c * .78, 1.5); ticks(g, c, c * .93, c * .98, 180, 1); glyphs(g, c, c * .79, c * .92, 64, 3); }) },
  { speed: -.2, tex: layer((g, c) => { ring(g, c, c * .72, 2); ring(g, c, c * .67, 1); ticks(g, c, c * .67, c * .72, 96, 1);
      for (let i = 0; i < 12; i++) { g.lineWidth = 1.5; g.beginPath(); g.arc(c, c, c * .6, i / 12 * TAU + .05, (i + .7) / 12 * TAU); g.stroke(); }
      glyphs(g, c, c * .5, c * .6, 36, 9); ring(g, c, c * .48, 1.2); }) },
  { speed: .35, tex: layer((g, c) => { g.lineWidth = 1.6; poly(g, c, c * .44, 6, 0); poly(g, c, c * .44, 3, -Math.PI / 2); poly(g, c, c * .44, 3, Math.PI / 2);
      poly(g, c, c * .3, 8, .2); ring(g, c, c * .22, 1.5); ring(g, c, c * .14, 1); ticks(g, c, c * .14, c * .22, 24, 1); }) }
];
