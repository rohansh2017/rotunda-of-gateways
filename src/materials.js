import * as THREE from 'three';

/* Every code-made Color must go through one of these: r128 treats THREE.Color as linear. glb materials and canvas textures are decoded by three, do not convert them. */

/* sRGB hex number or css string -> linear THREE.Color */
export const srgb = hex => new THREE.Color(hex).convertSRGBToLinear();
/* same, but writes into an existing Color (animated colours) */
export const setSRGB = (color, hex) => color.set(hex).convertSRGBToLinear();
/* a light emitter: linear colour multiplied above 1 so it is HDR and the bloom pass picks it up */
export const hdr = (hex, k) => srgb(hex).multiplyScalar(k);
/* one sRGB channel (0..1), for vertex colour arrays filled with plain numbers */
export const lin = x => (x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4));

/* ShaderMaterials write linear into gl_FragColor and end main() with GLSL_OUTPUT (tone map + encode, a no-op in the HDR pass). */
export const GLSL_SRGB_TO_LINEAR =
  'vec3 srgbToLinear(vec3 c){return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(.04045,c));}';
/* the newlines matter: #include must start a line */
export const GLSL_OUTPUT = '\n#include <tonemapping_fragment>\n#include <encodings_fragment>\n';
