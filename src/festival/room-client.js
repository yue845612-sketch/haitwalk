import {nickname} from '../shared/messages.js';

export const randomHex=n=>Array.from(crypto.getRandomValues(new Uint8Array(n)),v=>v.toString(16).padStart(2,'0')).join('');
const prefs={
  get(k){try{return localStorage.getItem('hait.2.'+k)}catch{return null}},
  put(k,v){try{localStorage.setItem('hait.2.'+k,v)}catch{}}
};
// A short-lived anonymous credential shared by tabs. No session identifiers in URLs.
function browserKey(){
  try{
    const stored=JSON.parse(prefs.get('visitor'));
    if(stored?.expires>Date.now()&&/^[0-9a-f]{64}$/.test(stored.key))return stored.key;
  }catch{}
  const key=randomHex(32);
  prefs.put('visitor',JSON.stringify({key,expires:Date.now()+7200000}));
  return key;
}

export function connectRoom({onState,onPosts,onError,isOpen,onSession}){
  const endpoint=document.querySelector('meta[name=campus-chat]').content;
  const key=browserKey();
  let tab=randomHex(16),after=0,count=0,joined=false,history=true;
  let timer,hiddenSince=0,epoch=0,attempt=0,asleep=false,queue=Promise.resolve(),polling=false;
  let live=null,streaming=false,nextStream=0,me,displayName;
  const body=(op,extra)=>JSON.stringify({op,key,tab,after,...extra});
  const post=(payload,opts={})=>fetch(endpoint,{method:'POST',body:payload,cache:'no-store',
     credentials:'omit',redirect:'error',headers:{'Content-Type':'application/json'},...opts});
  function schedule(ms){
    clearTimeout(timer);
    if(!asleep)timer=setTimeout(refresh,ms);
  }
  function pace(){
    // Idle visitors only need a coarse heartbeat. Avoid paying for continuous
    // server-side connections, particularly when a phone is put away.
    if(document.hidden)return 18000;
    if(streaming)return 16000;
    if(!isOpen())return count>1?7000:13000;
    return count>1?1450:3500;
  }
  function stopStream(){
    live?.abort();live=null;streaming=false;
  }
  async function listen(){
    if(live||Date.now()<nextStream||!window.ReadableStream||asleep)return;
    const ctrl=new AbortController();
    live=ctrl;
    let deadline=setTimeout(()=>ctrl.abort(),10500);
    try{
      const response=await post(body('sync'),{signal:ctrl.signal,
        headers:{'Content-Type':'application/json','Accept':'text/event-stream'}});
      if(!response.ok||!response.headers.get('content-type')?.startsWith('text/event-stream')){
        ctrl.abort();return;
      }
      const reader=response.body.getReader(),decoder=new TextDecoder();
      let pending='';
      while(live===ctrl){
        const {value,done}=await reader.read();
        if(done||live!==ctrl)break;
        pending+=decoder.decode(value,{stream:true});
        if(pending.length>262144)break;
        let split;
        while((split=pending.indexOf('\n\n'))!==-1){
          const line=pending.slice(0,split);pending=pending.slice(split+2);
          if(!line.startsWith('data: '))continue;
          const msg=JSON.parse(line.slice(6));
          clearTimeout(deadline);deadline=setTimeout(()=>ctrl.abort(),32000);
          if(msg.kind==='start'){
            streaming=true;onPosts(msg.posts,false);schedule(pace());
          }
          if(msg.kind==='post')onPosts([msg.post],false);
          if(Number.isInteger(msg.count)&&joined){
            count=msg.count;onState('online',count,displayName,'',me);
          }
        }
      }
    }catch{
      // The normal cursor request below recovers gaps on blocked/buffered streams.
    }finally{
      clearTimeout(deadline);
      if(live===ctrl){
        stopStream();nextStream=Date.now()+20000;schedule(250);
      }
    }
  }
  function disconnect(error){
    onSession(null);
    stopStream();joined=false;
    onState(error==='unavailable'?'down':'wait',0,'',error);
    schedule(Math.min(30000,1700*2**Math.min(5,attempt++))+Math.random()*750);
  }
  async function exchange(op,extra,version){
    if(version!==epoch||asleep)return false;
    if(op==='sync'&&!joined)op='join';
    if(op==='join')extra={nick:nickname(prefs.get('name'))};
    clearTimeout(timer);
    const ctrl=new AbortController();
    const timeout=setTimeout(()=>ctrl.abort(),9500);
    let res,r;
    try{
      res=await post(body(op,extra),{signal:ctrl.signal});
      r=await res.json();
    }catch{
      if(version===epoch)disconnect('network');
      return false;
    }finally{clearTimeout(timeout)}
    if(version!==epoch)return false;
    if(!res.ok||!r?.ok){
      if(['name','taken','duplicate','renameSlow','slow','content'].includes(r?.error)&&op!=='join'){
        onError(r.error);schedule(pace());
      }else if(r?.error==='expired'){
        // A single-host restart can also reset the server's sequence. Replay
        // from the fresh room. Previously rendered posts are de-duplicated.
        onSession(null);stopStream();joined=false;after=0;onState('wait');schedule(50);
      }else disconnect(r?.error||'network');
      return false;
    }
    if(!r.id||!r.name||!Number.isInteger(r.count)||!Array.isArray(r.posts)||
       !Number.isSafeInteger(r.cursor)||(op==='say'&&!r.ack)){
      disconnect('unavailable');return false;
    }
    if(op==='join'&&me&&r.id!==me&&after){
      // A restarted relay has a fresh sequence and new player identities.
      onSession(null);after=0;me=null;history=true;schedule(0);return false;
    }
    if(r.cursor<after){disconnect('network');return false}
    attempt=0;joined=true;count=r.count;
    me=r.id;displayName=r.name;
    if(nickname(r.name))prefs.put('name',r.name);
    onState('online',count,r.name,'',r.id);
    onSession({endpoint,key,tab,id:me});
    if(r.fallback)onError('fallback');
    onPosts(r.posts,history);
    history=false;after=r.cursor;
    if(r.live)listen();
    schedule(pace());
    return true;
  }
  // One in-flight request per page. This keeps the message cursor, renames
  // and foreground/background state in the same order as the responses.
  function request(op,extra={}){
    const version=epoch;
    const task=queue.then(()=>exchange(op,extra,version));
    queue=task.catch(()=>{if(version===epoch)disconnect('network');return false});
    return queue;
  }
  function refresh(){
    if(asleep||polling)return;
    if(document.hidden&&hiddenSince&&Date.now()-hiddenSince>=60000){sleep();return}
    polling=true;
    const version=epoch;
    request('sync').finally(()=>{if(version===epoch)polling=false});
  }
  function sleep(){
    if(asleep)return;
    onSession(null);
    clearTimeout(timer);stopStream();
    asleep=true;epoch++;polling=false;
    const last=body('leave');
    post(last,{keepalive:true}).catch(()=>{});
    joined=false;onState('wait');
  }
  function wake(){
    if(asleep){asleep=false;tab=randomHex(16);queue=Promise.resolve()}
    refresh();
  }
  window.addEventListener('pagehide',sleep);
  window.addEventListener('pageshow',e=>{if(e.persisted)wake()});
  window.addEventListener('online',()=>{if(!document.hidden)wake()});
  window.addEventListener('offline',()=>{if(!asleep)disconnect('network')});
  document.addEventListener('visibilitychange',()=>{
    hiddenSince=document.hidden?Date.now():0;
    if(document.hidden)schedule(18000);else wake();
  });
  if(document.hidden)hiddenSince=Date.now();
  refresh();
  return {request,refresh};
}
