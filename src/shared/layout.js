// Synthetic test fixture only. Metres east/north on the ground, Three.js uses (e,h,-n).
export const radius = 42;
export const treeRadius = 2.95;
export const destinations = [
  {id:'start', name:'起点', en:[0,-18], look:[0,0], pitch:.045},
  {id:'east', name:'东侧', en:[26,0], look:[0,0], pitch:.04},
  {id:'north', name:'北侧', en:[0,26], look:[0,0], pitch:.04},
  {id:'west', name:'西侧', en:[-26,0], look:[0,0], pitch:.04}
];

function circle(r){
  const ring=Array.from({length:32},(_,i)=>{
    const a=i*Math.PI/16;
    return [Math.cos(a)*r,Math.sin(a)*r];
  });
  return [...ring,ring[0]];
}

export function makeLayout(){
  const r=radius;
  const edge=[[-r,-r],[r,-r],[r,r],[-r,r],[-r,-r]];
  const guard=circle(treeRadius);
  return {
    ground:0, stops:destinations, allowed:[[edge,guard]],
    guards:[{rings:[guard],bottom:0,top:9.6}],
    floors:[], groundOpenings:[], routes:[], perimeterSegments:[], perimeterCamera:[],
    map:{
      boundary:[[edge]], plaza:[[circle(13)]], green:[[guard]],
      road:[], bridge:[], path:[], court_access:[], building:[], library:[]
    },
    records:[
      {id:'square',name:'独立雪场',center_m:[0,0],measure:(2*r)+' m × '+(2*r)+' m'},
      {id:'fir',name:'中央冷杉',center_m:[0,0],height_m:9.6,measure:'位置在雪场中心'}
    ]
  };
}
