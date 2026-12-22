import * as T from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
export const deckY=.110;
export function makeBoard(){
 const group=new T.Group(),wheels=[];group.name='星轨 · 双翘滑板';
 const stock=[],metal=0x8da4b4,dark=0x132a43,amber=0xffb458,cream=0xffefcd;
 function add(g,col,p=[0,0,0],rot=[0,0,0],list=stock){
    g.applyMatrix4(new T.Matrix4().compose(new T.Vector3(...p),new T.Quaternion().setFromEuler(new T.Euler(...rot)),new T.Vector3(1,1,1)));
    const t=g.index?g.toNonIndexed():g;t.deleteAttribute('uv');
    const a=new Float32Array(t.attributes.position.count*3),c=new T.Color(col);
    for(let i=0;i<a.length;i+=3)c.toArray(a,i);
    t.setAttribute('color',new T.BufferAttribute(a,3));list.push(t);
 }
 const shape=new T.Shape(),radius=.116;
 shape.moveTo(-radius,-.327);shape.absarc(0,-.327,radius,Math.PI,Math.PI*2,false);
 shape.lineTo(radius,.327);shape.absarc(0,.327,radius,0,Math.PI,false);shape.closePath();
 function layer(height,depth,col,scale){
   const g=new T.ExtrudeGeometry(shape,{depth,bevelEnabled:false,curveSegments:13});
   g.scale(scale,scale,1);g.rotateX(-Math.PI/2);g.translate(0,height,0);
   const p=g.attributes.position;
   for(let i=0;i<p.count;i++){
     const up=Math.max(0,Math.abs(p.getZ(i))-.271);
     p.setY(i,p.getY(i)+up*up*1.82+.004*(p.getX(i)/radius)**2);
   }
   g.computeVertexNormals();add(g,col);
 }
 layer(.089,.008,0x1b5272,.992);layer(.097,.007,amber,1);layer(.104,.006,dark,1);
 for(const s of [-1,1]){
   const z=.263*s;
   add(new T.BoxGeometry(.08,.024,.067),metal,[0,.080,z]);
   add(new T.CylinderGeometry(.011,.011,.204,10),metal,[0,.039,z],[0,0,Math.PI*.5]);
   add(new T.CylinderGeometry(.025,.018,.034,10),dark,[0,.060,z]);
   const wheelParts=[];
   for(const side of [-1,1]){
     const x=side*.098;
     for(const k of [-1,1])add(new T.CylinderGeometry(.005,.005,.002,7),metal,[.037*side,.111,z+k*.021]);
     add(new T.CylinderGeometry(.038,.038,.042,20),cream,[x,0,0],[0,0,Math.PI*.5],wheelParts);
     add(new T.CylinderGeometry(.025,.025,.045,16),0xd76633,[x,0,0],[0,0,Math.PI*.5],wheelParts);
     add(new T.CylinderGeometry(.012,.012,.049,12),metal,[x,0,0],[0,0,Math.PI*.5],wheelParts);
     add(new T.CylinderGeometry(.004,.004,.050,8),dark,[x,0,.018],[0,0,Math.PI*.5],wheelParts);
   }
   wheels.push([wheelParts,z]);
   for(let i=0;i<3;i++){
     const zp=.32+i*.024;
     add(new T.BoxGeometry(.153,.003,.009),i===1?cream:0x4ecad8,[0,.112+(zp-.271)**2*1.82,s*zp],[-s*(zp-.271)*3.5,0,0]);
   }
   add(new T.BoxGeometry(.008,.004,.48),0x5accdf,[s*.095,.114,0]);
 }
 add(new T.TorusGeometry(.055,.004,5,24),amber,[0,.113,0],[Math.PI/2,0,0]);
 for(const r of [0,Math.PI*.5])add(new T.BoxGeometry(.009,.003,.088),cream,[0,.114,0],[0,r,0]);
 const mat=new T.MeshStandardMaterial({vertexColors:true,metalness:.19,roughness:.49});
 mat.onBeforeCompile=shader=>{shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',
  '#include <emissivemap_fragment>\n totalEmissiveRadiance+=diffuseColor.rgb*.31;')};
 const top=new T.Mesh(mergeGeometries(stock),mat);group.add(top);
 const bogies=wheels.map(([a,z])=>{const m=new T.Mesh(mergeGeometries(a),mat);m.position.set(0,.038,z);group.add(m);return m});
 return {group,move(distance,ride,turn){
   group.visible=ride>.008;
   if(!group.visible)return;
   for(const w of bogies)w.rotation.x=-distance/.038;
   group.scale.set(1,1,1);
   // The tail swings underneath the planted foot during the mount.
   group.position.set((1-ride)*-.29,.055*(1-ride),.065*(1-ride));
   group.rotation.set(.19*(1-ride),-.32*(1-ride),.10*turn);
   mat.opacity=Math.min(1,ride*2);mat.transparent=mat.opacity<1;
 }};
}
