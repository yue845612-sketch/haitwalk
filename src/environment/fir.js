import * as T from 'three';
import {TAU,dice,tint,Workbench} from './atelier.js';

const V=(x,y,z)=>new T.Vector3(x,y,z),up=V(0,1,0);
const ca=Math.cos,sa=Math.sin;
export const polar=(a,y,r)=>[sa(a)*r,y,ca(a)*r];

// A handmade four-swatch needle atlas. Each bough has a dark petiole,
// paired shoots and individual needles, with clumps on the upper tier.
export function spruceMaterial(cinema){
 const atlas=document.createElement('canvas');atlas.width=atlas.height=1024;
 const ctx=atlas.getContext('2d'),rnd=dice(75121);
 const stroke=(a,b,c,r)=>{
   ctx.lineWidth=r;ctx.strokeStyle=c;ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.stroke();
 };
 ctx.lineCap='round';
 for(let t=0;t<4;t++){
   ctx.save();ctx.translate((t%2)*512,Math.floor(t/2)*512);
   ctx.beginPath();ctx.rect(1,1,510,510);ctx.clip();
   const dark=['#0e3530','#1a483d','#1c5645','#255846'];
   const fresh=['#27745a','#4c8c63','#639477','#729f89'];
   const trunk=x=>[254+14*Math.sin(x*5+t)+7*Math.sin(x*10),485-441*x];
   let last=trunk(0);
   for(let i=1;i<=18;i++){const p=trunk(i/18);stroke(last,p,'#66442d',10-i*.45);last=p}
   function twig(a,b,z,snow){
     const angle=Math.atan2(b[1]-a[1],b[0]-a[0]),L=Math.hypot(b[1]-a[1],b[0]-a[0]);
     const track=x=>[a[0]+(b[0]-a[0])*x+sa(x*4)*z*4,a[1]+(b[1]-a[1])*x+ca(x*4)*z*6];
     stroke(a,b,dark[t],6.3);
     for(let j=0;j<36;j++){
        const u=j/36,k=j%2?1:-1;
        const root=track(u),th=angle+k*(.47+.5*rnd()-.23*u);
        const l=(.69+rnd()*.61)*(28-u*9)*Math.min(1,.4+L/135);
        let color=rnd()<.45?fresh[t]:dark[t];
        if(rnd()<.18)color=u<.41?'#315f4e':'#68a082';
        if(snow&&rnd()<.78)color=['#adc4cb','#dbe5ed','#86a5b0','#95b3c1'][Math.floor(rnd()*4)];
        stroke(root,[root[0]+ca(th)*l,root[1]+sa(th)*l],color,1.6+rnd()*2.3);
     }
     if(snow){
       let length=.58+rnd()*.36;
       for(let j=0;j<18;j++){
         const p=track(length*j/18),r=4+rnd()*9;
         ctx.fillStyle=j%4?'#cee0e9':'#f3f7fc';
         ctx.beginPath();ctx.ellipse(p[0],p[1],r*1.57,r,angle,0,TAU);ctx.fill();
       }
     }
   }
   for(let i=0;i<14;i++)for(const sign of [1,-1]){
     const h=(i+rnd()*.38)/15.6;
     const start=trunk(h),m=(.78+.28*rnd())*(1-h)**.72;
     const tip=[start[0]+sign*192*m,start[1]-(91+51*rnd())*m];
     for(let j=0;j<6;j++){
       const f=j/7,side=j%2?-1:1;
       const pt=[start[0]+(tip[0]-start[0])*f,start[1]+(tip[1]-start[1])*f];
       twig(pt,[pt[0]+sign*(43+side*26)*m,pt[1]-(63-side*52)*m],sign,t>=2&&rnd()<(t===2?.18:.51));
     }
     twig(start,tip,sign,t>=2&&rnd()<(t===2?.45:.76));
   }
   twig(trunk(.74),trunk(1),1,t>=2);
   ctx.restore();
 }
 const map=new T.CanvasTexture(atlas);
 map.colorSpace=T.SRGBColorSpace;map.flipY=false;map.anisotropy=4;map.name='冷杉 · 叶片与雪绒';
 const mat=new T.MeshStandardMaterial({map,color:0xffffff,alphaTest:.35,roughness:.91,side:T.DoubleSide,vertexColors:true});
 mat.name='冷杉 · 分枝';
 mat.onBeforeCompile=s=>{
    s.uniforms.dusk=cinema.dusk;
    s.vertexShader='attribute float candle; varying float amber;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n amber=candle;');
    s.fragmentShader='uniform float dusk;varying float amber;\n'+s.fragmentShader.replace('#include <normal_fragment_begin>',T.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;','')).replace('#include <opaque_fragment>',`
      outgoingLight+=dusk*diffuseColor.rgb*(vec3(.065,.096,.105)+vec3(1.22,.458,.071)*amber);
      outgoingLight+=vec3(.012,.042,.024)*(.48+amber*.21);
      #include <opaque_fragment>`);
 };
 return mat;
}

function boughs(big,mat,seed){
 const rnd=dice(seed),p=[],normals=[],tex=[],color=[],indices=[],lights=[];
 // A raked central rachis carries a row of side branches. Both its cross
 // section and the tilt of consecutive fans vary along the bent spine.
 function spray(start,tip,r,twist,kind,light,v,fold=0){
   const d=tip.clone().sub(start),out=d.clone().normalize(),side=V(out.z,0,-out.x).normalize().applyAxisAngle(out,twist);
   const n=up.clone().multiplyScalar(.59).addScaledVector(out,.51).normalize();
   const count=big?3:2;
   let base=p.length/3;
   for(let j=0;j<=count;j++){
     const f=j/count;
     const mid=start.clone().addScaledVector(d,f);mid.y+=sa(f*Math.PI)*fold;
     for(const e of [-1,1]){
       const pt=mid.clone().addScaledVector(side,e*r*(1-.15*f));
       const n1=n.clone().addScaledVector(side,e*.35).normalize();
       p.push(pt.x,pt.y,pt.z);normals.push(n1.x,n1.y,n1.z);
       tex.push((kind%2+(e===1?.995:.005))*.5,(Math.floor(kind/2)+.99-.98*f)*.5);
       const shade=v*(.62+.42*f);
       color.push(shade,shade,shade);lights.push(light*(.38+.62*f));
     }
     if(j){
       const i=base+2*j;
       indices.push(i-2,i,i-1,i-1,i,i+1);
     }
   }
 }
 const tiers=big?23:18;
 for(let i=0;i<tiers;i++){
    const t=i/(tiers-1),Y=1.8+14.20*t,rad=.35+5.0*Math.pow(1.-t,.88);
    const count=Math.floor((big?13:9)+(big?20:14)*(1-t));
    const offset=rnd()*TAU;
    for(let arm=0;arm<count;arm++){
       const a=(arm+.22*rnd())*TAU/count+offset;
       const fwd=V(sa(a),0,ca(a)),side=V(ca(a),0,-sa(a));
       const L=rad*(.85+rnd()*.21),bend=(rnd()-.5)*.172;
       const height=Y+.32*(rnd()-.5),droop=(.74+rnd()*.51)*(1-t)-.40*t;
       const tilt=rnd()*.6-.3;
       function get(u){
         const B=fwd.clone().multiplyScalar(u*L);
         B.addScaledVector(side,bend*u*u*L);
         B.y=height-droop*u+.42*(u**5)*(.78+rnd()*.31)+.16*Math.sin(4*u);
         return B;
       }
       const rays=big?Math.floor(4+rad*.81):4,glint=rnd()<.22?.6+rnd()*.53:.10+rnd()*.25;
       const a0=get(.005),a1=get(.76);
       spray(a0,a1,.26+rad*.112,tilt,0,.08,.53,.06);
       spray(a0,get(.9),.26+rad*.118,1.17,0,.15,.45,.06);
       for(let j=0;j<rays;j++){
          const u=.17+.78*j/rays;
          const base=get(u),length=(.27+rad*.16)*(.8+.32*rnd())*(1.25-u*.41);
          for(let e of [-1,1]){
            const tip=get(Math.min(1.08,u+.185));
            tip.addScaledVector(side,e*(.51+rnd()*.49)*length);
            tip.y+=.19*length*(rnd()-.75)+tilt*e*length*.33;
            tip.addScaledVector(fwd,.082);
            const dust=rnd()<.44&&j>=rays*.31?2+(rnd()<.24?1:0):Math.floor(2*rnd());
            spray(base,tip,.15+length*.284,tilt+e*(.18+rnd()*.83),dust,glint,.80+rnd()*.39,.026+length*.083);
            if(big&&j>1&&rnd()<.55){
               tip.y+=.18+length*.25;
               spray(base,tip,.145+length*.189,e*1.31,rnd()<.18?2:1,glint,.83+rnd()*.26,.07);
            }
          }
       }
       spray(get(.65),get(1.023),.17+rad*.075,tilt,rnd()<.50?2:1,glint,1.02,.053);
    }
 }
 const g=new T.BufferGeometry();
 for(const [k,a,n] of [['position',p,3],['normal',normals,3],['color',color,3],['uv',tex,2],['candle',lights,1]])
    g.setAttribute(k,new T.Float32BufferAttribute(a,n));
 g.setIndex(indices);g.computeBoundingSphere();
 const o=new T.Mesh(g,mat);o.name='欧洲冷杉 · 交错枝层';o.receiveShadow=true;o.castShadow=true;
 return o;
}

export function star(b,x,y,z,r,rot=0,scaleLight=1){
 b.at([x,y,z],[0,rot,0],r,()=>{
    const shape=[];
    for(let i=0;i<10;i++){
      const t=TAU*i/10,L=i%2?.435:1;
      shape.push([sa(t)*L,ca(t)*L,.0]);
    }
    const rim=shape.concat([shape[0]]);
    for(let i=0;i<10;i++){
       const a=rim[i],z=rim[i+1];
       b.fabricStrip([[a,[0,0,.335]],[z,[0,0,.335]]],tint(i%2?0xffa128:0xffec9b,i%2?1.9:4.1),'bulb');
       b.fabricStrip([[z,[0,0,-.335]],[a,[0,0,-.335]]],tint(i%2?0xffd75a:0xff9924,2.4),'bulb');
       b.link(a,z,.024,tint(0xffef99,4),'bulb');
       if(!(i%2))b.lamp(a,.61,0xffdc86,1.31,.62);
    }
    b.lamp([0,0,0],5.88*scaleLight,0xffbd43,1.34,1.22);
 });
}

const baubles=[0xc41126,0xe3152b,0x99021d,0xf2aa24,0xffd473,0xf9dfb6,0xc6041f,0xffbe25,0xb92a21,0xf7e5c6];
export function tree(palette,beads,needle,hero,seed=1225){
 const b=new Workbench('冷杉 · '+(hero?'河工星愿':'冬青'),palette,beads,seed),rnd=b.rnd;
 b.custom(boughs(hero,needle,seed+8080));
 b.piece('brass','home',[0,8,0],[.36,16,.36],0x583b29);
 b.piece('pot','home',[0,.29,0],[2.83,.60,2.83],0x7e1b23);
 for(const h of [.09,.52])b.piece('pot','metal',[0,h,0],[2.88,.056,2.88],0xe5a955);
 const radius=y=>.38+5.0*Math.pow(Math.max(0,(16.38-y)/15),.88);
 const turns=hero?12:7,total=hero?660:235;
 let previous;
 for(let i=0;i<total;i++){
    const t=i/total,a=t*TAU*turns+.68,h=1.34+14.46*t+.25*sa(a*6.15)*(.97-.54*t);
    const off=radius(h)*(.97+.027*ca(a*3.)),p=polar(a,h,off+.063);
    if(previous)b.link(previous,p,.010,0x7d5920,'metal','rod',true);previous=p;
    const c=rnd()<.18?0xffebae:rnd()<.047?0xff4126:0xffb43f;
    b.ball(p,hero?.045:.063,tint(c,3.2),'bulb','pearl',null,true);
    b.lamp(p,(hero?.56:.93)*(.76+rnd()*.69),c,(hero?1.04:.80)+rnd()*.97,i%13?.064:.54);
 }
 for(let i=0;i<(hero?1070:320);i++){
    const y=1.18+14.6*(1-Math.sqrt(rnd())),a=rnd()*TAU;
    const p=polar(a,y,radius(y)*(.71+.31*rnd()));
    b.lamp(p,(hero?.21:.53)+rnd()*(hero?.29:.36),rnd()<.094?0xff3624:rnd()<.12?0xfff0b7:0xffac3b,.92+1.26*rnd(),.14);
 }
 const coils=hero?4.74:3.49;
 for(const [a1,a2,c,mat] of [[-.128,.128,0xac1221,'home'],[-.145,-.105,0xf6b547,'metal'],[.102,.146,0xf6b547,'metal']]){
    const strip=[];
    for(let i=0;i<=504;i++){
       const t=i/504,a=TAU*coils*t-.82,y=1.5+13.7*t+(.29-.125*t)*ca(a*4.57);
       const r=radius(y)*(.977+.027*ca(3.*a))+.035;
       strip.push([a1,a2].map(d=>polar(a,y+d*(1.10-t*.59),r-.39*d+.02*ca(12*a))));
    }
    b.fabricStrip(strip,c,mat);
 }
 const levels=hero?12:8;
 for(let i=0;i<levels;i++){
   const y=1.62+13.57*i/levels;
   const n=Math.ceil(radius(y)*(hero?4.14:2.86));
   const phase=rnd()*TAU;
   for(let j=0;j<n;j++){
      const a=phase+TAU*(j+.44*rnd())/n,h=y+.71*rnd()-.1;
      const r=(.132+rnd()*.137)*(1.-y*.016)*(hero?1:1.31);
      let loc=polar(a,h,radius(h)*(.932+.054*rnd())+r*.53);
      const c=baubles[Math.floor(rnd()*baubles.length)];
      b.ball(loc,r,c,'jewel',hero?'ball':'pearl');
      if(hero){
       const cap=[loc[0],h+r*1.10,loc[2]];
       b.piece('rod','metal',cap,[r*.23,r*.24,r*.23],0xffd788,null,true);
       b.link(cap,polar(a,h+r*2.12,radius(h)*.83),.009,0xb68640,'metal','rod',true);
      }
   }
 }
 star(b,0,17.37,0,1.134,hero?.34:.0);
 b.piece('rod','metal',[0,16.35,0],[.041,1.4,.041],0xe49623);
 return b.finish();
}
