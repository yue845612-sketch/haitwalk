import * as T from 'three';

// Dress a skeleton in bind space once. Shared indexed geometry is used for the
// depth shell and the single translucent colour pass. Internal intersections
// between sleeves, trim and the torso never stack into dark joint rings.
export function tailor(root,night){
 const bones=[],pos=[],norm=[],color=[],finish=[],indices=[],weights=[],joints=[];
 function bone(parent,name,x=0,y=0,z=0){
   const b=new T.Bone();b.name=name;b.position.set(x,y,z);parent.add(b);bones.push(b);
   b.updateWorldMatrix(true,false);return b;
 }
 function piece(b,geo,surface,position=[0,0,0],angles=[0,0,0],stretch=[1,1,1],blend){
   const mat=new T.Matrix4().compose(new T.Vector3(...position),new T.Quaternion().setFromEuler(new T.Euler(...angles)),new T.Vector3(...stretch));
   geo.applyMatrix4(mat);geo.applyMatrix4(b.matrixWorld);
   const [hex,alpha,energy=0,cloth=0]=surface,c=new T.Color(hex);
   const bank=bones.indexOf(b),other=blend?bones.indexOf(blend[0]):0;
   const first=pos.length/3,xyz=geo.attributes.position,n=geo.attributes.normal;
   for(let j=0;j<xyz.count;j++){
     pos.push(xyz.getX(j),xyz.getY(j),xyz.getZ(j));norm.push(n.getX(j),n.getY(j),n.getZ(j));
     color.push(c.r,c.g,c.b);finish.push(alpha,energy,cloth);
     const w=blend?blend[1](xyz.getX(j),xyz.getY(j),xyz.getZ(j)):0;
     joints.push(bank,other,0,0);weights.push(1-w,w,0,0);
   }
   if(geo.index){for(const i of geo.index.array)indices.push(i+first);}
   else{for(let i=0;i<xyz.count;i++)indices.push(i+first);}
   geo.dispose();
 }
 function oval(b,mat,p,r,rot=[0,0,0],n=14){
   piece(b,new T.SphereGeometry(1,n,Math.max(6,Math.floor(n*.68))),mat,p,rot,r);
 }
 function panel(b,mat,rings,d=22,p=[0,0,0],rot=[0,0,0],blend=null){
   // Elliptical section loft, ascending from the hem to the shoulders.
   const xyz=[],ix=[];
   for(let j=0;j<rings.length;j++){
     const [y,rx,rz,cz=0,cx=0]=rings[j];
     for(let i=0;i<d;i++){
       const a=i*Math.PI*2/d;
       xyz.push(rx*Math.sin(a)+cx,y,rz*Math.cos(a)+cz);
       const v=j*d+i,u=j*d+(i+1)%d;
       if(j<rings.length-1)ix.push(v,u,v+d,u,u+d,v+d);
     }
   }
   const end=(rings.length-1)*d;
   for(let i=2;i<d;i++)ix.push(0,i,i-1,end,end+i-1,end+i);
   const g=new T.BufferGeometry();
   g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));g.setIndex(ix);g.computeVertexNormals();
   piece(b,g,mat,p,rot,[1,1,1],blend);
 }
 function cord(b,mat,line,r,closed=false,segments=0,n=6){
   const path=new T.CatmullRomCurve3(line.map(v=>new T.Vector3(...v)),closed);
   piece(b,new T.TubeGeometry(path,segments||Math.max(4,line.length*2),r,n,closed),mat);
 }
 function finishSuit(){
   const skeleton=new T.Skeleton(bones),g=new T.BufferGeometry();g.name='霜晶 · 冬装与身体';
   g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
   g.setAttribute('normal',new T.Float32BufferAttribute(norm,3));
   g.setAttribute('tint',new T.Float32BufferAttribute(color,3));
   g.setAttribute('finish',new T.Float32BufferAttribute(finish,3));
   g.setAttribute('skinIndex',new T.Uint16BufferAttribute(joints,4));
   g.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4));
   g.setIndex(indices);g.computeBoundingSphere();
   const blink={value:0};
   const surface=new T.ShaderMaterial({
    transparent:true,depthWrite:false,depthFunc:T.EqualDepth,
    uniforms:{night,blink},vertexShader:`
     #include <common>
     #include <skinning_pars_vertex>
     #include <logdepthbuf_pars_vertex>
     uniform float blink;
     attribute vec3 tint,finish;
     varying vec3 base,features,N,V,rest;
     void main(){
       #include <skinbase_vertex>
       #include <beginnormal_vertex>
       #include <skinnormal_vertex>
       #include <begin_vertex>
       if(finish.z<-.5)transformed.y=mix(transformed.y,1.498,blink*.92);
       #include <skinning_vertex>
       #include <project_vertex>
       #include <logdepthbuf_vertex>
       N=normalMatrix*objectNormal;V=-mvPosition.xyz;rest=position;
       base=tint;features=finish;
     }`,
     fragmentShader:`
     #include <common>
     #include <logdepthbuf_pars_fragment>
     varying vec3 base,features,N,V,rest;
     uniform float night;
     void main(){
       #include <logdepthbuf_fragment>
       vec3 n=normalize(N),v=normalize(V);
       vec3 w=inverseTransformDirection(n,viewMatrix);
       float fres=pow(1.-clamp(dot(n,v),0.,1.),2.35);
       float key=max(dot(w,normalize(vec3(-.46,.82,.36))),0.);
       float bounce=.5+.5*w.y;
       float cloth=max(0.,features.z);
       float frost=1.-smoothstep(.71,.96,features.x);
       vec3 sky=mix(vec3(.36,.51,.82),vec3(.96,1.10,1.18),bounce);
       vec3 light=sky*mix(1.04,.64,night)+vec3(1.,.75,.56)*(.30+.58*key);
       float spec=pow(max(0.,dot(n,normalize(v+vec3(-.32,.83,.55)))),25.);
       vec3 hex=base*(light+features.y+.08*frost);
       float wt=1.-smoothstep(.0018,.008,fwidth(rest.y));
       hex*=1.+.055*cloth*wt*sin(rest.y*807.+.23*sin(rest.x*1310.));
       hex+=vec3(.38,.84,1.25)*(.17+night*.94)*fres*(.12+.87*frost);
       hex+=vec3(1.,.86,.6)*(.045+.14*frost)*spec;
       hex+=vec3(.026,.093,.135)*frost*(.7+night*.5)*(.45+.55*sin(12.*rest.y));
       gl_FragColor=vec4(hex,min(.99,features.x+fres*.44));
       #include <tonemapping_fragment>
       #include <colorspace_fragment>
     }`
   });
   const pre=surface.clone();pre.depthFunc=T.LessEqualDepth;pre.depthWrite=true;pre.colorWrite=false;pre.uniforms=surface.uniforms;
   const layers=[pre,surface].map((m,i)=>{
     const skin=new T.SkinnedMesh(g,m);skin.name=i?'霜晶 · 透光':'霜晶 · 表面深度';
     root.add(skin);skin.bind(skeleton,new T.Matrix4());skin.frustumCulled=false;
     skin.renderOrder=21012+i;return skin;
   });
   return {layers,skeleton,blink,vertices:pos.length/3,triangles:indices.length/3,joints:bones.length};
 }
 return {bone,piece,oval,cord,panel,finishSuit};
}
