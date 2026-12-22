import * as THREE from 'three';

const anchor = new THREE.Vector3(0,1.635,0);
const earthRadius = 6371000;
const meanNearHeight = 1110;

// Cloud displacement follows layer altitude and a bounded wind.
function nearWind(t) {
  return [114*Math.sin(t/104)+22*Math.sin(t/274),-46*Math.sin(t/117)];
}

// One small CPU copy of the data map lets campus direct sunlight follow the
// same cloud opening. It is read occasionally, with no WebGL readback.
function coverageImage(texture) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.min(1024,texture.image.width);
  canvas.height = Math.max(2,Math.round(canvas.width*texture.image.height/texture.image.width));
  const ctx = canvas.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(texture.image,0,0,canvas.width,canvas.height);
  const {width,height,data} = ctx.getImageData(0,0,canvas.width,canvas.height);
  return (dir,k) => {
    const u = Math.atan2(dir.z,dir.x)/(2*Math.PI)+.5;
    const v = .5-Math.asin(THREE.MathUtils.clamp(dir.y,-1,1))/Math.PI;
    const px = u*width-.5, py = THREE.MathUtils.clamp(v*height-.5,0,height-1);
    const x = Math.floor(px), y=Math.floor(py), fx=px-x,fy=py-y;
    const a=THREE.MathUtils.euclideanModulo(x,width),b=(a+1)%width;
    const top=y*width,lower=Math.min(y+1,height-1)*width;
    const r0=data[4*(top+a)+k]*(1-fx)+data[4*(top+b)+k]*fx;
    const r1=data[4*(lower+a)+k]*(1-fx)+data[4*(lower+b)+k]*fx;
    return (r0*(1-fy)+r1*fy)/255;
  };
}

function layerDirection(origin,ray,height,wind,target) {
  // Keep the distant representation well conditioned for very high aerial
  // overview cameras. Refraction and cloud interiors are not modeled.
  const yLimit=.71*height, dy=origin.y-anchor.y;
  const y=dy<=.46*height ? dy : yLimit-.25*height*Math.exp(-Math.max(0,dy-.46*height)/(.25*height));
  const b=(earthRadius+y)*ray.y, c=(height-y)*(2*earthRadius+y+height);
  const s=Math.sqrt(b*b+c), distance=b>=0 ? c/(s+b) : s-b;
  const x=origin.x-anchor.x-wind[0], z=origin.z-anchor.z-wind[1];
  const maxSlope=THREE.MathUtils.lerp(.049,.023,THREE.MathUtils.smoothstep(height,2000,6300));
  const divisor=Math.sqrt(distance*distance+(x*x+y*y+z*z)/(maxSlope*maxSlope));
  return target.set(ray.x+x/divisor,ray.y+y/divisor,ray.z+z/divisor).normalize();
}

export function createAtmosphere({base,cloud,layer},sunDirection) {
  const uniforms={
    airBase:{value:base},airCloud:{value:cloud},airLayer:{value:layer},
    winterDusk:{value:1},airSunDir:{value:sunDirection},airTime:{value:0}
  };
  const sample=coverageImage(layer),dir=new THREE.Vector3();
  function directTransmission(origin,seconds) {
    const flow=nearWind(seconds);
    layerDirection(origin,sunDirection,meanNearHeight,flow,dir);
    const distance=sample(dir,1);
    const height=meanNearHeight*(.86+.28*distance);
    layerDirection(origin,sunDirection,height,flow,dir);
    const cover=sample(dir,0), thickness=sample(dir,2);
    return 1-cover*(.76+.24*thickness);
  }
  return {uniforms,directTransmission,update(seconds){uniforms.airTime.value=seconds;}};
}

export const atmosphereGLSL = `
  uniform sampler2D airBase,airCloud,airLayer;
  uniform vec3 airSunDir;

  uniform float airTime,winterDusk;
  vec3 nightRand(vec3 p){
    p=fract(p*vec3(.1031,.1030,.0973));
    p+=dot(p,p.yxz+33.33);
    return fract((p.xxy+p.yxx)*p.zyx);
  }
  // The stars are fixed points on the celestial sphere. Derivative-filter them
  // on distant water, where a raw threshold would turn into white sparks.
  float polarLights(vec3 ray,float grid){
    vec3 p=ray*grid;
    vec3 r=nightRand(floor(p));
    vec3 to=fract(p)-.15-.7*r;
    float dd=length(to);
    float aa=max(.018,length(fwidth(p))*.34);
    float falloff=mix(.017,.057,pow(r.z,11.));
    float width=falloff+aa;
    return (1.-smoothstep(.07*width,width*1.7,dd))*(.12+pow(r.z,6.)*2.)*
           min(1.,falloff/aa)*smoothstep(.32,.6,r.x);
  }

  vec3 paintLayerRay(vec3 eye, vec3 ray, float h, vec2 wind) {
    const float earth = 6371000.;
    float dy=eye.y;
    if(dy>.46*h) dy=.71*h-.25*h*exp(-max(0.,dy-.46*h)/(.25*h));
    float b=(earth+dy)*ray.y;
    float c=(h-dy)*(2.*earth+dy+h);
    float s=sqrt(b*b+c);
    float range=b>=0. ? c/(s+b) : s-b;
    vec3 delta=vec3(eye.x-wind.x,dy,eye.z-wind.y);
    // Stabilize far-zoom flyover views without amplifying local walking moves.
    float maxSlope=mix(.049,.023,smoothstep(2000.,6300.,h));
    float divisor=sqrt(range*range+dot(delta,delta)/(maxSlope*maxSlope));
    return normalize(ray+delta/max(divisor,1.));
  }
  vec4 paintSample(sampler2D tex,vec3 dir) {
    vec2 uv=equirectUv(dir);
    vec2 dx=dFdx(uv),dy=dFdy(uv);
    dx.x-=floor(dx.x+.5);dy.x-=floor(dy.x+.5);
    return textureGrad(tex,uv,dx,dy);
  }
  vec3 sampleAtmosphere(vec3 originWorld,vec3 viewRay,out float beamTransmission) {
    vec3 d=normalize(viewRay),eye=originWorld-vec3(0.,1.635,0.);
    float t=airTime;
    vec2 flow=vec2(114.*sin(t/104.)+22.*sin(t/274.),-46.*sin(t/117.));
    vec2 highWind=vec2(85.*sin(t/194.),-34.*sin(t/223.));

    // The broad aureole belongs to the sun. Its world direction does not
    // acquire wind or observer parallax from the distant painted wisps.
    float angle=length(d-airSunDir);
    float distantShift=smoothstep(.026,.14,angle);
    vec3 farDir=paintLayerRay(eye*distantShift,d,6300.,highWind*distantShift);
    vec3 farColor=paintSample(airBase,farDir).rgb;
    vec3 guideDir=paintLayerRay(eye,d,1110.,flow);
    float depth=paintSample(airLayer,guideDir).g;
    vec3 nearDir=paintLayerRay(eye,d,1110.*(.86+.28*depth),flow);
    vec3 layer=paintSample(airLayer,nearDir).rgb;
    vec3 cloud=paintSample(airCloud,nearDir).rgb;
    float cover=clamp(layer.r,0.,1.);
    beamTransmission=1.-cover*(.76+.24*layer.b);

    vec3 photo=mix(farColor,cloud,cover);
    float lum=dot(photo,vec3(.30,.59,.11));
    float horizon=1.-smoothstep(-.15,.52,d.y);
    float dusk=pow(clamp(.45-.55*d.z,0.,1.),2.);
    float fine=clamp((lum-.28)*1.15,-.25,.6);
    vec3 night=mix(vec3(.009,.022,.069),vec3(.064,.158,.341),pow(max(0.,1.-d.y),3.3));
    night+=horizon*horizon*mix(vec3(.096,.054,.061),vec3(.39,.104,.054),dusk);
    night+=vec3(.66,.254,.083)*dusk*exp(-abs(d.y-.052)*15.);
    // Let the original cloud drawing survive the blue hour. Individual edges
    // catch a little of the peach light that remains below the western cloud.
    vec3 wool=mix(night*.48+vec3(.011,.018,.046),night*1.20+vec3(.010,.011,.024),smoothstep(.065,.76,lum));
    wool+=vec3(.27,.098,.096)*max(0.,photo.r-photo.b)*(.42+horizon*dusk);
    night=mix(night,wool,clamp(cover*.78+.14,.0,.92))+photo*vec3(.061,.058,.088);
    night+=vec3(.86,.90,1.)*smoothstep(.08,.47,d.y)*(1.-.83*cover)*
        (polarLights(d,53.)+polarLights(d.zxy+vec3(.82,1.4,-.13),113.)*.54);
    vec3 moon=normalize(vec3(-.84,.537,-.88));
    vec3 radial=(d-moon)/.027;
    vec3 axis=-vec3(viewMatrix[0].z,viewMatrix[1].z,viewMatrix[2].z);
    float c=clamp(dot(axis,moon),.46,1.);
    vec3 tangent=axis-dot(axis,moon)*moon;
    float u=dot(radial,tangent)/max(.0001,length(tangent));
    float md=sqrt(dot(radial,radial)+u*u*(1./(c*c)-1.)*.88);

    float ma=clamp(fwidth(md)*.65,.004,.33);
    float mare=.965+.045*sin(6.*radial.y+sin(radial.x*9.))+.023*cos(24.*radial.x+5.*radial.y);
    float haze=exp(-md*.49)*.24+exp(-md*md*.043)*.048+exp(-md*md*.84)*.61;
    night+=(vec3(.68,.79,1.)*haze+vec3(1.64,1.51,1.35)*mare*(1.-smoothstep(1.-ma,1.+ma,md)))*(1.-.67*cover);
    vec3 day=mix(vec3(.095,.323,.757),vec3(.763,.856,1.14),pow(max(0.,1.-d.y),2.12));
    day=mix(day,vec3(.78,.835,.96)*(.6+.78*lum)+photo*.28,cover*.96);
    day+=vec3(.24,.114,.041)*horizon;
    day+=vec3(1.,.72,.43)*(.12/(.15+angle*angle*6.)+(.95*exp(-angle*angle*170.)+5.*(1.-smoothstep(.016,.019,angle)))*beamTransmission);
    return mix(day,night,winterDusk);
  }
  vec3 sampleAtmosphere(vec3 originWorld,vec3 viewRay) {
    float transmission;
    return sampleAtmosphere(originWorld,viewRay,transmission);
  }`;
