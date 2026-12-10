import * as THREE from 'three';
import { BufferGeometryUtils } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { srgb, hdr, lin } from '../materials.js';
import { TAU, clamp, lerp, mulberry, fbm, canvasTex, spriteTex } from '../util.js';
import { followers } from '../sky.js';
import { drift, jagged } from './common.js';
import { shaderSky, rockBlob, noiseTexture } from './fireKit.js';

/* 4 Desert Dusk: golden sand against violet-teal shade, a low sun ahead-left, long shadows, and a ruined temple
   on the axis of a processional path with a half-buried colossus beside it. Far pyramids and mesas fade in haze. */
const SUN = new THREE.Vector3(-90, 34, -150).normalize();

/* dunes: flat inside r=22 (the walkable disc), then big soft dunes plus sharp ridged crests */
function height(x, z) {
  const k = clamp((Math.hypot(x, z) - 22) / 45, 0, 1), s = k * k * (3 - 2 * k);
  const big = Math.pow(fbm(x * .008 + 3, z * .011, 4), 1.6) * 30;
  const crest = Math.pow(1 - Math.abs(2 * fbm(x * .03, z * .045, 3) - 1), 3) * 6;
  return (big + crest) * s;
}

/* wind ripples as a bump map: wavy stripes warped by noise (data texture, repeated over the dunes) */
const rippleTex = () => {
  const t = canvasTex(256, 256, (g, w, h) => {
    const img = g.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const v = .5 + .5 * Math.sin((y / h * 12 + fbm(x / w * 4, y / h * 4, 3) * 3) * TAU), o = (y * w + x) * 4;
      img.data[o] = img.data[o + 1] = img.data[o + 2] = v * 255; img.data[o + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }, { srgb: false, repeat: [110, 110] }); /* finer ripples; mip-mapping fades them out with distance */
  return t;
};
/* flagstone paving for the processional path */
const pavingTex = () => canvasTex(256, 256, (g, w, h) => {
  const r = mulberry(5); g.fillStyle = '#4a3d36'; g.fillRect(0, 0, w, h);
  for (let row = 0; row < 6; row++) {
    const y = row * h / 6; let x = -(r() * 40);
    while (x < w) { const sw = 70 + r() * 50, c = 150 + r() * 40 | 0;
      g.fillStyle = `rgb(${c},${c - 28},${c - 62})`; g.fillRect(x + 2, y + 2, sw - 4, h / 6 - 4); x += sw; }
  }
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(60,40,30,${r() * .3})`; g.fillRect(r() * w, r() * h, 2 + r() * 4, 1 + r() * 2); }
}, { repeat: [1, 9] });

/* a fluted column shaft: the radius is pinched between 12 flutes, with a slight taper */
function shaft(h, r) {
  const geo = new THREE.CylinderGeometry(r * .88, r, h, 48, 6), p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), k = 1 - .07 * Math.pow(1 - Math.abs(Math.cos(Math.atan2(z, x) * 6)), 2);
    p.setX(i, x * k); p.setZ(i, z * k);
  }
  geo.computeVertexNormals(); return geo;
}
const place = (geo, x, y, z, ry = 0, rx = 0, rz = 0) => {
  geo.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z)); return geo;
};
const bx = (w, h, d) => new THREE.BoxGeometry(w, h, d);

export default function build() {
  const g = new THREE.Group(), r = mulberry(85), colliders = [];
  const sky = shaderSky(`
    vec3 sd=vec3(${SUN.x.toFixed(3)},${SUN.y.toFixed(3)},${SUN.z.toFixed(3)});
    float y=max(d.y,0.),s=max(dot(d,sd),0.);
    col=mix(vec3(1.,.74,.38),vec3(.78,.42,.5),smoothstep(0.,.14,y));   // gold at the horizon, rose, then violet overhead
    col=mix(col,vec3(.34,.24,.6),smoothstep(.1,.45,y));
    col=mix(col,vec3(.12,.07,.3),smoothstep(.4,.9,y));
    col+=vec3(1.,.6,.25)*pow(s,6.)*.55+vec3(1.,.8,.5)*pow(s,60.)*.5+vec3(1.,.9,.6)*smoothstep(.9975,.9992,s)*2.5; // the sun disc
    vec2 q=d.xz/(y+.3);float c=fbm3(vec3(q.x*.8,q.y*3.,uTime*.01));          // streaky cirrus lit from the sun side
    c=smoothstep(.45,.8,c)*smoothstep(0.,.3,y)*(1.-smoothstep(.5,.9,y));
    col=mix(col,vec3(1.,.62,.5)*(.8+.6*pow(s,3.)),c*.6);
    col=mix(col,vec3(.97,.6,.44)*.8,smoothstep(0.,-.1,d.y));
    col+=step(.995,n3(d*140.))*smoothstep(.5,.9,y)*.7;`);
  g.add(sky.mesh);
  const sunG = new THREE.Group(); followers.push(sunG); g.add(sunG);
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(220, 220), new THREE.MeshBasicMaterial({ map: spriteTex, color: srgb(0xffc07a).multiplyScalar(.6), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  const disc = new THREE.Mesh(new THREE.CircleGeometry(14, 40), new THREE.MeshBasicMaterial({ color: hdr(0xfff1c9, 1.8), fog: false }));
  halo.position.copy(SUN).multiplyScalar(395); disc.position.copy(SUN).multiplyScalar(396); halo.lookAt(0, 0, 0); disc.lookAt(0, 0, 0); sunG.add(halo, disc);

  /* terrain: golden sand, ripples, a little darker in the troughs */
  const N = 220, geo = new THREE.PlaneGeometry(500, 500, N, N); geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position, col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), h = height(x, z); p.setY(i, h);
    const t = clamp(h / 22, 0, 1) * .6 + fbm(x * .15, z * .15, 2) * .4;
    col[i * 3] = lin(lerp(.8, .95, t)); col[i * 3 + 1] = lin(lerp(.55, .78, t)); col[i * 3 + 2] = lin(lerp(.3, .5, t));
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
  const ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .75, bumpMap: rippleTex(), bumpScale: .06 })); ground.receiveShadow = true; g.add(ground);

  /* sandstone architecture: everything merged per kind so the whole ruin is a handful of draws */
  const stone = new THREE.MeshStandardMaterial({ color: srgb(0xc9a678), roughness: .92, bumpMap: noiseTexture(6, 12, 256, 5, true), bumpScale: .06 }); /* smooth sandstone: the bump only breaks up the highlights */
  const solid = (parts, shadow = true) => { const m = new THREE.Mesh(BufferGeometryUtils.mergeBufferGeometries(parts), stone); m.castShadow = shadow; m.receiveShadow = true; g.add(m); return m; };

  const TZ = -38, top = 1.2, arch = [], cols = [], beams = [];
  [[30, .2], [27.5, .6], [25, 1]].forEach(([w, y]) => arch.push(place(bx(w, .4, w), 0, y, TZ)));
  const HT = { '-29,-6': 2.6, '-29,6': 4.8, '-36,10': 3.4, '-43,-2.5': 5.6, '-43,10': 1.8, '-36,-10': 7.2 };
  const intact = [];
  [-29, -36, -43].forEach(z => [-10, -6, -2.5, 2.5, 6, 10].forEach(x => {
    const h = HT[z + ',' + x] || 7.2, y0 = top + .3;
    cols.push(place(new THREE.CylinderGeometry(.85, .95, .3, 24), x, top + .15, z), place(shaft(h, .6), x, y0 + h / 2, z));
    if (h > 7) { cols.push(place(new THREE.CylinderGeometry(.9, .62, .35, 24), x, y0 + h + .17, z), place(bx(1.9, .3, 1.9), x, y0 + h + .5, z)); intact.push([x, z]); }
  }));
  const by = top + .3 + 7.2 + .65 + .5;                            // beams rest on the abaci of intact neighbouring columns
  intact.forEach(([x, z]) => intact.forEach(([x2, z2]) => { if (z === z2 && x2 > x && x2 - x < 4.1) beams.push(place(bx(x2 - x, 1, 1.4), (x + x2) / 2, by, z)); }));
  beams.push(place(bx(3, .9, 1.3), -7, 1 + .45, -23.5, .5, 0, .35));       // a fallen beam at the foot of the steps
  /* colliders only matter inside the walkable disc (r=20.5): the fallen drums and path obelisks */
  const stuff = [];
  [[7, -12, .3], [-8, -5, -.5]].forEach(([x, z, a]) => {
    stuff.push(place(new THREE.CylinderGeometry(.62, .62, 3.4, 24), x, .62, z, a, 0, Math.PI / 2), place(new THREE.CylinderGeometry(.85, .7, .4, 24), x + Math.cos(a) * 2.1, .85, z - Math.sin(a) * 2.1, a, 0, Math.PI / 2));
    [-1, 0, 1].forEach(k => colliders.push({ x: x + Math.cos(a) * k * 1.3, z: z - Math.sin(a) * k * 1.3, r: .8 }));
  });
  [6, -6, -16].forEach(z => [-3.6, 3.6].forEach(x => {                         // obelisks line the processional path
    stuff.push(place(new THREE.CylinderGeometry(.3, .55, 6, 4), x, 3, z, Math.PI / 4), place(new THREE.ConeGeometry(.3, .7, 4), x, 6.35, z, Math.PI / 4), place(bx(1.4, .5, 1.4), x, .25, z, Math.PI / 4));
    colliders.push({ x, z, r: .7 });
  }));
  solid(arch); solid(cols); solid(beams); solid(stuff);

  /* half-buried colossus: a stone head tilted back, facing the path */
  const head = [], hm = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-.25, .74, .12)).setPosition(-24, .9, -14);
  head.push(new THREE.SphereGeometry(2.2, 28, 20).scale(.85, 1.15, .95), place(bx(.5, 2.6, 1.7), 1.85, -.2, 0), place(bx(.5, 2.6, 1.7), -1.85, -.2, 0),
    place(bx(.55, 1.2, .8), 0, -.2, 2, 0, .3), place(bx(2.2, .3, .6), 0, .75, 1.7), place(bx(1.2, .28, .5), 0, -.95, 1.7), place(bx(3, 1.4, 2), 0, -2.6, 0));
  head.forEach(gg => gg.applyMatrix4(hm));
  solid(head);
  colliders.push({ x: -24, z: -14, r: 3 });                                          // outside the disc today; kept if bounds grow

  /* the path: paving strip from under the return ring (z=19) to the temple steps */
  const pt = pavingTex(); pt.repeat.set(1, 8.6);
  const path = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 45), new THREE.MeshStandardMaterial({ map: pt, roughness: .9, polygonOffset: true, polygonOffsetFactor: -2 }));
  path.rotation.x = -Math.PI / 2; path.position.set(0, .01, -2.5); path.receiveShadow = true; g.add(path);

  /* boulders around the path (not near the spawn arc or the way back) */
  const rocks = new THREE.MeshStandardMaterial({ color: srgb(0xa98462), roughness: .95, bumpMap: stone.bumpMap, bumpScale: .1 });
  for (let i = 0, n = 0; n < 7 && i < 60; i++) {
    const a = r() * TAU, d = 9 + r() * 10, x = Math.cos(a) * d, z = Math.sin(a) * d, s = .6 + r() * 1.1;
    if (Math.abs(x) < 4.5 || (z > 5 && Math.abs(x) < 6)) continue;
    const m = new THREE.Mesh(rockBlob(s, .3, 1.1, i), rocks); m.scale.y = .7; m.position.set(x, s * .25, z); m.castShadow = m.receiveShadow = true; g.add(m);
    colliders.push({ x, z, r: s * .85 }); n++;
  }

  /* hazy giants far away: pyramids and mesas (fog does the aerial perspective) */
  const far = new THREE.MeshStandardMaterial({ color: srgb(0xb8896a), roughness: 1 });
  [[-70, -200, 45, 55], [110, -230, 60, 70], [190, -110, 40, 45], [-180, -100, 50, 60]].forEach(([x, z, w, h]) => {
    const m = new THREE.Mesh(new THREE.ConeGeometry(w, h, 4), far); m.rotation.y = Math.PI / 4 + x * .01; m.position.set(x, h / 2 - 12, z); g.add(m);
  });
  [[-20, -250, 40, 50], [60, -260, 55, 40], [-150, -190, 50, 45], [160, -210, 35, 55], [-210, 20, 45, 50], [200, 60, 40, 40]].forEach(([x, z, w, h], i) => {
    const m = new THREE.Mesh(jagged(new THREE.CylinderGeometry(w * .75, w, h, 14, 6), w * .12, .08, i), far); m.position.set(x, h / 2 - 10, z); g.add(m);
  });

  /* low golden sun, teal-violet sky fill */
  g.add(new THREE.HemisphereLight(srgb(0x6a8ab0), srgb(0x5a4070), .65));
  const sun = new THREE.DirectionalLight(srgb(0xffb868), 2.4); sun.position.copy(SUN).multiplyScalar(100); g.add(sun);

  /* blown sand, and glints on the dune faces (two sets that twinkle out of phase) */
  const dust = drift(450, { sx: 80, h: 6, sz: 80, y0: .1, vy: .05, sway: 3, size: .22, color: srgb(0xf0c890), opacity: .5 }); g.add(dust.points);
  const sparks = [0, 1].map(() => {
    const pos = new Float32Array(500 * 3);
    for (let i = 0; i < 500; i++) { const a = r() * TAU, d = 8 + r() * 55, x = Math.cos(a) * d, z = Math.sin(a) * d; pos.set([x, height(x, z) + .08, z], i * 3); }
    const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(bg, new THREE.PointsMaterial({ color: hdr(0xfff0c0, 2), size: .12, map: spriteTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    g.add(pts); return pts;
  });

  return { group: g, fog: { color: 0xc98a78, density: .006 }, bg: 0xc98a78, spawn: { x: 0, z: 12, yaw: 0 }, gateZ: 19, bounds: 20.5, colliders, sun, shadowRadius: 50, envIntensity: .5,
    look: { exposure: 1.1, bloom: { strength: .45, radius: .6, threshold: 1.05 }, vignette: .3 },
    update: (t, dt) => { sky.uniforms.uTime.value = t; dust.update(t, dt); sparks[0].material.opacity = .5 + .5 * Math.sin(t * 2.3); sparks[1].material.opacity = .5 + .5 * Math.sin(t * 2.3 + 3); } };
}
