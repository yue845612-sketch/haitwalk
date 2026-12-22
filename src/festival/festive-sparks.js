import * as T from 'three';

// A single dynamic draw for nearby glitter, snow, dust and the ball trails.
// Geometry is expanded in view space, occluded by the real scene depth.
export function sparks(scene){
  const max=768;
  const geo=new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(1,1));
  const attr=(name,n)=>{
    const a=new T.InstancedBufferAttribute(new Float32Array(max*n),n);
    geo.setAttribute(name,a);a.setUsage(T.DynamicDrawUsage);return a;
  };
  const pos=attr('originSize',4),style=attr('angleKindAlpha',3),rgb=attr('lightRGB',3);
  const mat=new T.ShaderMaterial({transparent:true,depthWrite:false,
    vertexShader:`
      #include <common>
      #include <logdepthbuf_pars_vertex>
      attribute vec4 originSize;
      attribute vec3 angleKindAlpha,lightRGB;
      varying vec2 loc;
      varying vec3 tint;
      varying float kind,alpha;
      void main(){
        vec4 eye=modelViewMatrix*vec4(originSize.xyz,1.);
        float s=sin(angleKindAlpha.x),c=cos(angleKindAlpha.x);
        eye.xy+=mat2(c,s,-s,c)*position.xy*originSize.w;
        gl_Position=projectionMatrix*eye;
        #include <logdepthbuf_vertex>
        loc=position.xy*2.;kind=angleKindAlpha.y;tint=lightRGB;
        alpha=angleKindAlpha.z*smoothstep(.24,.65,-eye.z);
      }`,
    fragmentShader:`
      #include <logdepthbuf_pars_fragment>
      varying vec2 loc;
      varying vec3 tint;
      varying float kind,alpha;
      void main(){
        #include <logdepthbuf_fragment>
        float d=dot(loc,loc);
        float a=1.-smoothstep(.46,1.,d);
        vec3 light=tint;
        if(kind<.5){
          light*=1.0+.17*loc.y-.11*loc.x;
        }else if(kind<1.5){
          vec2 e=abs(loc);
          float rays=(1.-smoothstep(.0,.047,e.x*e.y))*(1.-smoothstep(.03,.99,max(e.x*1.22,e.y)));
          a=max(.34*exp(-d*4.),rays);
          light+=vec3(.8,.7,.54)*rays;
        }else{
          a=exp(-d*5.)*(1.-smoothstep(.42,1.,d));
        }
        gl_FragColor=vec4(light,alpha*a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.Mesh(geo,mat);
  mesh.name='锡箔星光 · 飘雪';mesh.frustumCulled=false;mesh.renderOrder=21016;mesh.visible=false;
  scene.add(mesh);
  let count=0;
  function dot(x,y,z,size,kind,col,alpha,angle=0){
    if(count>=max||alpha<=.005||size<=.001)return;
    pos.setXYZW(count,x,y,z,size);style.setXYZ(count,angle,kind,alpha);
    rgb.setXYZ(count,col[0],col[1],col[2]);count++;
  }
  function finish(){
    mesh.visible=count>0;geo.instanceCount=count;
    if(mesh.visible)for(const a of [pos,style,rgb]){
      a.clearUpdateRanges();a.addUpdateRange(0,count*a.itemSize);a.needsUpdate=true;
    }
    count=0;
  }
  return {dot,finish,dispose(){mesh.removeFromParent();geo.dispose();mat.dispose()}};
}
