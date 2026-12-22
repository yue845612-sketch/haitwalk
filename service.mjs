import {createCipheriv,createDecipheriv,createHmac,randomInt,randomBytes} from 'node:crypto';
import {clean,nickname,alias} from './src/shared/messages.js';

const id=/^[0-9a-f]{32}$/;
const errors={slow:429,duplicate:429,renameSlow:429,full:503,expired:401,taken:409};
const mac=(key,label,value)=>createHmac('sha256',key).update(label+'\0'+value).digest('hex');
function seal(key,txt){
  const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);
  const body=Buffer.concat([cipher.update(txt,'utf8'),cipher.final()]);
  return Buffer.concat([iv,cipher.getAuthTag(),body]).toString('base64');
}
function unseal(key,body){
  const v=Buffer.from(body,'base64');
  const dec=createDecipheriv('aes-256-gcm',key,v.subarray(0,12));
  dec.setAuthTag(v.subarray(12,28));
  return Buffer.concat([dec.update(v.subarray(28)),dec.final()]).toString('utf8');
}

// Accept only JSON POSTs. Neither the session token nor the chat text goes in a URL.
// clientIp must be supplied by the platform, never by a browser-provided header.
export async function serveRoom({request,clientIp,secret,run,origins}){
  const origin=request.headers.get('origin');
  const headers={'Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff','Vary':'Origin'};
  const reply=(status,body)=>Response.json(body,{status,headers});
  const fail=(status,error)=>reply(status,{error});
  if(!origins.has(origin))return fail(403,'origin');
  headers['Access-Control-Allow-Origin']=origin;
  if(request.method==='OPTIONS')return new Response(null,{status:204,headers:{...headers,
     'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type','Access-Control-Max-Age':'600'}});
  if(request.method!=='POST')return fail(405,'method');
  if(!secret||!run)return fail(503,'unavailable');
  if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||''))return fail(415,'json');
  if(Number(request.headers.get('content-length'))>2048)return fail(413,'size');
  let data;
  try{
    const bytes=await request.arrayBuffer();
    if(bytes.byteLength>2048)return fail(413,'size');
    data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
  }catch{return fail(400,'json')}
  if(!['join','sync','say','rename','leave'].includes(data?.op)||
    typeof data.key!=='string'||!/^[0-9a-f]{64}$/.test(data.key)||
    typeof data.tab!=='string'||!id.test(data.tab)||
    !Number.isSafeInteger(data.after)||data.after<0)return fail(400,'input');
  const {op,after}=data;
  const arg={op,after,actor:mac(secret,'browser',data.key),tab:mac(secret,'tab',data.key+data.tab),
    net:mac(secret,'network',Math.floor(Date.now()/86400000)+'/'+(clientIp||'shared'))};
  const key=Buffer.from(mac(secret,'text','v2'),'hex');
  if(op==='join'){
    arg.alias=alias(randomInt(10000));
    arg.nick=nickname(data.nick)||null;
  }else if(op==='rename'){
    arg.nick=nickname(data.nick);
    if(!arg.nick)return fail(422,'name');
  }else if(op==='say'){
    const text=clean(data.text);
    if(!text||typeof data.nonce!=='string'||!id.test(data.nonce))return fail(422,'content');
    arg.nonce=data.nonce;
    arg.mark=mac(secret,'same',arg.actor+text);
    arg.body=seal(key,text);
  }
  try{
    const r=await run(arg);
    if(r?.error&&Object.hasOwn(errors,r.error))return fail(errors[r.error],r.error);
    if(!r?.ok)throw Error('unavailable');
    if(op==='leave')return reply(200,{ok:true});
    const posts=[];
    for(const p of r.posts){
      // Key rotation invalidates the brief replay cache, not the room.
      try{
        const text=unseal(key,p.body);
        posts.push({kind:'post',seq:p.seq,mid:String(p.seq),ts:p.ts,from:p.from,name:p.name,text});
      }catch{}
    }
    return reply(200,{ok:true,id:r.id,name:r.name,count:r.count,ack:r.ack,
        fallback:r.fallback,posts,cursor:r.posts.at(-1)?.seq||after});
  }catch{return fail(503,'unavailable')}
}
