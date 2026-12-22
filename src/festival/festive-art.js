import * as T from 'three';
import {present,snowman,variants,ornament,practicePile} from './festive-props.js';
import {sparks} from './festive-sparks.js';

// Coat, piping, knitted hat/scarf, reverse of scarf. Slot 0 keeps the
// anonymous student's session colours, including on reconnect or ID change.
export const LOOKS=[
  ['初雪原色','#70b5e8','#3b729d','#326e5b','#1d494a'],
  ['莓果红茶','#d72a47','#8f1739','#207a61','#12473e'],
  ['松林晨霜','#197863','#18505a','#f7cb8d','#ac5d31'],
  ['玫瑰软糖','#fe92b1','#bd476e','#964773','#681d56'],
  ['紫藤月夜','#9672cf','#503775','#e887c2','#a24984'],
  ['焦糖拿铁','#d1945d','#8a492b','#7d3833','#502331'],
  ['青瓷新雪','#80dace','#288887','#1b5486','#163865'],
  ['蓝莓汽水','#3a6dde','#293d92','#ed6f54','#af3142'],
  ['蜜柚暖阳','#ffb348','#ce572c','#bd3444','#881835'],
  ['极光薄荷','#3ce0aa','#129487','#875bde','#44388f'],
  ['星河礼服','#273475','#142048','#fcb447','#c2732a']
].map(([name,...colors],i)=>({name,colors,pin:[
  '原版绒球帽','冬青果别针','金梢鹿角','糖心徽章','星月别针','焦糖熊耳','冰晶雪花','蓝莓果串','蜜柑发饰','极光羽翼','星辉王冠'
][i]}));
const swatches=LOOKS.map(row=>row.colors.map(hex=>new T.Color(hex)));
const PI=Math.PI,TAU=2*PI,smooth=T.MathUtils.smoothstep,clamp=T.MathUtils.clamp;
const amber=[3.8,1.62,.38],straw=[3.7,2.54,1.06],ice=[1.29,2.07,2.87],white=[1.73,1.92,2.24];
const midnight=[.41,.88,1.8];
const polar=new T.Quaternion(),angles=new T.Euler();
function animateArm(joints,charge,age){
  const throwing=charge<0;
  const force=throwing?1:clamp(charge,0,1);
  const strength=throwing?1-smooth(age,.16,.52):.83+.17*smooth(force,0,.18);
  const sweep=throwing?smooth(age,0,.135):0;
  function bend(joint,x0,y0,z0,x1,y1,z1,k=1){
    const lerp=(x,y)=>x+(y-x)*sweep;
    polar.setFromEuler(angles.set(lerp(x0,x1),lerp(y0,y1),lerp(z0,z1),'ZXY'));
    joint.quaternion.slerp(polar,k*strength);
  }
  // The upper arm swings from out to the side into forward extension,
  // elbow unfolding first; the free arm counterbalances the torso twist.
  bend(joints.shoulder,-.27-.43*force,.08,1.32+.46*force,1.58,.1,.42);
  bend(joints.elbow,.09,0,1.33+.24*force,.21,.03,.04);
  bend(joints.wrist,.13,0,.03,.46,.06,-.06);
  bend(joints.free,.76+.28*force,-.03,-.39,-.77,0,-.56,.78);
  bend(joints.spine,-.027,-.25*force,.055,-.19,.3,-.075,.60);
}

// Render the variants with the hero's original shaders. Remote coats share
// geometry and materials, so their colours are bound just for the draw.
function dresser(student){
  const model=student.model,[rig,board]=model.children;
  const local=!!student.body,skins=rig.children.filter(p=>p.isSkinnedMesh);
  const bone=name=>rig.getObjectByName(name);
  const joints={shoulder:bone('shoulder.1'),elbow:bone('elbow.1'),wrist:bone('wrist.1'),
    free:bone('shoulder.-1'),spine:bone('spine'),cap:bone('cap')};
  const mat=board.children[0].material;
  let applied=0,identity,old=null;
  function apply(id,index){
    if(id===identity&&applied===index)return;
    if(local){
      const geo=skins[0].geometry,tint=geo.attributes.tint;
      if(!geo.attributes.clothRegion){
        // A local test or an offline visit may precede a room handshake.
        const list=[0x45caff,0x3685bf,0xd22a3c,0x981633],c=new T.Color();
        const parts=new Uint8Array(tint.count);
        for(let i=0;i<tint.count;i++)parts[i]=list.indexOf(c.fromBufferAttribute(tint,i).getHex())+1;
        geo.setAttribute('clothRegion',new T.BufferAttribute(parts,1));
      }
      // colorStudent() assigns the new identity before this function runs.
      if(applied&&identity!==id)old=null;
      if(index||old){
        old??=tint.array.slice();
        if(index){
          const parts=geo.attributes.clothRegion.array;
          for(let i=0;i<parts.length;i++)if(parts[i])swatches[index][parts[i]-1].toArray(tint.array,3*i);
        }else{tint.array.set(old);old=null}
        tint.needsUpdate=true;
      }
    }else{
      if(index&&!old){
        old=skins.map(mesh=>mesh.onBeforeRender);
        skins.forEach((mesh,i)=>{
          mesh.onBeforeRender=function(...args){
            old[i].apply(this,args);
            mesh.material.uniforms.clothes.value=swatches[applied];
            mesh.material.uniformsNeedUpdate=true;
          };
        });
      }else if(!index&&old){
        skins.forEach((mesh,i)=>mesh.onBeforeRender=old[i]);old=null;
      }
    }
    if(index||applied){
      mat.color.setRGB(1,1,1);mat.emissive.setHex(0);
      if(index){
        mat.color.lerp(swatches[index][0],.38);
        mat.emissive.copy(swatches[index][2]).multiplyScalar(.24);
      }
    }
    identity=id;applied=index;
  }
  return {rig,board,joints,apply,reset(){apply(identity,0)}};
}

// Attach ice powder to the moving joints in a single batch for all players.
// Like the network pool this is bounded at 24 neighbours plus the local hero.
function snowPatches(scene,snow){
  const g=new T.SphereGeometry(1,9,6),m=new T.InstancedMesh(g,snow,25*7);
  const product=new T.Matrix4();
  m.name='肩头积雪';m.count=0;m.visible=false;m.frustumCulled=false;
  m.instanceMatrix.setUsage(T.DynamicDrawUsage);
  scene.add(m);
  const specs=[
    ['free',[-.014,.071,0],[.093,.041,.09],1],
    ['shoulder',[.014,.072,0],[.095,.045,.09],1],
    ['spine',[.04,.36,.16],[.112,.044,.084],1],
    ['cap',[-.046,.184,-.019],[.118,.069,.115],2],
    ['spine',[-.122,.13,.125],[.07,.049,.046],2],
    ['elbow',[.011,-.016,-.052],[.06,.073,.042],2],
    ['spine',[.083,.183,-.118],[.079,.059,.059],2]
  ].map(([key,pos,size,stage])=>({key,transform:new T.Matrix4().makeScale(...size).setPosition(...pos),stage}));
  function add(model,joints,hits){
    if(m.count>m.instanceMatrix.count-7||!model.visible)return;
    model.updateWorldMatrix(true,true);
    for(const {key,transform,stage} of specs){
      if(hits<stage)break;
      m.setMatrixAt(m.count++,product.multiplyMatrices(joints[key].matrixWorld,transform));
    }
  }
  return {add,begin(){m.count=0},finish(){
    m.visible=m.count>0;
    if(m.visible)m.instanceMatrix.needsUpdate=true;
  },dispose(){m.removeFromParent();m.dispose();g.dispose()}};
}

export function createFestiveArt(scene,night={value:1}){
  const material=new T.MeshStandardMaterial({roughness:.57,metalness:.12,vertexColors:true});
  material.onBeforeCompile=shader=>{
    shader.uniforms.festDusk=night;
    shader.fragmentShader='uniform float festDusk;\n'+shader.fragmentShader.replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n totalEmissiveRadiance+=diffuseColor.rgb*(.09+.40*festDusk);');
  };
  const snow=new T.MeshStandardMaterial({color:0xf7fbff,emissive:0x84bfff,emissiveIntensity:.57,roughness:.78});
  const sphere=new T.SphereGeometry(.113,14,10);
  const shadow=new T.ShaderMaterial({transparent:true,depthWrite:false,vertexShader:`
    #include <common>
    #include <logdepthbuf_pars_vertex>
    varying vec2 xy;
    void main(){
      xy=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      #include <logdepthbuf_vertex>
    }`,fragmentShader:`
    #include <logdepthbuf_pars_fragment>
    varying vec2 xy;
    void main(){
      #include <logdepthbuf_fragment>
      float r=dot(xy,xy);
      gl_FragColor=vec4(.02,.036,.075,.54*(1.-smoothstep(.0,.94,r)));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`});
  const ground=new T.PlaneGeometry(1.32,1.32).rotateX(-Math.PI/2);
  const fx=sparks(scene),dot=fx.dot,wrapping=[],pins=[],presents=new Map(),balls=new Map(),actors=new Map();
  const patches=snowPatches(scene,snow);
  const tmp=new T.Vector3(),probe=new T.Sphere(tmp,1.35),planes=new T.Frustum(),vp=new T.Matrix4();
  let man,target,now=0,camera,frame=0,active=false;
  const piles=[];
  function begin(t,cam){
    now=t;frame++;camera=cam;active=false;patches.begin();
    planes.setFromProjectionMatrix(vp.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse));
  }
  function practice(p,heading,hits,age=10){
    const stage=clamp(Math.trunc(hits),0,3);
    const geo=stage===3?(man??=snowman()):(piles[stage]??=practicePile(stage));
    if(!target){
      const group=new T.Group(),body=new T.Mesh(geo,material),shade=new T.Mesh(ground,shadow);
      group.name='练习 · 滚雪球';shade.position.y=.023;shade.renderOrder=21008;
      group.add(body,shade);scene.add(group);target={group,body,shade};
    }
    const {group,body,shade}=target;
    target.frame=frame;group.visible=true;
    group.position.copy(p);group.rotation.y=heading;
    body.geometry=geo;shade.scale.setScalar(stage===0?.89:1.13);
    const t=clamp(age,0,10),snap=Math.exp(-t*7.4)*Math.cos(t*18);
    const squash=1+.14*snap;
    body.scale.set(squash,1-.31*snap,squash);
    body.rotation.z=.105*Math.sin(t*19)*Math.exp(-5*t);
    if(stage===3){
      body.rotation.z+=.018*Math.sin(now*4);
      for(let i=0;i<8;i++){
        const a=now*1.84+TAU*i/8,h=.5+.5*Math.sin(a*2+now),r=.75-.28*h;
        dot(p.x+r*Math.sin(a),p.y+1.15+h*.86,p.z+r*Math.cos(a),.12+.09*h,1,straw,.55+.35*h,a);
      }
    }else{
      const ring=stage===2?.445:.485,y=[.40,.69,1.03][stage],s=Math.sin(heading),c=Math.cos(heading);
      const pulse=.72+.21*Math.sin(now*4);
      dot(p.x-ring*s,p.y+y,p.z-ring*c,.49,2,amber,.17*pulse);
      for(let i=0;i<5;i++){
        const a=now*.86+TAU*i/5,x=ring*Math.cos(a);
        dot(p.x+x*c,p.y+y+ring*.86*Math.sin(a),p.z-x*s,.11,1,i%2?straw:ice,pulse,a);
      }
    }
    active=true;
  }
  function gift(key,p,variant=0,openAge=-1){
    if(openAge>1.33||p.distanceToSquared(camera.position)>64**2)return;
    tmp.copy(p);tmp.y+=.62;
    if(!planes.intersectsSphere(probe))return;
    const idx=Math.abs(Math.trunc(variant))%variants;
    let item=presents.get(key);
    const stock=wrapping[idx]??=present(idx);
    if(!item){
      const group=new T.Group(),box=new T.Mesh(stock.body,material),lid=new T.Mesh(stock.lid,material);
      const shade=new T.Mesh(ground,shadow);
      shade.renderOrder=21008;
      group.add(box,lid,shade);scene.add(group);
      group.name='星夜 · 圣诞礼盒';group.rotation.y=.27+variant*.77;
      item={group,box,lid,shade};presents.set(key,item);
    }
    const {group,box,lid,shade}=item;
    item.frame=frame;group.visible=true;box.geometry=stock.body;lid.geometry=stock.lid;
    group.position.copy(p);shade.position.y=.023;
    const phase=now*2.5+p.x*.53+p.z*.38,dist=p.distanceTo(camera.position);
    const lift=smooth(openAge,.08,.45),fall=smooth(openAge,.50,1.04),vanish=smooth(openAge,.84,1.33);
    const wobble=Math.sin(phase)*.013*(1-lift);
    const scale=Math.max(.0001,(1-vanish)*(1-smooth(dist,55,64))*(1+.10*Math.sin(PI*lift)));
    group.scale.setScalar(scale);box.position.y=.014;lid.position.set(-.32*lift,.46+.61*lift-.66*fall,wobble+.15*lift);
    lid.rotation.set(-.38*lift,.25*lift,-.40*wobble+.61*lift+.25*fall);
    lid.scale.setScalar(1-.999*smooth(openAge,.63,1.06));
    const bright=.83+.17*Math.sin(phase),rise=scale*(1.07+.09*Math.sin(phase)+.85*lift);
    const size=clamp(.52+dist*.024,.5,1.6)*scale;
    dot(p.x,p.y+rise,p.z,size*1.9,2,amber,.22*bright);
    dot(p.x,p.y+rise,p.z,size,1,straw,.97*bright,Math.sin(phase*.7)*.24);
    if(dist<28){
      const count=dist<13?10:5;
      for(let i=0;i<count;i++){
        const a=phase*.38+i*2.40,h=(now*.46+.36*i)%1,r=(.33+.12*Math.sin(phase+i))*scale;
        dot(p.x+Math.cos(a)*r,p.y+.22+scale*h,p.z+Math.sin(a)*r,(i%3?.084:.115)*scale,
          i%3?0:1,i%2?amber:straw,.93*Math.sin(PI*h),a*.15);
      }
    }
    if(lift)dot(p.x,p.y+.56,p.z,1.8,2,amber,.78*lift*(1-vanish));
    active=true;
  }
  const pool=[];
  function ball(key,p){
    if(p.distanceToSquared(camera.position)>74**2)return;
    let b=balls.get(key);
    if(!b){
      const node=pool.pop()||new T.Mesh(sphere,snow);
      node.name='团雪';scene.add(node);b={node,tail:[]};balls.set(key,b);
    }
    b.frame=frame;active=true;
    const {node,tail}=b;
    node.position.copy(p);node.rotation.y=now*6;
    dot(p.x,p.y,p.z,.49,2,ice,.22);
    if(tail.length&&tail[0].distanceToSquared(p)>16)tail.length=0;
    if(!tail.length||now-tail[0].t>.016){
      const v=tail.length>=9?tail.pop():new T.Vector3();v.copy(p);v.t=now;tail.unshift(v);
    }
    for(let j=1;j<tail.length;j++){
      const a=tail[j],fade=1-smooth(now-a.t,0,.17);
      dot(a.x,a.y,a.z,.27*fade,2,ice,.73*fade);
      dot(a.x+.056*Math.sin(j*4),a.y+.079*Math.cos(j),a.z,.05*fade,0,white,.86*fade);
    }
  }
  const bursts=[];
  function burst(p,kind='snow'){
    if(camera&&p.distanceToSquared(camera.position)>58**2)return;
    // Give all effects the same visual lifetime, including after a long idle frame.
    if(bursts.length===18)bursts.shift();
    bursts.push({p:p.clone(),kind,born:null});
  }
  function particles(){
    for(let k=bursts.length-1;k>=0;k--){
      const event=bursts[k],{p,kind}=event;
      event.born??=now;
      const age=now-event.born,gold=kind==='gold',thaw=kind==='thaw',life=gold?1.26:thaw?.90:.61;
      if(age>=life){bursts.splice(k,1);continue}
      const fade=1-smooth(age,.0,life),r=1-fade;
      dot(p.x,p.y,p.z,(gold?2.10:1.18)*(.35+1.3*r),2,gold?amber:white,.69*fade);
      const count=gold?52:thaw?42:29;
      for(let i=0;i<count;i++){
        const a=2.39996*i+.69;
        const t=age/life,h=(i*.59663)%1,reach=((i*.351)%1+.36)*(gold?1.38:thaw?1.26:.88);
        const d=reach*(1-(1-t)**3),x=p.x+d*Math.cos(a),z=p.z+d*Math.sin(a);
        const y=p.y+t*((gold?2.0:thaw?2.5:.60)+h*(gold?3.78:1.98))-t*t*(gold?4.21:thaw?4.70:2.17);
        const col=gold?(i%3?straw:amber):(i%3?white:ice);
        const glint=gold?i%2:i%8===0;
        dot(x,y,z,(glint?.24:.108)*(.48+.52*h)*(.50+.50*fade),glint?1:0,col,.98*fade,a+t*3);
      }
      active=true;
    }
  }
  function actor(student,id,{look=0,hits=0,frozen=false,shield=false,charge=-1,throwAge=-1}={}){
    let a=actors.get(student);
    if(!a){
      a=dresser(student);
      actors.set(student,a);
    }
    a.frame=frame;
    look=Number.isInteger(look)&&swatches[look]?look:0;
    a.apply(id,look);
    const {rig,board,joints}=a,model=student.model;
    const d2=model.position.distanceToSquared(camera.position),close=d2<30**2;
    if(look&&d2<25**2){
      const geo=pins[look]??=ornament(look);
      if(!a.pin){a.pin=new T.Mesh(geo,material);joints.cap.add(a.pin)}
      a.pin.geometry=geo;a.pin.name=LOOKS[look].pin;a.pin.visible=true;
    }else if(a.pin)a.pin.visible=false;
    if(frozen){
      if(!a.snowman){
        a.snowman=new T.Mesh(man??=snowman(),material);
        a.snowman.name='团团雪人';a.snowman.visible=false;model.add(a.snowman);
      }
      if(!a.snowman.visible)a.chill=now;
      const age=now-a.chill,settle=Math.exp(-age*8)*Math.cos(age*18);
      a.snowman.visible=true;a.snowman.rotation.z=.02*Math.sin(now*4.4);
      a.snowman.scale.set(1+.13*settle,1+.011*Math.sin(now*5.3)-.29*settle,1+.13*settle);
      rig.visible=false;board.visible=false;active=true;
    }else if(a.snowman?.visible){
      rig.visible=true;a.snowman.visible=false;
    }
    const posing=close&&!frozen&&(charge>=0||(throwAge>=0&&throwAge<.52));
    if(posing){
      animateArm(joints,charge,throwAge);active=true;
      if(charge>=0){
        if(!a.held){
          a.held=new T.Mesh(sphere,snow);a.held.name='蓄力 · 手中雪球';
          joints.wrist.add(a.held);a.held.position.set(-.007,-.171,-.033);
        }
        a.held.scale.setScalar(.71+.38*charge);
      }
    }
    if(a.held)a.held.visible=posing&&charge>=0;
    if(close&&shield&&!frozen){
      for(let i=0;i<11;i++){
        const r=.57+.048*Math.cos(i+now*2),angle=i/11*TAU+now*1.54;
        const p=model.position;
        dot(p.x+Math.sin(angle)*r,p.y+.4+.24*Math.sin(angle*2)+.9*(i%2),p.z+Math.cos(angle)*r,
          i%3?.062:.16,i%3?0:1,i%3?ice:midnight,.76,angle);
      }
      active=true;
    }
    if(close&&!frozen&&hits>0)patches.add(model,joints,hits);
  }
  function release(student,a){
    a.reset();
    if(a.snowman?.visible)a.rig.visible=true;
    a.snowman?.removeFromParent();a.held?.removeFromParent();a.pin?.removeFromParent();
    actors.delete(student);
  }
  function end(){
    if(target&&target.frame!==frame)target.group.visible=false;
    for(const [key,g] of presents)if(g.frame!==frame){
      g.group.removeFromParent();presents.delete(key);
    }
    for(const [key,b] of balls)if(b.frame!==frame){
      b.node.removeFromParent();balls.delete(key);if(pool.length<24)pool.push(b.node);
    }
    for(const [student,a] of actors)if(a.frame!==frame)release(student,a);
    particles();fx.finish();patches.finish();
    return active;
  }
  function dispose(){
    target?.group.removeFromParent();
    for(const geo of piles)geo?.dispose();
    for(const [student,a] of actors)release(student,a);
    for(const g of presents.values())g.group.removeFromParent();
    for(const b of balls.values())b.node.removeFromParent();
    fx.dispose();patches.dispose();presents.clear();balls.clear();bursts.length=0;pool.length=0;
    for(const g of wrapping)if(g){g.body.dispose();g.lid.dispose()}
    for(const g of pins)g?.dispose();
    for(const r of [sphere,snow,material,ground,shadow,man])r?.dispose();
  }
  return {begin,gift,ball,actor,practice,burst,end,dispose};
}
