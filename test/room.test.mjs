import {test,before,beforeEach,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {serveRoom} from '../service.mjs';

const db=new PGlite(), origin='https://campus.test', origins=new Set([origin]);
const clientIp='192.0.2.20', secret='local-test-only';
const run=async arg=>(await db.query('select public.hait_room($1::jsonb) as reply',[JSON.stringify(arg)])).rows[0].reply;
before(async()=>{
  await db.exec('create role anon; create role authenticated; create role service_role bypassrls');
  await db.exec(await readFile(new URL('../room.sql',import.meta.url),'utf8'));
  await db.exec('set role service_role');
});
beforeEach(async()=>db.exec('delete from hw_posts; delete from hw_players'));
after(async()=>db.close());

const a={key:'a'.repeat(64),tab:'1'.repeat(32)}, b={...a,key:'b'.repeat(64)}, page={...a,tab:'2'.repeat(32)};
const say=(text,n)=>({text,nonce:n.toString(16).padStart(32,'0')});
async function call(user,op,extra={},status=200,headers={}){
  const request=new Request(origin+'/api/room',{method:'POST',headers:{origin,'content-type':'application/json',...headers},
    body:JSON.stringify({...user,op,after:0,...extra})});
  const r=await serveRoom({request,clientIp,secret,origins,run});
  assert.match(r.headers.get('cache-control'),/no-store/);
  const data=await r.json();
  assert.equal(r.status,status,op+' '+JSON.stringify(data));
  if(status===200)assert.equal(data.ok,true);
  return data;
}

test('anonymous and authenticated clients have no table or RPC access',async()=>{
  for(const role of ['anon','authenticated']){
    await db.exec('reset role; set role '+role);
    try{
      for(const table of ['hw_players','hw_tabs','hw_posts','hw_gate'])
        await assert.rejects(db.query('select * from '+table),{code:'42501'});
      await assert.rejects(run({op:'sync'}),{code:'42501'});
    }finally{await db.exec('reset role; set role service_role')}
  }
});

test('two browsers exchange ordered posts, without leaking credentials or storing plaintext',async()=>{
  const me=await call(a,'join',{nick:'初雪'});
  assert.equal((await call(b,'join',{nick:'小青松'})).count,2);
  const payload=say('  你好\n校园🌙  ',1);
  const first=await call(a,'say',{...payload,name:'冒名',from:'spoof',ts:1});
  const view=await call(b,'sync');
  assert.equal(view.posts.length,1);
  const [p]=view.posts;
  assert.equal(p.from,me.id); assert.equal(p.name,'初雪'); assert.ok(p.ts>1);
  assert.equal(p.text,'你好 校园🌙'); assert.equal(first.ack,view.cursor);
  assert.deepEqual(Object.keys(p).sort(),['from','kind','mid','name','seq','text','ts']);
  const stored=JSON.stringify((await db.query('select * from hw_players join hw_tabs using(actor) join hw_posts on author=uid')).rows);
  assert.ok(!stored.includes(p.text));
  for(const value of [a.key,b.key,a.tab,clientIp,secret]){
    assert.ok(!stored.includes(value)); assert.ok(!JSON.stringify(view).includes(value));
  }
  const reply=await call(b,'say',say('晚安',2));
  const follow=await call(a,'sync',{after:view.cursor});
  assert.deepEqual(follow.posts.map(x=>x.text),['晚安']); assert.equal(follow.cursor,reply.ack);
});

test('nickname conflict, tab counts, leave and reconnect with missed posts',async()=>{
  const me=await call(a,'join',{nick:'Snow'});
  const same=await call(page,'join',{nick:'改不了'});
  assert.equal(same.count,1); assert.equal(same.name,me.name); assert.equal(same.id,me.id);
  const other=await call(b,'join',{nick:'snow'});
  assert.ok(other.fallback); assert.notEqual(other.name.toLowerCase(),'snow');
  assert.equal((await call(b,'rename',{nick:'ＳＮＯＷ'},409)).error,'taken');
  await call(a,'rename',{nick:'冬日'});
  assert.equal((await call(page,'sync')).name,'冬日');
  assert.equal((await call(page,'rename',{nick:'小鹿'},429)).error,'renameSlow');
  await call(a,'leave');
  assert.equal((await call(b,'sync')).count,2);
  await call(a,'sync',{},401);
  await call(page,'leave');
  assert.equal((await call(b,'sync')).count,1);
  await call(b,'say',say('等你',3));
  const back=await call(a,'join');
  assert.equal(back.id,me.id); assert.equal(back.name,'冬日'); assert.equal(back.posts[0].text,'等你');
  await db.exec("update hw_tabs set seen=now()-interval '43 seconds'");
  await call(a,'sync',{},401);
  assert.deepEqual((await call(b,'join')).posts,[]);
});

test('idempotent retries, duplicate protection, burst quota shared across tabs and reconnects',async()=>{
  await call(a,'join'); await call(page,'join'); await call(b,'join');
  const msg=say('同一条',1);
  const [first,retry]=await Promise.all([call(a,'say',msg),call(page,'say',msg)]);
  assert.equal(first.ack,retry.ack); assert.equal((await call(b,'sync')).posts.length,1);
  assert.equal((await call(a,'say',say(msg.text,2),429)).error,'duplicate');
  for(let n=2;n<=4;n++)await call(page,'say',say('第'+n,n));
  await call(page,'leave'); await call(a,'leave'); await call(a,'join');
  assert.equal((await call(a,'say',say('第五',5),429)).error,'slow');
  await call(b,'say',say('另一人',1));
});

test('initial 20, replay 120, ten-minute expiry and empty-room cleanup',async()=>{
  await call(a,'join'); await call(b,'join');
  const seed=await call(a,'say',say('记录',1));
  // Age a batch of fixtures rather than sleeping or bypassing the next real send.
  await db.exec(`insert into hw_posts(author,nick,body,mark,nonce,net,sent)
    select author,nick,body,mark,'fixture-'||i,net,now()-interval '30 seconds'
    from hw_posts cross join generate_series(1,120) i`);
  const final=await call(a,'say',say('最新',2));
  assert.equal((await call(b,'sync')).posts.length,20);
  const history=await call(b,'sync',{after:seed.ack});
  assert.equal(history.posts.length,120); assert.equal(history.posts.at(-1).seq,final.ack);
  assert.ok(history.posts.every((p,i)=>p.seq===final.ack-119+i));
  assert.equal((await db.query('select count(*)::int as n from hw_posts')).rows[0].n,120);
  await db.exec("update hw_posts set sent=now()-interval '11 minutes'");
  assert.deepEqual((await call(b,'sync')).posts,[]);
  await call(a,'say',say('散场',3)); await call(a,'leave'); await call(b,'leave');
  assert.deepEqual((await call(a,'join')).posts,[]);
});

test('disallowed origins, invalid sessions, oversized and unsafe input',async()=>{
  await call(a,'join',{},403,{origin:'https://elsewhere.test'});
  await call(a,'join',{},415,{'content-type':'text/plain'});
  await call(a,'join',{nick:'x'.repeat(2050)},413);
  for(const patch of [{op:'unknown'},{key:'bad'},{tab:''},{after:-1}])await call(a,'join',patch,400);
  await call(a,'join');
  await call(page,'say',say('未加入',1),401);
  for(const nick of ['管_理员','ＡＤＭＩＮ','我','<b>','x'.repeat(13)])await call(a,'rename',{nick},422);
  for(const text of ['\u200b\t','字'.repeat(141),'\ud800',{}])await call(a,'say',say(text,1),422);
  await call(a,'say',{text:'缺少序号'},422);
  assert.deepEqual((await call(a,'sync')).posts,[]);
});
