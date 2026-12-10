import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { TAU, clamp, lerp, mulberry, fract, hash2, vnoise, fbm, canvasTex, spriteTex } from './util.js';
import { rotunda, colliders, look as rotundaLook, sun as rotundaSun, updateRotunda, R as ROT_R, H as ROT_H } from './rotunda.js';
import { createPipeline, withLook } from './render.js';
import { srgb } from './materials.js';
import { REALMS, previewTex } from './realms/catalog.js';
import { doors, doorGroups } from './doors.js';
import { getEnv, peekEnv, bindRenderer } from './realms/index.js';
import { renderPortal, releaseSlot, xform, SHARED } from './portal/live.js';
import { createWarm } from './portal/warm.js';
import { createGait, stepGait } from './player/gait.js';
import { createAvatar } from './player/avatar.js';
import { createWipe } from './player/wipe.js';
import { interact, bindGame } from './rotunda/props.js';
import { captureProgress, endTurbo } from './portal/capture.js';

const $=s=>document.querySelector(s);
const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;
const stage=$('#stage');

let renderer;
try{ renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'}); }
catch(err){ $('#nogl').hidden=false; throw err; }
renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap; /* per-light castShadow is toggled by quality, see applyShadows() */
stage.appendChild(renderer.domElement);
const pipeline=createPipeline(renderer); /* owns tone mapping, encoding, pixel ratio, bloom (src/render.js) */
const pmrem=bindRenderer(renderer);

const rotScene=new THREE.Scene();
rotScene.background=srgb(0x070403);
let scene=rotScene; /* the active scene */
const camera=new THREE.PerspectiveCamera(70,1,0.1,900);
function resize(){
  const w=stage.clientWidth||window.innerWidth,h=stage.clientHeight||window.innerHeight;
  pipeline.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();
}
window.addEventListener('resize',resize);resize();

rotScene.add(rotunda);
/* image-based light for the metals, rotunda only; intensities per material keep the room warm and dim */
{
  rotScene.environment=pmrem.fromScene(new RoomEnvironment(),0.04).texture;
  const seen=new Set();
  rotunda.traverse(o=>{if(!o.isMesh)return;[].concat(o.material).forEach(m=>{
    if(!m.isMeshStandardMaterial||seen.has(m))return;seen.add(m);
    m.envMapIntensity=m.metalness>.5?.35:.07;m.userData.keepEnv=true; /* realms must not retune materials shared with the rotunda */
  });});
}

/* ---------- state, interface, controls ---------- */
const V3=THREE.Vector3;
const state={loc:'rotunda',realm:-1,fromDoor:-1,env:null,mode:'walk',view:'first',busy:false};
const player={pos:new V3(0,1.7,5.5),yaw:0,pitch:0,vel:new V3(),bob:0};
const keys={};let auto=null,hoverDoor=-1;
const whereEl=$('#where'),hint=$('#hint'),fade=$('#fade');
const btnReturn=$('#btnReturn'),btnQ=$('#btnQ'),fpsEl=$('#fps');
const tmp=new V3();

let hintT;
function dimHint(){clearTimeout(hintT);hint.style.opacity='0';}
function showHint(txt,ms){clearTimeout(hintT);if(txt)hint.textContent=txt;hint.style.opacity='1';hintT=setTimeout(dimHint,ms);}
hintT=setTimeout(dimHint,14000);

$('#btnHelp').addEventListener('click',e=>{const h=$('#help');h.hidden=!h.hidden;e.currentTarget.setAttribute('aria-expanded',String(!h.hidden));});
btnReturn.addEventListener('click',()=>{if(state.loc==='env'&&!state.busy&&state.mode==='walk')auto={gate:state.env.gate};});

/* quality (pixel ratio, post-processing, shadows) and fps readout */
let low=false;try{low=localStorage.getItem('rotunda-q')==='low';}catch(e){}
function setQuality(l){
  low=l;try{localStorage.setItem('rotunda-q',l?'low':'high');}catch(e){}
  pipeline.setQuality(l);avatar.setLook('ghost',l);applyShadows();resize();if(warm.done)warm.requeue();
  btnQ.textContent='Quality: '+(l?'Low':'High');btnQ.setAttribute('aria-pressed',String(l));
}
/* the one shadow caster of the active scene follows the quality toggle (r128 recompiles the materials by itself) */
function applyShadows(){const s=state.loc==='rotunda'?rotundaSun:state.env&&state.env.sun;if(s)s.castShadow=!low;}
btnQ.addEventListener('click',()=>setQuality(!low));
let fpsT=0,fpsN=0;
function toggleFps(){fpsEl.hidden=!fpsEl.hidden;fpsT=fpsN=0;}

/* picking */
const cv=renderer.domElement,ray=new THREE.Raycaster(),ndc=new THREE.Vector2();
function pickDoor(cx,cy){
  if(state.loc!=='rotunda'||state.busy)return -1;
  const rc=cv.getBoundingClientRect();
  ndc.set(((cx-rc.left)/rc.width)*2-1,-((cy-rc.top)/rc.height)*2+1);
  ray.setFromCamera(ndc,camera);
  const hits=ray.intersectObjects(doorGroups,true);
  for(const h of hits){let o=h.object;while(o&&o.userData.door===undefined)o=o.parent;if(o)return o.userData.door;}
  return -1;
}
let drag=null;const ptr={x:0,y:0,has:false};
const locked=()=>document.pointerLockElement===cv;
const look=(dx,dy)=>{if(state.busy||auto)return;player.yaw-=dx*.0042;player.pitch=clamp(player.pitch-dy*.0042,-1.4,1.4);};
cv.addEventListener('pointerdown',e=>{
  if(e.pointerType==='mouse'){if(e.button===0&&!veilUp&&!locked())cv.requestPointerLock();return;}
  cv.setPointerCapture(e.pointerId);
  drag={id:e.pointerId,x:e.clientX,y:e.clientY};cv.classList.add('drag');
});
cv.addEventListener('pointermove',e=>{
  if(e.pointerType==='mouse'){if(locked())look(e.movementX,e.movementY);else{ptr.x=e.clientX;ptr.y=e.clientY;ptr.has=true;}return;}
  if(!drag||drag.id!==e.pointerId)return;
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y;drag.x=e.clientX;drag.y=e.clientY;look(dx,dy);
});
cv.addEventListener('pointerup',e=>{
  if(!drag||drag.id!==e.pointerId)return;
  drag=null;cv.classList.remove('drag');
});
cv.addEventListener('pointercancel',()=>{drag=null;cv.classList.remove('drag');});
cv.addEventListener('pointerleave',()=>{ptr.has=false;});
document.addEventListener('pointerlockchange',()=>{$('#cross').hidden=!locked();});
addEventListener('keydown',e=>{
  if(veilUp||e.metaKey||e.ctrlKey||e.altKey)return;
  const k=e.key.toLowerCase();
  if(['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright','shift'].indexOf(k)>=0){
    keys[k]=true;if(k.indexOf('arrow')===0)e.preventDefault();
    if(k!=='shift'){auto=null;dimHint();}
  }else if(k==='e')interact(player.pos);
  else if(k==='f')toggleFps();
});
addEventListener('keyup',e=>{keys[e.key.toLowerCase()]=false;});
addEventListener('blur',()=>{for(const k in keys)keys[k]=false;});
if(matchMedia('(pointer: coarse)').matches){
  const pad=$('#pad');pad.hidden=false;
  pad.querySelectorAll('button').forEach(b=>{
    const k=b.dataset.k;
    b.addEventListener('pointerdown',e=>{e.preventDefault();keys[k]=true;auto=null;dimHint();});
    ['pointerup','pointerleave','pointercancel'].forEach(n=>b.addEventListener(n,()=>{keys[k]=false;}));
  });
}

/* travelling between the rotunda and the realms */
/* blend two looks (any may be undefined = default) */
const lerpLook=(a,b,k)=>{a=withLook(a);b=withLook(b);const m=(x,y)=>lerp(x,y,k);
  return {exposure:m(a.exposure,b.exposure),vignette:m(a.vignette,b.vignette),tint:a.tint.map((v,i)=>m(v,b.tint[i])),bloom:{strength:m(a.bloom.strength,b.bloom.strength),radius:m(a.bloom.radius,b.bloom.radius),threshold:m(a.bloom.threshold,b.bloom.threshold)}};};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
/* Step-through: the camera pushes in with a wider FOV while a circular spark iris closes, the realm is swapped
   behind it, then the iris opens on the other side. About 0.9 s. Reduced motion uses a short plain fade. */
const wipe=createWipe($('#wipe'));let trans=null,push=0,wipeTime=0,wipeTint='';
const ease=u=>u*u*(3-2*u),easeOut=u=>1-Math.pow(1-u,3);
const runTrans=(kind,dur)=>new Promise(done=>{trans={kind,t:0,dur,done};});
function transTick(dt){
  wipeTime+=dt;
  if(!trans){if(push!==0){push=0;wipe.clear();}return;}
  trans.t+=dt;const u=Math.min(1,trans.t/trans.dur);
  if(trans.kind==='close'){push=ease(u);wipe.draw(1-ease(u),wipeTime,wipeTint);}
  else if(trans.kind==='hold'){push=1;wipe.draw(0,wipeTime,wipeTint);}
  else{push=1-easeOut(u);wipe.draw(easeOut(u),wipeTime,wipeTint);}
  if(u>=1){const d=trans.done;if(trans.kind==='open'){trans=null;push=0;wipe.clear();}d();}
}
async function travel(kind,arg){
  if(state.busy)return;
  state.busy=true;auto=null;
  const ri=kind==='env'?doors[arg].realmIndex():state.realm,css=REALMS[ri].css;
  const swap=()=>{try{if(kind==='env')enterRealm(arg,ri);else leaveRealm();}catch(err){console.error(err);}};
  if(reduceMotion){
    fade.style.setProperty('--fadeA',css);fade.style.setProperty('--fadeB','#05030a');fade.classList.add('on');
    await wait(120);swap();await wait(60);fade.classList.remove('on');await wait(120);
  }else{
    wipeTint=css.length===7?'rgba('+parseInt(css.slice(1,3),16)+','+parseInt(css.slice(3,5),16)+','+parseInt(css.slice(5,7),16)+',.45)':'';
    await runTrans('close',.36);
    trans={kind:'hold',t:0,dur:.06,done(){}};
    swap();await wait(70);
    await runTrans('open',.5);
  }
  state.busy=false;
}
/* seam: walking through a gate. The scene switches and the player is carried through the same transform the live view used,
   so nothing jumps and nothing fades. The switch happens NEAR in front of the plane, so the camera never sees past it. */
const NEAR=.2,Y=new V3(0,1,0);
let hid=null; /* arrival gate, hidden whole (as it was in the live view) until the camera is in front of it */
const showGate=(g,v)=>g.group.children.forEach(c=>{if(c!==g.light)c.visible=v;});
const locOf=(g,v)=>g.group.worldToLocal(tmp.copy(v)).multiplyScalar(g.group.scale.x); /* v in gate space, metres */
function cross(a,b){
  if(hid)showGate(hid,true);
  const T=xform(a,b,new THREE.Matrix4()),dy=Math.atan2(T.elements[8],T.elements[0]),y=player.pos.y;
  player.pos.applyMatrix4(T);player.pos.y=y;player.yaw+=dy;player.vel.applyAxisAngle(Y,dy);
  lastPos.applyMatrix4(T);lastPos.y=0;velSm.applyAxisAngle(Y,dy);gait.lookYaw+=dy;avatar.carry(T,dy);
  /* backing through: the carried player would stand behind the arrival gate looking away from the room, so lift them to just in front of it */
  const z=locOf(b,player.pos).z;
  const n=b.group.getWorldDirection(tmp);
  if(z<NEAR&&-Math.sin(player.yaw)*n.x-Math.cos(player.yaw)*n.z<=.5){tmp.multiplyScalar(NEAR-z);player.pos.add(tmp);lastPos.add(tmp);}
  hid=b;showGate(b,false);return locOf(b,player.pos).z;
}
function enterRealm(di,ri,seam){
  const e=getEnv(ri);
  state.loc='env';state.realm=ri;state.fromDoor=di;state.env=e;
  scene=e.scene;avatar.attach(scene,seam);applyShadows();
  if(seam)e.prevZ=cross(doors[di].gate,e.gate);
  else{player.pos.set(e.spawn.x,1.7,e.spawn.z);player.yaw=e.spawn.yaw;player.pitch=0;player.vel.set(0,0,0);e.prevZ=1;}
  btnReturn.hidden=false;whereEl.textContent=REALMS[ri].name;
  showHint('Walk back through the ring to return to the rotunda',7000);
}
function leaveRealm(seam){
  const e=state.env,d=doors[state.fromDoor];
  scene=rotScene;avatar.attach(rotScene,seam);
  if(seam)d.prevZ=cross(e.gate,d.gate);
  else{const p=d.gate.group.localToWorld(new V3(0,1.7,2.8));player.pos.copy(p);player.vel.set(0,0,0);
    player.yaw=Math.atan2(p.x,p.z);player.pitch=0;d.prevZ=1;}
  state.loc='rotunda';state.realm=-1;state.env=null;applyShadows();
  btnReturn.hidden=true;whereEl.textContent='Sanctum rotunda';
}

/* movement and collision */
const gateHalf=g=>g.halfW*g.group.scale.x; /* walkable half-opening in world units, from GATE_DIMS */
/* push the player out of circular colliders [{x,z,r}] */
function pushOut(p,list){for(const c of list){const dx=p.x-c.x,dz=p.z-c.z,d=Math.hypot(dx,dz);if(d<c.r){const k=c.r/(d||1);p.x=c.x+dx*k;p.z=c.z+dz*k;}}}
function move(dt){
  if(state.busy||state.mode!=='walk')return;
  if(auto){
    const target=auto.gate.group.localToWorld(new V3(0,1.7,-.6));
    const px=player.pos.x,pz=player.pos.z;let dx=target.x-px,dz=target.z-pz;
    /* skip the central pedestal: if the straight line passes within 1.4 of the origin, aim at a tangent waypoint first */
    const sl=dx*dx+dz*dz,tt=sl?clamp(-(px*dx+pz*dz)/sl,0,1):0;
    if(state.loc==='rotunda'&&Math.hypot(px+dx*tt,pz+dz*tt)<1.4){
      const dp=Math.hypot(px,pz),pa=Math.atan2(pz,px),ta=Math.atan2(target.z,target.x);
      if(!auto.side)auto.side=Math.sin(ta-pa)>=0?1:-1;
      const wa=pa+auto.side*(dp>1.6?Math.acos(1.5/dp):.6),wr=Math.max(1.5,Math.min(dp,1.6));
      dx=Math.cos(wa)*wr-px;dz=Math.sin(wa)*wr-pz;
    }
    const dir=tmp.set(dx,0,dz),dist=dir.length();
    if(dist>.02){
      dir.normalize();const step=Math.min(dist,4.2*dt);player.pos.x+=dir.x*step;player.pos.z+=dir.z*step;
      const want=Math.atan2(-dir.x,-dir.z);let dy=want-player.yaw;dy=Math.atan2(Math.sin(dy),Math.cos(dy));
      player.yaw+=dy*(1-Math.exp(-dt*6));
    }
    player.pitch=lerp(player.pitch,0,1-Math.exp(-dt*4));player.pos.y=1.7;return;
  }
  const f=(keys.w||keys.arrowup?1:0)-(keys.s||keys.arrowdown?1:0),s=(keys.d?1:0)-(keys.a?1:0);
  if(keys.arrowleft)player.yaw+=1.8*dt;if(keys.arrowright)player.yaw-=1.8*dt;
  const sp=keys.shift?6.4:3.4,tx=-Math.sin(player.yaw)*f+Math.cos(player.yaw)*s,tz=-Math.cos(player.yaw)*f-Math.sin(player.yaw)*s;
  const len=Math.hypot(tx,tz)||1,want=(f||s)?tmp.set(tx/len*sp,0,tz/len*sp):tmp.set(0,0,0);
  player.vel.lerp(want,1-Math.exp(-dt*10));
  player.pos.x+=player.vel.x*dt;player.pos.z+=player.vel.z*dt;
  const spd=player.vel.length();player.bob+=spd*dt*2.4;player.pos.y=1.7+Math.sin(player.bob)*.035*Math.min(1,spd/3.4);
  const ci=player.pos;
  if(state.loc==='rotunda'){
    const r=Math.hypot(ci.x,ci.z);let lim=8.7;
    for(const d of doors){const l=d.gate.group.worldToLocal(tmp.copy(ci));if(Math.abs(l.x)<gateHalf(d.gate)&&l.z>-1.2)lim=d.gate.group.position.length()+.4;}
    if(r>lim){ci.x*=lim/r;ci.z*=lim/r;}
    for(const d of doors){ /* the frame posts beside the opening are solid: stay in front of them */
      const l=d.gate.group.worldToLocal(tmp.copy(ci)),f=d.def.frame,ax=Math.abs(l.x),front=f.front+.35;
      if(ax>=gateHalf(d.gate)&&ax<f.half+.35&&l.z<front&&l.z>-2){l.z=front;d.gate.group.localToWorld(l);ci.x=l.x;ci.z=l.z;}
    }
    if(r<1.25){const k=1.25/(r||1);ci.x=r?ci.x*k:1.25;ci.z*=r?k:1;}
    pushOut(ci,colliders);
  }else if(state.env){
    const e=state.env;
    if(e.clamp)e.clamp(ci);else{const r=Math.hypot(ci.x,ci.z);if(r>e.bounds){ci.x*=e.bounds/r;ci.z*=e.bounds/r;}}
    pushOut(ci,e.colliders);
  }
}
function checkGates(){
  if(state.busy||state.mode!=='walk')return;
  if(hid){const z=locOf(hid,camera.position).z;if(z>.05||z<-8){showGate(hid,true);hid=null;}}
  const gates=state.loc==='rotunda'?doors.map(d=>[d,d.gate]):state.env?[[state.env,state.env.gate]]:[];
  for(const[o,g]of gates){
    const l=locOf(g,player.pos),crossed=o.prevZ>NEAR&&l.z<=NEAR&&Math.abs(l.x)<gateHalf(g);o.prevZ=l.z;
    if(crossed){auto=null;if(state.loc==='rotunda')enterRealm(o.i,o.realmIndex(),true);else leaveRealm(true);return;}
  }
}

/* player motion: velocity is measured from the real position change, so collisions, auto-walk and scripted moves all animate */
const gait=createGait(),lastPos=new V3(),velSm=new V3();let fovNow=70;
function setFov(f){if(Math.abs(f-fovNow)>.01){fovNow=f;camera.fov=f;camera.updateProjectionMatrix();}}
const avatar=createAvatar();avatar.attach(rotScene); /* first person: invisible (ghost look), still casts its shadow; setQuality sets the look */
const fwd3=new V3();
function updateMotion(dt){
  const dx=player.pos.x-lastPos.x,dz=player.pos.z-lastPos.z;lastPos.copy(player.pos);
  if(Math.hypot(dx,dz)>1.5){velSm.set(0,0,0);gait.lookYaw=player.yaw;gait.lookPitch=player.pitch;avatar.reset();} /* teleport: snap */
  else velSm.lerp(tmp.set(dx/dt,0,dz/dt),1-Math.exp(-dt*25));
  const speed=Math.hypot(velSm.x,velSm.z),side=velSm.x*Math.cos(player.yaw)-velSm.z*Math.sin(player.yaw);
  return stepGait(gait,{speed,side,yaw:player.yaw,pitch:player.pitch,reduce:reduceMotion},dt);
}

/* main loop */
const clock=new THREE.Clock();let frame=0;
/* test hooks: dbg.fixedDt runs the simulation with a fixed step, dbg.hold+dbg.steps advance it frame by frame,
   dbg.cam(camera) may override the camera, dbg.onFrame() is called after the avatar update */
const dbg={fixedDt:0,hold:false,steps:0,cam:null,onFrame:null};let simT=0;
function tick(){
  requestAnimationFrame(tick);
  if(dbg.hold){if(dbg.steps<=0)return;dbg.steps--;}
  const dt=dbg.fixedDt||Math.max(Math.min(clock.getDelta(),.05),.001),t=dbg.fixedDt?(simT+=dt):clock.elapsedTime;frame++;
  move(dt);checkGates();
  const gait=updateMotion(dt);
  avatar.update({x:player.pos.x,z:player.pos.z,yaw:player.yaw,pitch:player.pitch,vx:velSm.x,vz:velSm.z,gait,dt,t});
  transTick(dt);if(dbg.onFrame)dbg.onFrame();
  if(state.mode==='walk'){
    /* bob, sway and roll go on the camera only: player.pos stays the collision and gate-crossing position */
    const cy=Math.cos(gait.lookYaw),sy=Math.sin(gait.lookYaw);
    camera.rotation.order='YXZ';
    camera.position.set(player.pos.x+cy*gait.swayX,player.pos.y+gait.bobY+gait.breath,player.pos.z-sy*gait.swayX);
    camera.rotation.set(gait.lookPitch,gait.lookYaw,gait.roll);
    if(push>0){camera.getWorldDirection(fwd3);camera.position.addScaledVector(fwd3,1.4*push);}
    setFov(70+gait.fov+22*push);
  }
  if(dbg.cam)dbg.cam(camera);
  if(state.env)state.env.followers.forEach(f=>f.position.copy(camera.position));
  if(state.loc==='rotunda'){
    if(frame%3===0){hoverDoor=locked()?pickDoor(cv.clientWidth/2+cv.getBoundingClientRect().left,cv.clientHeight/2+cv.getBoundingClientRect().top):(ptr.has&&!drag)?pickDoor(ptr.x,ptr.y):-1;cv.classList.toggle('hot',hoverDoor>=0);}
    updateRotunda(t);doors.forEach(d=>d.update(t,dt,hoverDoor===d.i));
  }else if(state.env){
    state.env.update(t,dt);state.env.gate.update(t,dt,.4);
  }
  renderer.getDrawingBufferSize(SHARED.uRes.value);camera.updateMatrixWorld();
  /* Grade: near a gate the whole frame is graded with the destination's look (exposure, bloom, vignette, tint), blended in over the
     last 1.6 m, so at the crossing the live view and the real scene are graded identically and nothing jumps. */
  const srcLook=state.loc==='rotunda'?rotundaLook:state.env&&state.env.look;
  let toLook=null,kk=0;
  const near=(g,look)=>{
    const l=locOf(g,player.pos),lat=clamp((gateHalf(g)+.4-Math.abs(l.x))/.4,0,1),u=clamp((1.8-l.z)/(1.8-NEAR),0,1)*(l.z>0?1:0),k=u*u*(3-2*u)*lat;
    if(k>kk){kk=k;toLook=look;}
  };
  if(state.loc==='rotunda')doors.forEach(d=>{const e=peekEnv(d.realmIndex());if(e)near(d.gate,e.look);});
  else if(state.env)near(state.env.gate,rotundaLook);
  const gradeLook=kk>0?lerpLook(srcLook,toLook,kk):srcLook,exG=withLook(gradeLook).exposure,po={low,dt};
  if(state.loc==='rotunda')doors.forEach(d=>{
    const g=d.gate,sw=g.sw,eT=peekEnv(sw?sw.to:d.realmIndex()),eF=sw?peekEnv(sw.from):eT;
    g.u.uLiveB.value=0;if(!sw)releaseSlot(g);if(!eF||!eT){g.u.uLive.value=0;return;}
    /* at rest one live view; during a dial switch BOTH realms render live every frame and the shader crossfades them */
    const view=(e,slot)=>{po.slot=slot;po.mult=low?1:withLook(e.look).exposure/exG;po.exposure=withLook(e.look).exposure;
      po.pre=()=>{if(e.sun)e.sun.castShadow=!low;e.update(t,dt);e.gate.update(t,dt,.4);}; /* same state the realm has once it is the active scene */
      renderPortal(renderer,camera,g,e.gate,e.scene,e.followers,po);};
    view(eF,0);if(sw)view(eT,1);
  });
  else if(state.env){
    const e=state.env,d=doors[state.fromDoor];
    po.mult=low?1:withLook(rotundaLook).exposure/exG;po.exposure=withLook(rotundaLook).exposure;
    po.pre=()=>{rotundaSun.castShadow=!low;updateRotunda(t);doors.forEach(x=>x.update(t,dt,false));};
    renderPortal(renderer,camera,e.gate,d.gate,rotScene,[],po);
  }
  pipeline.render(scene,camera,gradeLook,dt);
  if(veilUp){
    const pr=captureProgress();warm.step(10);if(pr>=1&&warm.done){if(!reh.saved)console.log('REH start',performance.now()|0);rehearse();}
    veilRing.style.strokeDashoffset=100-Math.max(8,(pr*.4+warm.progress*.4+(reh.door+reh.turn/3)/doors.length*.2)*100);
    if(reh.done||performance.now()>VEIL_MAX_MS)liftVeil();
  }else warm.step(6);
  if(!fpsEl.hidden){fpsT+=dt;fpsN++;if(fpsT>=1){fpsEl.textContent=(fpsN/fpsT).toFixed(0)+' fps\n'+renderer.info.render.calls+' draws';fpsT=fpsN=0;}}
}
/* Rehearsal behind the veil: face each door and turn its dial a full cycle through the real input path, so the first real
   turn finds every render target, pipeline state and code path already used. The player pose is restored afterwards. */
const reh={door:0,turn:0,f:0,saved:null,sw:false,done:false};
function rehearse(){
  if(reh.done)return;
  if(!reh.saved)reh.saved={pos:player.pos.clone(),yaw:player.yaw,pitch:player.pitch};
  const d=doors[reh.door];if(reh.f===1||reh.f===9)console.log('REH',reh.door,reh.turn,reh.f,performance.now()|0);
  if(!d||++reh.f>900){const s=reh.saved;player.pos.copy(s.pos);player.yaw=s.yaw;player.pitch=s.pitch;player.vel.set(0,0,0);reh.done=true;return;}
  const g=d.gate.group,f=d.def.frame;
  if(reh.f===1){ /* the dial's standing spot (portal/dial.js), looking at the opening */
    g.localToWorld(player.pos.set(f.half+.65,0,f.front+1.6));player.pos.y=1.7;
    const c=g.position;player.yaw=Math.atan2(player.pos.x-c.x,player.pos.z-c.z);player.pitch=0;player.vel.set(0,0,0);
  }
  if(reh.f===8)interact(player.pos);
  if(reh.f>8){
    if(d.gate.sw)reh.sw=true;
    else if(reh.sw){reh.sw=false;reh.f=7;if(++reh.turn===d.realms.length){reh.turn=0;reh.door++;reh.f=0;}}
  }
}
const warm=createWarm({renderer,rotScene,holder:avatar.holder,isLow:()=>low,sunOf:()=>rotundaSun});
const api={dbg,state,player,gait,avatar,doors,travel,getEnv,REALMS,renderer,pipeline,get scene(){return scene;},camera};
/* The veil hides the first captures of every realm; it lifts when they finish, or after a timeout so it can never stick. */
const VEIL_MAX_MS=60000,veil=document.getElementById('veil'),veilRing=document.getElementById('veilRing');let veilUp=!!veil;
function liftVeil(){
  if(!reh.done){reh.f=1e9;rehearse();}
  veilUp=false;endTurbo();window.__rotunda=api;
  if(veil){veil.classList.add('off');setTimeout(()=>veil.remove(),800);}
}
bindGame({player,state});setQuality(low);tick();
if(new URLSearchParams(location.search).has('fast'))liftVeil(); /* tests: skip the loading veil and rehearsal */
