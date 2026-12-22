import * as T from 'three';

const PI=Math.PI, TAU=2*PI;
function bevelBox(size,r){
  const g=new T.BoxGeometry(1,1,1,3,3,3),{position,normal}=g.attributes;
  const corner=new T.Vector3(),n=new T.Vector3();
  const edge=size.map(d=>d*.5-r);
  for(let i=0;i<position.count;i++){
    corner.fromBufferAttribute(position,i);
    for(let j=0;j<3;j++){
      const x=corner.getComponent(j);
      corner.setComponent(j,Math.sign(x)*edge[j]);
      n.setComponent(j,Math.abs(x)>.3?Math.sign(x):0);
    }
    corner.addScaledVector(n.normalize(),r);
    position.setXYZ(i,corner.x,corner.y,corner.z);
    normal.setXYZ(i,n.x,n.y,n.z);
  }
  return g;
}
// Bake pieces in local space. A whole prop, including its trim, costs one
// draw call. Only the lid is separate so it can spring off when unwrapped.
function parts(){
  const pos=[],normal=[],rgb=[],indices=[];
  function add(geo,hex,p=[0,0,0],rotation=[],shine=1){
    geo.applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(...rotation)));
    geo.translate(...p);
    const {position:a,normal:b}=geo.attributes,col=new T.Color(hex).multiplyScalar(shine);
    const start=pos.length/3;
    for(let i=0;i<a.count;i++){
      pos.push(a.getX(i),a.getY(i),a.getZ(i));
      normal.push(b.getX(i),b.getY(i),b.getZ(i));
      rgb.push(col.r,col.g,col.b);
    }
    for(let i=0;i<(geo.index?.count??a.count);i++)indices.push(start+(geo.index?geo.index.getX(i):i));
    geo.dispose();
  }
  const round=(p,r,c,rot=[],n=14,v=1)=>add(new T.SphereGeometry(1,n,Math.max(5,Math.round(n*.7))).scale(...r),c,p,rot,v);
  const block=(p,r,c,b=.006,rot=[],v=1)=>add(b?bevelBox(r,b):new T.BoxGeometry(...r),c,p,rot,v);
  const line=(points,r,c,n=10)=>add(new T.TubeGeometry(new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p))),n,r,6),c);
  function star(p,r,c,rot=[],v=1){
    const shape=new T.Shape();
    for(let i=0;i<8;i++){
      const a=i*PI/4,d=i%2?r*.31:r;
      shape[i?'lineTo':'moveTo'](d*Math.sin(a)*.85,d*Math.cos(a));
    }
    shape.closePath();
    add(new T.ExtrudeGeometry(shape,{depth:.003,bevelEnabled:false}),c,p,rot,v);
  }
  function finish(){
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    geo.setAttribute('normal',new T.Float32BufferAttribute(normal,3));
    geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
    geo.setIndex(indices);geo.computeBoundingSphere();
    return geo;
  }
  return {add,round,block,line,star,finish};
}

// A woven strip following a teardrop path; its narrower inner face is a
// little darker than the outside of the loop. Round piping catches the sun.
function ribbon(part,side,paper,highlight){
  const path=new T.CatmullRomCurve3([[.003,.115,0],[.100,.207,.005],[.188,.206,0],
    [.202,.155,-.002],[.153,.121,0],[.072,.119,0],[0,.091,.001]]
    .map(([x,y,z])=>new T.Vector3(side*x,y,z)));
  const edges=[[],[]],points=[],indices=[],steps=20;
  for(let i=0;i<=steps;i++){
    const t=i/steps,p=path.getPoint(t);
    const w=.025+.016*Math.sin(PI*t),twist=Math.sin(t*TAU)*.27;
    const normal=path.getTangent(t).cross(new T.Vector3(0,0,1)).normalize();
    for(let j=0;j<2;j++){
      const sign=j*2-1;
      const v=p.clone().addScaledVector(normal,sign*twist*w);
      v.z+=sign*w;points.push(...v.toArray());edges[j].push(v.toArray());
    }
    if(i<steps){
      const n=i*2;indices.push(n,n+2,n+1,n+1,n+2,n+3);
    }
  }
  for(let j=0;j<2;j++){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(points,3));
    g.setIndex(j?indices.slice().reverse():indices);g.computeVertexNormals();
    part.add(g,paper,[0,0,0],[],j?.94:1.35);
  }
  for(const edge of edges)part.line(edge,.0029,highlight,20);
}

const wrap=[
  [0xa51336,0xdb284c,0xffb43c,0xffedaf],
  [0x075d61,0x159475,0xffbc48,0xfff0c8],
  [0x1b326f,0x3957aa,0xf2b88f,0xfff2ce],
  [0x9e466e,0xc87794,0xffdea5,0xfff3d9]
];
export const variants=wrap.length;

// Each unlock has a hat silhouette or a tiny enamel pin, visible in front
// and from the follow camera. All copies of a given look share this buffer.
export function ornament(index){
  const p=parts(),cream=0xffebc2,gold=0xffaf29,rose=0xd4244d,leaf=0x189463;
  for(const side of [-1,1]){
    const at=(x,y,z)=>[x,y,side*z];
    const pin=(x,y,z,r,c)=>p.star(at(x,y,z),r,c,[0,side===1?0:PI,0],1.75);
    switch(index){
      case 1:{
        for(const [x,y,a] of [[-.155,.193,.42],[-.105,.19,-.69],[-.164,.146,1.29]]){
          p.round(at(x,y,.116),[.021,.052,.012],leaf,[0,0,a],9);
        }
        for(const [x,y] of [[-.123,.13],[-.15,.132],[-.134,.155]]){
          p.round(at(x,y,.137),[.019,.019,.019],rose,[],9,1.3);
          p.round(at(x-.004,y+.006,.154),[.005,.005,.003],cream,[],6);
        }
        break;
      }
      case 2:{
        const twig=(path,r)=>p.line(path.map(([x,y])=>[x*side,y,.022]),r,0x9d5125,8);
        twig([[.109,.134],[.169,.189],[.198,.265],[.239,.296]],.017);
        twig([[.185,.23],[.225,.227],[.269,.256]],.013);
        twig([[.201,.264],[.189,.29],[.192,.324]],.012);
        for(const [x,y,r] of [[.239,.296,.017],[.269,.256,.013],[.192,.324,.012]])
          p.round([x*side,y,.022],[r,r,r],gold,[],8,1.4);
        p.round([side*.153,.158,.016],[.025,.044,.034],0xcb7740,[0,0,-side*.95],10);
        break;
      }
      case 3:{
        for(const s of [-1,1]){
          p.round(at(-.129+s*.019,.138,.129),[.026,.048,.018],0xff5384,[0,0,-s*.68],13,1.2);
        }
        pin(-.11,.151,.147,.015,cream);break;
      }
      case 4:{
        const pts=[];
        for(let j=0;j<=14;j++){
          const a=(.30+.10*j)*PI;
          pts.push(at(-.113+Math.cos(a)*.045,.14+Math.sin(a)*.045,.143));
        }
        p.line(pts,.012,gold,16);pin(-.091,.143,.146,.035,cream);
        break;
      }
      case 5:{
        p.round([side*.154,.201,.003],[.063,.069,.038],0x914e31,[0,0,-side*.40],15);
        for(const s of [-1,1])p.round([side*.154,.205,.003+s*.03],[.039,.042,.012],0xfbb775,[0,0,-side*.4],13);
        break;
      }
      case 6:{
        for(let j=0;j<6;j++){
          const a=j*TAU/6,x=Math.cos(a),y=Math.sin(a);
          p.round(at(.114+.026*x,.136+.026*y,.157),[.028,.008,.006],0x8deaff,[0,0,a],9,1.45);
          p.round(at(.114+.050*x,.136+.050*y,.157),[.01,.011,.009],0xf5fcff,[],7,1.84);
        }
        p.round(at(.114,.136,.158),[.021,.021,.015],0x53b6e5,[],9);
        pin(.114,.136,.171,.017,0xc4ffff);break;
      }
      case 7:{
        for(const [x,y,z] of [[-.146,.143,.12],[-.108,.136,.141],[-.122,.105,.145]]){
          p.round(at(x,y,z),[.027,.027,.027],0x2549a2,[],10);
          pin(x,y+.005,z+.027,.011,0x82b2ff);
        }
        p.round(at(-.148,.188,.114),[.014,.036,.008],leaf,[0,0,.45],9);
        p.round(at(-.098,.18,.136),[.014,.036,.008],0x87cd53,[0,0,-.86],9);
        break;
      }
      case 8:{
        p.round(at(-.13,.146,.12),[.053,.048,.046],0xff820d,[],14,1.4);
        p.round(at(-.144,.153,.161),[.012,.008,.005],0xffcf53,[],7);
        p.round(at(-.101,.191,.13),[.014,.042,.012],leaf,[0,0,-1.25],9);
        p.round(at(-.139,.205,.13),[.012,.027,.008],0x77c864,[0,0,.51],9);
        break;
      }
      case 9:{
        for(let i=0;i<3;i++){
          const x=(.187-.005*i)*side;
          p.round([x,.13+.035*i,.014],[.066,.023,.028],[0x6bd7d0,0x77f3df,0xf3fff8][i],[0,0,side*(.18+i*.28)],10);
        }
        for(const s of [-1,1])p.round([.149*side,.126,.014+s*.053],[.024,.021,.024],0x936bff,[],10);
        break;
      }
      case 10:{
        if(side<0)break;
        p.add(new T.CylinderGeometry(.142,.13,.04,24),gold,[0,.207,.046]);
        p.add(new T.CylinderGeometry(.142,.14,.01,24),cream,[0,.198,.046]);
        for(let i=0;i<10;i++){
          const a=TAU*i/10,u=Math.sin(a),v=Math.cos(a),h=i%2?.045:.085;
          p.add(new T.ConeGeometry(.041,h,4),gold,[u*.129,.224+h*.5,.046+v*.129],[0,a,0],1.5);
          p.round([u*.129,.224+h,.046+v*.129],[.012,.012,.012],cream,[],7,1.8);
          p.round([u*.14,.214,.046+v*.14],[.013,.013,.013],i%2?rose:0x2267bc,[],7);
        }
        break;
      }
    }
  }
  return p.finish();
}

export function present(variant){
  const [dark,light,gold,ivory]=wrap[variant];
  const body=parts(),lid=parts();
  body.block([0,.221,0],[.558,.44,.558],dark,.014);
  body.block([0,.05,0],[.562,.017,.562],light,.004);
  body.block([0,.073,0],[.561,.006,.561],gold,0);
  body.block([0,.44,0],[.52,.007,.52],gold,.003,[],1.4);
  body.block([0,.445,0],[.485,.006,.485],ivory,0,[],1.8);
  lid.block([0,.012,0],[.595,.116,.595],light,.016);
  lid.block([0,-.026,0],[.597,.012,.597],gold,.004);
  for(let k=0;k<4;k++){
    const a=k*PI/2,s=Math.sin(a),c=Math.cos(a);
    function place(u,y,r){return [r*s+u*c,y,r*c-u*s]}
    const rot=[0,a,0];
    body.block(place(0,.218,.28),[.086,.43,.008],gold,.003,rot,1.24);
    lid.block(place(0,.012,.299),[.087,.114,.008],gold,.003,rot,1.24);
    for(const side of [-1,1]){
      body.block(place(.035*side,.218,.285),[.004,.43,.003],ivory,0,rot);
      lid.block(place(.035*side,.012,.304),[.004,.113,.003],ivory,0,rot);
      // Tiny stars foil-stamped into all four panels.
      for(const [x,y,r] of [[.139,.241,.041],[.21,.152,.017],[.218,.314,.018],[.09,.132,.009]]){
        body.star(place(side*x,y,.2805),r,r>.03?ivory:gold,rot,1.3);
      }
    }
  }
  for(const a of [0,PI/2]){
    const rot=[0,a,0],y=a?.078:.074;
    lid.block([0,y,0],[.088,.006,.597],gold,.002,rot,1.3);
    for(const side of [-1,1])lid.block([side*Math.cos(a)*.035,y+.004,-side*Math.sin(a)*.035],[.004,.003,.594],ivory,0,rot);
  }
  for(const s of [-1,1]){
    ribbon(lid,s,gold,ivory);
    lid.block([s*.082,.092,.078],[.052,.008,.202],gold,.003,[.04,s*.76,0],1.2);
  }
  lid.block([0,.14,0],[.086,.10,.110],gold,.021,[0,.16,0],1.15);
  lid.star([.005,.142,.056],.043,ivory,[0,.16,0],1.8);
  return {body:body.finish(),lid:lid.finish()};
}

// Each hit grows another part of the snowman. Keep these centre heights in
// step with the local practice collision spheres. Front is -Z like the hero.
export function practicePile(stage){
  const p=parts(),ice=0xd6ebff,coat=0xfff8f0,coal=0x14203c,red=0xc92743;
  const y=[.40,.69,1.03][stage],r=stage===2?.32:.36;
  if(stage===0){
    p.round([0,.044,0],[.38,.109,.36],ice,[],19);
    for(let i=0;i<9;i++){
      const a=i*TAU/9;
      p.round([Math.sin(a)*.299,.05,Math.cos(a)*.291],[.098,.064+.026*Math.cos(4*a),.115],coat,[],10);
    }
  }else{
    p.round([0,stage===1?.247:.397,0],[.472,stage===1?.328:.462,.468],ice,[],26);
    for(const s of [-1,1]){
      p.round([s*.378,.062,.099],[.12,.085,.18],coat,[],12);
    }
    const buttons=stage===1?[[.223,-.469]]:[[.448,-.467],[.65,-.393]];
    for(const [h,z] of buttons){
      p.round([0,h,z],[.041,.040,.022],coal,[],10);
      p.round([-.01,h+.01,z-.02],[.008,.008,.005],0xffb84a,[],6);
    }
  }
  if(stage===2){
    p.round([0,.838,.018],[.367,.356,.342],coat,[],20);
    for(const s of [-1,1]){
      const pts=[[.26,.947,.013],[.50,1.06,.035],[.61,1.18,.078],[.705,1.231,.069]];
      p.line(pts.map(([x,h,z])=>[s*x,h+(s<0?0:(x-.26)*.28),z]),.022,0x673825,9);
      p.line([[s*.54,s<0?1.1:1.17,.047],[s*.61,s<0?1.09:1.16,.06],[s*.659,s<0?1.094:1.186,.06]],.015,0x673825,6);
    }
  }
  p.round([0,y,0],[r,r,r],coat,[],26);
  // Pack a gently domed snow disk on the front. Its lower edge stands
  // proud of the sphere below, keeping every scoring ring unbroken.
  const depth=[.68,1,.99][stage],dome=.40;
  p.round([0,y,-r*depth],[.96*r,.96*r,dome*r],coat,[],32);
  const face=u=>-r*(depth+dome*Math.sqrt(1-(u/.96)**2));
  for(const [relative,thickness,c] of [[.89,.025,0xffbf4e],[.81,.087,red],[.55,.066,red]]){
    p.add(new T.TorusGeometry(relative*r,r*thickness,7,42),c,[0,y,face(relative)]);
  }
  p.round([0,y,face(0)],[.35*r,.35*r,.078*r],0x18436b,[],20);
  p.star([0,y,face(0)-.084*r],r*.285,0xffc854,[0,PI,0],1.85);
  for(const s of [-1,1])p.star([s*.68*r,y,face(.68)-.005],.065*r,0xffb84a,[0,PI-.40*s,0],1.35);
  return p.finish();
}

export function snowman(){
  const p=parts(),ice=0xd6ebff,snow=0xfff8f0,coal=0x14203c,red=0xc92743,
    berry=0x8e182f,gold=0xffb84a,cream=0xffedc2,wood=0x673825,teal=0x123a54;
  p.round([0,.397,0],[.472,.462,.468],ice,[],26);
  p.round([0,.928,-.006],[.384,.39,.39],snow,[],22);
  p.round([0,1.408,-.013],[.304,.294,.305],snow,[],24);
  for(const side of [-1,1]){
    p.round([side*.114,1.438,-.291],[.032,.04,.023],coal,[0,-side*.39,0],11);
    p.round([side*.114-.006,1.453,-.312],[.009,.011,.007],snow,[],7,1.5);
    p.round([side*.17,1.375,-.264],[.043,.019,.009],0xff9a86,[0,-side*.59,0],9);
    const pts=coords=>coords.map(([x,y,z])=>[x*side,y+(side<0?0:(x-.26)*.38),z]);
    p.line(pts([[.26,1.006,.012],[.5,1.093,.044],[.63,1.20,.09],[.744,1.261,.066]]),.023,wood,9);
    p.line(pts([[.49,1.095,.044],[.532,1.19,.048],[.525,1.245,.057]]),.015,wood,6);
    p.line(pts([[.644,1.21,.09],[.693,1.295,.079],[.687,1.33,.07]]),.012,wood,6);
    p.round(pts([[.716,1.267,.071]])[0],[.045,.021,.031],ice,[0,0,.38*side],8);
  }
  for(let i=-2;i<=2;i++){
    const x=i*.048,y=1.287+.009*i*i;
    p.round([x,y,-.013-Math.sqrt(.305**2-x*x-(1.408-y)**2)],[.012,.012,.012],coal,[],7);
  }
  p.add(new T.ConeGeometry(.048,.21,12),0xf3761d,[.006,1.375,-.4],[-PI*.47,0,-.046]);
  for(const [y,z] of [[1.03,-.387],[.866,-.393],[.65,-.393],[.448,-.466]]){
    p.round([0,y,z],[.041,.040,.022],coal,[],10);
    p.round([-.01,y+.01,z-.02],[.008,.008,.005],gold,[],6);
  }
  p.round([0,1.193,0],[.326,.088,.33],berry,[.054,0,.06],25);
  p.round([0,1.234,-.013],[.323,.074,.314],red,[.056,0,-.095],26);
  for(const s of [-1,1]){
    // Folded scarf tails on both sides of the snowman, readable from behind.
    const r=[-.30*s,.52,-.16*s],base=[.194*s,1.04,.31*s];
    p.block(base,[.134,.455,.055],red,.024,r);
    for(const dy of [-.171,-.130]){
      const pos=new T.Vector3(0,dy,0).applyEuler(new T.Euler(...r)).add(new T.Vector3(...base));
      p.block(pos.toArray(),[.136,.020,.058],cream,.006,r);
    }
    p.round([.169*s,1.198,.247*s],[.09,.073,.091],red,[],12);
  }
  // Slightly crooked hat and a pair of matching compass brooches.
  for(const [r0,r1,y,h,c] of [[.337,.334,1.633,.043,teal],[.231,.21,1.737,.188,teal],
    [.22,.215,1.693,.072,red],[.222,.221,1.723,.011,gold],[.228,.235,1.843,.045,ice]]){
    p.add(new T.CylinderGeometry(r0,r1,h,28),c,[-.12*(y-1.63),y,0],[0,0,.12]);
  }
  for(const s of [-1,1]){
    p.round([.053,1.71,s*.216],[.062,.062,.014],berry,[],12);
    p.star([.053,1.71,s*.231],.055,gold,[0,s<0?PI:0,.08],1.9);
  }
  return p.finish();
}
