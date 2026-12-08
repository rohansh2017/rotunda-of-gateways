import * as THREE from 'three';
import { srgb, GLSL_SRGB_TO_LINEAR, GLSL_OUTPUT } from '../materials.js';
import { TAU, clamp, lerp, mulberry, fbm, canvasTex } from '../util.js';
import { followers, starField } from '../sky.js';
import { drift } from './common.js';
import { smooth, ridge, part, merge, polarTerrain, pineGeo, instances, hipRoof } from './coldKit.js';

/* 1 Aurora Lake: a timber jetty with warm lanterns runs out over a mirror-still lake to a pavilion.
   The sky is a shader dome with curtains all the way round; the water reflects the same sky function. */
const MOON = new THREE.Vector3(.35, .42, -.83).normalize();
const WATER_Y = -.3;
const T = { value: 0 };

/* Sky function shared by the dome and the water. Curtains: wavy lower edge, fast fade upward, and a ray
   structure from high-frequency noise along the horizon angle. pn() is periodic so there is no seam. */
const SKY_GLSL = GLSL_SRGB_TO_LINEAR + `
uniform float uT;uniform vec3 uMoon;
float h1(float n){return fract(sin(n*127.1)*43758.5453);}
float n1(float x){float i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(h1(i),h1(i+1.),f);}
float pn(float th,float f,float s){float x=(th+3.14159265)/6.2831853;return mix(n1(x*f+s),n1(x*f-f+s),x);}
vec3 curtain(float th,float e,float seed,vec3 c1,vec3 c2,float base,float hgt){
  float lo=base+pn(th,3.,seed)*.16+pn(th,9.,seed*3.)*.05+.03*sin(uT*.2+th*2.+seed);
  float y=(e-lo)/hgt;
  float body=smoothstep(0.,.05,y)*exp(-max(y,0.)*2.3)*step(0.,y);
  float rays=.3+.7*pn(th+.15*sin(uT*.15+seed),96.,seed)*pn(th-uT*.01,41.,seed*2.);
  rays*=.65+.35*n1(e*28.+th*3.+seed);
  float amp=.55+.9*pn(th,2.,seed*5.)+.35*sin(uT*.3+seed*2.+th);
  return mix(c1,c2,clamp(y*1.4,0.,1.))*body*rays*amp;
}
vec3 skyCol(vec3 d){
  float e=max(d.y,0.),th=atan(d.z,d.x);
  vec3 c=mix(vec3(.05,.1,.16),vec3(.01,.03,.08),smoothstep(0.,.6,e));
  c+=curtain(th,e,1.,vec3(.1,1.,.45),vec3(.55,.25,.95),.10,.55);
  c+=curtain(th,e,5.,vec3(.2,.95,.8),vec3(.95,.3,.7),.24,.5)*.8;
  c+=curtain(th,e,9.,vec3(.1,.9,.4),vec3(.2,.6,1.),.04,.32)*.7;
  float m=max(dot(d,uMoon),0.);
  c+=vec3(.5,.6,.8)*pow(m,12.)*.35+vec3(.8,.88,1.)*smoothstep(.9993,.9997,m);
  return c;
}`;

function skyDome(U) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(520, 48, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: U,
    vertexShader: 'varying vec3 vD;void main(){vD=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: SKY_GLSL + 'varying vec3 vD;void main(){gl_FragColor=vec4(srgbToLinear(min(skyCol(normalize(vD)),vec3(1.2))),1.);' + GLSL_OUTPUT + '}' }));
  m.renderOrder = -10; m.frustumCulled = false; followers.push(m); return m;
}
/* Water: reflect the sky through animated ripple normals; alpha lets the mirrored shoreline show through. */
function water(U) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1100, 1100), new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vW;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}',
    fragmentShader: SKY_GLSL + `varying vec3 vW;
      vec2 wave(vec2 p,vec2 k,float s){return k*cos(dot(p,k)+uT*s);}
      void main(){
        vec3 V=vW-cameraPosition;float dist=length(V);V/=dist;
        vec2 p=vW.xz,g=.022*wave(p,vec2(.9,.4),1.2)+.018*wave(p,vec2(-.5,1.3),-1.5)+.012*wave(p,vec2(2.1,-1.4),2.2)+.009*wave(p,vec2(-3.,2.2),2.9);
        g/=1.+dist*.02;
        vec3 N=normalize(vec3(-g.x,1.,-g.y)),R=reflect(V,N);R.y=abs(R.y);
        float f=pow(1.-max(dot(-V,N),0.),4.);f=mix(.32,1.,f);
        vec3 c=skyCol(R)*f*1.1+vec3(.5,.7,1.)*pow(max(dot(R,uMoon),0.),300.)*1.5;
        gl_FragColor=vec4(srgbToLinear(min(c,vec3(1.3))),mix(.5,.97,f));` + GLSL_OUTPUT + '}' }));
  m.rotation.x = -Math.PI / 2; m.position.y = WATER_Y; m.renderOrder = 1; return m;
}

/* terrain: lake bed far below, a wavering shoreline at r~90, forested hills, then two snowy ranges */
function height(x, z, r) {
  const shore = 88 + 28 * fbm(x * .012 + 3, z * .012, 3), s = smooth(0, 1, (r - shore) / 30);
  let h = -3 + s * (3.2 + 18 * fbm(x * .02, z * .02, 3));
  h += smooth(150, 260, r) * ridge(x * .008, z * .008) * 42 + smooth(290, 440, r) * ridge(x * .0045 + 7, z * .0045) * 80;
  return h;
}
const color = (h, ny, x, z) => {
  const snow = smooth(.45, .8, ny) * smooth(30, 70, h + 12 * fbm(x * .03, z * .03, 2));
  return [lerp(.035 + .02 * fbm(x * .05, z * .05, 2), .5, snow), lerp(.06, .6, snow), lerp(.08, .78, snow)];
};
/* the mirrored copy only needs the land above the waterline (lake bed below it would poke out) */
function aboveWater(geo) {
  const p = geo.attributes.position, idx = geo.index.array, keep = [];
  for (let i = 0; i < idx.length; i += 3) if (p.getY(idx[i]) > WATER_Y && p.getY(idx[i + 1]) > WATER_Y && p.getY(idx[i + 2]) > WATER_Y) keep.push(idx[i], idx[i + 1], idx[i + 2]);
  const g = geo.clone(); g.setIndex(keep); return g;
}

const plankTex = canvasTex(256, 256, (g, w, h) => {
  const r = mulberry(4); g.fillStyle = '#5a3b27'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 16; i++) {
    g.fillStyle = 'rgb(' + (86 + r() * 14 | 0) + ',' + (58 + r() * 10 | 0) + ',' + (38 + r() * 8 | 0) + ')'; g.fillRect(0, i * 16 + 1, w, 13);
    
  }
}, { repeat: [1, 1] });
const deck = (w, l, x, z) => { const g = new THREE.BoxGeometry(w, .3, l); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / 2.4, uv.getY(i) * l / 2.4); g.translate(x, -.15, z); return g; };
const cyl = (a, b, h, n = 8) => new THREE.CylinderGeometry(a, b, h, n), box = (x, y, z) => new THREE.BoxGeometry(x, y, z);

/* everything made of timber (vertex colours, one draw call) and everything that glows (another) */
function dockParts() {
  const wood = [], glow = [], posts = [], lamps = [];
  const W = (g, hex, pos, rot, sc) => wood.push(part(g, hex, pos, rot, sc));
  const lamp = (x, z) => { /* lantern post: pole, bracket, glowing paper lantern with cap and base */
    W(cyl(.05, .07, 2.5), 0x2a1a10, [x, 1.25, z]); W(box(.5, .05, .05), 0x2a1a10, [x * .0 + (x > 0 ? -.2 : .2) + x, 2.5, z]);
    const lx = x + (x > 0 ? -.4 : .4); glow.push(part(box(.26, .36, .26), 0xffb060, [lx, 2.25, z])); W(box(.34, .05, .34), 0x1a100a, [lx, 2.46, z]); W(box(.3, .04, .3), 0x1a100a, [lx, 2.04, z]);
    lamps.push([lx, 2.25, z]);
  };
  for (let z = -3; z >= -22; z -= 2.5) for (const s of [-1, 1]) { /* piles + rail posts + rail */
    W(cyl(.13, .16, 3.4), 0x2a1a10, [s * 1.3, -.2, z]); W(cyl(.07, .07, 1.0), 0x3a2618, [s * 1.3, .5, z]);
  }
  for (const s of [-1, 1]) { W(box(.09, .09, 19.5), 0x3a2618, [s * 1.3, 1.0, -12.5]); W(box(.06, .06, 19.5), 0x3a2618, [s * 1.3, .6, -12.5]); }
  for (let z = -2; z <= 9; z += 2.75) for (const s of [-1, 1]) { W(cyl(.13, .16, 3.4), 0x2a1a10, [s * 4.2, -.2, z]); W(cyl(.07, .07, 1.0), 0x3a2618, [s * 4.2, .5, z]); }
  for (const s of [-1, 1]) { W(box(.09, .09, 11), 0x3a2618, [s * 4.2, 1.0, 3.5]); W(box(.09, .09, 11), 0x3a2618, [s * 4.2, .6, 3.5]); }
  W(box(8.4, .09, .09), 0x3a2618, [0, 1.0, 9.1]);
  [[-1.3, -5], [1.3, -10.5], [-1.3, -16], [1.3, -21], [-4.2, 2], [4.2, 2]].forEach(([x, z]) => lamp(x, z));
  /* pavilion: four posts, beams, two-tier hip roof, hanging lantern, bench */
  const PZ = -27;
  for (const x of [-3, 3]) for (const z of [-3, 3]) { W(cyl(.3, .3, .3), 0x4a3828, [x, .15, PZ + z]); W(cyl(.2, .22, 4.1), 0x5a2a1c, [x, 2.2, PZ + z]); }
  for (const s of [-3, 3]) { W(box(6.6, .3, .3), 0x4a2216, [0, 4.35, PZ + s]); W(box(.3, .3, 6.6), 0x4a2216, [s, 4.35, PZ]); W(box(5.6, .12, .12), 0x3a2618, [0, .95, PZ + s]); }
  for (const rf of [hipRoof(5.8, 4.5, 1.05, 1.05, 0x3b5566), hipRoof(3.0, 6.0, 1, 1, 0x3b5566)]) { rf.translate(0, 0, PZ); wood.push(rf); }
  W(cyl(.04, .2, 1, 6), 0x8a6a3a, [0, 8.9, PZ]); W(cyl(.01, .01, 1.2, 3), 0x111111, [0, 3.8, PZ]);
  glow.push(part(new THREE.SphereGeometry(.4, 12, 10), 0xffb060, [0, 3.2, PZ], 0, [1, 1.2, 1])); W(box(2.6, .4, .7), 0x3a2618, [0, .35, PZ - 2.4]);
  /* a small rowboat tied to the jetty, with a lantern at the bow */
  const boat = new THREE.SphereGeometry(1, 14, 8); boat.scale(.85, .38, 2.3);
  const bp = part(boat, 0x4a2c1a, [3.1, -.1, -11], [0, .12, 0]);
  glow.push(part(new THREE.SphereGeometry(.14, 8, 6), 0xffb060, [3.0, .45, -13.1]));
  return { wood: merge(wood), glow: merge(glow), boat: bp, lamps };
}

export default function build() {
  const g = new THREE.Group(), r = mulberry(52), colliders = [];
  const U = { uT: T, uMoon: { value: MOON } };
  g.add(skyDome(U)); g.add(starField(1800, 480, 2));

  const tg = polarTerrain({ rMax: 500, nT: 300, nR: 90, height, colorFn: color });
  const landMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .95 });
  g.add(new THREE.Mesh(tg, landMat));
  /* hills of moonlit pines along the shore */
  const trees = [];
  for (let i = 0, k = 0; i < 260 && k < 3000; k++) {
    const a = r() * TAU, d = 80 + r() * 90, x = Math.cos(a) * d, z = Math.sin(a) * d, h = height(x, z, d);
    if (h < .4 || fbm(x * .05, z * .05, 2) < .42) continue;
    trees.push({ x, z, y: h - .6, s: 5 + r() * 6, ry: r() * TAU }); i++;
  }
  const pineMat = new THREE.MeshStandardMaterial({ vertexColors: true, color: srgb(0x3c5a78), roughness: .9 });
  const pines = [pineGeo(1, 4), pineGeo(2, 5), pineGeo(3, 6)].map((geo, v) => instances(geo, pineMat, trees.filter((_, i) => i % 3 === v), false));
  pines.forEach(p => g.add(p));

  /* the dock */
  const d = dockParts();
  const deckMat = new THREE.MeshStandardMaterial({ map: plankTex, roughness: .85 });
  const deckMesh = new THREE.Mesh(merge([deck(9.4, 13, 0, 3.5), deck(2.8, 20, 0, -13), deck(8, 8, 0, -27)]), deckMat);
  const woodMesh = new THREE.Mesh(d.wood, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8, side: THREE.DoubleSide }));
  const boatMesh = new THREE.Mesh(d.boat, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8 }));
  const glowMesh = new THREE.Mesh(d.glow, new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(1.4, 1.4, 1.4) }));
  [deckMesh, woodMesh, boatMesh].forEach(m => { m.castShadow = m.receiveShadow = true; });
  g.add(deckMesh, woodMesh, boatMesh, glowMesh);
  d.lamps.forEach(([x, , z]) => colliders.push({ x: x * 1.0, z, r: .25 }));
  colliders.push({ x: 0, z: -29.4, r: 1 });

  /* mirrored copy under the water: shoreline, pines and the whole dock appear reflected */
  const mirror = new THREE.Group(); mirror.scale.y = -1; mirror.position.y = 2 * WATER_Y;
  mirror.add(new THREE.Mesh(aboveWater(tg), landMat));
  pines.forEach(p => { const im = new THREE.InstancedMesh(p.geometry, pineMat, p.count); im.instanceMatrix = p.instanceMatrix; im.frustumCulled = false; mirror.add(im); });
  mirror.add(new THREE.Mesh(deckMesh.geometry, deckMat), new THREE.Mesh(d.wood, woodMesh.material), new THREE.Mesh(d.boat, boatMesh.material), new THREE.Mesh(d.glow, glowMesh.material));
  g.add(mirror);
  g.add(water(U));

  /* light: cold moonlight (shadow caster) and warm lanterns */
  g.add(new THREE.HemisphereLight(srgb(0x3a5f8a), srgb(0x0a1420), .55));
  const moon = new THREE.DirectionalLight(srgb(0xaac8ff), .9); moon.position.copy(MOON).multiplyScalar(70); g.add(moon);
  const pl = (x, y, z, k, dist) => { const l = new THREE.PointLight(srgb(0xffb060), k, dist, 1.6); l.position.set(x, y, z); g.add(l); return l; };
  const lights = [pl(0, 2.3, -6, 2.4, 14), pl(0, 2.3, -14, 2.4, 14), pl(0, 2.3, -21, 2.4, 14), pl(0, 3.2, -27, 2.4, 14)];
  const flies = drift(50, { sx: 24, h: 4, sz: 40, y0: .4, vy: .15, sway: 1.2, size: .16, color: srgb(0x9dffb8), add: true }); flies.points.position.z = -12; g.add(flies.points);

  return {
    group: g, fog: { color: 0x10263a, density: .0021 }, bg: 0x10263a, spawn: { x: 0, z: 3, yaw: 0 }, gateZ: 8.2, sun: moon, shadowRadius: 36, envIntensity: .35,
    clamp: p => { p.z = clamp(p.z, -22, 9.3); const lim = p.z > -3 ? 4.0 : 1.1; p.x = clamp(p.x, -lim, lim); },
    colliders, look: { exposure: 1.1, bloom: { strength: .6, radius: .7, threshold: .85 }, vignette: .3 },
    update: (t, dt) => { T.value = t; flies.update(t, dt); lights.forEach((l, i) => { l.intensity = (i < 3 ? 2.4 : 2.4) * (.9 + .1 * Math.sin(t * 7 + i * 2)); }); }
  };
}
