import * as THREE from 'three';
import { BufferGeometryUtils } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { srgb, lin, GLSL_SRGB_TO_LINEAR, GLSL_OUTPUT } from '../materials.js';
import { clamp, mulberry, fbm, spriteTex } from '../util.js';
import { drift, flicker } from './common.js';
import { GLSL_NOISE, shaderSky, noiseTexture } from './fireKit.js';

/* 5 Ember Canyon: charcoal basalt walls that lean over a stone causeway, a lava river with a moving crust,
   iron braziers, and a forge gate with a volcano at the end of the sight line. */
const LAVA_FS = `varying vec3 vP;uniform float uTime,uDim;uniform vec3 uFlow;${GLSL_SRGB_TO_LINEAR}${GLSL_NOISE}
void main(){
  vec3 p=vP*.22-uFlow*uTime*.25;                       // the pattern drifts along uFlow
  float n=fbm3(p+fbm3(p*.8)*1.2);
  float crack=1.-smoothstep(0.,.1,abs(n-.5));           // glowing gaps between crust plates
  float hot=smoothstep(.62,.8,n);
  vec3 crust=vec3(.05,.035,.03)*(.5+n);
  vec3 lava=mix(vec3(.9,.18,.02),vec3(1.,.8,.25),hot)*1.6;
  vec3 c=mix(crust,lava,max(crack,hot*.9))*uDim;
  c*=exp(-length(cameraPosition-vP)*.006);
  gl_FragColor=vec4(srgbToLinear(c),1.);${GLSL_OUTPUT}}`;
const FLAME_FS = `varying vec2 vUv;varying float vPh;uniform float uTime;${GLSL_SRGB_TO_LINEAR}${GLSL_NOISE}
void main(){
  float h=vUv.y,w=abs(vUv.x-.5)*2.;
  float n=n3(vec3(vUv.x*3.,h*2.-uTime*2.8,vPh*10.+uTime*.3));
  float shape=(1.-smoothstep(0.,1.,w/(1.-h*.85+.001)+(n-.5)*.7*h))*smoothstep(1.,.5,h+(n-.5)*.4);
  vec3 c=mix(vec3(1.,.85,.4),vec3(1.,.3,.05),h)*(1.5-h*.6);
  gl_FragColor=vec4(srgbToLinear(c),shape);${GLSL_OUTPUT}}`;
const lavaMat = (flow, dim) => new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 }, uFlow: { value: new THREE.Vector3(...flow) }, uDim: { value: dim } },
  vertexShader: 'varying vec3 vP;void main(){vP=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);}', fragmentShader: LAVA_FS });

/* A cliff face: depth d from the canyon axis is built from stepped strata layers, big erosion noise, fine noise and
   a lean over the path above 7 m (the ground-level gap never drops below 9 m so the walkable strip stays clear). */
function wallGeo(len, seed) {
  const geo = new THREE.PlaneGeometry(len, 46, Math.round(len / 1.6), 40), p = geo.attributes.position, col = new Float32Array(p.count * 3);
  const layer = k => fbm(k * 7.3 + seed, 1.7, 2);
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i), y = p.getY(i) + 21, hi = .3 + .7 * clamp((y - 2) / 14, 0, 1);
    const k = y / 3.2, T = Math.floor(k), f = k - T, step = (layer(T) + (layer(T + 1) - layer(T)) * clamp((f - .8) * 5, 0, 1) - .5) * 1.8;
    const big = (fbm(u * .09 + seed, y * .09, 4) - .5) * 7 * hi, fine = (fbm(u * .5, y * .35 + seed, 3) - .5) * 1.2;
    const lean = Math.pow(clamp((y - 7) / 22, 0, 1), 1.5) * 4.5;
    p.setXYZ(i, 14 + step + big + fine - lean, y, u);                     // (depth, height, lateral): placed by the mesh
    const band = .5 + .5 * Math.sin(y * 1.7 + fbm(u * .2, y * .2, 3) * 4), warm = Math.max(0, 1 - y / 12) * .5;
    col[i * 3] = lin(.07 + band * .09 + warm * .1); col[i * 3 + 1] = lin(.065 + band * .08 + warm * .04); col[i * 3 + 2] = lin(.1 + band * .08);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals(); return geo;
}

export default function build() {
  const g = new THREE.Group(), r = mulberry(96);
  const sky = shaderSky(`
    float s=fbm3(vec3(d.xz*3./(abs(d.y)+.4),uTime*.02));
    float glow=exp(-abs(d.y)*5.)*(.35+.65*max(-d.z,0.));
    col=vec3(.03,.012,.012)+vec3(.9,.25,.05)*glow*(.5+s*.9)+vec3(.12,.03,.02)*s*smoothstep(0.,.6,d.y);`);
  g.add(sky.mesh);

  /* rock, causeway and bridge share a dark stone with ridged bump detail */
  const bump = noiseTexture(4, 9, 256, 5, true); bump.repeat.set(10, 3);
  const rock = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9, bumpMap: bump, bumpScale: 3, side: THREE.DoubleSide });
  const side = (s, seed) => { const geo = wallGeo(170, seed), q = geo.attributes.position;
    for (let i = 0; i < q.count; i++) { const d = q.getX(i), y = q.getY(i), u = q.getZ(i); q.setXYZ(i, s * d, y, -60 + u); }
    geo.computeVertexNormals(); return new THREE.Mesh(geo, rock); };
  g.add(side(1, 1.3), side(-1, 7.9));
  const back = side(1, 3.1); back.rotation.y = -Math.PI / 2; back.position.set(0, 0, 15); back.scale.setScalar(1); g.add(back);

  const lavaFloor = new THREE.Mesh(new THREE.PlaneGeometry(90, 330), lavaMat([0, 0, -.8], 1)); lavaFloor.rotation.x = -Math.PI / 2; lavaFloor.position.set(0, -1.4, -120); g.add(lavaFloor);
  const fallMat = lavaMat([0, -1.6, 0], 1), lavas = [lavaFloor.material, fallMat];
  [-1, 1].forEach(s => { const f = new THREE.Mesh(new THREE.PlaneGeometry(6, 24), fallMat); f.position.set(s * 7.9, 10.6, -45); f.rotation.y = -s * Math.PI / 2; g.add(f); });

  const slabBump = noiseTexture(4, 6, 512, 5, true); /* 512 px per 3 m tile; box UVs are in metres below, so every face gets the same texel size */
  const slabMat = new THREE.MeshStandardMaterial({ color: srgb(0x3a3436), roughness: .85, bumpMap: slabBump, bumpScale: .35 });
  const box = (w, h, d, x, y, z, m = slabMat) => { const bg = new THREE.BoxGeometry(w, h, d), n = bg.attributes.normal, uv = bg.attributes.uv;
    for (let i = 0; i < uv.count; i++) { const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), [a, c] = ax > .5 ? [d, h] : ay > .5 ? [w, d] : [w, h]; uv.setXY(i, uv.getX(i) * a / 3, uv.getY(i) * c / 3); }
    const b = new THREE.Mesh(bg, m); b.position.set(x, y, z); b.castShadow = b.receiveShadow = true; g.add(b); return b; };
  box(14.8, 1.6, 53, 0, -.8, -11.5); box(14.8, 1.6, 53, 0, -.8, -78.5);                 // causeway, top at y=0
  box(14.8, 1.2, 14, 0, -.6, -45); [-1, 1].forEach(s => { box(.5, 1.1, 14, s * 7, .55, -45); box(.5, .5, 106, s * 7.05, .2, -52); });
  [-1, 1].forEach(s => { const pier = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.8, 4, 6), slabMat); pier.position.set(s * 4.2, -2.2, -45); g.add(pier); });

  /* hexagonal basalt columns standing in the lava beside the causeway */
  const hexGeo = new THREE.CylinderGeometry(.9, .9, 1, 6, 1); hexGeo.translate(0, .5, 0);
  const cols = new THREE.InstancedMesh(hexGeo, new THREE.MeshStandardMaterial({ color: srgb(0x26222a), roughness: .8, bumpMap: bump, bumpScale: 2 }), 80), M = new THREE.Matrix4();
  for (let i = 0; i < 80; i++) {
    const cl = Math.floor(i / 8), z = 10 - cl * 11 - r() * 4, sd = cl % 2 ? 1 : -1, x = sd * (8.2 + (i % 8) * .5 + r() * 1.2), h = 1 + r() * 5 * (1 + (i % 8) * .1);
    M.makeScale(1, h, 1).setPosition(x, -1.4, z); M.multiply(new THREE.Matrix4().makeRotationY(r() * 3)); cols.setMatrixAt(i, M);
  }
  cols.castShadow = true; g.add(cols);

  /* braziers: one merged iron geometry + one merged flame geometry, animated in the shader */
  const profile = [[0, 0], [.35, 0], [.12, .15], [.13, .85], [.5, 1.02], [.56, 1.3], [.5, 1.3], [.42, 1.12], [0, 1.12]].map(v => new THREE.Vector2(...v));
  const bzs = [], flames = [], colliders = [], light = [];
  [0, -16, -32, -58, -74, -90].forEach(z => [-1, 1].forEach(s => {
    const x = s * 5.7, ph = r(), b = new THREE.LatheGeometry(profile, 10); b.translate(x, 0, z); bzs.push(b); colliders.push({ x, z, r: .7 });
    [0, Math.PI / 2].forEach(a => { const f = new THREE.PlaneGeometry(1.1, 2); f.translate(0, 1, 0); f.rotateY(a); f.translate(x, 1.25, z);
      f.setAttribute('aPh', new THREE.BufferAttribute(new Float32Array(f.attributes.position.count).fill(ph), 1)); flames.push(f); });
  }));
  const iron = new THREE.Mesh(BufferGeometryUtils.mergeBufferGeometries(bzs), new THREE.MeshStandardMaterial({ color: srgb(0x2a2a2e), roughness: .45, metalness: .8, side: THREE.DoubleSide })); iron.castShadow = true; g.add(iron);
  const flameMat = new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: 'attribute float aPh;varying vec2 vUv;varying float vPh;void main(){vUv=uv;vPh=aPh;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: FLAME_FS });
  g.add(new THREE.Mesh(BufferGeometryUtils.mergeBufferGeometries(flames), flameMat));

  /* forge gate and volcano closing the sight line */
  const pil = new THREE.MeshStandardMaterial({ color: srgb(0x1e1a1e), roughness: .85, bumpMap: bump, bumpScale: 3 });
  [-1, 1].forEach(s => { const p = new THREE.Mesh(new THREE.CylinderGeometry(5, 6.2, 52, 6), pil); p.position.set(s * 14, 24, -112); g.add(p); });
  const forge = new THREE.Mesh(new THREE.PlaneGeometry(30, 50), lavaMat([0, -.5, 0], 1)); forge.position.set(0, 24, -128); g.add(forge); lavas.push(forge.material);
  const lintelM = new THREE.Mesh(new THREE.BoxGeometry(40, 7, 9), pil); lintelM.position.set(0, 50, -112); g.add(lintelM);
  const vol = new THREE.Mesh(new THREE.ConeGeometry(75, 90, 32, 6, true), lavaMat([0, -.4, 0], .55)); vol.position.set(0, 43, -220); g.add(vol); lavas.push(vol.material);
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(220, 160), new THREE.MeshBasicMaterial({ map: spriteTex, color: srgb(0xff6a20).multiplyScalar(.9), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  halo.position.set(0, 70, -215); g.add(halo);

  g.add(new THREE.HemisphereLight(srgb(0x8a6050), srgb(0x5a2410), 1.1) /* warm bounce: the walls to the sides were nearly black */);
  [0, -30, -62].forEach((z, i) => { const l = new THREE.PointLight(srgb(0xff7a2a), 3.2, 48, 1.3); l.position.set(0, 2.5, z); g.add(l); light.push([l, i]); });
  const sun = new THREE.DirectionalLight(srgb(0xff9a60), .8); sun.position.set(-12, 28, 14); g.add(sun);
  const em = drift(500, { sx: 20, h: 30, sz: 150, y0: 0, vy: 2.2, sway: .6, size: .14, color: srgb(0xff8a3a), add: true }); em.points.position.z = -60; g.add(em.points);
  const smoke = drift(260, { sx: 16, h: 26, sz: 150, y0: 1.5, vy: 1.1, sway: .8, size: 1.8, color: srgb(0x1c1412), opacity: .3 }); smoke.points.position.z = -60; g.add(smoke.points);

  return { group: g, fog: { color: 0x2a0e05, density: .009 }, bg: 0x2a0e05, spawn: { x: 0, z: 7.5, yaw: 0 }, gateZ: 11.5, colliders, sun, shadowRadius: 30,
    look: { exposure: 1.3, bloom: { strength: .9, radius: .6, threshold: 1 }, vignette: .4 },
    clamp: p => { p.x = clamp(p.x, -7.2, 7.2); p.z = clamp(p.z, -100, 12.6); },
    update: (t, dt) => { sky.uniforms.uTime.value = flameMat.uniforms.uTime.value = t; lavas.forEach(m => m.uniforms.uTime.value = t);
      em.update(t, dt); smoke.update(t, dt); light.forEach(f => flicker(f[0], 2.4, t, f[1] * 2)); } };
}
