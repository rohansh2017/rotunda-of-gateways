import * as THREE from 'three';
import { srgb, setSRGB } from './materials.js';
import { TAU, lerp, mulberry, canvasTex } from './util.js';
import { brass } from './rotunda.js';
import { instance } from './models.js';
import { REALMS } from './realms/catalog.js';
import { PORTAL_VS, PORTAL_FS } from './portal/shader.js';
import { buildSparks } from './portal/sparks.js';
import { runeLayers } from './portal/runes.js';
import { realmView, rotundaView, pump, isCapturing, realmExposure, rotundaExposure } from './portal/capture.js';

/* ---------- gate builder: window surface, frame, rune circles, sparks ---------- */
const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;
const placeholder=new THREE.WebGLCubeRenderTarget(1).texture; /* bound until a capture exists (uHave=0 then) */
function archPts(w,h,n){
  const p=[],y0=.6*h;p.push([-w/2,0],[-w/2,y0]);
  for(let i=1;i<=n;i++){const t=i/n;p.push([-(w/2)*(1-Math.pow(t,1.6)),y0+t*.4*h]);}
  for(let i=n-1;i>=1;i--){const t=i/n;p.push([(w/2)*(1-Math.pow(t,1.6)),y0+t*.4*h]);}
  p.push([w/2,y0],[w/2,0]);return p;
}
function resample(pts,M){
  const L=[0];for(let i=1;i<pts.length;i++)L.push(L[i-1]+Math.hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1]));
  const tot=L[L.length-1],out=[];let j=0;
  for(let k=0;k<M;k++){const d=tot*k/(M-1);while(j<L.length-2&&L[j+1]<d)j++;const f=(d-L[j])/((L[j+1]-L[j])||1);out.push([lerp(pts[j][0],pts[j+1][0],f),lerp(pts[j][1],pts[j+1][1],f)]);}
  return out;
}
const runeStrip=canvasTex(1024,128,(g,w,h)=>{
  const r=mulberry(21);g.strokeStyle='#fff';g.lineWidth=5;g.lineCap='round';g.lineJoin='round';
  const cw=h*.85,s=h*.27;
  for(let x=cw*.5;x<w-cw*.3;x+=cw){
    g.beginPath();const n=3+Math.floor(r()*3);
    for(let k=0;k<n;k++){const ax=x+(r()-.5)*s*2,ay=h/2+(r()-.5)*s*2.2;k?g.lineTo(ax,ay):g.moveTo(ax,ay);}
    g.stroke();
    if(r()<.55){g.beginPath();g.arc(x+(r()-.5)*s,h/2+(r()-.5)*s,s*.35,0,TAU);g.stroke();}
  }
});
const GATE_DIMS=[{w:4.4,h:4.4,cy:2.5},{w:3.2,h:5.0,cy:2.5},{w:3.0,h:4.6,cy:2.3}];
const stoneMat=new THREE.MeshStandardMaterial({color:srgb(0x3a2a22),roughness:.6,metalness:.25});

/* static frame around the opening: pushes meshes into g, tintable materials via glowMat/emis, animated parts into spinners.
   With a glTF frame (hasModel) only the animated/glow parts below are added. */
const runeMat=(emis,accent,map)=>{
  const m=new THREE.MeshStandardMaterial({color:srgb(0x120a07),roughness:.8,metalness:.1,emissive:srgb(accent),emissiveMap:map});emis.push(m);return m;
};
/* glTF UVs have v=0 at the image top, so the model's rune strip needs an unflipped copy of the canvas texture */
const runeStripGltf=runeStrip.clone();runeStripGltf.flipY=false;runeStripGltf.needsUpdate=true;
const FRAME_MODELS=['door_ring','door_arch','door_lintel'];
/* adds a clone of the shape's glTF frame; Glow -> the gate's tintable additive material, RuneBand -> animated rune emissive */
function addModelFrame(shape,g,glowMat,emis,accent){
  const m=instance(FRAME_MODELS[shape]);if(!m)return false;
  const swap=mt=>mt.name==='Glow'?glowMat(1):mt.name==='RuneBand'?runeMat(emis,accent,runeStripGltf):mt;
  m.traverse(o=>{if(!o.isMesh)return;o.castShadow=o.receiveShadow=true;o.material=Array.isArray(o.material)?o.material.map(swap):swap(o.material);});
  g.add(m);return true;
}
function buildFrame(shape,D,g,glowMat,emis,spinners,accent,hasModel){
  /* hasModel: a glTF frame already provides the static meshes, so only the animated/glow parts are added here */
  if(shape===0){ /* sling-ring: brass hoop with orbiting spark arcs */
    if(!hasModel){
      const hoop=new THREE.Mesh(new THREE.TorusGeometry(2.2,.15,18,110),brass);hoop.position.y=D.cy;g.add(hoop);
      const outer=new THREE.Mesh(new THREE.TorusGeometry(2.48,.05,10,110),brass);outer.position.y=D.cy;g.add(outer);
      for(let i=0;i<16;i++){const a=i/16*TAU;const t=new THREE.Mesh(new THREE.BoxGeometry(.08,.34,.1),brass);t.position.set(Math.cos(a)*2.34,D.cy+Math.sin(a)*2.34,0);t.rotation.z=a+Math.PI/2;g.add(t);}
    }
    [[2.05,1.3,.7],[1.9,1.1,-.9],[2.14,.8,1.3]].forEach(c=>{
      const arc=new THREE.Mesh(new THREE.TorusGeometry(c[0],.04,8,64,Math.PI*c[1]),glowMat(.95));arc.position.set(0,D.cy,.04);g.add(arc);spinners.push([arc,c[2]]);
    });
  }else if(shape===1){ /* gothic arch of dark stone with a bright keystone */
    if(!hasModel){
      const outer=archPts(D.w+.9,D.h+.55,20).map(p=>p[1]===0?[p[0],-.3]:p);
      const s=new THREE.Shape(outer.map(p=>new THREE.Vector2(p[0],p[1])));
      s.holes.push(new THREE.Path(archPts(D.w,D.h,20).map(p=>new THREE.Vector2(p[0],p[1]))));
      const geo=new THREE.ExtrudeGeometry(s,{depth:.5,bevelEnabled:false});geo.translate(0,0,-.25);
      g.add(new THREE.Mesh(geo,stoneMat));
    }
    const pts=archPts(D.w,D.h,24).map(p=>new THREE.Vector3(p[0],p[1],.27));
    const trim=new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts),160,.035,6),glowMat(1));g.add(trim);
    const gem=new THREE.Mesh(new THREE.OctahedronGeometry(.2),glowMat(1));gem.position.set(0,D.h+.12,.3);g.add(gem);spinners.push([gem,1.4,'y']);
    if(!hasModel)[-1,1].forEach(sx=>{const b=new THREE.Mesh(new THREE.BoxGeometry(.5,.3,.7),brass);b.position.set(sx*(D.w/2+.45),.15,0);g.add(b);});
  }else{ /* lintel with a band of glowing runes */
    const mat=hasModel?null:runeMat(emis,accent,runeStrip);
    [-1,1].forEach(sx=>{
      if(!hasModel){const p=new THREE.Mesh(new THREE.BoxGeometry(.5,D.h+.5,.7),stoneMat);p.position.set(sx*(D.w/2+.25),(D.h+.5)/2,0);g.add(p);}
      const st=new THREE.Mesh(new THREE.BoxGeometry(.06,D.h-.6,.04),glowMat(1));st.position.set(sx*(D.w/2+.25),D.h/2,.36);g.add(st);
    });
    if(hasModel)return;
    const lt=new THREE.Mesh(new THREE.BoxGeometry(D.w+1.5,.7,.8),[stoneMat,stoneMat,stoneMat,stoneMat,mat,stoneMat]);lt.position.set(0,D.h+.15,0);g.add(lt);
    const cap=new THREE.Mesh(new THREE.BoxGeometry(D.w+1.9,.18,.95),brass);cap.position.set(0,D.h+.58,0);g.add(cap);
    const step=new THREE.Mesh(new THREE.BoxGeometry(D.w+1.3,.12,1.3),stoneMat);step.position.set(0,.06,.35);g.add(step);
  }
}


/* frame glow: additive accent whose brightness varies irregularly along the metal, like heated wire */
const glowTime={value:0};
function glowMaterial(accent,a){
  const m=new THREE.MeshBasicMaterial({color:srgb(accent),transparent:true,opacity:a||1,blending:THREE.AdditiveBlending,depthWrite:false});
  m.onBeforeCompile=sh=>{
    sh.uniforms.uT=glowTime;
    sh.vertexShader='varying vec3 vGP;\n'+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvGP=position;');
    sh.fragmentShader='varying vec3 vGP;uniform float uT;\n'+sh.fragmentShader.replace('#include <color_fragment>',
      '#include <color_fragment>\nfloat gn=sin(vGP.x*9.+uT*1.7)*sin(vGP.y*7.-uT*1.3)*.5+.5;diffuseColor.rgb*=.5+1.2*gn;');
  };
  return m;
}

function buildGate(shape,accent,tex,opts){
  opts=opts||{};
  const D=GATE_DIMS[shape],g=new THREE.Group();
  const accentNow=srgb(accent),accentTo=srgb(accent);
  /* a return ring is built with floorRing:false; it looks into the rotunda through the door of the realm it sits in */
  const isReturn=opts.floorRing===false,ownRealm=REALMS.findIndex(r=>r.accent===accent);
  const mk=()=>({value:placeholder}),rot=()=>({value:new THREE.Matrix3()});
  const u={uTime:{value:0},uMix:{value:0},uHover:{value:0},uSel:{value:0},uFlash:{value:0},uLow:{value:0},uCy:{value:D.cy},uRadius:{value:isReturn?12:20},
    uHaveA:{value:0},uHaveB:{value:0},uMultA:{value:1},uMultB:{value:1},uDims:{value:new THREE.Vector2(D.w,D.h)},uEye:{value:new THREE.Vector3(0,1.7,isReturn?-.6:-2.5)} /* closer eye = wider view through the ring */,
    uCam:{value:new THREE.Vector3()},uAccent:{value:srgb(accent)},uShape:{value:shape},uCubeA:mk(),uCubeB:mk(),uRotA:rot(),uRotB:rot(),uTexA:{value:tex},uTexB:{value:tex}};
  const portal=new THREE.Mesh(new THREE.PlaneGeometry(D.w,D.h),new THREE.ShaderMaterial({uniforms:u,vertexShader:PORTAL_VS,fragmentShader:PORTAL_FS,side:THREE.DoubleSide,toneMapped:false}));
  portal.position.y=D.cy;g.add(portal);
  const basics=[],emis=[],spinners=[];
  const glowMat=a=>{const m=glowMaterial(accent,a);basics.push(m);return m;};
  buildFrame(shape,D,g,glowMat,emis,spinners,accent,addModelFrame(shape,g,glowMat,emis,accent));

  if(opts.floorRing!==false)runeLayers().forEach((L,k)=>{
    const rm=new THREE.MeshBasicMaterial({map:L.tex,color:srgb(accent),transparent:true,opacity:.8,blending:THREE.AdditiveBlending,depthWrite:false});basics.push(rm);
    const fr=new THREE.Mesh(new THREE.CircleGeometry(2.4,64),rm);fr.rotation.x=-Math.PI/2;fr.position.set(0,.03+k*.004,2.5);g.add(fr);spinners.push([fr,L.speed,'z']);
  });
  const light=new THREE.PointLight(srgb(accent),1,9,1.6);light.position.set(0,2.5,1.4);g.add(light);

  let outline;
  if(shape===0){const a=[];for(let i=0;i<=256;i++){const t=i/256*TAU;a.push([Math.cos(t)*2.2,D.cy+Math.sin(t)*2.2]);}outline=resample(a,240);}
  else if(shape===1)outline=resample(archPts(D.w,D.h,24),240);
  else outline=resample([[-D.w/2,0],[-D.w/2,D.h],[D.w/2,D.h],[D.w/2,0]],240);
  const sparks=buildSparks(outline,accentNow,opts.sparks?opts.sparks*3:700);g.add(sparks);

  /* two view slots (A = current, B = incoming during the iris); each holds a captured view or null */
  const slots=[null,null],inv=new THREE.Matrix4();
  let clock=0,flash=0,lowNow=null,trans=null,burstE=0;
  const motion=reduceMotion?.25:1;
  function bindSlot(k){
    const v=slots[k],S=k?'B':'A';
    u['uCube'+S].value=v?v.tex:placeholder;u['uHave'+S].value=v&&v.ready?1:0;
    if(v){u['uRot'+S].value.copy(v.rot);
      const sceneE=isReturn?realmExposure(ownRealm):rotundaExposure();u['uMult'+S].value=v.mult/sceneE;}
  }
  /* the render hook: runs inside the main renderer.render, with the real renderer and camera */
  portal.onBeforeRender=(renderer,scene,camera)=>{
    if(isCapturing())return;
    pump(renderer,scene);
    const low=renderer.toneMapping!==THREE.NoToneMapping;
    if(low!==lowNow){lowNow=low;u.uLow.value=low?1:0;sparks.geometry.instanceCount=Math.round(sparks.userData.count*(low?.5:1)*(reduceMotion?.4:1));}
    inv.copy(g.matrixWorld).invert();u.uCam.value.copy(camera.position).applyMatrix4(inv);
    bindSlot(0);bindSlot(1);
  };
  const setView=(k,v)=>{slots[k]=v;};
  if(isReturn&&ownRealm>=0)setView(0,rotundaView(REALMS[ownRealm].door,2));

  const gate={group:g,portal,u,dims:D,halfW:D.w/2-.2,light,shape,accent:accentNow,accentTo,
    setAccent(c){setSRGB(accentTo,c);},
    /* show realm ri in this gate; animated as an iris with a spark burst unless instant or reduced motion */
    setRealm(ri,instant){
      if(!slots[0]||instant){setView(0,realmView(ri,1));u.uMix.value=0;trans=null;u.uTexA.value=u.uTexB.value=tex;return;}
      if(trans){setView(0,slots[1]);}
      setView(1,realmView(ri,1));
      if(reduceMotion){setView(0,slots[1]);setView(1,null);u.uMix.value=0;return;}
      trans={t:0};gate.burst();
    },
    burst(){if(!reduceMotion){flash=1;burstE=1;}},
    update(t,dt,boost){
      boost=boost||0;clock+=dt*motion;glowTime.value=clock;
      accentNow.lerp(accentTo,1-Math.exp(-dt*3));
      flash=Math.max(0,flash-dt*1.4);burstE=Math.max(0,burstE-dt*.9);
      if(trans){trans.t+=dt/.9;const e=Math.min(trans.t,1);u.uMix.value=e*e*(3-2*e);
        if(trans.t>=1){setView(0,slots[1]);setView(1,null);u.uMix.value=0;trans=null;}}
      u.uTime.value=clock;u.uFlash.value=flash;u.uAccent.value.copy(accentNow);
      sparks.material.uniforms.uTime.value=clock;sparks.material.uniforms.uBurst.value=Math.min(1,burstE+boost*.35);
      basics.forEach(m=>m.color.copy(accentNow));emis.forEach(m=>m.emissive.copy(accentNow));
      light.color.copy(accentNow);light.intensity=.85+boost*.7+flash*1.5+.12*Math.sin(clock*5+shape);
      spinners.forEach(s=>{s[0].rotation[s[2]||'z']+=dt*s[1]*motion;});
    }};
  return gate;
}

export { archPts, resample, runeStrip, GATE_DIMS, stoneMat, buildGate, buildFrame };
