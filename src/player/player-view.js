import * as THREE from 'three';
import { EYE_HEIGHT } from './walking.js';

import {createStudent} from './motion.js';

// Index just the rendered walls, stairs and overhangs within reach of the following camera.
// The same geometry, including transformed glTF instances, supplies camera occlusion.
function makeCameraObstacles(meshes) {
  const cells = new Map(), cell = x => Math.floor(x / 8);
  const bounds = new THREE.Box3(), instance = new THREE.Matrix4(), world = new THREE.Matrix4();
  function add(geometry, matrix) {
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    bounds.copy(geometry.boundingBox).applyMatrix4(matrix);
    if (bounds.min.y > 7) return;
    const positions = geometry.attributes.position, indices = geometry.index;
    const verts = Array.from({ length: positions.count }, (_, i) =>
      new THREE.Vector3().fromBufferAttribute(positions, i).applyMatrix4(matrix));
    const count = indices ? indices.count : verts.length;
    for (let i = 0; i < count; i += 3) {
      const a = verts[indices ? indices.getX(i) : i], b = verts[indices ? indices.getX(i+1) : i+1];
      const c = verts[indices ? indices.getX(i+2) : i+2];
      if (Math.min(a.y,b.y,c.y) > 7) continue;
      const tri = [a,b,c];
      for (let x = cell(Math.min(a.x,b.x,c.x)); x <= cell(Math.max(a.x,b.x,c.x)); x++) {
        for (let z = cell(Math.min(a.z,b.z,c.z)); z <= cell(Math.max(a.z,b.z,c.z)); z++) {
          const key = x + ',' + z;
          if (!cells.has(key)) cells.set(key, []);
          cells.get(key).push(tri);
        }
      }
    }
  }
  for (const mesh of meshes) {
    if (!mesh.isInstancedMesh) { add(mesh.geometry, mesh.matrixWorld); continue; }
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, instance);
      add(mesh.geometry, world.multiplyMatrices(mesh.matrixWorld, instance));
    }
  }
  const ray = new THREE.Ray(), hit = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3();
  const axis = new THREE.Vector3(0,1,0), nearby = new Set();
  return (origin, end, dir, maxDistance) => {
    const margin = .16;
    nearby.clear();
    for (let x = cell(Math.min(origin.x,end.x)-margin); x <= cell(Math.max(origin.x,end.x)+margin); x++) {
      for (let z = cell(Math.min(origin.z,end.z)-margin); z <= cell(Math.max(origin.z,end.z)+margin); z++) {
        const bucket = cells.get(x + ',' + z);
        if (bucket) for (const tri of bucket) nearby.add(tri);
      }
    }
    if (!nearby.size) return maxDistance;
    right.crossVectors(dir,axis).normalize(); up.crossVectors(right,dir).normalize();
    ray.direction.copy(dir);
    for (const [dx,dy] of [[0,0],[-margin,0],[margin,0],[0,-margin],[0,margin]]) {
      ray.origin.copy(origin).addScaledVector(right,dx).addScaledVector(up,dy);
      for (const [a,b,c] of nearby) {
        if (ray.intersectTriangle(a,b,c,false,hit)) maxDistance = Math.min(maxDistance, hit.distanceTo(ray.origin)-.10);
      }
    }
    return Math.max(.02,maxDistance);
  };
}

export function createWalkView(scene,meshes,walker,motor,cinema){
 const hero=createStudent(cinema.dusk);scene.add(hero.model);hero.model.visible=false;
 const follow=new THREE.PerspectiveCamera(57,1,.035,14000);
 const end=new THREE.Vector3(),dir=new THREE.Vector3(),pivot=new THREE.Vector3();
 const clearance=makeCameraObstacles(meshes);
 let offset=0,back=0,grade=0,roll=0,arm=3.53,desired=3.53,boom=Infinity,ground=null,fov=57,lastTime=null,reset=true;
 const speed=motor.state,step=walker.state;
 function placeEye(eye){
   eye.position.set(step.e,(ground??step.h)+EYE_HEIGHT+speed.airHeight-.046*Math.sin(Math.PI*speed.landing)+.073*speed.ride,-step.n);
 }
 function update(eye,third,t){
   const dt=lastTime===null?1/60:Math.max(0,Math.min(.1,(t-lastTime)/1000));lastTime=t;
   const smooth=(a,b,k)=>reset?b:THREE.MathUtils.lerp(a,b,1-Math.exp(-dt*k));
   const low=eye.aspect>1.35&&innerHeight<=520;
   const fast=THREE.MathUtils.smoothstep(speed.speed,2.2,10);
   ground=speed.airHeight?step.h:smooth(ground??step.h,step.h,19);
   fov=smooth(fov,(eye.aspect<.83?62:low?61:56.5)+fast*5,6);
   if(Math.abs(follow.fov-fov)>.015){follow.fov=fov;follow.updateProjectionMatrix()}
   if(Math.abs(eye.fov-(fov+10))>.015){eye.fov=fov+10;eye.updateProjectionMatrix()}
   placeEye(eye);hero.model.visible=third;
   if(!third){reset=false;return}
   const {e,n,h}=step;
   hero.model.position.set(e,h+speed.airHeight,-n);
   const c=Math.cos(speed.yaw),u=Math.sin(speed.yaw);
   const floor=(x,z)=>walker.heightAt(e+x*c+z*u,n+x*u-z*c)-h;
   // Sample both axles and the two sides of the deck. Limit the visual slope
   // at stair noses; a render adjustment cannot move the collision capsule.
   let rise=0,lean=0,lift=0;
   if(speed.ride>.001&&speed.airHeight<.04){
      const sample=(x,z)=>THREE.MathUtils.clamp(floor(x,z),-.158,.158);
      const a=sample(0,-.263),b=sample(0,.263);
      rise=THREE.MathUtils.clamp(Math.atan2(a-b,.526),-.305,.305);
      lean=THREE.MathUtils.clamp(Math.atan2(sample(.098,0)-sample(-.098,0),.196),-.15,.15);
      lift=(a+b)*.5;
   }
   grade=smooth(grade,rise,21);roll=smooth(roll,lean,21);
   const contact=1-THREE.MathUtils.smoothstep(speed.airHeight,0,.12);
   grade*=contact;roll*=contact;hero.model.position.y+=lift*speed.ride*contact;
   hero.model.rotation.set(grade*speed.ride,speed.yaw,roll*speed.ride,'YXZ');
   hero.pose(speed,speed.cycle,floor);
   hero.body.chest.rotation.x-=grade*speed.ride*.6;
   arm=smooth(arm,desired+(low?.46:0)+.20*fast,13);
   pivot.set(e,ground+.51*speed.airHeight-.026*Math.sin(Math.PI*speed.landing)+(low?1.105:1.18)+.078*speed.ride,-n);
   const narrow=THREE.MathUtils.smoothstep(eye.aspect,.4,1);
   const aim=follow.userData.aiming,side=follow.userData.gift||0;
   offset=smooth(offset,aim?-(.88+.06*narrow):side,8);
   back=smooth(back,aim?1.52-1.05*narrow:Math.abs(side)*.58,8);
   end.set(offset,.146+.13*Math.abs(offset),arm+back).applyQuaternion(eye.quaternion).add(pivot);
   end.y=Math.max(end.y,walker.heightAt(end.x,-end.z)+.26);
   dir.subVectors(end,pivot);const full=dir.length();dir.normalize();
   const allowed=clearance(pivot,end,dir,full);
   // Pull forward immediately at obstacles, release over a few frames.
   boom=allowed<boom?allowed:smooth(boom,allowed,12);
   follow.position.copy(pivot).addScaledVector(dir,boom);
   follow.quaternion.copy(eye.quaternion);follow.rotateY(offset/(aim?11:5.22));
   const horizon=Math.hypot(follow.position.x-e,follow.position.z+n);
   hero.model.visible=boom>.65&&(horizon>.41||follow.position.y>h+speed.airHeight+2.16);
   reset=false;
 }
 return {hero,follow,update,placeEye,zoom(d){desired=THREE.MathUtils.clamp(desired+d,2.83,5.65)},
 reset(){reset=true;ground=null;boom=Infinity;lastTime=null;desired=3.53},
 hide(){hero.model.visible=false;reset=true}};
}
