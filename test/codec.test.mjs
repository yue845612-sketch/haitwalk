import test from 'node:test';
import assert from 'node:assert/strict';
import {encodeNear,createDecoder} from '../src/shared/codec.js';

const alice=['40510fc9-74fb-4a77-a112-60fde1170962','星光·0234',-1200,1200,-100,-3.142,14,1,-1,1,0,1,65535];
const bob=['e91b27d9-99c3-44ed-b46f-35a5ade37a5a','雪落校园',2.71,-7.43,.063,1.353,2.15,.03,.2,.66,1,.99,0];
const next=(row,i,v)=>row.map((x,j)=>j===i?v:x);
const packet=players=>({type:'near',players});

test('compact and JSON decode equally across reordering, rename, warp, departure and re-entry',()=>{
  const decode=createDecoder(),fallback=createDecoder();
  const ready={type:'ready',id:'user',name:'雪松'};
  assert.deepEqual(decode(JSON.stringify(ready)),ready);
  const moved=next(bob,2,8.59),renamed=next(alice,1,'冰雪同学');
  let previous=[];
  for(const rows of [
    [alice,bob],[moved,alice],[renamed,moved],[next(moved,12,65535),renamed],
    [renamed],[],[renamed],[renamed],[bob,alice],[alice,bob],[],
  ]){
    const bytes=encodeNear(rows,previous);
    assert.deepEqual(decode(bytes),packet(rows));
    assert.deepEqual(fallback(JSON.stringify(packet(rows))),packet(rows));
    previous=rows;
  }
});

test('24 changing poses retain all wire precision, including negative coordinates',()=>{
  const decode=createDecoder();
  let previous=[];
  for(let tick=0;tick<60;tick++){
    const rows=Array.from({length:24},(_,i)=>{
      const n=(i+tick)%24,f=(n+tick)%21;
      return [String(n).padStart(48,'0'),'雪'.repeat(22),
        (n-12)/100,(tick-20)/100,(tick-15)/1000,(f-10)/1000,(1400-f)/100,
        f/20,(f-10)/10,f/20,f/20,f/20,65535-f];
    });
    const bytes=encodeNear(rows,previous);
    assert.deepEqual(decode(bytes),packet(rows));
    if(tick)assert(bytes.byteLength<JSON.stringify(packet(rows)).length/2);
    previous=rows;
  }
});

test('jump:1 adds one compact millimetre field, and reconnect resets the mask',()=>{
  const decode=createDecoder(),rows=[[...alice,0],[...bob,.571]];
  const packet1=encodeNear(rows,[],true);
  assert.equal(decode(packet1),null);
  decode(JSON.stringify({type:'ready',jump:1}));
  assert.deepEqual(decode(packet1),packet(rows));
  const nextRows=[next(rows[1],13,0),next(rows[0],13,10)];
  assert.deepEqual(decode(encodeNear(nextRows,rows,true)),packet(nextRows));
  assert.equal(decode(encodeNear([[...alice,10.001]],[],true)),null);
  assert.equal(decode(encodeNear([[...alice,-.001]],[],true)),null);
  assert.equal(decode(encodeNear([alice])),null);
  decode(JSON.stringify({type:'ready'}));
  assert.deepEqual(decode(encodeNear([alice])),packet([alice]));
});

test('dropped, truncated, oversized, duplicate and malformed input cannot invent neighbours',()=>{
  const decode=createDecoder(),first=encodeNear([alice]),nextFrame=encodeNear([alice],[alice]);
  assert.equal(decode(nextFrame),null);
  for(let i=0;i<first.byteLength;i++)assert.equal(decode(first.slice(0,i)),null);
  assert.equal(decode(new ArrayBuffer(3843)),null);
  assert.equal(decode(encodeNear([bob,bob])),null);
  for(const bad of [null,undefined,'{','{}','{"type":"unrelated"}',new Uint8Array([0xa1,0])]){
    assert.equal(decode(bad),null);
  }
  assert.deepEqual(decode(first),packet([alice]));
  assert.deepEqual(decode(nextFrame),packet([alice]));
  assert.deepEqual(decode(encodeNear([],[alice])),packet([]));
  assert.equal(decode(nextFrame),null);
});
