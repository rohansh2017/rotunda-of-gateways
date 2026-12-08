import * as THREE from 'three';
import { TAU, clamp, lerp, mulberry, fract, hash2, vnoise, fbm, canvasTex, spriteTex } from './util.js';
import { rotunda, onWall, colliders } from './rotunda.js';
import { REALMS, previewTex } from './realms/catalog.js';
import { buildGate } from './portal.js';
import { setDoorAnchor } from './portal/capture.js';
import { placeDials } from './portal/dial.js';

/* The gates stand DOOR_DIST from the centre, wall radius is R=9.6. The glb frames are up to 2.7 wide and 0.5 deep behind
   the opening, so at 8.5 their back corners are 0.3 clear of the curved wall (check: sqrt((8.5+0.35)^2+2.7^2)=9.25).
   frame = measured size of the glb frame in gate-local space: half = half width, front = how far it reaches into the
   room. main.js uses it to keep the player out of the posts. Update both when a frame model changes.
   Pilasters in rotunda.js stand 20 degrees either side of each door angle so they stay clear of the frames. */
const DOOR_DIST=8.5;
const DOOR_DEFS=[
  {name:'Ring of Sparks',shape:0,angle:210,frame:{half:2.7,front:.4}},
  {name:'Ashen Arch',    shape:1,angle:270,frame:{half:2.35,front:.45}},
  {name:'Runed Lintel',  shape:2,angle:330,frame:{half:2.5,front:.5}}
];
const doors=DOOR_DEFS.map((def,i)=>{
  const realms=[];REALMS.forEach((r,k)=>{if(r.door===i)realms.push(k);});
  const gate=buildGate(def.shape,REALMS[realms[0]].accent,previewTex(realms[0]));
  const p=onWall(def.angle,DOOR_DIST);gate.group.position.copy(p);gate.group.lookAt(0,0,0);
  rotunda.add(gate.group);setDoorAnchor(i,gate.group);gate.setRealm(realms[0],true);
  gate.group.traverse(o=>{o.userData.door=i;if(o.isMesh&&o.material.isMeshStandardMaterial)o.castShadow=true;});
  const d={i,def,gate,realms,choice:0,hover:0,sel:0,selected:false,trans:null,prevZ:1,
    realmIndex(){return realms[d.choice];},
    setChoice(k){
      if(k===d.choice)return;
      d.choice=k;gate.setAccent(REALMS[realms[k]].accent);gate.setRealm(realms[k]); /* instant; the dial (portal/dial.js) does the animated gradient switch */
    },
    update(t,dt,hovered){
      d.hover=lerp(d.hover,hovered?1:0,1-Math.exp(-dt*8));
      const was=d.sel>.5;d.sel=lerp(d.sel,d.selected?1:0,1-Math.exp(-dt*6));
      if(!was&&d.sel>.5)gate.burst();
      gate.u.uHover.value=d.hover;gate.u.uSel.value=d.sel;
      gate.update(t,dt,Math.max(d.hover*.6,d.sel));
    }
  };
  return d;
});
rotunda.updateMatrixWorld(true);
const doorGroups=doors.map(d=>d.gate.group);


placeDials(doors,rotunda,colliders);

export { DOOR_DIST, DOOR_DEFS, doors, doorGroups };
