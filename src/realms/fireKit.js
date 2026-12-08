/* Helpers shared by the three fire realms (Dark Dimension, Desert Dusk, Ember Canyon). */
import * as THREE from 'three';
import { GLSL_SRGB_TO_LINEAR, GLSL_OUTPUT } from '../materials.js';
import { TAU, mulberry, fbm, canvasTex } from '../util.js';
import { followers } from '../sky.js';

/* 3D value noise + fbm for fragment shaders (skies, lava, vortex). Every shader that includes it must
   declare `uniform float uTime`. */
export const GLSL_NOISE = `
float h31(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
  return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm3(vec3 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*n3(p);p=p*2.03+7.1;a*=.5;}return v;}
`;

/* Full-screen-dome shader sky. `body` is GLSL that sees `vec3 d` (view direction) and must set `vec3 col` (display colour). */
export function shaderSky(body) {
  const uniforms = { uTime: { value: 0 } };
  const m = new THREE.Mesh(new THREE.SphereGeometry(520, 32, 24), new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vD;void main(){vD=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 vD;uniform float uTime;${GLSL_SRGB_TO_LINEAR}${GLSL_NOISE}
      void main(){vec3 d=normalize(vD);vec3 col=vec3(0.);${body}
      gl_FragColor=vec4(srgbToLinear(col),1.);${GLSL_OUTPUT}}`,
  }));
  m.renderOrder = -10; m.frustumCulled = false; followers.push(m);
  return { mesh: m, uniforms };
}

/* Canvas texture of branching glowing cracks on black, used as an emissive map (colour = 'r,g,b'). */
export function crackTexture(rgb, seed, size = 512) {
  return canvasTex(size, size, (g, w, h) => {
    const r = mulberry(seed); g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.lineCap = 'round';
    const branch = (x, y, a, len, wd) => {
      if (len < 2 || wd < .4) return;
      g.strokeStyle = `rgb(${rgb})`; g.lineWidth = wd; g.beginPath(); g.moveTo(x, y);
      for (let s = 0; s < 6; s++) { a += (r() - .5) * .9; x += Math.cos(a) * len / 6; y += Math.sin(a) * len / 6; g.lineTo(x, y); }
      g.stroke();
      if (r() < .8) branch(x, y, a + (r() - .5) * 1.4, len * .7, wd * .7);
      if (r() < .45) branch(x, y, a + (r() < .5 ? 1 : -1) * (.6 + r()), len * .55, wd * .6);
    };
    for (let k = 0; k < 9; k++) branch(r() * w, r() * h, r() * TAU, 120 + r() * 90, 3.2);
  });
}

/* A rock: sphere pushed in and out by 2D noise (smooth normals), optionally squashed. */
export function rockBlob(radius, amp, freq, seed, squash = 1) {
  const geo = new THREE.SphereGeometry(radius, 28, 20), p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 + (fbm(x * freq + seed, z * freq + y * freq * .7, 4) - .5) * amp;
    p.setXYZ(i, x * k, y * k * squash, z * k);
  }
  geo.computeVertexNormals(); return geo;
}

/* Tileable grey noise as a bump/roughness map: real surface detail without more triangles. Linear (data) texture. */
export function noiseTexture(seed, freq = 8, size = 256, octaves = 5, ridged = false) {
  return canvasTex(size, size, (g, w, h) => {
    const img = g.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let n = fbm(x / w * freq + seed, y / h * freq + seed * 1.7, octaves);
      if (ridged) n = 1 - Math.abs(n - .5) * 2;
      const v = Math.max(0, Math.min(255, n * 255)), o = (y * w + x) * 4;
      img.data[o] = img.data[o + 1] = img.data[o + 2] = v; img.data[o + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }, { srgb: false, repeat: [1, 1] });
}
