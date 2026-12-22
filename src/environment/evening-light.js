import * as THREE from 'three';
import {atmosphereGLSL,createAtmosphere} from './atmosphere.js';
import {paintRadianceGLSL} from './paint-radiance.js';

const azimuth=THREE.MathUtils.degToRad(130), elevation=THREE.MathUtils.degToRad(26);
export async function eveningLight(renderer,scene,pmrem,sun,hemi){
  // Generate a small daylight gradient in memory. No external sky or HDR is loaded.
  const maps={};
  for(const key of ['base','cloud','layer']){
    const c=document.createElement('canvas');
    c.width=256;c.height=128;
    const ctx=c.getContext('2d');
    const g=ctx.createLinearGradient(0,0,0,c.height);
    for(const [pos,color] of [[0,'#3666ae'],[.32,'#78a9dd'],[.47,'#d8e2f0'],[.5,'#ffe3c1'],[1,'#cfdaef']]){
      g.addColorStop(pos,color);
    }
    ctx.fillStyle=key==='layer'?'black':g;
    ctx.fillRect(0,0,c.width,c.height);
    const texture=new THREE.CanvasTexture(c);
    texture.colorSpace=key==='layer'?THREE.NoColorSpace:THREE.SRGBColorSpace;
    texture.wrapS=THREE.RepeatWrapping;
    maps[key]=texture;
  }
  const sunDirection=new THREE.Vector3(-Math.sin(azimuth)*Math.cos(elevation),Math.sin(elevation),-Math.cos(azimuth)*Math.cos(elevation));
  const atmosphere=createAtmosphere(maps,sunDirection);
  const mat=new THREE.ShaderMaterial({
    side:THREE.BackSide,depthWrite:false,depthTest:true,depthFunc:THREE.LessEqualDepth,
    uniforms:atmosphere.uniforms,
    vertexShader:`varying vec3 skyDir;void main(){
      skyDir=position;
      vec4 farPoint=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
      gl_Position=farPoint.xyww;
    }`,
    fragmentShader:`#include <common>
      ${atmosphereGLSL}
      ${paintRadianceGLSL}
      varying vec3 skyDir;
      void main(){
        vec3 dir=normalize(skyDir);
        vec3 light=paintRadiance(sampleAtmosphere(cameraPosition,dir));
        // The campus covers the lower hemisphere in a ground-level view. Include
        // diffuse ground bounce when this material is sampled for lighting.
        light=mix(light,mix(vec3(.63,.67,.72),vec3(.075,.108,.18),winterDusk),smoothstep(.012,.20,-dir.y));
        gl_FragColor=vec4(light,0.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const dome=new THREE.Mesh(new THREE.SphereGeometry(1,52,28),mat);
  dome.name='全校园 · 分层天空';dome.frustumCulled=false;dome.renderOrder=9000;
  // Build two environment probes once, then switch them with the sky.
  const probeScene=new THREE.Scene();probeScene.add(dome);
  const cube=new THREE.WebGLCubeRenderTarget(128,{
    type:renderer.extensions.has('EXT_color_buffer_float')?THREE.HalfFloatType:THREE.UnsignedByteType
  });
  const probe=new THREE.CubeCamera(.1,20,cube);
  probe.position.set(0,1.635,0);
  probe.update(renderer,probeScene);
  const lightingSky=cube.texture,ibl=pmrem.fromCubemap(lightingSky);

  const dayCube=new THREE.WebGLCubeRenderTarget(128,{type:cube.texture.type});
  const dayProbe=new THREE.CubeCamera(.1,20,dayCube);
  const dusk=atmosphere.uniforms.winterDusk;
  dusk.value=0;dayProbe.position.copy(probe.position);dayProbe.update(renderer,probeScene);
  const winterDay=pmrem.fromCubemap(dayCube.texture);
  dusk.value=1;
  scene.add(dome);
  const eveningFog=new THREE.FogExp2(0x8097bd,.00318),dayFog=new THREE.FogExp2(0xddeaff,.00232);
  const focus=new THREE.Vector3(0,0,0);
  function update(seconds){atmosphere.update(seconds)}
  function enable(on){
    dusk.value=on?1:0;dome.visible=true;
    scene.environment=on?ibl.texture:winterDay.texture;
    scene.environmentIntensity=on?.82:.69;
    scene.fog=on?eveningFog:dayFog;
    sun.target.position.copy(focus);sun.position.copy(focus).addScaledVector(sunDirection,120);
    sun.color.setHex(on?0xaacaff:0xffdfbb);sun.intensity=on?.82:3.33;
    hemi.color.setHex(on?0x9dbbfc:0xe2f0ff);hemi.groundColor.setHex(on?0x8183a7:0xc2d6f3);hemi.intensity=on?.63:.91;
    Object.assign(sun.shadow.camera,{left:-59,right:59,top:59,bottom:-59,near:1,far:245});
    sun.shadow.normalBias=.085;sun.shadow.bias=-.000088;
    renderer.toneMapping=THREE.NeutralToneMapping;renderer.toneMappingExposure=on?.98:.93;
    sun.updateMatrixWorld();sun.target.updateMatrixWorld();
    sun.shadow.camera.updateProjectionMatrix();renderer.shadowMap.needsUpdate=true;
  }
  return {atmosphere,sunDirection,lightingSky,daySky:dayCube.texture,dusk,dome,enable,update};
}
