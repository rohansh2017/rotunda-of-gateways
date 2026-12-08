/* Third-person follow camera. It looks along the player's view direction from behind and a little to the right
   (over the shoulder), so the crosshair still shows where you walk. To never see through geometry the camera
   marches from the pivot back along its boom and stops before the first blocked point (wall, pillar, gate post).
   It snaps in at once when blocked and eases back out, so it does not jitter along a wall. */
import * as THREE from 'three';
const damp=(c,t,k,dt)=>t+(c-t)*Math.exp(-k*dt);
function createFollow(){
  const f={dist:3.3,cur:3.3,min:1.6,max:6,shoulder:.42};
  const dir=new THREE.Vector3(),right=new THREE.Vector3(),p=new THREE.Vector3();
  const at=(out,pivot,d)=>out.copy(pivot).addScaledVector(dir,-d).addScaledVector(right,f.shoulder*Math.min(1,d/1.5));
  /* writes the camera position into out and returns the distance actually used */
  f.place=(out,pivot,yaw,pitch,blocked,dt,snap)=>{
    const cp=Math.cos(pitch);dir.set(-Math.sin(yaw)*cp,Math.sin(pitch),-Math.cos(yaw)*cp);right.set(Math.cos(yaw),0,-Math.sin(yaw));
    let best=f.dist;
    for(let d=.3;d<=f.dist;d+=.12){at(p,pivot,d);p.y=Math.max(p.y,.25);if(blocked(p)){best=Math.max(1.1,d-.2);break;}}
    f.cur=snap||best<f.cur?best:damp(f.cur,best,3.5,dt);
    /* squeezed against a wall: rise over the shoulder instead of sitting on the character's neck */
    at(out,pivot,f.cur);out.y=Math.max(out.y+Math.max(0,f.dist-f.cur)*.25,.25);return f.cur;
  };
  return f;
}
export {createFollow};
