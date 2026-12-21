import {marketClosed} from './market-close.mjs';
import {makeExchangeOdds} from './exchange-odds.mjs';

const URL='https://api.the-odds-api.com/v4/sports/cricket_big_bash/odds?bookmakers=betfair_ex_uk&markets=h2h&oddsFormat=decimal';
const MIN=300_000, MAX=12, FRESH=60_000;
const league=m=>/^big bash league(?:\s|$)/i.test(m?.league||'');
const liveFixtures=(fixtures,at)=>fixtures.filter(m=>league(m)&&!m.demo&&!marketClosed(m)&&
  (m.seenAt==null || (m.seenAt<=at && at-m.seenAt<FRESH))&&Array.isArray(m.teams)&&
  m.teams.length===2&&m.teams.every(t=>typeof t.n==='string'&&t.n)&&typeof m.time==='string');
const open=(m,at)=>!(m.susp===true || (typeof m.susp==='number'&&m.susp>at));
export function createOddsTab({enabled=false,key,now=Date.now,fetchImpl=fetch}={}){
  const configured=!!(enabled&&key?.trim());
  const engine=makeExchangeOdds({url:configured?URL:undefined,key:key?.trim(),exchangeKey:'betfair_ex_uk',now,fetchImpl});
  let count=0, last=-Infinity, day='', pending=null;
  const date=at=>new Date(at).toISOString().slice(0,10);
  const next=at=>Math.max(0,last+MIN,count>=MAX?Date.parse(date(at)+'T00:00:00Z')+86400_000:0);
  const resetDay=at=>{if(day!==date(at)){day=date(at);count=0;}};
  async function read(getMatches,refresh=false){
    let at=now();resetDay(at);
    if(configured && refresh){
      if(pending)await pending;
      else if(at>=next(at)&&liveFixtures(getMatches(),at).some(m=>open(m,at))){
        last=at;count++;
        pending=engine.refresh().finally(()=>{pending=null;});
        await pending;
      }
    }
    at=now();resetDay(at);
    const fixtures=liveFixtures(getMatches(),at);
    const matches=fixtures.sort((a,b)=>a.time.localeCompare(b.time)).map(m=>{
      const q=open(m,at)?engine.resolve(m,fixtures,at):null;
      return {id:m.id,teams:m.teams.map(t=>t.n),startTime:m.time,
        updatedAt:q?q.expiresAt-FRESH:null,expiresAt:q?.expiresAt??null,
        runners:q?q.market.run.map(x=>({name:x.n,back:x.b[0],lay:x.l[0]})):null};
    });
    return {configured,checkedAt:at,lastAttemptAt:Number.isFinite(last)?last:null,
      retryAt:configured&&next(at)>at?next(at):null,matches};
  }
  return {read,configured};
}
