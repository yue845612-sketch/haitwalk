import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createCampus} from '../server.mjs';
import {randomBytes} from 'node:crypto';

test('standalone chat behind loopback proxy, cross-origin preflight, real event stream and sanitization',{timeout:16000},async()=>{
  const origin='https://campus.example',ctl=await createCampus({chatOnly:true,origins:origin,proxy:true});
  const ctrl=new AbortController();
  try{
    ctl.server.listen(0,'127.0.0.1');await once(ctl.server,'listening');
    const base='http://127.0.0.1:'+ctl.server.address().port;
    const ctx=()=>({key:randomBytes(32).toString('hex'),tab:randomBytes(16).toString('hex'),after:0});
    const a=ctx(),b=ctx();
    const api=(payload,headers={},extra={})=>fetch(base+'/api/room',{method:'POST',
      headers:{origin,'content-type':'application/json','x-real-ip':'192.0.2.9',...headers},
      body:JSON.stringify(payload),...extra});
    assert.equal((await fetch(base+'/')).status,404);
    assert.equal((await fetch(base+'/healthz')).status,200);
    assert.equal((await fetch(base+'/cloud-functions/api/room.js')).status,404);
    const pre=await api({}, {},{method:'OPTIONS',body:undefined});
    assert.equal(pre.status,204);assert.equal(pre.headers.get('access-control-allow-origin'),origin);
    assert.equal((await api({...a,op:'join'},{origin:'https://other.invalid'})).status,403);
    assert.equal((await api({...a,op:'join'},{origin:base})).status,403);
    assert.equal((await api({text:'a'.repeat(2048)})).status,413);
    const first=await (await api({...a,op:'join'})).json();assert.equal(first.live,true);
    const live=await api({...a,op:'sync'},{accept:'text/event-stream'},{signal:ctrl.signal});
    assert.match(live.headers.get('content-type'),/^text\/event-stream/);
    const reader=live.body.pipeThrough(new TextDecoderStream()).getReader();
    let rest='';
    async function next(){
      while(!rest.includes('\n\n')){
        const {done,value}=await reader.read();assert(!done);rest+=value;
      }
      const end=rest.indexOf('\n\n'),s=rest.slice(0,end);
      rest=rest.slice(end+2);
      for(const value of [a.key,b.key,a.tab,b.tab,'192.0.2.9','"net"','"actor"','"body"'])assert(!s.includes(value));
      return JSON.parse(s.slice(6));
    }
    assert.deepEqual(await next(),{kind:'start',count:1,posts:[]});
    await api({...b,op:'join',nick:'银杏叶'});
    assert.deepEqual(await next(),{kind:'count',count:2});
    const out=await (await api({...b,op:'say',text:'图书馆见',nonce:'b'.repeat(32)})).json();
    const event=await next();
    assert.equal(event.post.seq,out.ack);assert.equal(event.post.text,'图书馆见');assert.equal(event.post.name,'银杏叶');
    await api({...b,op:'leave'});assert.deepEqual(await next(),{kind:'count',count:1});
  }finally{ctrl.abort();await ctl.close()}
});
