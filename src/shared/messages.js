// Shared by the browser room and the server. Sender identity and event time
// on the network are always assigned by the relay, never read from POST data.
export const limit=140;
const words=['星河','鹿角','青松','霜叶','松果','暮雪','小鹿','银杏','晴岚','白桦','雪松','灯影','星芒','晚风','雪团','奶糖','冬青','冬至','北辰','流光'];
export function alias(n){return words[n%words.length]+'·'+String(n%10000).padStart(4,'0')}
export function clean(value){
 if(typeof value!=='string'||value.length>2*limit)return '';
 const line=value.normalize('NFC').replace(/[\r\n\t]+/g,' ').replace(/[\u0000-\u001f\u007f-\u009f\u200b\u202a-\u202e\u2066-\u2069\ufeff]/g,'').trim();
 return line.length<=limit&&!/[\ud800-\udfff]/u.test(line)&&line.replace(/[\s\p{Cf}\ufe0f]/gu,'')?line:'';
}
export function nickname(input){
 if(typeof input!=='string'||input.length>36)return '';
 const s=input.normalize('NFKC').trim();
 if(!/^[\u3400-\u9fffA-Za-z0-9_-]{2,12}$/.test(s)||!/[a-z0-9\u3400-\u9fff]/i.test(s))return '';
 if(/官方|管理员|管理員|系统|系統|客服|校方|admin|moderator|system/i.test(s.replace(/[_-]/g,'')))return '';
 return s;
}
