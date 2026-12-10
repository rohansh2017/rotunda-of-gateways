/* ===================== REALM HOOKS (read by src/realms/index.js getEnv() and src/main.js) =====================
   A realm file default-exports build() and returns an object. Fields:

   group        THREE.Group with everything of the realm (required)
   bg, fog      sRGB hex numbers: bg = background colour, fog = {color, density} (FogExp2). index.js converts them
                to linear once, so write them exactly as you would pick them in a colour picker. (required)
   spawn        {x, z, yaw}; gateZ = z of the way back; bounds (radius) or clamp(pos) limit the walkable area (required)
   update(t,dt) per-frame animation
   look         optional mood for the post-processing: {exposure, bloom:{strength,radius,threshold}, vignette, tint:[r,g,b]}
                every field optional, defaults in src/render.js DEFAULT_LOOK. A pixel blooms when its brightest
                channel, after exposure, is above bloom.threshold: only make emitters that bright (see hdr() in materials.js).
   colliders    optional [{x,z,r}] circles the player cannot enter (pillars, trees, a hero statue)
   sun          optional THREE.DirectionalLight (or SpotLight) that casts the realm's shadows. main.js turns its
                castShadow on at High and off at Low; for a DirectionalLight, index.js also sets a 2048 map and a shadow
                frustum of +-shadowRadius (default 30) around the origin. Meshes still need castShadow/receiveShadow.
   shadowRadius optional number, see above
   envIntensity optional number (default 0.4): envMapIntensity given to every MeshStandardMaterial of the realm.
                The environment map itself is generated from the realm's sky domes (skyDome() in sky.js).
                Materials flagged material.userData.keepEnv = true keep their own envMapIntensity.

   Colours: see materials.js. Every code-made Color goes through srgb()/hdr(); vertex colours through lin().
   Shaders: write linear to gl_FragColor and end main() with GLSL_OUTPUT. */
import * as THREE from 'three';
import { TAU, clamp, fbm, spriteTex } from '../util.js';

function drift(n,o){
  const pos=new Float32Array(n*3),ph=new Float32Array(n);
  for(let i=0;i<n;i++){pos[i*3]=(Math.random()-.5)*o.sx;pos[i*3+1]=o.y0+Math.random()*o.h;pos[i*3+2]=(Math.random()-.5)*o.sz;ph[i]=Math.random()*TAU;}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(pos,3));
  const m=new THREE.PointsMaterial({color:o.color,size:o.size,map:spriteTex,transparent:true,depthWrite:false,blending:o.add?THREE.AdditiveBlending:THREE.NormalBlending,opacity:o.opacity||1});
  const pts=new THREE.Points(g,m);pts.frustumCulled=false;
  return {points:pts,update(t,dt){
    for(let i=0;i<n;i++){
      pos[i*3+1]+=o.vy*dt*(.7+.6*Math.sin(ph[i]*3));
      pos[i*3]+=Math.sin(t*.7+ph[i])*(o.sway||0)*dt;
      pos[i*3+2]+=Math.cos(t*.6+ph[i])*(o.sway||0)*dt;
      if(pos[i*3+1]<o.y0)pos[i*3+1]+=o.h;else if(pos[i*3+1]>o.y0+o.h)pos[i*3+1]-=o.h;
    }
    g.attributes.position.needsUpdate=true;
  }};
}
function jagged(geo,amp,fq,seed){
  const p=geo.attributes.position;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    const n=(fbm(x*fq+seed,z*fq+y*fq*.6,3)-.5)*amp;
    p.setXYZ(i,x+n,y+n*.3,z+n);
  }
  geo.computeVertexNormals();return geo;
}


const flicker=(light,base,t,s)=>{light.intensity=base*(.8+.2*Math.sin(t*8+s)*Math.sin(t*3.1+s*2));};

export { drift, jagged, flicker };
