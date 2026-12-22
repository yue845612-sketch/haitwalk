// Horizontal metres east/north, vertical metres up. One 10 m grid of static
// proxies for the browser aim arc and the server's sub-stepped snowballs.
export function createSolid(data,trees,willows){
 const grid=new Map(),cell=n=>Math.floor(n/10),key=(x,y)=>x*512+y;
 function index(x0,x1,y0,y1,fn){
   for(let i=cell(x0);i<=cell(x1);i++)for(let j=cell(y0);j<=cell(y1);j++){
     const k=key(i,j);
     if(!grid.has(k))grid.set(k,[]);
     grid.get(k).push(fn);
   }
 }
 function poly(rings,fn){
   const xs=rings[0].map(p=>p[0]),ys=rings[0].map(p=>p[1]);
   const l=Math.min(...xs),r=Math.max(...xs),b=Math.min(...ys),t=Math.max(...ys);
   function contains(points,x,y){
     let inside=false;
     for(let i=0,j=points.length-1;i<points.length;j=i++){
       const a=points[i],v=points[j];
       if((a[1]>y)!==(v[1]>y)&&x<a[0]+(v[0]-a[0])*(y-a[1])/(v[1]-a[1]))inside=!inside;
     }
     return inside;
   }
   index(l,r,b,t,(x,y,h)=>{
     if(x<l||x>r||y<b||y>t)return false;
     const test=fn(x,y,h);
     if(!test||!contains(rings[0],x,y))return false;
     for(let i=1;i<rings.length;i++)if(contains(rings[i],x,y))return false;
     return test;
   });
 }
 for(const rings of data.groundOpenings)poly(rings,()=> 'ramp');
 for(const a of data.floors)poly(a.rings,(x,y,h)=>h>=(a.bottom??-100)-.2&&h<=(a.plane?a.plane[0]*x+a.plane[1]*y+a.plane[2]:a.h));
 for(const a of data.guards)poly(a.rings,(x,y,h)=>h<=a.top&&h+.22>=a.bottom);
 for(const rings of [...data.map.building,...data.map.library])poly(rings,(_x,_y,h)=>h<19&&h>=-.05);
 for(const [x,y,u,v,r,h] of data.perimeterCamera){
   const dx=u-x,dy=v-y,rr=r+.06;
   index(Math.min(x,u)-rr,Math.max(x,u)+rr,Math.min(y,v)-rr,Math.max(y,v)+rr,(e,n,z)=>{
     if(z>h)return false;
     const f=Math.max(0,Math.min(1,((e-x)*dx+(n-y)*dy)/(dx*dx+dy*dy)));
     return (x+dx*f-e)**2+(y+dy*f-n)**2<=rr*rr;
   });
 }
 function trunk(x,y,z,r,h){
   index(x-r,x+r,y-r,y+r,(e,n,a)=>a<=z+h&&a>=z-.2&&(e-x)**2+(n-y)**2<r*r);
 }
 for(const [x,y,z,d,h] of trees)trunk(x,y,z,Math.min(.47,.12+d*.047),h*.64);
 for(const [x,y] of willows)trunk(x,y,0,.34,4.2);
 return function solid(e,n,h){
   let ground=h<=data.ground;
   const items=grid.get(key(cell(e),cell(n)));
   if(items)for(const test of items){
     const hit=test(e,n,h);
     if(hit==='ramp')ground=false;
     else if(hit)return true;
   }
   return ground;
 };
}
