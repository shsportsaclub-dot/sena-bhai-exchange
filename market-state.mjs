// Match Odds market status, modelled on the Betfair Exchange MarketStatus values
// (OPEN, SUSPENDED, CLOSED) plus a suspend reason, the way exchanges lock a
// cricket market for every delivery, wickets, reviews, weather and feed faults.
import {marketClosed} from './market-close.mjs';

export const REASONS=Object.freeze({
  TECHNICAL:'Technical issue',
  MANAGEMENT:'Suspended by management',
  REVIEW:'Third umpire review',
  WICKET:'Wicket',
  RAIN:'Rain / weather stoppage',
  INNINGS_BREAK:'Innings break',
  BALL_RUNNING:'Ball running'
});
const RANK={BALL_RUNNING:1,INNINGS_BREAK:2,RAIN:3,WICKET:4,REVIEW:5,MANAGEMENT:6,TECHNICAL:7};
export const AUTO_MS=Object.freeze({BALL_RUNNING:5_000,WICKET:8_000,REVIEW:6_000,INNINGS_BREAK:10_000});

// Words the scorer uses when play has stopped for weather or ground conditions.
const WEATHER=/\b(?:rain(?:\s+(?:stops?|stopped|delay(?:ed)?|interrupt(?:s|ed|ion)?|break))?\s+(?:play|delay|has stopped|stops? play)|(?:delayed|stopped|halted|interrupted|suspended)\s+(?:due to|by|because of)\s+(?:rain|bad light|wet outfield|weather)|rain\s+(?:delay|stops play|has stopped play)|bad light|wet outfield|covers (?:are )?on|play (?:is )?(?:suspended|stopped|halted))\b/i;
export const weatherStoppage=text=>typeof text==='string'&&WEATHER.test(text);

const active=(m,now)=>typeof m?.susp==='number'&&m.susp>now;

// Lock the market for a short time. A stronger reason is never replaced by a weaker one while it lasts.
export function autoSuspend(m,reason,ms=AUTO_MS[reason],now=Date.now()){
  if(!m||!Object.hasOwn(RANK,reason)||!Number.isFinite(ms)||ms<=0)return;
  const current=active(m,now)?m.suspReason:null;
  m.susp=Math.max(active(m,now)?m.susp:0,now+ms);
  m.suspReason=current&&Object.hasOwn(RANK,current)&&RANK[current]>RANK[reason]?current:reason;
}

// Every new delivery or score change suspends the market for a few seconds.
export function noteScoreChange(m,before,now=Date.now()){
  if(!m||m.demo||!m.started||m.ended||marketClosed(m)||!before)return null;
  if(Number.isInteger(before.inn)&&before.inn!==m.inn){autoSuspend(m,'INNINGS_BREAK',undefined,now);return 'INNINGS_BREAK';}
  const i=m.inn, a=before.sc?.[i], b=m.sc?.[i];
  if(!a||!b)return null;
  if(b.w>a.w){autoSuspend(m,'WICKET',undefined,now);return 'WICKET';}
  if(b.r!==a.r||b.b!==a.b){autoSuspend(m,'BALL_RUNNING',undefined,now);return 'BALL_RUNNING';}
  return null;
}
export const scoreSnapshot=m=>({inn:m?.inn,sc:(m?.sc??[]).map(s=>({r:s?.r,w:s?.w,b:s?.b}))});

// A score that goes backwards in the same source is a feed correction. Empty innings are missing data, not a rollback.
export function scoreRollback(prev,next){
  for(let i=0;i<2;i++){
    const a=prev?.[i],b=next?.[i];
    if(!a||!b||![a.r,a.w,a.b,b.r,b.w,b.b].every(Number.isSafeInteger))continue;
    if(b.r===0&&b.w===0&&b.b===0)continue;
    if(b.r<a.r||b.w<a.w||b.b<a.b)return {inning:i,from:{r:a.r,w:a.w,b:a.b},to:{r:b.r,w:b.w,b:b.b}};
  }
  return null;
}
// Keep a short history per source so a correction voids placements from the moment the wrong score first showed.
export function trackScore(m,source,now=Date.now()){
  if(!m||m.demo)return null;
  m.scoreTrack??={};
  const t=m.scoreTrack[source]??={history:[]};
  const sc=(m.sc??[]).slice(0,2).map(s=>({r:s?.r,w:s?.w,b:s?.b}));
  const prev=t.history.at(-1)?.sc;
  const back=m.started&&!m.ended&&!marketClosed(m)?scoreRollback(prev,sc):null;
  if(back){
    const to=back.to, wrong=t.history.find(h=>{const s=h.sc[back.inning];return s&&(s.r>to.r||s.w>to.w||s.b>to.b);});
    m.pendingRollback={source,at:now,since:Math.max(wrong?.at??now,now-600_000),...back};
    t.history=[];
  }
  if(!prev||JSON.stringify(prev)!==JSON.stringify(sc))t.history.push({at:now,sc});
  if(t.history.length>40)t.history.splice(0,t.history.length-40);
  return back;
}

// The single answer for "can points be placed on this market right now, and if not, why".
export function marketState(m,control=null,now=Date.now()){
  if(!m)return {status:'CLOSED',reason:null,label:'Closed'};
  if(m.ended||marketClosed(m))return {status:'CLOSED',reason:null,label:'Closed'};
  const pick=reason=>({status:'SUSPENDED',reason,label:REASONS[reason]});
  const tech=m.tech;
  if(tech&&(tech.stale||tech.until>now))return {...pick('TECHNICAL'),...(tech.stale?{}:{until:tech.until})};
  if(control?.suspended)return pick('MANAGEMENT');
  if(m.scorePhase?.code==='review')return pick('REVIEW');
  const timed=active(m,now)&&Object.hasOwn(RANK,m.suspReason)?m.suspReason:active(m,now)?'BALL_RUNNING':null;
  if(timed&&RANK[timed]>=RANK.WICKET)return {...pick(timed),until:m.susp};
  if(m.started&&weatherStoppage(m.statusText))return pick('RAIN');
  if(timed)return {...pick(timed),until:m.susp};
  if(m.scorePhase?.code==='running')return pick('BALL_RUNNING');
  return {status:'OPEN',reason:null,label:'Open'};
}
