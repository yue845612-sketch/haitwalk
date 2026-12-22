// The walker's h is always a reachable floor. Keep a separate absolute
// altitude so stair edges change the landing time, not the flight path.
const gravity=12.6;
const clamp=n=>Math.min(1,Math.max(0,n));
export function createJump(s,walker){
  const g=walker.state;
  let airborne=false,y=0,time=0,landed=-Infinity;
  function reset(){
    airborne=false;landed=-Infinity;
    s.airHeight=s.airSpeed=s.landing=0;
  }
  reset();
  // Keep the hat and the first-person camera under solid landings.
  const top=()=>walker.ceilingAt(g.e,g.n,g.h)-1.89-.09*s.ride;
  function start(t){
    if(airborne||t-landed<105||top()-g.h<.085)return false;
    y=g.h;time=t;airborne=true;s.landing=0;
    s.airSpeed=Math.sqrt(2*gravity*(s.board?.57:.78));
    return true;
  }
  function advance(t){
    if(airborne){
      const dt=(t-time)*.001;
      if(dt<=0)return true;
      time=t;
      y+=(s.airSpeed-.5*gravity*dt)*dt;
      s.airSpeed-=gravity*dt;
      const roof=top();
      if(y>roof){y=roof;s.airSpeed=Math.min(0,s.airSpeed)}
      if(y>g.h){
        s.airHeight=y-g.h;
        return true;
      }
      airborne=false;landed=t;
      s.airHeight=s.airSpeed=0;
    }
    const f=clamp((t-landed)/180);
    s.landing=1-f*f*(3-2*f);
    return s.landing>0;
  }
  return {start,advance,reset};
}
