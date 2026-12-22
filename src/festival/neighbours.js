import * as T from 'three';
import {WALK_SPEED} from '../player/walking.js';
import {peerLink} from './peer-link.js';
import {createPeerArt,colorStudent} from './peers-art.js';
import {packPose,track} from './samples.js';
import {nameplate} from './nameplate.js';
import {createFestival} from './festival.js';

const clamp=T.MathUtils.clamp,smooth=T.MathUtils.smoothstep;
const flat=()=>0;

// Resolve collisions only at arrival. Try a short, walkable sideways step;
// never force a coordinate through a wall and never push someone already walking.
function spread(walker,yaw,rows,slot){
  const g=walker.state,origin={...g};
  const free=radius=>rows.every(p=>Math.hypot(g.e-p[2],g.n-p[3],g.h-p[4])>=radius);
  if(free(.70))return false;
  const side=slot%2?-1:1;
  let skip=slot-1;
  for(const r of [.80,1.84,3.1,4.6,5.6]){
    for(const offset of [1.48,-1.48,.46,-.46,2.2,-2.2,Math.PI]){
      if(skip>1){skip-=2;continue}
      walker.move(1,0,false,r/WALK_SPEED,yaw+side*offset);
      if(free(r<1?.76:1)&&Math.abs(g.h-origin.h)<.27){
        g.distance=origin.distance;return true;
      }
      Object.assign(g,origin);
    }
  }
  return false;
}

export function createNeighbours(ctx){
  const {scene,cinema,walkView,walker,motor,stage,schedule,isWalking}=ctx;
  const limit=matchMedia('(pointer:coarse)').matches||innerWidth<760?10:24;
  const actors=new Map(),art=createPeerArt(scene,cinema.dusk);
  const badge=document.getElementById('neighbours');
  const sphere=new T.Sphere(new T.Vector3(),1.55),point=new T.Vector3();
  let self='',warp=0,anchor=null,online=false,total=0;
  const fest=createFestival({...ctx,actors,pose:()=>packPose(walker.state,motor.state,warp),
    send:data=>link.action(data)});
  function status(mode){
    online=mode==='online';
    if(!online)fest.disconnect();
    stage.dataset.nearby=mode;
    const visible=online&&total>0;
    badge.hidden=!(visible||mode==='retry');
    badge.textContent=visible?'附近 '+total:mode==='retry'?'附近重连中':'';
  }
  function drop(a){
    a.plate?.dispose();art.release(a.peer);actors.delete(a.id);
  }
  function clear(){
    for(const a of actors.values())drop(a);
    total=0;stage.dataset.peers='0';badge.hidden=true;
  }
  function arrive(){
    clear();warp=(warp+1)%65536;
    fest.reset();
    const g=walker.state;
    anchor={e:g.e,n:g.n,distance:g.distance};
    link.send();
  }
  function receive(rows,arrival){
    const now=performance.now(),g=walker.state;
    // Filter late frames from the old neighbourhood after a local transfer.
    rows=rows.filter(p=>Math.hypot(g.e-p[2],g.n-p[3],g.h-p[4])<=100.05);
    if(online&&anchor&&arrival?.warp===warp){
      if(arrival.slot>0&&g.distance===anchor.distance&&g.e===anchor.e&&g.n===anchor.n&&isWalking()&&
        spread(walker,motor.state.yaw,rows,arrival.slot)){
        walkView.reset();link.send();
      }
      // Leave enough lateral room for two coats at a shared portrait spawn.
      // Keep the regular camera for solo walks, and never chase a passing user.
      if(innerWidth/innerHeight<.55&&g.distance===anchor.distance&&
         rows.some(p=>Math.hypot(p[2]-g.e,p[3]-g.n)<1.5)){
        walkView.zoom(clamp(2.28*innerHeight/innerWidth-3.53,0,2));
      }
      anchor=null;
    }
    const ids=new Set(rows.map(p=>p[0]));
    for(const a of actors.values())if(!ids.has(a.id)&&!a.left)a.left=now;
    // Keep the cap even when lots of people enter during a fade.
    for(const row of rows){
      const [id,name]=row;
      let a=actors.get(id);
      if(!a){
        if(actors.size>=limit){
          const former=Array.from(actors.values()).find(v=>v.left);
          if(!former)continue;
          drop(former);
        }
        a={id,peer:art.acquire(id),path:track(),offset:parseInt(id.slice(-3),16)*.019,
          born:now,lastPose:-Infinity,far:false,alpha:0};
        actors.set(id,a);
      }
      if(a.name!==name){a.plate?.dispose();a.plate=null;a.name=name}
      const jumped=a.path.append(row.slice(2),now);
      if(jumped||a.left){a.born=now;a.lastPose=-Infinity;a.alpha=0}
      a.left=0;
    }
    if(rows.length!==total){
      total=rows.length;
      stage.dataset.peers=String(total);
      if(online)status('online');
    }
    schedule(true);
  }
  const link=peerLink({limit,read:()=>packPose(walker.state,motor.state,warp),status,receive,
    festival:fest.event,
    ready(id,enabled){
      if(id!==self){self=id;colorStudent(walkView.hero,id)}
      fest.connect(id,enabled);
      schedule(true);
    }});
  const boxes=[];
  function label(a,s,cam,d,px,hidden){
    if(hidden||d>=30||a.alpha<.08){
      if(a.plate)a.plate.sprite.visible=false;
      return;
    }
    const participating=fest.participating(a.id);
    if(!a.plate||a.play!==participating){
      a.plate?.dispose();a.play=participating;
      a.plate=nameplate(a.name+(participating?'  ❄':''));a.peer.model.add(a.plate.sprite);
    }
    const {sprite,aspect}=a.plate;
    const height=2.01+.10*s.ride;
    point.set(s.e,s.h+height,-s.n).applyMatrix4(cam.matrixWorldInverse);
    const depth=-point.z;
    sprite.visible=false;
    if(depth<.85)return;
    point.applyMatrix4(cam.projectionMatrix);
    if(Math.abs(point.x)>1||Math.abs(point.y)>1)return;
    const target=clamp(25-d*.24,18,24);
    const scale=Math.min(.40,target*2*depth/(px*cam.projectionMatrix.elements[5]));
    const x=(point.x+1)*innerWidth*.5,y=(1-point.y)*px*.5,w=target*aspect*.5;
    // Keep a long name readable at either edge of a portrait screen.
    sprite.center.x=.5+(x-clamp(x,w+6,innerWidth-w-6))/(2*w);
    if(boxes.some(box=>Math.abs(box.x-x)<w+box.w+3&&Math.abs(box.y-y)<target+2))return;
    boxes.push({x,y,w});
    sprite.position.y=height;sprite.scale.set(scale*aspect,scale,1);
    sprite.material.opacity=a.alpha*(1-smooth(d,21,30));
    sprite.visible=true;
  }
  function update(t,cam,clip){
    if(!actors.size)return fest.update(t,cam);
    const ground=isWalking(),g=walker.state,hide=stage.classList.contains('clear');
    let active=false;
    boxes.length=0;
    const ordered=Array.from(actors.values());
    for(const a of ordered){
      const s=a.pose=a.path.sample(t);
      a.distance=Math.hypot(g.e-s.e,g.n-s.n,g.h-s.h);
    }
    ordered.sort((a,b)=>a.distance-b.distance);
    for(const a of ordered){
      if(a.left&&t-a.left>=260){drop(a);continue}
      const s=a.pose,m=a.peer.model,d=a.distance;
      if(a.left||t-a.born<350)active=true;
      sphere.center.set(s.e,s.h+1,-s.n);
      const seen=ground&&d<100&&clip.intersectsSphere(sphere);
      const viewDistance=sphere.center.distanceTo(cam.position);
      const alpha=smooth(t-a.born,0,300)*(a.left?1-smooth(t-a.left,0,260):1)*
        (1-smooth(d,95,100))*smooth(viewDistance,.80,1.18)*smooth(d,.14,.57);
      if(!seen||alpha<=.002){m.visible=false;continue}
      const far=d>(a.far?58:60);
      const period=far?110:d>30?58:0;
      const refresh=!m.visible||s.airHeight>0||s.landing>0||t-a.lastPose>=period||a.far!==far||Math.abs(alpha-a.alpha)>.02;
      m.visible=true;m.position.set(s.e,s.h,-s.n);
      m.rotation.y=s.yaw;
      active=true;
      if(refresh){
        const c=Math.cos(s.yaw),u=Math.sin(s.yaw);
        const support=!s.airHeight&&d<30&&Math.abs(s.h-g.h)<.24?
          (x,z)=>walker.heightAt(s.e+x*c+z*u,s.n+x*u-z*c)-s.h:flat;
        a.peer.update(s,t*.001+a.offset,far,alpha,support);
        a.lastPose=t;a.far=far;a.alpha=alpha;
      }
      label(a,s,cam,d,innerHeight,hide);
    }
    return fest.update(t,cam)||active;
  }
  return {arrive,update,session:link.session,step:fest.step,
    ...(__QA__?{actors,limit,identity:()=>self,fest}:null)};
}
