import * as THREE from 'three';
import { srgb, hdr, GLSL_SRGB_TO_LINEAR, GLSL_OUTPUT } from '../materials.js';
import { TAU, clamp, mulberry } from '../util.js';
import { drift } from './common.js';
import { GLSL_NOISE, shaderSky, crackTexture, rockBlob, noiseTexture } from './fireKit.js';

/* 3 Dark Dimension: cosmic black, violet, magenta and acid cyan. Focal point: Dormammu's burning eyes in a
   rippling vortex far ahead; planetoids tied together by glowing tendrils; a fractured stone platform. */
const TENDRIL_FS = `varying vec2 vUv;uniform float uTime;${GLSL_SRGB_TO_LINEAR}
void main(){
  float pulse=pow(.5+.5*sin(vUv.x*60.-uTime*3.),4.);
  float ring=.55+.45*sin(vUv.y*6.2831);
  vec3 c=mix(vec3(.35,.04,.6),vec3(.2,1.,.75),pulse)*(.5+1.4*pulse*ring);
  gl_FragColor=vec4(srgbToLinear(c),1.);${GLSL_OUTPUT}}`;

const DORMAMMU_FS = `varying vec2 vUv;uniform float uTime;${GLSL_SRGB_TO_LINEAR}${GLSL_NOISE}
void main(){
  vec2 p=(vUv-.5)*2.;float r=length(p),a=atan(p.y,p.x);
  float warp=fbm3(vec3(p*2.5,uTime*.08));
  float arms=.5+.5*sin((a+r*4.-uTime*.3)*3.+warp*5.);          // spiral arms of the vortex
  float rip=.5+.5*sin(r*30.-uTime*1.8+warp*4.);                // outward ripples
  vec3 col=mix(vec3(.02,0.,.06),vec3(.26,.025,.38),arms*smoothstep(1.,.1,r));
  col+=vec3(.05,.9,.7)*pow(rip,7.)*smoothstep(.95,.2,r)*.45;
  vec2 q=p*vec2(1.15,.85)+vec2(0.,.05);float head=length(q);   // dark head silhouette
  col=mix(col,vec3(.01,0.,.03),smoothstep(.5,.4,head)*.92);
  float rim=smoothstep(.07,0.,abs(head-.47))*(.4+fbm3(vec3(p*6.,uTime*.4)));
  col+=vec3(1.,.3,.05)*rim*.55;                                     // burning outline
  float eyes=0.,glow=0.;for(int s=0;s<2;s++){vec2 e=(p-vec2(s==0?-.21:.21,.08))*vec2(9.,24.);
    e.y+=(s==0?e.x:-e.x)*.6;                                     // slanted slits
    float d2=dot(e,e);eyes+=smoothstep(1.,.3,d2);glow+=exp(-d2*.5);}
  col+=vec3(1.,.75,.35)*eyes*1.5+vec3(1.,.3,.05)*glow*.45;          // two hot cores, each with its own orange glow
  float x=abs(p.x),yb=.2+.6*(x-.1);                               // angry brow: inner ends lower than outer ends
  col+=vec3(1.,.28,.04)*smoothstep(.035,0.,abs(p.y-yb))*smoothstep(.46,.4,x)*smoothstep(.05,.09,x)*.9;
  float halo=exp(-length((p-vec2(0.,.1))*vec2(2.5,5.))*2.);col+=vec3(.3,.05,.35)*halo*.15;
  gl_FragColor=vec4(srgbToLinear(col),smoothstep(1.,.78,r));${GLSL_OUTPUT}}`;

export default function build() {
  const g = new THREE.Group(), r = mulberry(74);
  const sky = shaderSky(`
    float n=fbm3(d*2.2+vec3(uTime*.015,0.,0.)+fbm3(d*3.-uTime*.02)*1.6);
    col=mix(vec3(.01,0.,.03),vec3(.22,.04,.45),smoothstep(.2,.6,n));
    col=mix(col,vec3(.8,.1,.55),smoothstep(.5,.8,n)*.8);
    float v=fbm3(d*4.5+n*2.);col+=vec3(.1,1.,.7)*pow(1.-abs(v-.5)*2.,14.)*.8;   // thin acid-cyan veins
    col+=vec3(1.)*step(.985,n3(d*160.))*.8;                      // sparse stars
  `);
  g.add(sky.mesh);

  /* fractured platform: seams glow cyan; the underside is a hanging rock mass */
  const tops = new THREE.MeshStandardMaterial({ color: srgb(0x241c36), roughness: .8, metalness: .15, emissive: srgb(0xffffff),
    emissiveMap: crackTexture('70,255,210', 5), bumpMap: noiseTexture(3, 10, 256, 5, true), bumpScale: .5 });
  const sides = new THREE.MeshStandardMaterial({ color: srgb(0x170f22), roughness: .95 });
  const slabGeo = new THREE.CylinderGeometry(12, 9, 1.6, 48, 1);
  const sp = slabGeo.attributes.position;
  for (let i = 0; i < sp.count; i++) { /* ragged rim: pull the edge inward by noise, top stays flat */
    const x = sp.getX(i), z = sp.getZ(i), k = 1 - .06 * Math.abs(Math.sin(Math.atan2(z, x) * 7 + 1)) - .04 * Math.sin(Math.atan2(z, x) * 13);
    sp.setX(i, x * k); sp.setZ(i, z * k);
  }
  const slab = new THREE.Mesh(slabGeo, [sides, tops, sides]); slab.position.y = -.8; slab.receiveShadow = true; g.add(slab);
  const under = new THREE.Mesh(rockBlob(9, .9, .35, 8, 1.1), sides); under.scale.y = 1.3; g.add(under);
  under.geometry.computeBoundingBox(); under.position.y = -1.7 - under.geometry.boundingBox.max.y * 1.3; // hang it wholly below the walkable top

  /* planetoids with glowing veins, linked by tendrils */
  const rockMat = new THREE.MeshStandardMaterial({ color: srgb(0x2c2340), roughness: .85, emissive: srgb(0xff40c0),
    emissiveMap: crackTexture('255,80,200', 21), emissiveIntensity: .8, bumpMap: noiseTexture(9, 6), bumpScale: .8 });
  const defs = [[-40, 12, -58, 9], [36, 22, -75, 12], [-75, 32, -125, 16], [10, 62, -95, 7], [58, -2, -28, 8],
    [-55, -6, 8, 7], [-22, 26, 52, 6], [32, 10, 46, 8], [-70, 24, 46, 6], [72, 36, -10, 7], [0, -22, -60, 12]];
  const pl = defs.map((d, i) => {
    const m = new THREE.Mesh(rockBlob(d[3], .55, .3, i * 3.1), rockMat); m.position.set(d[0], d[1], d[2]);
    m.rotation.set(r() * 3, r() * 3, 0); g.add(m); return { m, y: d[1], ph: r() * TAU, sp: .15 + r() * .2 };
  });
  const tMat = new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 } }, vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: TENDRIL_FS });
  const link = (a, b, rad) => {
    const mid = a.clone().lerp(b, .5), len = a.distanceTo(b);
    const pts = [a, a.clone().lerp(b, .33).add(new THREE.Vector3((r() - .5) * len * .4, (r() - .3) * len * .35, (r() - .5) * len * .4)),
      mid.add(new THREE.Vector3((r() - .5) * len * .3, (r() - .3) * len * .3, 0)), a.clone().lerp(b, .72).add(new THREE.Vector3((r() - .5) * len * .3, -r() * len * .2, 0)), b];
    g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 56, rad, 6), tMat));
  };
  [[0, 1], [0, 2], [1, 3], [1, 4], [2, 3], [4, 10], [5, 8], [8, 6], [7, 9], [6, 7], [9, 4], [10, 0], [5, 10]].forEach(([i, j], k) =>
    link(pl[i].m.position.clone(), pl[j].m.position.clone(), .1 + (k % 3) * .05));
  for (let k = 0; k < 7; k++) { /* tendrils from the platform rim to the nearest planetoids */
    const a = k / 7 * TAU + .3, e = new THREE.Vector3(Math.cos(a) * 11.5, -1.6, Math.sin(a) * 11.5), to = pl[(k * 3 + 2) % pl.length].m.position;
    link(e, to.clone(), .08);
  }

  /* Dormammu: a big plane carrying the vortex shader, far down the spawn sight line (-z) */
  const dm = new THREE.Mesh(new THREE.PlaneGeometry(210, 210), new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 } },
    vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: DORMAMMU_FS, transparent: true, depthWrite: false, fog: false }));
  dm.position.set(0, 55, -170); g.add(dm);

  /* rim of fractured shards, spires with shadows, and a rune dais on the path */
  const colliders = [], stone = new THREE.MeshStandardMaterial({ color: srgb(0x3a2e58), roughness: .7, metalness: .2, bumpMap: tops.bumpMap, bumpScale: .5 });
  const shards = [];
  for (let i = 0; i < 16; i++) {
    const a = i / 16 * TAU + r() * .3, d = 18 + r() * 9, s = .5 + r() * .8;
    const m = new THREE.Mesh(rockBlob(s, .8, .8, i), stone); m.position.set(Math.cos(a) * d, -2 + r() * 5, Math.sin(a) * d); m.scale.y = .6; g.add(m);
    shards.push({ m, y: m.position.y, ph: r() * TAU });
  }
  for (let i = 0; i < 9; i++) {
    const a = (i + .5) / 9 * TAU, x = Math.cos(a) * (7.5 + r() * 2.5), z = Math.sin(a) * (7.5 + r() * 2.5);
    if (z > -1 && Math.abs(x) < 5) continue;                      // keep spawn and the way back open
    const h = 2.5 + r() * 3, w = .4 + r() * .4, geo = new THREE.CylinderGeometry(.08, w, h, 6, 5);
    const sp2 = geo.attributes.position; for (let v = 0; v < sp2.count; v++) { const t = sp2.getY(v) / h, tw = t * 1.2 + i; sp2.setX(v, sp2.getX(v) + Math.sin(tw) * .25 * (t + .5)); }
    geo.computeVertexNormals();
    const s = new THREE.Mesh(geo, stone); s.position.set(x, h / 2, z); s.rotation.y = r() * 3; s.castShadow = s.receiveShadow = true; g.add(s);
    colliders.push({ x, z, r: w + .2 });
  }
  const dais = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3, .35, 8), stone); dais.position.set(0, .17, -6); dais.castShadow = dais.receiveShadow = true; g.add(dais);
  const rune = new THREE.Mesh(new THREE.RingGeometry(1.4, 1.6, 48), new THREE.MeshBasicMaterial({ color: hdr(0x40ffd0, 2), side: THREE.DoubleSide, fog: false }));
  rune.rotation.x = -Math.PI / 2; rune.position.set(0, .37, -6); g.add(rune);
  colliders.push({ x: 0, z: -6, r: 2.8 });

  g.add(new THREE.HemisphereLight(srgb(0x6a4aa8), srgb(0x0c0518), .8));
  const sun = new THREE.DirectionalLight(srgb(0xb8a0ff), .9); sun.position.set(12, 30, 14); g.add(sun);
  const l1 = new THREE.PointLight(srgb(0xff40c0), 2, 40, 1.5); l1.position.set(0, 5, -10); g.add(l1);
  const l2 = new THREE.PointLight(srgb(0x30ffd0), 1.1, 30, 1.5); l2.position.set(-5, 6, 0); g.add(l2);
  const em = drift(420, { sx: 90, h: 50, sz: 90, y0: -10, vy: .8, sway: .5, size: .25, color: srgb(0xc070ff), add: true }); g.add(em.points);

  return { group: g, fog: { color: 0x0a0418, density: .005 }, bg: 0x050210, spawn: { x: 0, z: 5, yaw: 0 }, gateZ: 10.5, bounds: 11.2,
    colliders, sun, shadowRadius: 22, look: { exposure: 1.15, bloom: { strength: .8, radius: .6, threshold: 1.1 }, vignette: .35 },
    update: (t, dt) => {
      sky.uniforms.uTime.value = dm.material.uniforms.uTime.value = tMat.uniforms.uTime.value = t;
      tops.emissiveIntensity = 1.2 + .5 * Math.sin(t * 1.3); em.update(t, dt);
      pl.forEach(o => { o.m.position.y = o.y + Math.sin(t * o.sp + o.ph) * 1.2; o.m.rotation.y += dt * .03; });
      shards.forEach(o => { o.m.position.y = o.y + Math.sin(t * .5 + o.ph) * .5; o.m.rotation.y += dt * .1; });
    } };
}
