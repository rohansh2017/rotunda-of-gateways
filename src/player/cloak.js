/* The Cloak of Levitation: a small verlet cloth (15 x 13 particles).
   - the top row is pinned to the shoulders (follows the chest bone), the rest is pulled softly towards its draped
     rest shape, so it always hangs well but swings and lags because the target moves with the body;
   - air resistance pushes the sheet along its normal against the motion, and the sides flare out with speed;
   - distance constraints keep the cloth from stretching;
   - capsules around the legs, arms and torso push particles out, so the cloak never passes through the body.
   Fixed 1/60 s steps keep it independent of the frame rate. The mesh lives in world space. */
import * as THREE from 'three';
import {srgb,lin} from '../materials.js';
const COLS=15,ROWS=13,N=COLS*ROWS,STEP=1/60;
const sm=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t);};

function restShape(){ /* avatar space, +z forward; folds are built into the rest shape */
  const r=new Float32Array(N*3);
  for(let i=0;i<ROWS;i++)for(let j=0;j<COLS;j++){
    const v=i/(ROWS-1),t=j/(COLS-1)*2-1,k=(i*COLS+j)*3;
    r[k]=t*(.235+.2*v);
    r[k+1]=1.47-v*1.15-.05*t*t*v;
    r[k+2]=-(.15+.09*v)+.07*t*t*(.4+v)-.022*v*Math.sin(t*6.2)*(.5+v);
  }
  return r;
}
function createCloak(bones,group){
  const rest=restShape(),p=new Float64Array(N*3),q=new Float64Array(N*3),tgt=new Float64Array(N*3);
  const links=[];
  const link=(a,b)=>{const d=Math.hypot(rest[a*3]-rest[b*3],rest[a*3+1]-rest[b*3+1],rest[a*3+2]-rest[b*3+2]);links.push([a,b,d]);};
  for(let i=0;i<ROWS;i++)for(let j=0;j<COLS;j++){
    const a=i*COLS+j;
    if(j<COLS-1)link(a,a+1);if(i<ROWS-1)link(a,a+COLS);
    if(i<ROWS-1&&j<COLS-1){link(a,a+COLS+1);link(a+1,a+COLS);}
  }
  const geo=new THREE.BufferGeometry(),col=[],idx=[];
  for(let i=0;i<ROWS;i++)for(let j=0;j<COLS;j++){
    const v=i/(ROWS-1),trim=sm(ROWS-2.2,ROWS-1.2,i)+(j===0||j===COLS-1?.35:0);
    const base=[.62-.12*v,.045,.07],gold=[.78,.58,.2],c=base.map((x,k)=>lin(x+(gold[k]-x)*Math.min(1,trim)));
    col.push(...c);
    if(i<ROWS-1&&j<COLS-1){const a=i*COLS+j;idx.push(a,a+1,a+COLS,a+1,a+COLS+1,a+COLS);}
  }
  geo.setAttribute('position',new THREE.BufferAttribute(new Float32Array(N*3),3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
  geo.setIndex(idx);
  const mesh=new THREE.Mesh(geo,null);mesh.frustumCulled=false;mesh.matrixAutoUpdate=false;mesh.castShadow=true;
  const A=new THREE.Vector3(),B=new THREE.Vector3(),C=new THREE.Vector3(),m=new THREE.Matrix4(),m2=new THREE.Matrix4();
  const caps=[ /* [boneA, boneB, radius]: legs, arms, torso */
    ['thighL','shinL',.1],['shinL','footL',.075],['thighR','shinR',.1],['shinR','footR',.075],
    ['uArmL','fArmL',.065],['fArmL','handL',.055],['uArmR','fArmR',.065],['fArmR','handR',.055],['hips','chest',.15]];
  const capPos=caps.map(()=>[new THREE.Vector3(),new THREE.Vector3()]);
  let acc=0,first=true,time=0;const org=new THREE.Vector3(),last=new THREE.Vector3();
  const chestRest=new THREE.Matrix4().makeTranslation(0,-1.27,0);

  function targets(){
    m.multiplyMatrices(bones.chest.matrixWorld,chestRest);m2.copy(group.matrixWorld);
    for(let i=0;i<ROWS;i++){
      const w=sm(0,.75,i/(ROWS-1));
      for(let j=0;j<COLS;j++){
        const k=(i*COLS+j)*3;
        A.set(rest[k],rest[k+1],rest[k+2]).applyMatrix4(m);B.set(rest[k],rest[k+1],rest[k+2]).applyMatrix4(m2);
        tgt[k]=A.x+(B.x-A.x)*w;tgt[k+1]=A.y+(B.y-A.y)*w;tgt[k+2]=A.z+(B.z-A.z)*w;
      }
    }
  }
  function collide(k){
    for(let c=0;c<caps.length;c++){
      const a=capPos[c][0],b=capPos[c][1],r=caps[c][2]+.018;
      const abx=b.x-a.x,aby=b.y-a.y,abz=b.z-a.z,l2=abx*abx+aby*aby+abz*abz||1;
      let t=((p[k]-a.x)*abx+(p[k+1]-a.y)*aby+(p[k+2]-a.z)*abz)/l2;t=t<0?0:t>1?1:t;
      const cx=a.x+abx*t,cy=a.y+aby*t,cz=a.z+abz*t,dx=p[k]-cx,dy=p[k+1]-cy,dz=p[k+2]-cz,d=Math.hypot(dx,dy,dz);
      if(d<r){const s=r/(d||1e-6);p[k]=cx+dx*s;p[k+1]=cy+dy*s;p[k+2]=cz+dz*s;}
    }
  }
  const nrm=geo.attributes.normal;
  function step(vel,left){
    const sp=Math.hypot(vel.x,vel.z);
    for(let i=0;i<ROWS;i++){
      const v=i/(ROWS-1),kSpring=i===0?1:i===1?.6:.05*(1-v)+.016;
      for(let j=0;j<COLS;j++){
        const k=(i*COLS+j)*3,t=j/(COLS-1)*2-1;
        if(i===0){p[k]=tgt[k];p[k+1]=tgt[k+1];p[k+2]=tgt[k+2];q[k]=p[k];q[k+1]=p[k+1];q[k+2]=p[k+2];continue;}
        const nx=nrm?nrm.getX(i*COLS+j):0,ny=nrm?nrm.getY(i*COLS+j):0,nz=nrm?nrm.getZ(i*COLS+j):-1;
        const wd=-(nx*vel.x+nz*vel.z); /* relative wind along the normal */
        let ax=nx*wd*5+left.x*t*sp*.9*v,ay=-3.5+ny*wd*5+sp*.45*v*v,az=nz*wd*5+left.z*t*sp*.9*v;
        ax+=Math.sin(time*2.3+i*.9+j*.5)*.25*v;az+=Math.sin(time*1.7+j*.8)*.3*v;
        const h2=STEP*STEP;
        for(let c=0;c<3;c++){const vv=(p[k+c]-q[k+c])*.965;q[k+c]=p[k+c];p[k+c]+=vv+[ax,ay,az][c]*h2;p[k+c]+=(tgt[k+c]-p[k+c])*kSpring;}
      }
    }
    for(let it=0;it<5;it++){
      for(const[l,r,d]of links){
        const a=l*3,b=r*3,dx=p[b]-p[a],dy=p[b+1]-p[a+1],dz=p[b+2]-p[a+2],len=Math.hypot(dx,dy,dz)||1e-6,f=(len-d)/len*.5;
        const pa=l<COLS,pb=r<COLS;
        if(!pa){p[a]+=dx*f*(pb?2:1);p[a+1]+=dy*f*(pb?2:1);p[a+2]+=dz*f*(pb?2:1);}
        if(!pb){p[b]-=dx*f*(pa?2:1);p[b+1]-=dy*f*(pa?2:1);p[b+2]-=dz*f*(pa?2:1);}
      }
      for(let i=2*COLS;i<N;i++){collide(i*3);if(p[i*3+1]<.03)p[i*3+1]=.03;}
    }
  }
  function write(){
    const pos=geo.attributes.position.array;for(let i=0;i<N*3;i++)pos[i]=p[i];
    geo.attributes.position.needsUpdate=true;geo.computeVertexNormals();
  }
  return {mesh,
    reset(){first=true;},
    /* vel: world velocity of the body, left: unit vector to the body's left */
    update(dt,vel,left){
      group.updateMatrixWorld(true);targets();
      /* the cloth travels with the body (relative motion only), so lag comes from air drag and inertia, not from a stretched chain */
      org.setFromMatrixPosition(group.matrixWorld);
      if(!first){const dx=org.x-last.x,dz=org.z-last.z;for(let i=0;i<N;i++){p[i*3]+=dx;p[i*3+2]+=dz;q[i*3]+=dx;q[i*3+2]+=dz;}}
      last.copy(org);
      caps.forEach(([a,b],c)=>{capPos[c][0].setFromMatrixPosition(bones[a].matrixWorld);capPos[c][1].setFromMatrixPosition(bones[b].matrixWorld);});
      capPos[8][1].y+=.14; /* torso capsule reaches the shoulders */
      if(first){p.set(tgt);q.set(tgt);first=false;write();}
      acc=Math.min(acc+dt,STEP*3);
      while(acc>=STEP){acc-=STEP;time+=STEP;step(vel,left);}
      write();
    }};
}
export {createCloak};
