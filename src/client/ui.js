import {editing} from '../player/ground-input.js';
export function setupUI({stage,canvas,schedule,stand,stopSelect,winter,getMode,input,motor,isWalking}){
 const $=id=>document.getElementById(id), hide=(on)=>{
   if(on)stage.dispatchEvent(new Event('hidechat'));
   stage.classList.toggle('clear',on);canvas.focus({preventScroll:true});schedule();
 };
 $('clean').onclick=()=>hide(true);
 $('restore').onclick=()=>hide(false);
 if(!document.fullscreenEnabled)$('fullscreen').hidden=true;
 $('fullscreen').onclick=async()=>{
   try{if(document.fullscreenElement)await document.exitFullscreen();else await stage.requestFullscreen()}catch{}
 };
 document.addEventListener('fullscreenchange',()=>$('fullscreen').setAttribute('aria-pressed',String(!!document.fullscreenElement)));
 let index=matchMedia('(prefers-reduced-motion: reduce)').matches?0:1;
 const states=['停雪','小雪','大雪'];
 function weather(){
   const name=states[index];
   $('amount').textContent=name;
   $('snow').setAttribute('aria-label',name+'，点击切换到'+states[(index+1)%3]);
   $('snow').title=name+' · 点击切换雪量';
   $('snow').style.color=index===2?'#ffdfac':index===0?'#8c9db5':'#f6f7ff';
   winter.setSnow(index);schedule();
 }
 $('snow').onclick=()=>{index=(index+1)%3;weather()};weather();
 window.addEventListener('keydown',e=>{
    if(!e.repeat&&e.code==='KeyH'&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&!e.isComposing&&!editing(e.target)&&!e.defaultPrevented){
      e.preventDefault();hide(!stage.classList.contains('clear'));
    }
 });
 function choose(board){
    motor.select(board);
    $('board').setAttribute('aria-pressed',String(board));
    $('walk').setAttribute('aria-pressed',String(!board));
    canvas.focus({preventScroll:true});schedule();
 }
 // After a quick touch orbit Chromium can suppress the synthetic mouse click,
 // even though a valid tap delivered both pointer events. Commit a short
 // touch on release and consume only that touch's subsequent native click.
 for(const id of ['board','walk','first','third','teleport','overview','plan']){
    const node=$(id);
    let press=null,used=-1;
    node.addEventListener('pointerdown',e=>{
      if(e.pointerType==='touch'){press=[e.pointerId,e.clientX,e.clientY];used=-1;}
    });
    node.addEventListener('pointercancel',()=>{press=null});
    node.addEventListener('pointerup',e=>{
      if(!press||press[0]!==e.pointerId)return;
      const [,x,y]=press;press=null;
      const r=node.getBoundingClientRect();
      if(Math.hypot(e.clientX-x,e.clientY-y)>12||e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)return;
      used=e.pointerId;node.click();
    });
    node.addEventListener('click',e=>{
       if(e.pointerType==='touch'&&e.pointerId===used){e.preventDefault();e.stopImmediatePropagation();used=-1}
    },true);
 }
 $('board').onclick=()=>choose(true);
 $('walk').onclick=()=>choose(false);
 $('teleport').onclick=()=>stand(getMode(),stopSelect.value);
 window.addEventListener('keydown',e=>{
   if(e.defaultPrevented||e.isComposing||e.repeat||e.ctrlKey||e.altKey||e.metaKey||editing(e.target))return;
   if(e.code==='KeyB'&&isWalking()){e.preventDefault();choose(!motor.state.board)}
   if(e.code==='KeyR'){e.preventDefault();choose(false);stand(getMode(),'start')}
   if(e.code==='KeyV'){
     e.preventDefault();stand(isWalking()?(getMode()==='third'?'first':'third'):getMode());
   }
 });
 for(const id of ['walk-map','info'])$(id).addEventListener('toggle',()=>{
   if($(id).open&&innerWidth<800)stage.dispatchEvent(new Event('hidechat'));
 });
 for(const id of ['clean','fullscreen','new-nature','old-nature','snow','map-scale']){
    $(id).addEventListener('click',()=>canvas.focus({preventScroll:true}));
 }
}
