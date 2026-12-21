export function classifyBall(b){
  if(!b||typeof b!=='object')return null;
  if(b.wicket===true||b.wicket===1)return {code:'out',label:'OUT · WICKET'};
  if(b.wide===true||b.wide===1)return {code:'wide',label:'WIDE'};
  if(b.noball===true||b.noball===1)return {code:'no-ball',label:'NO BALL'};
  if(/^(?:b|lb)$/i.test(b.xtype??''))return {code:'extras',label:b.xtype.toLowerCase()==='lb'?'LEG BYES':'BYES'};
  const value=b.runs??b.batsman_run;
  const n=typeof value==='number'?value:typeof value==='string'&&/^\d{1,2}$/.test(value)?Number(value):NaN;
  if(!Number.isInteger(n)||n<0||n>20)return null;
  if(n===4&&(b.four===true||b.four===1))return {code:'four',label:'FOUR!'};
  if(n===6&&(b.six===true||b.six===1))return {code:'six',label:'SIX!'};
  return n===0?{code:'dot',label:'DOT BALL · 0'}:{code:'runs',label:n+(n===1?' RUN':' RUNS')};
}
const clean=s=>typeof s==='string'?s.trim().toLowerCase().replace(/[\s_-]+/g,' '):'';
const phases=new Map([
 ['ball running','running'],['ball in play','running'],['ball in progress','running'],
 ['review','review'],['review in progress','review'],['third umpire','review'],['third umpire review','review'],['drs review','review'],['decision pending','review']
]);
function keyFor(b){
  const id=b?.id??b?._key;
  return (typeof id==='string'||typeof id==='number')&&String(id).trim().length<=160?String(id).trim():'';
}
function compare(a,b){return a.inn-b.inn||a.over-b.over||a.ball-b.ball;}
export function observeBallEvents(m,j,now=Date.now()){
  if(!m.started||m.demo||m.marketFinal||m.ended||j?.ended||clean(j?.sc?.live?.state)==='complete'){
    m.scorePhase=null;m.scoreEvent=null;return;
  }
  const phase=[j?.sc?.live?.state,j?.sc?.live?.phase,j?.sc?.status,j?.status].map(s=>phases.get(clean(s))).find(Boolean);
  const phaseAt=j?.checkedAt;
  m.scorePhase=phase&&Number.isFinite(phaseAt)&&phaseAt<=now&&now-phaseAt<18_000?{code:phase,label:phase==='review'?'THIRD UMPIRE · REVIEW':'BALL RUNNING',at:phaseAt}:null;
  const list=(Array.isArray(j?.balls)?j.balls:[]).map(b=>({
    id:keyFor(b), inn:Number(b?.inning??b?.innings),over:Number(b?.over),ball:Number(b?.ball),event:classifyBall(b)
  })).filter(b=>b.id&&Number.isInteger(b.inn)&&b.inn>0&&Number.isInteger(b.over)&&b.over>=0&&Number.isFinite(b.ball)&&b.ball>=0).sort(compare);
  if(!list.length)return;
  const previous=m.scoreBallCursor, last=list.at(-1);
  // A newly revised delivery keeps its original identity. Do not replay it as another ball.
  if(previous?.id===last.id){
    if(previous.event?.label!==last.event?.label)m.scoreEvent=null;
    m.scoreBallCursor=last;return;
  }
  // If the journal rolled back or lost its previous window, seed again silently.
  m.scoreBallCursor=last;m.scoreEvent=null;
  if(previous&&last.event&&compare(last,previous)>=0&&list.some(b=>b.id===previous.id)){
    m.scoreEvent={...last.event,id:last.id,at:now};
    m.scorePhase=null;
  }
}

const numeric=value=>typeof value==='number'?value:typeof value==='string'&&/^\d+(?:\.\d+)?$/.test(value)?Number(value):NaN;
const on=value=>value===true||value===1||value==='1';
export function buildBallTimeline(input,format=''){
  const unique=new Map();
  for(const [i,raw] of (Array.isArray(input)?input:[]).slice(-6000).entries()){
    const inn=numeric(raw?.inning??raw?.innings??raw?.scoreboard),over=numeric(raw?.over),ball=numeric(raw?.ball);
    if(!Number.isInteger(inn)||inn<1||inn>20||!Number.isInteger(over)||over<0||over>999||!Number.isFinite(ball)||ball<0||ball>=7)continue;
    const wide=on(raw.wide),nb=on(raw.noball);
    if(ball===0&&!wide&&!nb)continue;
    const ext=typeof raw.xtype==='string'?raw.xtype.toLowerCase():'';
    const wicket=on(raw.wicket)||on(raw.out);
    const runs=numeric(raw.runs??(!wide&&!nb&&!['b','lb'].includes(ext)?raw.bruns??raw.batsman_run:null));
    const n=Number.isSafeInteger(runs)&&runs>=0&&runs<=30?runs:null;
    const extra=wide?'Wd':nb?'Nb':ext==='lb'?'LB':ext==='b'?'B':'';
    if(n===null&&!extra&&!wicket)continue;
    const trailing=n>0?' +'+n:'';
    const result=extra?extra+trailing+(wicket?' · W':''):wicket?'W'+trailing:String(n);
    const code=wide?'wide':nb?'no-ball':wicket?'out':extra?'extras':n===4&&on(raw.four)?'four':n===6&&on(raw.six)?'six':n===0?'dot':'runs';
    const stage=on(raw.superOver)||/super[- _]?over/i.test(raw.stage??'')?'super':'regular';
    const key=keyFor(raw);
    unique.set(key?stage+'|'+inn+'|'+key:'row|'+i,{inn,over,ball,stage,result,code,n,legal:!wide&&!nb&&Number.isInteger(ball)});
  }
  const groups=new Map();
  const rows=[...unique.values()].sort((a,b)=>(a.stage==='super')-(b.stage==='super')||compare(a,b));
  for(const row of rows){
    const k=[row.stage,row.inn,row.over].join('|');
    if(!groups.has(k))groups.set(k,{inning:row.inn,over:row.over+1,stage:row.stage,balls:[],slots:new Set()});
    const group=groups.get(k);
    group.balls.push({label:row.over+'.'+row.ball,result:row.result,code:row.code});
    if(row.legal)group.slots.add(row.ball);
  }
  return [...groups.values()].map(({slots,...group})=>({...group,complete:!/hundred/i.test(format)&&[1,2,3,4,5,6].every(n=>slots.has(n))}));
}
