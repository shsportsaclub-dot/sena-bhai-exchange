import {isSuperOverPhase,marketClosed} from './market-close.mjs';
import {makeExchangeOdds} from './exchange-odds.mjs';

const URL=key=>'https://api.the-odds-api.com/v4/sports/'+key+'/odds?bookmakers=betfair_ex_uk&markets=h2h&oddsFormat=decimal';
const MIN=300_000, MAX=12, FRESH=60_000, AUTO_INTERVAL=1800_000, AUTO_MAX=6, AUTO_BATCH=3, DAY=86400_000;
const competitions=[
  [/^big bash league(?:\s|$)/i,'cricket_big_bash'],
  [/^(?:indian premier league|ipl)(?:\s|$)/i,'cricket_ipl'],
  [/^(?:pakistan super league|psl)(?:\s|$)/i,'cricket_psl'],
  [/^(?:caribbean premier league|cpl)(?:\s|$)/i,'cricket_caribbean_premier_league'],
  [/^(?:vitality )?t20 blast(?:\s|$)/i,'cricket_t20_blast'],
  [/^the hundred\s*(?:[-·:]\s*)?women(?:'s)?(?:\s|$)/i,'cricket_the_hundred_womens'],
  [/^the hundred(?:\s|$)/i,'cricket_the_hundred'],
  [/^(?:icc )?women(?:'s)? (?:cricket )?world cup(?:\s|$)/i,'cricket_icc_world_cup_womens'],
  [/^icc (?:men(?:'s)? )?(?:cricket )?world cup(?:\s|$)/i,'cricket_icc_world_cup'],
  [/^(?:icc )?(?:women(?:'s)? t20 world cup|t20 women(?:'s)? world cup)(?:\s|$)/i,'cricket_t20_world_cup_womens'],
  [/^(?:icc )?(?:men(?:'s)? )?t20 world cup(?:\s|$)/i,'cricket_t20_world_cup'],
  [/^icc (?:men(?:'s)? )?champions trophy(?:\s|$)/i,'cricket_icc_trophy'],
  [/^(?:men(?:'s)? )?asia cup(?:\s|$)/i,'cricket_asia_cup']
];
// ICC Full and Associate Members that play international T20s. A tour between two of them is checked on the
// International Twenty20 exchange listing; only teams the exchange actually lists ever get a rate.
const nations=new Set(('afghanistan|australia|bangladesh|canada|england|india|ireland|kuwait|namibia|nepal|netherlands|new zealand|oman|pakistan|scotland|south africa|sri lanka|uganda|united arab emirates|united states|usa|west indies|zimbabwe'+
 '|argentina|austria|bahamas|bahrain|belgium|belize|bermuda|bhutan|botswana|brazil|bulgaria|cambodia|cameroon|cayman islands|chile|china|cook islands|costa rica|croatia|cyprus|czech republic|czechia|denmark|estonia|eswatini|fiji|finland|france|gambia|germany|ghana|gibraltar|greece|guernsey|hong kong|hungary|indonesia|isle of man|israel|italy|japan|jersey|kenya|lesotho|luxembourg|malawi|malaysia|maldives|mali|malta|mexico|mongolia|mozambique|myanmar|nigeria|norway|panama|papua new guinea|peru|philippines|portugal|qatar|romania|rwanda|samoa|saudi arabia|serbia|seychelles|sierra leone|singapore|slovenia|south korea|spain|st helena|suriname|sweden|switzerland|tanzania|thailand|turkey|vanuatu|zambia').split('|'));
const canonical=x=>String(x??'').normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ');
const country=x=>canonical(x).replace(/ (?:men|women|w)$/,'');
export function cricketOddsKey(m){
  const league=canonical(m?.league),fmt=canonical(m?.fmt);
  if(!league||/\bqualif|\bplay-?off\b/.test(league)||!/^(?:|t20i?|odi|one day international)$/.test(fmt))return null;
  if(/\bwomen\b/.test(league)&&!/the hundred|world cup/.test(league)&&!/\btour of\b/.test(league)&&!/\bin [a-z ]+ \d{4}/.test(league))return null;
  for(const [pattern,key] of competitions)if(pattern.test(league))return key;
  const countries=m?.teams?.map(t=>country(t.n))??[];
  if(countries.length!==2||!countries.every(c=>nations.has(c)&&league.includes(c)))return null;
  if(!/\btour of\b|\bin [a-z ]+ \d{4}/.test(league))return null;
  return /^t20i?$/.test(fmt)?'cricket_international_t20':/^(?:odi|one day international)$/.test(fmt)?'cricket_odi':null;
}
const liveFixtures=(fixtures,at,keyOf=cricketOddsKey)=>fixtures.filter(m=>!m.demo&&!marketClosed(m)&&!isSuperOverPhase(m)&&
  (m.seenAt==null || (m.seenAt<=at && at-m.seenAt<FRESH))&&Array.isArray(m.teams)&&
  m.teams.length===2&&m.teams.every(t=>typeof t.n==='string'&&t.n)&&typeof m.time==='string'&&keyOf(m));
const open=(m,at)=>!(m.susp===true || (typeof m.susp==='number'&&m.susp>at));

export const SPORTBEX_KEY='sportbex_cricket', SPORTBEX_GAP=10_000, ODDSPAPI_KEY='oddspapi_cricket', ODDSPAPI_GAP=300_000, ODDSPAPI_DAY=8;
export function createOddsTab({enabled=false,key,plan=null,sportbex=null,oddspapi=null,now=Date.now,fetchImpl=fetch,sbGap=SPORTBEX_GAP,paused=()=>false}={}){
  // sportbex: a function giving the Sportbex account when the Super Admin chose it (every Betfair cricket match, no monthly limit)
  // While Sportbex is waiting out its daily limit, The Odds API key (if saved) stands in for Match Odds
  const opFeedNow=()=>{const f=typeof oddspapi==='function'?oddspapi():oddspapi;return f?.configured?f:null;};
  const sbNow=()=>{const h=typeof sportbex==='function'?sportbex():sportbex;return h?.configured&&!(h.cooling?.()&&(keyNow()||opFeedNow()))?h.feed('cricket'):null;};
  // key may be a function, so a key the Super Admin saves takes effect without a restart
  const keyNow=()=>{const k=typeof key==='function'?key():key;return typeof k==='string'?k.trim():'';};
  // OddsPapi (free ~250 a month) is last in line: only when Sportbex is waiting and The Odds API has no key or no credits left
  const opNow=()=>{const f=opFeedNow();if(!f||sbNow())return null;
    const h=typeof sportbex==='function'?sportbex():sportbex;if(h?.configured&&!h.cooling?.())return null;
    return keyNow()&&plan?.status?.().remaining!==0?null:f;};
  const isOn=()=>!!(enabled&&(sbNow()||keyNow()||opNow()));
  const engines=new Map();let engineKey='';
  let sbFeed=null,opFeed=null,opLast=-Infinity,opCount=0;
  function engine(keyName){
    const sb=sbNow();
    if(keyName===ODDSPAPI_KEY){const op=opNow();
      if(op!==opFeed){engines.delete(ODDSPAPI_KEY);opFeed=op;}
      if(!engines.has(ODDSPAPI_KEY))engines.set(ODDSPAPI_KEY,makeExchangeOdds({url:op?'https://oddspapi.feed/cricket':undefined,exchangeKey:'betfair_ex_uk',sportKey:ODDSPAPI_KEY,now,fetchImpl:()=>op.respond()}));
      return engines.get(ODDSPAPI_KEY);
    }
    if(keyName===SPORTBEX_KEY){
      if(sb!==sbFeed){engines.delete(SPORTBEX_KEY);sbFeed=sb;}
      if(!engines.has(SPORTBEX_KEY))engines.set(SPORTBEX_KEY,makeExchangeOdds({url:sb?'https://sportbex.feed/cricket':undefined,exchangeKey:'betfair_ex_uk',sportKey:SPORTBEX_KEY,now,fetchImpl:()=>sb.respond()}));
      return engines.get(SPORTBEX_KEY);
    }
    const k=keyNow();if(k!==engineKey){for(const n of [...engines.keys()])if(n!==SPORTBEX_KEY)engines.delete(n);engineKey=k;}
    if(!engines.has(keyName))engines.set(keyName,makeExchangeOdds({
      url:k?URL(keyName):undefined,key:k,exchangeKey:'betfair_ex_uk',sportKey:keyName,now,fetchImpl
    }));
    return engines.get(keyName);
  }
  const check=k=>{const e=engine(k);plan?.take(k,now());return e.refresh().finally(()=>plan?.note(e.diagnostics()));};
  let count=0,last=-Infinity,day='',pending=null,automaticCount=0,lastAuto=-Infinity;
  const lastByKey=new Map();
  const date=at=>new Date(at).toISOString().slice(0,10);
  const next=at=>Math.max(0,last+MIN,count>=MAX?Date.parse(date(at)+'T00:00:00Z')+86400_000:0);
  const resetDay=at=>{if(day!==date(at)){day=date(at);count=0;automaticCount=0;opCount=0;}};
  let sbLast=-Infinity;
  async function read(getMatches,refresh=false,mid=null){
    let at=now();resetDay(at);
    // Odds held by the Super Admin: nothing is asked upstream; everyone gets the last capture
    if(paused())refresh=false;
    const forced=refresh==='force';if(forced)refresh=true;
    const automatic=refresh==='auto';
    const configured=isOn(), sb=sbNow(), op=sb?null:opNow();
    const keyOf=sb?(()=>SPORTBEX_KEY):op?(()=>ODDSPAPI_KEY):cricketOddsKey;
    if(configured&&op){
      // OddsPapi: one check at a time, 5 minutes apart, 8 a day, only when someone asks for fresh odds
      if(pending)await pending;
      else if((refresh===true||automatic)&&at-opLast>=ODDSPAPI_GAP&&opCount<ODDSPAPI_DAY&&liveFixtures(getMatches(),at,keyOf).length){
        opLast=at;opCount++;last=at;pending=engine(ODDSPAPI_KEY).refresh().finally(()=>{pending=null;});await pending;
      }
    }else if(configured&&sb){
      // Sportbex: one call set covers every match; no monthly limit, so check every 10 s while anyone is looking
      if(pending)await pending;
      else if((refresh===true||automatic)&&(forced||at-sbLast>=sbGap)&&liveFixtures(getMatches(),at,keyOf).length){
        sbLast=at;last=at;pending=engine(SPORTBEX_KEY).refresh().finally(()=>{pending=null;});await pending;
      }
    }else if(configured&&(refresh===true||automatic)&&plan?.paid()){
      // paid plan: check every live competition (and the one asked about) as often as the plan allows
      if(pending)await pending;
      else{
        const due=[...new Set(liveFixtures(getMatches(),at).filter(m=>open(m,at)&&(m.started||m.id===mid)).map(cricketOddsKey))]
          .filter(k=>plan.nextAt(k,at)===null).slice(0,3);
        if(due.length){last=at;pending=Promise.all(due.map(check)).finally(()=>{pending=null;});await pending;}
      }
    }else if(configured&&(refresh===true||automatic)){
      if(pending)await pending;
      else if(at>=next(at)&&(!automatic||(automaticCount<AUTO_MAX&&at-lastAuto>=AUTO_INTERVAL))){
        let candidates=liveFixtures(getMatches(),at).filter(m=>open(m,at)&&(!mid||m.id===mid));
        if(automatic){
          candidates=candidates.filter(m=>{
            const time=Date.parse(m.time.endsWith('Z')||/[+-]\d\d:\d\d$/.test(m.time)?m.time:m.time+'Z');
            return m.started||Number.isFinite(time)&&time>=at&&time-at<=DAY;
          }).sort((a,b)=>(lastByKey.get(cricketOddsKey(a))??0)-(lastByKey.get(cricketOddsKey(b))??0)||
              Number(!!b.started)-Number(!!a.started)||a.time.localeCompare(b.time));
        }
        const slots=[...new Set(candidates.map(cricketOddsKey))].slice(0,Math.min(MAX-count,automatic?Math.min(AUTO_BATCH,AUTO_MAX-automaticCount):MAX));
        if(slots.length){
          last=at;count+=slots.length;
          if(automatic){lastAuto=at;automaticCount+=slots.length;}
          for(const k of slots)lastByKey.set(k,at);
          pending=Promise.all(slots.map(check)).finally(()=>{pending=null;});
          await pending;
        }
      }
    }
    at=now();resetDay(at);
    const fixtures=liveFixtures(getMatches(),at,keyOf);
    const byKey=new Map();
    for(const f of fixtures){const k=keyOf(f);if(!byKey.has(k))byKey.set(k,[]);byKey.get(k).push(f);}
    const matches=fixtures.sort((a,b)=>a.time.localeCompare(b.time)).map(m=>{
      const k=keyOf(m);
      const fit=x=>sb&&k===SPORTBEX_KEY?{...x,time:sb.alignTime(x.teams.map(t=>t.n),x.time)}:x;
      const q=configured&&open(m,at)?engine(k).resolve(fit(m),byKey.get(k).map(fit),at):null;
      return {id:m.id,teams:m.teams.map(t=>t.n),startTime:m.time,
        updatedAt:q?q.expiresAt-FRESH:null,expiresAt:q?.expiresAt??null,
        runners:q?q.market.run.map(x=>({name:x.n,back:x.b[0],lay:x.l[0]})):null};
    });
    const paidNext=op?Math.max(opLast+ODDSPAPI_GAP,opCount>=ODDSPAPI_DAY?Date.parse(date(at)+'T00:00:00Z')+DAY:0):sb?sbLast+sbGap:plan?.paid()?Math.min(...[...byKey.keys()].map(k=>plan.nextAt(k,at)??at)):null;
    return {configured,checkedAt:at,lastAttemptAt:Number.isFinite(last)?last:null,
      retryAt:!configured?null:(op||sb||plan?.paid())?(Number.isFinite(paidNext)&&paidNext>at?paidNext:null):next(at)>at?next(at):null,matches};
  }
  return {read,get configured(){return isOn();},active:()=>sbNow()?'sportbex':opNow()?'oddspapi':keyNow()?'theoddsapi':null,diagnostics:()=>[...engines].flatMap(([sportKey,e])=>{const status=e.diagnostics();return status?[{sportKey,...status}]:[];})};
}
