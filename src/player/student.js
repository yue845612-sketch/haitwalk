import * as T from 'three';
import {tailor} from './crystal.js';
import {ease} from './movement.js';

const ice=[0x45caff,.47,.28,1], midnight=[0x194d79,.60,.22,.5],
 ink=[0x101f3a,.90,.04], sea=[0x3685bf,.59,.21,1], face=[0xb0edff,.62,.23],
 lining=[0xc6f7ff,.80,.26,1], white=[0xfff2cf,.9,.21,1], glow=[0xffdb88,.94,1.14],
 garnet=[0xd22a3c,.90,.38,1], ruby=[0x981633,.91,.27,1], pink=[0xffaa87,.84,.4],
 boot=[0x295170,.75,.18,.4], dark=[0x172b48,.83,.12], silver=[0x73bedb,.69,.24];
const TAU=2*Math.PI;
export const HIP=.853,THIGH=.411,SHIN=.397,ANKLE=.083;

export function student(night){
 const rig=new T.Group();rig.name='雪落河工 · 星灯同学';
 const {bone,piece,oval,cord,panel,finishSuit}=tailor(rig,night);
 const hips=bone(rig,'pelvis',0,HIP),chest=bone(hips,'spine',0,.13),
   head=bone(chest,'head',0,.531,-.017);
 const arms=[],legs=[];
 function crest(b,x,y,z,r,front=1){
   // A small four-pointed compass sewn over a gold orbit.
   for(const [radius,rot,material] of [[r*.85,0,glow],[r*.46,Math.PI/4,white]]){
     for(let i=0;i<4;i++){
       const a=rot+i*TAU/4;
       const f=.48*radius;
       oval(b,material,[x+f*Math.sin(a),y+f*Math.cos(a),z+front*.002],[.105*radius,.534*radius,.004],[0,0,-a],8);
     }
   }
   oval(b,glow,[x,y,z+front*.005],[.135*r,.135*r,.005],[],9);
 }
 // A hooded A-line anorak, curved side panels, double seams, pockets and zip.
 panel(hips,midnight,[[-.060,.11,.088],[-.032,.173,.121],[.045,.184,.126],[.123,.157,.104]]);
 const lower=(x,y)=>ease((1.206-y)/.31);
 panel(chest,ice,[[-.179,.169,.133],[-.17,.201,.152],[-.141,.212,.156],[-.082,.213,.158],
  [.013,.198,.15],[.093,.182,.139],[.122,.19,.144],[.202,.199,.146,-.005],[.266,.209,.148,-.01],
  [.311,.217,.137,-.006],[.355,.176,.119],[.396,.109,.087]],28,[0,0,0],[0,0,0],[hips,lower]);
 panel(hips,sea,[[-.051,.176,.13],[-.043,.21,.161],[-.009,.22,.164],[.016,.218,.163]]);
 panel(hips,lining,[[-.03,.218,.165],[-.019,.22,.167],[-.016,.22,.166]]);
 cord(chest,silver,[[0,-.132,-.159],[0,.067,-.147],[0,.216,-.156],[0,.32,-.141]],.008);
 cord(chest,lining,[[0,.019,-.154],[0,.132,-.152],[0,.27,-.164],[0,.32,-.15]],.0038);
 oval(chest,glow,[0,.212,-.169],[.009,.02,.006]);
 for(const s of [-1,1]){
   cord(hips,sea,[[s*.069,.035,-.15],[s*.106,.083,-.14],[s*.134,.124,-.116]],.013);
   cord(hips,lining,[[s*.071,.038,-.159],[s*.109,.084,-.147],[s*.134,.124,-.122]],.0045);
 }
 // Soft gathered hood on the back, with a moon-and-star patch below.
 oval(chest,sea,[0,.297,.109],[.209,.119,.113],[.26,0,0],22);
 oval(chest,ice,[0,.320,.132],[.188,.091,.10],[.35,0,0],22);
 cord(chest,lining,[[-.194,.327,.148],[-.147,.271,.189],[0,.239,.207],[.147,.271,.189],[.194,.327,.148]],.008);
 oval(chest,midnight,[0,.080,.144],[.090,.094,.010],[],22);
 piece(chest,new T.TorusGeometry(.079,.0036,6,34),lining,[0,.080,.152]);
 crest(chest,0,.08,.155,.079);
 // Round snow-glass face with lashes, tiny cheek marks and ear warmers.
 oval(head,face,[0,.003,-.008],[.169,.173,.168],[],30);
 for(const s of [-1,1]){
   oval(head,lining,[s*.155,-.011,.003],[.035,.056,.048]);
   oval(head,sea,[s*.178,-.011,.003],[.018,.04,.038]);
   oval(head,[ink[0],.97,.02,-1],[s*.064,-.016,-.164],[.016,.025,.008],[0,-.34*s,0]);
   oval(head,[white[0],.94,.47,-1],[s*.064-.003,-.006,-.171],[.0056,.0064,.003],[],8);
   oval(head,pink,[s*.096,-.044,-.14],[.022,.008,.006],[0,-.60*s,-.07*s]);
 }
 cord(head,midnight,[[-.017,-.045,-.17],[0,-.052,-.17],[.017,-.045,-.17]],.004,false,6);
 // Knitted watch cap with a rolled hem, Nordic colourwork and a tuft.
 const cap=bone(head,'cap');
 panel(cap,garnet,[[.031,.176,.17],[.061,.183,.177],[.105,.178,.176,.002],
    [.152,.158,.158,.012],[.192,.127,.124,.027],[.221,.088,.091,.047],[.244,.032,.036,.079]],30);
 panel(cap,ruby,[[.027,.177,.17],[.04,.186,.18],[.06,.185,.177],[.074,.18,.174]],30);
 panel(cap,white,[[.015,.175,.173],[.023,.196,.195],[.046,.197,.196],[.067,.195,.195],[.073,.184,.183]],32);
 panel(cap,glow,[[.077,.183,.18],[.083,.183,.18]],32);
 panel(cap,white,[[.135,.168,.168,.007],[.145,.164,.164,.009]],30);
 for(let i=0;i<24;i++){
   const a=TAU*i/24,x=Math.sin(a),z=Math.cos(a);
   oval(cap,i%2?pink:white,[x*.179,.11,z*.177+.003],[.009,i%2?.008:.016,.0036],[0,a,0],8);
   oval(cap,white,[x*.195,.042,z*.195],[.006,.021,.004],[0,a,0],8);
 }
 const pom=bone(cap,'tuft',0,.245,.08);
 oval(pom,white,[0,.025,.01],[.067,.067,.066],[],16);
 for(let i=0;i<10;i++){
  const a=TAU*i/10;
  oval(pom,white,[.047*Math.sin(a),.022+.015*Math.sin(a*3),.045*Math.cos(a)],[.022,.026,.025],[],7);
 }
 // Scarf collar and two independently articulated tails move with the gait.
 oval(chest,ruby,[0,.384,-.005],[.198,.072,.177],[.015,0,.1],24);
 oval(chest,garnet,[0,.419,-.009],[.191,.061,.17],[.019,0,-.08],24);
 cord(chest,pink,[[-.162,.389,-.095],[-.093,.377,-.158],[.05,.37,-.178],[.161,.39,-.1]],.005);
 oval(chest,garnet,[-.141,.376,.14],[.069,.061,.059]);
 const tails=[];
 for(let i=0;i<2;i++){
   const chain=[];
   for(let j=0;j<4;j++){
     const len=i?.088:.126,w=i?.037:.045;
     const link=bone(j?chain[j-1]:chest,'scarf.'+i+'.'+j,j?0:i?-.108:-.157,j?-len:.378,j?0:i?.19:.174);
     panel(link,i?ruby:garnet,[[-len-.006,w*.92,.015],[-len*.79,w,.018],[-.013,w,.017],[.008,w*.96,.014]],12);
     if(j===3){
       for(const h of [.32,.60])panel(link,white,[[-h*len-.007,w*1.014,.019],[-h*len+.005,w*1.014,.019]],12);
       for(let f=-2;f<=2;f++)cord(link,garnet,[[w*.38*f,-len,0],[w*.41*f,-len-.025-.006*(f%2),.006]],.0052,false,3,5);
     }
     chain.push(link);
   }
   tails.push(chain);
 }
 for(const s of [-1,1]){
   const shoulder=bone(chest,'shoulder.'+s,s*.206,.29,-.003),
       elbow=bone(shoulder,'elbow.'+s,0,-.246),
       wrist=bone(elbow,'wrist.'+s,0,-.218);
   arms.push({s,shoulder,elbow,wrist});
   panel(shoulder,ice,[[-.288,.055,.053],[-.25,.074,.074],[-.222,.082,.084],
     [-.19,.078,.079],[-.115,.082,.085],[-.062,.089,.091],[-.012,.091,.096],[.041,.076,.079],[.072,.042,.049],[.079,.015,.019]],
     18,[0,0,0],[0,0,0],[elbow,(x,y)=>ease((1.121-y)/.14)]);
   panel(shoulder,lining,[[-.157,.081,.083],[-.145,.0815,.084]],18);
   panel(elbow,ice,[[-.22,.058,.057],[-.189,.073,.073],[-.149,.078,.081],
      [-.088,.078,.079],[-.035,.077,.078],[.01,.071,.072],[.052,.038,.039]],18);
   panel(elbow,sea,[[-.222,.058,.061],[-.206,.072,.073],[-.172,.075,.078]],18);
   panel(elbow,white,[[-.197,.074,.076],[-.188,.074,.076]],18);
   oval(wrist,midnight,[0,-.056,-.01],[.056,.085,.064]);
   oval(wrist,lining,[-s*.027,-.045,-.057],[.029,.047,.028],[.55,0,0]);
   oval(wrist,lining,[s*.05,-.065,-.002],[.01,.024,.02],[],9);
   const hip=bone(hips,'thigh.'+s,s*.094,0,0),knee=bone(hip,'calf.'+s,0,-THIGH),foot=bone(knee,'foot.'+s,0,-SHIN);
   legs.push({s,hip,knee,foot});
   panel(hip,midnight,[[-.46,.056,.064],[-.42,.073,.079],[-.392,.082,.085],[-.35,.078,.081],
      [-.287,.079,.084],[-.228,.085,.095],[-.149,.095,.108],[-.066,.096,.112],[.01,.091,.094],[.045,.07,.076]],
      20,[0,0,0],[0,0,0],[knee,(x,y)=>ease((.499-y)/.101)]);
   panel(knee,midnight,[[-.37,.054,.065],[-.28,.065,.075,.005],[-.203,.077,.083,.014],[-.108,.081,.086,.008],
      [-.054,.078,.079],[0,.073,.077],[.035,.058,.063]],18);
   panel(knee,sea,[[-.313,.066,.078],[-.294,.07,.078],[-.256,.075,.082,.005]],16);
   panel(knee,lining,[[-.287,.071,.081,.003],[-.275,.072,.081,.004]],16);
   // Heel and laced toe share an ankle frame whose sole is at y=-ANKLE.
   panel(foot,boot,[[-.066,.086,.137,-.04],[-.025,.085,.137,-.04],[-.003,.083,.129,-.037],
      [.019,.078,.097,-.016],[.056,.077,.084,0],[.082,.068,.075,.001]],22);
   panel(foot,lining,[[-ANKLE,.081,.132,-.04],[-.079,.088,.141,-.04],[-.058,.09,.143,-.04],[-.048,.085,.139,-.04]],22);
   panel(foot,dark,[[.044,.076,.084],[.059,.08,.088],[.069,.077,.084]]);
   oval(foot,glow,[0,-.004,.093],[.035,.01,.005],[],9);
   for(let i=0;i<3;i++)cord(foot,white,[[-.043,.028-.013*i,-.079-.018*i],[0,.035-.012*i,-.099-.017*i],[.043,.028-.013*i,-.079-.018*i]],.0045,false,6);
 }
 const stats=finishSuit();
 return {rig,hips,chest,head,cap,pom,arms,legs,tails,stats};
}
