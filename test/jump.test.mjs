import test from 'node:test';
import assert from 'node:assert/strict';
import {createJump} from '../src/festival/jump.js';
import {packPose} from '../src/festival/samples.js';
import {launch,touches} from '../src/shared/snow-math.mjs';

function setup(board=false,roof=Infinity){
  const s={board,ride:+board,yaw:0,speed:0,turn:0,braking:0,push:0,pedal:0};
  const g={e:1,n:2,h:.1},j=createJump(s,{state:g,ceilingAt:()=>roof});
  return {s,g,j};
}
test('one grounded impulse, no held/double jump, cooldown and board height',()=>{
  for(const board of [false,true]){
    const {s,j}=setup(board);
    assert(j.start(1000));assert(!j.start(1001));
    let apex=0,land;
    for(let t=1005;t<2000;t+=5){
      j.advance(t);apex=Math.max(apex,s.airHeight);
      if(s.landing){land=t;break}
    }
    assert(Math.abs(apex-(board?.57:.78))<.001);
    assert(land>1550&&land<1720);assert(!j.start(land+25));
    assert(!j.advance(land+240));assert(j.start(land+241));
  }
});
test('stairs move the landing point, ceilings limit upward travel, warp clears the arc',()=>{
  const {s,g,j}=setup();j.start(0);j.advance(100);g.h+=.16;j.advance(350);
  assert(Math.abs(g.h+s.airHeight-.88)<.001);
  j.advance(685);assert.equal(s.airHeight,0);
  const low=setup(false,2.25);
  low.j.start(0);low.j.advance(200);
  assert(low.s.airHeight>0&&low.s.airHeight<.27&&low.s.airSpeed===0);
  low.j.reset();assert.equal(low.j.advance(300),false);assert.equal(low.s.airHeight,0);
  assert(!setup(false,2.02).j.start(0));
});
test('jump changes both projectile origin and target, resumed tab returns to the current floor',()=>{
  const {s,g,j}=setup(),rest=packPose(g,s,0);
  j.start(0);j.advance(350);
  const up=packPose(g,s,0);
  assert(touches([1,2,.45],rest)&&!touches([1,2,.45],up));
  assert(Math.abs(launch(up,[1,0,0],0).p[2]-2.27)<.001);
  j.advance(5000);assert.equal(s.airHeight,0);assert.equal(s.airSpeed,0);
});
