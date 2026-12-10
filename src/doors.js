import * as THREE from 'three';
import { lerp } from './util.js';
import { rotunda, onWall, colliders } from './rotunda.js';
import { REALMS, previewTex } from './realms/catalog.js';
import { buildGate } from './portal.js';
import { setDoorAnchor } from './portal/capture.js';
import { placeDials } from './portal/dial.js';

/* gates stand DOOR_DIST from the centre (wall radius 9.6); frame = size of the glb frame in gate space, used by main.js to keep the player out of the posts. */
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
  const d={i,def,gate,realms,choice:0,hover:0,prevZ:1,
    realmIndex(){return realms[d.choice];},
    setChoice(k){
      if(k===d.choice)return;
      d.choice=k;gate.setAccent(REALMS[realms[k]].accent);gate.setRealm(realms[k]); /* instant; the dial (portal/dial.js) does the animated gradient switch */
    },
    update(t,dt,hovered){
      d.hover=lerp(d.hover,hovered?1:0,1-Math.exp(-dt*8));
      gate.u.uHover.value=d.hover;
      gate.update(t,dt,d.hover*.6);
    }
  };
  return d;
});
rotunda.updateMatrixWorld(true);
const doorGroups=doors.map(d=>d.gate.group);


placeDials(doors,rotunda,colliders);

export { doors, doorGroups };
