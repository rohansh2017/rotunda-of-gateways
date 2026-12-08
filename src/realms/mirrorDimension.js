import * as THREE from 'three';
import { srgb, hdr } from '../materials.js';
import { TAU, mulberry, canvasTex, spriteTex } from '../util.js';
import { skyDome } from '../sky.js';
import { drift } from './common.js';

/* 8 Mirror Dimension: New York facades folded overhead (Inception style) into a 24-fold kaleidoscope.
   Palette: steel blue + gold + pale violet. One focal point: a cracked-glass burst ahead of spawn. */
const GOLD = '#c9a24a', STEEL = '#3b5c80', VIOLET = '#b9a8e8';

/* One facade drawn twice: colour map and an emissive map holding only the lit windows. */
function facadeTextures() {
  const draw = lit => (g, w, h) => {
    const r = mulberry(5), cols = 6, rows = 24, cw = w / cols, rh = h / rows;
    g.fillStyle = lit ? '#000' : '#16253b'; g.fillRect(0, 0, w, h);
    if (!lit) { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#2a4466'); gr.addColorStop(1, '#101d30'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const px = x * cw + cw * .18, py = y * rh + rh * .2, ww = cw * .64, hh = rh * .6, on = r() < .3;
      if (lit) { if (on) { g.fillStyle = r() < .6 ? '#8f86c8' : '#c9a24a'; g.fillRect(px, py, ww, hh); } continue; }
      g.fillStyle = '#0a1424'; g.fillRect(px, py, ww, hh);
      g.strokeStyle = GOLD; g.lineWidth = 3; g.strokeRect(px, py, ww, hh);
      g.fillStyle = 'rgba(185,168,232,.18)'; g.fillRect(px, py, ww * .45, hh); /* glass sheen */
    }
    if (!lit) for (let y = 0; y <= rows; y += 3) { g.fillStyle = GOLD; g.fillRect(0, y * rh - 4, w, 8); g.fillStyle = '#0a1424'; g.fillRect(0, y * rh + 4, w, 5); }
    if (!lit) for (let x = 0; x <= cols; x++) { g.fillStyle = 'rgba(201,162,74,.5)'; g.fillRect(x * cw - 2, 0, 4, h); }
  };
  return [canvasTex(256, 1024, draw(false)), canvasTex(256, 1024, draw(true))];
}

/* Gold geometric inlay on dark glossy stone: rings, 24 spokes and a diamond lattice. */
const inlayTex = () => canvasTex(2048, 2048, (g, w) => {
  const c = w / 2, s = w / 140; /* px per metre: the disc is 140 m wide */
  g.fillStyle = '#080f1c'; g.fillRect(0, 0, w, w); g.translate(c, c);
  g.strokeStyle = 'rgba(201,162,74,.8)'; g.lineWidth = 3;
  for (const rad of [6, 14, 22, 30, 44, 60]) { g.beginPath(); g.arc(0, 0, rad * s, 0, TAU); g.stroke(); }
  g.lineWidth = 1.5; g.strokeStyle = 'rgba(120,140,200,.45)';
  for (let i = 0; i < 24; i++) { const a = i / 24 * TAU; g.beginPath(); g.moveTo(Math.cos(a) * 6 * s, Math.sin(a) * 6 * s); g.lineTo(Math.cos(a) * 66 * s, Math.sin(a) * 66 * s); g.stroke(); }
  g.strokeStyle = 'rgba(201,162,74,.55)';
  for (const [r0, r1] of [[14, 22], [30, 44]]) for (let i = 0; i < 48; i++) { /* diamond band between two rings */
    const a0 = i / 48 * TAU, a1 = (i + 1) / 48 * TAU, am = (a0 + a1) / 2, p = (r, a) => [Math.cos(a) * r * s, Math.sin(a) * r * s];
    g.beginPath(); g.moveTo(...p(r0, a0)); g.lineTo(...p((r0 + r1) / 2, am)); g.lineTo(...p(r1, a0)); g.moveTo(...p(r0, a1)); g.lineTo(...p((r0 + r1) / 2, am)); g.lineTo(...p(r1, a1)); g.stroke();
  }
});

/* Radial cracks + concentric polygons, used on the big glass disc at the focal point. */
const crackTexture = () => canvasTex(1024, 1024, (g, w) => {
  const r = mulberry(31), c = w / 2; g.clearRect(0, 0, w, w); g.translate(c, c); g.lineCap = 'round';
  for (let i = 0; i < 38; i++) {
    let a = i / 38 * TAU + (r() - .5) * .1, d = 10; g.strokeStyle = r() < .3 ? 'rgba(201,162,74,.9)' : 'rgba(210,205,255,.8)'; g.lineWidth = 1 + r() * 2.5; g.beginPath(); g.moveTo(Math.cos(a) * d, Math.sin(a) * d);
    while (d < c - 10) { d += 25 + r() * 60; a += (r() - .5) * .12; g.lineTo(Math.cos(a) * d, Math.sin(a) * d); } g.stroke();
  }
  g.lineWidth = 1.2; g.strokeStyle = 'rgba(190,190,255,.6)';
  for (let k = 1; k < 9; k++) { const rad = k * k * 7 + 20; g.beginPath(); for (let i = 0; i <= 38; i++) { const a = i / 38 * TAU, jr = rad * (.94 + .1 * ((i * 7 + k * 3) % 5) / 5); g.lineTo(Math.cos(a) * jr, Math.sin(a) * jr); } g.stroke(); }
});

/* A fan of thin glass shards pointing away from the focal point. */
function shardGeometry(n, r) {
  const pos = [];
  for (let i = 0; i < n; i++) {
    const a = r() * TAU, el = (r() - .5) * 2.2, d = new THREE.Vector3(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el) * .6 - .3).normalize();
    const side = new THREE.Vector3().crossVectors(d, new THREE.Vector3(0, 1, .2)).normalize(), r0 = 1.5 + r() * 2, len = 5 + r() * 12, wd = .25 + r() * 1.1;
    const b = d.clone().multiplyScalar(r0), t = d.clone().multiplyScalar(r0 + len);
    pos.push(...b.clone().addScaledVector(side, wd).toArray(), ...b.clone().addScaledVector(side, -wd).toArray(), ...t.addScaledVector(side, (r() - .5) * .4).toArray());
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.computeVertexNormals(); return geo;
}

export default function build() {
  const g = new THREE.Group(), r = mulberry(129);
  g.add(skyDome([[0, '#050a16'], [.38, '#14233d'], [.49, '#5a62a0'], [.5, '#0a1424'], [1, '#050a14']]));

  const [facade, glow] = facadeTextures();
  const wall = new THREE.MeshStandardMaterial({ map: facade, emissiveMap: glow, emissive: srgb(0xffffff), emissiveIntensity: .4, roughness: .35, metalness: .45 });
  /* two more tints of the same facade so neighbouring blocks differ in colour as well as height */
  const wallB = wall.clone(); wallB.color = srgb(0x9aa8c4);
  const wallC = wall.clone(); wallC.color = srgb(0xc8b89a); wallC.emissiveIntensity = .25;
  const walls = [wall, wallB, wallC];
  const trim = new THREE.MeshStandardMaterial({ color: srgb(0xc9a24a), roughness: .3, metalness: .85 });

  /* Chain of folds: each ring of slabs pivots on the top edge of the previous, leaning further inward. */
  const H = 20, N = 24, tilts = [0, .55, 1.15], rings = [];
  let pr = 28, py = 0;
  tilts.forEach((th, k) => {
    const w = TAU * pr / N, geo = new THREE.BoxGeometry(w * .98, H, 3.2); geo.translate(0, H / 2, 0);
    const cap = new THREE.BoxGeometry(w * 1.04, .7, 4); cap.translate(0, H, 0); /* gold cornice */
    const ring = new THREE.Group(); ring.userData.speed = (k % 2 ? -1 : 1) * (.012 + k * .006);
    for (let i = 0; i < N; i++) {
      if (k < 2 && r() < .2) continue; /* a gap between folded blocks: sky and the far wall show through */
      const a = i / N * TAU, pivot = new THREE.Group();
      pivot.position.set(Math.cos(a) * pr, py, Math.sin(a) * pr); pivot.rotation.y = -a + Math.PI / 2; /* local +z faces the centre */
      const lean = new THREE.Group(); lean.rotation.x = th; pivot.add(lean);
      const s = new THREE.Mesh(geo, walls[Math.floor(r() * 3)]), c = new THREE.Mesh(cap, trim);
      /* every block gets its own height, depth and width: tall towers and low blocks instead of one cylinder of windows */
      const sy = .6 + r() * .5, sz = .7 + r() * 1.1, sx = .55 + r() * .4;
      s.scale.set(sx, sy, sz); c.scale.set(sx, 1, 1); c.position.y = H * (sy - 1);
      lean.add(s, c); ring.add(pivot);
    }
    rings.push(ring); const nr = pr - H * Math.sin(th), ny = py + H * Math.cos(th); pr = nr; py = ny;
  });
  /* mirrored copy below the glass floor so the ground reads as a polished reflection */
  const mirror = new THREE.Group(); mirror.scale.y = -1; g.add(...rings);
  rings.forEach(rg => { const c = rg.clone(true); c.userData = rg.userData; mirror.add(c); });
  g.add(mirror);

  const tex = inlayTex(), floor = new THREE.Mesh(new THREE.CircleGeometry(70, 96), new THREE.MeshStandardMaterial({ map: tex, roughness: .75, metalness: .25, transparent: true, opacity: .9 }));
  floor.rotation.x = -Math.PI / 2; g.add(floor);

  /* focal point: cracked glass disc + radiating shards + a bright core, 28 m ahead of spawn */
  const focus = new THREE.Group(); focus.position.set(0, 7, -15); g.add(focus);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(18, 48), new THREE.MeshBasicMaterial({ map: crackTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, color: srgb(0xffffff).multiplyScalar(.8) }));
  const shards = new THREE.Mesh(shardGeometry(80, r), new THREE.MeshStandardMaterial({ color: srgb(0x9fb8e8), emissive: srgb(0x30406a), roughness: .08, metalness: .9, transparent: true, opacity: .85, side: THREE.DoubleSide }));
  const core = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), new THREE.MeshBasicMaterial({ map: spriteTex, color: hdr(0xd9d0ff, 1.3), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  focus.add(disc, shards, core);

  g.add(new THREE.HemisphereLight(srgb(0x7f9fd8), srgb(0x14203a), .55));
  const key = new THREE.PointLight(srgb(0xb9a8e8), .9, 120, 1.2); key.position.copy(focus.position); g.add(key);
  const warm = new THREE.PointLight(srgb(0xffd38a), .6, 50, 1.4); warm.position.set(0, 9, 4); g.add(warm);
  const dust = drift(260, { sx: 50, h: 22, sz: 50, y0: 0, vy: .25, sway: .4, size: .1, color: srgb(0xe8d6a0), add: true, opacity: .7 }); g.add(dust.points);

  return { group: g, fog: { color: 0x1a2744, density: .006 }, bg: 0x1a2744, spawn: { x: 0, z: 12, yaw: 0 }, gateZ: 19, bounds: 20, envIntensity: .7,
    look: { exposure: 1.05, bloom: { strength: .45, radius: .6, threshold: .9 } },
    update: (t, dt) => {
      rings.forEach((rg, i) => { rg.rotation.y += dt * rg.userData.speed; mirror.children[i].rotation.y = rg.rotation.y; });
      shards.rotation.z += dt * .03; disc.rotation.z -= dt * .015; core.scale.setScalar(1 + .06 * Math.sin(t * 1.6));
      dust.update(t, dt);
    } };
}
