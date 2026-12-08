import * as THREE from 'three';

/* Colour helpers: THE ONLY place where sRGB hex values become renderer colours.
   three r128 does lighting in linear space but reads every THREE.Color as already linear, so a hex
   colour straight from a colour picker ends up washed out. Every code-made Color (material, light,
   fog, background, vertex colour, shader uniform) must go through exactly one of these helpers.
   glb materials and canvas textures (texture.encoding = sRGBEncoding) are decoded by three itself:
   never convert those again. */

/* sRGB hex number or css string -> linear THREE.Color */
export const srgb = hex => new THREE.Color(hex).convertSRGBToLinear();
/* same, but writes into an existing Color (animated colours) */
export const setSRGB = (color, hex) => color.set(hex).convertSRGBToLinear();
/* hue/saturation/lightness picked by eye (0..1) -> linear Color */
export const hslSRGB = (h, s, l) => new THREE.Color().setHSL(h, s, l).convertSRGBToLinear();
/* a light emitter: linear colour multiplied above 1 so it is HDR and the bloom pass picks it up */
export const hdr = (hex, k) => srgb(hex).multiplyScalar(k);
/* one sRGB channel (0..1), for vertex colour arrays filled with plain numbers */
export const lin = x => (x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4));

/* ShaderMaterial helpers. r128 only tone maps and encodes ShaderMaterials if they ask for it:
   write the final colour as LINEAR into gl_FragColor, then end main() with GLSL_OUTPUT.
   Direct rendering: that applies ACES + sRGB exactly like a standard material.
   Post-processing: the scene pass uses NoToneMapping + a linear target, so it is a no-op and the
   final pass of src/render.js does the same job once for the whole frame. */
export const GLSL_SRGB_TO_LINEAR =
  'vec3 srgbToLinear(vec3 c){return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(.04045,c));}';
/* the newlines matter: #include must start a line */
export const GLSL_OUTPUT = '\n#include <tonemapping_fragment>\n#include <encodings_fragment>\n';
