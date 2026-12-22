import * as THREE from 'three';
import {FullScreenQuad} from 'three/examples/jsm/postprocessing/Pass.js';

const triangle=`varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`;
function pass(fragment,uniforms,toneMapped=false){
  return new FullScreenQuad(new THREE.ShaderMaterial({vertexShader:triangle,fragmentShader:fragment,uniforms,
    toneMapped,depthTest:false,depthWrite:false,blending:THREE.NoBlending}));
}

// One scene pass, one small highlight buffer
// and one display pass. No full-resolution glow pyramid or per-frame readback.
export function filmRenderer(renderer,light){
  const supported=renderer.extensions.has('EXT_color_buffer_float');
  if(!supported)return {draw:(scene,cam)=>renderer.render(scene,cam),supported};
  let depth=new THREE.DepthTexture(1,1,THREE.UnsignedIntType);
  const beauty=new THREE.WebGLRenderTarget(1,1,{type:THREE.HalfFloatType,depthBuffer:true,depthTexture:depth,stencilBuffer:false});
  const highlights=new THREE.WebGLRenderTarget(1,1,{type:THREE.HalfFloatType,depthBuffer:false,stencilBuffer:false});
  beauty.texture.name='校园 · 线性场景';highlights.texture.name='夕照 · 可见高光';
  const pixel={value:new THREE.Vector2(1,1)}, sunUV={value:new THREE.Vector2()}, aspect={value:1};
  const visible={value:0}, glowStep={value:new THREE.Vector2()};
  const projectionInv={value:new THREE.Matrix4()},cameraWorld={value:new THREE.Matrix4()},logFar={value:1};
  const gather=pass(`varying vec2 vUv;uniform sampler2D sceneMap;
     uniform vec2 pixel,sunUV;uniform float aspect,sunVisible;
     void main(){
       vec4 a=texture2D(sceneMap,vUv+pixel*vec2(-1.25,-1.25));
       vec4 b=texture2D(sceneMap,vUv+pixel*vec2(1.25,-1.25));
       vec4 c=texture2D(sceneMap,vUv+pixel*vec2(-1.25,1.25));
       vec4 d=texture2D(sceneMap,vUv+pixel*vec2(1.25,1.25));
       vec4 s=(a+b+c+d)*.25;
       if(!(s.r>=0. && s.g>=0. && s.b>=0.))s=vec4(0.);
       s=clamp(s,vec4(0.),vec4(20.));
       float hi=max(s.r,max(s.g,s.b)),warm=clamp((s.r-s.b)*1.7,0.,1.);
       vec2 ray=(vUv-sunUV)*vec2(aspect,1.);
       float disk=exp(-dot(ray,ray)*110.);
       float mask=(1.-s.a)*disk*(.5+.5*warm)*sunVisible;
       gl_FragColor=vec4(s.rgb*smoothstep(.60,1.50,hi+warm*.16),mask);
     }`,{sceneMap:{value:beauty.texture},pixel,sunUV,aspect,sunVisible:visible});
  const finish=pass(`#include <common>
     varying vec2 vUv;uniform sampler2D sceneMap,glowMap;uniform vec2 pixel,glowStep,sunUV;uniform float sunVisible,aspect;
     uniform sampler2D depthMap;uniform samplerCube horizonMap;
     uniform mat4 projectionInv,cameraWorld;uniform float logFar,night,flatView;

     vec3 winterView(vec2 q){
       vec4 p=projectionInv*vec4(q*2.-1.,.5,1.);
       return p.xyz/(-p.z);
     }
     float crevice(float metricZ){
       vec3 center=metricZ*winterView(vUv);
       vec3 n=normalize(cross(dFdx(center),dFdy(center))+vec3(0.,0.,1.e-9));
       float worldR=clamp(.19+metricZ*.026,.17,2.75);
       float span=clamp(worldR/(max(.01,metricZ)*projectionInv[0][0]*2.),pixel.x*2.05,.047);
       float sum=0.;
       vec2 a=vec2(.672,.74);
       for(int i=0;i<12;i++){
         vec2 q=vUv+a*span*vec2(1.,aspect)*(.095+.905*float(i)/11.);
         float z=exp2(texture2D(depthMap,q).x*logFar)-1.;
         vec3 v=z*winterView(q)-center;
         float len=length(v);
         sum+=max(0.,dot(v,n)/max(.0001,len)-.089)*(1.-smoothstep(worldR*.13,worldR*1.41,len));
         a=mat2(-.73737,.67549,-.67549,-.73737)*a;
       }
       return min(sum*.162,.55);
     }
     void main(){
       vec4 base=texture2D(sceneMap,vUv);
       if(!(base.r>=-.1&&base.g>=-.1&&base.b>=-.1))base=vec4(.12,.145,.21,1.);
       // Compact directional antialiasing at opaque silhouettes. Skip sky interiors.
       if(base.a>.12){
         vec3 nw=texture2D(sceneMap,vUv+pixel*vec2(-1.,1.)).rgb,ne=texture2D(sceneMap,vUv+pixel).rgb;
         vec3 sw=texture2D(sceneMap,vUv-pixel).rgb,se=texture2D(sceneMap,vUv+pixel*vec2(1.,-1.)).rgb;
         vec4 l=vec4(luminance(nw),luminance(ne),luminance(sw),luminance(se));
         float lo=min(min(l.x,l.y),min(l.z,l.w)),hi=max(max(l.x,l.y),max(l.z,l.w));
         if(hi-lo>max(.056,hi*.20)){
           vec2 dir=vec2(l.z+l.w-l.x-l.y,l.x+l.z-l.y-l.w);
           dir=clamp(dir/(min(abs(dir.x),abs(dir.y))+.10),-2.5,2.5)*pixel;
           base.rgb=mix(base.rgb,.5*(texture2D(sceneMap,vUv+dir*.32).rgb+texture2D(sceneMap,vUv-dir*.32).rgb),.52);
         }
       }
       float zlog=texture2D(depthMap,vUv).r;
       if(flatView<.5&&zlog<.99999 && base.a>.02){
         vec4 camRay=projectionInv*vec4(vUv*2.-1.,.5,1.);
         vec3 viewRay=normalize(camRay.xyz);
         float metricZ=exp2(zlog*logFar)-1.;
         if(metricZ<157.)base.rgb*=1.-crevice(metricZ)*(1.-smoothstep(93.,157.,metricZ));
         float travel=metricZ/max(.1,-viewRay.z);
         vec3 worldRay=mat3(cameraWorld)*viewRay;
         vec2 az=worldRay.xz/max(.001,length(worldRay.xz));
         // Sample broad patches above the local horizon. Facing the sun and facing
         // the cooler counterglow give different aerial perspective on distant roofs.
         vec3 air=(textureCube(horizonMap,vec3(az.x,.045,az.y)).rgb+
                   textureCube(horizonMap,vec3(az.x,.10,az.y)).rgb)*.5;
         float altitude=smoothstep(86.,410.,cameraWorld[3].y);
         float airPath=max(travel-18.,0.)*mix(.00122,.000046,altitude)*(1.-.35*abs(worldRay.y));
         base.rgb=mix(base.rgb,clamp(air,vec3(.002),vec3(1.5)),(1.-exp(-airPath))*smoothstep(.02,.9,base.a));
       }
       vec3 glow=texture2D(glowMap,vUv).rgb*.25;
       for(int i=0;i<6;i++){
         float a=float(i)*2.39996;
         vec2 offset=vec2(cos(a),sin(a))*glowStep*(1.4+float(i)*.62);
         glow+=texture2D(glowMap,vUv+offset).rgb*.125;
       }
       vec2 ray=sunUV-vUv;
       float beam=0.;
       if(sunVisible>.01&&dot(ray*vec2(aspect,1.),ray*vec2(aspect,1.))<.58){
         for(int j=0;j<10;j++){
           float t=(float(j)+.5)*.073;
           beam+=texture2D(glowMap,vUv+ray*t).a*(1.-t)*.12;
         }
       }
       if(!(base.r>=-.1&&base.g>=-.1&&base.b>=-.1))base=vec4(.12,.145,.21,1.);
       vec3 rgb=base.rgb+glow*mix(.028,.154,night)+vec3(1.,.68,.44)*beam*.037;
       vec2 lens=vUv*2.-1.;
       rgb*=1.-(1.-flatView)*(.063+.038*night)*dot(lens,lens);
       rgb=max(vec3(0.),rgb);
       float luma=dot(rgb,vec3(.2126,.7152,.0722));
       rgb=mix(vec3(luma),rgb,1.02+.038*night);
       rgb=mix(rgb,rgb*vec3(1.025,1.,1.02)+vec3(.003,.005,.011),night);
       #ifdef TONE_MAPPING
         rgb=toneMapping(rgb);
       #endif
       // One display transform for the cloud light, the buildings and their reflections.
       // A quiet blue toe keeps the very darkest bricks legible on mobile.
       gl_FragColor=vec4(rgb+vec3(.002,.003,.007)*night,1.);
       #include <colorspace_fragment>
     }`,{sceneMap:{value:beauty.texture},glowMap:{value:highlights.texture},depthMap:{value:depth},
       horizonMap:{value:light.lightingSky},projectionInv,cameraWorld,logFar,night:light.dusk,flatView:{value:0},pixel,glowStep,sunUV,aspect,sunVisible:visible},true);
  const screen=new THREE.Vector2(),direction=new THREE.Vector3();
  const draw=(scene,cam,enabled)=>{
    if(!enabled){renderer.render(scene,cam);return;}
    // Use the same linear target for orthographic and perspective views.
    // Direct-to-screen would force another shader set for every material.
    finish.material.uniforms.flatView.value=cam.isOrthographicCamera?1:0;
    renderer.getDrawingBufferSize(screen);
    if(beauty.width!==screen.x||beauty.height!==screen.y){
      beauty.setSize(screen.x,screen.y);
      depth.dispose();depth=new THREE.DepthTexture(screen.x,screen.y,THREE.UnsignedIntType);
      beauty.depthTexture=depth;finish.material.uniforms.depthMap.value=depth;
      highlights.setSize(Math.max(2,Math.ceil(screen.x/5)),Math.max(2,Math.ceil(screen.y/5)));
      pixel.value.set(1/screen.x,1/screen.y);
      glowStep.value.set(1/highlights.width,1/highlights.height);
      aspect.value=screen.x/screen.y;
    }
    cam.updateMatrixWorld();
    finish.material.uniforms.horizonMap.value=light.dusk.value?light.lightingSky:light.daySky;
    projectionInv.value=cam.projectionMatrixInverse;cameraWorld.value=cam.matrixWorld;
    logFar.value=Math.log2(cam.far+1);
    direction.copy(light.sunDirection).transformDirection(cam.matrixWorldInverse);
    visible.value=cam.isOrthographicCamera?0:THREE.MathUtils.smoothstep(-direction.z,.25,.68);
    if(direction.z<-.01){
      direction.applyMatrix4(cam.projectionMatrix);
      sunUV.value.set(direction.x*.5+.5,direction.y*.5+.5);
    }else sunUV.value.set(-4,-4);
    renderer.setRenderTarget(beauty);
    // The terrain still uses a mild base haze. Most distance colour in the
    // composed view now comes from the actual horizon in that direction.
    const fog=scene.fog,density=fog?.density;
    if(density!==undefined)fog.density=cam.isOrthographicCamera?0:(light.dusk.value?.00225:.00163)*(1.-.978*THREE.MathUtils.smoothstep(cam.position.y,90,385));
    try{renderer.render(scene,cam);}
    finally{if(density!==undefined)fog.density=density;}
    renderer.setRenderTarget(highlights);gather.render(renderer);
    renderer.setRenderTarget(null);finish.render(renderer);
  };
  return {draw,supported};
}
