import * as T from 'three';
import {createStudent} from '../player/motion.js';
import {tailor} from '../player/crystal.js';

// The colours are in sRGB. The glow, snow-glass faces, boot soles and stars
// stay identical to the local player's, even when all coats are different.
const swatches = [
  [0x43c9bf,0x227e86,0xcc415d,0x912745],
  [0x8dacf5,0x505eab,0xe38450,0xad462f],
  [0xb490e5,0x7153a4,0xbd365f,0x832144],
  [0xec9b72,0xb45450,0x287e86,0x205666],
  [0x70b5e8,0x3b729d,0x326e5b,0x1d494a],
  [0xe58daf,0xa04a73,0x6365a9,0x41396e],
  [0x6bbca1,0x367c71,0xce7538,0x9b442c],
  [0x689ee3,0x355f9d,0xab3f74,0x792457]
].map(row=>row.map(hex=>new T.Color(hex)));

function look(id){
  let h=2166136261;
  for(const c of String(id))h=Math.imul(h^c.charCodeAt(0),16777619);
  return swatches[(h>>>0)%swatches.length];
}

// Sew a second, inexpensive suit in the exact same bind pose. The joints and
// indices match, so a switch in detail never restarts the stride or foot IK.
function distantSuit(source,night){
  const root=new T.Group();
  const {bone,oval,panel,finishSuit}=tailor(root,night);
  const byName=new Map();
  for(const b of source.bones){
    const p=b.position;
    byName.set(b.name,bone(byName.get(b.parent.name)||root,b.name,p.x,p.y,p.z));
  }
  const at=name=>byName.get(name);
  const coat=[0x45caff,.50,.28,1],pants=[0x194d79,.62,.22,.5],trim=[0x3685bf,.59,.21,1];
  const cap=[0xd22a3c,.9,.38,1],scarf=[0x981633,.91,.27,1],fur=[0xfff2cf,.9,.21,1];
  panel(at('spine'),coat,[[-.17,.21,.16],[.10,.19,.15],[.29,.21,.14],[.39,.12,.09]],9);
  panel(at('pelvis'),trim,[[-.045,.21,.16],[.012,.216,.165]],8);
  oval(at('head'),[0xb0edff,.66,.23],[0,0,0],[.17,.17,.17],[],8);
  panel(at('cap'),cap,[[.045,.19,.18],[.13,.175,.17],[.24,.053,.06,.07]],8);
  panel(at('cap'),fur,[[.014,.193,.193],[.068,.193,.193]],8);
  oval(at('tuft'),fur,[0,.025,.01],[.069,.069,.069],[],6);
  panel(at('spine'),scarf,[[.334,.192,.17],[.433,.201,.18]],8);
  for(let i=0;i<4;i++)panel(at('scarf.0.'+i),cap,[[-.133,.047,.016],[0,.047,.016]],4);
  for(const s of [-1,1]){
    panel(at('shoulder.'+s),coat,[[-.282,.075,.08],[.048,.086,.09]],6);
    panel(at('elbow.'+s),coat,[[-.211,.057,.06],[.035,.08,.08]],6);
    panel(at('wrist.'+s),pants,[[-.13,.05,.05],[.03,.062,.062]],5);
    panel(at('thigh.'+s),pants,[[-.447,.074,.08],[.02,.093,.097]],6);
    panel(at('calf.'+s),pants,[[-.36,.06,.064],[.03,.08,.084]],6);
    panel(at('foot.'+s),pants,[[-.083,.09,.14,-.04],[.05,.077,.11,-.027]],6);
  }
  const {layers,skeleton}=finishSuit();
  skeleton.dispose();
  layers.forEach(m=>m.material.dispose());
  return layers[0].geometry;
}

function markCloth(g){
  const tint=g.getAttribute('tint'),keys=[0x45caff,0x3685bf,0xd22a3c,0x981633];
  const parts=new Uint8Array(tint.count),c=new T.Color();
  for(let i=0;i<tint.count;i++)parts[i]=keys.indexOf(c.fromBufferAttribute(tint,i).getHex())+1;
  g.setAttribute('clothRegion',new T.BufferAttribute(parts,1));
}

// The existing hero has its own independent geometry. Recolour only the
// four cloth regions, once on login, without touching the hero's shaders.
export function colorStudent(hero,id){
  const g=hero.body.stats.layers[0].geometry;
  if(!g.hasAttribute('clothRegion'))markCloth(g);
  const parts=g.getAttribute('clothRegion').array,tint=g.getAttribute('tint');
  const palette=look(id);
  for(let i=0;i<parts.length;i++)if(parts[i])palette[parts[i]-1].toArray(tint.array,3*i);
  tint.needsUpdate=true;
}

function wardrobe(night){
  // Scratch pose solver, never attached to the scene. Only the small local
  // joint transforms and the board turn are copied to individual avatars.
  const dummy=createStudent(night),{layers,skeleton,blink}=dummy.body.stats;
  const full=layers[0].geometry,far=distantSuit(skeleton,night);
  markCloth(full);markCloth(far);
  const shades=dummy.model.children.slice(2);
  const deck=dummy.deck.group;
  const plank=new T.BoxGeometry(.237,.044,.87).translate(0,.084,0);
  const vertices=plank.attributes.position;
  const colors=new Float32Array(vertices.count*3),edge=new T.Color(0xeaa662),top=new T.Color(0x19344f);
  for(let i=0;i<vertices.count;i++)(vertices.getY(i)>.085?top:edge).toArray(colors,i*3);
  plank.setAttribute('color',new T.BufferAttribute(colors,3));
  // All peers use the same two programs as the snow-glass hero, including
  // its depth shell. Only patch this private copy, never the local player.
  const uniforms=layers[1].material.uniforms;
  uniforms.clothes={value:swatches[0]};
  uniforms.fade={value:1};
  for(const {material} of layers){
    material.vertexShader='attribute float clothRegion; uniform vec3 clothes[4];\n'+
      material.vertexShader.replace('base=tint;',`
        base=tint;
        if(clothRegion>.5)base=clothes[0];
        if(clothRegion>1.5)base=clothes[1];
        if(clothRegion>2.5)base=clothes[2];
        if(clothRegion>3.5)base=clothes[3];
      `);
    material.fragmentShader='uniform float fade;\n'+material.fragmentShader.replace(
      '#include <colorspace_fragment>','#include <colorspace_fragment>\n gl_FragColor.a*=fade;');
  }
  function make(){
    const model=new T.Group(),rig=new T.Group();
    const bones=skeleton.bones.map(b=>b.clone(false));
    skeleton.bones.forEach((b,i)=>(bones[skeleton.bones.indexOf(b.parent)]||rig).add(bones[i]));
    const own=new T.Skeleton(bones,skeleton.boneInverses);
    let palette=swatches[0],alpha=1,eye=0;
    const skin=layers.map(source=>{
      const mesh=new T.SkinnedMesh(full,source.material);
      mesh.name=source.name;mesh.renderOrder=source.renderOrder;
      mesh.bind(own,new T.Matrix4());
      mesh.boundingSphere=new T.Sphere(new T.Vector3(0,1,0),1.42);
      mesh.onBeforeRender=()=>{
        uniforms.clothes.value=palette;uniforms.fade.value=alpha;blink.value=eye;
        mesh.material.uniformsNeedUpdate=true;
      };
      rig.add(mesh);return mesh;
    });
    const board=deck.clone(),original=deck.children[0].material;
    const mat=original.clone();
    mat.onBeforeCompile=original.onBeforeCompile;
    board.children.forEach(m=>m.material=mat);
    const shadow=shades.map((s,i)=>{
      const plane=s.clone(false);
      plane.onBeforeRender=()=>{
        plane.material.uniforms.opacity.value=plane.userData.weight*alpha;
        plane.material.uniformsNeedUpdate=true;
      };
      return plane;
    });
    model.add(rig,board,...shadow);
    function reset(id){
      model.name='附近 · '+id;palette=look(id);
      model.visible=false;model.position.set(0,0,0);model.quaternion.identity();model.scale.setScalar(1);
    }
    function update(state,t,distant,fade=1,support){
      alpha=T.MathUtils.clamp(fade,0,1);
      const shown=alpha>.002;
      rig.visible=shown;
      if(!shown){
        board.visible=false;shadow.forEach(m=>m.visible=false);
        return;
      }
      dummy.pose(state,t,distant?undefined:support);
      eye=blink.value;
      for(let i=0;i<bones.length;i++){
        bones[i].position.copy(skeleton.bones[i].position);
        bones[i].quaternion.copy(skeleton.bones[i].quaternion);
      }
      for(const m of skin)m.geometry=distant?far:full;
      board.visible=deck.visible;
      if(board.visible){
        board.position.copy(deck.position);board.quaternion.copy(deck.quaternion);
        board.children[0].geometry=distant?plank:deck.children[0].geometry;
        for(let i=1;i<board.children.length;i++){
          board.children[i].visible=!distant;
          board.children[i].quaternion.copy(deck.children[i].quaternion);
        }
        mat.opacity=original.opacity*alpha;mat.transparent=mat.opacity<1;
      }
      for(let i=0;i<shadow.length;i++){
        const m=shadow[i],s=shades[i];
        m.visible=s.visible&&(!distant||i===0);
        m.position.copy(s.position);m.quaternion.copy(s.quaternion);m.scale.copy(s.scale);
        m.userData.weight=s.material.uniforms.opacity.value;
      }
    }
    return {model,reset,update,dispose(){own.dispose();mat.dispose();model.clear()}};
  }
  function dispose(){
    const resources=new Set([full,far,plank,skeleton]);
    dummy.model.traverse(m=>{if(m.isMesh){resources.add(m.geometry);resources.add(m.material)}});
    for(const r of resources)r.dispose();
  }
  return {make,dispose};
}

export function createPeerArt(scene,night){
  let stock=null;
  const active=new Set(),idle=[];
  function acquire(id){
    stock??=wardrobe(night);
    const peer=idle.pop()||stock.make();
    peer.reset(id);active.add(peer);scene.add(peer.model);
    return peer;
  }
  function release(peer){
    if(!active.delete(peer))return;
    peer.model.removeFromParent();
    if(idle.length<6)idle.push(peer);else peer.dispose();
  }
  function dispose(){
    for(const peer of active)release(peer);
    for(const peer of idle)peer.dispose();
    idle.length=0;stock?.dispose();stock=null;
  }
  return {acquire,release,dispose};
}
