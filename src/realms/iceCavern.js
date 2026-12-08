import * as THREE from 'three';
import { srgb, lin, GLSL_OUTPUT } from '../materials.js';
import { TAU, clamp, lerp, mulberry, fbm, canvasTex } from '../util.js';
import { skyDome } from '../sky.js';
import { drift } from './common.js';
import { smooth, merge, hexCrystal } from './coldKit.js';

/* 2 Ice Cavern: a cathedral of ice. A shaft of daylight falls through a hole in the dome onto a hero
   crystal cluster; the walls are banded strata that fall into darkness away from the light. */
const H = 34, HERO = new THREE.Vector3(0, 0, -7), UP = new THREE.Vector3(0, 1, 0);
const hole = new THREE.Vector3(0, H, 0), beamDir = hole.clone().sub(HERO).normalize();

/* Wall point at angle th (0 = looking forward, -z) and height fraction v: an elongated bottle that closes
   into a dome. Ledges (strata) and fluting come from noise sampled in world x,z so there is no seam. */
const baseR = th => 29 + 7 * Math.cos(th);
function wallPoint(th, v) {
  const e = (v - .5) / .5, rf = v < .5 ? 1 : Math.sqrt(Math.max(1 - e * e, 0)), y = v * H;
  const R = baseR(th) * rf, x0 = Math.sin(th) * R, z0 = -Math.cos(th) * R;
  const flute = fbm(x0 * .11 + y * .04, z0 * .11 + y * .09, 4) - .5;
  const s = (y * .17 + fbm(x0 * .05, z0 * .05, 2) * 2) % 1, ledge = smooth(0, .25, s) * (1 - smooth(.25, .3, s));
  const d = flute * 9 * Math.min(rf * 2, 1) + ledge * 1.6;
  const k = (R + d) / Math.max(R, .001);
  return { x: x0 * (R > 1 ? k : 1), y, z: z0 * (R > 1 ? k : 1), d, y0: y };
}
const STRATA = [0xd4f3ff, 0x8fd0ee, 0x4a9fd0, 0x2d6fa8].map(srgb);
function wallGeo() {
  const nT = 200, nV = 64, pos = [], col = [], idx = [];
  for (let j = 0; j < nV; j++) for (let i = 0; i <= nT; i++) {
    const th = i / nT * TAU, p = wallPoint(th, .0 + j / (nV - 1) * .985);
    pos.push(p.x, p.y, p.z);
    const band = (p.y * .17 + fbm(p.x * .05, p.z * .05, 2) * 2) % 1, c = STRATA[Math.floor((fbm(p.y * .22, 3, 2) * 4 + band * 2) % 4)].clone();
    const ao = clamp(.55 + p.d * .09, .12, 1), lit = 1 - .55 * smooth(14, 32, p.y);
    c.multiplyScalar(ao * lit * .9 * (.55 + .9 * Math.abs(band - .5))); /* dark seams between the strata so the walls read as layers */ col.push(c.r, c.g, c.b);
  }
  for (let j = 0; j < nV - 1; j++) for (let i = 0; i < nT; i++) { const a = j * (nT + 1) + i, b = a + 1, c = a + nT + 1, d = c + 1; idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals(); return g;
}

/* a hexagonal prism with bevelled tip, colour graded from base to tip, then placed */
function crystal(radius, len, tip, pos, q, bot, top) {
  const g = hexCrystal(radius, len, tip), p = g.attributes.position, c = new Float32Array(p.count * 3), a = srgb(bot), b = srgb(top);
  for (let i = 0; i < p.count; i++) { const m = a.clone().lerp(b, Math.pow(clamp(p.getY(i) / (len + tip), 0, 1), 1.5)); c.set([m.r, m.g, m.b], i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.applyMatrix4(new THREE.Matrix4().compose(pos, q, new THREE.Vector3(1, 1, 1))); return g;
}
function cluster(shell, core, cx, cz, scale, n, rnd, hero, tones) {
  for (let i = 0; i < n; i++) {
    const a = rnd() * TAU, d = (hero ? .3 + rnd() * 1.7 : rnd() * 1.1) * scale, big = i === 0 && hero;
    const len = (big ? 12 : (hero ? 3 + rnd() * 6 : 1.4 + rnd() * 3.6)) * (hero ? 1 : scale), rad = (big ? 1.6 : .35 + rnd() * .5) * (hero ? 1 : scale);
    const tilt = big ? .04 : .12 + d * .16 / scale + rnd() * .15, pos = new THREE.Vector3(cx + (big ? 0 : Math.cos(a) * d), -.25, cz + (big ? 0 : Math.sin(a) * d));
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.sin(a) * tilt, 0, -Math.cos(a) * tilt)).multiply(new THREE.Quaternion().setFromAxisAngle(UP, rnd() * TAU));
    const t = tones[i % tones.length], tip = rad * 1.6;
    shell.push(crystal(rad, len, tip, pos, q, t[0], t[1]));
    core.push(crystal(rad * .5, len * .92, tip * .7, pos.clone().add(new THREE.Vector3(0, .15, 0)), q, t[2], t[3]));
  }
}

const crackTex = canvasTex(1024, 1024, (g, w, h) => {
  const r = mulberry(17); g.fillStyle = '#17496f'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 90; i++) { g.fillStyle = 'rgba(' + (r() < .5 ? '120,200,240' : '10,40,80') + ',.1)'; g.beginPath(); g.ellipse(r() * w, r() * h, 30 + r() * 120, 20 + r() * 70, r() * 3, 0, TAU); g.fill(); }
  g.lineCap = 'round';
  for (let k = 0; k < 46; k++) {
    let x = r() * w, y = r() * h, a = r() * TAU; g.strokeStyle = 'rgba(215,242,255,' + (.1 + r() * .18) + ')'; g.lineWidth = .5 + r() * .9; /* faint, thin hairlines */ g.beginPath(); g.moveTo(x, y);
    for (let s = 0; s < 18; s++) { a += (r() - .5) * .9; x += Math.cos(a) * (20 + r() * 40); y += Math.sin(a) * (20 + r() * 40); g.lineTo(x, y); if (r() < .12) { g.stroke(); g.beginPath(); g.moveTo(x, y); a += (r() - .5) * 2; } }
    g.stroke();
  }
}, { repeat: [3, 3] });

export default function build() {
  const g = new THREE.Group(), r = mulberry(63), colliders = [];
  g.add(skyDome([[0, '#f2fbff'], [.3, '#8fcdf0'], [.5, '#2a5f8a'], [1, '#0a2238']]));

  /* walls: BackSide, so we see the inside; the outer faces are what the sun's shadow map sees */
  const wall = new THREE.Mesh(wallGeo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .38, metalness: .05, side: THREE.BackSide }));
  wall.castShadow = wall.receiveShadow = true; g.add(wall);

  /* cracked, reflective floor over a dark base: the hero cluster is mirrored below it */
  const base = new THREE.Mesh(new THREE.CircleGeometry(42, 48), new THREE.MeshBasicMaterial({ color: srgb(0x03111f) })); base.rotation.x = -Math.PI / 2; base.position.y = -.1; g.add(base);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(42, 48), new THREE.MeshStandardMaterial({ map: crackTex, bumpMap: crackTex, bumpScale: .12, roughness: .12, metalness: .1, envMapIntensity: .9, transparent: true, opacity: .8 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; floor.renderOrder = 2; g.add(floor);

  /* crystals */
  const tones = [[0x2d9fe0, 0xbdf2ff, 0x1fa8e8, 0xb0f4ff], [0x3a7ae0, 0xa8d8ff, 0x2c78e8, 0x9ad0ff], [0x4ac0d8, 0xd2fbff, 0x30d0e0, 0xc8faff]];
  const hs = [], hc = [], os = [], oc = [];
  cluster(hs, hc, HERO.x, HERO.z, 1, 15, r, true, tones);
  colliders.push({ x: HERO.x, z: HERO.z, r: 2.7 });
  [[-14, -11, .9, 8], [15, -15, 1.1, 9], [-19, 3, .8, 7], [17, 3, .7, 6], [-7, -27, 1.2, 10], [9, -25, 1, 8], [-16, 14, .6, 5], [14, 13, .6, 5], [2, -32, 1.3, 10]].forEach(([x, z, s, n]) => {
    cluster(os, oc, x, z, s, n, r, false, tones); if (Math.hypot(x, z) < 17.5) colliders.push({ x, z, r: s * 1.4 });
  });
  for (let k = 0; k < 8; k++) { /* a ring of extra clusters toward the walls so every direction has something in it */
    const a = (k + .5) / 8 * TAU, x = Math.cos(a) * 24, z = Math.sin(a) * 24; cluster(os, oc, x, z, .9 + r() * .4, 7, r, false, tones);
  }
  const shellMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .08, metalness: .1, envMapIntensity: 1.5, transparent: true, opacity: .74, depthWrite: false, emissive: srgb(0x0a4a70) });
  const coreMat = new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(1.25, 1.25, 1.25) });
  const hsm = merge(hs), hcm = merge(hc);
  const add = (geo, mat, rev) => { const m = new THREE.Mesh(geo, mat); m.renderOrder = mat === shellMat ? 3 : 0; if (mat === shellMat) m.castShadow = true; if (rev) { m.scale.y = -1; m.renderOrder = 1; } g.add(m); return m; };
  add(hcm, coreMat); add(hsm, shellMat); add(merge(oc), coreMat); add(merge(os), shellMat);
  add(hcm, coreMat, true); add(hsm, shellMat, true);

  /* columns of ice at the sides frame the view (fused floor to ceiling, flared at both ends) */
  const pillars = [[-10, -3, 1.0], [11, -6, 1.1], [-13, -16, 1.4], [14, -19, 1.5], [-9, 12, .9], [10, 11, .9]], pg = [];
  pillars.forEach(([x, z, rad], pi) => {
    const cg = new THREE.CylinderGeometry(1, 1, H - 2, 14, 20, true), p = cg.attributes.position, c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i) / (H - 2) + .5, flare = 1 + 1.1 * Math.pow(1 - y, 4) + .8 * Math.pow(y, 6), k = rad * flare * (1 + (fbm(p.getX(i) * 2 + pi, p.getY(i) * .25, 3) - .5) * .7);
      p.setXYZ(i, p.getX(i) * k, p.getY(i) + (H - 2) / 2 + 0, p.getZ(i) * k);
      const m = STRATA[Math.floor(y * 9 + pi) % 4].clone().multiplyScalar(.12 + .2 * (1 - y)); c.set([m.r, m.g, m.b], i * 3);
    }
    cg.setAttribute('color', new THREE.BufferAttribute(c, 3)); cg.translate(x, 0, z); cg.computeVertexNormals(); pg.push(cg);
    colliders.push({ x, z, r: rad * 1.5 });
  });
  const pm = new THREE.Mesh(merge(pg), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .35, side: THREE.DoubleSide })); pm.castShadow = pm.receiveShadow = true; g.add(pm);

  /* icicles hanging from the upper walls and dome, away from the light hole */
  const ic = [];
  for (let i = 0; i < 170; i++) {
    const p = wallPoint(r() * TAU, .5 + r() * .46); if (Math.hypot(p.x, p.z) < 6) continue;
    const len = 1.5 + r() * 5, rad = .12 + r() * .3, cone = new THREE.ConeGeometry(rad, len, 6, 1, true).toNonIndexed(); cone.rotateX(Math.PI); cone.translate(p.x * .97, p.y - len / 2 - .2, p.z * .97);
    const n = cone.attributes.position.count, c = new Float32Array(n * 3), col = srgb(r() < .5 ? 0xbfeaff : 0x7fc4ec); for (let k = 0; k < n; k++) c.set([col.r, col.g, col.b], k * 3);
    cone.setAttribute('color', new THREE.BufferAttribute(c, 3)); ic.push(cone);
  }
  g.add(new THREE.Mesh(merge(ic), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .1, envMapIntensity: 1.2, emissive: srgb(0x0a3a58) })));

  /* the shaft of light: an open cone from the hole to the cluster, soft at its edges, with dust */
  const len = hole.distanceTo(HERO), U = { uT: { value: 0 } };
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 5.8, len, 28, 1, true), new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false,
    vertexShader: 'varying vec3 vN,vV;varying float vY;varying vec3 vP;void main(){vec4 mv=modelViewMatrix*vec4(position,1.);vN=normalize(normalMatrix*normal);vV=normalize(-mv.xyz);vY=uv.y;vP=position;gl_Position=projectionMatrix*mv;}',
    fragmentShader: 'uniform float uT;varying vec3 vN,vV;varying float vY;varying vec3 vP;void main(){float e=pow(abs(dot(normalize(vN),normalize(vV))),1.6);float a=atan(vP.x,vP.z);float st=.75+.25*sin(a*7.+uT*.4)*sin(a*3.-uT*.3);gl_FragColor=vec4(vec3(.55,.85,1.)*e*st*(.1+.2*vY),1.);' + GLSL_OUTPUT + '}' }));
  beam.position.copy(hole).add(HERO).multiplyScalar(.5); beam.quaternion.setFromUnitVectors(UP, beamDir); beam.renderOrder = 4; g.add(beam);
  const dust = drift(70, { sx: 9, h: 30, sz: 9, y0: 0, vy: .1, sway: .5, size: .12, color: srgb(0xcfeeff), add: true, opacity: .8 }); dust.points.position.set(0, 0, -3.5); g.add(dust.points);

  /* light: daylight through the hole (the one shadow caster) plus cool glows from the crystals */
  g.add(new THREE.HemisphereLight(srgb(0x4a8cc0), srgb(0x0a2036), .34));
  const sun = new THREE.DirectionalLight(srgb(0xe4f6ff), 2.4); sun.position.copy(HERO).addScaledVector(beamDir, 60); sun.target.position.copy(HERO); g.add(sun, sun.target);
  const pl = (hex, x, y, z, k, d) => { const l = new THREE.PointLight(srgb(hex), k, d, 1.6); l.position.set(x, y, z); g.add(l); return l; };
  const lights = [pl(0x6fd8ff, 0, 5, -7, 2.2, 22), pl(0x4a8cff, -14, 3, -11, 1.4, 16), pl(0x8aa0ff, 15, 3, -15, 1.4, 16), pl(0x7fc8ff, 0, 4, 10, 1.1, 14)];

  return {
    group: g, fog: { color: 0x06182c, density: .017 }, bg: 0x06182c, spawn: { x: 0, z: 8, yaw: 0 }, gateZ: 14.2, bounds: 15, sun, shadowRadius: 30,
    colliders, look: { exposure: 1, bloom: { strength: .5, radius: .7, threshold: .8 }, vignette: .38 }, envIntensity: .6,
    update: (t, dt) => { U.uT.value = t; dust.update(t, dt); lights[0].intensity = 2.2 + .3 * Math.sin(t * 1.3); }
  };
}
