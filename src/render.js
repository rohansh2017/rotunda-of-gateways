import * as THREE from 'three';

/* Rendering pipeline: createPipeline(renderer) -> { render(scene, camera, look, dt), setSize(w, h), setQuality(low) }

   HIGH quality  scene -> HDR target (half float, 4x MSAA, linear, NO tone mapping)
                 -> bright pass -> 5 blurred mips -> final pass: scene + bloom -> exposure -> ACES -> grade
                 -> sRGB -> dither -> canvas
   LOW quality   scene -> canvas directly, three does ACES + sRGB itself (renderer.toneMapping / outputEncoding)

   Why this shape (r128 specifics):
   - r128 tone maps every program even when it renders into a render target, so the scene pass must run
     with renderer.toneMapping = NoToneMapping, or the image would be tone mapped twice.
   - A render target uses the encoding of its texture (Linear by default), so no sRGB is applied there either.
   - The final pass applies ACES + sRGB exactly once. It uses three's own ACES chunk, so both paths match.
   - r128 does not recompile a material when renderer.toneMapping changes, so render() flags the materials
     of a scene (needsUpdate) the first time it is drawn in a new mode.
   - UnrealBloomPass (r128) bloom targets are 8-bit and it blends alpha badly, so the bloom below is our own,
     in half-float, and every sample is NaN-guarded (a single NaN pixel would smear into a black square). */

/* look = per-scene mood. Every field is optional; withLook() fills the gaps from DEFAULT_LOOK. */
export const DEFAULT_LOOK = {
  exposure: 1,                                   // linear multiplier before ACES (renderer.toneMappingExposure)
  bloom: { strength: 0.3, radius: 0.5, threshold: 1 }, // threshold: a pixel blooms where its brightest channel (after exposure) exceeds it
  vignette: 0.25,                                // 0 = none, 1 = corners fully black
  tint: [1, 1, 1],                               // display-space colour grade multiplier, e.g. [1.04, 1, 0.94] is warm
};
const lookCache = new WeakMap();
export function withLook(look) {
  if (!look) return DEFAULT_LOOK;
  if (!lookCache.has(look)) lookCache.set(look, { ...DEFAULT_LOOK, ...look, bloom: { ...DEFAULT_LOOK.bloom, ...look.bloom } });
  return lookCache.get(look);
}

/* the same ACES + sRGB as the shader chunk, on the CPU: only for the direct path's clear colour,
   because WebGL clears bypass tone mapping and encoding */
const ACES_IN = [[0.59719, 0.35458, 0.04823], [0.076, 0.90834, 0.01566], [0.0284, 0.13383, 0.83777]];
const ACES_OUT = [[1.60475, -0.53108, -0.07367], [-0.10208, 1.10813, -0.00605], [-0.00327, -0.07276, 1.07602]];
const mul3 = (m, v) => m.map(r => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
const encode = c => THREE.MathUtils.clamp(c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055, 0, 1);
function displayColor(linear, exposure, out) {
  const v = mul3(ACES_IN, [linear.r, linear.g, linear.b].map(c => (c * exposure) / 0.6));
  const t = mul3(ACES_OUT, v.map(c => (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.432951) + 0.238081)));
  return out.setRGB(encode(t[0]), encode(t[1]), encode(t[2]));
}

const VS = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
const NAN_GUARD = 'vec3 safe(vec3 c){return any(isnan(c))?vec3(0.):clamp(c,0.,64.);}';

/* keeps only what is brighter than the threshold (soft knee), 4 taps so thin sparks do not flicker */
const BRIGHT_FS = `varying vec2 vUv;uniform sampler2D tMap;uniform vec2 uTexel;uniform float uThreshold,uExposure;
${NAN_GUARD}
vec3 tap(vec2 o){
  vec3 c=safe(texture2D(tMap,vUv+o*uTexel).rgb)*uExposure;
  float l=max(c.r,max(c.g,c.b)),knee=.25*uThreshold+1e-4;
  float soft=clamp(l-uThreshold+knee,0.,2.*knee);soft=soft*soft/(4.*knee);
  return c*(max(soft,l-uThreshold)/max(l,1e-4));
}
void main(){gl_FragColor=vec4((tap(vec2(-.5,-.5))+tap(vec2(.5,-.5))+tap(vec2(-.5,.5))+tap(vec2(.5,.5)))*.25,1.);}`;

/* 9-tap gaussian along uDir (one texel step); run horizontally then vertically */
const BLUR_FS = `varying vec2 vUv;uniform sampler2D tMap;uniform vec2 uDir;
void main(){
  vec3 c=texture2D(tMap,vUv).rgb*.227027;
  c+=(texture2D(tMap,vUv+uDir).rgb+texture2D(tMap,vUv-uDir).rgb)*.1945946;
  c+=(texture2D(tMap,vUv+uDir*2.).rgb+texture2D(tMap,vUv-uDir*2.).rgb)*.1216216;
  c+=(texture2D(tMap,vUv+uDir*3.).rgb+texture2D(tMap,vUv-uDir*3.).rgb)*.0540541;
  c+=(texture2D(tMap,vUv+uDir*4.).rgb+texture2D(tMap,vUv-uDir*4.).rgb)*.0162162;
  gl_FragColor=vec4(c,1.);
}`;
const COPY_FS = 'varying vec2 vUv;uniform sampler2D tMap;void main(){gl_FragColor=vec4(texture2D(tMap,vUv).rgb,1.);}';

const MIPS = 5;
const FINAL_FS = `#include <tonemapping_pars_fragment>
varying vec2 vUv;
uniform sampler2D tScene,tB0,tB1,tB2,tB3,tB4;
uniform float uStrength,uRadius,uVignette,uTime;uniform vec3 uTint;
${NAN_GUARD}
float hash(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
vec3 toSRGB(vec3 c){return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));}
float bw(float f){return mix(f,1.2-f,uRadius);}
void main(){
  vec3 c=safe(texture2D(tScene,vUv).rgb);
  vec3 b=bw(1.)*safe(texture2D(tB0,vUv).rgb)+bw(.8)*safe(texture2D(tB1,vUv).rgb)+bw(.6)*safe(texture2D(tB2,vUv).rgb)
        +bw(.4)*safe(texture2D(tB3,vUv).rgb)+bw(.2)*safe(texture2D(tB4,vUv).rgb);
  c+=b*uStrength;
  c=ACESFilmicToneMapping(c);                          /* uses toneMappingExposure, a uniform below */
  c*=uTint;
  c*=1.-uVignette*smoothstep(.35,1.,length(vUv-.5)*1.4142);
  c=toSRGB(c);
  c+=(hash(gl_FragCoord.xy+uTime)+hash(gl_FragCoord.yx-uTime)-1.)/255.; /* triangular dither hides 8-bit banding in dark gradients */
  gl_FragColor=vec4(c,1.);
}`;

export function createPipeline(renderer) {
  const isGL2 = renderer.capabilities.isWebGL2;
  let low = !isGL2; // WebGL1 has no multisampled half-float target: always direct
  let time = 0, mode = low ? 'direct' : 'post';
  const size = new THREE.Vector2(1, 1);
  const bg = new THREE.Color();

  const pass = (fs, uniforms) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false, toneMapped: false });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null);
  quad.frustumCulled = false;
  const quadScene = new THREE.Scene(); quadScene.add(quad);
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const run = (mat, target) => { quad.material = mat; renderer.setRenderTarget(target); renderer.render(quadScene, quadCam); };

  const rtOpts = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
  const sceneRT = new THREE.WebGLMultisampleRenderTarget(1, 1, { ...rtOpts, depthBuffer: true });
  sceneRT.samples = 4;
  const mipA = [], mipB = []; // mip i is size / 2^(i+1); A holds the result, B is the blur scratch
  for (let i = 0; i < MIPS; i++) { mipA.push(new THREE.WebGLRenderTarget(1, 1, rtOpts)); mipB.push(new THREE.WebGLRenderTarget(1, 1, rtOpts)); }

  const tex = () => ({ value: null });
  const brightMat = pass(BRIGHT_FS, { tMap: tex(), uTexel: { value: new THREE.Vector2() }, uThreshold: { value: 1 }, uExposure: { value: 1 } });
  const blurMat = pass(BLUR_FS, { tMap: tex(), uDir: { value: new THREE.Vector2() } });
  const copyMat = pass(COPY_FS, { tMap: tex() });
  const finalU = { tScene: tex(), uStrength: { value: 0 }, uRadius: { value: 0.5 }, uVignette: { value: 0 }, uTime: { value: 0 }, uTint: { value: new THREE.Vector3(1, 1, 1) },
    toneMappingExposure: { value: 1 } }; // our own value wins over renderer.toneMappingExposure, which is only refreshed per material change
  for (let i = 0; i < MIPS; i++) finalU['tB' + i] = { value: mipA[i].texture };
  const finalMat = pass(FINAL_FS, finalU);

  function blur(i) { // separable gaussian on mip i: A -> B (horizontal) -> A (vertical)
    const w = mipA[i].width, h = mipA[i].height;
    blurMat.uniforms.tMap.value = mipA[i].texture; blurMat.uniforms.uDir.value.set(1 / w, 0); run(blurMat, mipB[i]);
    blurMat.uniforms.tMap.value = mipB[i].texture; blurMat.uniforms.uDir.value.set(0, 1 / h); run(blurMat, mipA[i]);
  }

  function setSize(w, h) {
    renderer.setSize(w, h, false);
    renderer.getDrawingBufferSize(size);
    sceneRT.setSize(size.x, size.y);
    for (let i = 0; i < MIPS; i++) {
      const mw = Math.max(1, size.x >> (i + 1)), mh = Math.max(1, size.y >> (i + 1));
      mipA[i].setSize(mw, mh); mipB[i].setSize(mw, mh);
    }
  }

  function setQuality(isLow) {
    low = isLow || !isGL2;
    renderer.setPixelRatio(low ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.toneMapping = low ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
    renderer.outputEncoding = THREE.sRGBEncoding; // used by the direct path and by the final pass target (the canvas)
    renderer.getSize(size); setSize(size.x, size.y);
  }

  /* r128 does not notice a changed renderer.toneMapping, so make every material of the scene recompile once per mode */
  function syncMaterials(scene) {
    if (scene.userData.pipelineMode === mode) return;
    scene.userData.pipelineMode = mode;
    scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => { m.needsUpdate = true; }); });
  }

  function render(scene, camera, lookIn, dt) {
    const look = withLook(lookIn), info = renderer.info;
    mode = low ? 'direct' : 'post';
    syncMaterials(scene);
    info.autoReset = false; info.reset(); // otherwise every pass below would reset the counters
    time = (time + (dt || 0.016)) % 100;

    if (low) {
      renderer.toneMappingExposure = look.exposure;
      const sceneBg = scene.background;
      if (sceneBg && sceneBg.isColor) { // clears skip tone mapping: give the canvas the final display colour
        renderer.setClearColor(displayColor(sceneBg, look.exposure, bg), 1);
        scene.background = null;
      }
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
      scene.background = sceneBg;
      return;
    }

    renderer.setRenderTarget(sceneRT);
    renderer.render(scene, camera); // linear HDR, background colour (linear) cleared by three
    const counts = { c: info.render.calls, t: info.render.triangles, p: info.render.points, l: info.render.lines };

    const b = look.bloom, on = b.strength > 0;
    if (on) {
      brightMat.uniforms.tMap.value = sceneRT.texture;
      brightMat.uniforms.uTexel.value.set(1 / size.x, 1 / size.y);
      brightMat.uniforms.uThreshold.value = b.threshold; brightMat.uniforms.uExposure.value = look.exposure;
      run(brightMat, mipA[0]);
      blur(0);
      for (let i = 1; i < MIPS; i++) { copyMat.uniforms.tMap.value = mipA[i - 1].texture; run(copyMat, mipA[i]); blur(i); }
    }
    finalU.tScene.value = sceneRT.texture;
    finalU.uStrength.value = on ? b.strength : 0; finalU.uRadius.value = b.radius;
    finalU.uVignette.value = look.vignette; finalU.uTime.value = time;
    finalU.uTint.value.fromArray(look.tint); finalU.toneMappingExposure.value = look.exposure;
    run(finalMat, null);

    // report only the scene pass: tools and the fps overlay read renderer.info as "draw calls of the scene"
    info.render.calls = counts.c; info.render.triangles = counts.t; info.render.points = counts.p; info.render.lines = counts.l;
  }

  setQuality(low);
  return { render, setSize, setQuality, get low() { return low; } };
}
