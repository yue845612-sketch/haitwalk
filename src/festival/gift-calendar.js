import {spots} from './gift-spots.js';
export const key='hait.fest.winter.1';
const integer=(x,max)=>Number.isInteger(x)&&x>=0&&x<=max;
export const dayOf=(now=Date.now())=>Math.floor((now+28800000)/86400000);
export function daily(day){
  // Everyone gets the same clues. A seeded shuffle visits all four hiding places
  // in a zone in four days, with no repeats across consecutive blocks.
  const age=day-dayOf(Date.UTC(2026,11,17)),block=Math.floor(age/4);
  return spots.map((zone,i)=>{
    let seed=(Math.imul(block,65537)+i*8353+10517)>>>0;
    const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    const items=zone.choices.map((_,k)=>k);
    // Block boundaries alternate between the first and second pair of slots.
    const start=(block&1)*2+(block===0?0:Math.floor(random()*2));
    const middle=items.filter(x=>x!==start);
    const end=middle.splice(middle.indexOf(start^1),1)[0];
    if(random()>.5)middle.reverse();
    const idx=[start,...middle,end][age-block*4];
    return {...zone.choices[idx],name:zone.name,slot:i,idx};
  });
}
export function parseProgress(raw,day){
  let r;
  try{r=JSON.parse(raw)}catch{}
  const owns=Array.from(new Set([0,...(Array.isArray(r?.owns)?r.owns.filter(i=>integer(i,10)):[])]));
  const gifts=spots.map((_,i)=>{
    const item=r?.day===day?r.gifts?.[i]:null;
    return item>0&&owns.includes(item)?item:0;
  });
  return {day,gifts,owns,look:owns.includes(r?.look)?r.look:0};
}
export function collect(r,slot,random=Math.random){
  if(!integer(slot,spots.length-1)||r.gifts[slot])return;
  const choices=Array.from({length:10},(_,i)=>i+1);
  const fresh=choices.filter(i=>!r.owns.includes(i)),pool=fresh.length?fresh:choices.filter(i=>!r.gifts.includes(i));
  // Shared hiding places, personal surprise. Walking the same route together
  // does not force a whole group into the same outfit.
  const look=pool[Math.floor(random()*pool.length)];
  r.gifts[slot]=look;
  if(fresh.length){r.owns.push(look);r.look=look}
  return {look,fresh:!!fresh.length,complete:r.gifts.every(Boolean)};
}
