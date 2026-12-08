/* Pure gait model (no three.js). The stride phase is driven by DISTANCE walked, never by time, so it is
   independent of frame rate and feet match the ground speed. Exponential smoothing and fixed sub-steps keep every
   output dt-independent. Outputs are small camera offsets (first person) and blend values (avatar). */
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const sstep=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};
const damp=(cur,target,k,dt)=>target+(cur-target)*Math.exp(-k*dt); /* frame-rate independent ease */
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const WALK=3.4,RUN=6.4,H=1/120;

/* cycle length (two steps) in metres and the fraction of the cycle a foot spends on the ground, by speed */
function strideFor(speed){
  const run=sstep(4.0,5.6,speed);
  const walkL=0.95+0.17*Math.min(speed,WALK);
  return {run,L:walkL+(3.4-walkL)*run,beta:0.6+(0.3-0.6)*run};
}
function createGait(){
  return {phase:0,speed:0,accel:0,run:0,move:0,t:0,bobY:0,swayX:0,roll:0,fov:0,breath:0,
    lookYaw:0,lookPitch:0,dip:0,dipV:0,stepIdx:0,L:1.5,beta:.6};
}
/* inp: {speed, side (m/s to the right, signed), reduce, yaw, pitch}. Mutates and returns g. */
function stepGait(g,inp,dt){
  if(!(dt>0))return g;
  const n=Math.max(1,Math.round(dt/H)),h=dt/n,reduce=!!inp.reduce;
  for(let i=0;i<n;i++){
    const prev=g.speed;g.speed=damp(g.speed,inp.speed,14,h);g.accel=damp(g.accel,(g.speed-prev)/h,6,h);
    const s=strideFor(g.speed);g.run=s.run;g.L=s.L;g.beta=s.beta;
    g.move=sstep(.15,1.6,g.speed);
    const before=Math.floor(g.phase*2);
    if(g.speed>.15)g.phase+=g.speed*h/s.L;
    if(Math.floor(g.phase*2)>before){g.stepIdx++;g.dipV-=0.5*g.move*(1+g.run);} /* footfall kick */
    g.dipV+=(-900*g.dip-44*g.dipV)*h;g.dip+=g.dipV*h; /* damped spring: the dip after each footfall */
    g.t+=h;
  }
  const u=(g.phase*2)%1,m=reduce?0:g.move,amp=.026+.03*g.run;
  g.bobY=m*(amp*(Math.sin(Math.PI*u)-2/Math.PI)+g.dip*.02);
  g.swayX=m*(.016+.01*g.run)*Math.sin(2*Math.PI*g.phase);
  g.roll=m*(.007+.006*g.run)*Math.sin(2*Math.PI*g.phase)-(reduce?0:clamp(inp.side||0,-6,6)*.0016);
  g.fov=reduce?0:11*g.run;
  g.breath=reduce?0:(1-g.move)*.0035*Math.sin(g.t*1.4);
  const k=1-Math.exp(-dt/.045); /* smoothed look: ~0.2 s to settle */
  g.lookYaw+=wrap(inp.yaw-g.lookYaw)*k;g.lookPitch+=(inp.pitch-g.lookPitch)*k;
  return g;
}
export {createGait,stepGait,strideFor,sstep,damp,wrap,clamp,WALK,RUN};
