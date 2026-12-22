import * as T from 'three';
import {LOOKS} from './festive-art.js';
import {key,dayOf,daily,parseProgress,collect} from './gift-calendar.js';
const $=id=>document.getElementById(id);
function sweater(i){
  const [c,d,a,b]=LOOKS[i].colors;
  return '<svg viewBox="0 0 58 46" aria-hidden="true"><path fill="'+d+'" d="m21 6-10 4L1 27l8 5 7-9-1 20h28l-1-20 7 9 8-5-10-17-10-4Z"/><path fill="'+c+'" d="M21 5 12 9 4 24l7 5 6-10v20h24V19l6 10 7-5-8-15-9-4Z"/><path fill="'+b+'" d="m33 9 7 18-6 3-6-20Z"/><path fill="'+a+'" d="M19 4q10-4 20 0l-1 7q-9 6-18 0Z"/><path fill="#fff3d3" d="m18 33 4 3 4-3 4 3 4-3 4 3 3-3v3l-3 3-4-3-4 3-4-3-4 3-4-3Z"/><use href="#ice-star" x="20" y="17" width="13" height="13" color="#fff3cc"/></svg>';
}
export function makeGifts({stage,walker,walkView,eye,canvas,input,art,style,toast,schedule,canAct,solid,cancel}){
  let data,points,near,tracked=-1,closet=false,lastCheck=0,temporary=false,rangeUpdate=0;
  const book=$('gift-book'),guide=$('g-guide'),open=$('g-open'),g=walker.state;
  const menu=()=>!book.hidden;
  function load(){
    const day=dayOf();
    let raw;
    try{raw=localStorage.getItem(key)}catch{temporary=true}
    if(temporary&&data)raw=JSON.stringify(data);
    data=parseProgress(raw,day);
    if(points?.day!==day){
      tracked=-1;near=null;
      points=daily(day).map(p=>({...p,position:new T.Vector3(p.e,walker.heightAt(p.e,p.n),-p.n)}));
      points.day=day;
    }
    if(data.gifts[tracked])tracked=-1;
    render();
  }
  function save(){
    try{localStorage.setItem(key,JSON.stringify(data))}catch{temporary=true}
    render();style();
  }
  function close(focus=false){
    if(!menu())return;
    book.hidden=true;$('hunt').setAttribute('aria-expanded','false');
    if(focus)canvas.focus({preventScroll:true});
    schedule();
  }
  function toggle(){
    if(menu()){close(true);return}
    if(!canAct())return;
    stage.dispatchEvent(new Event('hidechat'));$('walk-map').open=false;
    input.clear();cancel();load();book.hidden=false;$('hunt').setAttribute('aria-expanded','true');
    book.scrollTop=0;$('g-close').focus({preventScroll:true});schedule();
  }
  function render(){
    const total=data.gifts.filter(Boolean).length,n=points.length;
    $('g-count').textContent=total+'/'+n;
    if(!menu()&&points)$('hunt').title='今日已找到 '+total+' / '+n+' 份礼物 · G';
    $('gift-progress').textContent=closet?'已收藏 '+(data.owns.length-1)+' / 10 套冬装':total===n?'今日礼物已集齐':'今日已找到 '+total+' / '+n+' 份礼物';
    const d=new Date(data.day*86400000);
    $('gift-day').textContent=(d.getUTCMonth()+1)+' 月 '+d.getUTCDate()+' 日  ·  河工';
    $('g-clues').setAttribute('aria-pressed',String(!closet));$('g-closet').setAttribute('aria-pressed',String(closet));
    const list=$('g-list'),looks=$('g-looks');
    list.hidden=closet;looks.hidden=!closet;
    $('g-foot').textContent=temporary?'浏览器未开放存储，进度仅保留到关闭页面。':closet?'点选已解锁的冬装试穿 · 仅保存在此浏览器':'每人可领 5 份 · 北京时间零点更新藏点';
    if(!closet){
      list.replaceChildren(...points.map(({name,hint,slot})=>{
        const item=document.createElement('button'),done=data.gifts[slot];
        item.disabled=!!done;item.dataset.zone=slot;
        item.setAttribute('aria-pressed',String(tracked===slot));
        item.innerHTML='<svg><use href="#gift-ico"/></svg><span><strong></strong><small></small></span><b></b>';
        item.querySelector('strong').textContent=name;
        item.querySelector('small').textContent=done?'已拆开 · '+LOOKS[done].name:hint;
        item.querySelector('b').textContent=done?'已找到':tracked===slot?'取消':'追踪 ↗';
        item.onclick=()=>{tracked=tracked===slot?-1:slot;close(true);rangeUpdate=0;schedule()};
        return item;
      }));
    }else{
      looks.replaceChildren(...[1,2,3,4,5,6,7,8,9,10,0].map(i=>{
        const btn=document.createElement('button');
        btn.disabled=!data.owns.includes(i);btn.dataset.look=i;btn.setAttribute('aria-pressed',String(data.look===i));
        btn.innerHTML=sweater(i)+'<span></span>';
        btn.querySelector('span').textContent=(btn.disabled?'◇ ':data.look===i?'✓ ':'')+LOOKS[i].name;
        btn.title=btn.disabled?'继续寻宝解锁':i?'试穿 '+LOOKS[i].name+' · '+LOOKS[i].pin:'恢复初始配色';
        btn.onclick=()=>{data.look=i;save();close(true);toast('已换上 · '+LOOKS[i].name)};
        return btn;
      }));
    }
  }
  function available(p){
    if(!p||data.gifts[p.slot]||Math.abs(g.h-p.position.y)>.82||Math.hypot(p.e-g.e,p.n-g.n)>2.55)return false;
    for(let j=1;j<12;j++)if(solid(g.e+(p.e-g.e)*j/12,g.n+(p.n-g.n)*j/12,g.h+1.04))return false;
    return true;
  }
  function unwrap(){
    if(menu()||!canAct())return;
    if(dayOf()!==data.day){load();return}
    const p=near;
    if(!available(p))return;
    // Re-read in case a second tab has just opened the same present.
    if(!temporary)load();
    const result=collect(data,p.slot);
    if(!result)return;
    p.opened=performance.now();near=null;open.hidden=true;
    if(tracked===p.slot)tracked=-1;
    save();canvas.focus({preventScroll:true});
    art.burst(p.position.clone().add(new T.Vector3(0,.55,0)),'gold');
    toast((result.complete?'今日集齐！ ':'')+(result.fresh?'已穿上「'+LOOKS[result.look].name+'」· '+LOOKS[result.look].pin:'收到「'+LOOKS[result.look].name+'」冬日祝福'),3600,'gold');
    schedule();
  }
  function update(t,ground){
    if(t>=lastCheck){
      lastCheck=t+1000;
      if(data.day!==dayOf()){load();toast('新一天的礼物已藏好');schedule()}
    }
    near=null;
    let offset=0;
    if(ground)for(const p of points){
      const opened=p.opened===undefined?-1:Math.max(0,(t-p.opened)*.001);
      if(data.gifts[p.slot]&&(opened<0||opened>1.4))continue;
      art.gift(p.slot,p.position,p.slot+p.idx,opened);
      // Reveal the lid and ribbon beside the coat when approached head-on.
      const x=p.e-g.e,n=p.n-g.n,dist=Math.hypot(x,n);
      if(dist<5&&-Math.sin(eye.rotation.y)*x+Math.cos(eye.rotation.y)*n>0){
        const across=x*Math.cos(eye.rotation.y)+n*Math.sin(eye.rotation.y);
        offset=-1.56*(1-T.MathUtils.smoothstep(Math.abs(across),.35,1.45))*
          (1-T.MathUtils.smoothstep(dist,2.65,5))*(1-T.MathUtils.smoothstep(opened,.9,1.4));
      }
      if(available(p))near=p;
    }
    walkView.follow.userData.gift=offset;
    if(!ground)close();
    open.hidden=!near||!canAct()||menu();
    const p=points[tracked];
    guide.hidden=!p||menu()||!ground;
    if(p&&t>=rangeUpdate){
      rangeUpdate=t+65;
      const dx=p.e-g.e,dn=p.n-g.n;
      guide.style.setProperty('--dir',(Math.atan2(dx,dn)+eye.rotation.y)+'rad');
      guide.querySelector('span').textContent=p.name+' · '+Math.round(Math.hypot(dx,dn))+' m';
    }
  }
  guide.onclick=()=>{tracked=-1;guide.hidden=true;canvas.focus({preventScroll:true})};
  $('hunt').onclick=toggle;$('g-close').onclick=()=>close(true);
  $('g-clues').onclick=()=>{closet=false;render()};$('g-closet').onclick=()=>{closet=true;render()};
  open.onclick=unwrap;stage.addEventListener('hidechat',()=>close());
  document.addEventListener('pointerdown',e=>{if(menu()&&!book.contains(e.target)&&!$('hunt').contains(e.target))close()},true);
  window.addEventListener('storage',e=>{if(e.key===key||!e.key){load();style();schedule()}});
  load();
  return {toggle,menu,close,update,unwrap,get look(){return data.look},...(__QA__?{points:()=>points,state:()=>data}:null)};
}
