import * as T from 'three';
import {editing} from '../player/ground-input.js';
import {createFestiveArt} from './festive-art.js';
import {makeGifts} from './gifts.js';
import {aimGuide,touchesAim} from './aim.js';
import {createJump} from './jump.js';
import {createSolid} from '../shared/snow-collision.mjs';
import {at,launch,FLIGHT,COOLDOWN,RADIUS} from '../shared/snow-math.mjs';

const $=id=>document.getElementById(id),clamp=T.MathUtils.clamp;
const vec=([x,n,h])=>new T.Vector3(x,h,-n);
const triple=p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite);
export function createFestival(ctx){
  const {stage,input,canvas,actors,scene,walker,walkView,pose,eye,cinema,schedule,send,isWalking,motor}=ctx;
  const art=createFestiveArt(scene,cinema.dusk);
  const jump=createJump(motor.state,walker);
  const solid=createSolid(ctx.walkData,ctx.trees,ctx.willows);
  const aim=aimGuide(scene,solid,eye);
  const shots=new Map(),arm=new Map(),states=new Map();
  const join=$('join-snow'),info=$('snow-info'),fx=$('fest-fx'),bar=$('s-power'),frost=$('s-frost'),fire=$('s-fire');
  const team=info.querySelector('span'),hits=info.querySelector('.s-hits'),tip=info.querySelector('small');
  const touch=matchMedia('(pointer:coarse)').matches;
  let self='',playing=false,live=false,seq=0,charging=null,next=0,notice=0,needsStyle=false,retryAt=0;
  let wasIce=false,lastReadout='',lastGuide=0,training=null,lastTime=0;
  const practice=$('s-practice');
  const ground=()=>isWalking()&&stage.dataset.state==='ready';
  const frozenAt=t=>playing&&states.get(self)?.ice>t;
  const canAct=()=>ground()&&!stage.classList.contains('clear')&&!stage.classList.contains('talking')&&!document.hidden&&!frozenAt(performance.now());
  function toast(message,time=2450,kind='snow'){
    clearTimeout(notice);fx.hidden=false;fx.textContent=message;fx.dataset.kind=kind;
    notice=setTimeout(()=>fx.hidden=true,time);
  }
  function style(){
    needsStyle=live&&!send({type:'style',play:playing,look:gifts.look});
    retryAt=performance.now()+750;schedule();
  }
  function cancel(){
    charging=null;bar.hidden=true;aim.hide();schedule();
  }
  const gifts=makeGifts({...ctx,art,style,toast,canAct,solid,cancel});
  function takeoff(){
    if(!ground()||document.hidden||stage.classList.contains('talking')||gifts.menu()||frozenAt(performance.now()))return;
    if(jump.start(performance.now())){
      canvas.focus({preventScroll:true});schedule();
    }
  }
  const jumpButton=$('jump');
  jumpButton.addEventListener('pointerdown',e=>{
    if(e.button===0){e.preventDefault();takeoff()}
  });
  jumpButton.addEventListener('click',e=>{if(e.detail===0)takeoff()});
  function opponents(){
    let count=0;
    for(const [id,s] of states)if(id!==self&&s.play&&actors.has(id))count++;
    return count;
  }
  function snowTarget(){
    const {point,hits}=training;
    const a=[point.x,-point.z,point.y+[.4,.69,1.03,1.41][hits]];
    a.practice=true;a.radius=hits===2?.47:.51;
    return a;
  }
  function stopPractice(){
    if(!training)return;
    training=null;cancel();
    for(const [key,b] of shots)if(b.practice)shots.delete(key);
  }
  function train(){
    if(!playing||opponents()||!canAct()||gifts.menu())return;
    if(training&&training.hits<3){stopPractice();return}
    stopPractice();
    const {e,n,h}=walker.state,yaw=eye.rotation.y;
    const u=-Math.sin(yaw),v=Math.cos(yaw);
    let d=0;
    for(let r=.5;r<=7.51;r+=.25){
      const x=e+u*r,y=n+v*r;
      if(solid(x,y,h+1.15))break;
      const z=walker.heightAt(x,y);
      if(Math.abs(z-h)>.32||!walker.canStand(x,y)||solid(x,y,z+.4))continue;
      if(r>=4.5)d=r;
    }
    if(!d){toast('前面空间有点小，朝空地再试试');return}
    const x=e+u*d,y=n+v*d;
    training={point:new T.Vector3(x,walker.heightAt(x,y),-y),heading:yaw+Math.PI,hits:0,at:-10000};
    canvas.focus({preventScroll:true});toast('朝星标投三球，堆出一个雪人',2550);schedule();
  }
  practice.onclick=train;
  function readout(now){
    info.hidden=!playing||gifts.menu();
    fire.hidden=!playing||gifts.menu()||!canAct();
    const me=states.get(self),ice=frozenAt(now);
    frost.hidden=!ice;
    if(ice){
      frost.firstElementChild.textContent='变成雪人啦！';
      frost.lastElementChild.textContent='还有 '+Math.ceil((me.ice-now)/1000)+' 秒解冻';
    }
    if(!playing)return;
    const count=opponents();
    if(training&&(count||Math.hypot(walker.state.e-training.point.x,walker.state.n+training.point.z)>42)){
      stopPractice();if(count)toast('有同学加入，开始雪仗！');
    }
    practice.hidden=count>0;
    const shield=me?.safe>now&&!ice;
    const title=training?'堆雪人 '+training.hits+' / 3':!live?'离线练习':count?'附近参战 '+count+' 人':'单人练习';
    const desc=shield?'解冻保护中':touch?'按住投掷，拖动瞄准': '右键或 Q 蓄力 · 松开投掷';
    const value=title+desc+(me?.hits||0)+ice;
    if(lastReadout===value)return;
    lastReadout=value;team.textContent=title;
    practice.textContent=training?(training.hits===3?'再堆一个':'结束练习'):'堆雪人练习';
    const n=ice?3:me?.hits||0;
    hits.textContent=shield?'✧':'●'.repeat(n)+'○'.repeat(3-n);
    tip.textContent=desc;
  }
  function toggle(){
    if(!ground()||stage.classList.contains('clear')||stage.classList.contains('talking'))return;
    gifts.close();cancel();playing=!playing;
    states.delete(self);
    join.setAttribute('aria-pressed',String(playing));join.querySelector('span').textContent=playing?'退出雪仗':'打雪仗';
    walkView.follow.userData.aiming=playing;
    if(!playing){
      stopPractice();
      for(const [k,b] of shots)if(b.id===self)shots.delete(k);
    }
    canvas.focus({preventScroll:true});style();readout(performance.now());
    toast(playing?'连续被击中 3 次会变雪人，8 秒没被击中就清零':'已退出雪仗 · 可以安心散步了',3200);
  }
  function rivals(){
    if(training)return training.hits<3?[snowTarget()]:[];
    const list=[],now=performance.now();
    for(const [id,a] of actors){
      const s=states.get(id),p=a.pose;
      if(!s?.play||s.safe>now||a.left||!p||a.distance>50)continue;
      list.push([p.e,p.n,p.h,p.yaw,p.speed,p.ride]);
    }
    return list;
  }
  function begin(id,x=0,y=0){
    if(!canAct()||charging||gifts.menu())return;
    if(!playing){toast('按 F 加入雪仗，再按住右键蓄力');return}
    const now=performance.now();if(now<next)return;
    charging={id,x,y,start:now};lastGuide=0;
    canvas.focus({preventScroll:true});schedule();
  }
  const strength=t=>clamp((t-charging.start)/1050,0,1);
  function release(id){
    if(charging?.id!==id)return;
    if(!canAct()||gifts.menu()||!playing){cancel();return}
    const now=performance.now(),power=strength(now),current=pose();
    const dir=aim.direction(current,power,rivals());
    cancel();next=now+COOLDOWN+85;seq=(seq+1)&65535;
    // The local throw animates immediately. Only the server awards a hit.
    const sent=live&&!training&&send({type:'throw',power,dir,seq,warp:current[10]});
    if(live&&!training&&!sent){toast('同步繁忙，稍后再投');return}
    arm.set(self,now);
    shots.set(self+'/'+seq,{...launch(current,dir,power),id:self,start:now,local:!sent,practice:training,elapsed:0});
  }
  function freeze(t){
    const ice=frozenAt(t);
    const dt=clamp((t-lastTime)*.001,0,.12);lastTime=t;
    if(playing&&!ice&&motor.state.speed<.12&&!motor.state.board){
      const dy=eye.rotation.y-motor.state.yaw;
      motor.state.yaw+=Math.atan2(Math.sin(dy),Math.cos(dy))*(1-Math.exp(-dt*14));
    }
    if(ice){
      if(!wasIce){input.clearInput();cancel();gifts.close();fx.hidden=true}
      motor.stop();
    }else if(wasIce){
      const g=walker.state;
      art.burst(new T.Vector3(g.e,g.h+.62,-g.n),'thaw');
      if(playing)toast('解冻啦 · 2 秒保护',1550);
    }
    wasIce=ice;
    return !!ice;
  }
  function reset(){
    jump.reset();stopPractice();cancel();shots.clear();arm.clear();gifts.close();fx.hidden=true;
  }
  function step(t){
    const frozen=freeze(t);
    if(!isWalking()){jump.reset();return false}
    const moving=!frozen&&input.advance(t);
    // Finish a jump even if a chat panel opened or a snowball froze us.
    return jump.advance(t)||moving;
  }
  function connect(id,enabled){
    self=id;live=enabled;states.clear();style();
  }
  function disconnect(){
    live=false;states.clear();arm.clear();shots.clear();needsStyle=false;cancel();
  }
  function event(d){
    if(!live)return;
    const now=performance.now();
    if(d.type==='styles'){
      if(!Array.isArray(d.rows)||d.rows.length>25)return;
      const old=states.get(self);states.clear();
      for(const row of d.rows){
        if(!Array.isArray(row)||row.length!==6)continue;
        const [id,play,look,hits,ice,safe]=row;
        if(typeof id!=='string'||typeof play!=='boolean'||!Number.isInteger(look)||look<0||look>10||
          !Number.isInteger(hits)||hits<0||hits>2||![ice,safe].every(n=>Number.isFinite(n)&&n>=0&&n<=5500))continue;
        states.set(id,{play,look,hits,ice:ice?now+ice:0,safe:safe?now+safe:0});
      }
      const s=states.get(self);
      if(s&&playing&&s.hits>(old?.hits||0))toast('被击中啦 · 积雪 '+s.hits+' / 3',1250);
      if(s&&(s.play!==playing||s.look!==gifts.look))needsStyle=true;
    }else if(typeof d.id==='string'&&Number.isInteger(d.seq)&&triple(d.p)&&ground()){
      const k=d.id+'/'+d.seq;
      if(d.type==='ball'&&triple(d.v)){
        if(d.id===self&&!playing)return;
        let shot=shots.get(k);
        if(!shot){
          shots.set(k,{...d,start:now,elapsed:0});arm.set(d.id,now);
        }else{shot.p=d.p;shot.v=d.v}
      }else if(d.type==='burst'){
        shots.delete(k);art.burst(vec(d.p),'snow');
        if(d.id===self&&d.target&&playing)toast('击中 '+(actors.get(d.target)?.name||'同学')+'！',1200);
      }
    }
    schedule(true);
  }
  function projectiles(t){
    for(const [k,shot] of shots){
      const age=Math.max(0,(t-shot.start)*.001);
      if(age>FLIGHT+.2){shots.delete(k);continue}
      if(shot.stopped)continue;
      const target=shot.practice&&training?.hits<3?snowTarget():null;
      // A small, fixed spatial step prevents a missed wall at low frame rate.
      let q=at(shot.p,shot.v,age);
      while(shot.elapsed<age){
        shot.elapsed=Math.min(age,shot.elapsed+.006);q=at(shot.p,shot.v,shot.elapsed);
        if(solid(q[0],q[1],q[2]-RADIUS)||shot.elapsed>=FLIGHT){
          shot.stopped=true;
          if(shot.local){shots.delete(k);art.burst(vec(q),'snow')}
          break;
        }
        if(target&&touchesAim(q,target)){
          shots.delete(k);shot.stopped=true;
          training.hits++;training.at=t;
          const done=training.hits===3;
          art.burst(vec(q),done?'gold':'snow');
          toast(done?'雪人堆好啦！':'命中 · '+training.hits+' / 3',done?2600:800);
          break;
        }
      }
      if(!shot.stopped)art.ball(k,vec(q));
    }
  }
  function drawPlayer(student,id,t,local){
    const s=states.get(id),play=local?playing:s?.play;
    art.actor(student,id,{
      look:local?gifts.look:s?.look||0,hits:play?s?.hits||0:0,
      frozen:!!play&&s?.ice>t,shield:!!play&&s?.safe>t,
      charge:local&&charging?strength(t):-1,throwAge:arm.has(id)?Math.max(0,(t-arm.get(id))*.001):-1
    });
  }
  function update(t,cam){
    const on=isWalking();
    if(charging&&(!canAct()||gifts.menu()))cancel();
    if(needsStyle&&t>retryAt)style();
    art.begin(t*.001,cam);
    gifts.update(t,on);
    if(on){
      readout(t);projectiles(t);
      if(training)art.practice(training.point,training.heading,training.hits,(t-training.at)*.001);
      for(const [id,born] of arm)if(t-born>600)arm.delete(id);
      if(walkView.hero.model.visible)drawPlayer(walkView.hero,self,t,true);
      for(const [id,a] of actors)if(a.peer.model.visible)drawPlayer(a.peer,id,t,false);
      if(charging&&t>=lastGuide){
        lastGuide=t+32;
        const power=strength(t),path=aim.draw(pose(),power,rivals(),cam);
        bar.hidden=false;bar.firstElementChild.textContent=(path.hit?'瞄准':'蓄力 '+Math.round(power*100)+'%')+'  ·  '+path.distance+' m';
        bar.lastElementChild.style.transform='scaleX('+Math.max(.015,power)+')';
      }
    }else if(playing)toggleOff();
    return art.end()||!!charging||!!shots.size||!!arm.size||!!frozenAt(t);
  }
  function toggleOff(){
    playing=false;walkView.follow.userData.aiming=false;join.setAttribute('aria-pressed','false');
    join.querySelector('span').textContent='打雪仗';states.delete(self);reset();style();
  }
  join.onclick=toggle;
  canvas.addEventListener('contextmenu',e=>{if(ground())e.preventDefault()});
  // While pointer-locked, right mouse button can arrive alongside the left
  // button. Mouse events still include both edges in that case.
  canvas.addEventListener('mousedown',e=>{
    if(e.button===2&&ground()&&!e.ctrlKey){e.preventDefault();begin('right')}
  });
  window.addEventListener('mousemove',e=>{
    if(charging?.id!=='right'||document.pointerLockElement||!(e.buttons&2)||e.buttons&1)return;
    eye.rotation.y-=e.movementX*.0032;
    eye.rotation.x=clamp(eye.rotation.x-e.movementY*.0032,-1.48,1.35);schedule();
  });
  window.addEventListener('mouseup',e=>{if(e.button===2)release('right')});
  fire.addEventListener('contextmenu',e=>e.preventDefault());
  fire.addEventListener('pointerdown',e=>{
    e.preventDefault();begin(e.pointerId,e.clientX,e.clientY);
    if(charging?.id===e.pointerId)fire.setPointerCapture(e.pointerId);
  });
  fire.addEventListener('pointermove',e=>{
    if(e.pointerId!==charging?.id)return;
    eye.rotation.y-=(e.clientX-charging.x)*.006;
    eye.rotation.x=clamp(eye.rotation.x-(e.clientY-charging.y)*.004,-1.48,1.35);
    charging.x=e.clientX;charging.y=e.clientY;schedule();
  });
  fire.addEventListener('pointerup',e=>release(e.pointerId));
  for(const key of ['lostpointercapture','pointercancel'])fire.addEventListener(key,e=>{if(e.pointerId===charging?.id)cancel()});
  window.addEventListener('keydown',e=>{
    // The existing ground controls also handle Esc and prevent its default.
    if(e.code==='Escape'&&!editing(e.target)&&!e.isComposing){cancel();gifts.close(true);return}
    if(e.defaultPrevented||e.repeat||e.altKey||e.metaKey||e.ctrlKey||editing(e.target)||e.isComposing||!ground()||stage.classList.contains('talking'))return;
    if(e.code==='KeyG'){e.preventDefault();gifts.toggle()}
    if(e.code==='KeyF'){e.preventDefault();toggle()}
    if(e.code==='KeyT'&&playing){e.preventDefault();train()}
    if(e.code==='KeyE'){e.preventDefault();gifts.unwrap()}
    if(e.code==='Space'&&!e.target.closest?.('button,summary,a')){e.preventDefault();takeoff()}
    if(e.code==='KeyQ'&&playing){e.preventDefault();begin('key-q')}
    if(['KeyH','KeyV'].includes(e.code)||(e.code==='Enter'&&!e.target.closest?.('button,summary,a'))){cancel();gifts.close()}
  });
  window.addEventListener('keyup',e=>{if(e.code==='KeyQ')release('key-q')});
  window.addEventListener('blur',cancel);
  document.addEventListener('visibilitychange',cancel);
  document.addEventListener('pointerlockchange',()=>{if(!document.pointerLockElement)cancel()});
  stage.addEventListener('hidechat',cancel);
  $('chat-open').addEventListener('click',()=>{cancel();gifts.close()});
  return {event,connect,disconnect,step,update,reset,participating:id=>states.get(id)?.play===true,
    ...(__QA__?{gifts,shots,states,solid,inspect:()=>({self,playing,live,seq,training:training?.hits,charging:!!charging,ice:!!frozenAt(performance.now())})}:null)};
}
