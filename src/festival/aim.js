import * as T from 'three';
import {launch,speed,at,touches,GRAVITY,RADIUS,FLIGHT} from '../shared/snow-math.mjs';

export const touchesAim=(q,a)=>a.practice?
  (q[0]-a[0])**2+(q[1]-a[1])**2+(q[2]-a[2])**2<=a.radius**2:touches(q,a);

// Aim in the player's eye frame, independent of third-person camera clearance.
// Small angular help only for consenting nearby players. The server receives
// a unit vector, never a suggested target. Walls still stop the projectile.
export function aimGuide(scene,solid,eye){
  const palette=new T.MeshBasicMaterial({color:0xffdf9c,toneMapped:false,transparent:true,opacity:.94,depthWrite:false});
  const points=new T.InstancedMesh(new T.SphereGeometry(1,7,5),palette,35);
  const mark=new T.Mesh(new T.RingGeometry(.76,1,36),palette);
  points.frustumCulled=false;points.visible=mark.visible=false;
  points.name='雪球 · 落点预估';mark.name='雪球 · 准星';
  scene.add(points,mark);
  const vec=new T.Vector3(),matrix=new T.Matrix4();
  function direction(pose,power,rivals){
    const v=speed(power);
    let pitch=T.MathUtils.clamp(eye.rotation.x+.145,-1.12,1.23),yaw=eye.rotation.y,best=1;
    for(const target of rivals){
      const x=target[0]-pose[0],n=target[1]-pose[1],d=Math.hypot(x,n);
      const angle=Math.atan2(-x,n),dy=target.practice?target[2]-pose[2]-1.39-.075*pose[5]:
        target[2]-pose[2]-.33+.075*(target[5]-pose[5]);
      const delta=Math.atan2(Math.sin(angle-eye.rotation.y),Math.cos(angle-eye.rotation.y));
      const disc=v**4-GRAVITY*(GRAVITY*d*d+2*dy*v*v);
      if(d<.6||disc<0||d>32)continue;
      const tilt=Math.atan((v*v-Math.sqrt(disc))/(GRAVITY*d));
      const weight=(delta/.105)**2+((tilt-eye.rotation.x-.145)/(target.practice?.37:.30))**2;
      if(weight<best){pitch=tilt;yaw=angle;best=weight}
    }
    return [-Math.sin(yaw)*Math.cos(pitch),Math.cos(yaw)*Math.cos(pitch),Math.sin(pitch)];
  }
  function draw(pose,power,rivals,cam){
    const dir=direction(pose,power,rivals);
    const {p,v}=launch(pose,dir,power);
    let landing=FLIGHT,hit=false,last;
    for(let i=1;i<=534;i++){
      const t=Math.min(FLIGHT,i*.006),q=at(p,v,t);
      if(solid(q[0],q[1],q[2]-RADIUS)||rivals.some(a=>touchesAim(q,a))){
        landing=t;hit=!solid(q[0],q[1],q[2]-RADIUS);break;
      }
    }
    palette.color.setHex(hit?0x83ffea:0xffdfa0);
    points.count=Math.min(35,Math.max(4,Math.ceil(landing*speed(power)*1.55)));
    for(let i=0;i<points.count;i++){
      const q=at(p,v,(i+.5)*landing/points.count);
      const r=.024+.056*i/points.count;
      matrix.makeScale(r,r,r).setPosition(q[0],q[2],-q[1]);points.setMatrixAt(i,matrix);
    }
    points.instanceMatrix.needsUpdate=true;
    last=at(p,v,landing);vec.set(last[0],last[2],-last[1]);
    mark.position.copy(vec);mark.quaternion.copy(cam.quaternion);
    mark.scale.setScalar(Math.max(.115,.011*vec.distanceTo(cam.position)));
    points.visible=mark.visible=true;
    return {hit,distance:Math.round(Math.hypot(last[0]-p[0],last[1]-p[1]))};
  }
  return {direction,draw,hide(){points.visible=mark.visible=false}};
}
