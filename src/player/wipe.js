/* Sling-ring portal wipe: a circular iris that closes (or opens) with a ring of orange sparks streaking
   tangentially along its edge, like the rings in the films. Drawn on a 2D canvas, nothing else is needed. */
import {mulberry} from '../util.js';
function createWipe(canvas){
  const ctx=canvas.getContext('2d'),rnd=mulberry(5),sparks=[];
  for(let i=0;i<120;i++)sparks.push({a:rnd()*6.283,v:(.6+rnd()*1.6)*(rnd()<.5?1:-1),len:.1+rnd()*.3,j:(rnd()-.5)*26,w:1.2+rnd()*2.4,al:.55+rnd()*.45});
  let w=0,h=0;
  function size(){const d=Math.min(devicePixelRatio||1,2);w=canvas.width=Math.round(innerWidth*d);h=canvas.height=Math.round(innerHeight*d);}
  size();addEventListener('resize',size);
  /* open: 0 (closed) .. 1 (fully open); time drives the spark rotation */
  function draw(open,time,tint){
    ctx.clearRect(0,0,w,h);if(open>=1){return;}
    const maxR=Math.hypot(w,h)/2*1.04,R=open*maxR,cx=w/2,cy=h/2,s=w/1600;
    ctx.globalCompositeOperation='source-over';ctx.fillStyle='#06030a';ctx.beginPath();ctx.rect(0,0,w,h);ctx.arc(cx,cy,R,0,6.2832,true);ctx.fill('evenodd');
    if(R<3)return;
    /* the glow is painted normally and only the sparks add, otherwise the rim sums to flat white */
    ctx.lineCap='round';ctx.beginPath();ctx.arc(cx,cy,R,0,6.2832);
    for(const [style,width] of [['rgba(255,90,15,.2)',34],[tint||'rgba(255,120,30,.45)',12],['rgba(255,125,25,.95)',4],['rgba(255,205,120,.8)',1.2]]){
      ctx.strokeStyle=style;ctx.lineWidth=width*s;ctx.stroke();
    }
    ctx.globalCompositeOperation='lighter';
    for(const p of sparks){
      const dir=Math.sign(p.v),a=p.a+time*p.v,rr=Math.max(0,R+Math.abs(p.j)*3*s),c=Math.cos(a),n=Math.sin(a),x=cx+c*rr,y=cy+n*rr,L=p.len*280*s;
      ctx.strokeStyle='rgba(255,'+(100+p.al*80|0)+',30,'+p.al*.7+')';ctx.lineWidth=p.w*s;
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+(n*dir+c*.35)*L,y+(-c*dir+n*.35)*L);ctx.stroke(); /* a streak flung off along the tangent */
    }
    ctx.globalCompositeOperation='source-over';
  }
  return {draw,clear(){ctx.clearRect(0,0,w,h);}};
}
export {createWipe};
