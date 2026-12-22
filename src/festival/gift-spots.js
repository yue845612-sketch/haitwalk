// The daily shuffle expects four distinct positions per zone.
function zone(name,east,north){
  const choices=[[-3,0],[3,0],[0,3],[0,-3]].map(([x,y])=>{
    const e=east+x,n=north+y;
    return {e,n,hint:'在小地图上找到 '+name+'，朝 E '+e+' / N '+n+' 走。'};
  });
  return {name,choices};
}

export const spots=[
  zone('起点',0,-14),zone('东侧',26,0),zone('北侧',0,26),
  zone('西侧',-26,0),zone('中央冷杉',-7,6)
];
