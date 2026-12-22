import {createHmac} from 'node:crypto';
import {WebSocket,WebSocketServer} from 'ws';
import {encodeNear} from './src/shared/codec.js';
import {snowPlay,festivalState,syncStyles} from './snow-play.mjs';
import {solid} from './snow-world.mjs';

const radius=100, cell=v=>Math.floor(v/radius);
const unit=v=>v>=0 && v<=1;
function validPose(a,jump){
  if(!Array.isArray(a)||a.length!==(jump?12:11)||!a.every(Number.isFinite))return false;
  if(jump&&(a[11]<0||a[11]>10))return false;
  const [e,n,h,yaw,speed,ride,turn,braking,push,pedal,warp]=a;
  return Math.abs(e)<=1200&&Math.abs(n)<=1200&&Math.abs(h)<=100&&Math.abs(yaw)<=1e5&&
    speed>=0&&speed<=14&&unit(ride)&&Math.abs(turn)<=1&&unit(braking)&&unit(push)&&unit(pedal)&&
    Number.isInteger(warp)&&warp>=0&&warp<=65535;
}

// Cache both shapes once per pose or name change. Stable row identity lets
// idle viewers skip snapshots, even when old and new clients share a room.
function refreshRows(peer){
  const row=[peer.id,peer.lease.name,...peer.pose];
  peer.row=peer.jump?row.slice(0,13):row;
  peer.airRow=peer.jump?row:[...row,0];
}

// One grid per tick. Never send the campus roster for the browser to filter.
function index(peers){
  const cells=new Map();
  for(const p of peers){
    const key=cell(p.pose[0])+','+cell(p.pose[1]);
    if(!cells.has(key))cells.set(key,[]);
    cells.get(key).push(p);
  }
  return cells;
}
function snapshot(cells,viewer){
  const [e,n,h]=viewer.pose,x=cell(e),y=cell(n),found=[];
  for(let i=x-1;i<=x+1;i++)for(let j=y-1;j<=y+1;j++){
    const bucket=cells.get(i+','+j);
    if(!bucket)continue;
    for(const p of bucket){
      if(p.id===viewer.id)continue;
      const [a,b,c]=p.pose,d2=(e-a)**2+(n-b)**2+(h-c)**2;
      if(d2<=radius*radius)found.push({d2,peer:p});
    }
  }
  // A stable ID tie-break prevents the visible set changing at crowded spawns.
  found.sort((a,b)=>a.d2-b.d2||(a.peer.id<b.peer.id?-1:1));
  return found.slice(0,viewer.limit).map(hit=>viewer.jump?hit.peer.airRow:hit.peer.row);
}

export function createProximity(secret){
  const sockets=new WebSocketServer({noServer:true,perMessageDeflate:false,maxPayload:512,
    maxFragments:16,maxBufferedChunks:64,closeTimeout:1500});
  const leases=new Map(),peers=new Set(),gates=new Map();
  const active=new Map(),snow=snowPlay(solid);
  let arrivalOrder=0;
  function retire(peer,code){
    if(!peers.delete(peer))return;
    if(active.get(peer.id)===peer)active.delete(peer.id);
    if(peer.fest)snow.cancel(peer);
    if(peer.lease?.peer===peer)peer.lease.peer=null;
    if(code)peer.ws.close(code);
  }
  // Mirror successful room logins only. room.sql expires tabs after 42s and
  // coalesces writes for 8s. This conservative lease cannot be kept alive by
  // motion packets. The ordinary room heartbeat refreshes it every ~16s.
  function expire(tab,lease){
    if(lease?.peer)retire(lease.peer,4001);
    leases.delete(tab);
  }
  function session({op,tab},result){
    let lease=leases.get(tab);
    if(op==='leave'||result?.error==='expired')return expire(tab,lease);
    if(!result?.ok)return;
    const {id,name}=result;
    if(lease?.id!==id){
      expire(tab,lease);
      lease={id,name};leases.set(tab,lease);
    }
    lease.until=Date.now()+34000;
    if(op==='rename'||lease.name!==name){
      for(const current of leases.values())if(current.id===id){
        current.name=name;
        const p=current.peer;
        if(p?.pose)refreshRows(p);
      }
    }
  }
  function accept(ws){
    const start=Date.now(),peer={ws,credit:24,seen:start,poseAt:start};
    peers.add(peer);
    ws.on('error',()=>ws.terminate());
    ws.on('close',()=>retire(peer));
    ws.on('message',(buf,binary)=>{
      if(ws.readyState!==WebSocket.OPEN||!peers.has(peer))return;
      const now=Date.now();
      if(binary)return retire(peer,1003);
      let frame;
      try{frame=JSON.parse(buf.toString())}catch{return retire(peer,1007)}
      if(peer.lease&&now>=peer.lease.until)return retire(peer,4001);
      // Preserve the original position budget. Extra action packets (even
      // those ignored by the throw cooldown) must not consume motion tokens.
      // Tolerate a burst on a delayed transport, still bound sustained floods.
      if(peer.fest&&!Array.isArray(frame)){
        peer.actionCredit=Math.min(96,peer.actionCredit+(now-peer.actionAt)*.024)-1;
        peer.actionAt=now;
        if(peer.actionCredit<0)return retire(peer,1008);
      }else{
        peer.credit=Math.min(24,peer.credit+(now-peer.poseAt)*.016)-1;
        peer.poseAt=now;
        if(peer.credit<0)return retire(peer,1008);
      }
      if(!peer.lease){
        const {key,tab,limit}=frame??{};
        if(typeof key!=='string'||!/^[a-f0-9]{64}$/.test(key)||
           typeof tab!=='string'||!/^[a-f0-9]{32}$/.test(tab)||
           (limit!==10&&limit!==24))return retire(peer,4001);
        // Same domain-separated tab HMAC as service.mjs. No bearer data in a
        // URL, public snapshot or database of coordinates.
        const hash=createHmac('sha256',secret).update('tab\0'+key+tab).digest('hex');
        const lease=leases.get(hash);
        if(!lease||now>=lease.until)return retire(peer,4001);
        if(lease.peer)retire(lease.peer,4002);
        lease.peer=peer;
        peer.lease=lease;peer.id=lease.id;peer.limit=limit;peer.compact=frame.compact===1;
        peer.placement=frame.placement===1;
        peer.jump=frame.jump===1;
        if(frame.fest===1){
          peer.fest=festivalState();peer.actionCredit=96;peer.actionAt=now;
        }
        ws.send(JSON.stringify({type:'ready',id:lease.id,name:lease.name,fest:peer.fest?1:undefined,jump:peer.jump?1:undefined}));
      }else if(!Array.isArray(frame)){
        if(!snow.input(peer,frame,now))return retire(peer,1008);
      }else{
        if(!validPose(frame,peer.jump))return retire(peer,1008);
        if(!peer.pose||peer.pose[10]!==frame[10]){
          if(peer.fest&&peer.pose)snow.cancel(peer);
          peer.order=++arrivalOrder;peer.arriving=peer.placement;
        }
        if(!peer.pose||frame.some((n,i)=>n!==peer.pose[i])){
          peer.pose=frame;
          refreshRows(peer);
        }
      }
      peer.seen=now;
    });
  }
  function upgrade(req,socket,head,{base,origins,clientIp}){
    const refuse=status=>socket.end('HTTP/1.1 '+status+'\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
    if(!base||!origins.has(req.headers.origin))return refuse('403 Forbidden');
    if(req.url!=='/api/nearby')return refuse('404 Not Found');
    // The room caps active tabs at 240. Bound unauthenticated handshakes too,
    // and keep their budget separate from chat and SSE requests.
    const now=Date.now(),gate=gates.get(clientIp)??{credit:48,seen:now};
    if(sockets.clients.size>=256||(!gates.has(clientIp)&&gates.size>=4096))return refuse('503 Service Unavailable');
    gate.credit=Math.min(48,gate.credit+(now-gate.seen)*.006);
    if(gate.credit<1)return refuse('429 Too Many Requests');
    gate.credit--;gate.seen=now;gates.set(clientIp,gate);
    sockets.handleUpgrade(req,socket,head,accept);
  }
  const timer=setInterval(()=>{
    const now=Date.now();
    active.clear();
    for(const [tab,lease] of leases)if(now>=lease.until)expire(tab,lease);
    for(const [ip,g] of gates)if(now-g.seen>60000)gates.delete(ip);
    for(const p of peers){
      if(p.ws.readyState!==WebSocket.OPEN)continue;
      if(now-p.seen>(p.lease?8000:4000)||p.ws.bufferedAmount>65536){p.ws.terminate();continue}
      // One visible body per browser. Latest connected tab owns it until it
      // goes away; all sessions exclude their other tabs from their own view.
      if(p.pose)active.set(p.id,p);
    }
    if(!active.size)return;
    const cells=index(active.values());
    for(const p of peers){
      if(!p.pose||p.ws.readyState!==WebSocket.OPEN||p.ws.bufferedAmount>8192)continue;
      const rows=snapshot(cells,p);
      // Pair an arrival with the next ordered snapshot, even when it is empty.
      // Only the later visitor yields a crowded spot. No additional locations
      // beyond the ordinary capped neighbourhood are disclosed.
      if(p.arriving){
        p.arriving=false;
        const slot=rows.filter(([id,,e,n,h])=>active.get(id).order<p.order&&
          Math.hypot(p.pose[0]-e,p.pose[1]-n,p.pose[2]-h)<.70).length;
        p.ws.send(JSON.stringify({type:'arrival',warp:p.pose[10],slot}));
      }else if(p.last?.length===rows.length&&now-p.sent<3000&&rows.every((row,i)=>row===p.last[i])){
        if(p.fest)syncStyles(p,active,now);
        continue;
      }
      p.ws.send(p.compact?encodeNear(rows,p.last,p.jump):JSON.stringify({type:'near',players:rows}));
      p.last=rows;p.sent=now;
      if(p.fest)syncStyles(p,active,now);
    }
  },100);
  timer.unref();
  const physics=setInterval(()=>snow.advance(active,Date.now()),40);
  physics.unref();
  function close(){
    clearInterval(timer);
    clearInterval(physics);
    for(const ws of sockets.clients)ws.terminate();
    sockets.close();peers.clear();gates.clear();leases.clear();
  }
  return {upgrade,session,close};
}
