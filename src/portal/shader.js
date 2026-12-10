import { GLSL_SRGB_TO_LINEAR, GLSL_OUTPUT } from '../materials.js';

/* The portal surface. It is a window: for every pixel we cast the camera ray through that point of the opening
   and look it up in a cube map that was captured from the REAL destination scene (see capture.js).
   Because the lookup uses the camera position in the gate's own space, moving sideways or closer shifts what you
   see (parallax) exactly like looking through a real window.
   - Distortion lives at the rim only: a lens bulge + flowing noise bend the ray near the edge, the centre is calm.
   - The rim is a thin molten line of irregular width (noise), hot gold in the middle fading to the realm's accent.
   - A realm change is a dial sweep: the new realm wipes across the opening, driven by dial.js. */
export const PORTAL_VS = `varying vec2 vUv;varying vec3 vLocal;uniform float uCy;
void main(){vUv=uv;vLocal=vec3(position.x,position.y+uCy,0.);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`;

export const PORTAL_FS = `precision highp float;
${GLSL_SRGB_TO_LINEAR}
uniform float uTime,uMix,uDir,uHover,uFlash,uLow,uHaveA,uHaveB,uMultA,uMultB,uCy,uRadius,uLive,uSkip,uMultL,uFrame,uLiveB,uMultLB,uCap;uniform vec2 uRes;uniform sampler2D uRT,uRTB;
uniform vec2 uDims;uniform vec3 uAccent,uCam,uEye;uniform int uShape;
uniform samplerCube uCubeA,uCubeB;uniform mat3 uRotA,uRotB;uniform sampler2D uTexA,uTexB;
varying vec2 vUv;varying vec3 vLocal;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<4;i++){v+=a*noise(p);p*=2.02;a*=.5;}return v;}
vec3 aces(vec3 c){
  const mat3 I=mat3(vec3(.59719,.076,.0284),vec3(.35458,.90834,.13383),vec3(.04823,.01566,.83777));
  const mat3 O=mat3(vec3(1.60475,-.10208,-.00327),vec3(-.53108,1.10813,-.07276),vec3(-.07367,-.00605,1.07602));
  c=I*(c/.6);c=(c*(c+.0245786)-.000090537)/(c*(.983729*c+.432951)+.238081);return clamp(O*c,0.,1.);
}
/* metres from the nearest rim, positive inside the opening (the floor edge is not a rim) */
float sdOpen(vec2 p){
  vec2 h=uDims*.5;
  if(uShape==0)return h.x-length(p);
  float y=p.y+h.y;
  if(uShape==1){
    float t=(y-.6*uDims.y)/(.4*uDims.y);
    float side=h.x-abs(p.x);if(t<=0.)return side;
    float f=abs(p.x)/h.x-(1.-pow(t,1.6));
    vec2 g=vec2(1./h.x,1.6*pow(max(t,1e-4),.6)/(.4*uDims.y));
    return min(min(side,-f/length(g)),uDims.y-y);
  }
  return min(h.x-abs(p.x),uDims.y-y);
}
/* cast the camera ray through the opening; the scene is assumed to sit on a big sphere around a virtual eye
   behind the window (uEye), which gives gentle parallax instead of a flat picture */
vec3 viewDir(vec3 rd){
  vec3 oc=uCam-uEye;float b=dot(oc,rd),c=dot(oc,oc)-uRadius*uRadius,disc=b*b-c;
  if(disc<0.)return rd;
  return normalize(oc+rd*(-b+sqrt(disc)));
}
vec3 sampleCube(samplerCube cube,mat3 rot,float mult,vec3 rd,vec3 inward,float ca){
  vec3 d=viewDir(rd);
  vec3 dr=viewDir(normalize(rd+inward*ca)),db=viewDir(normalize(rd-inward*ca)); /* chromatic split at the rim */
  vec3 c=vec3(textureCube(cube,rot*dr).r,textureCube(cube,rot*d).g,textureCube(cube,rot*db).b)*mult;
  /* the captured HDR can hold values of 20+ (lamps, speculars). Roll the brightest channel off to a ceiling of 0.75 so a bright
     view cannot clip or bloom into a white slab in the rotunda. The whole colour is scaled, so a hot pink stays pink. */
  float m=max(c.r,max(c.g,c.b)),m2=min(m,.4)+.35*(1.-exp(-max(m-.4,0.)/.35));
  return c*(m2/max(m,1e-4));
}
void main(){
  vec2 p=vLocal.xy-vec2(0.,uCy);
  float e0=sdOpen(p);if(e0<0.)discard;float e=max(e0-uFrame,0.); /* the molten line starts at the edge of the opening (a 20 cm hot band read as a white slab) */
  vec2 h=uDims*.5;float aspect=h.x/h.y;
  vec2 pn=p/h;float ang=atan(pn.y,pn.x);
  vec2 inw=-normalize(pn+1e-4);
  float t=uTime;
  /* every overlay (lens, glass, rim) fades out as the camera reaches the gate plane, so the live view is the plain destination at the crossing */
  float nz=mix(1.,smoothstep(.25,1.6,uCam.z),uLive*(1.-uSkip)*(gl_FrontFacing?1.:0.));
  float flow=fbm(vLocal.xy*3.2+vec2(0.,-t*.3));
  /* lens: strong only within ~0.7 m of the rim */
  /* the lens is metres wide, so up close it fills the screen: ease it to a quarter strength inside ~1.5 m */
  float rimK=pow(clamp(1.-e/.75,0.,1.),2.)*nz*mix(1.,.25+.75*smoothstep(1.5,6.,uCam.z),uLive*(1.-uSkip)*(gl_FrontFacing?1.:0.));
  float bulge=rimK*(.55+.35*(flow-.5)*2.+.1*uHover)+uFlash*.15*rimK;
  vec3 F=vec3(vLocal.xy+inw*bulge*.55+vec2(flow-.5,fbm(vLocal.xy*3.2+7.)-.5)*rimK*.5,0.);
  vec3 rd=normalize(F-uCam);
  rd+=vec3(fbm(vLocal.xy*2.+t*.07)-.5,fbm(vLocal.xy*2.+9.-t*.06)-.5,0.)*.006; /* faint heat shimmer, calm centre */
  rd=normalize(rd);
  vec3 inward3=vec3(inw,0.)*.5;float ca=rimK*.05;

  /* live view: the destination rendered through a virtual camera (live.js), looked up in screen space; the cube map stays the
     fallback (back face, off screen, iris, another portal rendering). The rim lens becomes a screen offset. */
  float lv=uLive*(1.-uSkip)*(gl_FrontFacing?1.:0.);
  vec3 a=vec3(0.),b=vec3(0.);
  if(lv<.999){
  if(uMix<.999){
    if(uHaveA>.5)a=sampleCube(uCubeA,uRotA,uMultA,rd,inward3,ca);
    else a=srgbToLinear(texture2D(uTexA,clamp(vUv,.001,.999)).rgb)*.8; /* painted preview until the capture exists */
  }
  if(uMix>.001){
    if(uHaveB>.5)b=sampleCube(uCubeB,uRotB,uMultB,rd,inward3,ca);
    else b=srgbToLinear(texture2D(uTexB,clamp(vUv,.001,.999)).rgb)*.8;
  }
  }
  /* dial switch: a full-surface crossfade (both realms are live), eased by the dial; a very soft slow drift keeps the fade from being flat.
     No edge, no glow. At rest the fade is exactly 0 or 1. */
  float inB=uMix<.001?0.:uMix>.999?1.:clamp(uMix+(fbm(vLocal.xy*1.3+t*.15)-.5)*.16*sin(3.14159*uMix),0.,1.);
  float band=0.;
  vec3 col=mix(a,b,inB);
  if(lv>0.){
    vec2 dl=F.xy-vLocal.xy,jx=dFdx(vLocal.xy),jy=dFdy(vLocal.xy);
    float det=jx.x*jy.y-jy.x*jx.y,ok=abs(det)>1e-12?1.:0.;det=ok>.5?det:1.;
    vec2 pxo=vec2(jy.y*dl.x-jy.x*dl.y,-jx.y*dl.x+jx.x*dl.y)/det*ok; /* metres on the opening -> pixels */
    vec2 ca2=(inw.x*vec2(jy.y,-jx.y)+inw.y*vec2(-jy.x,jx.x))/det*ok*rimK*.04;
    vec2 uv0=(gl_FragCoord.xy+pxo)/uRes;
    vec3 L=vec3(texture2D(uRT,clamp(uv0+ca2/uRes,.001,.999)).r,texture2D(uRT,clamp(uv0,.001,.999)).g,texture2D(uRT,clamp(uv0-ca2/uRes,.001,.999)).b)*uMultL;
    float lm=max(L.r,max(L.g,L.b)),lk=.6*uCap;L*=(min(lm,lk)+(uCap-lk)*(1.-exp(-max(lm-lk,0.)/(uCap-lk))))/max(lm,1e-4); /* soft ceiling, see main.js */
    if(inB>0.&&uLiveB>.5){vec3 Lb=vec3(texture2D(uRTB,clamp(uv0+ca2/uRes,.001,.999)).r,texture2D(uRTB,clamp(uv0,.001,.999)).g,texture2D(uRTB,clamp(uv0-ca2/uRes,.001,.999)).b)*uMultLB;L=mix(L,Lb,inB);}
    col=mix(col,L,lv); /* true colours: after the crossing this is exactly what the camera sees */
  }

  /* glassy depth: slightly dim and cool just inside the rim so the hot line reads against the view */
  col*=mix(1.,mix(.55,1.,smoothstep(0.,.45,e)),nz);
  if(uShape>0)col*=mix(1.,mix(.3,1.,smoothstep(0.,2.2,p.y+h.y)),nz); /* arch and lintel: the threshold at the floor is shadowed, the lit floor behind would otherwise glare */
  col+=uAccent*(.18*smoothstep(.7,0.,e)+.1*uHover*smoothstep(1.2,0.,e))*nz;

  /* molten rim: thin, irregular, hot centre fading to gold then the accent */
  float boost=uHover*.6+uFlash;
  float w=.025+.035*flow+.01*uHover;
  float line=smoothstep(w,0.,e+(flow-.5)*.035);
  float core=smoothstep(w*.4,0.,e+(flow-.5)*.02);
  float glow=exp(-e/(w*3.5))*.35;
  vec3 gold=vec3(1.,.5,.1);
  vec3 rim=mix(gold,uAccent*2.2,.25)*(line*(1.+boost*.5)+glow*(.6+boost*.4));
  rim+=vec3(1.,.6,.25)*core*(1.1+boost*.4);
  rim+=mix(gold,uAccent*2.5,.3)*band;
  rim*=(.9+.2*sin(t*3.+ang*5.))*nz;
  if(uLow>.5)col=clamp(col+aces(rim),0.,1.);else col+=rim;
  gl_FragColor=vec4(col,1.);
${GLSL_OUTPUT}
}`;

/* flat poster of a cube map, tone mapped and encoded by hand into an 8-bit target; it fills the picker cards */
export const POSTER_FS = `precision highp float;
uniform samplerCube uCube;uniform mat3 uRot;uniform float uMult,uLow;varying vec2 vUv;
${PORTAL_FS.match(/vec3 aces[\s\S]*?\n\}/)[0]}
void main(){
  vec2 px=(vUv-.5)*vec2(256.,384.);
  vec3 c=textureCube(uCube,uRot*normalize(vec3(px,-110.85))).rgb*uMult; /* 120 degrees over the 384 px height */
  c=uLow>.5?clamp(c,0.,1.):aces(c);
  gl_FragColor=vec4(pow(c,vec3(1./2.2)),1.);
}`;
