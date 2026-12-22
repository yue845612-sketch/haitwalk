import {destinations} from '../shared/layout.js';
import {WALK_SPEED as legacyUnit} from './walking.js';

// Metres, seconds and radians. World +X is east, world -Z is north.
export const speeds={foot:2.15,run:5.6,board:7.5,carve:11.2};
export {destinations};
export const bearing=s=>Math.atan2(s.en[0]-s.look[0],s.look[1]-s.en[1]);
export const deltaAngle=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
export const mix=(a,b,s)=>a+(b-a)*s;
export const sat=x=>Math.max(0,Math.min(1,x));
export const ease=x=>(x=sat(x),x*x*(3-2*x));
const damp=(a,b,z,dt)=>mix(a,b,1-Math.exp(-z*dt));
const approach=(x,t,d)=> x+Math.max(-d,Math.min(d,t-x));

// Movement has one authority: the baked campus floor, stair and wall sweeps.
// The legacy walker accepts time at a fixed speed. Convert our metres to that unit,
// without altering its 12 cm maximum step or letting Shift bypass collisions.
export function createMotor(walker){
 const s={yaw:0,turn:0,speed:0,fast:false,board:false,ride:0,braking:0,effort:0,phase:0,step:0,
  push:0,pedal:0,travel:0,land:0,cycle:0,stride:1.52,moving:false};
 let velocity=0,rideT=0,pushAge=9;
 function stop(){
   velocity=s.speed=s.turn=s.effort=s.braking=s.pedal=s.step=0;
   s.fast=s.moving=false;pushAge=9;s.push=1;rideT=s.ride=+s.board;
 }
 function respawn(id){
   const dest=destinations.find(p=>p.id===id)||destinations[0];
   walker.teleport(dest);stop();s.yaw=bearing(dest);s.phase=s.pedal=s.step=s.push=s.land=0;
   s.ride=rideT=s.board?1:0;s.stride=1.52;
   return dest;
 }
 function select(board){if(s.board===board)return;s.board=board;pushAge=9;}
 function integrate(a,b,fast,yaw,dt){
   const input=!!(a||b),ground=walker.state,initial=ground.distance,prevH=ground.h;
   const prevYaw=s.yaw,wasSpeed=velocity;
   const target=input?yaw+Math.atan2(-b,a):s.yaw;
   const diff=deltaAngle(s.yaw,target);
   rideT=approach(rideT,+s.board,dt/.43);s.ride=ease(rideT);
   const riding=s.board&&s.ride>.68;
   s.fast=!!(fast&&input);
   const maxSpeed=s.board? (fast?speeds.carve:speeds.board):(fast?speeds.run:speeds.foot);
   const maxYaw=riding?mix(9.3,2.85,sat(velocity/6)):15;
   const hardTurn=Math.abs(diff)>1.82&&riding&&velocity>1.3;
   const direction=approach(0,diff,maxYaw*dt);
   // A full reversal first scrubs board speed. Prevent uncommanded wide U-turns.
   if(!hardTurn)s.yaw+=direction;
   const steer=riding?direction/(Math.max(.001,dt)*maxYaw):0;
   s.turn=damp(s.turn,steer*sat(velocity/2),7.7,dt);
   const align=1-ease((Math.abs(diff)-.53)/1.36);
   const goal=input?maxSpeed*align*(s.board?.24+.76*s.ride:1):0;
   const accel=s.board?(fast?8:6.7):15;
   const brake=s.airHeight>0&&!input?1.4:hardTurn?23:s.board?(input?12:12.4):21;
   velocity=approach(velocity,goal,(goal<velocity?brake:accel)*dt);
   const moveYaw=riding?s.yaw:target;
   const request=velocity*dt;
   if(request>1e-7)walker.move(1,0,false,request/legacyUnit,moveYaw);
   const metres=ground.distance-initial,physical=metres/dt;
   const hit=request>.0001&&metres<request*.14;
   if(hit)velocity=0;
   s.speed=physical;
   s.land=damp(s.land+Math.max(-.16,Math.min(.16,prevH-ground.h)),0,17,dt);
   s.effort=damp(s.effort,ease(physical/.94),physical>0?17:12,dt);
   s.braking=damp(s.braking,+(velocity+.035<wasSpeed&&wasSpeed>.55),9,dt);
   s.travel+=metres;
   const run=ease((physical-2.15)/2.32);
   s.stride=mix(1.40+.24*sat(physical/2.15),2.38+.72*sat((physical-3)/2.6),run);
   s.step=damp(s.step,run,10,dt);
   s.phase=(s.phase+metres/s.stride*(1-s.ride))%1;
   if(!s.board){pushAge=9;s.pedal=damp(s.pedal,0,12,dt);}
   else{
     const rate=fast?1.22:1;
     // Push, recover, settle onto the deck, then coast before pushing again.
     if(!s.airHeight&&input&&!hardTurn&&s.ride>.75&&physical>.12&&pushAge>(fast?1.24:1.85))pushAge=0;
     pushAge+=dt*rate;
     s.push=sat(pushAge/.90);
     s.pedal=damp(s.pedal,+(pushAge<=.93&&physical>.1),17,dt);
   }
   s.cycle+=dt;
   s.moving=metres>.000001;
   if(!Number.isFinite(s.yaw))s.yaw=prevYaw;
 }
 function advance(a,b,fast,yaw,dt){
   if(dt<=0)return false;
   const n=Math.max(1,Math.ceil(dt*90));
   for(let i=0;i<n;i++)integrate(a,b,fast,yaw,dt/n);
   return !!(a||b||velocity>.005||s.effort>.02||Math.abs(rideT-Number(s.board))>.0001||s.pedal>.05);
 }
 return {state:s,respawn,select,stop,advance};
}
