import * as THREE from 'three';
import { REALMS, previewTex } from './catalog.js';
import { buildGate } from '../portal.js';
import { followers } from '../sky.js';
import { srgb } from '../materials.js';
import snowPeak from './snowPeak.js';
import auroraLake from './auroraLake.js';
import iceCavern from './iceCavern.js';
import darkDimension from './darkDimension.js';
import desertDusk from './desertDusk.js';
import emberCanyon from './emberCanyon.js';
import neonRooftop from './neonRooftop.js';
import nebulaDais from './nebulaDais.js';
import mirrorDimension from './mirrorDimension.js';

const BUILDERS = [snowPeak, auroraLake, iceCavern, darkDimension, desertDusk, emberCanyon, neonRooftop, nebulaDais, mirrorDimension];
const ENV_CACHE = {};
let pmrem = null;
/* main.js calls this once and reuses the generator for the rotunda, so its shaders compile at startup, not during a realm build */
export const bindRenderer = renderer => (pmrem = new THREE.PMREMGenerator(renderer));

/* Image-based light from the realm's own sky: render the sky followers (domes) into a
   cube, prefilter it (PMREM) and use it as scene.environment. Clones share geometry and materials. */
function envFromSky(e) {
  if (!pmrem) return null;
  const sky = new THREE.Scene();
  sky.background = e.scene.background; /* realms without a dome (ice cavern) still get their background colour */
  /* only the dome meshes: sun discs and star points are tiny, extremely bright details that PMREM smears into a
     blinding glow over the whole environment, and the realm's own lights already cover the sun */
  e.followers.forEach(f => { if (!f.isMesh) return; const c = f.clone(); c.position.set(0, 0, 0); sky.add(c); });
  const target = pmrem.fromScene(sky, 0.02, 0.1, 1000); /* far 1000: the domes have radius 520 */
  return target.texture;
}

/* sensible shadow settings for a directional sun; spot lights keep whatever the realm set */
function setupSun(sun, radius) {
  if (!sun.isDirectionalLight) return;
  const cam = sun.shadow.camera, d = sun.position.length();
  cam.left = cam.bottom = -radius; cam.right = cam.top = radius; cam.near = Math.max(1, d - radius * 1.5); cam.far = d + radius * 1.5;
  cam.updateProjectionMatrix();
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
}

/* Builds a realm the first time it is visited into its own scene (with its own sky followers) and caches it.
   See the hook documentation at the top of common.js for what a builder may return. */
/* the realm if it is already built (never builds it) */
export const peekEnv=i=>ENV_CACHE[i];
export function getEnv(i){
  if(ENV_CACHE[i])return ENV_CACHE[i];
  const n=followers.length,e=BUILDERS[i]();
  e.followers=followers.splice(n);
  e.colliders=e.colliders||[];
  e.scene=new THREE.Scene();e.scene.background=srgb(e.bg);e.scene.fog=new THREE.FogExp2(srgb(e.fog.color),e.fog.density);e.scene.add(e.group);
  if(e.sun)setupSun(e.sun,e.shadowRadius||30);
  e.scene.environment=envFromSky(e);
  const k=e.envIntensity===undefined?.4:e.envIntensity;
  /* materials shared with the rotunda (brass, glb frames) are flagged keepEnv by main.js and left alone */
  e.group.traverse(o=>{if(o.isMesh)[].concat(o.material).forEach(m=>{if(m.isMeshStandardMaterial&&!m.userData.keepEnv)m.envMapIntensity=k;});});
  const gate=buildGate(0,REALMS[i].accent,previewTex(9),{floorRing:false,sparks:150});
  gate.group.position.set(0,0,e.gateZ);gate.group.lookAt(0,0,0);
  e.group.add(gate.group);e.group.updateMatrixWorld(true);
  e.gate=gate;e.prevZ=1;ENV_CACHE[i]=e;return e;
}
