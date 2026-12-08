import * as THREE from 'three';
import { srgb, hdr, lin, GLSL_SRGB_TO_LINEAR, GLSL_OUTPUT } from '../materials.js';
import { TAU, clamp, mulberry, canvasTex, spriteTex } from '../util.js';
import { followers } from '../sky.js';
import { boxAt, cylAt, rod, at, mergeParts, blobShadow, GLSL_NOISE3, SKY_VS } from './arcaneKit.js';

/* 6 Neon Rooftop: a rainy Hong Kong night seen from a roof. Layers: wet roof with props, near neighbours carrying
   signs, a haze-faded skyline, and a landmark tower in an open gap straight ahead of spawn. */
const ROOF = 10.5; /* half size of the roof slab */
const FACADE_X = 27.2, FACADE_Y = 28.8; /* metres covered by one facade texture tile (8 x 8 windows) */

/* Facade: dark glass panes with piers (albedo) and a separate map holding only the few lit windows (emissive). */
function facadeTextures() {
  const draw = lit => (g, w, h) => {
    const r = mulberry(21), n = 8, cw = w / n, ch = h / n;
    g.fillStyle = lit ? '#000' : '#181c2c'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < n; y++) {
      const rowLit = r() < .07; /* an occasional fully lit floor */
      for (let x = 0; x < n; x++) {
        const on = rowLit || r() < .13, px = x * cw + cw * .16, py = y * ch + ch * .16, ww = cw * .68, hh = ch * .62;
        if (lit) { if (on) { g.fillStyle = ['#ffc880', '#ffd9a0', '#9fd8ff', '#ff9ad0', '#ffffff'][Math.floor(r() * 5)]; g.globalAlpha = .55 + r() * .45; g.fillRect(px, py, ww, hh); g.globalAlpha = 1; } }
        else { g.fillStyle = r() < .5 ? '#0b1020' : '#10162a'; g.fillRect(px, py, ww, hh); g.fillStyle = 'rgba(120,140,200,.12)'; g.fillRect(px, py, ww, hh * .3); }
      }
    }
  };
  return [canvasTex(512, 512, draw(false)), canvasTex(512, 512, draw(true))];
}

/* Box with facade UVs in world units, so windows keep one size on every tower; top faces sample a blank spot. */
function facadeBox(w, h, d, x, y, z, rng) {
  const geo = new THREE.BoxGeometry(w, h, d), uv = geo.attributes.uv, ou = rng(), ov = rng();
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) {
    const i = f * 4 + k, u = uv.getX(i), v = uv.getY(i);
    if (f === 2 || f === 3) uv.setXY(i, .004, .004);
    else uv.setXY(i, u * (f < 2 ? d : w) / FACADE_X + ou, v * h / FACADE_Y + ov);
  }
  return geo.translate(x, y, z);
}

/* A stepped tower: a body, 1-2 setbacks, a crown and sometimes a spire. Returns {walls, trim, neon} parts. */
function tower(rng, x, z, w, d, bottom, top, out, neonCols) {
  const tiers = 1 + Math.floor(rng() * 3);
  let y0 = bottom, tw = w, td = d, hLeft = top - bottom;
  for (let t = 0; t < tiers; t++) {
    const h = t === tiers - 1 ? hLeft : hLeft * (.45 + rng() * .25);
    out.walls.push({ g: facadeBox(tw, h, td, x, y0 + h / 2, z, rng), c: [1.4, 1.5, 1.7] });
    out.trim.push({ g: boxAt(tw + .5, .5, td + .5, x, y0 + h, z), c: 0x2a2f44 }); /* roof lip */
    if (rng() < .45) out.neon.push({ g: boxAt(tw + .15, .35, td + .15, x, y0 + h - .6, z), c: neonCols[Math.floor(rng() * neonCols.length)] });
    y0 += h; hLeft -= h; tw *= .68; td *= .68;
  }
  const r = rng(); /* crown */
  if (r < .5) { out.trim.push({ g: boxAt(tw, 3 + rng() * 5, td, x, y0 + 2, z), c: 0x1c2034 }); y0 += 5; }
  if (r > .35) { const hh = 8 + rng() * 26; out.trim.push({ g: rod([x, y0, z], [x, y0 + hh, z], .22 + rng() * .15), c: 0x3a3f58 }); out.beacons.push(x, y0 + hh, z); }
}

/* Neon sign canvas: dark panel, glowing tubes. kind picks the layout. */
function signTexture(kind) {
  return canvasTex(kind === 'blade' ? 256 : 512, kind === 'blade' ? 640 : 256, (g, w, h) => {
    g.fillStyle = '#0a0612'; g.fillRect(0, 0, w, h);
    const glow = (txt, x, y, px, col) => { g.font = `bold ${px}px "PingFang SC","Heiti SC","Microsoft YaHei",Arial,sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.shadowColor = col; g.shadowBlur = 22; g.fillStyle = col; g.fillText(txt, x, y); g.shadowBlur = 6; g.fillStyle = '#fff'; g.globalAlpha = .75; g.fillText(txt, x, y); g.globalAlpha = 1; g.shadowBlur = 0; };
    const frame = col => { g.strokeStyle = col; g.lineWidth = 8; g.shadowColor = col; g.shadowBlur = 18; g.strokeRect(14, 14, w - 28, h - 28); g.shadowBlur = 0; };
    if (kind === 'blade') { frame('#ff3fa0'); glow('酒', w / 2, 150, 150, '#ff5fb0'); glow('BAR', w / 2, 300, 80, '#5ff0ff'); glow('24H', w / 2, 400, 64, '#ffd060'); glow('▼', w / 2, 520, 90, '#ff5fb0'); }
    else if (kind === 'hotel') { frame('#5ff0ff'); glow('HOTEL', w / 2, 90, 100, '#5ff0ff'); glow('旅館', w / 2, 190, 90, '#ffd060'); }
    else if (kind === 'noodle') { frame('#ffb040'); glow('麵', 110, h / 2, 170, '#ffb040'); glow('NOODLES', 340, 100, 56, '#ff6070'); glow('粉麵', 340, 175, 70, '#ffe0a0'); }
    else { /* big LED billboard: gradient + bars, reads as an animated ad */
      const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#ff2f9a'); gr.addColorStop(.5, '#7a3cff'); gr.addColorStop(1, '#20d8ff'); g.fillStyle = gr; g.fillRect(10, 10, w - 20, h - 20);
      g.fillStyle = 'rgba(0,0,0,.35)'; for (let i = 0; i < 9; i++) g.fillRect(30 + i * 52, h - 40 - (i * 37 % 120), 34, 120);
      glow('SKYLINE', w / 2, 90, 110, '#ffffff'); glow('夜市 NIGHT MARKET', w / 2, 190, 40, '#fff0c0');
    }
  });
}

/* Wet roof: concrete pavers, safety line, helipad; the same puddle blobs go to a roughness map (glossy) and a mask. */
function roofTextures() {
  const r = mulberry(55), blobs = [];
  for (let c = 0; c < 14; c++) { const cx = r() * 1024, cy = r() * 1024; for (let k = 0; k < 4; k++) blobs.push([cx + (r() - .5) * 120, cy + (r() - .5) * 120, 30 + r() * 80, 18 + r() * 40, r() * 3]); }
  const puddles = (g, col) => { g.fillStyle = col; blobs.forEach(b => { g.beginPath(); g.ellipse(b[0], b[1], b[2], b[3], b[4], 0, TAU); g.fill(); }); };
  const map = canvasTex(1024, 1024, (g, w) => {
    g.fillStyle = '#323744'; g.fillRect(0, 0, w, w);
    for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${r() < .5 ? '255,255,255' : '0,0,0'},${r() * .06})`; g.fillRect(r() * w, r() * w, 2, 2); }
    g.strokeStyle = '#1c1f29'; g.lineWidth = 3; for (let i = 0; i <= 14; i++) { g.beginPath(); g.moveTo(i * w / 14, 0); g.lineTo(i * w / 14, w); g.moveTo(0, i * w / 14); g.lineTo(w, i * w / 14); g.stroke(); }
    g.strokeStyle = '#d8b040'; g.lineWidth = 10; g.strokeRect(40, 40, w - 80, w - 80); /* safety line */
    g.strokeStyle = '#c8c8d0'; g.lineWidth = 12; g.beginPath(); g.arc(w / 2, w / 2, 220, 0, TAU); g.stroke(); /* helipad */
    g.fillStyle = '#c8c8d0'; g.fillRect(w / 2 - 70, w / 2 - 90, 24, 180); g.fillRect(w / 2 + 46, w / 2 - 90, 24, 180); g.fillRect(w / 2 - 70, w / 2 - 12, 140, 24);
    puddles(g, 'rgba(60,70,120,.45)');
  });
  const rough = canvasTex(1024, 1024, (g, w) => { g.fillStyle = '#c0c0c0'; g.fillRect(0, 0, w, w); puddles(g, '#262626'); }, { srgb: false });
  const mask = canvasTex(256, 256, (g, w) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, w); g.scale(.25, .25); puddles(g, '#fff'); }, { srgb: false });
  return { map, rough, mask };
}

const RIPPLE_FS = [GLSL_SRGB_TO_LINEAR, 'varying vec2 vUv;uniform float uTime;uniform sampler2D uMask;',
  'float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}',
  'void main(){vec2 p=vUv*ROOF2/1.1,id=floor(p),f=fract(p)-.5;float ph=fract(uTime*.55+h(id));',
  'vec2 c=(vec2(h(id+3.1),h(id+7.7))-.5)*.4;float ring=smoothstep(.07,0.,abs(length(f-c)*1.1-ph*.5))*(1.-ph);',
  'gl_FragColor=vec4(srgbToLinear(vec3(.55,.7,1.)*ring*texture2D(uMask,vUv).r*.6),1.);' + GLSL_OUTPUT + '}'].join('\n').replace('ROOF2', (ROOF * 2).toFixed(1));

/* Streaked rain: line segments falling in a vertex shader (no per-frame CPU work). */
function rainLines(n, r) {
  const base = new Float32Array(n * 6), end = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { const x = (r() - .5) * 60, y = r() * 36, z = (r() - .5) * 60; for (let k = 0; k < 2; k++) { base.set([x, y, z], i * 6 + k * 3); end[i * 2 + k] = k; } }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(base, 3)); geo.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
  const uni = { uTime: { value: 0 } };
  const mat = new THREE.ShaderMaterial({ uniforms: uni, transparent: true, depthWrite: false,
    vertexShader: 'attribute float aEnd;uniform float uTime;varying float vA;void main(){vec3 p=position;p.y=mod(p.y-uTime*26.,36.)-2.;p.x+=p.y*.06;p+=aEnd*vec3(.04,.75,0.);'
      + 'vec4 mv=modelViewMatrix*vec4(p,1.);vA=.32*(1.-smoothstep(8.,40.,length(mv.xyz)));gl_Position=projectionMatrix*mv;}',
    fragmentShader: GLSL_SRGB_TO_LINEAR + 'varying float vA;void main(){gl_FragColor=vec4(srgbToLinear(vec3(.7,.8,1.)),vA);' + GLSL_OUTPUT + '}' });
  const m = new THREE.LineSegments(geo, mat); m.frustumCulled = false; return { mesh: m, uni };
}

export default function build() {
  const g = new THREE.Group(), r = mulberry(107);
  const NEON = [[3.2, .4, 1.6], [.3, 2.6, 3.2], [3.4, 1.8, .3], [2.6, .4, 3.2]]; /* emissive linear colours (>1 blooms) */

  /* sky: low overcast lit orange/magenta from the city below, darker above, seamless 3D noise */
  const skyU = { uTime: { value: 0 } };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(520, 40, 28), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU, vertexShader: SKY_VS,
    fragmentShader: [GLSL_SRGB_TO_LINEAR, 'varying vec3 vD;uniform float uTime;', GLSL_NOISE3,
      'void main(){vec3 d=normalize(vD);float up=max(d.y,0.);',
      'float cl=fbm3(vec3(d.xz/(up+.35)*1.6,uTime*.02));float cl2=fbm3(vec3(d.xz/(up+.3)*3.4+5.,uTime*.03));',
      'vec3 glow=mix(vec3(.85,.2,.55),vec3(.95,.5,.3),cl2);vec3 top=vec3(.03,.02,.09);',
      'vec3 c=mix(glow*(.35+.9*cl),top,smoothstep(.0,.55,up));c=mix(c,vec3(.2,.07,.28),smoothstep(.02,0.,d.y));',
      'c+=vec3(.5,.18,.4)*pow(max(1.-up*2.5,0.),3.)*.5;',
      'gl_FragColor=vec4(srgbToLinear(c),1.);' + GLSL_OUTPUT + '}'].join('\n') }));
  sky.renderOrder = -10; sky.frustumCulled = false; followers.push(sky); g.add(sky);

  /* skyline */
  const [facade, glow] = facadeTextures();
  const wallMat = new THREE.MeshStandardMaterial({ map: facade, emissiveMap: glow, emissive: srgb(0xffffff), emissiveIntensity: 2.4, vertexColors: true, roughness: .5, metalness: .35 });
  const trimMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .7, metalness: .4 });
  const neonMat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: true });
  const city = { walls: [], trim: [], neon: [], beacons: [] };
  const near = [[-36, -4, 22, 22, 22], [38, -8, 24, 24, 34], [0, 36, 34, 22, 40], [-34, -46, 20, 20, 48], [34, -54, 22, 22, 30], [-30, 30, 20, 20, 16], [32, 28, 18, 18, 26]];
  near.forEach(a => tower(r, a[0], a[1], a[2], a[3], -90, a[4], city, NEON));
  for (let i = 0; i < 150; i++) {
    const a = r() * TAU, d = 62 + Math.pow(r(), .75) * 240;
    const x = Math.cos(a) * d, z = -Math.sin(a) * d; /* a = PI/2 points straight down -z */
    if (z < -20 && Math.abs(x) < 38 + (-z) * .12 && d < 230) continue; /* keep the vista corridor open for the landmark */
    const top = -20 + r() * (24 + d * .3);
    tower(r, x, z, 10 + r() * 16, 10 + r() * 14, -90, top, city, NEON);
  }
  /* landmark: a pearl-style broadcast tower in the gap, lit by its own neon */
  const LX = -14, LZ = -140;
  city.trim.push({ g: cylAt(3.2, 4.5, 130, LX, -25, LZ, 14), c: 0x252a40 });
  [[40, 9], [88, 6]].forEach(s => city.neon.push({ g: at(new THREE.SphereGeometry(s[1], 24, 16), LX, s[0] - 25, LZ), c: s[0] < 60 ? NEON[0] : NEON[1] }));
  for (let k = 0; k < 3; k++) { const a = k / 3 * TAU; city.trim.push({ g: rod([LX + Math.cos(a) * 16, -90, LZ + Math.sin(a) * 16], [LX + Math.cos(a) * 3, 8, LZ + Math.sin(a) * 3], .9, 8), c: 0x252a40 }); }
  city.trim.push({ g: rod([LX, 105, LZ], [LX, 150, LZ], .35), c: 0x4a4f68 }); city.beacons.push(LX, 150, LZ);
  city.neon.push({ g: at(new THREE.TorusGeometry(10.5, .35, 6, 36), LX, 15, LZ, Math.PI / 2), c: NEON[2] }); /* base ring */

  g.add(new THREE.Mesh(mergeParts(city.walls), wallMat), new THREE.Mesh(mergeParts(city.trim), trimMat), new THREE.Mesh(mergeParts(city.neon), neonMat));
  const bc = new Float32Array(city.beacons), bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(bc, 3));
  const beacons = new THREE.Points(bg, new THREE.PointsMaterial({ color: hdr(0xff2020, 2), size: 3.2, map: spriteTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); beacons.frustumCulled = false; g.add(beacons);

  /* signs hung on the near neighbours (all face the roof); one merged mesh per texture */
  const signs = { blade: [[-24.4, 8, 4, 2.6, 7.2, 1], [-24.4, 12, -9, 2.6, 7.2, 1], [25.4, 14, 3, 2.6, 7.2, -1], [25.4, 9, -12, 2.6, 7.2, -1]], hotel: [[-24.6, 14, -2, 7, 3.5, 1], [0, 20, 24.4, 8, 4, 0]], noodle: [[25.4, 21, -6, 8, 4, -1], [-9, 10, 24.4, 7, 3.5, 0]], led: [[6, 28, 24.2, 15, 7.5, 0], [-5.5, 6.2, -9.4, 6.4, 3.2, 2]] };
  const flick = [];
  Object.entries(signs).forEach(([kind, list]) => {
    const mat = new THREE.MeshBasicMaterial({ map: signTexture(kind), color: srgb(0xffffff).multiplyScalar(1.5) }); flick.push(mat);
    list.forEach(s => { const m = new THREE.Mesh(new THREE.PlaneGeometry(s[3], s[4]), mat);
      m.position.set(s[0], s[1], s[2]); m.rotation.y = s[5] === 1 ? Math.PI / 2 : s[5] === -1 ? -Math.PI / 2 : s[5] === 2 ? 0 : Math.PI; g.add(m); });
  });

  /* roof: wet floor + parapet + props */
  const rt = roofTextures();
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(ROOF * 2, ROOF * 2), new THREE.MeshStandardMaterial({ map: rt.map, roughnessMap: rt.rough, roughness: 1, metalness: .15 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; g.add(floor);
  g.add(new THREE.Mesh(at(new THREE.BoxGeometry(ROOF * 2, 90, ROOF * 2), 0, -45.05, 0), new THREE.MeshStandardMaterial({ color: srgb(0x14172a), roughness: .8 })));
  const ripple = new THREE.Mesh(new THREE.PlaneGeometry(ROOF * 2, ROOF * 2), new THREE.ShaderMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, uniforms: { uTime: { value: 0 }, uMask: { value: rt.mask } },
    vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: RIPPLE_FS }));
  ripple.rotation.x = -Math.PI / 2; ripple.position.y = .01; g.add(ripple);

  const P = [], N = []; /* props (lit, shadow casting) and emissive bits */
  const CONC = 0x4a4d5c, STEEL = 0x586070, DARK = 0x20232e, RUST = 0x6a4a3a, WOOD = 0x6b4630;
  const bar = (a, b, c, r_ = .03) => P.push({ g: rod(a, b, r_), c });
  /* parapet with a coping stone, railing on three sides */
  [[0, -ROOF, ROOF * 2 + .6, .5], [0, ROOF, ROOF * 2 + .6, .5], [-ROOF, 0, .5, ROOF * 2], [ROOF, 0, .5, ROOF * 2]].forEach(a => {
    P.push({ g: boxAt(a[2], .9, a[3], a[0], .45, a[1]), c: CONC }, { g: boxAt(a[2] + (a[2] > 1 ? .05 : .2), .12, a[3] + (a[3] > 1 ? .05 : .2), a[0], .96, a[1]), c: 0x6a6d7c });
  });
  const railSide = (x0, z0, x1, z1) => { const n = Math.round(Math.hypot(x1 - x0, z1 - z0) / 1.3);
    for (let i = 0; i <= n; i++) { const t = i / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t; P.push({ g: cylAt(.03, .03, 1.1, x, 1.5, z, 5), c: STEEL }); }
    bar([x0, 2.0, z0], [x1, 2.0, z1], STEEL); bar([x0, 1.65, z0], [x1, 1.65, z1], STEEL); };
  const e = ROOF - .12; railSide(-e, -e, e, -e); railSide(-e, -e, -e, e); railSide(e, -e, e, e);
  /* water tower: braced steel legs, hooped wooden tank, conical lid, ladder, drop pipe */
  const WX = -6.8, WZ = -6.2, lg = 1.05;
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => P.push({ g: rod([WX + a * lg, 0, WZ + b * lg], [WX + a * lg * .92, 3.4, WZ + b * lg * .92], .07, 6), c: STEEL }));
  for (const y of [.5, 1.7, 2.8]) [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]].forEach(q => bar([WX + q[0] * lg, y, WZ + q[1] * lg], [WX + q[2] * lg, y, WZ + q[3] * lg], STEEL, .035));
  [[-1, -1, 1, -1], [1, -1, 1, 1]].forEach(q => { bar([WX + q[0] * lg, .5, WZ + q[1] * lg], [WX + q[2] * lg, 2.8, WZ + q[3] * lg], STEEL, .03); bar([WX + q[0] * lg, 2.8, WZ + q[1] * lg * 1], [WX + q[2] * lg, .5, WZ + q[3] * lg], STEEL, .03); });
  P.push({ g: cylAt(1.3, 1.3, 2.3, WX, 4.6, WZ, 20), c: WOOD }, { g: cylAt(0, 1.45, .9, WX, 6.2, WZ, 20), c: 0x3a2a22 });
  for (const y of [3.7, 4.6, 5.5]) P.push({ g: cylAt(1.36, 1.36, .09, WX, y, WZ, 20), c: DARK });
  bar([WX + lg + .15, 0, WZ + .3], [WX + lg + .15, 5.4, WZ + .3], STEEL, .035); bar([WX + lg + .15, 0, WZ - .3], [WX + lg + .15, 5.4, WZ - .3], STEEL, .035);
  for (let y = .3; y < 5.4; y += .4) bar([WX + lg + .15, y, WZ - .3], [WX + lg + .15, y, WZ + .3], STEEL, .02);
  bar([WX, 3.4, WZ + 1.1], [WX, .1, WZ + 1.7], DARK, .08); bar([WX, .1, WZ + 1.7], [WX + 2.2, .1, WZ + 1.7], DARK, .08);
  /* stair bulkhead on the left with a lit door and lamp */
  P.push({ g: boxAt(2.8, 3.6, 3.4, -9.3, 1.8, 2.4), c: 0x3a3d4c }, { g: boxAt(3, .25, 3.6, -9.3, 3.7, 2.4), c: 0x2a2c38 }, { g: boxAt(.1, 2.2, 1.1, -7.88, 1.1, 2.4), c: 0x5a2a2a }, { g: boxAt(.15, .1, .5, -7.8, 2.6, 2.4), c: DARK });
  N.push({ g: boxAt(.05, .35, .35, -7.78, 2.3, 3.4 + .1), c: [2.6, 2.2, 1.2] }, { g: boxAt(.1, .1, .5, -7.75, 2.5, 2.4), c: [3, 2.4, 1.2] });
  /* AC condensers: body, louvres, fan well, plus conduits to the wall */
  const fans = [];
  [-2.2, -4.8, -7.4].forEach((z, i) => {
    const x = 6.3; P.push({ g: boxAt(1.7, 1.25, 2, x, .625, z), c: i % 2 ? 0x8a8d98 : 0x9a9ca4 }, { g: boxAt(1.8, .08, 2.1, x, 1.27, z), c: DARK }, { g: boxAt(1.8, .12, 2.1, x, .06, z), c: DARK });
    for (let k = 0; k < 6; k++) P.push({ g: boxAt(.04, .08, 1.6, x - .87, .3 + k * .14, z), c: DARK });
    P.push({ g: at(new THREE.TorusGeometry(.5, .05, 6, 18), x, 1.31, z, Math.PI / 2), c: DARK });
    bar([x + .85, .5, z], [8.6, .5, z], DARK, .07);
    const blades = new THREE.Mesh(mergeParts([0, 1, 2, 3, 4].map(k => ({ g: at(new THREE.BoxGeometry(.5, .015, .12), Math.cos(k / 5 * TAU) * .25, 0, Math.sin(k / 5 * TAU) * .25, 0, -k / 5 * TAU, .0), c: 0x2a2c34 }))), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .6, metalness: .3 }));
    blades.position.set(x, 1.3, z); g.add(blades); fans.push(blades);
  });
  bar([8.6, .5, -7.4], [8.6, .5, -2.2], DARK, .07); bar([8.6, .5, -2.2], [8.6, 2.8, -2.2], DARK, .07);
  /* antenna mast + guy cables, pole for string lights, vent stacks */
  P.push({ g: rod([8.2, 0, -8.6], [8.2, 10, -8.6], .08), c: STEEL }, { g: boxAt(1.6, .06, .06, 8.2, 8, -8.6), c: STEEL }, { g: boxAt(1.2, .06, .06, 8.2, 6.5, -8.6), c: STEEL });
  bar([8.2, 10, -8.6], [6.2, 0, -7.6], DARK, .015); bar([8.2, 10, -8.6], [9.6, 0, -9.6], DARK, .015);
  P.push({ g: rod([8.7, 0, 3.5], [8.7, 3.9, 3.5], .07), c: STEEL }, { g: cylAt(.35, .35, 1.4, 4, .7, -8.8, 10), c: RUST }, { g: cylAt(.5, .3, .25, 4, 1.5, -8.8, 10), c: DARK }, { g: cylAt(.3, .3, 1.8, 2.8, .9, -9, 10), c: RUST }, { g: cylAt(.45, .28, .25, 2.8, 1.9, -9, 10), c: DARK });
  /* cables sagging between supports (catenary-ish) */
  const sag = (a, b, depth, rad, col) => { const pts = []; for (let i = 0; i <= 10; i++) { const t = i / 10; pts.push(new THREE.Vector3(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - Math.sin(t * Math.PI) * depth, a[2] + (b[2] - a[2]) * t)); }
    P.push({ g: new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, rad, 4), c: col }); return pts; };
  sag([WX, 6.0, WZ], [8.2, 9.6, -8.6], 1.2, .02, DARK); sag([-7.8, 3.6, 2.4], [8.7, 3.85, 3.5], .9, .015, DARK);
  /* warm string lights across the roof: bulbs are small emissive spheres, so they bloom */
  const lights = sag([-7.8, 3.5, 3.4], [8.7, 3.7, 3.5], .8, .012, DARK); const bulbs = [];
  for (let i = 1; i < 10; i++) bulbs.push({ g: at(new THREE.SphereGeometry(.06, 8, 6), lights[i].x, lights[i].y - .1, lights[i].z), c: [2, 1.5, .8] });
  const l2 = sag([-7.8, 3.2, -1.6], [8.7, 3.4, -1.5], .8, .012, DARK); for (let i = 1; i < 10; i++) bulbs.push({ g: at(new THREE.SphereGeometry(.06, 8, 6), l2[i].x, l2[i].y - .1, l2[i].z), c: i % 3 ? [2, 1.5, .8] : [3.2, .8, 1.6] });
  N.push(...bulbs);
  /* neon tube on the parapet, pink left, cyan right */
  N.push({ g: boxAt(.08, .08, ROOF * 2 - 1, -ROOF + .3, 1.04, 0), c: NEON[0] }, { g: boxAt(.08, .08, ROOF * 2 - 1, ROOF - .3, 1.04, 0), c: NEON[1] });
  /* LED billboard scaffold (the sign plane is added above at z=-9.4) */
  [[-8.5, 0], [-2.5, 0]].forEach(p => P.push({ g: rod([p[0], 0, -9.9], [p[0], 4, -9.9], .09), c: STEEL }));
  P.push({ g: boxAt(6.8, .15, .2, -5.5, 4.85, -9.9), c: STEEL }, { g: boxAt(6.8, .15, .2, -5.5, 1.5, -9.9), c: STEEL });
  const props = new THREE.Mesh(mergeParts(P), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .55, metalness: .55 })); props.castShadow = props.receiveShadow = true; g.add(props);
  g.add(new THREE.Mesh(mergeParts(N), new THREE.MeshBasicMaterial({ vertexColors: true })));
  /* contact shadows + neon spill on the wet floor (additive smears stretched toward the viewer) */
  [[WX, WZ, 2, 2], [6.3, -2.2, 1.3, 1.5], [6.3, -4.8, 1.3, 1.5], [6.3, -7.4, 1.3, 1.5], [-9.3, 2.4, 1.8, 2.2]].forEach(b => g.add(blobShadow(b[0], b[1], b[2], b[3], .55)));
  [[-5.5, -6.5, 0xff3fa0, 3, 6], [3, -3, 0x30d8ff, 2.4, 6], [-2, 5, 0xffb060, 2.2, 5]].forEach(s => { const m = new THREE.Mesh(new THREE.PlaneGeometry(s[3], s[4]), new THREE.MeshBasicMaterial({ map: spriteTex, color: srgb(s[2]).multiplyScalar(.55), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.set(s[0], .02, s[1]); g.add(m); });

  /* traffic far below, in the canyons */
  const NT = 90, tp = new Float32Array(NT * 3), tc = new Float32Array(NT * 3), ts = [];
  for (let i = 0; i < NT; i++) { ts.push({ x: (r() - .5) * 420, y: -70 + r() * 24, z: -70 - Math.floor(r() * 5) * 40, v: (6 + r() * 12) * (r() < .5 ? -1 : 1) }); const c = r() < .5 ? [1, .8, .5] : [1, .25, .25]; tc.set(c.map(lin), i * 3); }
  const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.BufferAttribute(tp, 3)); tg.setAttribute('color', new THREE.BufferAttribute(tc, 3));
  const traffic = new THREE.Points(tg, new THREE.PointsMaterial({ size: 1.2, map: spriteTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); traffic.frustumCulled = false; g.add(traffic);

  g.add(new THREE.HemisphereLight(srgb(0x7a6ad8), srgb(0x2a1038), .6));
  const sun = new THREE.DirectionalLight(srgb(0x9fb0ff), .7); sun.position.set(-16, 26, -30); g.add(sun);
  const pk = new THREE.PointLight(srgb(0xff3fa0), 2.4, 22, 1.4); pk.position.set(-5.5, 3.6, -7); g.add(pk);
  const cy = new THREE.PointLight(srgb(0x30d8ff), 2.4, 22, 1.4); cy.position.set(7, 3, 0); g.add(cy);
  const warm = new THREE.PointLight(srgb(0xffb060), 2, 14, 1.5); warm.position.set(-7, 2.6, 2.4); g.add(warm);
  const rain = rainLines(3200, r); rain.mesh.position.set(0, 0, 0); g.add(rain.mesh);

  const colliders = [{ x: WX, z: WZ, r: 1.7 }, { x: 6.3, z: -2.2, r: 1.2 }, { x: 6.3, z: -4.8, r: 1.2 }, { x: 6.3, z: -7.4, r: 1.2 }, { x: 8.2, z: -8.6, r: .4 }, { x: 8.7, z: 3.5, r: .3 }];
  return { group: g, fog: { color: 0x3a1650, density: .0055 }, bg: 0x3a1650, spawn: { x: 0, z: 2, yaw: 0 }, gateZ: 7.8, colliders, sun, shadowRadius: 15, envIntensity: .5,
    look: { exposure: 1.1, bloom: { strength: .55, radius: .7, threshold: .85 } },
    clamp: p => { p.x = clamp(p.x, -8.3, 8.3); p.z = clamp(p.z, -8.3, 8.3); },
    update: (t, dt) => {
      skyU.uTime.value = t; rain.uni.uTime.value = t; ripple.material.uniforms.uTime.value = t;
      fans.forEach((f, i) => { f.rotation.y += dt * (9 + i); });
      pk.intensity = 2.4 + .4 * Math.sin(t * 3.2); cy.intensity = 2.4 + .4 * Math.sin(t * 2.7 + 1);
      flick[1].color.setScalar(1.5 * (Math.sin(t * 23) > .96 || Math.sin(t * 1.7) > .995 ? .45 : 1)); /* a tired hotel sign */
      beacons.material.opacity = Math.sin(t * 2.6) > 0 ? 1 : .15;
      for (let i = 0; i < NT; i++) { const o = ts[i]; o.x += o.v * dt; if (o.x > 210) o.x = -210; if (o.x < -210) o.x = 210; tp[i * 3] = o.x; tp[i * 3 + 1] = o.y; tp[i * 3 + 2] = o.z; }
      tg.attributes.position.needsUpdate = true;
    } };
}
