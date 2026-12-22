import {launch,at,touches,FLIGHT,RADIUS,COOLDOWN,COMBO,FREEZE,SHIELD} from './src/shared/snow-math.mjs';

// Only negotiated sockets receive festival messages. The compact pose stream
// stays unchanged, including its per-viewer cap and its delta references.
export function festivalState(){
  return {play:false,look:0,hits:0,combo:0,frozen:0,shield:0,next:0,seq:null};
}

function canSend(peer){
  return !!peer?.fest&&peer.ws.readyState===1&&peer.ws.bufferedAmount<=8192;
}
function sees(viewer,other){
  if(viewer===other)return true;
  const a=viewer.pose,b=other.pose;
  return (a[0]-b[0])**2+(a[1]-b[1])**2+(a[2]-b[2])**2<=10000&&
    viewer.last?.some(row=>row[0]===other.id&&row[12]===b[10]);
}

// Send a complete style set on neighbourhood/state changes. Compare absolute
// deadlines, not their continuously changing remaining durations. Never share
// an ID beyond the corresponding ordered position snapshot.
export function syncStyles(peer,active,now){
  if(!canSend(peer))return;
  const list=[peer,...peer.last.map(([id])=>active.get(id))];
  const rows=list.map(p=>{
    const s=p.fest;
    if(!s)return [p.id,false,0,0,0,0];
    return [p.id,s.play,s.look,s.play&&s.combo>now?s.hits:0,
      s.play&&s.frozen>now?s.frozen:0,s.play&&s.shield>now?s.shield:0];
  });
  const key=rows.map(row=>row.join(',')).sort().join('|');
  if(key===peer.fest.key&&now-peer.fest.sent<3000)return;
  for(const row of rows){
    row[4]=Math.max(0,row[4]-now);row[5]=Math.max(0,row[5]-now);
  }
  peer.ws.send(JSON.stringify({type:'styles',rows}));
  peer.fest.key=key;peer.fest.sent=now;
}

function validThrow({dir,power,seq,warp}){
  return Array.isArray(dir)&&dir.length===3&&dir.every(Number.isFinite)&&
    Math.abs(Math.hypot(...dir)-1)<.05&&Number.isFinite(power)&&power>=0&&power<=1&&
    Number.isInteger(seq)&&seq>=0&&seq<=65535&&Number.isInteger(warp)&&warp>=0&&warp<=65535;
}
function hit(s,now){
  s.hits=s.combo>now?s.hits+1:1;
  s.combo=now+COMBO;
  if(s.hits===3){
    s.hits=0;s.combo=0;s.frozen=now+FREEZE;s.shield=s.frozen+SHIELD;
  }
}

export function snowPlay(solid){
  const shots=new Set();
  function cancel(peer){
    for(const shot of shots)if(shot.owner===peer)shots.delete(shot);
  }
  function input(peer,msg,now){
    const s=peer.fest;
    if(!s)return false;
    if(msg?.type==='style'){
      if(typeof msg.play!=='boolean'||!Number.isInteger(msg.look)||msg.look<0||msg.look>10)return false;
      if(!msg.play&&s.play){
        cancel(peer);
        // Leaving the game ends this round even if the player rejoins before
        // the next snapshot. Keep the fire cooldown across quick toggles.
        s.hits=s.combo=s.frozen=s.shield=0;s.seq=null;s.key=null;
      }
      s.play=msg.play;s.look=msg.look;
      return true;
    }
    if(msg?.type!=='throw'||!validThrow(msg))return false;
    // Ignore stale or ineligible actions without closing the existing chat.
    // Neither projectile origin nor damage nor target is accepted from a client.
    if(!s.play||peer.pose?.[10]!==msg.warp||now<s.next||now<s.frozen)return true;
    const delta=(msg.seq-s.seq)&65535;
    if(s.seq!==null&&(!delta||delta>32767))return true;
    s.seq=msg.seq;s.next=now+COOLDOWN;
    shots.add({owner:peer,seq:msg.seq,warp:msg.warp,request:now,elapsed:0,
      ...launch(peer.pose,msg.dir,msg.power)});
    return true;
  }
  function broadcast(active,owner,record,target){
    let plain,full;
    for(const viewer of active.values()){
      if(!canSend(viewer)||!sees(viewer,owner))continue;
      if(target&&sees(viewer,target)){
        full??=JSON.stringify({...record,target:target.id});
        viewer.ws.send(full);
      }else{
        plain??=JSON.stringify(record);
        viewer.ws.send(plain);
      }
    }
  }
  function advance(active,now){
    for(const shot of shots){
      const {owner,seq,p,v}=shot,id=owner.id;
      // Only the newest visible tab may emit actions. Allow a first pose to
      // reach the next normal 10 Hz neighbourhood tick before firing.
      if(active.get(id)!==owner||!owner.last){
        if(shot.start!==undefined||now-shot.request>250)shots.delete(shot);
        continue;
      }
      if(!owner.fest.play||owner.pose[10]!==shot.warp||owner.ws.readyState!==1){
        shots.delete(shot);continue;
      }
      if(shot.start===undefined){
        shot.start=now;
        broadcast(active,owner,{type:'ball',id,seq,p,v});
        continue;
      }
      const candidates=[];
      for(const [key] of owner.last){
        const other=active.get(key);
        if(other?.fest?.play&&other.ws.readyState===1&&other.fest.shield<=now&&
            sees(owner,other)&&sees(other,owner))candidates.push(other);
      }
      // Substep independently of the network tick so a fast projectile cannot
      // jump over a player or a wall in one 40 ms network interval.
      const until=Math.min(FLIGHT,(now-shot.start)/1000);
      while(shot.elapsed<until){
        shot.elapsed=Math.min(until,shot.elapsed+.006);
        const point=at(p,v,shot.elapsed);
        const blocked=solid(point[0],point[1],point[2]-RADIUS);
        const target=!blocked&&candidates.find(x=>touches(point,x.pose));
        if(!blocked&&!target&&shot.elapsed<FLIGHT)continue;
        if(target)hit(target.fest,now);
        broadcast(active,owner,{type:'burst',id,seq,p:point,target:''},target);
        shots.delete(shot);
        break;
      }
    }
  }
  return {input,advance,cancel};
}
