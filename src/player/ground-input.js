import {MathUtils} from 'three';
const keys=new Set(['KeyW','KeyA','KeyS','KeyD','ShiftLeft','ShiftRight']);
export const editing=t=>!!t?.closest?.('input,textarea,select,[contenteditable=true]');

// No vertical or free-camera branch. Mouse orbit and touch look never alter height.
export function createGroundControls({camera,canvas,stage,schedule,motor,zoom}){
 const keyboard=new Set(),touch=new Map();
 let active=false,locked=false,drag=null,last=null;
 function clearInput(){
   keyboard.clear();touch.clear();drag=null;last=null;motor.stop();
   stage.querySelectorAll('.held').forEach(el=>el.classList.remove('held'));
 }
 function releaseMouse(){
   if(document.pointerLockElement===canvas)document.exitPointerLock();
   locked=false;stage.dataset.look='drag';
 }
 function clear(){releaseMouse();clearInput();schedule()}
 function turn(dx,dy){
   camera.rotation.y-=dx*.00255;camera.rotation.x=MathUtils.clamp(camera.rotation.x-dy*.00255,-1.48,1.35);
   schedule();
 }
 function start(){
   active=true;stage.dataset.look='drag';
   canvas.focus({preventScroll:true});
 }
 function stop(){active=false;clear();delete stage.dataset.look}
 camera.rotation.order='YXZ';
 document.addEventListener('pointerlockchange',()=>{
   if(document.pointerLockElement===canvas){
     if(!active||editing(document.activeElement)){releaseMouse();return}
     locked=true;drag=null;stage.dataset.look='locked';
   }else if(locked){locked=false;stage.dataset.look='drag';clearInput();schedule()}
 });
 document.addEventListener('mousemove',e=>{
   if(active&&document.pointerLockElement===canvas)turn(e.movementX,e.movementY);
 });
 canvas.addEventListener('pointerdown',e=>{
   if(!active||document.pointerLockElement===canvas||drag||e.button!==0)return;
   e.preventDefault();canvas.focus({preventScroll:true});
   drag={id:e.pointerId,x:e.clientX,y:e.clientY,d:0};
   canvas.setPointerCapture(e.pointerId);
 });
 canvas.addEventListener('pointermove',e=>{
   if(!active||drag?.id!==e.pointerId)return;
   const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
   drag.d+=Math.hypot(dx,dy);
   const k=e.pointerType==='touch'?1.68:1;
   turn(k*dx,k*dy);drag.x=e.clientX;drag.y=e.clientY;
 });
 function endDrag(e){
   if(drag?.id!==e.pointerId)return;
   const click=drag.d<4&&e.type==='pointerup'&&e.pointerType==='mouse';
   drag=null;
   if(click&&canvas.requestPointerLock){try{canvas.requestPointerLock()?.catch(()=>{})}catch{}}
 }
 for(const type of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(type,endDrag);
 canvas.addEventListener('wheel',e=>{
   if(!active||e.ctrlKey)return;
   e.preventDefault();zoom(Math.sign(e.deltaY)*.30);schedule();
 },{passive:false});
 window.addEventListener('keydown',e=>{
   if(!active||e.isComposing||e.ctrlKey||e.metaKey||e.altKey||editing(e.target)||e.defaultPrevented)return;
   if(e.code==='Escape'){e.preventDefault();clear();return}
   if(!keys.has(e.code))return;
   e.preventDefault();keyboard.add(e.code);schedule();
 });
 window.addEventListener('keyup',e=>{if(keyboard.delete(e.code))schedule()});
 window.addEventListener('blur',clearInput);
 document.addEventListener('focusin',e=>{if(editing(e.target))clear()});
 document.addEventListener('visibilitychange',()=>{if(document.hidden)clearInput()});
 for(const el of stage.querySelectorAll('[data-move]')){
   el.addEventListener('pointerdown',e=>{
     if(!active||e.button!==0)return;
     e.preventDefault();canvas.focus({preventScroll:true});
     el.setPointerCapture(e.pointerId);touch.set(e.pointerId,el.dataset.move);
     el.classList.add('held');schedule();
   });
   for(const type of ['pointerup','pointercancel','lostpointercapture'])el.addEventListener(type,e=>{
     if(touch.delete(e.pointerId)){el.classList.remove('held');schedule()}
   });
 }
 function down(key){
   if(keyboard.has(key))return 1;
   for(const v of touch.values())if(v===key)return 1;
   return 0;
 }
 function advance(t){
   if(!active)return false;
   const dt=last===null?1/60:MathUtils.clamp((t-last)*.001,0,.12);last=t;
   if(editing(document.activeElement)){motor.stop();return false}
   return motor.advance(down('KeyW')-down('KeyS'),down('KeyD')-down('KeyA'),
     down('ShiftLeft')||down('ShiftRight'),camera.rotation.y,dt);
 }
 return {start,stop,clear,advance,clearInput,releaseMouse,get active(){return active}};
}
