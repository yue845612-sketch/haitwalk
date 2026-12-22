// Shared by the authoritative simulation, the aiming preview and the renderer.
// Metres east/north/up, dt in seconds. Timeout values are milliseconds.
export const GRAVITY=13.5, FLIGHT=3.2, RADIUS=.115;
export const COOLDOWN=650, FREEZE=3000, SHIELD=2000, COMBO=8000;
export const speed=power=>13+13*Math.max(0,Math.min(1,power));

export function launch(pose,dir,power){
  const k=speed(power)/Math.hypot(...dir);
  return {p:[pose[0],pose[1],pose[2]+1.39+.075*(pose[5]||0)],v:dir.map(d=>d*k)};
}

export function at(p,v,t){
  return [p[0]+v[0]*t,p[1]+v[1]*t,p[2]+(v[2]-.5*GRAVITY*t)*t];
}

// Capsule includes the radius of the snowball and some movement tolerance.
export function touches(point,pose){
  const y=point[2]-pose[2]-.075*(pose[5]||0);
  const dy=y-Math.max(.40,Math.min(1.39,y));
  return (point[0]-pose[0])**2+(point[1]-pose[1])**2+dy*dy<=.52**2;
}
