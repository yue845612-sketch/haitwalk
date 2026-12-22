import {test} from 'node:test';
import assert from 'node:assert/strict';
import {dayOf,daily,collect,parseProgress} from '../src/festival/gift-calendar.js';
test('Beijing midnight swaps hiding places without duplicate gifts',()=>{
 const at=Date.UTC(2026,11,17,16);
 assert.equal(dayOf(at),dayOf(at-1)+1);
 const d=dayOf(at-1);
 for(let i=-30;i<=90;i++){
   const a=daily(d+i),b=daily(d+i+1);
   assert.equal(a.length,5);assert.deepEqual(a,daily(d+i));
   for(let j=0;j<5;j++)assert.notEqual(a[j].idx,b[j].idx);
 }
 for(let j=0;j<5;j++)assert.equal(new Set([0,1,2,3].map(i=>daily(d+i)[j].idx)).size,4);
});
test('persistent wardrobe, no double claim, 10 unique rewards before repeats',()=>{
 let raw='broken',previous=0;
 for(let day=20000;day<20005;day++){
   const s=parseProgress(raw,day);
   assert.equal(s.look,previous);assert.equal(s.gifts.filter(Boolean).length,0);
   for(const k of [3,1,2,4,0]){
     const result=collect(s,k);
     assert.equal(result.fresh,day<20002);assert.equal(result.complete,k===0);
     assert.equal(collect(s,k),undefined);
   }
   assert.equal(new Set(s.gifts).size,5);
   assert.equal(s.owns.length,day===20000?6:11);
   previous=s.look;raw=JSON.stringify(s);assert.deepEqual(parseProgress(raw,day),s);
 }
 assert.equal(parseProgress('{"owns":[0,-1,32,"1"],"look":32}',3).look,0);
});
test('same clue can give different visitors different outfits',()=>{
 const a=parseProgress(null,20001),b=parseProgress(null,20001);
 assert.equal(collect(a,0,()=>0).look,1);
 assert.equal(collect(b,0,()=>.999).look,10);
});
