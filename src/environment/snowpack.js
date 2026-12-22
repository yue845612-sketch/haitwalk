import * as T from 'three';

// World-space snow, tracks and light falloff share one metric atlas. The
// canvas is only a data bake. There is no camera-aligned overlay in the scene.
export function fieldAtlas(plan,small){
  const canvas=document.createElement('canvas');
  const k=small?6:12;
  canvas.width=96*k;canvas.height=96*k;
  const ctx=canvas.getContext('2d',{alpha:false});
  ctx.setTransform(k,0,0,-k,48*k,48*k);
  ctx.fillStyle='#000';ctx.fillRect(-48,-48,96,96);
  ctx.lineCap='round';ctx.lineJoin='round';
  function polygon(rings){
    const p=new Path2D();
    for(const ring of rings){
      ring.forEach(([x,n],i)=>i?p.lineTo(x,n):p.moveTo(x,n));p.closePath();
    }
    return p;
  }
  for(const [keys,amount,rim] of [[['plaza'],58,2.8],[['road'],230,2.4],[['bridge','path','court_access'],176,1.08]]){
    for(const key of keys)for(const rings of plan.map[key]){
      const p=polygon(rings);
      ctx.fillStyle='rgb(0,'+amount+',0)';ctx.fill(p,'evenodd');
      ctx.lineWidth=rim;ctx.strokeStyle='#001100';ctx.stroke(p);
    }
  }
  ctx.globalCompositeOperation='lighter';
  for(const {path,width,strength} of plan.paths){
    const p=new Path2D();path.forEach(([x,n],i)=>i?p.lineTo(x,n):p.moveTo(x,n));
    for(const [r,w] of [[1.35,.17],[1.09,.24],[1,.33],[.79,.26]]){
      ctx.strokeStyle='rgb(0,'+Math.round(strength*w*255)+',0)';
      ctx.lineWidth=width*r;ctx.stroke(p);
    }
  }
  for(const [x,n,r,v,shadow]of plan.pools){
    const color=alpha=>shadow?'rgba(0,0,255,'+alpha+')':'rgba(255,0,0,'+alpha+')';
    const g=ctx.createRadialGradient(x,n,0,x,n,r);
    for(const [p,f]of [[0,1],[.18,.76],[.43,.37],[.7,.115],[1,0]])g.addColorStop(p,color(f*v));
    ctx.fillStyle=g;ctx.fillRect(x-r,n-r,2*r,2*r);
  }
  const t=new T.CanvasTexture(canvas);t.name='清雪路线 · 落光 · 接触阴影';t.flipY=false;
  t.minFilter=T.LinearMipMapLinearFilter;t.anisotropy=2;
  return t;
}

// Seamless drift, fine crystals and a slope map. Generated from a fixed seed
// so that the windrows stay locked to the stonework when navigating.
function powder(){
  const n=512, grid=new Float32Array(n*n),bytes=new Uint8Array(n*n*4);
  let seed=4041225;const rnd=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
  const mix=(a,b,t)=>a+(b-a)*t;
  for(let m=4;m<=256;m*=2){
    const a=Float32Array.from({length:m*m},rnd),h=m-1;
    const weight=.366*Math.pow(4/m,.53);
    for(let i=0;i<n;i++)for(let j=0;j<n;j++){
      const x=j*m/n,y=i*m/n,X=Math.floor(x),Y=Math.floor(y);
      const u=(x-X)**2*(3-2*(x-X)),v=(y-Y)**2*(3-2*(y-Y));
      const xo=(X+1)&h,yo=((Y+1)&h)*m;
      grid[i*n+j]+=weight*mix(mix(a[Y*m+X],a[Y*m+xo],u),mix(a[yo+X],a[yo+xo],u),v);
    }
  }
  for(let i=0;i<n*n;i++){
    bytes[i*4]=Math.min(255,Math.max(0,255*(.5+(grid[i]-.531)*1.6)));
    bytes[i*4+1]=255*rnd();
    bytes[i*4+2]=Math.min(255,Math.max(0,127+(grid[i]-grid[(i+1)&(n*n-1)])*1960));
    bytes[i*4+3]=Math.min(255,Math.max(0,127+(grid[i]-grid[(i+n)&(n*n-1)])*1960));
  }
  const tex=new T.DataTexture(bytes,n,n);
  tex.generateMipmaps=true;tex.wrapT=tex.wrapS=T.RepeatWrapping;tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter;tex.anisotropy=4;tex.needsUpdate=true;
  return tex;
}

// Tag each connected sheet of glass with a constant room identifier.
// Lighting changes at real mullions rather than cutting through the pane.
const paneCache=new WeakSet();
function tagRooms(g){
  if(paneCache.has(g))return;paneCache.add(g);
  const a=g.getAttribute('position'),N=a.count,u=new Uint32Array(N);
  for(let i=0;i<N;i++)u[i]=i;
  function find(i){while(u[i]!==i){u[i]=u[u[i]];i=u[i]}return i}
  const idx=g.index?.array;
  if(idx){for(let i=0;i<idx.length;i+=3){const x=find(idx[i]);u[find(idx[i+1])]=x;u[find(idx[i+2])]=x}}
  else for(let i=0;i<N;i++)u[i]=i-i%3;
  const q=new Map(),cells=new Float32Array(N*4);
  for(let i=0;i<N;i++){
    const root=find(i);
    let b=q.get(root);if(!b){b=[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity];q.set(root,b)}
    const x=a.getX(i),y=a.getY(i),z=a.getZ(i);
    b[0]=Math.min(b[0],x);b[1]=Math.min(b[1],y);b[2]=Math.min(b[2],z);
    b[3]=Math.max(b[3],x);b[4]=Math.max(b[4],y);b[5]=Math.max(b[5],z);
  }
  for(let i=0;i<N;i++){
    const b=q.get(find(i));
    cells.set([.5*(b[0]+b[3]),.5*(b[1]+b[4]),.5*(b[2]+b[5]),Math.max(.04,b[4]-b[1])],i*4);
  }
  g.setAttribute('wCell',new T.BufferAttribute(cells,4));
}

// Other scenes can opt in by material name or explicit metadata.
function treatment(m,obj){
  if(!m.isMeshStandardMaterial)return '';
  const names={plaza:'pavement',grass:'ground',road:'street',glass:'window',
    foliage:'branch',roof:'cap',lettering:'sign'};
  return m.userData.snowTreatment||names[m.name]||'';
}

const noiseGL=`
 uniform sampler2D snowNoise, winterField;
 uniform float wDusk;
 varying vec3 wXyz;
 // Signed distances of two meandering trails of footprints in the plaza.
 vec2 boot(vec2 xz,float line,float stepSize){
    float n=floor((xz.y+.5*stepSize)/stepSize);
    float side=mod(n,2.)*2.-1.;
    vec2 d=vec2(xz.x-line+(side*.107+.031*sin(81.*n)),xz.y-n*stepSize+.031*sin(n*33.));
    float yaw=side*.13+.12*sin(n*.31);
    vec2 z=mat2(cos(yaw),sin(yaw),-sin(yaw),cos(yaw))*d;
    vec2 top=abs(z+vec2(0.,.063))-vec2(.022,.047);
    vec2 heel=abs(z-vec2(0.,.088))-vec2(.022,.023);
    float sole=min(length(max(top,0.))-.039,length(max(heel,0.))-.031);
    float tread=.82+.18*smoothstep(.45,.86,sin(z.y*157.08+abs(z.x)*39.));
    return vec2(sole,tread);
 }
 vec3 iceAlbedo(float d,float wCrystalGrain){
    return vec3(.80,.877,.96)*(.81+.205*d+.091*wCrystalGrain);
 }
`;
const capGL=`
  vec3 wN=inverseTransformDirection(normal,viewMatrix);
  float wHt=smoothstep(.62,.90,wN.y);
  float iceCover=wHt*smoothstep(-.14,.31,wXyz.y);
  if(iceCover>.001) {
    vec2 drift=texture2D(snowNoise,wXyz.xz*.0713).rg;
    iceCover*=.74+.246*drift.r;
    diffuseColor.rgb=mix(diffuseColor.rgb,iceAlbedo(drift.r,drift.g),iceCover);
    roughnessFactor=mix(roughnessFactor,.83,iceCover);
    metalnessFactor*=1.-iceCover;
  }
`;
const leafGL=`
  vec3 wN=inverseTransformDirection(normal,viewMatrix);
  vec2 wQ=wXyz.xz+wXyz.y*vec2(.64,-.81);
  vec4 frost=texture2D(snowNoise,wQ*.134);
  float high=texture2D(snowNoise,wQ*.027).r;
  float deposit=wN.y*.48+frost.r*.82+high*.35+frost.g*.128;
  float amount=smoothstep(.594,1.095,deposit);
  vec3 original=diffuseColor.rgb;
  float env=clamp(dot(original,vec3(.9,3.,.6)),.21,1.12);
  diffuseColor.rgb=mix(original*vec3(.36,.46,.68)+vec3(.007,.018,.026),iceAlbedo(frost.r,frost.g)*(.50+.41*env),amount);
  float wBloom=texture2D(winterField,(wXyz.xz+vec2(48.))/vec2(96.)).r;
  totalEmissiveRadiance+=wDusk*vec3(.40,.128,.029)*wBloom*(.50+amount);
`;
const pavement=`
  vec3 wN=inverseTransformDirection(normal,viewMatrix);
  vec2 groundPoint=wXyz.xz;
  vec4 surface=texture2D(winterField,(groundPoint+vec2(48.))/vec2(96.));
  vec4 macros=texture2D(snowNoise,groundPoint*.047);
  vec4 meso=texture2D(snowNoise,groundPoint*.318);
  vec4 micro=texture2D(snowNoise,groundPoint*1.24);
  float dry=macros.r*.68+meso.r*.24+micro.r*.08;
  float packing=surface.g;
  #ifdef W_PARK
    packing*=.07;
  #elif defined(W_STREET)
    packing=max(packing,.60);
  #endif
  float pack=smoothstep(.08,.92,packing+(dry-.50)*1.27);
  float wCrystalGrain=micro.g;
  float blanket=1.-pack*.859;
  #ifdef W_PARK
    blanket=.995;
  #endif
  float hFace=smoothstep(.32,.85,wN.y);
  float wSnow=hFace*blanket;
  vec3 white=iceAlbedo(macros.r,wCrystalGrain)*(.905+meso.r*.18);
  float contact=1.-.74*surface.b;
  #ifdef W_WAYS
    contact*=mix(.38,1.,soil.r);
  #endif
  float cut=smoothstep(2.7,4.2,wXyz.y);
  wSnow=mix(wSnow,hFace*.92,cut);
  contact=mix(contact,1.,cut);
  diffuseColor.rgb=mix(diffuseColor.rgb*mix(vec3(1.),vec3(.54,.62,.73),hFace),white,wSnow)*contact;
  roughnessFactor=mix(roughnessFactor,mix(.51+meso.r*.2,.88,blanket),hFace);
  metalnessFactor*=1.-wSnow;
  // Break up the original stone normals beneath thick powder.
  vec2 slope=(meso.ba-.5)*.33+(micro.ba-.5)*.22+(macros.ba-.5)*.36;
  vec3 wSlope=normalize(vec3(slope.x,1.,slope.y));
  normal=normalize(mix(normal,mat3(viewMatrix)*wSlope,wSnow*.91));
  float warmth=surface.r*(1.-cut)*wDusk;
  float reflected=(.33+.71*blanket)*contact;
  totalEmissiveRadiance+=warmth*vec3(1.28,.555,.135)*reflected*(.82+.37*meso.r);
  // Old boot marks are stamped in the powder, never on lit windows or roofs.
  if(wXyz.y<.13&&groundPoint.y>4.5&&groundPoint.y<33.&&abs(groundPoint.x)<12.&&wSnow>.05){
    float z=groundPoint.y;
    float footGrad=max(.006,length(fwidth(groundPoint))*.32);
    float a=-5.+3.*smoothstep(5.,26.,z)+.55*sin(z*.24+.82);
    float b= 3.9+1.95*smoothstep(9.,28.,z)+.4*sin(z*.38);
    vec2 f=boot(groundPoint,a,.602);
    if(groundPoint.x>2.&&z>8.5)f=boot(groundPoint,b,.546);
    float edge=(1.-smoothstep(.002,.023+footGrad,abs(f.x-.013)))*.26;
    float sole=(1.-smoothstep(-footGrad,footGrad,f.x))*f.y;
    float trace=(1.-smoothstep(.08,.22,footGrad))*(1.-smoothstep(26.,33.,z))*smoothstep(4.5,5.64,z)*wSnow;
    diffuseColor.rgb*=1.+trace*(edge-sole*.43);
    totalEmissiveRadiance*=1.+trace*(edge-sole*.51);
    roughnessFactor-=.27*trace*sole;
  }
  float crystal=smoothstep(.976,.9995,wCrystalGrain)*wSnow;
  totalEmissiveRadiance+=crystal*(.22+warmth)*vec3(1.,.96,.91);
`;
const fenestration=`
   vec3 room=floor((wChamber.xyz+vec3(.85,.72,.35))/vec3(3.58,3.79,3.61));
   vec3 wP=fract(room*vec3(.1031,.103,.0973));
   wP+=dot(wP,wP.yzx+33.33);
   float roomRand=fract((wP.x+wP.y)*wP.z);
   float roomTone=fract((wP.z+wP.y)*wP.x);
   float ticket=smoothstep(.628,.69,roomRand);
   float h=clamp(.50+(wXyz.y-wChamber.y)/max(.1,wChamber.w),0.,1.);
   float highlight=.31+1.07*h+.155*smoothstep(.91,.96,h);
   float blinds=.90+.1*sin(wXyz.y*39.)*(1.-smoothstep(.03,.18,fwidth(wXyz.y)));
   float outputLevel=(.34+roomTone*.67)*(.19+ticket*.73);
   vec3 amber=mix(vec3(.99,.417,.133),vec3(1.,.747,.438),roomTone);
   vec3 glow=mix(vec3(.12,.22,.32),amber,ticket)*outputLevel;
   totalEmissiveRadiance+=wDusk*glow*highlight*blinds;
   diffuseColor.rgb*=1.-.21*wDusk;
`;
export function coatCampus(scene,pilot,cinema,atlas,stats){
  const map=powder(),visited=new Map();
  const position=`
    vec4 wV=vec4(transformed,1.);
    #ifdef W_WINDOW
      vec4 wCentre=vec4(wCell.xyz,1.);
    #endif
    #ifdef USE_INSTANCING
      wV=instanceMatrix*wV;
      #ifdef W_WINDOW
        wCentre=instanceMatrix*wCentre;
      #endif
    #endif
    wXyz=(modelMatrix*wV).xyz;
    #ifdef W_WINDOW
      wChamber=vec4((modelMatrix*wCentre).xyz,wCell.w);
    #endif
  `;
  function patch(o){
    if(!o.isMesh)return;
    for(const m of Array.isArray(o.material)?o.material:[o.material]){
      if(!m)continue;
      const kind=visited.get(m)||treatment(m,o);
      if(!kind)continue;
      if(kind==='window')tagRooms(o.geometry);
      if(visited.has(m))continue;
      visited.set(m,kind);stats[kind]=(stats[kind]||0)+1;
      const original=m.onBeforeCompile,oldKey=m.customProgramCacheKey(),room=kind==='window';
      const ways=m.name.startsWith('GW / ')&&/soil|paving|biomass/.test(oldKey);
      const defs=(room?'#define W_WINDOW\n':'')+(kind==='ground'?'#define W_PARK\n':kind==='street'?'#define W_STREET\n':'')+(ways?'#define W_WAYS\n':'');
      m.customProgramCacheKey=()=>oldKey+'#winter-'+kind+(ways?'Gw':'');
      m.onBeforeCompile=function(s,r){
        original.call(this,s,r);
        s.uniforms.wDusk=cinema.dusk;s.uniforms.snowNoise={value:map};s.uniforms.winterField={value:atlas};
        s.vertexShader=defs+'varying vec3 wXyz;\n'+(room?'attribute vec4 wCell; varying vec4 wChamber;\n':'')+
            s.vertexShader.replace('#include <project_vertex>',position+'\n#include <project_vertex>');
        const code=room?fenestration:kind==='branch'?leafGL:kind==='cap'?capGL:kind==='sign'?
          'totalEmissiveRadiance+=vec3(1.42,.753,.26)*wDusk;':pavement;
        s.fragmentShader=defs+noiseGL+(room?'varying vec4 wChamber;\n':'')+s.fragmentShader.replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\n'+code);
      };
      m.needsUpdate=true;
    }
  }
  scene.traverse(patch);pilot.mirror?.traverse(patch);
}
