import * as THREE from 'three';
import { mulberry } from '../util.js';
import { GLSL_OUTPUT } from '../materials.js';

/* Sling-ring sparks: streaks are flung off the rim along the tangent (the direction the ring spins), fall with
   gravity and bounce once on the floor (y=0 of the gate). Everything is computed in the vertex shader from the
   time and a per-instance seed, so 700 streaks cost one draw call and no CPU work. Each streak is a quad stretched
   along its velocity, white-gold at birth, orange, then the realm's accent as it cools. */
const VS = `attribute vec4 aSeed;uniform float uTime,uBurst,uSize,uTint,uOutN;uniform sampler2D uOutline;uniform vec3 uAccent;
varying vec2 vQ;varying vec3 vCol;
float h(float x){return fract(sin(x*127.1+311.7)*43758.5453);}
void main(){
  float lf=1.3+aSeed.z*1.2,ph=uTime/lf+aSeed.y*13.,k=floor(ph),p=fract(ph),age=p*lf;
  float s=aSeed.x*91.7+k*7.31,r1=h(s),r2=h(s+1.3),r3=h(s+2.7),r4=h(s+4.1);
  vec4 o=texture2D(uOutline,vec2((floor(r1*(uOutN-1.))+.5)/uOutN,.5));
  vec2 tn=o.zw,nrm=vec2(tn.y,-tn.x);
  float boost=1.+uBurst*.9,sp=(2.2+5.5*r2*r2)*boost;
  vec2 v=tn*sp+nrm*(r3*1.6-.2)*boost+vec2(0.,r4*.8);
  float vz=(r4-.5)*1.4,g=7.5,x=o.x+v.x*age,y=o.y+v.y*age-.5*g*age*age,vy=v.y-g*age;
  if(y<0.){float th=(v.y+sqrt(v.y*v.y+2.*g*o.y))/g,a2=age-th,vb=.42*abs(v.y-g*th);
    x=o.x+v.x*(th+a2*.5);y=max(vb*a2-.5*g*a2*a2,0.);vy=vb-g*a2;}
  vec3 vel=vec3(v.x,vy,vz),w=vec3(x,y,(r3-.5)*.12+vz*age);
  float on=step(aSeed.w,.55+.45*min(uBurst,1.));
  vec3 head=(modelViewMatrix*vec4(w,1.)).xyz,tail=(modelViewMatrix*vec4(w-vel*.04*(1.-.5*p)*boost,1.)).xyz;
  vec2 d2=(tail-head).xy;float ln=length(d2);vec2 dd=ln>1e-5?d2/ln:vec2(1.,0.),nn=vec2(-dd.y,dd.x);
  float fade=smoothstep(0.,.04,p)*pow(1.-p,1.4);
  vec3 P=mix(head,tail,position.x);P.xy+=nn*position.y*uSize*(.5+aSeed.w*.9)*(1.+uBurst*.5)*(1.-.8*position.x);
  gl_Position=on>.5?projectionMatrix*vec4(P,1.):vec4(2.,2.,2.,1.);
  vec3 c=mix(vec3(1.,.5,.14),vec3(1.,.2,.03),smoothstep(0.,.4,p));
  c=mix(c,uAccent*1.6,uTint*smoothstep(.1,.8,p)+.15*uTint);
  vCol=c*(1.25+uBurst*1.2)*fade;vQ=position.xy;
}`;
const FS = `varying vec2 vQ;varying vec3 vCol;
void main(){float a=pow(max(1.-vQ.x,0.),1.3)*pow(max(1.-abs(vQ.y)*2.,0.),1.5);a*=1.+2.*smoothstep(.15,0.,vQ.x);
  gl_FragColor=vec4(vCol*a,1.);${GLSL_OUTPUT}}`;

export function buildSparks(outline, accent, count) {
  const n = outline.length, data = new Float32Array(n * 4);
  outline.forEach((p, i) => {
    const a = outline[Math.max(i - 1, 0)], b = outline[Math.min(i + 1, n - 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    data.set([p[0], p[1], (b[0] - a[0]) / l, (b[1] - a[1]) / l], i * 4);
  });
  const tex = new THREE.DataTexture(data, n, 1, THREE.RGBAFormat, THREE.FloatType);
  tex.minFilter = tex.magFilter = THREE.NearestFilter; tex.needsUpdate = true;
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -.5, 0, 0, .5, 0, 1, -.5, 0, 1, .5, 0]), 3));
  geo.setIndex([0, 1, 2, 2, 1, 3]);
  const r = mulberry(7), seeds = new Float32Array(count * 4).map(() => r());
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4)); geo.instanceCount = count;
  const mat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, side: THREE.DoubleSide, /* quad winding flips with the screen-space direction */ blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uBurst: { value: 0 }, uSize: { value: .06 }, uTint: { value: .55 }, uOutN: { value: n }, uOutline: { value: tex }, uAccent: { value: accent } } });
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.userData.count = count;
  return mesh;
}
