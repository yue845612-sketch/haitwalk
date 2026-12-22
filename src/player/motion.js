import * as T from 'three';
import {student,THIGH,SHIN,ANKLE,HIP} from './student.js';
import {makeBoard,deckY} from './skate.js';
import {ease,mix,sat} from './movement.js';

const PI=Math.PI,TAU=2*PI,vec=()=>new T.Vector3(),quat=()=>new T.Quaternion();
const down=new T.Vector3(0,-1,0),origin=vec(),axis=vec(),kneeDir=vec(),upper=vec(),lower=vec();
const q=quat(),q2=quat(),world=quat(),angles=new T.Euler(0,0,0,'YXZ');
const boardAxis=new T.Vector3(1,0,0),boardPitch=quat();
// Analytical two-link leg in character space. A separate pole lets knees open
// in a snowboard-like stance while the soles stay flat on the deck.
function solve({hip,knee,foot},hips,end,yaw,pitch,roll,pole,tilt){
  origin.copy(hip.position).applyQuaternion(hips.quaternion).add(hips.position);
  axis.subVectors(end,origin);
  const d=T.MathUtils.clamp(axis.length(),.19,THIGH+SHIN-.00008);
  axis.normalize();
  const a=(THIGH*THIGH-SHIN*SHIN+d*d)/(2*d);
  const r=Math.sqrt(Math.max(0,THIGH*THIGH-a*a));
  kneeDir.set(-Math.sin(pole),0,-Math.cos(pole));
  kneeDir.addScaledVector(axis,-kneeDir.dot(axis)).normalize();
  upper.copy(axis).multiplyScalar(a).addScaledVector(kneeDir,r);
  lower.copy(axis).multiplyScalar(d).sub(upper);
  q.setFromUnitVectors(down,upper.normalize());q2.setFromUnitVectors(down,lower.normalize());
  world.setFromEuler(angles.set(pitch,yaw,roll,'YXZ'));
  if(tilt)world.premultiply(boardPitch);
  hip.quaternion.copy(hips.quaternion).invert().multiply(q);
  knee.quaternion.copy(q).invert().multiply(q2);
  foot.quaternion.copy(q2).invert().multiply(world);
  return Math.max(0,end.distanceTo(origin)-d);
}
function shade(){
 const material=new T.ShaderMaterial({depthWrite:false,transparent:true,
    uniforms:{opacity:{value:.3}},
    vertexShader:`#include <common>
    #include <logdepthbuf_pars_vertex>
    varying vec2 st;
    void main(){st=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      #include <logdepthbuf_vertex>
    }`,
    fragmentShader:`#include <logdepthbuf_pars_fragment>
    varying vec2 st;uniform float opacity;
    void main(){
      #include <logdepthbuf_fragment>
      float w=1.-smoothstep(.025,1.,dot(st,st));
      gl_FragColor=vec4(.009,.02,.056,opacity*w*w);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`});
 const m=new T.Mesh(new T.PlaneGeometry(2,2).rotateX(-PI/2),material);m.renderOrder=21008;
 return m;
}
// Cubic Hermite with the same longitudinal velocity at initial contact and
// toe-off. The stationary portion travels backwards at the actual ground speed.
function footfall(p,stride,run){
 const contact=mix(.532,.257,run),reach=stride*contact*.5;
 let z,y,pitch;
 if(p<contact){
   const t=p/contact;
   z=mix(-reach,reach,t);
   pitch=.15*(1-ease(t/.25))-.34*ease((t-.71)/.29);
   y=Math.max(0,Math.sin(pitch)*.083,-Math.sin(pitch)*.172);
 }else{
   const t=(p-contact)/(1-contact),s=Math.sin(PI*t);
   const back=t*(1-t)*(1-2*t);
   z=mix(reach,-reach,ease(t))+stride*(1-contact)*back*mix(.85,.42,run);
   pitch=-.34*(1-ease(t/.22))-(.42+.66*run)*Math.sin(PI*ease(t/.84))+.15*ease((t-.70)/.30);
   y=mix(.059,.012,ease(t))+s*(.117+.24*run)*(1.25-.72*t);
 }
 return {z,y,pitch};
}

export function createStudent(night) {
 const model=new T.Group();model.name='玩家 · 星灯';
 const body=student(night),deck=makeBoard(),shadow=shade(),contacts=[shade(),shade()];
 model.add(body.rig,deck.group,shadow,...contacts);
 const {hips,chest,head,cap,pom,arms,legs,tails}=body;
 const feet=[{},{}],ankles=[vec(),vec()];
 function pose(s,t,support=()=>0){
   const lid=Math.abs((t+2.89)%4.13-4.01);
   body.stats.blink.value=1-ease(lid/.097);
   const ride=s.ride,eff=s.effort,run=s.step,step=s.phase*TAU;
   // Derive the pose from the sampled arc, including for delayed peers. The
   // landing pulse starts at contact and sinks into the knees before recovery.
   const height=Math.max(0,s.airHeight||0),vertical=s.airSpeed||0;
   const jump=ease(height/mix(.54,.40,ride)),tuck=sat(height/mix(.78,.57,ride));
   const rise=sat(vertical/3.5),fall=sat(-vertical/3.5);
   const absorb=Math.sin(PI*sat(s.landing||0));
   const walk=eff*(1-ride)*(1-jump);
   const shift=Math.cos(step),swing=Math.sin(step-.08),breathe=Math.sin(t*2.15);
   const air=Math.sin(PI*ride),bend=s.braking,bank=s.turn;
   // On descent both shoes stay on the board until the landing has settled.
   const planted=height>0&&vertical<0?1:Math.max(ease(height/.29),sat(s.landing||0));
   const kick=ride*s.pedal*(1-planted),stroke=s.push;
   const out=ease(stroke/.22)*(1-ease((stroke-.64)/.34))*kick;
   const drive=ease((stroke-.17)/.42);
   const crouch=out*Math.sin(PI*drive);
   const glide=ride*eff;
   const lead=.033*walk+.027*run*walk;
   const lift=walk*(.019+.016*run)*Math.sin(2*step-1.44);
   const sway=.014*Math.sin(t*1.53)*(1-walk)+.032*swing*walk;
   const hop=.058*air;
   const settle=ride*(.084+.026*eff+.045*bend+.039*Math.abs(bank))+crouch*.063+
      (.034+.093*ride)*tuck+(.121+.023*ride)*absorb;
   hips.position.set(sway*(1-ride)-.026*out-.046*bank,
      HIP+.005*breathe+lift-lead+deckY*ride-settle+hop,
      -.015*walk+.013*ride-.056*out+.04*ride*bend+.047*absorb);
   hips.rotation.set(-.047*walk,-.14*shift*walk-ride*1.01+out*.56,
     -.031*swing*walk+.04*bank,'YXZ');
   chest.rotation.set(-.018-.056*walk-.16*walk*run-.159*ride-.112*crouch+.11*bend*ride-.134*tuck-.198*absorb,
      .30*shift*walk+.40*ride-.09*out+.021*Math.sin(t*.88),
      .014*Math.sin(t*1.16)+.045*swing*walk+.13*bank+.076*out,'YXZ');
   head.rotation.set(.045*walk+.151*run*walk+.131*ride+.035*crouch+.016*Math.sin(t*2.15-.7)+.118*tuck+.143*absorb,
      -.145*shift*walk+.53*ride-.39*out+.063*Math.sin(t*.86)*(1-eff)+bank*.13,-.05*walk*swing-.087*bank-.027*Math.sin(t*1.2),'YXZ');
   cap.rotation.set(-.02,0,.048);
   pom.rotation.set(.135*Math.sin(2*step-.89)*walk+.087*Math.sin(3.1*t),.12*bank,.13*walk*swing+.25*bank);
   for(const {s:side,shoulder,elbow,wrist} of arms){
     const pump=side*(.41+.35*run)*walk*Math.cos(step-.03);
     shoulder.rotation.set(-.109-.32*run*walk+pump+ride*(side*.16-.15)+side*bank*.18+out*side*.47,
        -.075*side-.13*side*run*walk,
        side*(.15+.035*breathe+.115*walk+.035*run*walk+ride*.38+glide*.30+out*.36+.37*Math.abs(bank)+.15*side*ride+.078*ride*Math.sin(t*2.7+side))-.36*bank,'ZXY');
     elbow.rotation.set(.215+.065*(1-eff)*breathe+walk*(.29+.79*run)+pump*.39+.22*ride+ride*side*.125,0,-side*(.04+.13*run*walk+.105*ride));
     // Counter the leading knee. Open both arms for balance on the way down.
     shoulder.rotation.x+=jump*(side*(.54-.34*ride)+.21*rise-.14*fall)-.29*absorb;
     shoulder.rotation.z+=side*(jump*(.61+.28*fall-.16*ride)+.19*absorb);
     elbow.rotation.x+=jump*(.31+.23*side)*(1-ride)+.18*absorb;
     wrist.rotation.set(.055*Math.sin(step-.7)*side*walk-.06,0,.08*side);
   }
   for(let i=0;i<2;i++){
     const chain=tails[i];
     for(let j=0;j<chain.length;j++){
       const ripple=Math.sin(t*(3.2+eff*6)-j*.69+i*.54);
       const lift=Math.min(1,.28*eff+.34*run*walk+.67*glide+jump*(.24+.55*fall));
       const pitch=j===0?-.78-.76*lift-.085*ripple:j===1?.45*(1-lift):.07+.14*ripple;
       chain[j].rotation.set(pitch,j===0?.11+.38*ride:.056*ripple+.16*bank,
           j===0?i?-.14:-.31:.09*Math.sin(t*3.7-j*.54+i)-bank*.08,'YXZ');
     }
   }
   deck.move(s.travel,ride,bank);
   // Pop the nose, then level out. Rotate both ankle targets and their sole
   // orientations with the deck about the same axis before solving the knees.
   const tilt=ride*ease(height/.29)*(.059+.385*rise-.13*fall);
   if(tilt){
     deck.group.rotation.x+=tilt;
     boardPitch.setFromAxisAngle(boardAxis,tilt);
   }
   shadow.position.set(0,.02-height,0);
   shadow.scale.set(.429+.08*ride+.16*tuck,1,.48+.22*ride+.12*tuck);
   shadow.material.uniforms.opacity.value=(.32+.09*ride)*(1-.61*tuck);
   for(let i=0;i<legs.length;i++){
     const leg=legs[i],side=leg.s,phase=(s.phase+(i?.5:0))%1;
     const f=footfall(phase,s.stride,run),front=i===0;
     const yaw=mix(-side*.11,front?-.83+out*.54:-1.36+out*1.18,ride);
     const x=mix(side*(.121-.033*walk),front?-.017:.016+.223*out,ride);
     const boardZ=front?-.207:mix(.202,-.27+.75*drive,out);
     const z=mix(mix(side*.05,f.z,walk)+jump*(front?-.118-.074*eff:.133+.066*eff),boardZ,ride);
     // The pushing shoe clears the edge before descending, rolls off the toe
     // during extension and lifts again to cross onto the tail.
     const stepOff=(ease(stroke/.20)*(1-ease((stroke-.56)/.14)))*kick;
     const recover=.116*Math.sin(PI*sat((stroke-.55)/.40))*kick;
     const liftOff=.058*Math.sin(PI*sat(stroke/.22))*kick;
     const yBoard=deckY+(front?0:recover+liftOff-stepOff*(deckY-.008));
     const pitch=mix(f.pitch*walk-jump*(front?.16:.57),front?0:-.57*recover/.116-.29*ease((stroke-.41)/.18)*stepOff,ride);
     const localFloor=height>0?0:Math.max(-.16,Math.min(.15,support(x,z)));
     const floor=localFloor*(1-ride);
     const y=ANKLE+floor+mix(f.y*walk+tuck*(front?.23:.143),Math.max(yBoard,.175*Math.max(0,-Math.sin(pitch))),ride)+air*(front?.055:.104);
     ankles[i].set(x,y,z);
     if(tilt)ankles[i].applyQuaternion(boardPitch);
     Object.assign(feet[i],{x,y:ankles[i].y,z:ankles[i].z,yaw,pitch,phase});
     const c=contacts[i];c.position.set(x,.022+localFloor-height,z-.035);c.scale.set(.159,1,.247);
     c.rotation.y=yaw;c.material.uniforms.opacity.value=.45*(1-ride)*(1-ease((y-ANKLE-floor+height)/.18));
     c.visible=c.material.uniforms.opacity.value>.02;
   }
   // Lower the pelvis only as far as needed to keep both ankles reachable.
   // Avoid pulling a planted shoe off the floor at the end of a stride.
   for(let i=0;i<2;i++){
     const g=origin.copy(legs[i].hip.position).applyQuaternion(hips.quaternion).add(hips.position);
     const f=ankles[i],h=Math.sqrt(Math.max(.01,(THIGH+SHIN-.0001)**2-(g.x-f.x)**2-(g.z-f.z)**2));
     hips.position.y-=Math.max(0,g.y-f.y-h);
   }
   for(let i=0;i<2;i++){
     const f=feet[i];
     f.error=solve(legs[i],hips,ankles[i],f.yaw,f.pitch,ride*bank*.085,mix(-legs[i].s*.125,f.yaw*.74,ride),tilt);
   }
 }
 return {model,body,deck,pose,feet};
}
