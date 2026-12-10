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
/* shared medallion for the back of the return ring: one bronze map + one engraving glow map (tinted per realm), shared geometry */
let BACK;
function backParts(){
  if(BACK)return BACK;
  const S=1024,C=S/2,mk=()=>{const c=document.createElement('canvas');c.width=c.height=S;return c;},cb=mk(),cg=mk(),b=cb.getContext('2d'),g=cg.getContext('2d');
  const gr=b.createRadialGradient(C,C,40,C,C,C);gr.addColorStop(0,'#8a6a34');gr.addColorStop(.7,'#6b4f26');gr.addColorStop(1,'#3d2c14');b.fillStyle=gr;b.fillRect(0,0,S,S);
  for(let k=0;k<9000;k++){b.fillStyle=`rgba(${Math.random()<.5?'20,12,4':'210,170,100'},${Math.random()*.07})`;b.fillRect(Math.random()*S,Math.random()*S,1+Math.random()*3,1+Math.random()*3);} /* aged grain */
  g.fillStyle='#000';g.fillRect(0,0,S,S);
  const ring=(r,w)=>{[[b,'rgba(20,12,4,.9)',w+2],[g,'#fff',w]].forEach(([x,c,lw])=>{x.strokeStyle=c;x.lineWidth=lw;x.beginPath();x.arc(C,C,r,0,7);x.stroke();});};
  [.93,.88,.7,.52,.3].forEach((f,k)=>ring(C*f,k%2?3:5));
  const tick=(r0,r1,n,w,off=0)=>{for(let k=0;k<n;k++){const a=off+k/n*Math.PI*2,ca=Math.cos(a),sa=Math.sin(a);[[b,'rgba(20,12,4,.9)',w+2],[g,'#fff',w]].forEach(([x,c,lw])=>{x.strokeStyle=c;x.lineWidth=lw;x.beginPath();x.moveTo(C+ca*C*r0,C+sa*C*r0);x.lineTo(C+ca*C*r1,C+sa*C*r1);x.stroke();});}};
  tick(.7,.88,48,2);tick(.52,.7,12,4);tick(.3,.52,24,2,.13);tick(.88,.93,96,2);
  for(let k=0;k<12;k++){const a=k/12*Math.PI*2+.26,x=C+Math.cos(a)*C*.61,y=C+Math.sin(a)*C*.61;[b,g].forEach((c,j)=>{c.fillStyle=j?'#fff':'rgba(20,12,4,.9)';c.save();c.translate(x,y);c.rotate(a+Math.PI/2);c.fillRect(-4,-14,8,28);c.fillRect(-14,-4,28,8);c.restore();});} /* rune crosses */
  [[b,'rgba(20,12,4,.9)',8],[g,'#fff',5]].forEach(([x,c,lw])=>{x.strokeStyle=c;x.lineWidth=lw;x.beginPath();for(let k=0;k<=8;k++){const a=k/8*Math.PI*2-Math.PI/2,r=C*(k%2?.11:.26);x[k?'lineTo':'moveTo'](C+Math.cos(a)*r,C+Math.sin(a)*r);}x.closePath();x.stroke();}); /* central star sigil */
  const tex=c=>{const t=new THREE.CanvasTexture(c);t.anisotropy=4;return t;};
  const rivets=[];for(let k=0;k<16;k++){const a=k/16*Math.PI*2;rivets.push(new THREE.Matrix4().compose(new THREE.Vector3(Math.cos(a)*2.04,Math.sin(a)*2.04,0),new THREE.Quaternion(),new THREE.Vector3(1,1,.7)));}
  rivets.push(new THREE.Matrix4().compose(new THREE.Vector3(),new THREE.Quaternion(),new THREE.Vector3(2.2,2.2,1.4))); /* central boss */
  return BACK={map:tex(cb),glow:tex(cg),disc:new THREE.CircleGeometry(2.4,64),rim:new THREE.TorusGeometry(2.34,.06,8,96),rivet:new THREE.SphereGeometry(.07,10,6),rivets,
    brass:new THREE.MeshStandardMaterial({color:0x9a7a3a,metalness:.85,roughness:.4,envMapIntensity:.5})};
}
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
  /* solid back for the ring (z=-.28, clear of the arrival band), single-sided facing away from the realm; raised bits sit behind it (z<-.28) */
  const bk=backParts(),bm=new THREE.MeshStandardMaterial({map:bk.map,metalness:.75,roughness:.5,envMapIntensity:.5,emissive:srgb(REALMS[i].accent),emissiveMap:bk.glow,emissiveIntensity:.5});
  const back=new THREE.Mesh(bk.disc,bm);back.position.set(0,2.5,-.28);back.rotation.y=Math.PI;gate.group.add(back);
  const rim=new THREE.Mesh(bk.rim,bk.brass);rim.position.set(0,2.5,-.33);gate.group.add(rim);
  const rv=new THREE.InstancedMesh(bk.rivet,bk.brass,bk.rivets.length);bk.rivets.forEach((m,k)=>rv.setMatrixAt(k,m));rv.position.set(0,2.5,-.29);gate.group.add(rv);
  e.group.add(gate.group);e.group.updateMatrixWorld(true);
  e.gate=gate;e.prevZ=1;ENV_CACHE[i]=e;return e;
}
