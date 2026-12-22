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
 ['ball running','running'],['ball in play','running'],['ball in progress','running'],['in play','running'],
 ['review','review'],['review in progress','review'],['third umpire','review'],['third umpire review','review'],['drs review','review'],['decision pending','review']
]);
export const PHASE_FRESH_MS=25_000;
function keyFor(b){
  const id=b?.id??b?._key;
  return (typeof id==='string'||typeof id==='number')&&String(id).trim().length<=160?String(id).trim():'';
}
// A re-bowled delivery after a wide or no-ball carries a fourth id part ("2.2.6.2"), so it sorts after the first try.
const subOf=id=>{const x=/^\d+\.\d+\.\d+\.(\d{1,2})$/.exec(id);return x?+x[1]:1;};
function compare(a,b){return a.inn-b.inn||a.over-b.over||a.ball-b.ball||(a.sub??1)-(b.sub??1);}
export function observeBallEvents(m,j,now=Date.now()){
  if(!m.started||m.demo||m.marketFinal||m.ended||j?.ended||clean(j?.sc?.live?.state)==='complete'){
    m.scorePhase=null;m.scoreEvent=null;return;
  }
  // The score feed reports the ball state as live.code ("in_play", "review", ...); older feeds used state/phase text.
  const live=j?.sc?.live;
  const phase=[live?.code,live?.state,live?.phase,live?.text,j?.sc?.status,j?.status].map(s=>phases.get(clean(s))).find(Boolean);
  const phaseAt=j?.checkedAt;
  m.scorePhase=phase&&Number.isFinite(phaseAt)&&phaseAt<=now&&now-phaseAt<PHASE_FRESH_MS?{code:phase,label:phase==='review'?'THIRD UMPIRE · REVIEW':'BALL RUNNING',at:phaseAt}:null;
  const list=(Array.isArray(j?.balls)?j.balls:[]).map(b=>({
    id:keyFor(b), sub:subOf(keyFor(b)), inn:Number(b?.inning??b?.innings),over:Number(b?.over),ball:Number(b?.ball),event:classifyBall(b)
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
    // A wide or no-ball and the ball bowled again can arrive under the same id: keep both, so no wide drops out.
    unique.set(key?stage+'|'+inn+'|'+key+(wide?'|wd':nb?'|nb':''):'row|'+i,{inn,over,ball,stage,result,code,n,legal:!wide&&!nb&&Number.isInteger(ball)});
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

// The last overs of one innings for the score panel: "0,2,0,4,wd,wk,6 (13-1) | 0,0,0,1,2,0 (14-1)".
// Each over lists its deliveries in order, then the team score after the last delivery recorded in it.
function token(raw){
  const wide=on(raw.wide),nb=on(raw.noball),ext=typeof raw.xtype==='string'?raw.xtype.toLowerCase():'';
  if(on(raw.wicket)||(typeof raw.out==='string'&&raw.out.trim()))return 'wk';
  const runs=numeric(raw.runs),bat=numeric(raw.bruns??raw.batsman_run);
  const n=Number.isSafeInteger(runs)&&runs>=0&&runs<=30?runs:null;
  if(wide)return n>1?n+'wd':'wd';
  if(nb)return Number.isSafeInteger(bat)&&bat>0?bat+'nb':'nb';
  if(ext==='lb'||ext==='b')return (n||1)+ext;
  return n===null?null:String(n);
}
function scoreAfter(raw){
  const x=/^\s*(\d{1,4})\s*[/-]\s*(\d{1,2})\s*$/.exec(String(raw?.score??''));
  return x&&+x[2]<=10?x[1]+'-'+x[2]:null;
}
export function recentOvers(input,inning,count=2){
  const rows=[];
  for(const [i,raw] of (Array.isArray(input)?input:[]).slice(-6000).entries()){
    const inn=numeric(raw?.inning??raw?.innings),over=numeric(raw?.over),ball=numeric(raw?.ball);
    if(inn!==inning||!Number.isInteger(over)||over<0||over>999||!Number.isFinite(ball)||ball<0||ball>=7)continue;
    if(on(raw.superOver)||/super[- _]?over/i.test(raw.stage??''))continue;
    const t=token(raw);if(!t)continue;
    const id=keyFor(raw),runs=numeric(raw.runs);
    // a revised record of the same delivery replaces the older one (a wide and the re-bowled ball stay apart)
    const same=id?id+(on(raw.wide)?'|wd':on(raw.noball)?'|nb':''):'';
    if(same){const k=rows.findIndex(r=>r.same===same);if(k>=0)rows.splice(k,1);}
    rows.push({over,ball,sub:subOf(id),i,t,same,runs:Number.isSafeInteger(runs)&&runs>=0&&runs<=30?runs:0,wicket:on(raw.wicket),total:scoreAfter(raw)});
  }
  rows.sort((a,b)=>a.over-b.over||a.ball-b.ball||a.sub-b.sub||a.i-b.i);
  const groups=[];
  for(const r of rows){
    let g=groups.at(-1);
    if(!g||g.over!==r.over+1){g={over:r.over+1,balls:[],runs:0,wickets:0,score:null,total:null};groups.push(g);}
    g.balls.push(r.t);g.runs+=r.runs;if(r.wicket)g.wickets++;if(r.total)g.total=r.total;
    // the bracket after an over shows that over alone (runs, and wickets when any fell); the team total sits under it
    g.score=g.wickets?g.runs+'-'+g.wickets:String(g.runs);
  }
  return groups.slice(-Math.max(1,count));
}

// Every over of every innings: that over's own runs (and wickets) and the team total at its end, for the over strip.
export function overScores(input){
  const out=[];
  for(let inning=1;inning<=4;inning++)for(const g of recentOvers(input,inning,999))out.push({inning,over:g.over,score:g.score,total:g.total});
  return out.slice(-200);
}
