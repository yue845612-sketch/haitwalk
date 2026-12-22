import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { createGroundControls } from '../player/ground-input.js';
import { createMotor,destinations,bearing } from '../player/movement.js';
import { createWalker } from '../player/walking.js';
import {createWalkView} from '../player/player-view.js';
import { createWalkMap } from './walk-map.js';
import { eveningLight } from '../environment/evening-light.js';
import { filmRenderer } from '../environment/film-render.js';
import {setupUI} from './ui.js';
import {startChat,createNeighbours} from '../festival/chat.js';
import {makeLayout} from '../shared/layout.js';
import {makeSquare} from '../environment/square.js';

export async function launchCampus(){
  const $=id=>document.getElementById(id);
  const canvas=$('canvas'), stage=$('stage');
  const walkData=makeLayout();
  const {records}=walkData;
  const [boundary]=records;
  const byId=new Map(records.map(f=>[f.id,f]));
  const getPoint=(f,z=0)=>new THREE.Vector3(f.center_m[0],z,-f.center_m[1]);
  const check=__QA__;
  let stillTime=null,readback=null;
  async function preparing(message){
    const status=$('loading').querySelector('span');
    if(status)status.textContent=message;
    await new Promise(r=>requestAnimationFrame(()=>setTimeout(r,0)));
  }
  const renderer=new THREE.WebGLRenderer({canvas,antialias:true,logarithmicDepthBuffer:true,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.75));
  renderer.toneMapping=THREE.AgXToneMapping;renderer.toneMappingExposure=1.06;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate=false;
  const scene=new THREE.Scene();
  scene.userData.cinemaCampus=true;
  scene.background=new THREE.Color(0xe5e8db);scene.fog=new THREE.Fog(0xe5e8db,2400,9000);
  const sun=new THREE.DirectionalLight();
  const hemi=new THREE.HemisphereLight();
  sun.castShadow=true;
  sun.shadow.mapSize.set(1024,1024);
  scene.add(sun,sun.target,hemi);
  const pmrem=new THREE.PMREMGenerator(renderer);
  const cinema=await eveningLight(renderer,scene,pmrem,sun,hemi);
  pmrem.dispose();
  let evening=true;
  cinema.enable(evening);
  const film=filmRenderer(renderer,cinema);
  const {roots,winter,obstacleMeshes}=makeSquare(scene,renderer,cinema,walkData);
  const bounds=new THREE.Box3().setFromObject(roots[0]);
  const campusCenter=bounds.getCenter(new THREE.Vector3());campusCenter.y=0;
  const size=bounds.getSize(new THREE.Vector3());
  const fitPoints=[];
  for(const group of roots){
    group.updateMatrixWorld(true);
    for(const obj of group.children){
      const b=new THREE.Box3().setFromObject(obj,true);
      if(b.isEmpty())continue;
      for(const x of [b.min.x,b.max.x])for(const y of [b.min.y,b.max.y])for(const z of [b.min.z,b.max.z])
        fitPoints.push(new THREE.Vector3(x,y,z).sub(campusCenter));
    }
  }
  const perspective=new THREE.PerspectiveCamera(41,1,.15,14000);
  const plan=new THREE.OrthographicCamera(-500,500,500,-500,.25,14000);
  const eye=new THREE.PerspectiveCamera(58,1,.035,14000);
  const controls=new OrbitControls(perspective,canvas);controls.enableDamping=false;
  controls.minDistance=1;controls.maxDistance=4800;controls.maxPolarAngle=Math.PI*.495;
  controls.minZoom=.12;controls.maxZoom=100;
  let cam=perspective,view='overview',navigation='orbit',pending=false,chosen=boundary;
  let lastGround='third';
  const savedLook=new THREE.Quaternion(),walker=createWalker(walkData),motor=createMotor(walker);
  renderer.shadowMap.needsUpdate=true;
  for(const [id,value] of [['old-nature',false],['new-nature',true]]){
    $(id).onclick=()=>{
      evening=value;cinema.enable(value);
      winter.setEvening(value);
      $('old-nature').setAttribute('aria-pressed',String(!value));
      $('new-nature').setAttribute('aria-pressed',String(value));
      schedule();
    };
  }
  const clip=new THREE.Frustum(),clipMatrix=new THREE.Matrix4();
  function cullStatic(camera){
    camera.updateMatrixWorld();
    clip.setFromProjectionMatrix(clipMatrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  }
  let basePixelRatio=1,lastRender=-Infinity,lastInput=-Infinity,scaleChange=-Infinity,frameMean=32,motionScale=.77;
  let lastTurn=-Infinity,restoreTimer=0;
  const turning=()=>{if(input.active)lastTurn=performance.now();};
  document.addEventListener('mousemove',turning,{passive:true});
  canvas.addEventListener('pointermove',turning,{passive:true});
  const previousEye=new THREE.Vector3(),previousFacing=new THREE.Quaternion();
  await preparing('准备步行路线…');
  const walkView=createWalkView(scene,obstacleMeshes,walker,motor,cinema);
  const walkMap=createWalkMap($('minimap'),walkData,schedule);
  const isWalking=()=>navigation==='first'||navigation==='third';
  const input=createGroundControls({camera:eye,canvas,stage,schedule,motor,zoom:walkView.zoom});
  const neighbours=createNeighbours({scene,cinema,walkView,walker,motor,stage,schedule,isWalking,canvas,input,eye,
    walkData,trees:[],willows:[]});
  const stopSelect=$('stop');
  for(const dest of destinations)stopSelect.add(new Option(dest.name,dest.id));
  const screenLabels=[],labels=$('labels');
  const select=$('feature');
  for(const f of records){
    select.add(new Option(f.name,f.id));
    if(f!==boundary){
      const tag=document.createElement('span');
      tag.className='label';
      tag.textContent=f.name;
      labels.appendChild(tag);
      screenLabels.push({tag,pt:getPoint(f,f.height_m||0),f});
    }
  }
  function describe(f){
    chosen=f;
    select.value=String(f.id);$('name').textContent=f.name;
    $('measure').textContent=f.measure;
    $('evidence').textContent='代码生成的演示场地，不对应真实校园。';
  }
  select.onchange=()=>describe(byId.get(select.value));
  describe(boundary);
  if(innerWidth<700)$('info').open=false;
  const right=new THREE.Vector3(),up=new THREE.Vector3(),north=new THREE.Vector3(0,0,-1);
  const project=new THREE.Vector3();
  function updateOverlay(){
    cam.updateMatrixWorld();
    const rect=canvas.getBoundingClientRect(),busy=[];
    const cards=[input.active?(isWalking()?$('walk-map'):null):$('info'),$('transfer')];
    for(const card of cards)if(card){const b=card.getBoundingClientRect();busy.push([b.left-rect.left,b.top-rect.top,b.right-rect.left,b.bottom-rect.top]);}
    for(const {tag,pt,f} of screenLabels){
      if(input.active||!(cam===plan||cam.position.y>40)){tag.hidden=true;continue;}
      const p=project.copy(pt).project(cam);
      const x=(p.x+1)*rect.width/2,y=(1-p.y)*rect.height/2;
      const w=tag.textContent.length*(rect.width<700?11:13)+18,h=24;
      const box=[x-w/2,y-h,x+w/2,y];
      const visible=p.z>-1 && p.z<1 && box[0]>2 && box[2]<rect.width-2 && box[1]>2 && box[3]<rect.height-18 && !busy.some(b=>b[0]<box[2]&&b[2]>box[0]&&b[1]<box[3]&&b[3]>box[1]);
      tag.hidden=!visible;if(visible){busy.push(box);tag.style.left=x+'px';tag.style.top=y+'px';}
    }
    right.setFromMatrixColumn(cam.matrixWorld,0);up.setFromMatrixColumn(cam.matrixWorld,1);
    const northAngle=input.active?eye.rotation.y:Math.atan2(north.dot(right),north.dot(up));
    $('needle').style.transform='rotate('+northAngle+'rad)';
    if(isWalking()){
      const s=walker.state;let near=null,best=18;
      for(const p of walkData.stops){const d=Math.hypot(p.en[0]-s.e,p.en[1]-s.n);if(d<best){best=d;near=p}}
      $('position').textContent=(near?near.name+'　':'')+'E '+Math.round(s.e)+'　N '+Math.round(s.n)+' m　·　已走 '+Math.round(s.distance)+' m';
      walkMap.draw(s,eye.rotation.y);
    }else{
      $('position').textContent='机位  E '+Math.round(cam.position.x)+'  N '+Math.round(-cam.position.z)+'  高 '+cam.position.y.toFixed(cam.position.y<15?1:0)+' m';
    }
  }
  const reduceMotion=matchMedia('(prefers-reduced-motion:reduce)');
  let overlayDirty=true,cloudTimer=0,lastWeatherFrame=null,weatherSeconds=0;
  function schedule(environmentOnly=false){
    if(environmentOnly!==true)overlayDirty=true;
    if(cloudTimer){clearTimeout(cloudTimer);cloudTimer=0;}
    if(pending)return;pending=true;
    requestAnimationFrame(t=>{
      pending=false;
      // Let the lights and snow refresh at a low idle cadence.
      // Input and camera changes still run at the browser animation rate.
      if(environmentOnly===true&&!overlayDirty&&t-lastRender<31.7&&stillTime===null){schedule(true);return;}
      const moving=neighbours.step(t);
      if(isWalking()){
        walkView.update(eye,navigation==='third',t);
        const rate=motor.state.speed,pace=rate<.15?'':(Math.round(rate*3.6)+' km/h');
        if($('pace').textContent!==pace)$('pace').textContent=pace;
        const boosted=motor.state.fast&&rate>.5;
        if(stage.classList.contains('fast')!==boosted)stage.classList.toggle('fast',boosted);
      }
      cullStatic(cam);const nearbyActive=neighbours.update(t,cam,clip);
      const travelling=moving||previousEye.distanceToSquared(cam.position)>.00001||previousFacing.angleTo(cam.quaternion)>.0003;
      previousEye.copy(cam.position);previousFacing.copy(cam.quaternion);
      // A single jump to a preset must stay sharp. Change resolution only
      // while actually moving or turning.
      if(!input.active)lastInput=-Infinity;
      if(input.active&&(moving||(travelling&&t-lastTurn<170))){
        const delta=t-lastRender;
        if(t-lastInput<240 && delta>0 && delta<240){
          frameMean=frameMean*.81+delta*.19;
          const floor=Math.max(.46,Math.min(.64,820/(canvas.clientWidth*basePixelRatio)));
          if(t-scaleChange>720 && frameMean>36 && motionScale>floor){
            motionScale=Math.max(floor,motionScale-(frameMean>56?.22:.14));scaleChange=t;
          }else if(t-scaleChange>2350 && frameMean<21 && motionScale<1){
            motionScale=Math.min(1,motionScale+.09);scaleChange=t;
          }
        }
        lastInput=t;
      }
      if(!input.active)lastTurn=-Infinity;
      lastRender=t;
      const activeScale=check&&stillTime!==null?1:t-lastInput<410?motionScale:1;
      // Render once at full resolution after the last input has settled.
      if(restoreTimer){clearTimeout(restoreTimer);restoreTimer=0;}
      if(!moving&&activeScale<1)
        restoreTimer=setTimeout(()=>schedule(true),Math.max(20,lastInput+435-t));
      const pixelRatio=basePixelRatio*activeScale;
      if(Math.abs(renderer.getPixelRatio()-pixelRatio)>.022)renderer.setPixelRatio(pixelRatio);
      cinema.dome.visible=!cam.isOrthographicCamera;
      const weatherActive=cinema.dome.visible&&!reduceMotion.matches&&!document.hidden&&stillTime===null;
      if(weatherActive&&lastWeatherFrame!==null)weatherSeconds+=Math.min(t-lastWeatherFrame,450)*.001;
      lastWeatherFrame=weatherActive?t:null;
      if(stillTime!==null)weatherSeconds=stillTime;
      cinema.update(weatherSeconds);
      const winterActive=winter.update(cam,weatherSeconds,weatherActive);
      // Flatten atmospheric extinction for a map camera at 1,400m.
      const fog=scene.fog,normalFog=fog?.density;
      if(normalFog!==undefined){
        const heightMix=THREE.MathUtils.smoothstep(cam.position.y,95,315);
        fog.density=cam.isOrthographicCamera?0:normalFog*(1-.92*heightMix);
      }
      try {film.draw(scene,cam,true);}
      finally{if(normalFog!==undefined)fog.density=normalFog;}
      if(overlayDirty||travelling){updateOverlay();overlayDirty=false;}
      if(readback){const finish=readback;readback=null;finish(canvas.toDataURL('image/jpeg',.966));}
      if(stillTime!==null)return;
      if(moving)schedule();
      else if((nearbyActive||winterActive||(navigation==='third'&&weatherActive))&&!document.hidden)schedule(true);
      else if(weatherActive)cloudTimer=setTimeout(()=>schedule(true),120);
    });
  }
  function flags(){
    stage.dataset.navigation=document.body.dataset.navigation=navigation;
    document.body.dataset.ground=String(isWalking());
    scene.background.setHex(evening?0x677797:0xe1ebff);
    const broadView=navigation==='orbit'&&(view==='overview'||view==='plan');
    const pixelBudget=(check&&stillTime!==null)?4100000:broadView?1750000:Math.min(innerWidth<790?1500000:2580000,3100000);
    const ratio=Math.min(devicePixelRatio,1.75,Math.sqrt(pixelBudget/(Math.max(1,canvas.clientWidth*canvas.clientHeight))));
    basePixelRatio=ratio;
    if(Math.abs(renderer.getPixelRatio()-ratio)>.015)renderer.setPixelRatio(ratio);
    for(const id of ['first','third','overview','plan'])$(id).setAttribute('aria-pressed',String(id===(navigation==='orbit'?view:navigation)));
  }
  function rememberGround(){
    if(isWalking()){lastGround=navigation;savedLook.copy(eye.quaternion);}
    walkView.hide();
  }
  function stand(mode,id){
    lastTurn=lastInput=-Infinity;
    if(id){
      const stop=motor.respawn(id);neighbours.arrive();
      eye.rotation.set(stop.pitch,bearing(stop),0,'YXZ');
      stopSelect.value=stop.id;
      input.clearInput();walkView.reset();
      $('walk-map').open=false;
    }else if(!isWalking()){
      eye.quaternion.copy(savedLook);
    }
    controls.enabled=false;
    walkView.placeEye(eye);
    if(!input.active)input.start();
    navigation=lastGround=mode==='first'?'first':'third';
    cam=navigation==='third'?walkView.follow:eye;
    $('info').open=false;
    canvas.focus({preventScroll:true});flags();schedule();
  }
  function orbit(){
    rememberGround();input.stop();navigation='orbit';controls.enabled=true;cam=controls.object;
    flags();schedule();
  }
  function pose(key){
    $('walk-map').open=false;
    orbit();view=key;
    cam=key==='plan'?plan:perspective;controls.object=cam;controls.enableRotate=key!=='plan';
    controls.target.copy(campusCenter);
    const aspect=perspective.aspect;
    if(key==='plan'){
      const height=Math.max(size.z*1.16,size.x*1.16/aspect);
      plan.top=height/2;plan.bottom=-height/2;plan.right=height*aspect/2;plan.left=-plan.right;
      plan.zoom=1;plan.updateProjectionMatrix();cam.position.copy(campusCenter).add(new THREE.Vector3(0,1400,.015));
    }else if(key==='overview'){
      const dir=new THREE.Vector3(-.91,.99,.82).normalize();
      const axisR=new THREE.Vector3().crossVectors(cam.up,dir).normalize();
      const axisU=new THREE.Vector3().crossVectors(dir,axisR).normalize();
      const tv=Math.tan(THREE.MathUtils.degToRad(cam.fov/2)),th=tv*aspect;
      const samples=fitPoints.map(v=>[v.dot(axisR),v.dot(axisU),v.dot(dir)]);
      let dx=0,dy=0,distance=1;
      for(let i=0;i<5;i++){
        distance=Math.max(...samples.map(([x,y,z])=>z+Math.max(Math.abs(x-dx)/(th*.91),Math.abs(y-dy)/(tv*.88))));
        const xs=samples.map(([x,,z])=>(x-dx)/(distance-z));
        const ys=samples.map(([,y,z])=>(y-dy)/(distance-z));
        dx+=distance*(Math.min(...xs)+Math.max(...xs))*.5;
        dy+=distance*(Math.min(...ys)+Math.max(...ys))*.5;
      }
      controls.target.addScaledVector(axisR,dx).addScaledVector(axisU,dy);
      cam.position.copy(controls.target).addScaledVector(dir,distance);
    }else{
      const height=chosen.height_m||0,scale=Math.min(190,Math.max(40,(chosen.long_m||60)*.70));
      controls.target.copy(getPoint(chosen,Math.min(height*.40,25)));
      cam.position.copy(controls.target).add(new THREE.Vector3(-scale*.55,scale*.70,scale*1.2));
    }
    cam.lookAt(controls.target);controls.update();flags();schedule();
  }
  $('overview').onclick=()=>pose('overview');$('plan').onclick=()=>pose('plan');
  $('first').onclick=()=>stand('first');$('third').onclick=()=>stand('third');
  $('locate').onclick=()=>pose(chosen===boundary?'overview':'feature');
  $('info').addEventListener('toggle',schedule);
  controls.addEventListener('start',()=>{if(view!=='plan'){view='custom';flags();}});
  controls.addEventListener('change',schedule);
  const ray=new THREE.Raycaster();let down=null;
  canvas.addEventListener('pointerdown',e=>{down=input.active||e.button!==0?null:[e.clientX,e.clientY];});
  canvas.addEventListener('pointerup',e=>{
    if(!down || input.active || Math.hypot(e.clientX-down[0],e.clientY-down[1])>5)return;
    down=null;const r=canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2((e.clientX-r.left)*2/r.width-1,1-(e.clientY-r.top)*2/r.height),cam);
    const hit=ray.intersectObjects(roots,true)[0];if(!hit)return;
    let obj=hit.object;while(obj && !obj.userData.campus_id)obj=obj.parent;
    const f=obj&&byId.get(String(obj.userData.campus_id));
    if(f){describe(f);$('info').open=true;schedule();}
  });
  function resize(){
    const w=canvas.clientWidth,h=canvas.clientHeight;
    renderer.setSize(w,h,false);perspective.aspect=eye.aspect=walkView.follow.aspect=w/Math.max(h,1);
    perspective.updateProjectionMatrix();eye.updateProjectionMatrix();walkView.follow.updateProjectionMatrix();
    plan.right=plan.top*perspective.aspect;plan.left=-plan.right;plan.updateProjectionMatrix();
    flags();
    if(!input.active&&(view==='overview'||view==='plan'))pose(view);else schedule();
  }
  await preparing('正在绘制第一场雪…');
  new ResizeObserver(resize).observe(stage);
  if(innerHeight<490)$('walk-map').open=false;
  document.addEventListener('visibilitychange',()=>{
    lastWeatherFrame=null;
    if(!document.hidden)schedule();
  });
  reduceMotion.addEventListener('change',()=>schedule(true));
  setupUI({stage,canvas,schedule,stand,stopSelect,winter,input,motor,getMode:()=>lastGround,isWalking});
  stand('third','start');resize();
  if(__QA__){
    window.__campus={neighbours,scene,eye,walker,cinema,renderer,winter,THREE,roots,schedule,walkView,input,motor,
      frame(t){
        stillTime=t;schedule();return new Promise(resolve=>{readback=resolve});
      },
      resume(){stillTime=null;lastWeatherFrame=null;schedule()},
      get cam(){return cam},get nav(){return navigation},get evening(){return evening}
    };
  }
  await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
  $('loading').hidden=true;
  for(const button of document.querySelectorAll('button[disabled],#stop'))button.disabled=false;
  stage.dataset.state='ready';
  startChat({input,stage,canvas,schedule,neighbours});
}
