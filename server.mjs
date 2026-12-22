// Local preview with an in-memory room and a loopback-only HTTP listener.
import http from 'node:http';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {isIP} from 'node:net';
import {readFileSync, createReadStream, lstatSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {PGlite} from '@electric-sql/pglite';
import {serveRoom} from './service.mjs';
import {createProximity} from './proximity.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
// Only serve these build outputs. Sources, dotfiles and environment stay private.
function siteFiles() {
  const files = new Map();
  for(const [url,type] of [['/index.html','text/html'],['/assets/player.js','text/javascript']]){
    const file=path.join(here,'dist',url);
    if(!lstatSync(file).isFile())throw Error('请先运行 npm run build');
    files.set(url,{file,type:type+'; charset=utf-8',cache:'no-store'});
  }
  files.set('/',files.get('/index.html'));
  return files;
}

function fail(res,status,error) {
  if (res.destroyed) return;
  if (res.headersSent) return res.destroy();
  res.writeHead(status, {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Connection':'close'});
  res.end(JSON.stringify({error}));
}

export async function createCampus({chatOnly=false, origins='', realtime=true, proxy=false}={}) {
  const trusted = new Set(origins.split(',').map(s=>s.trim()).filter(Boolean));
  for (const s of trusted) {
    const u = new URL(s);
    if (u.protocol!=='https:' || u.origin!==s) throw Error('CAMPUS_CHAT_ORIGINS 请填写 HTTPS 来源，不含路径。');
  }
  const files = chatOnly ? new Map() : siteFiles();
  const secret = randomBytes(32).toString('hex');
  const sql = readFileSync(path.join(here,'room.sql'),'utf8');
  const db = new PGlite();
  try {
    await db.exec('create role anon; create role authenticated; create role service_role bypassrls;');
    await db.exec(sql);
    await db.exec('set role service_role');
  } catch (e) {
    await db.close().catch(()=>{});
    throw e;
  }
  const nearby=createProximity(secret);
  const run = async arg => {
    const result=(await db.query('select public.hait_room($1::jsonb) as reply',[JSON.stringify(arg)])).rows[0].reply;
    nearby.session(arg,result);
    return result;
  };
  // Dedicated host only. Each stream starts with an authenticated sync.
  // Never forward the entire RPC response, credentials or private session data.
  const streams=new Map();
  const quotas=new Map();
  let active=0,lastCount=0,lastPost=0;
  function admit(ip){
    const now=Date.now();
    if(!quotas.has(ip)&&quotas.size>=4096)return false;
    const q=quotas.get(ip)??{left:120,at:now};
    q.left=Math.min(120,q.left+Math.max(0,now-q.at)*0.035);
    q.at=now;quotas.set(ip,q);
    if(q.left<1)return false;
    q.left--;return true;
  }
  function push(peer,event){
    const r=peer.res;
    if(r.destroyed||r.writableEnded)return;
    if(r.writableLength>65536){r.destroy();return}
    r.write('data: '+JSON.stringify(event)+'\n\n');
  }
  function broadcast(event){for(const peer of streams.values())push(peer,event)}
  function attach(res,headers,tab,snapshot){
    const peer={res,alive:Date.now()};
    streams.get(tab)?.res.end();
    streams.set(tab,peer);
    res.once('close',()=>{if(streams.get(tab)===peer)streams.delete(tab)});
    res.writeHead(200,{...headers,'content-type':'text/event-stream; charset=utf-8',
      'cache-control':'no-store, no-transform','x-accel-buffering':'no'});
    push(peer,{kind:'start',count:snapshot.count,posts:snapshot.posts});
  }
  const pulse=setInterval(()=>{
    for(const [ip,q] of quotas)if(Date.now()-q.at>60000)quotas.delete(ip);
    for(const peer of streams.values()){
      if(Date.now()-peer.alive>44000)peer.res.end();
      else push(peer,{kind:'pulse'});
    }
  },12000);
  pulse.unref();

  // HTTP chat and WebSocket upgrades trust exactly the same host and source.
  function access(req){
    const port = server.address()?.port, host = req.headers.host;
    const local = [`http://127.0.0.1:${port}`,`http://localhost:${port}`];
    const base = local.includes('http://'+host) ? 'http://'+host : 'https://'+host;
    const allowed = new Set([...local,...trusted]);
    const relay=req.headers['x-real-ip'];
    // Opt in only with a loopback TLS proxy that overwrites the header.
    const clientIp=proxy&&req.socket.remoteAddress==='127.0.0.1'&&isIP(relay)?relay:req.socket.remoteAddress;
    return {base:allowed.has(base)?base:null,origins:proxy?trusted:allowed,clientIp};
  }
  async function handle(req,res) {
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    const {base,origins,clientIp}=access(req);
    if (!base) return fail(res,403,'host');
    const url = req.url.split('?')[0], method = req.method;
    if(chatOnly&&url==='/healthz'&&['GET','HEAD'].includes(method)){
      res.writeHead(200,{'Cache-Control':'no-store','Content-Type':'text/plain; charset=utf-8'});
      return res.end(method==='GET'?'ok\n':undefined);
    }
    if (url==='/api/room') {
      if (method!=='POST' && method!=='OPTIONS') return fail(res,405,'method');
      if (Number(req.headers['content-length'])>2048) return fail(res,413,'size');
      if(method==='POST'&&!admit(clientIp))return fail(res,429,'slow');
      const chunks = [];
      let bytes = 0;
      for await (const chunk of req.iterator({destroyOnReturn:false})) {
        bytes += chunk.length;
        if (bytes>2048) return fail(res,413,'size');
        chunks.push(chunk);
      }
      const request = new Request(base+url, {method, headers:req.headers,
        body:method==='POST' ? Buffer.concat(chunks) : undefined});
      let op,tab,nowOnline;
      const execute=async arg=>{
        op=arg.op;tab=arg.tab;
        const r=await run(arg);nowOnline=r.count;return r;
      };
      if(active>=80)return fail(res,503,'unavailable');
      active++;
      let result;
      try{result=await serveRoom({request,clientIp,secret,run:execute,origins})}
      finally{active--}
      const headers=Object.fromEntries(result.headers);
      if(!realtime||!result.ok||result.status===204){
        res.writeHead(result.status,headers);
        return res.end(Buffer.from(await result.arrayBuffer()));
      }
      const data=await result.json();
      if(Number.isInteger(nowOnline)&&nowOnline!==lastCount){
        lastCount=nowOnline;broadcast({kind:'count',count:nowOnline});
      }
      if(op==='leave'){
        streams.get(tab)?.res.end();
      }else{
        if(streams.has(tab))streams.get(tab).alive=Date.now();
        if(op==='sync'&&req.headers.accept==='text/event-stream'&&!res.destroyed){
          return attach(res,headers,tab,data);
        }
        if(op==='say'&&data.ack>lastPost){
          lastPost=data.ack;
          const post=data.posts.find(p=>p.seq===data.ack);
          if(post)broadcast({kind:'post',post});
        }
        data.live=true;
      }
      res.writeHead(200,headers);
      return res.end(JSON.stringify(data));
    }
    const entry = files.get(url);
    if (!entry || (method!=='GET' && method!=='HEAD')) return fail(res,404,'path');
    const stat = lstatSync(entry.file);
    if (!stat.isFile()) return fail(res,404,'path');
    res.writeHead(200,{'Content-Type':entry.type,'Content-Length':stat.size,'Cache-Control':entry.cache});
    if (method==='HEAD') return res.end();
    const stream = createReadStream(entry.file);
    res.on('close',()=>stream.destroy());
    stream.on('error',()=>res.destroy()).pipe(res);
  }
  const pending = new Set();
  const server = http.createServer({requestTimeout:15000,headersTimeout:12000},(req,res)=>{
    const job = handle(req,res).catch(()=>fail(res,500,'internal'));
    pending.add(job);
    job.finally(()=>pending.delete(job));
  });
  server.on('upgrade',(req,socket,head)=>nearby.upgrade(req,socket,head,access(req)));
  let closing;
  const close = () => closing ??= (async()=>{
    clearInterval(pulse);
    nearby.close();
    for(const peer of streams.values())peer.res.end();
    if (server.listening) {
      const stopped = new Promise(done=>server.close(done));
      server.closeAllConnections();
      await stopped;
    }
    await Promise.allSettled(pending);
    await db.close();
  })();
  return {server,close,db};
}

async function main() {
  const chatOnly = process.argv.includes('--chat-only');
  // Use the same origin between preview launches so the local wardrobe survives.
  const port = Number(process.env.CAMPUS_PORT ?? (chatOnly?41793:41792));
  if (!Number.isInteger(port) || port<0 || port>65535) throw Error('CAMPUS_PORT 端口无效。');
  const {server,close} = await createCampus({chatOnly,origins:process.env.CAMPUS_CHAT_ORIGINS,
    proxy:chatOnly&&process.env.CAMPUS_TRUST_PROXY==='1',realtime:process.env.CAMPUS_PUSH!=='0'});
  try {
    server.listen(port,'127.0.0.1');
    await once(server,'listening');
  } catch (e) {
    await close();
    throw e;
  }
  process.once('SIGINT',close);
  process.once('SIGTERM',close);
  const url = 'http://127.0.0.1:'+server.address().port+'/';
  console.log(chatOnly ? '公屏和附近玩家接口已就绪 '+url+'api/room、/api/nearby' : '雪落河工 · 程序演示 · 仅限非商业使用\nF 参加雪仗，右键蓄力投掷，T 堆雪人。G 查看线索，靠近后 E 拆礼盒。\n'+url);
  console.log('仅监听本机。关闭此窗口后，临时公屏数据会清空。');
}
if (process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  main().catch(e=>{console.error('公屏启动失败',e.message); process.exitCode=1});
}
