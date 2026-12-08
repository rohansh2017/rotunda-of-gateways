import * as THREE from 'three';
import { srgb, GLSL_SRGB_TO_LINEAR, GLSL_OUTPUT } from '../materials.js';
import { TAU, clamp, lerp, mulberry, fbm, canvasTex } from '../util.js';
import { followers } from '../sky.js';
import { drift } from './common.js';
import { smooth, ridge, part, merge, polarTerrain, pineGeo, instances, blobShadows, sparkles } from './coldKit.js';

/* 0 Snow Peak: a Himalayan pass. Spawn on a stone path that leads to a temple gate; a monumental summit
   rises behind it. Low golden sun (from the left) against blue shade. */
const SUN = new THREE.Vector3(-60, 24, -8).normalize();
const SUMMIT = [30, -330];
const GATE_Z = -14;

/* Terrain: flat inside r<26 (the walkable area), then foothills, ranges and one horn-shaped summit. */
function height(x, z, r) {
  let h = smooth(26, 70, r) * (3 + 9 * fbm(x * .03 + 9, z * .03, 3));
  h += smooth(90, 170, r) * ridge(x * .011, z * .011) * 60;
  h += smooth(190, 300, r) * ridge(x * .0055 + 5, z * .0055) * 110;
  const d = Math.hypot(x - SUMMIT[0], z - SUMMIT[1]);
  return h + 340 * Math.pow(Math.max(0, 1 - d / 230), 1.6) * (.7 + .6 * ridge(x * .02, z * .02, 4));
}
/* rock on steep or windswept ground, snow elsewhere */
function terrainColor(h, ny, x, z) {
  const rockAmt = smooth(.86, .5, ny) * smooth(4, 20, h + 6 * fbm(x * .05, z * .05, 2)) + smooth(.7, .4, ny) * .5;
  const rock = [.3 + .08 * fbm(x * .02, z * .02, 2), .32, .4], snow = [.9, .94, 1];
  return snow.map((s, i) => lerp(s, rock[i], clamp(rockAmt, 0, .92)));
}

function skyDome() {
  const m = new THREE.Mesh(new THREE.SphereGeometry(520, 32, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { uSun: { value: SUN } },
    vertexShader: 'varying vec3 vD;void main(){vD=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: GLSL_SRGB_TO_LINEAR + 'varying vec3 vD;uniform vec3 uSun;void main(){vec3 d=normalize(vD);float e=max(d.y,0.);' +
      'vec3 c=mix(vec3(.82,.88,.96),vec3(.5,.7,.95),smoothstep(0.,.3,e));c=mix(c,vec3(.3,.52,.88),smoothstep(.25,.9,e));' +
      'float s=max(dot(d,uSun),0.);c+=vec3(1.,.6,.28)*pow(s,5.)*.5+vec3(1.,.82,.55)*pow(s,50.)*.5;c=mix(c,vec3(1.,.96,.82),smoothstep(.9993,.9998,s));' +
      'gl_FragColor=vec4(srgbToLinear(min(c,vec3(1.))),1.);' + GLSL_OUTPUT + '}' }));
  m.renderOrder = -10; m.frustumCulled = false; followers.push(m); return m;
}

const snowTex = canvasTex(256, 256, (g, w, h) => {
  const r = mulberry(3); g.fillStyle = '#ececec'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 160; i++) { g.fillStyle = r() < .5 ? 'rgba(255,255,255,.35)' : 'rgba(150,170,200,.18)'; g.beginPath(); g.ellipse(r() * w, r() * h, 10 + r() * 30, 1 + r() * 2.5, .25, 0, TAU); g.fill(); }
}, { repeat: [1, 1] });

/* stone slabs along a gently winding path from the spawn to the temple steps */
const pathX = z => 2.4 * Math.sin(z * .22) * smooth(-8, -2, z) * smooth(15, 5, z);
function pathSlabs() {
  const r = mulberry(8), greys = [0x7b8290, 0x6c7482, 0x8a909c, 0xc3cfde], parts = [];
  for (let z = 17; z > -9.5; z -= .8) for (const o of [-.7, .7]) {
    const s = .5 + r() * .25;
    parts.push(part(new THREE.CylinderGeometry(1, 1.05, .16, 8), greys[r() < .3 ? 3 : (r() * 3) | 0], [pathX(z) + o + (r() - .5) * .25, .06, z + (r() - .5) * .25], [0, r() * TAU, 0], [s * (1 + r() * .3), 1, s]));
  }
  return merge(parts);
}

/* a lumpy boulder or drift; snow settles on the faces that look up */
function lump(seed, pos, s, sy, rock) {
  const g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const k = .7 + .6 * fbm(p.getX(i) * 1.7 + seed, p.getZ(i) * 1.7 + p.getY(i) * 1.3, 3); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k); }
  g.computeVertexNormals();
  const q = part(g, 0xffffff, pos, [0, seed, 0], [s, sy, s]), c = q.attributes.color, n = q.attributes.normal;
  for (let i = 0; i < c.count; i++) { const m = rock ? srgb(0x646c7c).lerp(srgb(0xeaf2fb), smooth(.3, .75, n.getY(i))) : srgb(0xe8f0fa); c.setXYZ(i, m.r, m.g, m.b); }
  return q;
}

/* Square pyramid roof with a concave profile and up-turned corners (a 4-sided lathe) */
function roof(R, y0, sx, sz, hex) {
  const pts = [[R, y0 + .5], [R * .93, y0], [R * .7, y0 + .35], [R * .4, y0 + 1.0], [R * .15, y0 + 1.9], [.02, y0 + 2.4]].map(p => new THREE.Vector2(...p));
  const g = new THREE.LatheGeometry(pts, 4).toNonIndexed(); g.rotateY(Math.PI / 4); g.computeVertexNormals();
  return part(g, hex, [0, 0, 0], [0, 0, 0], [sx, 1, sz]);
}
const cyl = (a, b, h, n = 12) => new THREE.CylinderGeometry(a, b, h, n), box = (x, y, z) => new THREE.BoxGeometry(x, y, z);

/* the gate: a stone platform, red columns with brass capitals, a lit doorway and two curved roofs */
function templeParts() {
  const solid = [], glow = [];
  const P = (g, hex, pos, rot, sc) => solid.push(part(g, hex, pos, rot, sc));
  P(box(13, .6, 7), 0x858b98, [0, .3, 0]); P(box(7.5, .3, 1.1), 0x969ca8, [0, .15, 4.05]); P(box(14, .12, 7.6), 0x6e7482, [0, .06, 0]);
  for (const x of [-4.5, -1.5, 1.5, 4.5]) for (const z of [2.2, -2.2]) {
    P(cyl(.55, .6, .4), 0x70778a, [x, .8, z]); P(cyl(.34, .38, 4.9), 0xa5301d, [x, 3.45, z]); P(box(.95, .3, .95), 0xc9a24a, [x, 6.0, z]);
  }
  P(box(11, .45, .6), 0x8e2618, [0, 6.35, 2.2]); P(box(11, .45, .6), 0x8e2618, [0, 6.35, -2.2]);
  P(box(.6, .45, 4.8), 0x8e2618, [-4.5, 6.35, 0]); P(box(.6, .45, 4.8), 0x8e2618, [4.5, 6.35, 0]);
  P(box(11, 5, .4), 0x2b1c16, [0, 3.2, -2.7]); P(box(2.8, .35, .5), 0xc9a24a, [0, 4.9, -2.4]); P(box(2.6, .5, .16), 0x1a1210, [0, 5.4, -2.3]);
  glow.push(part(box(2.2, 3.6, .08), 0xffa860, [0, 2.4, -2.45]));
  P(box(6.6, 1.6, 4), 0x8e2618, [0, 8.2, 0]);
  solid.push(roof(8.8, 6.5, 1.3, .85, 0x2d4652), roof(5.6, 9.0, 1.2, .9, 0x2d4652));
  P(cyl(.05, .35, 1.6, 8), 0xc9a24a, [0, 12.3, 0]); P(new THREE.SphereGeometry(.28, 10, 8), 0xe0b95a, [0, 13.1, 0]);
  for (const x of [-4.5, -1.5, 1.5, 4.5]) { /* red paper lanterns under the eave */
    glow.push(part(new THREE.SphereGeometry(.4, 10, 8), 0xff5a2a, [x, 5.0, 2.9], 0, [1, 1.2, 1])); P(cyl(.01, .01, 1, 3), 0x222222, [x, 5.9, 2.9]);
  }
  return [merge(solid), merge(glow)];
}
/* a stone toro lantern with a glowing window */
function toro(x, z, solid, glow) {
  const P = (g, hex, y) => solid.push(part(g, hex, [x, y, z]));
  P(cyl(.4, .46, .3, 8), 0x7b8290, .15); P(cyl(.15, .18, .9, 8), 0x8a909c, .75); P(cyl(.4, .3, .15, 8), 0x7b8290, 1.25);
  solid.push(part(box(.62, .5, .62), 0x7b8290, [x, 1.6, z]), part(new THREE.ConeGeometry(.6, .4, 4), 0x6c7482, [x, 2.05, z], [0, Math.PI / 4, 0]));
  glow.push(part(box(.4, .3, .66), 0xffa860, [x, 1.6, z]));
}

const FLAGS = [0x2a6fd6, 0xf2f2f2, 0xd8352b, 0x2f9e5b, 0xf0c230];
export default function build() {
  const g = new THREE.Group(), r = mulberry(41), colliders = [];
  g.add(skyDome());

  const ground = new THREE.Mesh(polarTerrain({ rMax: 500, nT: 360, nR: 96, height, colorFn: terrainColor }),
    new THREE.MeshStandardMaterial({ vertexColors: true, map: snowTex, bumpMap: snowTex, bumpScale: 1.2, roughness: .92 }));
  ground.receiveShadow = true; g.add(ground);

  const slabs = new THREE.Mesh(pathSlabs(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85 })); slabs.receiveShadow = true; slabs.castShadow = true; g.add(slabs);

  const [tSolid, tGlow] = templeParts();
  const temple = new THREE.Mesh(tSolid, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .7, side: THREE.DoubleSide }));
  temple.position.z = GATE_Z; temple.castShadow = temple.receiveShadow = true; g.add(temple);
  const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(1.3, 1.3, 1.3) });
  const tg = new THREE.Mesh(tGlow, glowMat); tg.position.z = GATE_Z; g.add(tg);
  const gateLight = new THREE.PointLight(srgb(0xffa860), 2.2, 16, 1.5); gateLight.position.set(0, 3.2, GATE_Z + 1); g.add(gateLight);

  /* stone lanterns beside the path, poles, boulders, drifts */
  const stone = [], glow = [];
  for (const [x, z] of [[-3.8, -4], [3.8, -4], [-3.2, 6], [3.4, 6]]) { toro(x, z, stone, glow); colliders.push({ x, z, r: .55 }); }
  const poles = [[-6.5, -4, 6.6], [6.5, -4, 6.6], [-13, -10, 7], [13, -10, 7]];
  poles.forEach(([x, z, h]) => { stone.push(part(cyl(.1, .15, h, 6), 0x6a4a2e, [x, h / 2, z])); colliders.push({ x, z, r: .4 }); });
  [[-6, -6.5, 1.0], [7, -2, .8], [-9, 1, 1.1], [10.5, 3, .9], [4.5, -9, .7], [-5, -9, .7],
    [-7.5, 12, .9], [-9, 7.5, .7], [8, 13.5, 1.0], [10, 9, .8], [-12, 15.5, .9], [12, 16, .8]].forEach(([x, z, s], i) => { stone.push(lump(i * 7.3, [x, s * .25, z], s, s * .75, true)); colliders.push({ x, z, r: s * .8 }); });
  [[-6, 3, 2.2], [5, 1, 1.8], [-9, -8, 2.6], [10, -5, 2.4], [-3, 13, 1.6], [4, 14, 1.4], [0, -8.5, 1.2],
    [-6.5, 10, 2.0], [7, 11, 2.1], [-10, 17, 2.2], [10.5, 18, 1.9], [-11, 9, 1.8], [11, 7, 1.6]].forEach(([x, z, s], i) => { if (Math.abs(x) < 2 && z > -8) return; stone.push(lump(i * 3.1 + 1, [x, -s * .04, z], s * 1.5, s * .2, false)); });
  [[.5, .5], [.37, 1.05], [.26, 1.5]].forEach(([cs, cy], i) => stone.push(lump(40 + i, [-5.4, cy * .8, 12.2], cs, cs * .7, true))); /* a cairn */
  colliders.push({ x: -5.4, z: 12.2, r: .6 });
  const sm = new THREE.Mesh(merge(stone), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9 })); sm.castShadow = sm.receiveShadow = true; g.add(sm);
  g.add(new THREE.Mesh(merge(glow), glowMat));

  /* pines: three layered variants, in clusters well off the path, plus groves on the foothills */
  const trees = [], shade = [];
  const free = (x, z) => !(Math.abs(x) < 8 && z > 5) && Math.abs(x - pathX(z)) > 4.2;
  [[-13, -3, 5, 8], [14, -8, 6, 9], [-15, 9, 4, 5], [18, 5, 3, 4], [-11, -22, 7, 9], [12, -26, 7, 9]].forEach(([cx, cz, cr, n]) => {
    for (let i = 0, k = 0; i < n && k < 60; k++) {
      const a = r() * TAU, d = Math.sqrt(r()) * cr, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      if (!free(x, z) || Math.hypot(x, z) > 19) { if (Math.hypot(x, z) > 19 && free(x, z)) { trees.push({ x, z, s: 1.8 + r() * 1.2, ry: r() * TAU }); i++; } continue; }
      const s = 1.5 + r() * 1.2; trees.push({ x, z, s, ry: r() * TAU }); colliders.push({ x, z, r: .5 * s * .4 + .2 }); shade.push({ x, z, r: s * 1.1 }); i++;
    }
  });
  for (let i = 0, k = 0; i < 160 && k < 1500; k++) {
    const a = r() * TAU, d = 32 + r() * 90, x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (fbm(x * .04, z * .04, 2) < .52) continue;
    trees.push({ x, z, y: height(x, z, d) - .3, s: 2.5 + r() * 3, ry: r() * TAU }); i++;
  }
  const pineMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9 });
  [pineGeo(1, 4), pineGeo(2, 5), pineGeo(3, 6)].forEach((geo, v) => g.add(instances(geo, pineMat, trees.filter((_, i) => i % 3 === v))));
  g.add(blobShadows(shade, 0x1a2a50, .35));

  /* prayer flags: strings between poles and the gate, flags rippling in the wind */
  const strings = [[[-6.5, 6.4, -4], [6.5, 6.4, -4], 1.0, 14], [[-13, 7, -10], [-4.5, 6.2, GATE_Z + 2.2], .8, 9], [[13, 7, -10], [4.5, 6.2, GATE_Z + 2.2], .8, 9]];
  const flagList = [], line = [];
  strings.forEach(([A, B, sag, n]) => {
    const A3 = new THREE.Vector3(...A), B3 = new THREE.Vector3(...B), dir = B3.clone().sub(A3).setY(0).normalize(), nrm = new THREE.Vector3(-dir.z, 0, dir.x);
    const at = t => A3.clone().lerp(B3, t).setY(lerp(A3.y, B3.y, t) - sag * 4 * t * (1 - t));
    for (let i = 0; i < 24; i++) line.push(...at(i / 24).toArray(), ...at((i + 1) / 24).toArray());
    for (let i = 0; i < n; i++) flagList.push({ p: at((i + .5) / (n + 1) + .02), dir, nrm, col: FLAGS[i % 5], ph: r() * TAU });
  });
  const fpos = new Float32Array(flagList.length * 8 * 3), fcol = new Float32Array(flagList.length * 8 * 3), fidx = [];
  flagList.forEach((f, i) => {
    const c = srgb(f.col).multiplyScalar(.7);
    for (let v = 0; v < 8; v++) fcol.set([c.r, c.g, c.b], (i * 8 + v) * 3);
    for (let s = 0; s < 3; s++) { const a = i * 8 + s * 2; fidx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  });
  const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.BufferAttribute(fpos, 3)); fg.setAttribute('color', new THREE.BufferAttribute(fcol, 3)); fg.setIndex(fidx);
  const flags = new THREE.Mesh(fg, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })); flags.frustumCulled = false; g.add(flags);
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(line, 3));
  g.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: srgb(0x2a2018) })));
  const updateFlags = t => flagList.forEach((f, i) => {
    for (let s = 0; s < 4; s++) for (let y = 0; y < 2; y++) {
      const u = s / 3, w = Math.sin(t * 4 + f.ph + u * 5) * .22 * (.2 + u) + Math.sin(t * 7.3 + f.ph * 2 + u * 9) * .05 * u;
      const o = (i * 8 + s * 2 + y) * 3;
      fpos[o] = f.p.x + f.dir.x * u * .6 + f.nrm.x * w; fpos[o + 1] = f.p.y - y * .42 - u * u * .06; fpos[o + 2] = f.p.z + f.dir.z * u * .6 + f.nrm.z * w;
    }
  });
  updateFlags(0);

  /* sparkle on the snow, light drift snowfall */
  const sp = []; for (let i = 0; i < 260; i++) { const a = r() * TAU, d = 4 + r() * 20; sp.push([Math.cos(a) * d, .04 + r() * .25, Math.sin(a) * d]); }
  const sparkle = sparkles(sp, .16, 0xdff0ff); g.add(sparkle);
  const snow = drift(600, { sx: 60, h: 24, sz: 60, y0: 0, vy: -1.6, sway: .8, size: .1, color: srgb(0xffffff), opacity: .8 }); g.add(snow.points);

  /* light: low golden sun against blue sky fill (blue shadows) */
  g.add(new THREE.HemisphereLight(srgb(0x8fb4ff), srgb(0x6c86b8), .8));
  const sun = new THREE.DirectionalLight(srgb(0xffc48a), 2.2); sun.position.copy(SUN).multiplyScalar(70); g.add(sun);

  return {
    group: g, fog: { color: 0xc9d9ec, density: .0017 }, bg: 0xc9d9ec, spawn: { x: 0, z: 11, yaw: 0 }, gateZ: 17.5, sun, shadowRadius: 34,
    clamp: p => { const d = Math.hypot(p.x, p.z); if (d > 19) { p.x *= 19 / d; p.z *= 19 / d; } if (p.z < -9) p.z = -9; },
    colliders, look: { exposure: 1, bloom: { strength: .3, radius: .6, threshold: .95 }, vignette: .28 },
    update: (t, dt) => { snow.update(t, dt); updateFlags(t); fg.attributes.position.needsUpdate = true; sparkle.userData.u.uT.value = t; flicker(gateLight, 2.2, t); }
  };
}
const flicker = (l, b, t) => { l.intensity = b * (.88 + .12 * Math.sin(t * 7) * Math.sin(t * 2.3)); };
