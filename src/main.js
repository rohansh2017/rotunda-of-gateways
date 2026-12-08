import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { TAU, clamp, lerp, mulberry, fract, hash2, vnoise, fbm, canvasTex, spriteTex } from './util.js';
import { rotunda, colliders, look as rotundaLook, sun as rotundaSun, updateRotunda, R as ROT_R, H as ROT_H } from './rotunda.js';
import { createPipeline } from './render.js';
import { srgb } from './materials.js';
import { REALMS, previewTex } from './realms/catalog.js';
import { doors, doorGroups } from './doors.js';
import { getEnv, bindRenderer } from './realms/index.js';
import { createGait, stepGait } from './player/gait.js';
import { createAvatar } from './player/avatar.js';
import { createFollow } from './player/follow.js';
import { createWipe } from './player/wipe.js';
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
const state={loc:'rotunda',realm:-1,fromDoor:-1,env:null,mode:'walk',view:'first',selected:-1,busy:false};
const player={pos:new V3(0,1.7,5.5),yaw:0,pitch:0,vel:new V3(),bob:0};
const orbit={az:0,el:.3,dist:7.5,target:new V3(0,2.6,0),auto:true};
const ORBIT_MAX={2:18,5:6.5,1:16,6:16,0:24,3:20,4:24,7:20,8:30};
const keys={};let auto=null,hoverDoor=-1;
const dock=$('#dock'),cards=$('#cards'),realmsPanel=$('#realms'),whereEl=$('#where'),hint=$('#hint'),fade=$('#fade');
const btnView=$('#btnView'),btnMode=$('#btnMode'),btnReturn=$('#btnReturn'),btnQ=$('#btnQ'),fpsEl=$('#fps');
const tmp=new V3();

const doorBtns=doors.map(d=>{
  const b=document.createElement('button');b.className='door';b.type='button';b.setAttribute('aria-pressed','false');
  b.innerHTML='<b></b><span></span><i></i>';b.querySelector('b').textContent=d.def.name;
  b.addEventListener('click',()=>selectDoor(state.selected===d.i?-1:d.i));
  dock.appendChild(b);return b;
});
function refreshDock(){
  doors.forEach((d,i)=>{
    const rl=REALMS[d.realmIndex()],b=doorBtns[i];
    b.querySelector('span').textContent=rl.name;b.style.setProperty('--glow',rl.css);
    b.setAttribute('aria-pressed',String(state.selected===i));
  });
}
function buildCards(d){
  cards.innerHTML='';
  d.realms.forEach((ri,k)=>{
    const c=document.createElement('button');c.type='button';c.className='card';c.setAttribute('aria-pressed',String(d.choice===k));
    const cv=document.createElement('canvas');cv.width=256;cv.height=192;
    cv.getContext('2d').drawImage(previewTex(ri).userData.canvas,0,96,256,192,0,0,256,192);
    const em=document.createElement('em');em.textContent=REALMS[ri].name;
    c.append(cv,em);
    c.addEventListener('click',()=>{if(state.busy)return;d.setChoice(k);refreshDock();buildCards(d);});
    cards.appendChild(c);
  });
}
function selectDoor(i){
  state.selected=i;doors.forEach(d=>{d.selected=d.i===i;});
  if(i<0)realmsPanel.hidden=true;
  else{$('#realmsTitle').textContent=doors[i].def.name;buildCards(doors[i]);realmsPanel.hidden=false;}
  refreshDock();dimHint();
}
function cycleRealm(dir){
  const d=doors[state.selected];if(!d||state.loc!=='rotunda'||state.busy)return;
  d.setChoice((d.choice+dir+d.realms.length)%d.realms.length);refreshDock();buildCards(d);
}
let hintT;
function dimHint(){clearTimeout(hintT);hint.style.opacity='0';}
function showHint(txt,ms){clearTimeout(hintT);if(txt)hint.textContent=txt;hint.style.opacity='1';hintT=setTimeout(dimHint,ms);}
hintT=setTimeout(dimHint,14000);

function setMode(m){
  state.mode=m;if(m==='orbit')auto=null;
  btnMode.textContent=m==='orbit'?'Walk view':'Orbit view';btnMode.setAttribute('aria-pressed',String(m==='orbit'));
  if(m==='orbit'){
    orbit.az=player.yaw;orbit.el=.3;
    if(state.loc==='rotunda'){orbit.target.set(0,2.6,0);orbit.dist=7.5;}
    else{orbit.target.set(0,2.5,0);orbit.dist=Math.min(12,ORBIT_MAX[state.realm]||20);}
  }
}
function setView(v){
  state.view=v;btnView.textContent=v==='third'?'First person':'Third person';btnView.setAttribute('aria-pressed',String(v==='third'));
}
btnView.addEventListener('click',()=>setView(state.view==='third'?'first':'third'));
const maxOrbit=()=>state.loc==='rotunda'?8.3:(ORBIT_MAX[state.realm]||20);
btnMode.addEventListener('click',()=>{if(!state.busy)setMode(state.mode==='orbit'?'walk':'orbit');});
$('#btnHelp').addEventListener('click',e=>{const h=$('#help');h.hidden=!h.hidden;e.currentTarget.setAttribute('aria-expanded',String(!h.hidden));});
$('#btnClose').addEventListener('click',()=>selectDoor(-1));
$('#btnStep').addEventListener('click',()=>stepThrough());
btnReturn.addEventListener('click',()=>travel('rotunda'));

/* quality (pixel ratio, post-processing, shadows) and fps readout */
let low=false;try{low=localStorage.getItem('rotunda-q')==='low';}catch(e){}
function setQuality(l){
  low=l;try{localStorage.setItem('rotunda-q',l?'low':'high');}catch(e){}
  pipeline.setQuality(l);applyShadows();resize();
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
cv.addEventListener('pointerdown',e=>{
  if(e.pointerType==='mouse'&&e.button!==0)return;
  cv.setPointerCapture(e.pointerId);
  drag={id:e.pointerId,x:e.clientX,y:e.clientY,t:performance.now(),moved:0};cv.classList.add('drag');
});
cv.addEventListener('pointermove',e=>{
  ptr.x=e.clientX;ptr.y=e.clientY;ptr.has=true;
  if(!drag||drag.id!==e.pointerId)return;
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y;drag.x=e.clientX;drag.y=e.clientY;drag.moved+=Math.abs(dx)+Math.abs(dy);
  if(state.busy)return;
  if(state.mode==='walk'){if(!auto){player.yaw-=dx*.0042;player.pitch=clamp(player.pitch-dy*.0042,-1.4,1.4);}}
  else{orbit.az-=dx*.006;orbit.el=clamp(orbit.el+dy*.005,.04,1.15);orbit.auto=false;}
});
cv.addEventListener('pointerup',e=>{
  if(!drag||drag.id!==e.pointerId)return;
  const click=drag.moved<6&&performance.now()-drag.t<500;drag=null;cv.classList.remove('drag');
  if(click){if(!state.busy)selectDoor(pickDoor(e.clientX,e.clientY));}
});
cv.addEventListener('pointercancel',()=>{drag=null;cv.classList.remove('drag');});
cv.addEventListener('pointerleave',()=>{ptr.has=false;});
cv.addEventListener('wheel',e=>{
  if(state.mode==='orbit'){e.preventDefault();orbit.dist=clamp(orbit.dist*(1+e.deltaY*.001),3,maxOrbit());}
  else if(state.view==='third'){e.preventDefault();follow.dist=clamp(follow.dist*(1+e.deltaY*.001),follow.min,follow.max);}
},{passive:false});

addEventListener('keydown',e=>{
  if(veilUp||e.metaKey||e.ctrlKey||e.altKey)return;
  const k=e.key.toLowerCase();
  if(['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright','shift'].indexOf(k)>=0){
    keys[k]=true;if(k.indexOf('arrow')===0)e.preventDefault();
    if(k!=='shift'){auto=null;dimHint();}
  }else if(k==='1'||k==='2'||k==='3'){if(state.loc==='rotunda'&&!state.busy)selectDoor(+k-1);}
  else if(k==='['||k===']'){cycleRealm(k===']'?1:-1);}
  else if(k==='enter'){const a=document.activeElement;if(a&&a.tagName==='BUTTON'&&a.id!=='btnStep'&&!a.classList.contains('door')&&!a.classList.contains('card'))return;e.preventDefault();stepThrough();}
  else if(k==='q')setQuality(!low);
  else if(k==='f')toggleFps();
  else if(k==='v'){setView(state.view==='third'?'first':'third');}
  else if(k==='o'){if(!state.busy)setMode(state.mode==='orbit'?'walk':'orbit');}
  else if(k==='escape'){auto=null;selectDoor(-1);}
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
const wait=ms=>new Promise(r=>setTimeout(r,ms));
function stepThrough(){
  if(state.loc!=='rotunda'||state.selected<0||state.busy)return;
  if(state.mode==='orbit')setMode('walk');
  auto={door:state.selected};
}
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
function enterRealm(di,ri){
  const e=getEnv(ri);
  state.loc='env';state.realm=ri;state.fromDoor=di;state.env=e;
  scene=e.scene;avatar.attach(scene);applyShadows();
  player.pos.set(e.spawn.x,1.7,e.spawn.z);player.yaw=e.spawn.yaw;player.pitch=0;player.vel.set(0,0,0);e.prevZ=1;
  selectDoor(-1);dock.hidden=true;btnReturn.hidden=false;whereEl.textContent=REALMS[ri].name;
  showHint('Walk back through the ring to return to the rotunda',7000);
  setMode('walk');
}
function leaveRealm(){
  const e=state.env,d=doors[state.fromDoor];
  scene=rotScene;avatar.attach(rotScene);
  const p=d.gate.group.localToWorld(new V3(0,1.7,2.8));player.pos.copy(p);player.vel.set(0,0,0);
  player.yaw=Math.atan2(p.x,p.z);player.pitch=0;d.prevZ=1;
  state.loc='rotunda';state.realm=-1;state.env=null;applyShadows();
  dock.hidden=false;btnReturn.hidden=true;whereEl.textContent='Sanctum rotunda';
  selectDoor(d.i);setMode('walk');
}

/* movement and collision */
const gateHalf=g=>g.halfW*g.group.scale.x; /* walkable half-opening in world units, from GATE_DIMS */
/* push the player out of circular colliders [{x,z,r}] */
function pushOut(p,list){for(const c of list){const dx=p.x-c.x,dz=p.z-c.z,d=Math.hypot(dx,dz);if(d<c.r){const k=c.r/(d||1);p.x=c.x+dx*k;p.z=c.z+dz*k;}}}
function move(dt){
  if(state.busy||state.mode!=='walk')return;
  if(auto){
    const d=doors[auto.door],target=d.gate.group.localToWorld(new V3(0,1.7,-.6));
    const px=player.pos.x,pz=player.pos.z;let dx=target.x-px,dz=target.z-pz;
    /* skip the central pedestal: if the straight line passes within 1.4 of the origin, aim at a tangent waypoint first */
    const sl=dx*dx+dz*dz,tt=sl?clamp(-(px*dx+pz*dz)/sl,0,1):0;
    if(Math.hypot(px+dx*tt,pz+dz*tt)<1.4){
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
  if(state.loc==='rotunda'){
    for(const d of doors){
      const l=d.gate.group.worldToLocal(tmp.copy(player.pos));
      const crossed=d.prevZ>0&&l.z<=0&&Math.abs(l.x)<gateHalf(d.gate);d.prevZ=l.z;
      if(crossed){travel('env',d.i);return;}
    }
  }else if(state.env){
    const e=state.env,l=e.gate.group.worldToLocal(tmp.copy(player.pos));
    const crossed=e.prevZ>0&&l.z<=0&&Math.abs(l.x)<gateHalf(e.gate);e.prevZ=l.z;
    if(crossed)travel('rotunda');
  }
}

/* player motion: velocity is measured from the real position change, so collisions, auto-walk and scripted moves all animate */
const gait=createGait(),lastPos=new V3(),velSm=new V3();let fovNow=70;
function setFov(f){if(Math.abs(f-fovNow)>.01){fovNow=f;camera.fov=f;camera.updateProjectionMatrix();}}
const avatar=createAvatar(),follow=createFollow();avatar.attach(rotScene);
let avatarLook='';
/* is a point inside walls, pillars or gate posts? (third-person camera collision) */
const cp=new V3();
function blocked(p){
  if(state.loc==='rotunda'){
    const r=Math.hypot(p.x,p.z);if(r>ROT_R-.6||r<1.05||p.y>ROT_H-.4)return true;
    for(const c of colliders)if(Math.hypot(p.x-c.x,p.z-c.z)<c.r-.1)return true;
    for(const d of doors){const l=d.gate.group.worldToLocal(cp.copy(p)),f=d.def.frame,ax=Math.abs(l.x);
      if(ax>=gateHalf(d.gate)&&ax<f.half+.2&&l.z<f.front+.25&&l.z>-2)return true;}
    return false;
  }
  const e=state.env;if(!e)return false;
  cp.copy(p);if(e.clamp)e.clamp(cp);else{const r=Math.hypot(cp.x,cp.z);if(r>e.bounds){cp.x*=e.bounds/r;cp.z*=e.bounds/r;}}
  if(Math.hypot(cp.x-p.x,cp.z-p.z)>.35)return true;
  for(const c of e.colliders||[])if(Math.hypot(p.x-c.x,p.z-c.z)<c.r-.1)return true;
  return false;
}
const pivot=new V3(),camPos=new V3(),fwd3=new V3();let followSnap=true;
function updateMotion(dt){
  const dx=player.pos.x-lastPos.x,dz=player.pos.z-lastPos.z;lastPos.copy(player.pos);
  if(Math.hypot(dx,dz)>1.5){velSm.set(0,0,0);gait.lookYaw=player.yaw;gait.lookPitch=player.pitch;followSnap=true;avatar.reset();} /* teleport: snap */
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
  const gait=updateMotion(dt);let eff=9;
  avatar.update({x:player.pos.x,z:player.pos.z,yaw:player.yaw,pitch:player.pitch,vx:velSm.x,vz:velSm.z,gait,dt,t});
  transTick(dt);if(dbg.onFrame)dbg.onFrame();
  if(state.mode==='walk'){
    /* bob, sway and roll go on the camera only: player.pos stays the collision and gate-crossing position */
    const cy=Math.cos(gait.lookYaw),sy=Math.sin(gait.lookYaw);
    camera.rotation.order='YXZ';
    if(state.view==='third'){
      pivot.set(player.pos.x,1.6,player.pos.z);
      eff=follow.place(camPos,pivot,gait.lookYaw,gait.lookPitch,blocked,dt,followSnap);followSnap=false;
      camera.position.copy(camPos);camera.rotation.set(gait.lookPitch,gait.lookYaw,0);
    }else{
      camera.position.set(player.pos.x+cy*gait.swayX,player.pos.y+gait.bobY+gait.breath,player.pos.z-sy*gait.swayX);
      camera.rotation.set(gait.lookPitch,gait.lookYaw,gait.roll);
    }
    if(push>0){camera.getWorldDirection(fwd3);camera.position.addScaledVector(fwd3,1.4*push);}
    setFov(70+gait.fov+22*push);
  }else{
    setFov(70+22*push);
    if(orbit.auto&&!drag&&!reduceMotion)orbit.az+=dt*.06;
    const ce=Math.cos(orbit.el),od=Math.min(orbit.dist,maxOrbit());
    camera.position.set(orbit.target.x+Math.sin(orbit.az)*ce*od,orbit.target.y+Math.sin(orbit.el)*od,orbit.target.z+Math.cos(orbit.az)*ce*od);
    camera.lookAt(orbit.target);
  }
  const look=state.mode==='orbit'||(state.view==='third'&&eff>.9)?'full':'ghost',lk=look+low;
  if(lk!==avatarLook){avatarLook=lk;avatar.setLook(look,low);}
  if(dbg.cam)dbg.cam(camera);
  if(state.env)state.env.followers.forEach(f=>f.position.copy(camera.position));
  if(state.loc==='rotunda'){
    if(frame%3===0){hoverDoor=(ptr.has&&!drag)?pickDoor(ptr.x,ptr.y):-1;cv.classList.toggle('hot',hoverDoor>=0);}
    updateRotunda(t);doors.forEach(d=>d.update(t,dt,hoverDoor===d.i));
  }else if(state.env){
    state.env.update(t,dt);state.env.gate.update(t,dt,.4);
  }
  pipeline.render(scene,camera,state.loc==='rotunda'?rotundaLook:state.env&&state.env.look,dt);
  if(veilUp){
    const pr=captureProgress();veilRing.style.strokeDashoffset=100-Math.max(8,pr*100);
    if(pr>=1||performance.now()>VEIL_MAX_MS)liftVeil();
  }
  if(!fpsEl.hidden){fpsT+=dt;fpsN++;if(fpsT>=1){fpsEl.textContent=(fpsN/fpsT).toFixed(0)+' fps\n'+renderer.info.render.calls+' draws';fpsT=fpsN=0;}}
}
const api={dbg,state,player,gait,avatar,follow,setView,doors,travel,getEnv,REALMS,renderer,pipeline,get scene(){return scene;},camera};
/* The veil hides the first captures of every realm; it lifts when they finish, or after a timeout so it can never stick. */
const VEIL_MAX_MS=15000,veil=document.getElementById('veil'),veilRing=document.getElementById('veilRing');let veilUp=!!veil;
function liftVeil(){
  veilUp=false;endTurbo();window.__rotunda=api;
  if(veil){veil.classList.add('off');setTimeout(()=>veil.remove(),800);}
}
refreshDock();selectDoor(-1);setMode('walk');setQuality(low);tick();
