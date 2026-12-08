import * as THREE from 'three';
import { instance } from './models.js';
import { TAU, clamp, lerp, mulberry, fract, hash2, vnoise, fbm, canvasTex, spriteTex } from './util.js';

/* ---------- the rotunda ---------- */
const rotunda=new THREE.Group();
const R=9.6,H=8;
const brass=new THREE.MeshStandardMaterial({color:0xb8893a,metalness:.85,roughness:.35});
const darkWood=new THREE.MeshStandardMaterial({color:0x1a0e09,roughness:.95,metalness:0});
const toRad=d=>d*Math.PI/180;
const onWall=(deg,r)=>new THREE.Vector3(Math.cos(toRad(deg))*r,0,Math.sin(toRad(deg))*r);

/* floor with brass inlay */
const floorTex=canvasTex(1024,1024,(g,w,h)=>{
  const c=w/2,r=mulberry(7);
  g.fillStyle='#24150f';g.fillRect(0,0,w,h);
  for(let i=0;i<90;i++){
    const a=i/90*TAU;
    g.strokeStyle='rgba('+(60+r()*30|0)+','+(34+r()*16|0)+','+(20+r()*10|0)+',.6)';g.lineWidth=2+r()*5;
    g.beginPath();g.moveTo(c+Math.cos(a)*40,c+Math.sin(a)*40);g.lineTo(c+Math.cos(a)*c,c+Math.sin(a)*c);g.stroke();
  }
  const ring=(rad,lw,col)=>{g.strokeStyle=col;g.lineWidth=lw;g.beginPath();g.arc(c,c,rad,0,TAU);g.stroke();};
  ring(c*.97,10,'#b98a3a');ring(c*.9,3,'#d7b165');ring(c*.64,6,'#b98a3a');ring(c*.6,2,'#d7b165');ring(c*.3,5,'#b98a3a');
  g.strokeStyle='#d7b165';g.lineWidth=2;
  for(let i=0;i<96;i++){const a=i/96*TAU;g.beginPath();g.moveTo(c+Math.cos(a)*c*.91,c+Math.sin(a)*c*.91);g.lineTo(c+Math.cos(a)*c*.95,c+Math.sin(a)*c*.95);g.stroke();}
  g.lineWidth=3;g.beginPath();
  for(let i=0;i<=8;i++){const a=i*3*TAU/8-Math.PI/2;const x=c+Math.cos(a)*c*.6,y=c+Math.sin(a)*c*.6;i?g.lineTo(x,y):g.moveTo(x,y);}
  g.stroke();
  for(let i=0;i<24;i++){const a=i/24*TAU;g.beginPath();g.arc(c+Math.cos(a)*c*.77,c+Math.sin(a)*c*.77,9,0,TAU);g.stroke();}
  for(let i=0;i<3;i++){const a=i/3*TAU-Math.PI/2;g.beginPath();g.arc(c+Math.cos(a)*c*.1,c+Math.sin(a)*c*.1,c*.16,0,TAU);g.stroke();}
  g.fillStyle='#d7b165';g.beginPath();g.arc(c,c,8,0,TAU);g.fill();
});
const floor=new THREE.Mesh(new THREE.CircleGeometry(R+.15,96),new THREE.MeshStandardMaterial({map:floorTex,roughness:.55,metalness:.05}));
floor.rotation.x=-Math.PI/2;floor.receiveShadow=true;rotunda.add(floor);

/* walls */
/* CylinderGeometry u = 0 at +z, growing toward +x: u = 1/4 - angle/360 for onWall angles; texture u = u*repeat + offset (sconces repeat every 60 deg) */
const WALL_REPEAT=6,WALL_OFFSET=1/12;
const SCONCE_U=(((.25-45/360)*WALL_REPEAT+WALL_OFFSET)%1+1)%1;
const wallTex=canvasTex(1024,512,(g,w,h)=>{
  const r=mulberry(3);
  g.fillStyle='#6a4635';g.fillRect(0,0,w,h);
  for(let i=0;i<5000;i++){g.fillStyle='rgba('+(r()<.5?20:140)+','+(r()<.5?10:90)+','+(r()<.5?8:60)+',.05)';g.fillRect(r()*w,r()*h*.6,3+r()*10,3+r()*10);}
  const wy=h*.58;
  g.fillStyle='#2b1912';g.fillRect(0,wy,w,h-wy);
  const pw=w/2;
  for(let i=0;i<2;i++){
    const x=i*pw+14;
    g.strokeStyle='#4a2d20';g.lineWidth=6;g.strokeRect(x,wy+22,pw-28,h-wy-44);
    g.strokeStyle='#8a6a3a';g.lineWidth=2;g.strokeRect(x+10,wy+32,pw-48,h-wy-64);
  }
  g.fillStyle='#b98a3a';g.fillRect(0,wy-6,w,6);g.fillStyle='#e0bc72';g.fillRect(0,wy-6,w,2);
  g.fillStyle='#3a2217';g.fillRect(0,0,w,28);g.fillStyle='#b98a3a';g.fillRect(0,28,w,3);
  const gr=g.createLinearGradient(0,0,0,h);gr.addColorStop(0,'rgba(0,0,0,.5)');gr.addColorStop(.4,'rgba(0,0,0,0)');
  g.fillStyle=gr;g.fillRect(0,0,w,h);
  /* warm glow above each sconce (one per tile; u from sconce angle, y from sconce height) */
  g.save();g.translate(w*SCONCE_U,h*(1-3.5/H));g.scale(1.6,1);
  const gl=g.createRadialGradient(0,0,0,0,0,110);gl.addColorStop(0,'rgba(255,170,80,.8)');gl.addColorStop(.5,'rgba(255,140,60,.35)');gl.addColorStop(1,'rgba(255,120,40,0)');
  g.fillStyle=gl;g.fillRect(-200,-200,400,400);g.restore();
},{repeat:[WALL_REPEAT,1]});
wallTex.offset.set(WALL_OFFSET,0);
const wall=new THREE.Mesh(new THREE.CylinderGeometry(R,R,H,96,1,true),new THREE.MeshStandardMaterial({map:wallTex,roughness:.85,side:THREE.BackSide}));
wall.position.y=H/2;wall.receiveShadow=true;rotunda.add(wall);

/* coffered dome */
const ceilTex=canvasTex(1024,512,(g,w,h)=>{
  g.fillStyle='#3a2318';g.fillRect(0,0,w,h);
  for(let i=0;i<24;i++){
    const x=i*w/24;
    g.fillStyle='#8a6428';g.fillRect(x-4,0,8,h);
    g.strokeStyle='rgba(185,138,58,.5)';g.lineWidth=2;g.strokeRect(x+14,h*.08,w/24-28,h*.84);
  }
  for(let j=1;j<5;j++){g.fillStyle='#8a6428';g.fillRect(0,j*h/5-3,w,6);}
  const gr=g.createLinearGradient(0,0,0,h);gr.addColorStop(0,'rgba(0,0,0,.35)');gr.addColorStop(1,'rgba(255,205,130,.3)');
  g.fillStyle=gr;g.fillRect(0,0,w,h);
});
const domePts=[];
for(let i=0;i<=24;i++){const t=i/24;domePts.push(new THREE.Vector2(1+(R-1)*Math.cos(t*Math.PI/2),H+4.4*Math.sin(t*Math.PI/2)));}
const dome=new THREE.Mesh(new THREE.LatheGeometry(domePts,72),new THREE.MeshStandardMaterial({map:ceilTex,roughness:.8,emissive:0x2a1608,side:THREE.BackSide}));
rotunda.add(dome);
const oculus=new THREE.Mesh(new THREE.CircleGeometry(1.05,40),new THREE.MeshBasicMaterial({color:0xfff0cc}));
oculus.rotation.x=Math.PI/2;oculus.position.y=H+4.38;rotunda.add(oculus);
[[.3],[.6]].forEach(a=>{
  const p=domePts[Math.round(a[0]*24)];
  const t=new THREE.Mesh(new THREE.TorusGeometry(p.x,.1,8,96),brass);t.rotation.x=Math.PI/2;t.position.y=p.y;rotunda.add(t);
});
[[H,.2],[4.55,.12]].forEach(a=>{
  const t=new THREE.Mesh(new THREE.TorusGeometry(R-.05,a[1],10,120),brass);t.rotation.x=Math.PI/2;t.position.y=a[0];rotunda.add(t);
});

/* pilasters between the openings */
for(let k=0;k<12;k++){
  const a=15+30*k,p=onWall(a,R-.22);
  const col=new THREE.Group();col.position.copy(p);col.lookAt(0,0,0);
  const shaft=new THREE.Mesh(new THREE.BoxGeometry(.7,H,.45),darkWood);shaft.position.y=H/2;
  const cap=new THREE.Mesh(new THREE.BoxGeometry(.95,.35,.6),brass);cap.position.y=H-.2;
  const base=new THREE.Mesh(new THREE.BoxGeometry(.95,.4,.6),brass);base.position.y=.2;
  const inlay=new THREE.Mesh(new THREE.BoxGeometry(.08,H-1.2,.05),brass);inlay.position.set(0,H/2,.24);
  col.add(shaft,cap,base,inlay);col.children.forEach(m=>m.castShadow=true);rotunda.add(col);
}

/* arched windows */
const windowTex=canvasTex(256,512,(g,w,h)=>{
  const path=()=>{g.beginPath();g.moveTo(8,h-8);g.lineTo(8,w/2+8);g.arc(w/2,w/2+8,w/2-8,Math.PI,0);g.lineTo(w-8,h-8);g.closePath();};
  path();
  const gr=g.createLinearGradient(0,0,0,h);gr.addColorStop(0,'#fff6df');gr.addColorStop(.5,'#cfe3ff');gr.addColorStop(1,'#9fc2ee');
  g.fillStyle=gr;g.fill();
  g.strokeStyle='#2a1a12';g.lineWidth=7;g.beginPath();
  g.moveTo(w/2,8);g.lineTo(w/2,h-8);g.moveTo(8,h*.42);g.lineTo(w-8,h*.42);g.moveTo(8,h*.7);g.lineTo(w-8,h*.7);g.stroke();
  g.beginPath();g.arc(w/2,w/2+8,w/4,Math.PI,0);g.stroke();
  path();g.strokeStyle='#b98a3a';g.lineWidth=12;g.stroke();
});
const WIN=[0,30,60,120,150,180,240,300];
WIN.forEach(a=>{
  const w=new THREE.Mesh(new THREE.PlaneGeometry(2,4),new THREE.MeshBasicMaterial({map:windowTex,transparent:true,alphaTest:.4,color:0xffffff}));
  const grp=new THREE.Group();grp.position.copy(onWall(a,R-.04));grp.position.y=5.5;grp.lookAt(0,5.5,0);
  grp.add(w);rotunda.add(grp);
});

/* window light shafts: one merged geometry, a prism per window running along the sun direction down to the floor, plus a floor pool.
   Additive, depthWrite off; alpha fades along the length, toward the prism edges, when edge-on to the view, and near the camera. */
const SHAFT_U={uTime:{value:0}};
{
  const pos=[],uv=[],kind=[],SX=.5,SY=-.87; /* sun direction: inward .5, down .87 */
  const quad=(P,UV,k)=>[0,1,2,0,2,3].forEach(i=>{pos.push(...P[i]);uv.push(...UV[i]);kind.push(k);});
  WIN.forEach(a=>{
    const c=Math.cos(toRad(a)),s=Math.sin(toRad(a));
    const pt=(x,y,t)=>{const L=t*y/-SY,o=(R-.1)-L*SX;return [c*o+s*x,Math.max(y+L*SY,.02),s*o-c*x];}; /* x along the wall, y window height, t=1 lands on the floor */
    const A=(x,y)=>pt(x,y,0),B=(x,y)=>pt(x,y,1);
    quad([A(-.95,3.6),A(.95,3.6),B(.95,3.6),B(-.95,3.6)],[[0,0],[1,0],[1,1],[0,1]],0);
    quad([A(-.95,7.2),A(.95,7.2),B(.95,7.2),B(-.95,7.2)],[[0,0],[1,0],[1,1],[0,1]],0);
    quad([A(-.95,3.6),A(-.95,7.2),B(-.95,7.2),B(-.95,3.6)],[[0,0],[1,0],[1,1],[0,1]],0);
    quad([A(.95,3.6),A(.95,7.2),B(.95,7.2),B(.95,3.6)],[[0,0],[1,0],[1,1],[0,1]],0);
    quad([B(-.95,3.6),B(.95,3.6),B(.95,7.2),B(-.95,7.2)],[[0,0],[1,0],[1,1],[0,1]],1);
  });
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setAttribute('kind',new THREE.Float32BufferAttribute(kind,1));g.computeVertexNormals();
  const shafts=new THREE.Mesh(g,new THREE.ShaderMaterial({uniforms:SHAFT_U,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide,
    vertexShader:'attribute float kind;varying vec2 vUv;varying vec3 vW,vN;varying float vK;void main(){vUv=uv;vK=kind;vW=position;vN=normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:['uniform float uTime;varying vec2 vUv;varying vec3 vW,vN;varying float vK;void main(){',
      'vec3 V=normalize(cameraPosition-vW);float e=smoothstep(.0,.3,vUv.x)*smoothstep(1.,.7,vUv.x); /* soft sides */',
      'float a=e*smoothstep(0.,.12,vUv.y)*pow(1.-vUv.y,1.3)*pow(abs(dot(normalize(vN),V)),1.5); /* edge-on and ends fade */',
      'if(vK>.5)a=e*smoothstep(0.,.3,vUv.y)*smoothstep(1.,.7,vUv.y)*.5; /* floor pool */',
      'a*=smoothstep(.8,3.5,distance(cameraPosition,vW))*(.8+.2*sin(vW.y*3.+vW.x*2.+vW.z*2.+uTime*.6)); /* not near the camera; slow shimmer */',
      'gl_FragColor=vec4(vec3(1.,.82,.52)*a*1.3,1.);}'].join('\n')}));
  shafts.frustumCulled=false;shafts.renderOrder=2;rotunda.add(shafts);
}

/* round window, warm key light behind the spawn point */
const roundTex=canvasTex(512,512,(g,w,h)=>{
  const c=w/2;g.beginPath();g.arc(c,c,c-6,0,TAU);g.clip();
  const gr=g.createRadialGradient(c,c,10,c,c,c);gr.addColorStop(0,'#fff8e0');gr.addColorStop(.6,'#ffe3a3');gr.addColorStop(1,'#e9b765');
  g.fillStyle=gr;g.fillRect(0,0,w,h);
  g.strokeStyle='#2a1a12';g.lineWidth=8;
  for(let i=0;i<12;i++){const a=i/12*TAU;g.beginPath();g.moveTo(c,c);g.lineTo(c+Math.cos(a)*c,c+Math.sin(a)*c);g.stroke();}
  [c*.78,c*.5,c*.22].forEach(r=>{g.beginPath();g.arc(c,c,r,0,TAU);g.stroke();});
  g.lineWidth=5;
  for(let i=0;i<3;i++){const a=i/3*TAU-Math.PI/2;g.beginPath();g.arc(c+Math.cos(a)*c*.1,c+Math.sin(a)*c*.1,c*.14,0,TAU);g.stroke();}
  for(let i=0;i<12;i++){const a=(i+.5)/12*TAU;g.beginPath();g.arc(c+Math.cos(a)*c*.64,c+Math.sin(a)*c*.64,14,0,TAU);g.stroke();}
});
let spot;
{
  const grp=new THREE.Group();grp.position.copy(onWall(90,R-.05));grp.position.y=5.3;grp.lookAt(0,5.3,0);
  const disc=new THREE.Mesh(new THREE.CircleGeometry(2.4,64),new THREE.MeshBasicMaterial({map:roundTex,transparent:true,color:0xffffff}));
  const rim=new THREE.Mesh(new THREE.TorusGeometry(2.4,.13,12,96),brass);
  grp.add(disc,rim);rotunda.add(grp);
  spot=new THREE.SpotLight(0xffe2ad,3.4,34,.55,.7,1);
  spot.shadow.mapSize.set(1024,1024);spot.shadow.bias=-.0004;spot.shadow.normalBias=.03;
  spot.position.copy(grp.position).multiplyScalar(.85);spot.position.y=5.3;
  spot.target.position.set(0,0,-3);rotunda.add(spot,spot.target);
}

/* sconces */
const flames=[];
[45,105,165,225,285,345].forEach(a=>{
  const p=onWall(a,R-.7);
  const g=new THREE.Group();g.position.set(p.x,2.9,p.z);g.lookAt(0,2.9,0);
  const arm=new THREE.Mesh(new THREE.CylinderGeometry(.05,.07,.5,8),brass);arm.rotation.x=Math.PI/2;arm.position.z=-.1;
  const cup=new THREE.Mesh(new THREE.CylinderGeometry(.12,.07,.14,12),brass);cup.position.set(0,.05,.15);
  const flame=new THREE.Mesh(new THREE.SphereGeometry(.09,10,10),new THREE.MeshBasicMaterial({color:0xffc070}));flame.position.set(0,.2,.15);
  arm.castShadow=cup.castShadow=true;
  g.add(arm,cup,flame);rotunda.add(g);flames.push({flame,seed:Math.random()*10});
});

/* glTF props. Wall pieces sit against the wall between pilasters; free-standing ones get a circular collider (checked in main.js move()).
   r is the distance from the centre of the room; models face +Z, so lookAt(centre) turns the front toward the room. */
const colliders=[];
function addProp(name,deg,r,collide){
  const m=instance(name);if(!m)return false;
  m.traverse(o=>{if(o.isMesh){o.castShadow=!/Glass/.test(o.material.name);o.receiveShadow=true;}});
  const p=onWall(deg,r);m.position.set(p.x,0,p.z);if(r)m.lookAt(0,0,0);rotunda.add(m);
  if(collide)colliders.push({x:p.x,z:p.z,r:collide});return true;
}
[0,60,120,180].forEach(a=>addProp('prop_bookshelf',a,9.25));
addProp('prop_relic_case',150,9.2);
addProp('prop_lectern',40,5.4,.75);
addProp('prop_globe',140,5.4,.8);

/* the central eye */
const eye=new THREE.Group();eye.position.y=1.9;rotunda.add(eye);
{
  if(!addProp('prop_pedestal',0,0)){
    const ped=new THREE.Mesh(new THREE.CylinderGeometry(.55,.85,1.1,24),darkWood);ped.position.y=.55;
    const band=new THREE.Mesh(new THREE.TorusGeometry(.72,.05,10,48),brass);band.rotation.x=Math.PI/2;band.position.y=1.08;
    ped.castShadow=band.castShadow=true;rotunda.add(ped,band);
  }
  const gold=new THREE.MeshBasicMaterial({color:0xffd27a});
  [[0,0],[1.1,0],[0,1.1]].forEach((r,i)=>{
    const t=new THREE.Mesh(new THREE.TorusGeometry(.5+i*.14,.025,8,64),gold);t.rotation.set(r[0],r[1],i*.7);t.castShadow=true;eye.add(t);
  });
  const core=new THREE.Mesh(new THREE.SphereGeometry(.17,20,20),new THREE.MeshBasicMaterial({color:0x9bffd0}));eye.add(core);
  const l=new THREE.PointLight(0xc8ffd8,.9,10,1.5);eye.add(l);
}

const hemi=new THREE.HemisphereLight(0xffe2bf,0x2a1810,.8);
const keyLight=new THREE.PointLight(0xffd9a0,.9,26,1.2);keyLight.position.set(0,H-.8,0);
rotunda.add(hemi,keyLight);

const setShadows=on=>{spot.castShadow=on;};
function updateRotunda(t){
  SHAFT_U.uTime.value=t;
  eye.children.forEach((c,i)=>{if(c.geometry&&c.geometry.type==='TorusGeometry'){c.rotation.x+=.004*(i+1);c.rotation.y+=.003*(3-i);}});
  eye.position.y=1.95+Math.sin(t*1.2)*.06;
  flames.forEach(f=>{const k=.85+.15*Math.sin(t*9+f.seed)*Math.sin(t*3.7+f.seed*2);f.flame.material.color.setRGB(1*k,.75*k,.44*k);f.flame.scale.set(k,.9+.3*k,k);});
}
rotunda.updateMatrixWorld(true);


export { colliders, rotunda, R, H, brass, darkWood, onWall, floorTex, updateRotunda, setShadows };
