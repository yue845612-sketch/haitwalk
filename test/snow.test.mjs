import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomBytes} from 'node:crypto';
import {WebSocket} from 'ws';
import {createCampus} from '../server.mjs';
import {createDecoder} from '../src/shared/codec.js';
import {launch,at,touches,GRAVITY} from '../src/shared/snow-math.mjs';
import {festivalState,snowPlay,syncStyles} from '../snow-play.mjs';
import {solid} from '../snow-world.mjs';

const pose=(e,n=0,warp=0)=>[e,n,.05,0,0,0,0,0,0,0,warp];
const shot=(seq,extra={})=>({type:'throw',seq,dir:[1,0,0],power:1,warp:0,...extra});
const style=(play,look=0)=>({type:'style',play,look});
const records=(peer,type)=>peer.messages.filter(m=>m.type===type);
function party(solid=(e,n,h)=>h<=0){
  const game=snowPlay(solid),active=new Map();
  function add(id,e,n=0){
    const messages=[],p={id,pose:pose(e,n),fest:festivalState(),messages,last:[],
      ws:{readyState:1,bufferedAmount:0,send:line=>messages.push(JSON.parse(line))}};
    active.set(id,p);
    for(const v of active.values())v.last=[...active.values()].filter(a=>a!==v)
      .map(a=>[a.id,a.id,...a.pose]);
    return p;
  }
  const a=add('thrower',0),b=add('target',4);
  function fire(seq,now=0,extra={}){
    assert.equal(game.input(a,shot(seq,extra),now),true);
    game.advance(active,now);
    game.advance(active,now+500);
  }
  return {a,b,add,game,active,fire};
}

test('metre arc, normalized speed, board height and player capsule',()=>{
  const pos=pose(0);pos[5]=1;
  const {p,v}=launch(pos,[0,1.01,0],1);
  assert(v[0]===0&&Math.abs(v[1]-26)<1e-10&&v[2]===0);
  assert.equal(p[2],.05+1.39+.075);
  assert.equal(at(p,v,.5)[2],p[2]-GRAVITY/8);
  assert(touches(at(p,v,.2),pose(0,5.2)));
  assert(!touches(at(p,v,.2),pose(.54,5.2)));
  assert(!touches([0,0,2.1],pos));
});

test('throws are opt-in, stateful, rate-limited, warp-bound and cannot claim points or a target',()=>{
  const {a,b,game,fire}=party();
  fire(1);
  assert.equal(records(a,'ball').length,0);
  game.input(a,style(true,10),0);
  fire(65535,0,{p:[123,456,789],target:b.id,id:b.id});
  assert.deepEqual(records(a,'ball')[0],{type:'ball',id:a.id,seq:65535,...launch(a.pose,[1,0,0],1)});
  assert.equal(records(a,'burst')[0].target,'');
  assert.equal(b.fest.hits,0);
  game.input(b,style(true),0);
  fire(0,525);
  fire(65535,1100);
  fire(0,1700,{warp:3});
  assert.equal(records(a,'ball').length,1);
  fire(0,2200);
  assert.equal(records(a,'burst')[1].target,b.id);
  assert.equal(b.fest.hits,1);
  for(const invalid of [null,{type:'hit'},shot(3,{power:2}),shot(-1),shot(4,{dir:[0,0,0]}),
      shot(4,{dir:[null,0,1]}),style(1),style(true,11),style(false,-1)]){
    assert.equal(game.input(a,invalid,3000),false);
  }
  assert.equal(a.fest.look,10);
});

test('solid cover blocks the arc before a person, even on a delayed tick',()=>{
  const {a,b,game,fire}=party((e,n,h)=>e>=2&&e<=2.19);
  game.input(a,style(true),0);game.input(b,style(true),0);
  fire(1);
  const hit=records(b,'burst')[0];
  assert(hit.p[0]>=2&&hit.p[0]<2.19);
  assert.equal(hit.target,'');assert.equal(b.fest.hits,0);
});

test('the sample tree blocks a throw while the spawn is open',()=>{
  assert.equal(solid(0,-18,1.2),false);
  assert.equal(solid(0,-18,0),true);
  assert.equal(solid(0,0,1.2),true);
  assert.equal(solid(0,0,12),false);
  const {p,v}=launch(pose(0,-8),[0,1,0],1);
  for(let i=0;i<60;i++){
    const [e,n,h]=at(p,v,i/120);
    if(solid(e,n,h)){
      assert(h>0&&n<0&&n>-3.5);
      return;
    }
  }
  assert.fail('Expected a mid-air collision with the tree');
});

test('only mutual, visible participants can be hit; a spectator cannot learn unseen IDs',()=>{
  const {a,b,game,add,fire,active}=party();
  const c=add('spectator',-2),d=add('distant',110);
  c.last=c.last.filter(row=>row[0]===a.id);
  d.last=[];
  game.input(a,style(true),0);game.input(b,style(true),0);
  fire(1);
  assert.equal(records(c,'burst')[0].target,'');
  assert.equal(records(a,'burst')[0].target,b.id);
  assert.equal(d.messages.length,0);
  syncStyles(c,active,600);
  assert.deepEqual(records(c,'styles')[0].rows.map(row=>row[0]),[c.id,a.id]);
  b.last=[];
  fire(2,1000);
  assert.equal(records(a,'burst')[1].target,'');
  assert.equal(b.fest.hits,1);
});

test('three hits, timed freeze, protection, recovery and combo expiry',()=>{
  const {a,b,active,fire,game}=party();
  game.input(a,style(true),0);game.input(b,style(true,4),0);
  fire(1);fire(2,750);fire(3,1500);
  syncStyles(b,active,2000);syncStyles(b,active,2010);
  assert.equal(records(b,'styles').length,1);
  assert.deepEqual(records(b,'styles')[0].rows[0],[b.id,true,4,0,3000,5000]);
  game.input(b,shot(1,{dir:[-1,0,0]}),2100);game.advance(active,2100);
  assert.equal(records(b,'ball').filter(x=>x.id===b.id).length,0);
  fire(4,2500);fire(5,5100);
  assert.equal(records(a,'burst').at(-1).target,'');
  syncStyles(b,active,5600);
  assert.deepEqual(records(b,'styles').at(-1).rows[0],[b.id,true,4,0,0,1400]);
  fire(6,7100);assert.equal(b.fest.hits,1);
  fire(7,16000);assert.equal(b.fest.hits,1);
  syncStyles(b,active,25000);
  assert.deepEqual(records(b,'styles').at(-1).rows[0],[b.id,true,4,0,0,0]);
});

test('leaving, opting out or changing warp cancels a pending impact',()=>{
  for(const action of ['opt-out','warp','leave','target-opt-out']){
    const {a,b,game,active}=party();
    game.input(a,style(true),0);game.input(b,style(true),0);
    game.input(a,shot(1),0);game.advance(active,1);
    if(action==='opt-out')game.input(a,style(false),2);
    if(action==='warp')a.pose[10]++;
    if(action==='leave')active.delete(a.id);
    if(action==='target-opt-out')game.input(b,style(false),2);
    game.advance(active,500);
    assert.equal(b.fest.hits,0);
  }
});

test('leave and rejoin clears snowman state and stale counters but not the fire cooldown',()=>{
  const {a,b,active,game,fire}=party();
  game.input(a,style(true),0);game.input(b,style(true,3),0);
  fire(1,0);fire(2,700);fire(3,1400);
  assert(b.fest.frozen>1900);
  game.input(b,style(false,3),1910);
  game.input(b,style(true,3),1920);
  syncStyles(b,active,1930);
  assert.deepEqual(records(b,'styles')[0].rows[0],[b.id,true,3,0,0,0]);
  game.input(b,shot(1,{dir:[-1,0,0]}),1940);game.advance(active,1940);
  game.input(b,style(false),1950);game.input(b,style(true),1960);
  game.input(b,shot(1),1970);game.advance(active,1970);
  assert.equal(records(b,'ball').filter(x=>x.id===b.id).length,1);
  game.input(b,shot(1),2700);game.advance(active,2700);
  assert.equal(records(b,'ball').filter(x=>x.id===b.id).length,2);
});

test('loopback chat login, compact pose stream, negotiated festival frames and unchanged V3', {timeout:45000},async t=>{
  const ctl=await createCampus({chatOnly:true});
  t.after(()=>ctl.close());
  ctl.server.listen(0,'127.0.0.1');
  await once(ctl.server,'listening');
  const base='http://127.0.0.1:'+ctl.server.address().port;
  async function connect(x,fest=1,auth={key:randomBytes(32).toString('hex'),tab:randomBytes(16).toString('hex')}){
    const reply=await fetch(base+'/api/room',{method:'POST',headers:{origin:base,'content-type':'application/json'},
      body:JSON.stringify({...auth,op:'join',after:0})});
    const result=await reply.json();
    assert(result.ok);
    const ws=new WebSocket(base.replace('http:','ws:')+'/api/nearby',{origin:base});
    const history=[],decode=createDecoder(),send=f=>ws.send(JSON.stringify(f));
    ws.on('message',(msg,binary)=>{
      const frame=binary?decode(msg.buffer.slice(msg.byteOffset,msg.byteOffset+msg.byteLength)):JSON.parse(String(msg));
      history.push(frame);ws.emit('frame',frame);
    });
    function wait(predicate){
      const previous=history.find(predicate);
      if(previous)return Promise.resolve(previous);
      return new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>{ws.off('frame',check);reject(Error('Missing frame: '+String(predicate)))},4000);
        function check(frame){if(predicate(frame)){clearTimeout(timer);ws.off('frame',check);resolve(frame)}}
        ws.on('frame',check);
      });
    }
    await once(ws,'open');
    send({...auth,limit:10,compact:1,fest});
    const ready=await wait(f=>f.type==='ready');
    assert.equal(ready.fest,fest||undefined);
    assert.equal(ready.id,result.id);
    if(fest)send(style(true,4));
    send(pose(x,900));
    return {id:ready.id,send,history,wait,ws,auth};
  }
  const a=await connect(900),b=await connect(904),legacy=await connect(907,0);
  await a.wait(f=>f.type==='styles'&&f.rows.length===3&&f.rows.some(r=>r[0]===b.id&&r[2]===4));
  await b.wait(f=>f.type==='near'&&f.players.length===2);
  await legacy.wait(f=>f.type==='near'&&f.players.length===2);
  a.send(shot(17));
  const burst=await b.wait(f=>f.type==='burst'&&f.seq===17);
  assert.equal(burst.target,b.id);
  assert.equal(burst.id,a.id);
  await a.wait(f=>f.type==='styles'&&f.rows.some(r=>r[0]===b.id&&r[3]===1));
  b.send(style(false,7));b.send(pose(905,900));
  await a.wait(f=>f.type==='styles'&&f.rows.some(r=>r[0]===b.id&&!r[1]&&r[2]===7));
  await a.wait(f=>f.type==='near'&&f.players.some(r=>r[0]===b.id&&r[2]===905));
  assert(legacy.history.every(f=>['ready','near'].includes(f.type)));
  const closed=once(a.ws,'close');
  a.send({type:'hit',target:b.id});
  assert.equal((await closed)[0],1008);
  // Simulate returning from a suspended tab. A coalesced batch of rapid
  // throw requests must not lock out subsequent poses or duplicate the hit.
  const fresh=await connect(900,1,a.auth);
  assert.equal(fresh.id,a.id);
  b.send(style(true,8));
  await fresh.wait(f=>f.type==='styles'&&f.rows.some(r=>r[0]===b.id&&r[1]&&r[2]===8));
  for(let i=0;i<48;i++){
    if(i%4===0)fresh.send(pose(900+i/100,900));
    fresh.send(shot(i));
  }
  fresh.send(pose(900.75,900));
  await b.wait(f=>f.type==='near'&&f.players.some(r=>r[0]===a.id&&r[2]===900.75));
  await fresh.wait(f=>f.type==='burst'&&f.target===b.id);
  assert.equal(fresh.history.filter(f=>f.type==='ball').length,1);
  assert.equal(fresh.ws.readyState,WebSocket.OPEN);
  const background=once(fresh.ws,'close');
  fresh.ws.close();
  await background;
  const again=await connect(900,1,a.auth);
  const first=await again.wait(f=>f.type==='styles');
  assert.deepEqual(first.rows[0],[a.id,true,4,0,0,0]);
  assert(legacy.history.every(f=>['ready','near'].includes(f.type)));
});
