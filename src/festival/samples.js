// Poses are in the same east/north/metre frame used by the ground walker.
const clamp=(x,lo=0,hi=1)=>Math.min(hi,Math.max(lo,x));
const smooth=x=>(x=clamp(x),x*x*(3-2*x));
const mix=(a,b,t)=>a+(b-a)*t;
const wrap=x=>Math.atan2(Math.sin(x),Math.cos(x));
const round=(x,k=100)=>Math.round(x*k)/k;
export function packPose(g,s,warp){
  // Absolute foot altitude drives both the collision capsule and legacy views.
  const height=clamp(s.airHeight??0,0,10);
  const pose=[round(g.e),round(g.n),round(g.h+height,1000),round(wrap(s.yaw),1000),
    round(clamp(s.speed,0,14)),round(s.ride),round(s.turn),round(s.braking),
    round(s.push),round(s.pedal),warp];
  if(s.airHeight!==undefined)pose.push(round(height,1000));
  return pose;
}

// ~one server tick of delay. Never interpolate across a transfer or chase an
// old frame after a long stall. Derive stride from *rendered* metres travelled.
export function track(){
  const state={phase:0,travel:0,step:0,effort:0,stride:1.4,cycle:0};
  const queue=[];
  let current=null,lastTick=null,landed=-Infinity;
  function append(p,now){
    const prev=queue.at(-1);
    const jump=prev&&(prev.p[10]!==p[10]||
      Math.hypot(p[0]-prev.p[0],p[1]-prev.p[1],p[2]-prev.p[2])>5);
    if(jump){
      queue.length=0;current=null;lastTick=null;landed=-Infinity;
      state.phase=state.travel=state.step=state.effort=0;
    }
    if(queue.length===6)queue.shift();
    queue.push({p,at:now});
    return !!jump;
  }
  function sample(now){
    const t=now-135;
    while(queue.length>1&&queue[1].at<=t)queue.shift();
    const a=queue[0],b=queue[1],out=a.p.slice();
    let airSpeed=0;
    out[11]??=0;
    if(b){
      const window=clamp(b.at-a.at,1,140);
      const u=clamp(1-(b.at-t)/window);
      for(let i=0;i<10;i++)out[i]=mix(a.p[i],b.p[i],u);
      out[11]=mix(out[11],b.p[11]??0,u);
      if(out[11]>0)airSpeed=clamp((b.p[2]-a.p[2])*1000/window,-15,15);
      out[3]=a.p[3]+wrap(b.p[3]-a.p[3])*u;
      // A fresh skateboard kick starts at zero; don't play it backwards.
      if(b.p[8]<a.p[8]-.5)out[8]=u<.5?a.p[8]:b.p[8];
    }else if(t>a.at+110){
      out[4]*=1-smooth((t-a.at-110)/160);
      out[9]*=1-smooth((t-a.at-110)/160);
    }
    const dt=lastTick===null?0:clamp((now-lastTick)/1000,0,.15);
    const metres=current?Math.hypot(out[0]-current[0],out[1]-current[1]):0;
    const [e,n,h,yaw,speed,ride,turn,braking,push,pedal,warp,airHeight]=out;
    if(airHeight>0)landed=-Infinity;
    else if(current?.[11]>0)landed=now;
    const landing=1-smooth((now-landed)/180);
    const run=smooth((speed-2.15)/2.32);
    const stride=mix(1.4+.24*clamp(speed/2.15),2.38+.72*clamp((speed-3)/2.6),run);
    state.travel+=metres;
    state.phase=(state.phase+metres*(1-ride)/stride)%1;
    state.effort=mix(state.effort,smooth(speed/.94),lastTick===null?1:1-Math.exp(-15*dt));
    state.step=mix(state.step,run,lastTick===null?1:1-Math.exp(-10*dt));
    state.cycle+=dt;
    current=out;lastTick=now;
    return Object.assign(state,{e,n,h,yaw,speed,ride,turn,braking,push,pedal,warp,stride,airHeight,airSpeed,landing});
  }
  return {append,sample};
}
