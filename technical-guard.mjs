// Technical guard: when a live match's score feed stops, or its score goes
// backwards, the market is suspended and every open placement made on the bad
// data is voided with the exact points it locked (lay liability included).
import {marketClosed} from './market-close.mjs';

export const STALE_MS=90_000, RECOVER_MS=20_000, ROLLBACK_SUSPEND_MS=30_000, ALERT_AFTER_MS=60_000, MAX_INCIDENTS=200;

const guarded=m=>!!m&&!m.demo&&m.live&&m.started&&!m.ended&&!marketClosed(m);
export const lastFeedAt=m=>Math.max(Number.isFinite(m?.seenAt)?m.seenAt:0,Number.isFinite(m?.detailAt)?m.detailAt:0);
const title=m=>`${m.teams?.[0]?.n??'Team A'} v ${m.teams?.[1]?.n??'Team B'}`;

function voidWindow(db,m,from,now,cause){
  const voided=[],notices=[];
  for(const b of db.bets){
    if(b.st||b.mid!==m.id||!Number.isSafeInteger(b.at)||b.at<from||b.at>now||!Number.isSafeInteger(b.risk)||b.risk<0)continue;
    const u=Object.hasOwn(db.users,b.uid)?db.users[b.uid]:null;
    b.st='void';b.pl=0;b.at2=now;b.voidReason='TECHNICAL';b.voidCause=cause;b.techVoidAt=now;
    if(u){u.pts+=b.risk;b.settledBalanceAfter=u.pts;}
    voided.push({bet:b.id,uid:b.uid,risk:b.risk,stake:b.stake,kind:b.kind,runner:b.runner,rate:b.rate,at:b.at});
    const n=technicalVoidNotice(b);if(u&&n)notices.push(n);
  }
  return {voided,notices};
}
export function technicalVoidNotice(b){
  if(!b?.id||!b.uid||b.st!=='void'||b.voidReason!=='TECHNICAL'||!Number.isSafeInteger(b.techVoidAt)||!Number.isSafeInteger(b.risk))return null;
  return {noticeId:'techvoid-'+b.id,noticeFor:b.uid,at:b.techVoidAt,kind:'technical-void',match:b.match,amount:b.risk,
    balanceAfter:b.settledBalanceAfter,cause:b.voidCause};
}

function openIncident(db,m,kind,now,windowStart,extra,fence){
  fence?.suspend(m.id,{role:'super'},now);
  const {voided,notices}=voidWindow(db,m,windowStart,now,kind);
  const incident={id:'tech-'+m.id.slice(0,60)+'-'+now,mid:m.id,match:title(m),kind,detectedAt:now,windowStart,...extra,
    voided,points:voided.reduce((a,v)=>a+v.risk,0)};
  db.technicalIncidents=[incident,...(db.technicalIncidents??[])].slice(0,MAX_INCIDENTS);
  return {incident,notices};
}

export function runTechnicalGuard({db,matches,fence,now=Date.now(),staleMs=STALE_MS,listOkAt=0}){
  const notices=[],incidents=[];
  for(const m of matches.values()){
    if(!guarded(m)){if(m?.pendingRollback)delete m.pendingRollback;continue;}
    // A match the working live list no longer carries has left the feed (finished or removed): not a feed fault.
    const listWorking=listOkAt>0&&now-listOkAt<=staleMs, dropped=listWorking&&(m.seenAt??0)<listOkAt-30_000&&now-(m.detailAt??0)>staleMs;
    const last=lastFeedAt(m), stale=!dropped&&last>0&&now-last>staleMs;
    if(stale&&!m.tech?.stale){
      const r=openIncident(db,m,'STALE_FEED',now,last,{lastFeedAt:last},fence);
      m.tech={kind:'STALE_FEED',since:now,stale:true,until:Infinity,lastFeedAt:last,incident:r.incident.id};
      notices.push(...r.notices);incidents.push(r.incident);
    } else if(!stale&&m.tech?.stale){
      m.tech={...m.tech,stale:false,recoveredAt:now,until:now+RECOVER_MS};
    }
    const back=m.pendingRollback;
    if(back){
      delete m.pendingRollback;
      const r=openIncident(db,m,'SCORE_ROLLBACK',now,back.since,{rollback:{inning:back.inning,from:back.from,to:back.to,source:back.source}},fence);
      m.tech={kind:'SCORE_ROLLBACK',since:now,stale:!!m.tech?.stale,until:Math.max(now+ROLLBACK_SUSPEND_MS,m.tech?.stale?Infinity:0),incident:r.incident.id};
      notices.push(...r.notices);incidents.push(r.incident);
    }
  }
  return {notices,incidents,changed:incidents.length>0};
}

// Messages for the red notice bar. Active while the market is held, then a short "restored" line.
export function technicalAlerts(matches,now=Date.now(),visible=()=>true){
  const out=[];
  for(const m of matches.values()){
    const t=m?.tech;
    if(!t||m.demo||!visible(m.id))continue;
    const name=title(m);
    if(t.stale||t.until>now){
      out.push({matchId:m.id,kind:t.kind,active:true,since:t.since,message:t.kind==='SCORE_ROLLBACK'
        ?`Technical issue on ${name}: the score was corrected. Match Odds suspended. Points placed on the wrong score are returned in full.`
        :t.stale?`Technical issue on ${name}: live score feed interrupted. Match Odds suspended. Points placed during the delay are returned in full.`
        :`${name}: live score feed is back. Match Odds reopen in a few seconds.`});
    } else if(now-t.until<ALERT_AFTER_MS&&!marketClosed(m)&&!m.ended){
      out.push({matchId:m.id,kind:t.kind,active:false,since:t.since,message:`${name}: technical issue resolved. Match Odds open again.`});
    }
  }
  return out.sort((a,b)=>b.active-a.active||b.since-a.since);
}

// Admin record: Super Admin sees every incident; an Admin sees the voids of their own players only.
export function incidentsFor(db,actor,mid,ownPlayer){
  if(!['super','admin'].includes(actor?.role))return [];
  return (db.technicalIncidents??[]).filter(x=>!mid||x.mid===mid).map(x=>{
    const voided=actor.role==='super'?x.voided:x.voided.filter(v=>ownPlayer(actor,db.users[v.uid]));
    return {...x,voided,points:voided.reduce((a,v)=>a+v.risk,0)};
  }).slice(0,50);
}
