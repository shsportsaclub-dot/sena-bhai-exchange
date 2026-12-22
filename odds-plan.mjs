// One shared pace for every price check sent to The Odds API (cricket and other sports).
// The provider reports the credits used and left after each call. A small plan (the free 500) keeps the
// old careful limits. A paid plan spreads what is left over the rest of the month, so a bigger plan
// checks more often, down to one check per competition every 10 seconds, and never runs out early.
export const FREE_PLAN_MAX=1000, PAID_MIN_PER_KEY=10_000, PAID_MAX_GAP=300_000, ACTIVE_HOURS=16;
export function createOddsPlan({now=Date.now}={}){
  let remaining=null,used=null,lastAny=-Infinity;
  const lastByKey=new Map();
  const note=info=>{
    const r=info?.quotaRemaining,u=info?.quotaUsed;
    if(Number.isSafeInteger(r)&&r>=0)remaining=r;
    if(Number.isSafeInteger(u)&&u>=0)used=u;
  };
  const paid=()=>remaining!==null&&used!==null&&used+remaining>FREE_PLAN_MAX;
  // days left in this calendar month (UTC), counting today
  const daysLeft=at=>{const d=new Date(at),last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();return Math.max(1,last-d.getUTCDate()+1);};
  // milliseconds between any two checks so the credits last the month
  const gap=(at=now())=>{
    if(!paid())return null;
    if(remaining<=0)return Infinity;
    return Math.min(PAID_MAX_GAP,Math.max(1_000,daysLeft(at)*ACTIVE_HOURS*3600e3/remaining));
  };
  const perKey=(at=now())=>{const g=gap(at);return g===null?null:Math.max(PAID_MIN_PER_KEY,g);};
  // when this competition may be checked again (null: now)
  function nextAt(key,at=now()){
    const g=gap(at);if(g===null)return null;
    if(!Number.isFinite(g))return Infinity;
    const next=Math.max(lastAny+g,(lastByKey.get(key)??-Infinity)+perKey(at));
    return next>at?next:null;
  }
  const take=(key,at=now())=>{lastAny=at;lastByKey.set(key,at);};
  const status=(at=now())=>({plan:remaining===null?'unknown':paid()?'paid':'free',remaining,used,
    checkEverySeconds:paid()&&Number.isFinite(perKey(at))?Math.round(perKey(at)/1000):null});
  const reset=()=>{remaining=null;used=null;lastAny=-Infinity;lastByKey.clear();};
  return {note,paid,gap,perKey,nextAt,take,status,reset};
}
