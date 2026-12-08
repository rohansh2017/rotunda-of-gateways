/* Lofting: smooth skinned bodies from a few elliptical rings, instead of boxes.
   A "ring" is {y, rx, rz, cx, cz, gap}: an ellipse at height y (radii rx along x and rz along z, centred at cx,cz).
   Rings are Catmull-Rom interpolated (smooth silhouette), joined into a tube with shared vertices (smooth normals),
   and every vertex gets bone weights from a function, so joints bend like skin and not like hinged blocks.
   Rings with zero radius close the tube with one pole vertex (a rounded cap). `gap` leaves a wedge open (hair, collar). */
import * as THREE from 'three';

const sm=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t);};
const cr=(p0,p1,p2,p3,t)=>.5*(2*p1+(p2-p0)*t+(2*p0-5*p1+4*p2-p3)*t*t+(3*p1-p0-3*p2+p3)*t*t*t);
const CH=['rx','rz','cx','cz','gap'];

function resample(rings,sub){
  const R=rings.map(r=>({rx:0,rz:0,cx:0,cz:0,gap:0,...r})),out=[];
  for(let i=0;i<R.length-1;i++){
    const a=R[Math.max(i-1,0)],b=R[i],c=R[i+1],d=R[Math.min(i+2,R.length-1)];
    for(let k=0;k<sub;k++){
      const t=k/sub,o={y:b.y+(c.y-b.y)*t};
      for(const ch of CH)o[ch]=cr(a[ch],b[ch],c[ch],d[ch],t);
      o.rx=Math.max(o.rx,0);o.rz=Math.max(o.rz,0);o.gap=Math.max(o.gap,0);out.push(o);
    }
  }
  out.push(R[R.length-1]);return out;
}

class Parts{
  constructor(){this.pos=[];this.col=[];this.si=[];this.sw=[];this.idx=[];}
  geometry(){
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(this.pos,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(this.col,3));
    g.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(this.si,4));
    g.setAttribute('skinWeight',new THREE.Float32BufferAttribute(this.sw,4));
    g.setIndex(this.idx);g.computeVertexNormals();g.computeBoundingSphere();return g;
  }
}
const _v=new THREE.Vector3();
/* o: n radial segments, sub rings between controls, m Matrix4, bump(theta,y)->radius scale,
   color [r,g,b] | fn(x,y,z)->[r,g,b], skin fn(x,y,z)->[[bone,weight],...] */
function loft(parts,rings,o={}){
  if(rings[0].y>rings[rings.length-1].y)rings=rings.slice().reverse();
  const R=resample(rings,o.sub||3),n=o.n||14,open=R.some(r=>r.gap>0),m=o.m;
  const flip=m&&m.determinant()<0,ids=[];
  for(const r of R){
    const row=[];
    if(r.rx<1e-4&&r.rz<1e-4)row.push(vert(parts,o,m,r.cx,r.y,r.cz));
    else for(let j=0;j<n;j++){
      const th=open?r.gap+(2*Math.PI-2*r.gap)*j/(n-1):2*Math.PI*j/n,k=o.bump?o.bump(th,r.y):1;
      row.push(vert(parts,o,m,r.cx+r.rx*k*Math.sin(th),r.y,r.cz+r.rz*k*Math.cos(th)));
    }
    ids.push(row);
  }
  const tri=(a,b,c)=>{if(a===b||b===c||a===c)return;parts.idx.push(a,flip?c:b,flip?b:c);};
  for(let i=0;i<R.length-1;i++){
    const A=ids[i],B=ids[i+1],jm=open?n-1:n;
    for(let j=0;j<jm;j++){
      const jn=(j+1)%n,a=A[A.length>1?j:0],b=A[A.length>1?jn:0],c=B[B.length>1?j:0],d=B[B.length>1?jn:0];
      tri(a,b,c);tri(b,d,c);
    }
  }
}
function vert(parts,o,m,x,y,z){
  _v.set(x,y,z);if(m)_v.applyMatrix4(m);
  const i=parts.pos.length/3;parts.pos.push(_v.x,_v.y,_v.z);
  parts.col.push(...(typeof o.color==='function'?o.color(_v.x,_v.y,_v.z):o.color));
  let w=(typeof o.skin==='function'?o.skin(_v.x,_v.y,_v.z):o.skin).slice().sort((a,b)=>b[1]-a[1]).slice(0,4);
  const sum=w.reduce((s,e)=>s+e[1],0)||1;while(w.length<4)w.push([0,0]);
  for(const e of w){parts.si.push(e[0]);parts.sw.push(e[1]/sum);}
  return i;
}
/* an ellipsoid: joints, nose, knot, ears */
function blob(parts,c,r,o){
  const rings=[];
  for(let k=0;k<=6;k++){const a=-Math.PI/2+Math.PI*k/6;rings.push({y:c[1]+r[1]*Math.sin(a),rx:r[0]*Math.cos(a)*(k%6?1:0),rz:r[2]*Math.cos(a)*(k%6?1:0),cx:c[0],cz:c[2]});}
  loft(parts,rings,{n:o.n||10,sub:1,...o});
}
/* bone weights along one axis t: bones[i] owns t below joints[i]; neighbours blend over +-w[i] */
function chain(t,bones,joints,w){
  const s=joints.map((j,i)=>sm(j-w[i],j+w[i],t)),out=[];
  for(let k=0;k<bones.length;k++){const a=k?s[k-1]:1,b=k<joints.length?1-s[k]:1;if(a*b>1e-3)out.push([bones[k],a*b]);}
  return out;
}
export {Parts,loft,blob,chain,sm};
