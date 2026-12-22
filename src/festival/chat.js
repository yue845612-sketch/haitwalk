import './credit.js';
import {clean,limit,nickname} from '../shared/messages.js';
import {connectRoom,randomHex} from './room-client.js';
import {editing} from '../player/ground-input.js';
export {createNeighbours} from './neighbours.js';
const $=id=>document.getElementById(id);
const errors={
  slow:'发得有点快，稍等片刻再试。',duplicate:'这条刚刚发过了，换句话聊聊吧。',
  content:'消息为空或超过了 140 字。',taken:'这个昵称已有同学在用，换一个吧。',
  name:'请用 2–12 个汉字、字母或数字，可带 - 和 _。请勿冒用官方身份。',
  renameSlow:'刚改过昵称，请等 5 秒再试。',fallback:'上次的昵称暂不可用，已分配临时昵称。'
};
export function startChat({input,stage,canvas,schedule,neighbours}){
 const button=$('chat-open'),panel=$('chat'),field=$('say'),form=$('compose'),feed=$('bubble-list'),submit=$('send');
 const rename=$('rename'),nameInput=$('nickname'),edit=$('edit-name'),save=$('save-name');
 let mine='',nick='',ready=false,busy=false,composing=false,hideTimer=0,msgTimer=0,unread=0;
 let pending=null;
 const seen=new Set(),echo=$('echo'),badge=$('unread'),status=$('feedback');
 function refresh(){
   submit.disabled=!ready||busy||!clean(field.value);
   edit.disabled=!ready||busy;
   save.disabled=!ready||busy||!nameInput.value.trim();
   field.placeholder=ready?'和大家打个招呼…':'等待连接，可先写下消息…';
 }
 function hint(text){
   clearTimeout(msgTimer);status.textContent=text;
   if(text)msgTimer=setTimeout(()=>status.textContent='',4800);
 }
 function setState(mode,count,name,error,id){
   if(name){nick=name;mine=id;$('my-name').textContent=nick;edit.title='修改昵称 · '+nick}
   const label=mode==='online'?count+' 人在线':error==='full'?'公屏已满':mode==='wait'?'重连中':'暂未连接';
   $('presence').textContent=$('connection').textContent=label;
   button.title='公屏 · '+label+' · Enter';
   $('social').dataset.mode=mode;
   ready=mode==='online';
   const desc=ready?'附近同学可看到你的角色和昵称。公屏消息在本地房间内可见，请勿透露个人信息。':
     error==='full'?'公屏暂满，会自动重试。':mode==='down'?'公屏服务暂不可用，仍可继续漫游。':'正在重新连接，草稿已保留。';
   if($('welcome').textContent!==desc)$('welcome').textContent=desc;
   refresh();
 }
 function fitKeyboard(){
   const v=window.visualViewport;
   if(!v||panel.hidden)return;
   const short=innerHeight<=490;
   const offset=Math.max(0,innerHeight-v.offsetTop-v.height);
   const space=short?v.height-14:v.height+v.offsetTop-button.getBoundingClientRect().bottom-18;
   panel.style.setProperty('--keyboard-offset',5+offset+'px');
   panel.style.setProperty('--keyboard-room',Math.max(110,space)+'px');
 }
 window.visualViewport?.addEventListener('resize',fitKeyboard);
 window.visualViewport?.addEventListener('scroll',fitKeyboard);
 function open(){
   input.clear();stage.classList.remove('clear');stage.classList.add('talking');
   if(innerWidth<860||innerHeight<610){$('walk-map').open=false;$('info').open=false}
   panel.hidden=false;button.setAttribute('aria-expanded','true');unread=0;badge.hidden=echo.hidden=true;
   fitKeyboard();feed.scrollTop=feed.scrollHeight;field.focus({preventScroll:true});room.refresh();
 }
 function close(focus=true){
   if(panel.hidden)return;
   showName(false);panel.hidden=true;stage.classList.remove('talking');
   button.setAttribute('aria-expanded','false');composing=false;
   if(focus)canvas.focus({preventScroll:true});
   schedule();
 }
 function append(p,history=false){
   if(!p||p.kind!=='post'||typeof p.mid!=='string'||p.mid.length>80||seen.has(p.from+'#'+p.mid)||
     typeof p.name!=='string'||p.name.length>22||!clean(p.name)||!clean(p.text)||!Number.isFinite(p.ts))return;
   seen.add(p.from+'#'+p.mid);if(seen.size>240)seen.delete(seen.values().next().value);
   const near=feed.scrollHeight-feed.clientHeight-feed.scrollTop<54;
   const own=p.from===mine,card=document.createElement('article');
   if(own)card.className='mine';
   const who=document.createElement('div');who.className='who';who.textContent=own?'我 · '+p.name:p.name;
   const time=document.createElement('time');time.textContent=new Date(p.ts).toTimeString().slice(0,5);
   who.append(time);const body=document.createElement('p');body.textContent=clean(p.text);body.dir='auto';
   card.append(who,body);feed.append(card);
   while(feed.childElementCount>81)feed.children[1].remove();
   if(own||near||history)feed.scrollTop=feed.scrollHeight;
   if(!history&&panel.hidden&&!own){
      unread++;badge.hidden=false;badge.textContent=unread>99?'99+':String(unread);
      echo.replaceChildren();
      const name=document.createElement('strong');name.textContent=p.name;
      echo.append(name,document.createTextNode(clean(p.text)));echo.hidden=false;
      clearTimeout(hideTimer);hideTimer=setTimeout(()=>echo.hidden=true,5500);
   }
 }

 const room=connectRoom({onSession:neighbours.session,onState:setState,onPosts:(posts,history)=>posts.forEach(p=>append(p,history)),
   onError:code=>hint(errors[code]),isOpen:()=>!panel.hidden});
 function showName(on){
   edit.hidden=form.hidden=on;rename.hidden=!on;composing=false;
   edit.setAttribute('aria-expanded',String(on));
   if(on)nameInput.value=nickname(nick);
   hint('');refresh();
 }
 function focusField(){if(!panel.hidden&&rename.hidden)field.focus({preventScroll:true})}
 edit.onclick=()=>{showName(true);nameInput.focus({preventScroll:true});nameInput.select()};
 $('cancel-name').onclick=()=>{showName(false);focusField()};
 rename.addEventListener('submit',async e=>{
   e.preventDefault();
   if(composing||!ready||busy||rename.hidden)return;
   const value=nickname(nameInput.value);
   if(!value){hint(errors.name);return}
   hint('');busy=true;refresh();
   try{
     if(value===nick||await room.request('rename',{nick:value})){
       showName(false);focusField();
     }else if(!ready)hint('昵称尚未确认，请在重连后核对。');
   }finally{busy=false;refresh()}
 });
 form.addEventListener('submit',async e=>{
   e.preventDefault();
   const before=field.value,text=clean(before);
   if(!text||!ready||busy||composing||form.hidden)return;
   busy=true;refresh();hint('');
   // Keep the nonce until acknowledgement. Retrying after a lost reply must
   // not produce a second copy on everybody else's screen.
   if(pending?.text!==text)pending={text,nonce:randomHex(16)};
   try{
     if(await room.request('say',pending)){
       pending=null;
       if(field.value===before)field.value='';
     }else if(!ready)hint('还没有收到确认，草稿已保留。');
   }finally{busy=false;refresh();if(document.activeElement===submit||document.activeElement===document.body)focusField()}
 });
 field.maxLength=limit;
 for(const el of [field,nameInput]){
   el.addEventListener('input',refresh);
   el.addEventListener('compositionstart',()=>composing=true);
   el.addEventListener('compositionend',()=>composing=false);
   el.addEventListener('blur',()=>composing=false);
 }
 panel.addEventListener('keydown',e=>{
   e.stopPropagation();
   if(e.isComposing||composing||e.keyCode===229)return;
   if(e.key==='Escape'){
     e.preventDefault();
     if(rename.hidden)close();else{showName(false);focusField()}
   }else if(e.key==='Enter'&&e.target.matches('input')){
     e.preventDefault();if(!e.repeat)e.target.form.requestSubmit();
   }
 });
 button.onclick=()=>panel.hidden?open():close();$('chat-close').onclick=()=>close();
 stage.addEventListener('hidechat',()=>close(false));
 canvas.addEventListener('pointerdown',()=>close(false),{capture:true});
 for(const id of ['transfer','travel','modes','skybar','walk-map','info']){
   $(id).addEventListener('pointerdown',()=>close(false),{capture:true});
 }
 window.addEventListener('keydown',e=>{
   if(e.isComposing||composing||e.keyCode===229||e.repeat||e.ctrlKey||e.altKey||e.metaKey)return;
   if(!panel.hidden&&e.code==='Escape'){e.preventDefault();close();return}
   if(editing(e.target)||e.defaultPrevented)return;
   if(e.key==='Enter'&&!e.target.closest?.('button,summary,a')){e.preventDefault();open()}
 });
 refresh();
}
