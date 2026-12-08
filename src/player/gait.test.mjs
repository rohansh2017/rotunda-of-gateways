/* node src/player/gait.test.mjs */
import assert from 'node:assert/strict';
import {createGait,stepGait} from './gait.js';
const run=(speed,secs,dt,extra={})=>{const g=createGait();for(let t=0;t<secs;t+=dt)stepGait(g,{speed,yaw:0,pitch:0,...extra},dt);return g;};
const a=run(3.4,4,1/30),b=run(3.4,4,1/144);
assert.ok(Math.abs(a.phase-b.phase)<.12,'phase independent of dt '+a.phase+' '+b.phase);
const d=3.4*4;assert.ok(Math.abs(b.phase-d/b.L)<.5,'phase tracks distance');
const idle=run(0,3,1/60);assert.ok(Math.abs(idle.bobY)<.01&&Math.abs(idle.roll)<.001&&idle.fov===0,'idle is calm');
const sprint=run(6.4,3,1/60);assert.ok(sprint.fov>8&&sprint.fov<=11.001,'sprint fov '+sprint.fov);
assert.ok(sprint.run>.99&&sprint.beta<.35&&sprint.L>3,'run blend');
const red=run(6.4,3,1/60,{reduce:true});assert.ok(red.bobY===0&&red.fov===0&&red.swayX===0,'reduced motion is flat');
let mx=0;const g=createGait();let last=0;for(let t=0;t<2;t+=1/60){stepGait(g,{speed:t<1?3.4:0,yaw:0,pitch:0},1/60);mx=Math.max(mx,Math.abs(g.speed-last));last=g.speed;}
assert.ok(mx<1,'speed changes are eased, step '+mx);
const l=createGait();for(let t=0;t<.4;t+=1/60)stepGait(l,{speed:0,yaw:1,pitch:.5},1/60);
assert.ok(Math.abs(l.lookYaw-1)<.02,'look follows within 0.4 s');
console.log('gait tests ok');
