import * as THREE from "three";
import { FilesetResolver, FaceLandmarker } from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision/vision_bundle.mjs";
import { MeshoptDecoder } from "https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/meshopt_decoder.module.js";
import { CANON_XYZ } from "./canonical-face-3d.js";

// ============================================================================
// House with the Heads, v2. Each head is a relief mesh baked from one photo plus a depth map
// (tools/bake.py), registered in MediaPipe's canonical head space (cm). The live head pose
// (same tracker and stabiliser as slimeface v2) places it rigidly over the viewer's head.
// ============================================================================

const Q=new URLSearchParams(location.search);
// Picker order. The texts are the museum's own, from embassyofthefreemind.com/house-with-the-heads.
const HEADS=[
 {id:"bacchus",name:"Bacchus",greek:"Dionysus",text:"is the god of wine, festivity, ecstasy, intoxication, and drunkenness. In ancient times, he taught people to cultivate fruit trees, particularly grapevines, thereby bringing civilization to humanity. He governs chaotic pleasure and even madness. He also symbolizes inspiration in art. He is considered the counterpart of Apollo, who represents reason and order."},
 {id:"ceres",name:"Ceres",greek:"Demeter",text:"is the goddess of agriculture. She is also associated with fertility and motherhood. The sheaves of grain in her hair be seen as a symbol of potential and growth. A powerful, protective maternal force, she takes on the god of the underworld himself to get her daughter back, which, according to the myth, brought about the seasons."},
 {id:"dianna",name:"Diana",greek:"Artemis",text:"is the goddess of hunting, wild nature, birth, and the moon. She is also the protector of chastity. She is complementary to her twin brother Apollo, who is associated with the sun. She is associated with boundaries, like the boundary between the material world and the underworld"},
 {id:"mercury",name:"Mercury",greek:"Hermes",text:"is the god of trade, travellers, thieves, and profit. He is the messenger of the gods and, in that capacity, can go anywhere, from Mount Olympus to the underworld. Therefore, he also acts as a psychopomp, someone who guides newly deceased souls into the afterlife. Additionally, he is associated with eloquence."},
 {id:"minerva",name:"Minerva",greek:"Pallas Athena",text:"is the symbol of the divine power of reason, the human spirit, and wisdom. She was also revered as the goddess of justice and law. Ingenuity is one of her other aspects; as such, she is the patron of crafts(wo)men and artists. She also governs battle strategy, where her wisdom can be applied in a cold, calculating way, leading soldiers to victory."},
 {id:"apollo",name:"Apollo",greek:"Apollon",text:"is one of the most important gods in ancient Greece. He symbolizes beauty and order, perfection, harmony, balance, and reason. He is also the god of music and light, the sun. He is considered the epitome of male beauty and virtue. He is Diana's twin brother and is considered the counterpart to Bacchus, who represents intoxication and ecstasy."}];
const SECTION_ORDER=["apollo","ceres","mercury","minerva","bacchus","dianna"];   // the order on the museum's page
const NF=468,RAD2DEG=180/Math.PI;
const $=id=>document.getElementById(id);
const wcEl=$("webcam"),stage=$("stage"),statusEl=$("status"),introMsg=$("intro-msg"),btnStart=$("btn-start"),picker=$("picker"),statsEl=$("stats");
const isMobile=navigator.maxTouchPoints>0;
const SRC_MODE=Q.get("src");     // ?src=clip.mp4 drives the tracker from a video file instead of the camera

let look={size:1.08,depth:1,relight:.6,glaze:.35,stab:.5,expr:1};
try{Object.assign(look,JSON.parse(localStorage.getItem("hoh-look")||"{}"));}catch{}
let headIdx=Math.max(0,HEADS.findIndex(h=>h.id===Q.get("head")));
const saved=k=>{try{return localStorage.getItem(k);}catch{return null;}},save=(k,v)=>{try{localStorage.setItem(k,v);}catch{}};
// layout: "pick" = one bust and a picker; "sections" = all six down a page, like the museum's own. material: porcelain or stone.
const mode={layout:Q.get("layout")||saved("hoh-layout")||"pick",mat:Q.get("mat")||saved("hoh-mat")||"porcelain"};
if(mode.layout!=="sections")mode.layout="pick";if(mode.mat!=="stone")mode.mat="porcelain";
let cW=1280,cH=720,infW=960,infH=540;
const infC=document.createElement("canvas"),infX=infC.getContext("2d");

// --- Camera / clip source ---
async function startCam(){
  if(SRC_MODE){
    wcEl.crossOrigin="anonymous";wcEl.src=SRC_MODE;wcEl.loop=true;
    await new Promise((res,rej)=>{wcEl.addEventListener("loadedmetadata",res,{once:true});wcEl.addEventListener("error",()=>rej(new Error("clip failed to load")),{once:true});});
    const fz=Q.get("freeze");
    if(fz!=null){wcEl.currentTime=parseFloat(fz)||0;await new Promise(r=>wcEl.addEventListener("seeked",r,{once:true}));}
    else await wcEl.play();
  }else{
    if(!navigator.mediaDevices?.getUserMedia){const e=new Error("no-gum");e.name="UnsupportedError";throw e;}
    const s=await navigator.mediaDevices.getUserMedia({video:{width:{ideal:1280},height:{ideal:720},facingMode:"user"},audio:false});
    s.getVideoTracks()[0].addEventListener("ended",()=>{statusEl.textContent="The camera stopped. Reload the page to start again.";});
    wcEl.srcObject=s;await wcEl.play();
  }
  cW=wcEl.videoWidth;cH=wcEl.videoHeight;
  const long=isMobile?640:960,k=long/Math.max(cW,cH);infW=Math.round(cW*k);infH=Math.round(cH*k);infC.width=infW;infC.height=infH;
}
function camMsg(e){
  const n=e?.name||"";
  if(!window.isSecureContext)return "This page has to be served over HTTPS to reach the camera.";
  if(n==="UnsupportedError")return "This browser will not give a page camera access. Try Chrome, Edge or Safari.";
  if(n==="NotAllowedError"||n==="SecurityError")return "Camera access was blocked. Allow the camera for this site in the browser's address bar, then try again.";
  if(n==="NotFoundError"||n==="DevicesNotFoundError")return "No camera found.";
  if(n==="NotReadableError"||n==="TrackStartError"||n==="AbortError")return "Another app is using the camera. Close it, then try again.";
  return (e?.message||"The camera could not be started")+".";
}

// ============================================================================
// Three.js scene: one relief head on a plain blue backdrop (pixel units, mirrored in x like a mirror)
// ============================================================================
let scene,cam,ren,headMesh=null,headMat,headMeta=null;
// One porcelain for everything that is not a photograph: the generated bust and the relief cut from it must match exactly.
// One material for everything that is not a photograph, so the generated bust and the relief cut from it match exactly.
// n = lit normal (turns with the head), no = the same normal in the statue's own frame (weathering stays put on the statue),
// cav = how deep in a hollow the point sits (-1 ridge .. +1 hollow), baked by tools/glb_pose.py.
// "stone" is the weathered, painted stone of the busts on the façade: matt, dirt in the hollows and underneath, washed edges.
const PORCELAIN=`const vec3 L=vec3(-.36,.48,.8);
uniform float stone;
float h3(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}
float vn(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
  return mix(mix(mix(h3(i),h3(i+vec3(1.,0.,0.)),f.x),mix(h3(i+vec3(0.,1.,0.)),h3(i+vec3(1.,1.,0.)),f.x),f.y),
             mix(mix(h3(i+vec3(0.,0.,1.)),h3(i+vec3(1.,0.,1.)),f.x),mix(h3(i+vec3(0.,1.,1.)),h3(i+vec3(1.,1.,1.)),f.x),f.y),f.z);}
float fbm(vec3 p){return vn(p)*.52+vn(p*2.03+7.1)*.26+vn(p*4.01+3.3)*.14+vn(p*8.1+1.7)*.08;}
// Painted stone as it looks on the façade (refs/index.html): a pale, chalky off-white, smooth rather than speckled,
// with grey grime packed into the hollows and under overhangs, faint runs below them, and edges rubbed lighter.
vec3 stoneAlbedo(vec3 p,vec3 no,float cav){
  float tone=fbm(p*.13),fine=vn(p*21.)*.5+vn(p*47.)*.5,pore=smoothstep(.83,.9,vn(p*38.))*smoothstep(.35,.7,vn(p*3.1));
  vec3 c=mix(vec3(.86,.845,.8),vec3(.78,.775,.75),smoothstep(.28,.75,tone))*(.975+.05*fine)*(1.-.1*pore);
  float run=smoothstep(.5,.85,fbm(vec3(p.x*1.4,p.y*.07,p.z*1.4)+3.7));
  float dirt=smoothstep(.02,.62,cav)*1.05+.38*smoothstep(.05,-.85,no.y)+.2*run*smoothstep(.9,-.2,no.y);
  dirt=clamp(dirt*(.72+.56*fbm(p*.7+11.)),0.,1.);
  c=mix(c,mix(vec3(.4,.39,.37),vec3(.3,.29,.27),smoothstep(.5,1.,dirt)),dirt*.85);
  c=mix(c,vec3(.52,.55,.47),.1*smoothstep(.55,.8,fbm(p*.33+5.))*smoothstep(.2,-.6,no.y));   // a trace of green low down, out of the sun
  return mix(c,vec3(.93,.92,.885),.55*smoothstep(.1,.8,-cav));}
// daylight: warm where the sun reaches, cool in the shade, nothing shiny
vec3 stoneGrade(float lit){return mix(vec3(.4,.43,.5),vec3(1.,.97,.9),lit);}
vec3 stoneLight(vec3 n,float cav){
  float ao=1.-.55*smoothstep(0.,1.,cav),sun=max(dot(n,L)*.7+.3,0.);
  return stoneGrade(clamp(.25*(.5+.5*n.y)*ao+.85*sun*sun*mix(1.,ao,.6),0.,1.));}
vec3 surface(vec3 n,vec3 no,float glaze,vec3 p,float cav){
  if(stone>.5)return stoneAlbedo(p,no,cav)*stoneLight(n,cav);
  float ao=1.-.36*smoothstep(0.,.95,cav);
  vec3 c=vec3(.9,.9,.89)*(.56+.5*max(dot(n,L),0.))*(.86+.14*smoothstep(-.6,.5,n.y))*ao;
  return c+glaze*.5*ao*pow(max(dot(n,normalize(L+vec3(0.,0.,1.))),0.),48.);}`;
const VS=`
attribute float aShade;attribute float aSide;attribute vec3 aLm;attribute vec4 aW;
uniform sampler2D tDisp;uniform vec3 viewDir;
varying vec2 vUv;varying vec3 vN;varying vec3 vN0;varying float vShade;varying float vSide;varying float vFace;varying vec3 vP;varying vec3 vWp;
void main(){vUv=uv;vP=position;vShade=aShade;vFace=abs(dot(normal,viewDir));vN0=vec3(-normal.x,normal.y,normal.z);vN=normalize(mat3(modelMatrix)*normal);
  // expression: each vertex rides up to three face landmarks, whose live offsets (cm, head frame) sit in a 512x1 float texture
  vec3 d=texelFetch(tDisp,ivec2(int(aLm.x),0),0).xyz*aW.x+texelFetch(tDisp,ivec2(int(aLm.y),0),0).xyz*aW.y+texelFetch(tDisp,ivec2(int(aLm.z),0),0).xyz*aW.z;
  vSide=aSide;
  vWp=(modelMatrix*vec4(position+d,1.)).xyz;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position+d,1.);}`;
const FS=`
uniform sampler2D map;uniform sampler2D tStone;uniform float relight;uniform float glaze;uniform float hasBack;uniform float nmap;uniform mat3 nMat;
varying vec2 vUv;varying vec3 vN;varying vec3 vN0;varying float vShade;varying float vSide;varying float vFace;varying vec3 vP;varying vec3 vWp;
${PORCELAIN}
void main(){
  vec4 t=texture2D(map,vUv);
  float cav=step(1.5,vShade);                 // the strip of surface that bridges upper and lower lip
  float wall=(1.-cav)*(1.-vShade);                     // 0 on the photographed front, up to 1 at the back of the side wall
  float a=mix(t.a,1.,step(.001,wall));
  if(a<.5)discard;
  if(hasBack>.5&&cav<.5&&wall<.001&&vFace<.14)discard;   // surface the photo saw edge-on: let the full 3D bust behind show instead
  vec3 n=normalize(vN);if(!gl_FrontFacing)n=-n;
  vec3 n0=normalize(vN0);if(n0.z<0.)n0=-n0;
  // the photo already carries its own studio light; shift it by how far each normal has turned since then
  float d1=.62+.5*max(dot(n,L),0.),d0=.62+.5*max(dot(n0,L),0.);
  vec3 front=t.rgb*mix(1.,d1/d0,relight);
  vec3 h=normalize(L+vec3(0.,0.,1.));
  front+=glaze*.5*pow(max(dot(n,h),0.),48.);
  // stone: the baked matt version of the photo (gloss painted out) gives the light and shade, its hollows hold the dirt
  if(stone>.5){vec3 sm=texture2D(tStone,vUv).rgb;float pc=sm.g*2.-1.;
    front=stoneAlbedo(vP,n0,pc)*stoneGrade(smoothstep(.32,.97,sm.r)*mix(1.,d1/d0,relight))*(1.-.42*smoothstep(.05,.85,pc));}
  // side wall: plain, lit by its own shape, darker towards the back
  vec3 side=surface(n,n0,0.,vP,0.)*mix(1.,.6,wall);
  // surface the photo only saw edge-on carries a smeared texture: show it plain instead
  front=mix(front,surface(n,n0,0.,vP,0.),smoothstep(.42,.16,vFace)*(1.-cav));
  // relief cut from a generated bust: the texture holds its normal (x,y) and cavity (b), lit exactly like the bust around it
  if(nmap>.5){vec3 m=vec3(t.rg*2.-1.,0.);m.z=sqrt(max(0.,1.-dot(m.xy,m.xy)));front=surface(normalize(nMat*m),m,glaze,vP,t.b*2.-1.);}
  vec3 c=mix(front,side,smoothstep(0.,.3,wall));
  // inside the mouth: a real recess behind the lips (roof, floor, back), the same material, darker the deeper it goes
  if(cav>.5){vec3 fn=normalize(cross(dFdx(vWp),dFdy(vWp)));if(fn.z<0.)fn=-fn;
    float deep=1.-abs(vSide);vec3 no=normalize(vec3(0.,-sign(vSide+1e-4)*.9,.45));
    c=surface(fn,no,glaze*.5,vP,.35+.65*deep)*mix(.82,.3,smoothstep(0.,1.,deep));}
  gl_FragColor=vec4(c,1.);
  #include <colorspace_fragment>
}`;

const BLUE=0xa4bacd;   // the blue of the House with the Heads videos on the museum site
let vW=1,vH=1;
// The bust: the full generated 3D head minus the patch of face that the relief replaces (tools/glb_back.py, glb-pack).
const BACK_VS=`attribute vec4 aNC;varying vec3 vN;varying vec3 vNo;varying vec3 vP;varying float vCav;
void main(){vP=position;vNo=aNC.xyz;vCav=aNC.w;vN=normalize(mat3(modelMatrix)*aNC.xyz);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
const BACK_FS=`uniform float glaze;varying vec3 vN;varying vec3 vNo;varying vec3 vP;varying float vCav;
${PORCELAIN}
void main(){vec3 n=normalize(vN);   // no flip for back faces: a thinned bust has a few folded triangles whose normals are still right
  gl_FragColor=vec4(surface(n,normalize(vNo),glaze,vP,vCav),1.);
  #include <colorspace_fragment>
}`;
let backMesh=null,backMat;
function initThree(){
  scene=new THREE.Scene();
  cam=new THREE.OrthographicCamera(0,1,1,0,-4000,4000);cam.position.z=1;
  ren=new THREE.WebGLRenderer({antialias:true,alpha:false,preserveDrawingBuffer:Q.has("src")});
  ren.setClearColor(BLUE,1);stage.appendChild(ren.domElement);fitRenderer();addEventListener("resize",fitRenderer);
  headMat=new THREE.ShaderMaterial({vertexShader:VS,fragmentShader:FS,side:THREE.DoubleSide,alphaToCoverage:true,
    uniforms:{map:{value:null},tStone:{value:null},hasBack:{value:0},nmap:{value:0},nMat:{value:new THREE.Matrix3()},tDisp:{value:dispTex},viewDir:{value:new THREE.Vector3(0,0,1)},relight:{value:look.relight},glaze:{value:look.glaze},stone:{value:0}}});
  backMat=new THREE.ShaderMaterial({vertexShader:BACK_VS,fragmentShader:BACK_FS,side:THREE.DoubleSide,uniforms:{glaze:{value:look.glaze},stone:{value:0}}});
  backMesh=new THREE.Mesh(new THREE.BufferGeometry(),backMat);backMesh.matrixAutoUpdate=false;backMesh.frustumCulled=false;backMesh.visible=false;scene.add(backMesh);
}
const calm=matchMedia("(prefers-reduced-motion: reduce)").matches;
const discs=[];   // sectioned layout: {i: index into HEADS, el: section, cv: 2D canvas inside the blue disc, cx: its context}
function fitRenderer(){
  let dpr=Math.min(devicePixelRatio,2);
  if(mode.layout==="sections"&&discs.length){dpr=Math.min(2,dpr*1.3);/* the discs grow as they scroll, so draw them a little finer */vW=vH=Math.max(120,Math.round(discs[0].cv.clientWidth));
    for(const d of discs){d.cv.width=d.cv.height=Math.round(vW*dpr);}}
  else{vW=innerWidth;vH=innerHeight;}
  ren.setPixelRatio(dpr);ren.setSize(vW,vH,false);
  cam.right=vW;cam.top=vH;cam.updateProjectionMatrix();
}

// --- Heads: baked relief (grid of canonical-space points + side wall) ---
const cache=new Map(),ready={};
async function loadHead(h){
  if(cache.has(h.id))return cache.get(h.id);
  const p=(async()=>{
    const meta=await fetch(`heads/${h.id}.json`).then(r=>r.json());
    const [buf,skin,tex,backBuf,stoneTex]=await Promise.all([
      fetch(`heads/${h.id}.bin`).then(r=>r.arrayBuffer()),
      fetch(`heads/${h.id}.skin.bin`).then(r=>r.arrayBuffer()),
      new THREE.TextureLoader().loadAsync(`heads/${h.id}.webp`),
      meta.back?fetch(`heads/${h.id}.back.bin`).then(r=>r.arrayBuffer()):null,
      meta.mode==="photo"?new THREE.TextureLoader().loadAsync(`heads/${h.id}.stone.webp`):null]);
    if(stoneTex){stoneTex.colorSpace=THREE.NoColorSpace;stoneTex.anisotropy=4;}
    tex.colorSpace=meta.mode==="glb"?THREE.NoColorSpace:THREE.SRGBColorSpace;tex.anisotropy=4;
    const {nx,ny,wall:nw,rings:nr,seam}=meta,nv=nx*ny,wv=nw*nr,ns=seam.length;
    const grid=new Float32Array(buf,0,nv*3),wpos=new Float32Array(buf,nv*12,wv*3),wuv=new Float32Array(buf,nv*12+wv*12,nw*2);
    const quad=new Uint8Array(buf,nv*12+wv*12+nw*8,(nx-1)*(ny-1));
    const sn=nv+nw,sId=new Uint16Array(skin,0,sn*3),sW=new Uint8Array(skin,sn*6,sn*4);
    // vertex layout: grid | wall rings | lower-lip copies of the seam | mouth recess (upper edge, lower edge, back of roof, back of floor)
    const oLow=nv+wv,oCav=oLow+ns,total=oCav+ns*4;
    const pos=new Float32Array(total*3),uv=new Float32Array(total*2),shade=new Float32Array(total).fill(1),side=new Float32Array(total);
    const aLm=new Uint16Array(total*3),aW=new Uint8Array(total*4);
    pos.set(grid);pos.set(wpos,nv*3);aLm.set(sId.subarray(0,nv*3));aW.set(sW.subarray(0,nv*4));
    for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){const k=j*nx+i;uv[k*2]=i/(nx-1);uv[k*2+1]=1-j/(ny-1);}
    for(let r=0;r<nr;r++){aLm.set(sId.subarray(nv*3),(nv+r*nw)*3);aW.set(sW.subarray(nv*4),(nv+r*nw)*4);
      for(let i=0;i<nw;i++){const o=nv+r*nw+i;uv[o*2]=wuv[i*2];uv[o*2+1]=wuv[i*2+1];shade[o]=Math.min(.999,1-r/(nr-1));}}
    // lip seam: the baked seam vertex keeps the upper lip's skinning, its copy gets the lower lip's
    const lowOf=new Map(),put=(o,q,sk)=>{pos.set(q.p,o*3);uv.set(q.uv,o*2);aLm.set([sk[0],sk[1],0],o*3);aW.set([sk[2],sk[3],0,0],o*4);};
    seam.forEach((q,n)=>{put(q.k,q,q.up);put(oLow+n,q,q.lo);lowOf.set(q.k,oLow+n);
      put(oCav+n,q,q.up);shade[oCav+n]=2;side[oCav+n]=1;put(oCav+ns+n,q,q.lo);shade[oCav+ns+n]=2;side[oCav+ns+n]=-1;
      // the recess runs straight back from each lip (roof and floor) to a back wall, deepest in the middle of the mouth
      const u=n/(ns-1),dz=2.2*Math.pow(Math.sin(Math.PI*u),.6),back={p:[q.p[0]*(1-.1*Math.sin(Math.PI*u)),q.p[1],q.p[2]-dz],uv:q.uv};
      put(oCav+2*ns+n,back,q.up);shade[oCav+2*ns+n]=2;side[oCav+2*ns+n]=.01;put(oCav+3*ns+n,back,q.lo);shade[oCav+3*ns+n]=2;side[oCav+3*ns+n]=-.01;});
    const isS=k=>lowOf.has(k),lo=k=>lowOf.get(k)??k,idx=[];
    for(let j=0;j<ny-1;j++)for(let i=0;i<nx-1;i++){if(!quad[j*(nx-1)+i])continue;
      const TL=j*nx+i,TR=TL+1,BL=TL+nx,BR=BL+1;
      if(isS(TL)&&isS(BR))idx.push(TL,BR,TR, lo(TL),BL,lo(BR));            // seam runs down this quad's diagonal
      else if(isS(TR)&&isS(BL))idx.push(TL,BL,TR, lo(TR),lo(BL),BR);        // seam runs up it
      else if(isS(TL)||isS(TR))idx.push(lo(TL),BL,lo(TR), lo(TR),BL,BR);    // quad hangs below the seam: lower lip
      else idx.push(TL,BL,TR, TR,BL,BR);}
    for(let n=0;n<ns-1;n++){const a=oCav+n,b=a+1,c=a+ns,d=c+1,r=a+2*ns,r2=r+1,f=a+3*ns,f2=f+1;idx.push(a,r,b,b,r,r2, r,f,r2,r2,f,f2, f,c,f2,f2,c,d);}
    if(!backBuf)for(let r=0;r<nr-1;r++)for(let i=0;i<nw;i++){const a=nv+r*nw+i,b=nv+r*nw+(i+1)%nw,c=a+nw,d=b+nw;idx.push(a,c,b,b,c,d);}
    const geo=new THREE.BufferGeometry();
    geo.setAttribute("position",new THREE.BufferAttribute(pos,3));geo.setAttribute("uv",new THREE.BufferAttribute(uv,2));
    geo.setAttribute("aLm",new THREE.BufferAttribute(aLm,3));geo.setAttribute("aW",new THREE.BufferAttribute(aW,4,true));
    geo.setAttribute("aShade",new THREE.BufferAttribute(shade,1));geo.setAttribute("aSide",new THREE.BufferAttribute(side,1));geo.setIndex(idx);geo.computeVertexNormals();
    let back=null;
    if(backBuf){   // the bust: positions (u16), normal + cavity (i8) and indices, each meshopt-compressed by tools/glb-pack
      await MeshoptDecoder.ready;const B=meta.back,src=new Uint8Array(backBuf),[b0,b1,b2]=B.bytes;
      const q=new Uint16Array(B.nv*4),nc=new Int8Array(B.nv*4),ix=new Uint32Array(B.ni),bp=new Float32Array(B.nv*3);
      MeshoptDecoder.decodeVertexBuffer(new Uint8Array(q.buffer),B.nv,8,src.subarray(0,b0));
      MeshoptDecoder.decodeVertexBuffer(new Uint8Array(nc.buffer),B.nv,4,src.subarray(b0,b0+b1));
      MeshoptDecoder.decodeIndexBuffer(new Uint8Array(ix.buffer),B.ni,4,src.subarray(b0+b1,b0+b1+b2));
      for(let i=0;i<B.nv;i++)for(let k=0;k<3;k++)bp[i*3+k]=q[i*4+k]*B.scale+B.min[k];
      back=new THREE.BufferGeometry();back.setAttribute("position",new THREE.BufferAttribute(bp,3));
      back.setAttribute("aNC",new THREE.BufferAttribute(nc,4,true));back.setIndex(new THREE.BufferAttribute(ix,1));}
    return ready[h.id]={geo,tex,meta,back,stoneTex};
  })();
  cache.set(h.id,p);return p;
}
let showing=-1;
function useHead(i){   // point the one pair of meshes at head i; false while it is still loading
  const h=ready[HEADS[i].id];if(!h)return false;
  const {geo,tex,meta,back,stoneTex}=h;headMat.uniforms.tStone.value=stoneTex||tex;
  if(!headMesh){headMesh=new THREE.Mesh(geo,headMat);headMesh.matrixAutoUpdate=false;headMesh.frustumCulled=false;scene.add(headMesh);}
  headMesh.geometry=geo;headMat.uniforms.map.value=tex;headMeta=meta;headMat.uniforms.viewDir.value.fromArray(meta.view);
  backMesh.visible=!!back;if(back)backMesh.geometry=back;
  const glb=meta.mode==="glb";headMat.uniforms.hasBack.value=back&&!glb?1:0;headMat.uniforms.nmap.value=glb?1:0;
  if(meta.rest){const r=meta.rest;mRest.set(r[0],r[1],r[2],0,r[3],r[4],r[5],0,r[6],r[7],r[8],0,0,0,0,1);}else mRest.identity();
  return true;
}
async function showHead(i){
  headIdx=i;for(const b of picker.children)b.setAttribute("aria-pressed",String(+b.dataset.i===i));
  await loadHead(HEADS[i]);if(headIdx!==i)return;
  useHead(i);showing=i;
  for(const h of HEADS)loadHead(h);   // warm the others so switching is instant
}

// ============================================================================
// Tracking: MediaPipe matrix -> Gauss-Newton refinement -> dead zone + One Euro (from slimeface v2)
// ============================================================================
let faceLM=null;
async function initMP(){
  const vis=await FilesetResolver.forVisionTasks("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision/wasm");
  const o={baseOptions:{modelAssetPath:"https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task"},runningMode:"VIDEO",numFaces:1,outputFaceBlendshapes:true,outputFacialTransformationMatrixes:true,minFaceDetectionConfidence:.35,minFacePresenceConfidence:.35,minTrackingConfidence:.35};
  try{faceLM=await FaceLandmarker.createFromOptions(vis,{...o,baseOptions:{...o.baseOptions,delegate:"GPU"}})}catch{faceLM=await FaceLandmarker.createFromOptions(vis,o)}
}
class OneEuro{
  constructor(n,minCut,beta,dCut=1){this.n=n;this.minCut=minCut;this.beta=beta;this.dCut=dCut;this.x=new Float32Array(n);this.dx=new Float32Array(n);this.init=false;}
  reset(){this.init=false;}
  static alpha(fc,te){const tau=1/(2*Math.PI*fc);return 1/(1+tau/te);}
  step(cur,te){
    const n=this.n,x=this.x,dx=this.dx;
    if(!this.init){for(let i=0;i<n;i++){x[i]=cur[i];dx[i]=0;}this.init=true;return x;}
    const ad=OneEuro.alpha(this.dCut,te),mc=this.minCut,b=this.beta;
    for(let i=0;i<n;i++){const d=(cur[i]-x[i])/te;const dh=dx[i]+ad*(d-dx[i]);dx[i]=dh;const a=OneEuro.alpha(mc+b*Math.abs(dh),te);x[i]+=a*(cur[i]-x[i]);}
    return x;
  }
}
const norm3=v=>{const l=Math.hypot(v[0],v[1],v[2])||1;return[v[0]/l,v[1]/l,v[2]/l];};
function solve3(A,b){
  const det=A[0]*(A[4]*A[8]-A[5]*A[7])-A[1]*(A[3]*A[8]-A[5]*A[6])+A[2]*(A[3]*A[7]-A[4]*A[6]);if(Math.abs(det)<1e-12)return[0,0,0];
  return[(b[0]*(A[4]*A[8]-A[5]*A[7])-A[1]*(b[1]*A[8]-A[5]*b[2])+A[2]*(b[1]*A[7]-A[4]*b[2]))/det,
         (A[0]*(b[1]*A[8]-A[5]*b[2])-b[0]*(A[3]*A[8]-A[5]*A[6])+A[2]*(A[3]*b[2]-b[1]*A[6]))/det,
         (A[0]*(A[4]*b[2]-b[1]*A[7])-A[1]*(A[3]*b[2]-b[1]*A[6])+b[0]*(A[3]*A[7]-A[4]*A[6]))/det];
}
const rawLM=new Float32Array(NF*3),rawR=new Float32Array(9),R=new Float32Array([1,0,0,0,1,0,0,0,1]),Rtmp=new Float32Array(9),Rhold=new Float32Array(9),Rtmp2=new Float32Array(9),rigidQ=new Float32Array(NF*3),poseIn=new Float32Array(4);
let fitS=1,fitT=[0,0,0];
const rFilter=new OneEuro(9,1,3,1),poseFilter=new OneEuro(4,1.5,.02,1),rotFilter=new OneEuro(9,1.5,4,1);
let dzPx=0,dzRot=0,dzScale=0;
function applyStability(){const st=look.stab,mc=3.5*Math.pow(.12,st);poseFilter.minCut=mc;rotFilter.minCut=mc;rFilter.minCut=Math.max(.5,mc);dzPx=.011*st;dzRot=.9*st/RAD2DEG;dzScale=.007*st;}
const hold={s:0,t:[0,0,0],init:false};
const deadZone=(raw,h,dz,creep)=>{const d=raw-h;return Math.abs(d)<dz?h+d*creep:raw-Math.sign(d)*dz;};
function orthonormalize(m){ // m: row-major, columns are the head axes
  let c0=norm3([m[0],m[3],m[6]]),c1=[m[1],m[4],m[7]];
  const d=c0[0]*c1[0]+c0[1]*c1[1]+c0[2]*c1[2];c1=norm3([c1[0]-d*c0[0],c1[1]-d*c0[1],c1[2]-d*c0[2]]);
  const c2=[c0[1]*c1[2]-c0[2]*c1[1],c0[2]*c1[0]-c0[0]*c1[2],c0[0]*c1[1]-c0[1]*c1[0]];
  R[0]=c0[0];R[3]=c0[1];R[6]=c0[2];R[1]=c1[0];R[4]=c1[1];R[7]=c1[2];R[2]=c2[0];R[5]=c2[1];R[8]=c2[2];
}
function logR(A,B){ // rotation vector of A*B^T
  const M=[A[0]*B[0]+A[1]*B[1]+A[2]*B[2],A[0]*B[3]+A[1]*B[4]+A[2]*B[5],A[0]*B[6]+A[1]*B[7]+A[2]*B[8],
           A[3]*B[0]+A[4]*B[1]+A[5]*B[2],A[3]*B[3]+A[4]*B[4]+A[5]*B[5],A[3]*B[6]+A[4]*B[7]+A[5]*B[8],
           A[6]*B[0]+A[7]*B[1]+A[8]*B[2],A[6]*B[3]+A[7]*B[4]+A[8]*B[5],A[6]*B[6]+A[7]*B[7]+A[8]*B[8]];
  const c=Math.max(-1,Math.min(1,(M[0]+M[4]+M[8]-1)/2)),th=Math.acos(c);if(th<1e-6)return[0,0,0];
  const k=th/(2*Math.sin(th));return[(M[7]-M[5])*k,(M[2]-M[6])*k,(M[3]-M[1])*k];
}
function rodrigues(w,B,out){ // out = exp([w]x) * B
  const th=Math.hypot(w[0],w[1],w[2]);if(th<1e-9){out.set(B);return;}
  const kx=w[0]/th,ky=w[1]/th,kz=w[2]/th,c=Math.cos(th),sn=Math.sin(th),v=1-c;
  const D=[c+kx*kx*v,kx*ky*v-kz*sn,kx*kz*v+ky*sn, ky*kx*v+kz*sn,c+ky*ky*v,ky*kz*v-kx*sn, kz*kx*v-ky*sn,kz*ky*v+kx*sn,c+kz*kz*v];
  for(let r=0;r<3;r++)for(let cc=0;cc<3;cc++)out[r*3+cc]=D[r*3]*B[cc]+D[r*3+1]*B[3+cc]+D[r*3+2]*B[6+cc];
}
// The pose is fitted on the rigid part of the face only (brow ridge, nose bridge, temples, cheekbones). Fitted on all
// landmarks, an opening jaw reads as a taller, nearer face and the whole head grows and slides.
const LIDS=[33,246,161,160,159,158,157,173,133,7,163,144,145,153,154,155,263,466,388,387,386,385,384,398,362,249,390,373,374,380,381,382];
const wRig=new Float32Array(NF);let wRigSum=0;for(let i=0;i<NF;i++){wRig[i]=CANON_XYZ[i*3+1]>-1.6&&!LIDS.includes(i)?1:0;wRigSum+=wRig[i];}
function rigidFit(lm){ // least-squares scale + translation of R*canonical against the live landmarks (image px, y up)
  let px=0,py=0,pz=0,qx=0,qy=0,qz=0;
  for(let i=0;i<NF;i++){const cx=CANON_XYZ[i*3],cy=CANON_XYZ[i*3+1],cz=CANON_XYZ[i*3+2];
    const x=R[0]*cx+R[1]*cy+R[2]*cz,y=R[3]*cx+R[4]*cy+R[5]*cz,z=R[6]*cx+R[7]*cy+R[8]*cz;
    rigidQ[i*3]=x;rigidQ[i*3+1]=y;rigidQ[i*3+2]=z;const w=wRig[i];if(!w)continue;qx+=x;qy+=y;qz+=z;px+=lm[i*3]*cW;py+=(1-lm[i*3+1])*cH;pz+=-lm[i*3+2]*cW;}
  px/=wRigSum;py/=wRigSum;pz/=wRigSum;qx/=wRigSum;qy/=wRigSum;qz/=wRigSum;
  let num=0,den=0;
  for(let i=0;i<NF;i++){if(!wRig[i])continue;const ax=lm[i*3]*cW-px,ay=(1-lm[i*3+1])*cH-py,bx=rigidQ[i*3]-qx,by=rigidQ[i*3+1]-qy;num+=ax*bx+ay*by;den+=bx*bx+by*by;}
  fitS=den>0?num/den:1;fitT=[px-fitS*qx,py-fitS*qy,pz-fitS*qz];
}
function refineR(lm){ // MediaPipe's matrix under-reports the turn; three small-angle Gauss-Newton steps on xy reprojection fix it
  for(let iter=0;iter<3;iter++){
    rigidFit(lm);
    const s=fitS,T=fitT,A=new Float64Array(9),b=new Float64Array(3);
    for(let i=0;i<NF;i++){if(!wRig[i])continue;
      const qx=rigidQ[i*3],qy=rigidQ[i*3+1],qz=rigidQ[i*3+2];
      const rx=lm[i*3]*cW-(s*qx+T[0]),ry=(1-lm[i*3+1])*cH-(s*qy+T[1]);
      const j1x=s*qz,j2x=-s*qy,j0y=-s*qz,j2y=s*qx;
      A[0]+=j0y*j0y;A[2]+=j0y*j2y;A[4]+=j1x*j1x;A[5]+=j1x*j2x;A[8]+=j2x*j2x+j2y*j2y;
      b[0]+=j0y*ry;b[1]+=j1x*rx;b[2]+=j2x*rx+j2y*ry;
    }
    A[3]=A[1];A[6]=A[2];A[7]=A[5];for(let k=0;k<9;k+=4)A[k]+=1e-6;
    const w=solve3(A,b),th=Math.hypot(w[0],w[1],w[2]);
    if(!(th>1e-7)||!isFinite(th))break;
    rodrigues(w,R,Rtmp);orthonormalize(Rtmp);
    if(th<1e-4)break;
  }
  rigidFit(lm);
}
function stabilise(dt){ // dead zone with creep, then One Euro, on scale / translation / rotation
  const creep=Math.min(1,dt*3);
  if(!hold.init){hold.s=fitS;hold.t=fitT.slice();Rhold.set(R);hold.init=true;}
  const fw=fitS*15.5;
  hold.s=deadZone(fitS,hold.s,dzScale*fitS,creep);
  for(let k=0;k<3;k++)hold.t[k]=deadZone(fitT[k],hold.t[k],dzPx*fw,creep);
  const w=logR(R,Rhold),th=Math.hypot(w[0],w[1],w[2]);
  if(th<dzRot){w[0]*=creep;w[1]*=creep;w[2]*=creep;}else{const f=1-dzRot/th;w[0]*=f;w[1]*=f;w[2]*=f;}
  rodrigues(w,Rhold,Rtmp2);Rhold.set(Rtmp2);
  poseIn[0]=hold.s;poseIn[1]=hold.t[0];poseIn[2]=hold.t[1];poseIn[3]=hold.t[2];
  const pf=poseFilter.step(poseIn,dt),rf=rotFilter.step(Rhold,dt);
  fitS=pf[0];fitT[0]=pf[1];fitT[1]=pf[2];fitT[2]=pf[3];orthonormalize(rf);
}
function euler(){const sy=-R[6],cy=Math.sqrt(Math.max(0,1-sy*sy));return{yaw:-Math.asin(Math.max(-1,Math.min(1,sy)))*RAD2DEG,pitch:cy>.001?Math.atan2(R[7],R[8])*RAD2DEG:0,roll:cy>.001?-Math.atan2(R[3],R[0])*RAD2DEG:0};}

// --- Expression: live landmark offsets from this person's own neutral face, in the head's frame (cm) ---
const dispData=new Float32Array(512*4),dispTex=new THREE.DataTexture(dispData,512,1,THREE.RGBAFormat,THREE.FloatType);
dispTex.minFilter=dispTex.magFilter=THREE.NearestFilter;dispTex.needsUpdate=true;
const resNow=new Float32Array(NF*3),resBase=new Float32Array(NF*3),resD=new Float32Array(NF*3),fx=new Float32Array(NF*3),exprFilter=new OneEuro(NF*3,3.5,2.5,4);let baseInit=false,baseSeen=false;
const FACE_OVAL=[10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,152,148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67,109];
const lmGain=new Float32Array(NF).fill(1);for(const i of FACE_OVAL)if(CANON_XYZ[i*3+1]>-5)lmGain[i]=.35;   // keep the outline calm, let the jaw drop
for(const i of LIDS)lmGain[i]=0;   // lid edges are too jittery to follow directly (glasses, lashes); the blink score below moves them
const ACTIVE=["jawOpen","mouthSmileLeft","mouthSmileRight","mouthPucker","mouthFunnel","mouthFrownLeft","mouthFrownRight","browInnerUp","browOuterUpLeft","browOuterUpRight","cheekPuff","jawLeft","jawRight","mouthLeft","mouthRight"];
const LIP_UP=[78,191,80,81,82,13,312,311,310,415,308],LIP_LO=[78,95,88,178,87,14,317,402,318,324,308];
// eyelids as upper/lower pairs; the eye around landmark 33 is the wearer's right eye
const EYES=[{shape:"eyeBlinkRight",up:[246,161,160,159,158,157,173],lo:[7,163,144,145,153,154,155]},{shape:"eyeBlinkLeft",up:[466,388,387,386,385,384,398],lo:[249,390,373,374,380,381,382]}];
const blink=[0,0];
function updateExpression(lm,dt,shapes){
  const s=fitS,T=fitT;   // raw pose, before stabilising, so pose jitter does not leak into the offsets
  for(let i=0;i<NF;i++){const px=lm[i*3]*cW-T[0],py=(1-lm[i*3+1])*cH-T[1],pz=-lm[i*3+2]*cW-T[2];
    resNow[i*3]=(R[0]*px+R[3]*py+R[6]*pz)/s-CANON_XYZ[i*3];resNow[i*3+1]=(R[1]*px+R[4]*py+R[7]*pz)/s-CANON_XYZ[i*3+1];resNow[i*3+2]=(R[2]*px+R[5]*py+R[8]*pz)/s-CANON_XYZ[i*3+2];}
  // the neutral face is learned whenever MediaPipe's blendshapes say the face is at rest and roughly frontal
  const score={};if(shapes)for(const c of shapes)score[c.categoryName]=c.score;
  let rest=!!shapes;if(shapes)for(const c of shapes){if((ACTIVE.includes(c.categoryName)&&c.score>.22)||(c.categoryName.startsWith("eyeBlink")&&c.score>.4)){rest=false;break;}}
  const frontal=Math.abs(pose.yaw)<20&&Math.abs(pose.pitch)<20;rest=rest&&frontal;
  if(!baseInit){resBase.set(resNow);baseInit=true;}
  else if(rest){const a=baseSeen?Math.min(1,dt*1.5):1;for(let i=0;i<NF*3;i++)resBase[i]+=(resNow[i]-resBase[i])*a;baseSeen=true;}
  else if(!baseSeen&&frontal){const a=dt/20;for(let i=0;i<NF*3;i++)resBase[i]+=(resNow[i]-resBase[i])*a;}   // no rest seen yet: drift slowly so a bad first frame wears off
  for(let i=0;i<NF*3;i++)resD[i]=resNow[i]-resBase[i];
  fx.set(exprFilter.step(resD,dt));
  if(dbg.jaw){const x0=Math.abs(CANON_XYZ[61*3]),yc=CANON_XYZ[61*3+1];   // test only: drop everything below the lip line, tapering to the corners
    for(let i=0;i<NF;i++){const x=Math.abs(CANON_XYZ[i*3])/x0,y=CANON_XYZ[i*3+1],ymid=-4.27+(yc+4.27)*Math.min(1,x*x);
      if(y<ymid-.02)fx[i*3+1]-=dbg.jaw*(x<1?1-x*x*x:0);}}
  const ay=Math.abs(pose.yaw),fade=look.expr*(1-Math.min(1,Math.max(0,(ay-40)/25)));   // landmarks get unreliable on a far turn
  for(let i=0;i<NF;i++){const g=lmGain[i]*fade;dispData[i*4]=fx[i*3]*g;dispData[i*4+1]=fx[i*3+1]*g;dispData[i*4+2]=fx[i*3+2]*g*.5;}
  {
    // lips: the statue's lips are set as far apart as the wearer's really are, whatever either mouth did at rest
    for(let k=1;k<LIP_UP.length-1;k++){const u=LIP_UP[k],l=LIP_LO[k];
      const user=Math.min(0,(CANON_XYZ[l*3+1]+resBase[l*3+1]+fx[l*3+1])-(CANON_XYZ[u*3+1]+resBase[u*3+1]+fx[u*3+1])+.12);   // about a millimetre of tracker slack counts as shut
      const mine=dispData[l*4+1]-dispData[u*4+1],e=(user-mine)*Math.min(1,fade);   // the seam starts shut, so the offsets alone are the opening
      dispData[l*4+1]+=e*.6;dispData[u*4+1]-=e*.4;}
    EYES.forEach((eye,n)=>{const raw=dbg.blink||score[eye.shape]||0,c=Math.min(1,Math.max(0,(raw-.14)/.42));
      blink[n]+=(c-blink[n])*Math.min(1,dt*30);blinkNow[n]=blink[n]*Math.min(1,fade);});
  }
  dispBase.set(dispData);
}
// eyelids: the tracker's own blink score closes each statue's lids over its own, larger eye opening
const dispBase=new Float32Array(512*4),blinkNow=[0,0];
function applyLids(){
  dispData.set(dispBase);const B=headMeta?.lm3;
  if(B)EYES.forEach((eye,n)=>{const b=blinkNow[n];if(b<.01)return;
    for(let k=0;k<eye.up.length;k++){const u=eye.up[k],l=eye.lo[k];
      for(let a=0;a<3;a++){const shut=(B[l*3+a]-B[u*3+a])*.96+dispData[l*4+a];dispData[u*4+a]+=(shut-dispData[u*4+a])*b;}}});
  dispTex.needsUpdate=true;
}
function relaxExpression(dt){const k=Math.max(0,1-dt*6);for(let i=0;i<NF*4;i++)dispBase[i]*=k;blinkNow[0]*=k;blinkNow[1]*=k;}

// The bust sits in the middle of the blue and turns with the wearer; it leans a little towards where they are in the
// camera picture. Screen = mirror * (S R (v - pivot)) + centre. Turns are eased towards a limit.
const mRest=new THREE.Matrix4(),mPose=new THREE.Matrix4(),mLocal=new THREE.Matrix4(),mR=new THREE.Matrix4(),eul=new THREE.Euler(),dbg={yaw:0,pitch:0,jaw:0,blink:0};
const HEAD_PIVOT=[0,-1,-4],follow={x:0,y:0,k:1};
const ease=(a,lim)=>lim*Math.tanh(a/lim);
function updateFollow(tracked,dt){
  let fx_=0,fy_=0,fk=1;
  if(tracked){fx_=((cW-fitT[0])/cW-.5)*.3;fy_=(fitT[1]/cH-.5)*.22;fk=Math.min(1.12,Math.max(.9,Math.pow(fitS*15.5/Math.min(cW,cH)/.3,.25)));}
  const a=Math.min(1,dt*6);follow.x+=(fx_-follow.x)*a;follow.y+=(fy_-follow.y)*a;follow.k+=(fk-follow.k)*a;
}
function placeHead(){
  const sec=mode.layout==="sections",lean=sec?.25:1;   // inside a disc the bust fills it and barely drifts
  const bb=headMeta.bbox,bw=bb[1]-bb[0],bh=bb[3]-bb[2],S=sec?Math.min(.84*vH/bh,.8*vW/bw):Math.min(.8*vH/bh,.78*vW/bw)*look.size/1.08;
  mR.set(R[0],R[1],R[2],0,R[3],R[4],R[5],0,R[6],R[7],R[8],0,0,0,0,1);eul.setFromRotationMatrix(mR,"YXZ");
  const full=headMeta.mode==="glb",pf=headMeta.profile||0;   // a photo relief has no back: it only turns as far as the photo can carry
  let ex=ease(eul.x+dbg.pitch/RAD2DEG,full?.8:.5),ey=ease(eul.y+dbg.yaw/RAD2DEG,full?1.6:.52),ez=ease(eul.z,.6);
  if(pf){const nod=ex;ex=ez*-.35*pf;ez=nod*pf;ey*=.7;}   // a head seen side-on nods in the plane of the picture
  eul.set(ex,ey,ez,"YXZ");mR.makeRotationFromEuler(eul);
  mR.multiply(mRest);   // the wearer's turn on top of the pose the bust was sculpted in
  const e=mR.elements,s=S*(sec?1:follow.k),[px,py,pz]=HEAD_PIVOT;
  // where the pivot goes so that the resting bust is centred (a little above the picker)
  const cx=vW/2+lean*follow.x*vW+s*((bb[0]+bb[1])/2-px),cy=vH/2+(sec?-vH*.03:Math.min(40,vH*.05))+lean*follow.y*vH-s*((bb[2]+bb[3])/2-py);
  mPose.set(-s*e[0],-s*e[4],-s*e[8],cx, s*e[1],s*e[5],s*e[9],cy, s*e[2],s*e[6],s*e[10],0, 0,0,0,1);
  const kz=look.depth;
  mLocal.set(1,0,0,-px, 0,1,0,-py, 0,0,kz,-kz*pz, 0,0,0,1);
  headMesh.matrix.multiplyMatrices(mPose,mLocal);headMesh.matrixWorldNeedsUpdate=true;
  backMesh.matrix.copy(headMesh.matrix);backMesh.matrixWorldNeedsUpdate=true;
  headMat.uniforms.nMat.value.set(-e[0],-e[4],-e[8], e[1],e[5],e[9], e[2],e[6],e[10]);
}
const I3=new Float32Array([1,0,0,0,1,0,0,0,1]);
function relaxPose(dt){const w=logR(I3,R),k=Math.min(1,dt*3);w[0]*=k;w[1]*=k;w[2]*=k;rodrigues(w,R,Rtmp);R.set(Rtmp);}

// --- Render loop ---
let tracking=false,lastT=0,noFace=0,frames=0,lastPerf=0,fps=0,pose={yaw:0,pitch:0,roll:0};
function render(now){
  requestAnimationFrame(render);
  if(!faceLM||wcEl.readyState<2)return;
  const dt=Math.min(.05,Math.max(.001,(now-lastT)/1000));lastT=now;
  frames++;if(now-lastPerf>=1000){fps=frames;frames=0;lastPerf=now;if(statsEl.offsetParent)statsEl.textContent=`fps ${fps}  yaw ${pose.yaw.toFixed(0)}  pitch ${pose.pitch.toFixed(0)}  roll ${pose.roll.toFixed(0)}`;}
  infX.drawImage(wcEl,0,0,infW,infH);
  const res=faceLM.detectForVideo(infC,now);
  if(showing<0)return;
  if(res.faceLandmarks?.length){
    noFace=0;
    const L=res.faceLandmarks[0];for(let i=0;i<NF;i++){rawLM[i*3]=L[i].x;rawLM[i*3+1]=L[i].y;rawLM[i*3+2]=L[i].z;}
    if(res.facialTransformationMatrixes?.length){const m=res.facialTransformationMatrixes[0].data;
      rawR[0]=m[0];rawR[1]=m[4];rawR[2]=m[8];rawR[3]=m[1];rawR[4]=m[5];rawR[5]=m[9];rawR[6]=m[2];rawR[7]=m[6];rawR[8]=m[10];
      orthonormalize(rFilter.step(rawR,dt));}
    refineR(rawLM);updateExpression(rawLM,dt,res.faceBlendshapes?.[0]?.categories);stabilise(dt);pose=euler();updateFollow(true,dt);tracking=true;
    if(statusEl.dataset.k==="noface"){statusEl.textContent="";statusEl.dataset.k="";}
  }else{
    // nobody in front of the camera: the bust eases back to rest and waits
    if(++noFace>8){if(tracking){rFilter.reset();poseFilter.reset();rotFilter.reset();exprFilter.reset();hold.init=false;tracking=false;}
      relaxPose(dt);relaxExpression(dt);pose=euler();
      if(noFace>60&&!statusEl.textContent){statusEl.textContent="Bring your face in front of the camera";statusEl.dataset.k="noface";}}
    updateFollow(false,dt);
  }
  if(mode.layout==="sections"){
    // every disc on screen gets its own bust, drawn one after another by the single renderer and copied across
    // as on the museum's page, each disc grows from its own size to 1.6 times as it travels up the window
    const H=innerHeight;
    for(const d of discs){const w=d.wrap.getBoundingClientRect(),k=calm?1:1+.6*Math.min(1,Math.max(0,(H-w.top)/(H+w.height)));
      if(k!==d.k){d.k=k;d.disc.style.transform=`scale(${k.toFixed(4)})`;}
      const r=d.cv.getBoundingClientRect();if(r.bottom<0||r.top>H||!useHead(d.i))continue;
      applyLids();placeHead();ren.render(scene,cam);d.cx.drawImage(ren.domElement,0,0,d.cv.width,d.cv.height);}
  }else if(useHead(headIdx)){applyLids();placeHead();ren.render(scene,cam);}
}

// --- UI ---
function initUI(){
  HEADS.forEach((h,i)=>{const b=document.createElement("button");b.dataset.i=i;b.type="button";b.setAttribute("aria-pressed","false");
    const im=document.createElement("span");im.className="im";im.style.backgroundImage=`url(heads/${h.id}.thumb.webp)`;b.append(im,h.name);
    b.addEventListener("click",()=>showHead(i));picker.append(b);});
  // sectioned layout: name, text and a blue disc per head, alternating sides
  const secs=$("sections");
  SECTION_ORDER.forEach(id=>{const i=HEADS.findIndex(h=>h.id===id),h=HEADS[i],el=document.createElement("section"),wrap=document.createElement("div"),disc=document.createElement("div"),cv=document.createElement("canvas"),tx=document.createElement("div");
    el.className="sec";wrap.className="disc-wrap";disc.className="disc";tx.className="txt";cv.setAttribute("role","img");cv.setAttribute("aria-label",`${h.name}, following your face`);
    const h2=document.createElement("h2"),g=document.createElement("p"),p=document.createElement("p");h2.textContent=h.name;g.className="greek";g.textContent=`(Greek: ${h.greek})`;p.textContent=h.text;
    disc.append(cv);wrap.append(disc);tx.append(h2,g,p);el.append(wrap,tx);secs.append(el);discs.push({i,el,wrap,disc,cv,k:1,cx:cv.getContext("2d")});});
  const selL=$("sel-layout"),selM=$("sel-mat");
  const apply=()=>{document.body.classList.toggle("sections",mode.layout==="sections");selL.value=mode.layout;selM.value=mode.mat;
    headMat.uniforms.stone.value=backMat.uniforms.stone.value=mode.mat==="stone"?1:0;fitRenderer();};
  selL.addEventListener("change",()=>{mode.layout=selL.value;save("hoh-layout",mode.layout);apply();});
  selM.addEventListener("change",()=>{mode.mat=selM.value;save("hoh-mat",mode.mat);apply();});
  apply();
  addEventListener("keydown",e=>{if(mode.layout==="sections")return;if(e.key==="ArrowRight")showHead((headIdx+1)%HEADS.length);if(e.key==="ArrowLeft")showHead((headIdx+HEADS.length-1)%HEADS.length);});
  if(Q.has("tune")){
    $("tune").hidden=false;
    for(const[id,key]of[["size","size"],["depth","depth"],["relight","relight"],["glaze","glaze"],["stab","stab"],["expr","expr"]]){
      const el=$("sl-"+id),o=$("o-"+id);el.value=look[key];o.textContent=(+look[key]).toFixed(2);
      el.addEventListener("input",()=>{look[key]=+el.value;o.textContent=look[key].toFixed(2);headMat.uniforms.relight.value=look.relight;headMat.uniforms.glaze.value=backMat.uniforms.glaze.value=look.glaze;applyStability();localStorage.setItem("hoh-look",JSON.stringify(look));});
    }
  }
}

// --- Boot ---
let booting=false;
async function start(){
  if(booting)return;booting=true;btnStart.disabled=true;btnStart.textContent="Starting…";introMsg.className="";introMsg.textContent="";
  try{await startCam();}
  catch(e){console.error(e);booting=false;btnStart.disabled=false;btnStart.textContent="Try again";introMsg.className="err";introMsg.textContent=camMsg(e);return;}
  document.body.classList.add("running");statusEl.textContent="Loading…";
  try{
    initThree();initUI();applyStability();
    await Promise.all([initMP(),showHead(headIdx)]);
    statusEl.textContent="";lastT=performance.now();requestAnimationFrame(render);
  }catch(e){console.error(e);statusEl.textContent="Something went wrong while loading. Reload the page to try again.";}
}
btnStart.addEventListener("click",start);
if(Q.has("auto"))start();
window.__hh={dbg,get rest(){return baseSeen},get blink(){return blink},get pose(){return pose},get fit(){return{s:fitS,t:fitT}},get fps(){return fps},look,get visible(){return tracking}};
