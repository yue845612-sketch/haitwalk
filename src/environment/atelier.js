import * as T from 'three';
function softBox(){
 const g=new T.BoxGeometry(1,1,1,3,3,3);
 const {position:p,normal:n}=g.attributes,v=new T.Vector3();
 for(let i=0;i<p.count;i++){
    v.fromBufferAttribute(p,i);
    for(const axis of ['x','y','z'])v[axis]=Math.sign(v[axis])*(Math.abs(v[axis])>.48?.50:.474);
    const u=v.clone().clampScalar(-.474,.474),d=v.clone().sub(u).normalize();
    u.addScaledVector(d,.026);p.setXYZ(i,u.x,u.y,u.z);n.setXYZ(i,d.x,d.y,d.z);
 }
 return g;
}
export const TAU=Math.PI*2;
export function dice(seed=241225){
  return ()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296}
}
const V=(x,y,z)=>new T.Vector3(x,y,z),axis=V(0,1,0);
function q(r){
 if(r?.isQuaternion)return r;
 return new T.Quaternion().setFromEuler(new T.Euler(...(r||[0,0,0]),'YXZ'));
}
const assets=new Map();
function geo(key){
 if(key.isBufferGeometry)return key;
 if(!assets.has(key)){
    const shapes={
      cube:()=>new T.BoxGeometry(1,1,1),
      soft:()=>softBox(),
      ball:()=>new T.SphereGeometry(1,16,12),
      globe:()=>new T.SphereGeometry(1,32,24),
      pearl:()=>new T.SphereGeometry(1,9,7),
      dot:()=>new T.IcosahedronGeometry(1,0),
      pot:()=>new T.CylinderGeometry(.95,1,1,24),
      rod:()=>new T.CylinderGeometry(1,1,1,7),
      shaft:()=>new T.CylinderGeometry(1,1,1,16),
      brass:()=>new T.CylinderGeometry(.55,1,1,12),
      spine:()=>new T.CylinderGeometry(.22,1,1,8),
      point:()=>new T.ConeGeometry(1,1,14),
      hip:()=>new T.CylinderGeometry(.18,1,1,6),
      pane:()=>new T.CylinderGeometry(1,.68,1,6),
      hex:()=>new T.CylinderGeometry(1,1,1,6),
    };
    assets.set(key,shapes[key]());
 }
 return assets.get(key);
}
export const tint=(hex,scale=1)=>new T.Color(hex).multiplyScalar(scale);
export function palette(cinema,atlas){
 const white=0xffffff;
 const home=new T.MeshStandardMaterial({color:white,roughness:.78,side:T.DoubleSide});
 const metal=new T.MeshStandardMaterial({metalness:.54,roughness:.31,side:T.DoubleSide});
 const jewel=new T.MeshStandardMaterial({metalness:.41,roughness:.185});
 const powder=new T.MeshStandardMaterial({roughness:.87});
 const materials={home,metal,jewel,powder};
 // The amber light field is sampled by snowdrifts and objects above it. A
 // small set of softbox reflections brings out the gloss of hanging baubles.
 for(const [k,m]of Object.entries(materials)){
   m.name='冬夜手作 · '+k;
   m.customProgramCacheKey=()=>k+'-noel';
   m.onBeforeCompile=s=>{
     s.uniforms.wLight=cinema.dusk;
     s.uniforms.bounceMap={value:atlas};
     s.vertexShader='varying vec3 wloc;\n'+s.vertexShader.replace('#include <project_vertex>',`
       #include <project_vertex>
       wloc=vec3(mvPosition.xyz*mat3(viewMatrix))+cameraPosition;`);
     const gloss=k==='jewel'||k==='metal'?`
       vec3 r=reflect(-normalize(cameraPosition-wloc),n);
       float u=pow(clamp(dot(r,normalize(vec3(-.53,.64,.56))),0.,1.),31.);
       float v=pow(clamp(dot(r,normalize(vec3(.48,.53,-.68))),0.,1.),54.);
       vec3 core=vec3(.4,.61,.85)*u+vec3(1.,.78,.45)*v;
       float foil=max(0.,1.-abs(r.y-.025)*11.);
       core+=vec3(1.,.49,.15)*pow(foil,3.)*smoothstep(.70,.97,sin(atan(r.z,r.x)*27.));
       outgoingLight+=core*${k==='jewel'?'1.84':'.59'};
       outgoingLight+=diffuseColor.rgb*(.117+.23*max(n.y,0.))*wLight;
     `:'';
     const local=k==='powder'||k==='home'||k==='metal'?`
       vec3 delta=vec3(1.,.46,1.)-wloc;
       float closePower=.75*max(.0,dot(n,normalize(delta)))/(dot(delta,delta)+.13);
       outgoingLight+=diffuseColor.rgb*vec3(1.,.48,.124)*wLight*closePower;
       vec3 bark=vec3(0.,2.1,0.)-wloc;
       vec3 emit=normalize(bark-vec3(0.,bark.y,0.))*max(0.,length(bark.xz)-2.2);
       emit.y=bark.y;
       float rim=max(.0,dot(n,normalize(emit)))/(dot(emit,emit)+.28);
       outgoingLight+=wLight*rim*diffuseColor.rgb*vec3(1.38,.755,.17);
     `:'';
     const grain=k==='powder'?`
       vec3 q=fract(wloc*123.7);
       float textureDetail=(fract(sin(dot(q,vec3(487.1,44.32,163.7)))*12447.)-.5)*.054;
       outgoingLight+=textureDetail*(1.-smoothstep(3.,10.,length(vViewPosition)));
     `:'';
     s.fragmentShader='uniform float wLight;uniform sampler2D bounceMap;varying vec3 wloc;\n'+s.fragmentShader.replace('#include <opaque_fragment>',`
        vec3 n=inverseTransformDirection(normal,viewMatrix);
        float pool=texture2D(bounceMap,(wloc.xz+vec2(48.))/vec2(96.)).r;
        float fill=(.116+.80*pool)*(.26+.85*max(0.,dot(n,normalize(vec3(.72,.63,.53)))));
        outgoingLight+=wLight*diffuseColor.rgb*fill*vec3(1.,.61,.31);
        ${gloss}
        ${grain}
        ${local}
        #include <opaque_fragment>`);
   };
 }
 const bulb=new T.MeshBasicMaterial({color:0xffffff,side:T.DoubleSide});
 bulb.name='蜜色玻璃 · 自发光';
 bulb.onBeforeCompile=s=>{s.uniforms.dusk=cinema.dusk;
   s.fragmentShader='uniform float dusk;\n'+s.fragmentShader.replace('#include <opaque_fragment>',`outgoingLight*=mix(.42,1.,dusk);
      #include <opaque_fragment>`);
 };
 return {...materials,bulb};
}

// All tiny lights in one part of the campus share a single depth-tested draw.
// Diameter in metres, with a small optical core that survives sub-pixel views.
export function beadShader(cinema,seconds,bufferHeight){
 return new T.ShaderMaterial({
  uniforms:{dusk:cinema.dusk,clock:seconds,res:bufferHeight},
  transparent:true,blending:T.AdditiveBlending,depthWrite:false,depthTest:true,
  vertexShader:`
    #include <common>
    #include <logdepthbuf_pars_vertex>
    attribute vec3 ink;
    attribute vec3 halo;
    uniform float clock,dusk,res;
    varying vec4 tone;
    varying vec3 lens;
    void main(){
       vec4 mvPosition=modelViewMatrix*vec4(position,1.);
       float d=length(mvPosition.xyz);
       float proj=.5*projectionMatrix[1][1]*res/(isPerspectiveMatrix(projectionMatrix)?max(.2,-mvPosition.z):1.);
       float width=proj*halo.x*length(modelMatrix[0].xyz);
       float pulse=.90+.12*sin(clock*(.63+halo.z*.55)+halo.z*29.);
       float flare=smoothstep(.73,1.,sin(halo.z*53.+clock*.83))*smoothstep(.77,1.,halo.z);
       float fade=1.-smoothstep(105.,360.,d);
       float coverage=smoothstep(.38,4.05,width);
       float power=pulse*(.086+.914*dusk)*fade*coverage*smoothstep(.1,.75,-mvPosition.z);
       float diameter=clamp(width,4.5,229.);
       gl_PointSize=diameter;
       if(halo.y>1.19)mvPosition.xyz-=normalize(mvPosition.xyz)*halo.x*.081*length(modelMatrix[0].xyz);
       gl_Position=projectionMatrix*mvPosition;
       #include <logdepthbuf_vertex>
       tone=vec4(ink,power);
       lens=vec3(clamp(3.2/diameter,.043,.36),halo.y+flare*.74,dusk);
    }`,
  fragmentShader:`
    #include <logdepthbuf_pars_fragment>
    varying vec4 tone;
    varying vec3 lens;
    void main(){
       vec2 d=abs(2.*gl_PointCoord-1.);
       float r=length(d);
       if(r>.99||tone.a<.0001)discard;
       #include <logdepthbuf_fragment>
       float centre=1.-smoothstep(lens.x*.35,lens.x*1.22,r);
       float soft=exp(-r*5.9)*.76+exp(-r*r*4.7)*.12;
       float diffraction=exp(-min(d.x,d.y)*61.)*exp(-r*3.75);
       vec3 mixColor=mix(tone.rgb,vec3(1.,.88,.60),.48*centre);
       vec3 c=mixColor*(.845*soft+lens.y*diffraction*2.5+centre*3.36)*(1.-smoothstep(.79,1.,r));
       gl_FragColor=vec4(c,tone.a);
       #include <tonemapping_fragment>
       #include <colorspace_fragment>
    }`
 });
}

// All coordinates stored in this buffer are local. One mesh per shape/material
// pair per section keeps lights, ribbon, presents and lanterns cheap to draw.
export class Workbench {
 constructor(name,mats,beads,seed){
   this.name=name;this.mats=mats;this.beads=beads;this.rnd=dice(seed);
   this.frame=new T.Matrix4();this.parts=new Map();this.fabric=new Map();
   this.points=[];this.hue=[];this.size=[];this.solo=[];
 }
 matrix(p=[0,0,0],s=[1,1,1],rot){
   return new T.Matrix4().multiplyMatrices(this.frame,new T.Matrix4().compose(V(...p),q(rot),V(...s)));
 }
 at(p,rot,s,fn){
   const saved=this.frame;
   this.frame=this.matrix(p,typeof s==='number'?[s,s,s]:s,rot);
   fn();this.frame=saved;
 }
 piece(shape,kind,p,s,c=0xffffff,rot,detail=false){
   const geometry=geo(shape),mat=typeof kind==='string'?this.mats[kind]:kind;
   const id=geometry.id+'/'+mat.id+(detail?'/near':'');
   if(!this.parts.has(id))this.parts.set(id,{geometry,mat,ms:[],cs:[],detail});
   const part=this.parts.get(id);
   part.ms.push(this.matrix(p,s,rot));part.cs.push(c.isColor?c:new T.Color(c));
 }
 ball(p,r,c,mat='home',key='ball',rot,near){
   this.piece(key,mat,p,typeof r==='number'?[r,r,r]:r,c,rot,near);
 }
 link(a,b,r,c,kind='home',shape='rod',near=false){
   const d=V(...b).sub(V(...a)),l=d.length();
   if(l<.0001)return;
   this.piece(shape,kind,[.5*(a[0]+b[0]),.5*(a[1]+b[1]),.5*(a[2]+b[2])],[r,l*1.003,r],c,new T.Quaternion().setFromUnitVectors(axis,d.normalize()),near);
 }
 chain(ps,r,c,mat='home',shape='rod',near=false){
   for(let i=1;i<ps.length;i++)this.link(ps[i-1],ps[i],r,c,mat,shape,near);
 }
 fabricStrip(verts,c,kind='metal'){
   const material=this.mats[kind];
   if(!this.fabric.has(material))this.fabric.set(material,{p:[],c:[],i:[]});
   const a=this.fabric.get(material),base=a.p.length/3;
   let i=0;
   for(const pair of verts){
      const color=typeof c==='function'?c(i):c,clr=color.isColor?color:new T.Color(color);
      for(const p of pair){const pp=V(...p).applyMatrix4(this.frame);a.p.push(pp.x,pp.y,pp.z);a.c.push(clr.r,clr.g,clr.b)}
      if(i){const j=base+i*2;a.i.push(j-2,j,j-1,j-1,j,j+1)}i++;
   }
 }
 lamp(p,r=.4,c=0xffbb54,power=1,star=0){
   const pp=V(...p).applyMatrix4(this.frame);
   const rgb=tint(c,power);
   this.points.push(pp.x,pp.y,pp.z);this.hue.push(rgb.r,rgb.g,rgb.b);this.size.push(r*this.frame.getMaxScaleOnAxis(),star,this.rnd());
 }
 custom(obj){obj.applyMatrix4(this.frame);this.solo.push(obj);return obj}
 finish(){
   const g=new T.Group();g.name=this.name;g.userData.lights=this.points.length/3;
   for(const {geometry,mat,ms,cs,detail} of this.parts.values()){
      const o=new T.InstancedMesh(geometry,mat,ms.length);
      for(let i=0;i<ms.length;i++){o.setMatrixAt(i,ms[i]);o.setColorAt(i,cs[i]);}
      o.name=mat.name;o.castShadow=mat!==this.mats.bulb&&!detail;o.receiveShadow=true;o.userData.tiny=detail;
      o.computeBoundingSphere();g.add(o);
   }
   for(const [mat,{p,c,i}] of this.fabric){
     const geo=new T.BufferGeometry();
     geo.setAttribute('position',new T.Float32BufferAttribute(p,3));
     geo.setAttribute('color',new T.Float32BufferAttribute(c,3));
     geo.setIndex(i);geo.computeVertexNormals();geo.computeBoundingSphere();
     const m=mat.clone();m.vertexColors=true;m.onBeforeCompile=mat.onBeforeCompile;m.customProgramCacheKey=mat.customProgramCacheKey;
     const o=new T.Mesh(geo,m);o.name='缎带与切面';o.receiveShadow=true;o.castShadow=mat!==this.mats.bulb;g.add(o);
   }
   for(const o of this.solo)g.add(o);
   if(this.points.length){
     const geo=new T.BufferGeometry();
     for(const [name,src]of [['position',this.points],['ink',this.hue],['halo',this.size]])geo.setAttribute(name,new T.Float32BufferAttribute(src,3));
     geo.computeBoundingSphere();geo.boundingSphere.radius+=3;
     const lamps=new T.Points(geo,this.beads);lamps.renderOrder=20003;lamps.name='灯串 · 光晕';g.add(lamps);
   }
   return g;
 }
}
