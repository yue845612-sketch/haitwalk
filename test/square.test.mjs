import test from 'node:test';
import assert from 'node:assert/strict';
import {makeLayout,destinations,treeRadius,radius} from '../src/shared/layout.js';
import {createWalker} from '../src/player/walking.js';
import {createMotor} from '../src/player/movement.js';
import {spots} from '../src/festival/gift-spots.js';
import {solid} from '../snow-world.mjs';

test('every stop and every daily gift has walkable ground and clear headroom',()=>{
  const walker=createWalker(makeLayout()),motor=createMotor(walker);
  for(const stop of destinations){
    motor.respawn(stop.id);
    assert.deepEqual([walker.state.e,walker.state.n],stop.en);
    assert.equal(solid(...stop.en,1),false);
  }
  for(const zone of spots){
    assert.equal(zone.choices.length,4);
    for(const {e,n} of zone.choices){
      walker.teleport({en:[e,n]});
      assert.equal(solid(e,n,0),true);
      assert.equal(solid(e,n,1),false);
    }
  }
});

test('a fast skateboard cannot pass through the fir or escape the square',()=>{
  const walker=createWalker(makeLayout()),motor=createMotor(walker);
  motor.select(true);
  motor.respawn('start');
  const roll=yaw=>{
    for(let i=0;i<360;i++)motor.advance(1,0,true,yaw,1/60);
  };
  roll(0);
  assert.ok(Math.abs(walker.state.n+treeRadius)<.01);
  roll(Math.PI);
  assert.ok(Math.abs(walker.state.n+radius)<.01);
});
