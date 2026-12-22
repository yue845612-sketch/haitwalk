import {test} from 'node:test';
import assert from 'node:assert/strict';
import {packPose,track} from '../src/festival/samples.js';
const pose=(e,yaw=0,warp=0)=>[e,-23,.082,yaw,2,0,0,0,1,0,warp];
test('position and facing interpolate over the short arc, without extrapolation',()=>{
  const t=track();
  t.append(pose(0,3.12),0);t.append(pose(.2,-3.12),100);
  assert.equal(t.sample(135).e,0);
  const midway=t.sample(185);
  assert.equal(midway.e,.1);assert(Math.abs(midway.yaw-Math.PI)<.0001);
  assert.equal(t.sample(240).e,.2);assert.equal(t.sample(900).e,.2);
  assert.equal(t.sample(900).speed,0);
});
test('different warp at the same stop and large jumps never traverse the intervening path',()=>{
  const t=track();
  t.append(pose(2),20);t.sample(180);
  assert(t.append(pose(3,0,1),185));assert.equal(t.sample(188).e,3);
  assert(t.append(pose(-200,0,1),190));assert.equal(t.sample(190).e,-200);
  assert.equal(t.sample(191).travel,0);
});
test('quiet intervals do not cause very slow movement on restart',()=>{
  const t=track();
  const a=pose(1);a[4]=0;t.append(a,0);t.sample(10);
  t.append(pose(1.2),2100);assert.equal(t.sample(2000).e,1);
  assert.equal(t.sample(2235).e,1.2);
  const out=packPose({e:1.111,n:-1.551,h:.1111},
    {yaw:Math.PI*6+.16,speed:200,ride:1,turn:-.5,braking:.47,push:0,pedal:0},65535);
  assert.deepEqual(out,[1.11,-1.55,.111,.16,14,1,-.5,.47,0,0,65535]);
});

test('air motion is separate from stairs, with a single short landing and no warp bounce',()=>{
  const s={yaw:0,speed:0,ride:0,turn:0,braking:0,push:1,pedal:0,airHeight:.3996};
  const p=packPose({e:1,n:2,h:.5},s,7);
  assert.deepEqual(p,[1,2,.9,0,0,0,0,0,1,0,7,.4]);
  const grounded=packPose({e:1,n:2,h:.5},{...s,airHeight:0},7);
  const tr=track();
  tr.append(grounded,0);tr.append(p,100);tr.append(grounded,200);
  assert.equal(tr.sample(135).airHeight,0);
  const rise=tr.sample(185);
  assert.equal(rise.h,.7);assert.equal(rise.airHeight,.2);assert.equal(rise.airSpeed,4);
  assert.equal(tr.sample(285).airSpeed,-4);
  const down=tr.sample(335);
  assert.equal(down.airHeight,0);assert.equal(down.airSpeed,0);assert.equal(down.landing,1);
  assert.equal(tr.sample(425).landing,.5);assert.equal(tr.sample(515).landing,0);
  tr.append(p,520);assert.equal(tr.sample(660).airHeight,.4);
  tr.append(pose(3,0,8),720);
  assert.equal(tr.sample(740).landing,0);assert.equal(tr.sample(745).airHeight,0);
  const step=pose(3,0,8);step[2]+=.2;
  tr.append(step,820);
  assert.equal(tr.sample(905).airSpeed,0);
});
