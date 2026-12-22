function pathOf(polygons) {
  const path = new Path2D();
  for (const rings of polygons) for (const ring of rings) {
    for (let i=0;i<ring.length;i++) {
      const [e,n]=ring[i];
      if(i===0)path.moveTo(e,-n);else path.lineTo(e,-n);
    }
    path.closePath();
  }
  return path;
}

export function createWalkMap(canvas, data, schedule) {
  const ctx=canvas.getContext('2d');
  const layers=Object.fromEntries(Object.entries(data.map).map(([k,v])=>[k,pathOf(v)]));
  const openIron=new Path2D(), masonry=new Path2D();
  for(const s of data.perimeterSegments){
    const path=s.kind==='brick'?masonry:openIron;path.moveTo(s.a[0],-s.a[1]);path.lineTo(s.b[0],-s.b[1]);
  }
  const route=new Path2D();
  for(const leg of data.routes)leg.forEach(([e,n],i)=>i?route.lineTo(e,-n):route.moveTo(e,-n));
  const style={boundary:'#dce5d2',green:'#c7dabd',track_apron:'#c89983',court_apron:'#7ca990',pitch:'#a8c5b1',hardcourt:'#799aad',plaza:'#e7d7b3',track:'#c18770',water:'#8dbfc4',path:'#ede2c9',court_access:'#e1ded2',road:'#f7f4e5',bridge:'#e4c293',building:'#c1b39c',library:'#59796c'};
  const bounds=data.map.boundary[0][0], xs=bounds.map(p=>p[0]), ns=bounds.map(p=>p[1]);
  const west=Math.min(...xs),east=Math.max(...xs),south=Math.min(...ns),north=Math.max(...ns);
  const button=document.getElementById('map-scale'), detail=document.getElementById('walk-map');
  let whole=false;
  button.onclick=()=>{whole=!whole;button.textContent=whole?'附近':'全图';button.setAttribute('aria-label',whole?'显示附近路线':'显示全图路线');schedule();};
  detail.addEventListener('toggle',schedule);
  function draw(state,yaw) {
    if(!detail.open || !ctx)return;
    const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;
    const dpr=Math.min(devicePixelRatio||1,2);
    if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){
      canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
    }
    const scale=whole?Math.min((w-12)/(east-west),(h-14)/(north-south)):w/55;
    const ce=whole?(west+east)/2:state.e, cn=whole?(north+south)/2:state.n;
    const tx=w/2-scale*ce,ty=h/2+scale*cn;
    ctx.setTransform(dpr,0,0,dpr,0,0);ctx.fillStyle='#f1f0e7';ctx.fillRect(0,0,w,h);
    ctx.save();ctx.translate(tx,ty);ctx.scale(scale,scale);
    for(const [kind,color] of Object.entries(style)){
      if(!layers[kind])continue;
      ctx.fillStyle=color;ctx.fill(layers[kind],'evenodd');
      if(kind==='boundary' || kind==='water'){
        ctx.strokeStyle=kind==='water'?'#659da4':'#a6b69e';ctx.lineWidth=.8/scale;ctx.stroke(layers[kind]);
      }
    }
    ctx.lineWidth=(whole?1.45:2)/scale;
    ctx.strokeStyle='#476356';ctx.stroke(openIron);
    ctx.strokeStyle='#9a6749';ctx.stroke(masonry);
    ctx.lineJoin='round';ctx.lineCap='round';ctx.strokeStyle='#fffaf0';ctx.lineWidth=3.7/scale;ctx.stroke(route);
    ctx.setLineDash([4/scale,3/scale]);ctx.strokeStyle='#945732';ctx.lineWidth=1.9/scale;ctx.stroke(route);ctx.restore();
    ctx.lineJoin='round';ctx.font='600 10px "Microsoft YaHei", sans-serif';ctx.textBaseline='middle';
    const px=tx+scale*state.e, py=ty-scale*state.n;
    const occupied=[[px-7,py-8,px+7,py+7],[w-25,0,w,19],[0,h-17,50,h]];
    for(const s of data.stops){
      const x=tx+scale*s.en[0],y=ty-scale*s.en[1],text=s.name;
      const width=ctx.measureText(text).width;
      if(x<3||x>w-4||y<8||y>h-9)continue;
      ctx.fillStyle='#6a6251';ctx.beginPath();ctx.arc(x,y,2.1,0,Math.PI*2);ctx.fill();
      for(const [lx,ly] of [[x+7,y],[x-width-6,y],[x+4,y-12],[x-width-4,y+12]]){
        const box=[lx-2,ly-6,lx+width+2,ly+6];
        if(box[0]<1||box[1]<1||box[2]>w-1||box[3]>h-1)continue;
        if(occupied.some(b=>b[0]<box[2]&&b[2]>box[0]&&b[1]<box[3]&&b[3]>box[1]))continue;
        occupied.push(box);ctx.lineWidth=3;ctx.strokeStyle='#faf9ed';ctx.strokeText(text,lx,ly);ctx.fillText(text,lx,ly);break;
      }
    }
    ctx.save();ctx.translate(px,py);ctx.rotate(-yaw);ctx.beginPath();ctx.moveTo(0,-8);ctx.lineTo(5.6,5.5);
    ctx.lineTo(0,3);ctx.lineTo(-5.6,5.5);ctx.closePath();ctx.lineWidth=2.4;ctx.strokeStyle='#fffefa';ctx.stroke();
    ctx.fillStyle='#075e58';ctx.fill();ctx.restore();
    const bar=whole?20:10;
    ctx.fillStyle='#faf9eced';ctx.fillRect(3,h-16,bar*scale+10,14);
    ctx.strokeStyle='#354b41';ctx.fillStyle='#354b41';ctx.lineWidth=1;
    ctx.beginPath();ctx.moveTo(7,h-7);ctx.lineTo(7,h-4);ctx.lineTo(7+bar*scale,h-4);ctx.lineTo(7+bar*scale,h-7);ctx.stroke();
    ctx.font='9px sans-serif';ctx.fillText(bar+' m',8,h-10);
  }
  return {draw};
}
