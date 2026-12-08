import * as THREE from 'three';
import { BufferGeometryUtils } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { srgb, hdr, GLSL_SRGB_TO_LINEAR, GLSL_OUTPUT } from '../materials.js';
import { TAU, mulberry, vnoise, fbm, canvasTex, spriteTex } from '../util.js';
import { followers } from '../sky.js';
import { drift } from './common.js';
import { at, boxAt, cylAt, mergeParts, GLSL_NOISE3, SKY_VS } from './arcaneKit.js';

/* 7 Nebula Dais: an astral observatory. Focal point: a great armillary on a marble dais; behind it a lit gas giant with
   shadowed rings; broken colonnade, floating stair, asteroids and a seamless nebula sky. */
const LIGHT = new THREE.Vector3(.8, .35, .15).normalize(); /* direction towards the sun */
const PLANET = { c: new THREE.Vector3(-110, 48, -210), r: 55 };
const RING_N = new THREE.Vector3(.1, .75, .65).normalize();

const sunUniforms = t => ({ uC: { value: PLANET.c }, uR: { value: PLANET.r }, uL: { value: LIGHT }, uN: { value: RING_N }, uR0: { value: PLANET.r * 1.35 }, uR1: { value: PLANET.r * 2.15 }, uT: t });

/* Ring density by normalised radius q (0..1): fine bands and one wide gap. Used by the ring and by the planet's shadow. */
const RING_GLSL = [GLSL_NOISE3, 'uniform vec3 uC,uL,uN;uniform float uR,uR0,uR1,uT;varying vec3 vW;',
  'float ringD(float q){float d=.55+.3*sin(q*61.)*sin(q*23.+1.)+.18*sin(q*143.);',
  'd*=smoothstep(0.,.05,q)*smoothstep(1.,.92,q);d*=1.-.92*smoothstep(.36,.38,q)*(1.-smoothstep(.42,.44,q));return clamp(d,0.,1.);}',
  'float ringAt(vec3 p){float t=-dot(p-uC,uN)/dot(uL,uN);if(t<0.)return 0.;float q=(length(p+uL*t-uC)-uR0)/(uR1-uR0);return q>0.&&q<1.?ringD(q):0.;}',
  'float planetShadow(vec3 p){vec3 o=p-uC;float b=dot(o,uL),c=dot(o,o)-uR*uR;float disc=b*b-c;return (disc>0.&&b<0.)?smoothstep(0.,uR*.05,sqrt(disc)):1.;}'].join('\n');
const WORLD_VS = 'varying vec3 vW;void main(){vW=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);}';

const PLANET_FS = [GLSL_SRGB_TO_LINEAR, RING_GLSL,
  'void main(){vec3 n=normalize(vW-uC),V=normalize(cameraPosition-vW);float lat=dot(n,uN);',
  'float b=lat*8.+(fbm3(vec3(n.x*3.,lat*13.,n.z*3.)+uT*.004)-.5)*2.6;',
  'vec3 c=mix(vec3(.93,.72,.6),vec3(.55,.34,.55),smoothstep(.2,.8,.5+.5*sin(b*1.7)));c=mix(c,vec3(.96,.84,.64),smoothstep(.55,.95,.5+.5*sin(b*4.1+1.)));c=mix(c,vec3(.3,.28,.5),smoothstep(.8,1.,.5+.5*sin(b*.8)));',
  'float ndl=dot(n,uL);float lit=smoothstep(-.12,.55,ndl);lit*=1.-.8*ringAt(vW);',
  'vec3 col=c*(lit*1.05+.025)+vec3(.7,.25,.12)*smoothstep(-.12,.1,ndl)*(1.-smoothstep(.1,.4,ndl))*.2;',
  'float f=pow(1.-max(dot(n,V),0.),3.2);col+=vec3(.5,.68,1.)*f*(.12+1.3*smoothstep(-.35,.6,ndl));',
  'gl_FragColor=vec4(srgbToLinear(col),1.);' + GLSL_OUTPUT + '}'].join('\n');

const RING_FS = [GLSL_SRGB_TO_LINEAR, RING_GLSL,
  'void main(){float q=(length(vW-uC)-uR0)/(uR1-uR0);float d=ringD(q);vec3 V=normalize(cameraPosition-vW);',
  'vec3 c=mix(vec3(.78,.66,.58),vec3(.96,.88,.76),fbm3(vec3(q*30.,1.,2.)));',
  'float sh=planetShadow(vW);float side=dot(V,uN)*dot(uL,uN)>0.?1.:.35;', /* thin ring seen from its unlit side is only backlit */
  'gl_FragColor=vec4(srgbToLinear(c*(.12+.95*sh)*side),d*.88);' + GLSL_OUTPUT + '}'].join('\n');

const SKY_FS = [GLSL_SRGB_TO_LINEAR, 'varying vec3 vD;uniform float uTime;', GLSL_NOISE3,
  /* three star layers: a star sits at a random point of each 3D cell; the sphere of directions slices the cell at a random
     depth, which gives round dots of varied size without any seam */
  'vec3 stars(vec3 d,float N,float sz,float thr){vec3 p=d*N,id=floor(p),f=fract(p);float rnd=h31(id);if(rnd<thr)return vec3(0.);',
  'vec3 o=vec3(h31(id+1.1),h31(id+2.2),h31(id+3.3));float s=smoothstep(sz,0.,length(f-o))*(rnd-thr)/(1.-thr);',
  'return s*mix(vec3(.7,.8,1.),vec3(1.,.82,.65),h31(id+5.))*2.;}',
  'void main(){vec3 d=normalize(vD);float t=uTime*.004;vec3 w=vec3(fbm3(d*2.7+t),fbm3(d*2.7+4.+t),fbm3(d*2.7+9.));',
  'float n1=fbm3(d*2.3+w*1.4);float tone=fbm3(d*1.2+3.);',
  'vec3 c=vec3(.012,.014,.045);',
  'vec3 hue=mix(vec3(.05,.3,.55),vec3(.42,.14,.62),smoothstep(.35,.65,tone));',
  'float band=exp(-pow(dot(d,normalize(vec3(.25,.85,.3)))*2.4,2.));',
  'c+=hue*smoothstep(.4,.82,n1)*(.45+.9*band);c+=vec3(.95,.55,.25)*smoothstep(.66,.9,n1)*band*.5;',
  'c*=1.-.75*smoothstep(.5,.78,fbm3(d*3.6+9.))*smoothstep(.3,.7,n1);', /* dark dust lanes */
  'c+=stars(d,38.,.06,.84)+stars(d,85.,.11,.86)*.8+stars(d,170.,.16,.9)*.7;',
  'gl_FragColor=vec4(srgbToLinear(c),1.);' + GLSL_OUTPUT + '}'].join('\n');

/* Marble: soft clouds plus a few veins, drawn once and shared by the dais, the columns and the steps. */
const marbleTex = canvasTex(256, 256, (g, w, h) => {
  const im = g.createImageData(w, h), r = mulberry(8);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const n = fbm(x / 40, y / 40, 4), v = Math.abs(Math.sin((x / w + n * 1.1) * 14)); /* tile-agnostic veins */
    const k = .84 + .12 * n - .22 * Math.pow(1 - v, 14), i = (y * w + x) * 4;
    im.data[i] = 222 * k; im.data[i + 1] = 218 * k; im.data[i + 2] = 232 * k; im.data[i + 3] = 255;
  } void r; g.putImageData(im, 0, 0);
});

/* Floor of the dais: marble with inlaid gold rings, a zodiac tick ring and a twelve-point star of constellation lines. */
function daisFloorTexture() {
  return canvasTex(2048, 2048, (g, w) => {
    const c = w / 2, s = w / 24; /* the disc is 24 m wide */
    g.drawImage(marbleTex.userData.canvas, 0, 0, w, w); g.translate(c, c);
    const ring = (rad, wd, col) => { g.strokeStyle = col; g.lineWidth = wd; g.beginPath(); g.arc(0, 0, rad * s, 0, TAU); g.stroke(); };
    ring(11.7, 14, '#3a3050'); ring(11.7, 5, '#c8a45a'); ring(9.4, 4, '#c8a45a'); ring(9.1, 2, '#3a3050'); ring(6.2, 6, '#3a3050'); ring(6.2, 2.5, '#c8a45a'); ring(3.1, 3, '#c8a45a');
    g.strokeStyle = '#c8a45a'; for (let i = 0; i < 72; i++) { const a = i / 72 * TAU, l = i % 6 ? .25 : .6; g.lineWidth = i % 6 ? 2 : 4; g.beginPath(); g.moveTo(Math.cos(a) * 9.4 * s, Math.sin(a) * 9.4 * s); g.lineTo(Math.cos(a) * (9.4 + l) * s, Math.sin(a) * (9.4 + l) * s); g.stroke(); }
    g.lineWidth = 2.5; g.strokeStyle = 'rgba(80,66,120,.9)'; g.beginPath();
    for (let i = 0; i <= 12; i++) { const a = i * 5 / 12 * TAU, x = Math.cos(a) * 6.2 * s, y = Math.sin(a) * 6.2 * s; i ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); /* {12/5} star */
    g.fillStyle = '#c8a45a'; for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; g.beginPath(); g.arc(Math.cos(a) * 6.2 * s, Math.sin(a) * 6.2 * s, 9, 0, TAU); g.fill(); }
    g.fillStyle = '#3a3050'; g.beginPath(); g.arc(0, 0, 2.6 * s, 0, TAU); g.fill(); ring(2.4, 3, '#c8a45a');
  });
}

/* Band texture for the armillary rings: bronze with gold graduation marks. */
const bandTex = canvasTex(1536, 96, (g, w, h) => {
  g.fillStyle = '#4a3a2a'; g.fillRect(0, 0, w, h); g.fillStyle = '#e0b860';
  for (let i = 0; i < 360; i++) g.fillRect(i * w / 360, i % 10 ? h * .62 : h * .38, i % 10 ? 2 : 4, i % 10 ? h * .3 : h * .55);
  for (let i = 0; i < 12; i++) { g.beginPath(); g.arc((i + .5) * w / 12, h * .2, 7, 0, TAU); g.fill(); }
  g.fillRect(0, 2, w, 5); g.fillRect(0, h - 7, w, 5);
});

/* A fluted column. Broken ones end in a ragged fracture. */
function column(h, broken, rng) {
  const shaft = new THREE.CylinderGeometry(.38, .46, h, 40, 6), p = shaft.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), th = Math.atan2(z, x), k = 1 + .04 * Math.cos(th * 16); /* 16 flutes */
    p.setXYZ(i, x * k, p.getY(i) + (broken && p.getY(i) > h / 2 - .01 ? -(.2 + vnoise(x * 4 + rng() * 9, z * 4) * .7) * (.4 + .6 * Math.abs(x) / .45) : 0), z * k);
  }
  shaft.computeVertexNormals(); at(shaft, 0, .5 + h / 2, 0);
  const parts = [boxAt(1.2, .3, 1.2, 0, .15, 0), cylAt(.56, .6, .2, 0, .4, 0, 24), shaft];
  if (!broken) parts.push(cylAt(.46, .38, .3, 0, .5 + h + .1, 0, 24), cylAt(.62, .56, .16, 0, .5 + h + .3, 0, 24), boxAt(1.3, .2, 1.3, 0, .5 + h + .48, 0));
  return BufferGeometryUtils.mergeBufferGeometries(parts);
}

/* A rock with a believable shape: noisy displaced icosphere, smooth normals, squashed. */
function rock(seed, rng) {
  const geo = new THREE.IcosahedronGeometry(1, 3); geo.deleteAttribute('uv'); geo.deleteAttribute('normal');
  const p = geo.attributes.position, sx = .8 + rng() * .5, sy = .55 + rng() * .4, sz = .7 + rng() * .5;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), big = fbm(x * 1.2 + seed, y * 1.2 + z * 1.4, 3), small = vnoise(x * 5 + seed, z * 5 + y * 4);
    const k = .62 + .75 * big + .12 * small - .1 * Math.max(0, .35 - Math.hypot(x - .5, z - .3) * .8); /* a crater-like dent */
    p.setXYZ(i, x * k * sx, y * k * sy, z * k * sz);
  }
  const m = BufferGeometryUtils.mergeVertices(geo); m.computeVertexNormals(); return m;
}

export default function build() {
  const g = new THREE.Group(), r = mulberry(118), T = { value: 0 };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(520, 48, 32), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { uTime: T }, vertexShader: SKY_VS, fragmentShader: SKY_FS }));
  sky.renderOrder = -10; sky.frustumCulled = false; followers.push(sky); g.add(sky);

  /* gas giant, its rings, and a faint far moon */
  const pl = new THREE.Mesh(new THREE.SphereGeometry(PLANET.r, 96, 64), new THREE.ShaderMaterial({ uniforms: sunUniforms(T), vertexShader: WORLD_VS, fragmentShader: PLANET_FS })); pl.position.copy(PLANET.c); g.add(pl);
  const ringGeo = new THREE.RingGeometry(PLANET.r * 1.35, PLANET.r * 2.15, 160, 1);
  const rings = new THREE.Mesh(ringGeo, new THREE.ShaderMaterial({ uniforms: sunUniforms(T), vertexShader: WORLD_VS, fragmentShader: RING_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  rings.position.copy(PLANET.c); rings.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), RING_N); g.add(rings);

  /* dais: stepped moulding, then a tapering rock underside (lathe + noise), marble above */
  const prof = [[0, 0], [11.9, 0], [12, -.12], [12, -.55], [12.5, -.62], [12.5, -1.15], [11.6, -1.3], [11.4, -2], [9.5, -3.4], [6.5, -6], [3.5, -9], [1.2, -12.5], [0, -13]].map(a => new THREE.Vector2(a[0], a[1]));
  const body = new THREE.LatheGeometry(prof, 96), bp = body.attributes.position, col = new Float32Array(bp.count * 3);
  for (let i = 0; i < bp.count; i++) {
    const x = bp.getX(i), y = bp.getY(i), z = bp.getZ(i), rock_ = y < -1.5;
    if (rock_) { const k = 1 + .32 * (fbm(x * .22 + 3, z * .22 + y * .25, 4) - .5) * 2; bp.setXYZ(i, x * k, y, z * k); }
    const shade = rock_ ? .32 + .25 * Math.max(0, 1 + (y + 1.5) / 11) : 1; col.set(rock_ ? [shade * .75, shade * .62, shade * 1] : [1, 1, 1], i * 3);
  }
  body.setAttribute('color', new THREE.BufferAttribute(col, 3)); body.computeVertexNormals();
  const marble = new THREE.MeshStandardMaterial({ map: marbleTex, roughness: .35, metalness: .05, vertexColors: true });
  const daisMesh = new THREE.Mesh(body, marble); daisMesh.receiveShadow = true; g.add(daisMesh);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(11.9, 96), new THREE.MeshStandardMaterial({ map: daisFloorTexture(), color: srgb(0xb4aec8), roughness: .5, metalness: .05 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = .004; floor.receiveShadow = true; g.add(floor);

  /* colonnade: 10 columns on r = 9 (the two beside the return ring are left out), some broken, with rubble and two architraves */
  const plain = new THREE.MeshStandardMaterial({ map: marbleTex, roughness: .45, metalness: .05, color: srgb(0xe6e0f0) }), pieces = [], colliders = [{ x: 0, z: 0, r: 1.9 }];
  const heights = [5.2, 3.0, 5.2, 5.2, 1.8, 2.4, 5.2, 5.2, 3.4, 5.2], slots = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].filter(i => i !== 2 && i !== 3);
  slots.forEach((slot, k) => {
    const a = slot / 12 * TAU + Math.PI / 12, x = Math.cos(a) * 9, z = Math.sin(a) * 9, h = heights[k], broken = h < 5;
    pieces.push(at(column(h, broken, r), x, 0, z, 0, 0, 0)); colliders.push({ x, z, r: .65 });
    if (broken) pieces.push(at(new THREE.CylinderGeometry(.42, .42, 1.1, 20), x + Math.cos(a + 1.2) * 1.4, .42, z + Math.sin(a + 1.2) * 1.4, 0, 0, Math.PI / 2), boxAt(.6, .3, .5, x - Math.cos(a) * 1.2, .15, z - Math.sin(a) * 1.2, r() * 3));
  });
  slots.forEach((slot, k) => { if (heights[k] > 5 && heights[(k + 1) % slots.length] > 5 && slots[(k + 1) % slots.length] === slot + 1) {
    const a0 = (slot + .5) / 12 * TAU, a1 = (slot + 1.5) / 12 * TAU, mx = (Math.cos(a0) + Math.cos(a1)) * 4.5, mz = (Math.sin(a0) + Math.sin(a1)) * 4.5;
    pieces.push(boxAt(Math.hypot(Math.cos(a1) - Math.cos(a0), Math.sin(a1) - Math.sin(a0)) * 9 + .3, .5, .8, mx, 5.95, mz, -(a0 + a1) / 2 + Math.PI / 2)); } });
  const cols = new THREE.Mesh(BufferGeometryUtils.mergeBufferGeometries(pieces), plain); cols.castShadow = cols.receiveShadow = true; g.add(cols);

  /* the great armillary: plinth, pillar, glowing orb and five tilting graduated rings, each slowly turning */
  const gold = new THREE.MeshStandardMaterial({ color: srgb(0xc8a45a), roughness: .3, metalness: .9 });
  const plinth = new THREE.Mesh(mergeParts([{ g: cylAt(1.9, 2.1, .35, 0, .175, 0, 8), c: 0xd8d2e4 }, { g: cylAt(1.5, 1.75, .35, 0, .52, 0, 8), c: 0xd8d2e4 }, { g: cylAt(1.1, 1.3, .3, 0, .85, 0, 8), c: 0xc8a45a }, { g: cylAt(.2, .3, 1.7, 0, 1.8, 0, 12), c: 0xc8a45a }]),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .35, metalness: .5 })); plinth.castShadow = plinth.receiveShadow = true; g.add(plinth);
  const arm = new THREE.Group(); arm.position.y = 3.3; g.add(arm);
  const bandMat = new THREE.MeshStandardMaterial({ map: bandTex, emissiveMap: bandTex, emissive: srgb(0xffd890).multiplyScalar(.45), metalness: .75, roughness: .4, side: THREE.DoubleSide });
  const spinners = [];
  [[2.6, 0, 0, 0], [2.4, Math.PI / 2, .0, .05], [2.15, .41, 0, -.07], [1.55, -.6, .5, .13], [1.0, 1.1, 0, -.2]].forEach(([R, tx, tz, sp], i) => {
    const pivot = new THREE.Group(), tilt = new THREE.Group(); tilt.rotation.set(tx, 0, tz); pivot.add(tilt);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(R, R, i > 3 ? .16 : .32, 128, 1, true), bandMat); band.castShadow = true; tilt.add(band);
    if (i < 3) [-1, 1].forEach(sd => { const rim_ = new THREE.Mesh(new THREE.TorusGeometry(R, .04, 6, 128), gold); rim_.rotation.x = Math.PI / 2; rim_.position.y = sd * .18; tilt.add(rim_); });
    if (i === 3) { const bead = new THREE.Mesh(new THREE.SphereGeometry(.14, 16, 12), gold); bead.position.set(R, 0, 0); tilt.add(bead); }
    arm.add(pivot); spinners.push([pivot, sp]);
  });
  const orb = new THREE.Mesh(new THREE.SphereGeometry(.5, 32, 24), new THREE.MeshBasicMaterial({ color: hdr(0xffd890, 2.4) })); arm.add(orb);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: spriteTex, color: hdr(0xffc070, .9), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); halo.scale.setScalar(4); arm.add(halo);

  /* stair of floating stones climbing from the front edge towards the planet */
  const stepGeo = BufferGeometryUtils.mergeBufferGeometries([boxAt(2.2, .3, 1.3, 0, 0, 0), boxAt(2.3, .08, 1.4, 0, .17, 0)]), steps = [];
  for (let i = 0; i < 11; i++) { const m = new THREE.Mesh(stepGeo, plain); m.position.set(-i * 1.9 * .8 - 1, .1 + i * .85, -13.5 - i * 2.3); m.rotation.y = -.3 - i * .02; m.castShadow = m.receiveShadow = true; g.add(m); steps.push([m, m.position.y, r() * TAU]); }

  /* asteroids: four distinct rock shapes scattered in loose clusters around and above the dais */
  const shapes = [0, 1, 2, 3].map(i => rock(i * 7.3, r)), rocks = [];
  for (let i = 0; i < 30; i++) {
    const cl = i % 3, a = cl * 2.1 + r() * 1.4 + .5, d = 22 + r() * 60, s = (cl === 0 ? 1.6 : .7) + r() * 3.2, geo = shapes[i % 4].clone();
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(r() * 3, r() * 3, r() * 3)), pos = new THREE.Vector3(Math.cos(a) * d, -14 + r() * 46 + (cl === 1 ? 14 : 0), Math.sin(a) * d - 10);
    geo.applyMatrix4(new THREE.Matrix4().compose(pos, q, new THREE.Vector3(s, s, s))); rocks.push({ g: geo, c: [0x4a4250, 0x5a4a48, 0x3e4458][i % 3] });
  }
  const field = new THREE.Mesh(mergeParts(rocks), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .95, metalness: .02 })); field.castShadow = true; g.add(field);

  g.add(new THREE.HemisphereLight(srgb(0x9a86ee), srgb(0x20183a), .5));
  const sun = new THREE.DirectionalLight(srgb(0xfff0e0), .95); sun.position.copy(LIGHT).multiplyScalar(40); g.add(sun);
  const warm = new THREE.PointLight(srgb(0xffc070), 1.3, 14, 1.6); warm.position.set(0, 3.3, 0); g.add(warm);
  const rim = new THREE.PointLight(srgb(0x6fb0ff), .8, 40, 1.2); rim.position.set(-8, 6, -14); g.add(rim);
  const sp = drift(260, { sx: 34, h: 18, sz: 34, y0: -1, vy: .15, sway: .5, size: .1, color: srgb(0xf0d8a0), add: true, opacity: .8 }); g.add(sp.points);

  return { group: g, fog: { color: 0x0e0b24, density: .0012 }, bg: 0x0e0b24, spawn: { x: 0, z: 7.5, yaw: 0 }, gateZ: 10.2, bounds: 10.8, colliders, sun, shadowRadius: 16, envIntensity: .5,
    look: { exposure: 1.05, bloom: { strength: .5, radius: .7, threshold: .9 } },
    update: (t, dt) => {
      T.value = t; sp.update(t, dt); spinners.forEach(([p, s]) => { p.rotation.y += dt * s; });
      orb.scale.setScalar(1 + .04 * Math.sin(t * 2));
      steps.forEach(([m, y, ph]) => { m.position.y = y + Math.sin(t * .6 + ph) * .12; }); field.rotation.y += dt * .004;
    } };
}
