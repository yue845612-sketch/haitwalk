// Optional compact:1 downlink, on a single reliable, ordered WebSocket.
// Every packet lists the complete current neighbourhood. A row can reference
// only the previous *sent* packet on this connection, never a global roster.
// Each changed field is absolute, at the same precision used by packPose.
// Only jump:1 peers use the last mask bit (millimetres above ground).
const magic=0xa1,fresh=255;
const scale=[100,100,1000,1000,100,100,100,100,100,100,1,1000];
const size=[4,4,4,4,2,1,1,1,1,1,4,2];
const utf8=new TextEncoder(),text=new TextDecoder('utf-8',{fatal:true});

export function encodeNear(rows,previous=[],jump=false){
  const fields=jump?12:11;
  // Up to 24 rows, each with at most 48 bytes of ID and 66 bytes of name.
  const bytes=new Uint8Array(2+160*rows.length),view=new DataView(bytes.buffer);
  bytes[0]=magic;bytes[1]=rows.length;
  let at=2;
  for(const row of rows){
    const ref=previous.findIndex(old=>old[0]===row[0]&&old[1]===row[1]);
    bytes[at++]=ref<0?fresh:ref;
    if(ref<0){
      for(const value of [row[0],row[1]]){
        const token=utf8.encode(value);
        bytes[at++]=token.length;bytes.set(token,at);at+=token.length;
      }
    }
    const mark=at;at+=2;
    let mask=0;
    for(let i=0;i<fields;i++){
      if(ref>=0&&row[i+2]===previous[ref][i+2])continue;
      mask|=1<<i;
      const n=Math.round(row[i+2]*scale[i]);
      if(size[i]===4)view.setInt32(at,n);
      else if(size[i]===2)view.setInt16(at,n);
      else view.setInt8(at,n);
      at+=size[i];
    }
    view.setUint16(mark,mask);
  }
  return bytes.buffer.slice(0,at);
}

export function createDecoder(){
  let previous=[],fields=11;
  return data=>{
    try{
      if(typeof data==='string'){
        const frame=JSON.parse(data);
        if(frame?.type==='ready'){previous=[];fields=frame.jump===1?12:11;return frame}
        if(frame?.type==='arrival'&&Number.isInteger(frame.warp)&&Number.isInteger(frame.slot))return frame;
        if(frame?.type==='near'&&Array.isArray(frame.players))return frame;
        if(['styles','ball','burst'].includes(frame?.type))return frame;
        return null;
      }
      if(!(data instanceof ArrayBuffer)||data.byteLength>3842)return null;
      const bytes=new Uint8Array(data),view=new DataView(data);
      if(bytes[0]!==magic||data.byteLength<2||bytes[1]>24)return null;
      let at=2;
      const readText=()=>{
        const n=view.getUint8(at++),start=at;
        at+=n;
        return text.decode(bytes.subarray(start,at));
      };
      const rows=[],ids=new Set(),all=(1<<fields)-1;
      for(let k=0;k<bytes[1];k++){
        const ref=view.getUint8(at++);
        const row=ref===fresh?[readText(),readText()]:previous[ref]?.slice();
        if(!row||!row[0]||!row[1]||row[0].length>48||row[1].length>22||ids.has(row[0]))return null;
        ids.add(row[0]);
        const mask=view.getUint16(at);at+=2;
        if(mask>all||(ref===fresh&&mask!==all))return null;
        for(let i=0;i<fields;i++){
          if(!(mask&(1<<i)))continue;
          const n=size[i]===4?view.getInt32(at):size[i]===2?view.getInt16(at):view.getInt8(at);
          row[i+2]=n/scale[i];at+=size[i];
        }
        if(fields===12&&(row[13]<0||row[13]>10))return null;
        rows.push(row);
      }
      if(at!==bytes.length)return null;
      previous=rows;
      return {type:'near',players:rows};
    }catch{return null}
  };
}
