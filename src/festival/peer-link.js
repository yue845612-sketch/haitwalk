import {createDecoder} from '../shared/codec.js';
// Independent of the chat transport. A blocked upgrade must not interrupt chat,
// input, or rendering. Credentials go only to the already trusted room host.
export function peerLink({limit,read,ready,receive,status,festival}){
  let identity,ws,retry,ticker,last='',lastSent=0,heard=0,failures=0,joined=false,jump=false;
  function send(){
    if(!joined||ws?.readyState!==1||ws.bufferedAmount>2048)return;
    const now=performance.now(),pose=read();
    const data=JSON.stringify(jump?pose:pose.slice(0,11));
    if(data!==last||now-lastSent>=1900){
      ws.send(data);last=data;lastSent=now;
    }
  }
  function close(){
    clearTimeout(retry);clearInterval(ticker);
    const old=ws;ws=null;joined=false;last='';
    old?.close();receive([]);status('offline');
  }
  function retryLater(){
    close();
    if(identity&&!document.hidden){
      status('retry');
      retry=setTimeout(open,Math.min(25000,900*2**Math.min(5,failures++))+Math.random()*350);
    }
  }
  function open(){
    if(!identity||ws||document.hidden)return;
    status('connecting');
    const {endpoint,key,tab,id}=identity;
    let socket;
    try{
      const url=new URL('/api/nearby',new URL(endpoint,location.href));
      url.protocol=url.protocol==='https:'?'wss:':'ws:';
      ws=socket=new WebSocket(url);
      socket.binaryType='arraybuffer';
    }catch{return retryLater()}
    heard=performance.now();
    ticker=setInterval(()=>{
      if(performance.now()-heard>9000)return retryLater();
      send();
    },100);
    const decode=createDecoder();
    let arrival=null;
    socket.onopen=()=>{
      if(ws===socket)socket.send(JSON.stringify({key,tab,limit,compact:1,placement:1,fest:1,jump:1}));
    };
    socket.onmessage=event=>{
      if(socket!==ws)return;
      const data=decode(event.data);
      if(!data)return retryLater();
      heard=performance.now();
      if(!joined){
        if(data?.type!=='ready'||data.id!==id)return retryLater();
        jump=data.jump===1;
        joined=true;failures=0;status('online');send();ready(id,data.fest===1);return;
      }
      if(data.type==='arrival'){arrival=data;return}
      if(data.type==='styles'||data.type==='ball'||data.type==='burst'){festival(data);return}
      if(data?.type!=='near'||!Array.isArray(data.players)||data.players.length>limit)return retryLater();
      const valid=data.players.filter(p=>Array.isArray(p)&&p.length===(jump?14:13)&&p[0]!==id&&
        (!jump||p[13]>=0&&p[13]<=10)&&
        typeof p[0]==='string'&&p[0].length<=48&&typeof p[1]==='string'&&p[1].length<=22&&p.slice(2).every(Number.isFinite));
      receive(valid,arrival);arrival=null;
    };
    socket.onclose=()=>{if(ws===socket)retryLater()};
  }
  function session(next){
    if(identity&&identity.tab===next?.tab&&identity.id===next.id)return;
    close();identity=next;failures=0;open();
  }
  document.addEventListener('visibilitychange',()=>document.hidden?close():open());
  window.addEventListener('pagehide',close);
  window.addEventListener('pageshow',open);
  function action(data){
    if(!joined||ws?.readyState!==1||ws.bufferedAmount>2048)return false;
    if(data.type==='throw')send();
    ws.send(JSON.stringify(data));return true;
  }
  return {session,send,action};
}
