import * as T from 'three';

// A single unlit survey of the permanent roofs. Each flake tests its own
// height in world space, even underneath a skybridge or a projecting canopy.
function roofMap(renderer,roots,small){
 const copy=new T.Scene(),camera=new T.OrthographicCamera(-48,48,48,-48,.1,160);
 camera.position.set(0,110,0);camera.up.set(0,0,-1);camera.lookAt(0,0,0);
 const rt=new T.WebGLRenderTarget(small?256:512,small?256:512,{
   minFilter:T.NearestFilter,magFilter:T.NearestFilter,depthBuffer:true,stencilBuffer:false
 });
 const mat=new T.ShaderMaterial({
   side:T.DoubleSide,
   vertexShader:`varying float height;
    void main(){
      #include <begin_vertex>
      #include <project_vertex>
      height=(110.+mvPosition.z)/72.;
    }`,
   fragmentShader:`varying float height;
    void main(){gl_FragColor=vec4(max(0.,height),.0,.0,1.);}`
 });
 for(const root of roots.slice(1)){
    root.updateMatrixWorld(true);
    root.traverse(o=>{
      if(!o.isMesh||o.material?.alphaTest>0||o.material?.transparent)return;
      if(!o.geometry.boundingBox)o.geometry.computeBoundingBox();
      if(!o.isInstancedMesh&&o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld).max.y<1.9)return;
      const m=o.isInstancedMesh?new T.InstancedMesh(o.geometry,mat,0):new T.Mesh(o.geometry,mat);
      if(o.isInstancedMesh){m.instanceMatrix=o.instanceMatrix;m.count=o.count}
      m.matrixAutoUpdate=false;m.matrix.copy(o.matrixWorld);m.frustumCulled=false;copy.add(m);
    });
 }
 copy.background=new T.Color(0);
 const prev=renderer.getRenderTarget();
 try{renderer.setRenderTarget(rt);renderer.render(copy,camera)}
 finally{renderer.setRenderTarget(prev)}
 mat.dispose();copy.clear();
 rt.texture.name='校园 · 屋顶标高';return rt;
}

export function makeSnow(renderer,scene,cinema,small,roots){
 const depth=roofMap(renderer,roots,small);
 let seed=512;function rand(){seed=Math.imul(seed,48271)+1|0;return (seed>>>0)/4294967296}
 const N=small?14500:31500;
 const p=new Float32Array(N*3),q=new Float32Array(N*4);
 for(let i=0;i<N;i++){
    p.set([rand(),rand(),rand()],i*3);
    q.set([rand(),rand(),rand(),rand()],i*4);
 }
 const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(p,3));
 g.setAttribute('drift',new T.BufferAttribute(q,4));
 const u={time:{value:0},storm:{value:0},scale:{value:1},roofs:{value:depth.texture},dusk:cinema.dusk};
 const mat=new T.ShaderMaterial({uniforms:u,transparent:true,depthWrite:false,depthTest:true,
   vertexShader:`#include <common>
    #include <logdepthbuf_pars_vertex>
    attribute vec4 drift;
    uniform sampler2D roofs;
    uniform float time,storm,scale,dusk;
    varying vec4 cold;
    varying vec3 movePixel;
    void main(){
      float r=drift.y;
      float span=mix(14.,63.,smoothstep(.0,.88,r));
      vec3 torus=vec3(span,span*.79,span);
      float wind=.39+.28*storm;
      float fall=.64+drift.x*.92+storm*.17;
      float ph=drift.z*6.2832;
      float t=time+ph;
      vec3 offset=vec3(t*wind+.38*sin(t*.76+ph),-t*fall,.12*t+.39*cos(t*.59+ph*3.));
      vec3 dp=(fract(position+(offset-cameraPosition)/torus+.5)-.5)*torus;
      vec3 world=cameraPosition+dp;
      float edge=1.-smoothstep(.325,.494,length(dp/torus));
      float roof=texture2D(roofs,(world.xz*vec2(1.,-1.)+vec2(48.))/vec2(96.)).r*72.;
      edge*=smoothstep(-.04,.38,world.y-roof);
      vec4 mvPosition=viewMatrix*vec4(world,1.);
      gl_Position=projectionMatrix*mvPosition;
      #include <logdepthbuf_vertex>
      float proj=scale*projectionMatrix[1][1]/max(.52,-mvPosition.z);
      float size=proj*(.009+.031*drift.w*drift.w);
      float blur=smoothstep(4.4,15.,size);
      gl_PointSize=clamp(1.25+size*1.7+blur*4.,1.3,26.);
      float intensity=mix(.62,1.,drift.x)*mix(.45,1.,smoothstep(.4,1.9,size));
      intensity*=edge*smoothstep(.40,1.55,-mvPosition.z)*mix(1.,.46,blur);
      cold=vec4(mix(vec3(1.74,1.92,2.22),vec3(1.08,1.31,1.64),dusk),intensity);
      movePixel=vec3(.25+.36*wind+.18*sin(ph),.16+.26*fall,blur);
    }`,
   fragmentShader:`
    #include <logdepthbuf_pars_fragment>
    varying vec4 cold;
    varying vec3 movePixel;
    void main(){
      vec2 spot=2.*gl_PointCoord-1.;
      spot.x-=spot.y*movePixel.x*.58;
      spot.x*=1.+movePixel.y*(1.-movePixel.z);
      float f=dot(spot,spot);
      float alpha=(1.-smoothstep(.025,.83,f))*cold.a;
      if(alpha<.006)discard;
      #include <logdepthbuf_fragment>
      gl_FragColor=vec4(cold.rgb,alpha);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
 });
 const snow=new T.Points(g,mat);snow.name='初雪 · 漫游雪场';snow.frustumCulled=false;snow.renderOrder=30002;
 scene.add(snow);
 return {update(cam,t,amount,r){
    snow.visible=!!amount;if(!snow.visible)return;
    u.time.value=t;u.scale.value=r.domElement.height*.5;u.storm.value=amount===2?1:0;
    g.setDrawRange(0,amount===2?N:Math.floor(N*.365));
 }};
}
