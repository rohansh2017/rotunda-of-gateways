/* The sorcerer: a skinned, lofted body (see loft.js) on a 17 bone rig, animated procedurally.
   Legs use two-bone IK with feet locked in world space while planted (no skating); the gait phase comes from
   gait.js and is driven by distance. Height 1.8 m, eyes at 1.7 m. The model faces +z; the group is turned by yaw+PI.
   Draw calls: 5 skinned meshes + cloak + collar + blob shadow. */
import * as THREE from 'three';
import { srgb } from '../materials.js';
import { Parts, loft, blob, chain, sm } from './loft.js';
import { createCloak } from './cloak.js';

const V3=THREE.Vector3,Q=THREE.Quaternion,PI=Math.PI;
const L1=.43,L2=.41,ANK=.09,BALL=.16,HEEL=.07,HIP_X=.09,REST_Y=.93;
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const damp=(c,t,k,dt)=>t+(c-t)*Math.exp(-k*dt);
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const C=hex=>srgb(hex).toArray();
const NAMES=['hips','spine','chest','neck','head','uArmL','fArmL','handL','uArmR','fArmR','handR','thighL','shinL','footL','thighR','shinR','footR'];
const IX={};NAMES.forEach((n,i)=>IX[n]=i);

function buildBones(){
  const root=new THREE.Group(),b={},mk=(n,parent,x,y,z)=>{const o=new THREE.Bone();o.name=n;o.position.set(x,y,z);parent.add(o);b[n]=o;return o;};
  mk('hips',root,0,REST_Y,0);mk('spine',b.hips,0,.15,0);mk('chest',b.spine,0,.19,0);mk('neck',b.chest,0,.20,0);mk('head',b.neck,0,.09,0);
  for(const [s,k] of [[1,'L'],[-1,'R']]){
    mk('uArm'+k,b.chest,.215*s,.13,0);mk('fArm'+k,b['uArm'+k],0,-.28,0);mk('hand'+k,b['fArm'+k],0,-.27,0);
    mk('thigh'+k,b.hips,HIP_X*s,0,0);mk('shin'+k,b['thigh'+k],0,-L1,0);mk('foot'+k,b['shin'+k],0,-L2,0);
  }
  return {root,b};
}

/* ---------- geometry (rest pose, world axes: y up, +z forward, +x the character's left) ---------- */
function buildParts(){
  const skin=new Parts(),cloth=new Parts(),leather=new Parts(),dark=new Parts(),collar=new Parts();
  const SKIN=C(0xe0b08e),NAVY=C(0x2f5f9a),TROUSER=C(0x4a4a55),BOOT=C(0x4a2c1c),SOLE=C(0x120c09),BELT=C(0x4a2f1d),GOLD=C(0xc9a24b),
        SASH=C(0xb0793a),HAIR=C(0x2a201b),GREY=C(0x8d8b8c),RED=C(0xa8141c),LIP=C(0x8a4a40);
  const torsoSkin=(x,y)=>chain(y,[IX.hips,IX.spine,IX.chest,IX.neck,IX.head],[1.02,1.2,1.46,1.56],[.07,.07,.04,.03]);
  const arm=s=>(x,y,z)=>{const k=s>0?'L':'R',w=chain(-y,[IX['uArm'+k],IX['fArm'+k],IX['hand'+k]],[-1.12,-.85],[.05,.035]);
    const top=sm(1.38,1.47,y)*.55;return top>0?[[IX.chest,top],...w.map(e=>[e[0],e[1]*(1-top)])]:w;};
  const leg=s=>(x,y,z)=>{const k=s>0?'L':'R';return chain(-y,[IX['thigh'+k],IX['shin'+k],IX['foot'+k]],[-.5,-ANK],[.07,.045]);};
  const Xrot=new THREE.Matrix4().makeRotationX(PI/2);
  /* tunic with soft folds, gold neck trim */
  const folds=(th,y)=>1+.011*Math.sin(th*5+y*13)*sm(1.15,.85,y)+.006*Math.sin(th*9-y*20);
  loft(cloth,[{y:.80,rx:.19,rz:.128},{y:.9,rx:.176,rz:.12},{y:1.0,rx:.158,rz:.105},{y:1.1,rx:.165,rz:.108},{y:1.22,rx:.186,rz:.116},
    {y:1.32,rx:.2,rz:.12},{y:1.40,rx:.205,rz:.112},{y:1.445,rx:.14,rz:.08},{y:1.485,rx:.062,rz:.058}],{n:20,color:NAVY,skin:torsoSkin,bump:folds});
  loft(leather,[{y:1.462,rx:.066,rz:.066},{y:1.485,rx:.066,rz:.066}],{n:14,sub:1,color:GOLD,skin:torsoSkin});
  /* belt, sash, knot and tails */
  loft(leather,[{y:.9,rx:.172,rz:.114},{y:.915,rx:.18,rz:.121},{y:.945,rx:.18,rz:.121},{y:.96,rx:.172,rz:.114}],{n:20,sub:1,color:BELT,skin:torsoSkin});
  blob(leather,[0,.93,.122],[.03,.024,.012],{color:GOLD,skin:torsoSkin});
  loft(cloth,[{y:.955,rx:.168,rz:.112},{y:.98,rx:.176,rz:.118},{y:1.02,rx:.177,rz:.12},{y:1.05,rx:.166,rz:.11}],{n:20,color:SASH,skin:torsoSkin,bump:(th,y)=>1+.012*Math.sin(th*7)+.01*Math.sin(y*90)});
  blob(cloth,[.14,1.0,.105],[.04,.035,.03],{color:SASH,skin:()=>[[IX.hips,1]]});
  for(const [s,x,z] of [[1,.19,.085],[1,.205,.05],[-1,-.19,.085]]){
    loft(cloth,[{y:.62,rx:.022,rz:.006,cx:x,cz:z},{y:.74,rx:.026,rz:.006,cx:x,cz:z},{y:.88,rx:.024,rz:.007,cx:x,cz:z},{y:1.0,rx:.018,rz:.008,cx:x*.8,cz:z}],
      {n:8,color:SASH,skin:(px,y)=>{const t=sm(.92,.7,y)*.85;return [[IX.hips,1-t],[s>0?IX.thighL:IX.thighR,t]];}});
  }
  for(const s of [1,-1]){
    const k=s>0?'L':'R',cx=.215*s;
    /* sleeve + cuff */
    loft(cloth,[{y:1.47,rx:.0,rz:0,cx},{y:1.462,rx:.04,rz:.04,cx},{y:1.425,rx:.066,rz:.064,cx},{y:1.3,rx:.058,rz:.056,cx},{y:1.12,rx:.047,rz:.046,cx},{y:1.0,rx:.046,rz:.044,cx},{y:.89,rx:.042,rz:.04,cx}],
      {n:14,color:NAVY,skin:arm(s),bump:(th,y)=>1+.013*Math.sin(th*4+y*26)*sm(1.28,1.1,y)});
    loft(leather,[{y:.955,rx:.05,rz:.049,cx},{y:.94,rx:.052,rz:.051,cx},{y:.88,rx:.049,rz:.047,cx},{y:.865,rx:.044,rz:.042,cx}],{n:14,sub:1,color:BELT,skin:arm(s)});
    loft(leather,[{y:.958,rx:.05,rz:.049,cx},{y:.964,rx:.05,rz:.049,cx}],{n:14,sub:1,color:GOLD,skin:arm(s)});
    /* hand: palm, four fingers, thumb */
    blob(skin,[cx,.815,.003],[.036,.04,.017],{color:SKIN,skin:arm(s)});
    [[-.026,.07],[-.009,.082],[.009,.077],[.026,.06]].forEach(([fx,len])=>{
      const x=cx+fx*s,y0=.79;
      loft(skin,[{y:y0,rx:.0085,rz:.009,cx:x},{y:y0-len*.4,rx:.0082,rz:.0085,cx:x,cz:.005},{y:y0-len*.75,rx:.0074,rz:.0076,cx:x,cz:.016},{y:y0-len,rx:0,rz:0,cx:x,cz:.026}],{n:8,sub:2,color:SKIN,skin:arm(s)});
    });
    const M=new THREE.Matrix4().makeTranslation(cx-.034*s,.835,.012).multiply(new THREE.Matrix4().makeRotationZ(-s*.4)).multiply(new THREE.Matrix4().makeRotationX(-.55));
    loft(skin,[{y:0,rx:.012,rz:.012},{y:-.03,rx:.0115,rz:.011,cx:0,cz:.004},{y:-.06,rx:.0095,rz:.009,cz:.01},{y:-.078,rx:0,rz:0,cz:.016}],{n:8,sub:2,m:M,color:SKIN,skin:arm(s)});
    /* trousers, boot shaft, boot foot */
    const hx=HIP_X*s;
    loft(cloth,[{y:.96,rx:.098,rz:.104,cx:hx},{y:.85,rx:.098,rz:.102,cx:hx},{y:.7,rx:.083,rz:.085,cx:hx},{y:.55,rx:.066,rz:.07,cx:hx},{y:.5,rx:.062,rz:.066,cx:hx},{y:.4,rx:.06,rz:.063,cx:hx}],
      {n:14,color:TROUSER,skin:leg(s),bump:(th,y)=>1+.012*Math.sin(th*3+y*20)*sm(.45,.55,y)});
    loft(leather,[{y:.455,rx:.07,rz:.073,cx:hx},{y:.435,rx:.067,rz:.07,cx:hx},{y:.3,rx:.058,rz:.061,cx:hx},{y:.16,rx:.05,rz:.057,cx:hx},{y:.07,rx:.05,rz:.058,cx:hx}],
      {n:14,color:BOOT,skin:leg(s),bump:(th,y)=>1+.01*Math.sin(y*60)*sm(.36,.2,y)});
    loft(leather,[{y:.46,rx:.07,rz:.073,cx:hx},{y:.452,rx:.072,rz:.075,cx:hx}],{n:14,sub:1,color:GOLD,skin:leg(s)});
    loft(leather,[{y:-.09,rx:0,rz:0,cx:0,cz:-.04},{y:-.075,rx:.03,rz:.032,cz:-.043},{y:-.04,rx:.044,rz:.042,cz:-.045},{y:.06,rx:.05,rz:.043,cz:-.046},{y:.14,rx:.047,rz:.04,cz:-.04},{y:.2,rx:.036,rz:.03,cz:-.03},{y:.225,rx:0,rz:0,cz:-.022}],
      {n:14,m:new THREE.Matrix4().makeTranslation(hx,0,0).multiply(Xrot),color:(x,y)=>y<.016?SOLE:BOOT,skin:()=>[[s>0?IX.footL:IX.footR,1]]});
  }
  /* neck, head, face */
  loft(skin,[{y:1.43,rx:.054,rz:.054},{y:1.5,rx:.048,rz:.05},{y:1.57,rx:.046,rz:.05,cz:.008},{y:1.6,rx:.046,rz:.05,cz:.008}],{n:12,color:SKIN,skin:torsoSkin});
  const head=[{y:1.55,rx:.0,rz:0,cz:.045},{y:1.556,rx:.026,rz:.03,cz:.045},{y:1.572,rx:.05,rz:.062,cz:.034},{y:1.6,rx:.068,rz:.084,cz:.016},{y:1.64,rx:.078,rz:.094,cz:.007},
    {y:1.69,rx:.082,rz:.1,cz:0},{y:1.74,rx:.078,rz:.098,cz:-.004},{y:1.785,rx:.058,rz:.08,cz:-.01},{y:1.812,rx:.028,rz:.045,cz:-.012},{y:1.82,rx:0,rz:0,cz:-.012}];
  loft(skin,head,{n:20,color:SKIN,skin:torsoSkin});
  blob(skin,[0,1.655,.099],[.012,.021,.016],{color:SKIN,skin:torsoSkin});
  for(const s of [1,-1]){
    blob(skin,[.083*s,1.68,-.005],[.008,.022,.014],{color:SKIN,skin:torsoSkin});
    blob(dark,[.035*s,1.693,.092],[.011,.007,.006],{color:C(0x1a1210),skin:torsoSkin});
    blob(dark,[.035*s,1.716,.092],[.021,.0045,.007],{color:HAIR,skin:torsoSkin});
  }
  blob(dark,[0,1.607,.089],[.02,.004,.005],{color:LIP,skin:torsoSkin});
  /* hair slicked back, grey at the temples, short goatee */
  const hairRings=[{y:1.6,rx:.07,rz:.09,cz:-.015,gap:2.3},{y:1.64,rx:.086,rz:.104,cz:.0,gap:1.75},{y:1.69,rx:.09,rz:.108,cz:-.002,gap:1.5},{y:1.725,rx:.088,rz:.107,cz:-.004,gap:.95},
    {y:1.765,rx:.07,rz:.092,cz:-.01,gap:.45},{y:1.805,rx:.04,rz:.058,cz:-.014,gap:.1},{y:1.827,rx:0,rz:0,cz:-.014}];
  loft(dark,hairRings,{n:18,color:(x,y)=>Math.abs(x)>.05&&y<1.74?GREY:HAIR,skin:torsoSkin,bump:th=>1+.012*Math.sin(th*11)});
  blob(dark,[0,1.558,.062],[.02,.022,.013],{color:HAIR,skin:torsoSkin});
  blob(dark,[0,1.598,.09],[.026,.006,.007],{color:HAIR,skin:torsoSkin});
  /* tall cloak collar, open at the front */
  loft(collar,[{y:1.42,rx:.12,rz:.108,cz:-.02,gap:1.15},{y:1.5,rx:.135,rz:.118,cz:-.03,gap:1.0},{y:1.58,rx:.15,rz:.125,cz:-.04,gap:1.05},{y:1.63,rx:.158,rz:.128,cz:-.05,gap:1.15}],
    {n:16,color:C(0xa8141c),skin:(x,y)=>chain(y,[IX.chest,IX.neck,IX.head],[1.47,1.7],[.05,.03]),bump:(th,y)=>1+.02*Math.sin(th*7)*sm(1.45,1.6,y)});
  return {skin,cloth,leather,dark,collar};
}

function makeMaterials(){
  const std=(o)=>{const m=new THREE.MeshStandardMaterial({vertexColors:true,skinning:true,envMapIntensity:.25,...o});m.userData.keepEnv=true;return m;};
  const lining=srgb(0x6b0f16).toArray().map(v=>v.toFixed(4)).join(',');
  const cloakMat=skinning=>{
    const m=std({roughness:.7,metalness:0,side:THREE.DoubleSide,skinning});
    m.onBeforeCompile=sh=>{ /* the inside of the cloak is a darker lining */
      sh.fragmentShader=sh.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\n if(!gl_FrontFacing) diffuseColor.rgb=vec3('+lining+');');
    };
    return m;
  };
  /* r128 builds one program per material, so the skinned collar and the plain cloth mesh need their own copies */
  return {skin:std({roughness:.62}),cloth:std({roughness:.86}),leather:std({roughness:.48,metalness:.12}),dark:std({roughness:.55}),cloak:cloakMat(true),cloakSim:cloakMat(false)};
}

function blobTexture(){
  const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d'),gr=g.createRadialGradient(32,32,0,32,32,32);
  gr.addColorStop(0,'rgba(0,0,0,.8)');gr.addColorStop(.55,'rgba(0,0,0,.35)');gr.addColorStop(1,'rgba(0,0,0,0)');g.fillStyle=gr;g.fillRect(0,0,64,64);
  return new THREE.CanvasTexture(c);
}

/* ---------- the avatar ---------- */
function createAvatar(){
  const {root,b:bones}=buildBones(),group=new THREE.Group();group.add(root);
  group.updateMatrixWorld(true);
  const skeleton=new THREE.Skeleton(NAMES.map(n=>bones[n]));
  const parts=buildParts(),mats=makeMaterials(),meshes=[];
  for(const k of ['skin','cloth','leather','dark','collar']){
    const m=new THREE.SkinnedMesh(parts[k].geometry(),k==='collar'?mats.cloak:mats[k]);
    m.frustumCulled=false;m.castShadow=true;m.bind(skeleton,m.matrixWorld);meshes.push(m);
  }
  const cloak=createCloak(bones,group);cloak.mesh.material=mats.cloakSim;
  const blob=new THREE.Mesh(new THREE.PlaneGeometry(1.5,1.5),new THREE.MeshBasicMaterial({map:blobTexture(),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,opacity:.5}));
  blob.rotation.x=-PI/2;blob.position.y=.02;blob.renderOrder=1;
  const holder=new THREE.Group();holder.add(group,cloak.mesh,blob,...meshes); /* skinned meshes stay at the origin: the bones already carry the group transform */
  const allMats=[...Object.values(mats)];

  const feet=[0,1].map(i=>({G:new V3(),fy:0,swinging:false,lift:new V3(),thLift:0,th:0,settle:null,planted:true,contact:null,ball:new V3(),heel:new V3()}));
  const st={yaw:0,turning:false,wasMoving:false,Y:.9,init:false,moving:false};
  const P=new V3(),fwd=new V3(),left=new V3(),tmp=new V3(),tmp2=new V3(),dirW=new V3(),vel=new V3();
  const qa=new Q(),qb=new Q(),qc=new Q(),qd=new Q(),M=new THREE.Matrix4(),X=new V3(),Yv=new V3(),Z=new V3(),Hh=new V3(),Aa=new V3(),Kk=new V3(),pole=new V3(),pq=new Q();
  const ground=(i,p)=>p.set(0,0,0);

  const basis=(yaw)=>{fwd.set(-Math.sin(yaw),0,-Math.cos(yaw));left.set(-Math.cos(yaw),0,Math.sin(yaw));};
  const homeOf=(i,out,yaw)=>{basis(yaw);return out.copy(P).addScaledVector(left,i?-.105:.105);};

  /* ankle target for a foot, including heel-raise around the ball of the foot */
  function ankleOf(f,out){
    const ff=tmp2.set(-Math.sin(f.fy),0,-Math.cos(f.fy)),th=Math.max(f.th,0),w=f.swinging?1-sm(0,.35,f.u||0):1;
    const t=th*w;out.copy(f.G);
    out.addScaledVector(ff,ANK*Math.sin(t)+BALL*(1-Math.cos(t)));out.y+=ANK*Math.cos(t)+BALL*Math.sin(t);
    return out;
  }
  function solveLeg(i,f,A){
    const th=bones[i?'thighR':'thighL'],sh=bones[i?'shinR':'shinL'],ft=bones[i?'footR':'footL'];
    Hh.setFromMatrixPosition(th.matrixWorld);
    Yv.copy(A).sub(Hh);let d=Yv.length();Yv.divideScalar(d||1);d=Math.min(d,(L1+L2)*.9995);Aa.copy(Hh).addScaledVector(Yv,d);
    const a=(L1*L1-L2*L2+d*d)/(2*d),h=Math.sqrt(Math.max(L1*L1-a*a,1e-5));
    pole.set(-Math.sin(f.fy+(i?.12:-.12)),0,-Math.cos(f.fy+(i?.12:-.12)));
    pole.addScaledVector(Yv,-pole.dot(Yv)).normalize();
    Kk.copy(Hh).addScaledVector(Yv,a).addScaledVector(pole,h);
    const mk=(top,bot,out)=>{Yv.copy(top).sub(bot).normalize();Z.copy(pole).addScaledVector(Yv,-pole.dot(Yv)).normalize();X.crossVectors(Yv,Z);out.setFromRotationMatrix(M.makeBasis(X,Yv,Z));};
    mk(Hh,Kk,qa);mk(Kk,Aa,qb);
    bones.hips.getWorldQuaternion(pq);th.quaternion.copy(pq).invert().multiply(qa);
    sh.quaternion.copy(qa).invert().multiply(qb);
    qc.setFromAxisAngle(tmp.set(0,1,0),f.fy+PI);qd.setFromAxisAngle(tmp.set(1,0,0),f.th);qc.multiply(qd);
    ft.quaternion.copy(qb).invert().multiply(qc);
  }

  /* ctx: {x,z,yaw,pitch,vx,vz,gait,dt,t} */
  function update(c){
    const dt=Math.max(c.dt,1e-4),g=c.gait,speed=Math.hypot(c.vx,c.vz),moving=speed>.4&&g.speed>.3;
    P.set(c.x,0,c.z);
    if(!st.init){st.init=true;st.yaw=c.yaw;feet.forEach((f,i)=>{homeOf(i,f.G,c.yaw);f.fy=c.yaw;f.swinging=false;f.settle=null;});cloak.reset();}
    /* body yaw: follows the view while moving, turns on the spot with a dead zone (feet then re-step) */
    const dy=wrap(c.yaw-st.yaw);
    if(moving)st.yaw+=dy*(1-Math.exp(-dt/.09));
    else{if(Math.abs(dy)>.8)st.turning=true;if(Math.abs(dy)<.12)st.turning=false;if(st.turning)st.yaw+=dy*(1-Math.exp(-dt/.2));}
    const yaw=st.yaw;basis(yaw);
    dirW.set(speed>.01?c.vx/speed:fwd.x,0,speed>.01?c.vz/speed:fwd.z);
    /* start / stop transitions */
    if(moving&&!st.wasMoving){
      const f0=tmp.copy(feet[0].G).sub(P).dot(dirW),f1=tmp.copy(feet[1].G).sub(P).dot(dirW);
      g.phase=f0>=f1?.06:.56;feet.forEach(f=>{f.settle=null;f.swinging=false;});
    }
    if(!moving&&st.wasMoving)feet.forEach(f=>{if(f.swinging){f.swinging=false;f.settle={t:clamp(f.u||0,0,.6)*.25,dur:.25,from:f.G.clone(),fy0:f.fy,thLift:f.th};}});
    st.wasMoving=moving;
    const beta=g.beta,run=g.run,Hsw=(.06+.06*run)*clamp(speed/2,.5,1);
    feet.forEach((f,i)=>{
      const home=homeOf(i,tmp,yaw);
      if(moving){
        const ph=(g.phase+i*.5)%1;f.fy=yaw;
        if(ph<beta){f.swinging=false;f.th=sm(.62,1,ph/beta)*(.5+.45*run)*clamp(speed/2,0,1);}
        else{
          const u=(ph-beta)/(1-beta);
          if(!f.swinging){f.swinging=true;f.lift.copy(f.G);f.thLift=f.th;}
          const T=tmp2.copy(P).addScaledVector(dirW,Math.min(beta*g.L*.5,.55)).addScaledVector(left,i?-.105:.105);
          const e=u*u*(3-2*u);f.u=u;f.G.copy(f.lift).lerp(T,e);f.G.y=Hsw*Math.sin(PI*Math.pow(u,.8));
          f.th=f.thLift*(1-sm(0,.45,u))-.2*Math.sin(PI*clamp((u-.5)*2,0,1));
        }
      }else if(f.settle){
        const s=f.settle;s.t+=dt;const u=clamp(s.t/s.dur,0,1),e=u*u*(3-2*u);
        f.G.copy(s.from).lerp(home,e);f.G.y=.05*Math.sin(PI*u);f.fy=s.fy0+wrap(yaw-s.fy0)*e;f.th=s.thLift*(1-e);f.u=u;f.swinging=false;
        if(u>=1){f.settle=null;f.G.y=0;f.th=0;}
      }else{
        f.th=damp(f.th,0,20,dt);
        const other=feet[1-i],err=Math.hypot(f.G.x-home.x,f.G.z-home.z),yerr=Math.abs(wrap(f.fy-yaw));
        if((err>.13||yerr>.55)&&!other.settle&&(i===0||!(Math.hypot(other.G.x-P.x,other.G.z-P.z)>.45))){
          f.settle={t:0,dur:.27,from:f.G.clone(),fy0:f.fy,thLift:f.th};
        }
      }
    });
    /* pelvis height from the planted feet: legs stay slightly bent, the hip drops when the feet are far apart */
    const reach=(L1+L2)*(.975+.02*run);let Y=1e9;
    feet.forEach((f,i)=>{
      if(f.swinging||f.settle){return;}
      ankleOf(f,Aa);const hx=P.x+left.x*(i?-HIP_X:HIP_X),hz=P.z+left.z*(i?-HIP_X:HIP_X),dh=Math.min(Math.hypot(Aa.x-hx,Aa.z-hz),reach-.2);
      Y=Math.min(Y,Aa.y+Math.sqrt(reach*reach-dh*dh));
    });
    const stepU=(g.phase*2)%1;
    if(Y>1e8)Y=.905+(moving?.03*run:0);
    else if(moving)Y+=.05*run*Math.sin(PI*stepU);
    st.Y=damp(st.Y,Math.min(Y,.915),50,dt);
    const side=clamp(((feet[0].planted?1:0)),0,1);
    /* body pose */
    const fL=tmp.copy(feet[0].G).sub(P).dot(fwd),fR=tmp2.copy(feet[1].G).sub(P).dot(fwd);
    const ndiff=clamp((fR-fL)/Math.max(beta*g.L,.6),-1.2,1.2),mv=g.move;
    const lat=(feet[0].swinging||feet[0].settle?0:1)*-.0+((feet[0].swinging?0:1)-(feet[1].swinging?0:1))*.5*.03;
    const lean=clamp(run*.2+g.accel*.006,-.1,.3)*(c.back?-.3:1)+(mv>.1?.03:0);
    const sideV=c.vx*left.x+c.vz*left.z,roll=clamp(-sideV*.012,-.07,.07);
    const tw=clamp((fL-fR)*.22,-.25,.25);
    bones.hips.position.set(lat,st.Y,0);bones.hips.rotation.set(0,tw,-lat*1.5);
    bones.spine.rotation.set(lean*.5,-tw*.9,roll*.5);bones.chest.rotation.set(lean*.5,-tw*.9,roll*.5);
    const br=Math.sin(c.t*1.5)*(1-mv*.6),pit=c.pitch,body=wrap(c.yaw-yaw);
    bones.chest.scale.set(1+.012*br,1+.01*br,1+.016*br);
    bones.neck.rotation.set(-pit*.25-lean*.4,clamp(body,-1.2,1.2)*.35,-roll*.3);bones.head.rotation.set(-pit*.4+lean*.3,clamp(body,-1.2,1.2)*.45,0);
    /* arms: opposite to the legs, elbows bend with speed */
    for(const [s,k] of [[1,'L'],[-1,'R']]){
      const sw=(s>0?1:-1)*ndiff*(.2+.35*mv)*(1+.9*run)*.5*1.0,abd=.09+.1*run*mv+(s>0?1:1)*.0;
      const swing=(s>0?ndiff:-ndiff)*(.18+.4*mv)*(1+.8*run),bend=.14+.3*mv+run*1.0+Math.max(0,swing)*.3*(1-run);
      bones['uArm'+k].rotation.set(-swing+.04*br,0,abd*s*(s>0?1:1)*1);bones['uArm'+k].rotation.z=abd*s*1;
      bones['fArm'+k].rotation.set(-bend,0,0);bones['hand'+k].rotation.set(-.12,0,0);
    }
    holder.position.set(0,0,0);group.position.set(c.x,0,c.z);group.rotation.y=yaw+PI;group.updateMatrixWorld(true);
    feet.forEach((f,i)=>{solveLeg(i,f,ankleOf(f,Aa.clone()));});
    group.updateMatrixWorld(true);skeleton.update();
    /* cloak */
    vel.set(c.vx,0,c.vz);cloak.update(c.dt,vel,left);
    blob.position.set(c.x,.02,c.z);
    /* foot contact points, for the slide test */
    feet.forEach((f,i)=>{
      const ft=bones[i?'footR':'footL'];f.ball.set(0,-ANK,BALL).applyMatrix4(ft.matrixWorld);f.heel.set(0,-ANK,-HEEL).applyMatrix4(ft.matrixWorld);
      f.planted=!f.swinging&&!f.settle;f.contact=f.ball.y<f.heel.y?'ball':'heel';
    });
  }
  /* keep: a seamless gate crossing, the pose carries over (see carry) instead of being rebuilt */
  function attach(scene,keep){if(holder.parent&&holder.parent!==scene)holder.parent.remove(holder);if(holder.parent!==scene)scene.add(holder);if(!keep)st.init=false;}
  /* the whole world was moved by matrix T (a yaw by dy plus a shift): move the planted feet and the body yaw with it */
  function carry(T,dy){
    st.yaw+=dy;
    feet.forEach(f=>{f.G.applyMatrix4(T);f.fy+=dy;if(f.lift)f.lift.applyMatrix4(T);if(f.settle){f.settle.from.applyMatrix4(T);f.settle.fy0+=dy;}});
    cloak.reset();
  }
  /* look: 'full' | 'ghost' (invisible, still casts its shadow: first person) */
  function setLook(look,low){
    const ghost=look==='ghost';
    allMats.forEach(m=>{m.colorWrite=!ghost;m.depthWrite=!ghost;});
    meshes.forEach(m=>{m.castShadow=true;});cloak.mesh.castShadow=true;
    blob.visible=true;blob.material.opacity=low?.55:.3;
  }
  return {holder,group,bones,meshes,cloak,update,attach,carry,setLook,feet,state:st,reset(){st.init=false;},
    stats(){let t=0;meshes.forEach(m=>t+=m.geometry.index.count/3);return {tris:t+(12*14*2),skinned:meshes.length};}};
}
export {createAvatar};
