// The credit lives in the HUD, so the existing immersive mode can hide it too.
const byId=id=>document.getElementById(id);
const button=byId('credit-toggle'),panel=byId('credit-panel'),stage=byId('stage');
function close(restore=false){
  if(panel.hidden)return;
  panel.hidden=true;
  button.setAttribute('aria-expanded','false');
  if(restore)button.focus({preventScroll:true});
}
button.addEventListener('click',()=>{
  if(!panel.hidden){close(true);return}
  stage.dispatchEvent(new Event('hidechat'));
  panel.hidden=false;
  button.setAttribute('aria-expanded','true');
  byId('credit-close').focus({preventScroll:true});
});
byId('credit-close').addEventListener('click',()=>close(true));
stage.addEventListener('hidechat',()=>close());
function outside(e){
  if(!panel.hidden&&!panel.contains(e.target)&&!button.contains(e.target))close();
}
document.addEventListener('pointerdown',outside,true);
document.addEventListener('focusin',outside,true);
document.addEventListener('keydown',e=>{
  if(!panel.hidden&&e.key==='Escape'){
    e.preventDefault();e.stopPropagation();close(true);
  }
},true);
