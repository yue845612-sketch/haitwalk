import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomBytes} from 'node:crypto';
import {WebSocket} from 'ws';
import {createCampus} from '../server.mjs';
import {createDecoder} from '../src/shared/codec.js';

const auth=()=>({key:randomBytes(32).toString('hex'),tab:randomBytes(16).toString('hex')});
const pose=(e,n=0,h=0,warp=0)=>[e,n,h,1.2,5,.75,-.63,.08,.9,.3,warp];
const send=(ws,msg)=>ws.send(JSON.stringify(msg));
function waitFor(ws,match){
  if(ws.view&&match(ws.view))return Promise.resolve(ws.view);
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{ws.off('view',onView);reject(Error('missing nearby snapshot'))},4000);
    function onView(view){
      if(match(view)){
        clearTimeout(timer);ws.off('view',onView);resolve(view);
      }
    }
    ws.on('view',onView);
  });
}

test('nearby players on a loopback WebSocket behind the TLS proxy',{timeout:45000},async t=>{
  const origin='https://campus.test';
  const ctl=await createCampus({chatOnly:true,origins:origin,proxy:true});
  t.after(()=>ctl.close());
  ctl.server.listen(0,'127.0.0.1');
  await once(ctl.server,'listening');
  const base='http://127.0.0.1:'+ctl.server.address().port;
  const path=base.replace('http:','ws:')+'/api/nearby';
  const api=async(user,op='join',nick)=>{
    const response=await fetch(base+'/api/room',{method:'POST',headers:{origin,'content-type':'application/json',
      'x-real-ip':user.ip??'192.0.2.1'},body:JSON.stringify({key:user.key,tab:user.tab,after:0,op,nick})});
    const result=await response.json();
    assert(result.ok,op+' failed '+result.error);
    return result;
  };
  async function open(user,limit=24){
    const ws=new WebSocket(path,{origin,headers:{'x-real-ip':user.ip??'192.0.2.1'}});
    const decode=createDecoder();
    ws.binaryType='arraybuffer';
    ws.on('message',(buffer,binary)=>{
      const reply=decode(binary?buffer:buffer.toString());
      if(reply.type==='near'){ws.view=reply.players;ws.emit('view',reply.players)}
    });
    await once(ws,'open');
    send(ws,{...user,limit});
    return ws;
  }
  async function login(user,expected,limit){
    const ws=await open(user,limit);
    const hello=JSON.parse((await once(ws,'message'))[0].toString());
    assert.deepEqual(hello,{type:'ready',id:expected.id,name:expected.name,...(user.jump===1?{jump:1}:{})});
    return ws;
  }
  const a=auth(),b=auth(),b2={...auth(),key:b.key};
  const alice=await api(a,'join','星光同学'),bob=await api(b,'join','滑板同学');
  await t.test('upgrade origin, exact path, credential and tab binding',async()=>{
    for(const [url,source,status] of [[path,base,403],[path,'https://other.invalid',403],[path+'?v=1',origin,404]]){
      const ws=new WebSocket(url,{origin:source});
      const [error]=await new Promise(resolve=>ws.once('error',e=>resolve([e])));
      assert.match(error.message,new RegExp(String(status)));
    }
    for(const user of [auth(),{key:a.key,tab:b.tab},b2]){
      const ws=await open(user);
      assert.equal((await once(ws,'close'))[0],4001);
    }
    const badLimit=await open(a,1000);
    assert.equal((await once(badLimit,'close'))[0],4001);
  });
  await t.test('bounds, rate, payload and replacement do not revoke the chat session',async()=>{
    const first=await login(a,alice),closed=once(first,'close');
    const second=await login(a,alice);
    assert.equal((await closed)[0],4002);
    send(second,[0,0,0,'0',1,0,0,0,0,0,0]);
    assert.equal((await once(second,'close'))[0],1008);
    const oversized=await login(a,alice);
    oversized.send('x'.repeat(513));
    assert.equal((await once(oversized,'close'))[0],1009);
    const busy=await login(a,alice);
    for(let i=0;i<40;i++)send(busy,pose(i));
    assert.equal((await once(busy,'close'))[0],1008);
    assert.equal((await api(a,'sync')).id,alice.id);
  });
  await t.test('jump handshake gates height bounds, old and new clients share the same foot height',async()=>{
    const mobile={...a,jump:1,compact:1};
    for(const [user,frame] of [[a,[...pose(0),0]],[mobile,pose(0)],[mobile,[...pose(0),-.001]],[mobile,[...pose(0),10.001]]]){
      const invalid=await login(user,alice);
      send(invalid,frame);
      assert.equal((await once(invalid,'close'))[0],1008);
    }
    const x=await login(mobile,alice),old=await login({...b,compact:1},bob);
    const up=pose(2,3,.9,7),down=pose(2,3,.5,7);
    send(x,[...up,.4]);send(old,pose(1));
    assert.deepEqual(await waitFor(x,v=>v.length===1),[[bob.id,bob.name,...pose(1),0]]);
    assert.deepEqual(await waitFor(old,v=>v.length===1),[[alice.id,alice.name,...up]]);
    const y=await login({...b,jump:1},bob);
    send(y,[...pose(1),0]);
    assert.deepEqual(await waitFor(y,v=>v.length===1),[[alice.id,alice.name,...up,.4]]);
    send(x,[...down,0]);
    assert.deepEqual(await waitFor(y,v=>v[0]?.[13]===0),[[alice.id,alice.name,...down,0]]);
    x.close();y.close();
  });
  await t.test('distance, pose, teleport, authoritative nickname, multiple tabs, leave',async()=>{
    const x=await login({...a,id:bob.id,name:'冒名'},alice),y=await login(b,bob);
    send(x,pose(-100.25,-.25));
    send(y,pose(-.25,-.25,.1));
    await waitFor(x,view=>!view.length);
    send(y,pose(-.25,-.25));
    assert.deepEqual(await waitFor(x,v=>v.length===1),[[bob.id,bob.name,...pose(-.25,-.25)]]);
    assert.deepEqual(await waitFor(y,v=>v.length===1),[[alice.id,alice.name,...pose(-100.25,-.25)]]);
    send(y,pose(320,80,1,1));
    await waitFor(x,v=>!v.length);
    await waitFor(y,v=>!v.length);
    send(y,pose(-98,0,1,2));
    await waitFor(x,v=>v[0]?.at(-1)===2);
    const same=await api(b2);
    assert.equal(same.id,bob.id);
    const z=await login(b2,same);
    send(z,pose(-102));
    assert.deepEqual(await waitFor(x,v=>v[0]?.[2]===-102),[[bob.id,bob.name,...pose(-102)]]);
    assert.deepEqual(await waitFor(z,v=>v.length===1),[[alice.id,alice.name,...pose(-100.25,-.25)]]);
    const renamed=await api(b,'rename','夜行者');
    await waitFor(x,v=>v[0]?.[1]===renamed.name);
    const end=once(z,'close');
    await api(b2,'leave');
    assert.equal((await end)[0],4001);
    assert.deepEqual(await waitFor(x,v=>v[0]?.[2]===-98),[[bob.id,renamed.name,...pose(-98,0,1,2)]]);
    await api(b,'leave');
    await waitFor(x,v=>!v.length);
    await api(a,'leave');
    const stale=await open(a);
    assert.equal((await once(stale,'close'))[0],4001);
  });
  await t.test('crowded handset and desktop receive only their nearest 10 or 24 peers',async()=>{
    const phone=auth(),pc=auth(),mobile=await login(phone,await api(phone),10),desktop=await login(pc,await api(pc),24);
    const others=await Promise.all(Array.from({length:26},async(_,i)=>{
      const u={...auth(),ip:'192.0.2.'+(i+2)};
      return login(u,await api(u));
    }));
    for(const [i,s] of others.entries())send(s,pose(26-i));
    send(mobile,pose(-1));send(desktop,pose(-1));
    for(const [viewer,limit] of [[desktop,24],[mobile,10]]){
      const players=await waitFor(viewer,v=>v.length===limit&&v[1][2]===1);
      assert.deepEqual(players.map(p=>p[2]),[-1,...Array.from({length:limit-1},(_,i)=>i+1)]);
      assert.equal(new Set(players.map(p=>p[0])).size,limit);
    }
    others.at(-1).close();
    await waitFor(mobile,v=>v.length===10&&v[1][2]===2&&v[9][2]===10);
  });
});
