// Sportbex (Betfair exchange mirror) turned into the same event shape the rest of Sena Bhai already reads,
// so matching, freshness and the Back/Lay checks stay exactly as they are for The Odds API.
// Docs: competition-list/{sport} → event-list/{sport}/{competition} → market-all-list/{event} → listMarketBook (10 markets per call).
import {exchangeTeamKey} from './exchange-odds.mjs';
const FANCY_TTL=5_000, LIST_TTL=900_000, FAR_TTL=60_000, NEAR=3*3600_000, LIST_RETRY=60_000, LIMIT=4*1024*1024, WINDOW_BEFORE=36*3600_000;
// One gate per Sportbex account: calls go one at a time with a small gap, and after "too many requests" (429)
// every reader waits (Retry-After, else 15 s doubling to 5 min) instead of asking again and staying blocked.
const gates=new Map();
function gateFor(id){if(!gates.has(id))gates.set(id,{until:0,strikes:0,chain:Promise.resolve(),last:0});return gates.get(id);}
export function sportbexCooling(base,key=''){const g=gates.get(sportbexBase(base)+'|'+key);return g&&g.until>Date.now()?g.until:0;}
// Betfair event type ids, which Sportbex uses as sportId
export const SPORTBEX_SPORTS={cricket:4,football:1,soccer:1,tennis:2,basketball:7522,hockey:7524,baseball:7511,rugby:5};
export const SPORTBEX_TRIAL='https://trial-api.sportbex.com';
export function sportbexBase(raw){
  if(typeof raw!=='string')return null;let u;try{u=new URL(raw.trim());}catch{return null;}
  if(!/^https?:$/.test(u.protocol)||u.username||u.password||u.hash||u.search)return null;
  return u.origin+u.pathname.replace(/\/+$/,'').replace(/\/api\/betfair$/,'');
}
const best=(rows,lay)=>{const p=(Array.isArray(rows)?rows:[]).map(r=>r?.price).filter(x=>typeof x==='number'&&Number.isFinite(x)&&x>1);
  return p.length?(lay?Math.min(...p):Math.max(...p)):null;};
const teamName=n=>/^the draw$/i.test(String(n??'').trim())?'Draw':String(n??'').trim();
export function sportbexToEvents(events,markets,books,{sportKey='sportbex',at=Date.now()}={}){
  const byMarket=new Map((Array.isArray(books)?books:[]).map(b=>[String(b?.marketId),b]));
  const out=[];
  for(const m of markets){
    const book=byMarket.get(String(m.marketId));const ev=events.get(String(m?.event?.id??m.eventId));
    if(!book||!ev||book.status!=='OPEN')continue;
    const names=new Map((m.runners||[]).map(r=>[String(r.selectionId),teamName(r.runnerName)]));
    const teams=[...names.values()].filter(n=>n!=='Draw');if(teams.length!==2)continue;
    const back=[],lay=[];let ok=true;
    for(const r of book.runners||[]){const n=names.get(String(r?.selectionId));if(!n||r.status!=='ACTIVE'){ok=false;break;}
      const b=best(r.ex?.availableToBack,false),l=best(r.ex?.availableToLay,true);if(b==null||l==null){ok=false;break;}
      back.push({name:n,price:b});lay.push({name:n,price:l});}
    if(!ok||back.length!==names.size)continue;
    const stamp=new Date(at).toISOString();
    out.push({sport_key:sportKey,home_team:teams[0],away_team:teams[1],commence_time:String(ev.openDate??m.marketStartTime??''),
      bookmakers:[{key:'betfair_ex_uk',last_update:stamp,markets:[{key:'h2h',last_update:stamp,outcomes:back},{key:'h2h_lay',last_update:stamp,outcomes:lay}]}]});
  }
  return out;
}

// Fancy / Session lines from Sportbex's cricket fancy feed. Each line has a NO (lay) and YES (back) run line with its rate.
// The feed sends some rows as JSON text, so parse those again. Rows with no name or no line are left out.
export function sportbexFancy(raw){
  const list=Array.isArray(raw?.fancy)?raw.fancy:Array.isArray(raw?.data?.fancy)?raw.data.fancy:[];
  const num=v=>{const n=Number(v);return Number.isFinite(n)&&n>0?n:null;};
  const out=[];
  for(const item of list){
    let r=item;if(typeof r==='string'){try{r=JSON.parse(r);}catch{continue;}}
    if(!r||typeof r!=='object')continue;
    const name=String(r.RunnerName??'').trim();if(!name||name.length>80)continue;
    const no=num(r.LayPrice1),yes=num(r.BackPrice1);
    const status=String(r.GameStatus??'').trim();
    out.push({key:'sbf'+String(r.SelectionId??out.length).replace(/[^\w-]/g,''),n:name,no,noRate:num(r.LaySize1),yes,yesRate:num(r.BackSize1),
      susp:!!status&&!/^(active|open)?$/i.test(status)||no==null&&yes==null,status:status||null,kind:String(r.gtype??'').trim()||null});
  }
  return out.slice(0,60);
}

// Bookmaker rows from the same feed: one row per team with a back and lay rate per 100 points.
// Rates come either per 100 (45), as a fraction (0.45) or as decimal odds (1.45); all become per 100.
export function sportbexBookmaker(raw){
  const list=Array.isArray(raw?.bookmaker)?raw.bookmaker:Array.isArray(raw?.data?.bookmaker)?raw.data.bookmaker:[];
  const per100=v=>{const t=String(v??'').trim(),n=Number(t);if(!t||!Number.isFinite(n)||n<=0)return null;
    const r=n<1?n*100:t.includes('.')&&n<10?(n-1)*100:n;return r>0&&r<10000?Math.round(r*100)/100:null;};
  const out=[];
  for(const item of list){
    let r=item;if(typeof r==='string'){try{r=JSON.parse(r);}catch{continue;}}
    if(!r||typeof r!=='object')continue;
    const name=String(r.nat??r.RunnerName??'').trim();if(!name||name.length>80)continue;
    const back=per100(r.b1),lay=per100(r.l1),status=String(r.s??'').trim();
    out.push({n:name,back,lay,susp:!!status&&!/^(active|open)$/i.test(status)||back==null&&lay==null,status:status||null,market:String(r.mname??'Bookmaker').trim().slice(0,60)});
  }
  return out.slice(0,10);
}

export function createSportbexFeed({base,key='',sport='cricket',ahead=sport==='cricket'?7*86400_000:6*3600_000,fetchImpl=fetch,now=Date.now,spacing=fetchImpl===fetch?150:0,fancyTtl=FANCY_TTL}={}){
  const root=sportbexBase(typeof base==='function'?base():base), sportId=SPORTBEX_SPORTS[sport];
  const headers={accept:'application/json',...(key?{'sportbex-api-key':key}:{})};
  let lists={at:-Infinity,events:new Map(),markets:[]}, calls=0, farAt=-Infinity;
  const marketOf=new Map(); // event id -> its Match Odds market (or null); market ids never change, so ask once
  const bookCache=new Map(); // market id -> {at, status, openAt, runners:{selectionId:{back:[[price,size]x3], lay:[...]}}} (last ladders kept while suspended)
  const gate=gateFor(root+'|'+key);
  async function get(path,body){
    if(Date.now()<gate.until){const e=Error('Sportbex cooling down after 429');e.status=429;e.cooling=true;throw e;}
    const turn=gate.chain.then(async()=>{const wait=gate.last+spacing-Date.now();if(wait>0)await new Promise(ok=>setTimeout(ok,wait));});
    gate.chain=turn.catch(()=>{});await turn;
    if(Date.now()<gate.until){const e=Error('Sportbex cooling down after 429');e.status=429;e.cooling=true;throw e;}
    gate.last=Date.now();
    calls++;const r=await fetchImpl(root+path,{method:body?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(8000),
      headers:body?{...headers,'content-type':'application/json'}:headers,...(body?{body:JSON.stringify(body)}:{})});
    if(r.status===429){const ra=Number(r.headers?.get?.('retry-after'));gate.strikes=Math.min(gate.strikes+1,6);
      // Say once per wait what Sportbex answered (its message and any limit headers; never the key)
      try{const hd={};r.headers?.forEach?.((v,k)=>{if(/limit|remaining|reset|retry|quota/i.test(k))hd[k]=String(v).slice(0,80);});
        const txt=(await r.clone().text()).slice(0,300).replace(/[A-Za-z0-9_-]{24,}/g,'[hidden]');
        console.warn('SENA_SPORTBEX_LIMIT '+JSON.stringify({path:path.replace(/\/\d{3,}.*/,'/…'),strikes:gate.strikes,headers:hd,body:txt}));}catch{}
      gate.until=Date.now()+(ra>0&&ra<=600?ra*1000:Math.min(300_000,15_000*2**(gate.strikes-1)));}
    else if(r.ok)gate.strikes=0;
    if(!r.ok){await r.body?.cancel?.();const e=Error('Sportbex HTTP '+r.status);e.status=r.status;throw e;}
    const text=await r.text();if(text.length>LIMIT)throw Error('Sportbex answer too large');
    const j=JSON.parse(text);return Array.isArray(j)?j:Array.isArray(j?.data)?j.data:j?.data??j;
  }
  // A failed list load keeps the lists we already have and tries again in a minute, not on every read.
  async function loadLists(at){
    try{await loadListsNow(at);}catch(e){if(!lists.markets.length)throw e;lists={...lists,at:at-LIST_TTL+LIST_RETRY};}
  }
  async function loadListsNow(at){
    const comps=await get('/api/betfair/competition-list/'+sportId);
    const events=new Map(),markets=[];
    for(const c of Array.isArray(comps)?comps:[]){const cid=c?.competition?.id??c?.id;if(cid==null)continue;
      const evs=await get('/api/betfair/event-list/'+sportId+'/'+encodeURIComponent(cid));
      for(const e of Array.isArray(evs)?evs:[]){const ev=e?.event??e,t=Date.parse(ev?.openDate);
        if(ev?.id==null||!Number.isFinite(t)||t<at-WINDOW_BEFORE||t>at+ahead)continue;events.set(String(ev.id),ev);}}
    for(const id of events.keys()){
      if(!marketOf.has(id)){
        const ms=await get('/api/betfair/market-all-list/'+encodeURIComponent(id));
        const mo=(Array.isArray(ms)?ms:[]).find(x=>/^match odds$/i.test(String(x?.marketName??'').trim()));
        marketOf.set(id,mo?{...mo,eventId:id}:null);
      }
      if(marketOf.get(id))markets.push(marketOf.get(id));
    }
    for(const id of [...marketOf.keys()])if(!events.has(id))marketOf.delete(id);
    lists={at,events,markets};
  }
  // Answers like a fetch Response, so makeExchangeOdds can read it unchanged.
  async function respond(){
    const at=now();calls=0;
    if(!root||!sportId)return new Response('[]',{status:400});
    try{
      if(at-lists.at>=LIST_TTL)await loadLists(at);
      // Prices every read only for matches in play or starting within 3 hours; later matches once a minute (saves the daily quota)
      const startOf=m=>Date.parse(lists.events.get(String(m.eventId))?.openDate);
      const near=lists.markets.filter(m=>!(startOf(m)>at+NEAR)),far=at-farAt>=FAR_TTL?lists.markets.filter(m=>startOf(m)>at+NEAR):[];
      if(far.length)farAt=at;
      const ask=[...near,...far],books=[];
      for(let i=0;i<ask.length;i+=10){
        const ids=ask.slice(i,i+10).map(m=>String(m.marketId)).join(',');
        books.push(...[].concat(await get('/api/betfair/listMarketBook',{marketIds:ids})||[]));
      }
      const ladder=(list,desc)=>(Array.isArray(list)?list:[]).map(x=>[Number(x?.price),Number(x?.size)]).filter(([p,z])=>Number.isFinite(p)&&p>1&&Number.isFinite(z)&&z>=0)
        .sort((a,b)=>desc?b[0]-a[0]:a[0]-b[0]).slice(0,3);
      for(const b of books){const id=String(b?.marketId??'');if(!id)continue;
        const prev=bookCache.get(id),runners={...(prev?.runners??{})};
        for(const r of b.runners||[]){const k=String(r?.selectionId),back=ladder(r?.ex?.availableToBack,true),lay=ladder(r?.ex?.availableToLay,false);
          if(back.length&&lay.length)runners[k]={back,lay};}
        bookCache.set(id,{at,status:String(b.status??''),openAt:b.status==='OPEN'?at:prev?.openAt??null,runners});}
      const data=sportbexToEvents(lists.events,lists.markets,books,{sportKey:'sportbex_'+sport,at:now()});
      return new Response(JSON.stringify(data),{status:200,headers:{'content-type':'application/json','x-sportbex-calls':String(calls)}});
    }catch(e){return new Response('[]',{status:e?.status||502});}
  }
  // The score feed and the exchange can list a start time a few minutes apart. When exactly one exchange match has the
  // same two teams within 12 hours, use the exchange's own start time so the match pairs; otherwise leave it as it is.
  function alignTime(names,time){
    const t=Date.parse(/[zZ]|[+-]\d\d:\d\d$/.test(time||'')?time:time+'Z');if(!Number.isFinite(t)||names.length!==2)return time;
    const want=names.map(exchangeTeamKey).sort().join('|');
    const hits=lists.markets.filter(m=>{const ev=lists.events.get(String(m.eventId)),o=Date.parse(ev?.openDate);
      const pair=(m.runners||[]).map(r=>teamName(r.runnerName)).filter(n=>n!=='Draw').map(exchangeTeamKey).sort().join('|');
      return pair===want&&Number.isFinite(o)&&Math.abs(o-t)<=12*3600_000;});
    return hits.length===1?String(lists.events.get(String(hits[0].eventId)).openDate):time;
  }
  // The exchange event for two team names near a start time (exactly one match), or null.
  function eventFor(names,time){
    const t=Date.parse(/[zZ]|[+-]\d\d:\d\d$/.test(time||'')?time:time+'Z');if(!Number.isFinite(t)||names.length!==2)return null;
    const want=names.map(exchangeTeamKey).sort().join('|');
    const hits=lists.markets.filter(m=>{const ev=lists.events.get(String(m.eventId)),o=Date.parse(ev?.openDate);
      const pair=(m.runners||[]).map(r=>teamName(r.runnerName)).filter(n=>n!=='Draw').map(exchangeTeamKey).sort().join('|');
      return pair===want&&Number.isFinite(o)&&Math.abs(o-t)<=12*3600_000;});
    return hits.length===1?String(hits[0].eventId):null;
  }
  const fancyCache=new Map(), fancyPending=new Map(); // event id -> {at, answer}; event id -> capture on its way
  const lastLines=new Map();  // event|line -> last open prices, shown greyed while the line is suspended
  async function fancy(names,time){
    if(sport!=='cricket'||!root)return {state:'off',rows:[]};
    const at=now();
    if(at-lists.at>=LIST_TTL){try{await loadLists(at);}catch(e){return {state:'error',httpStatus:e?.status??null,rows:[]};}}
    const id=eventFor(names,time);if(!id)return {state:'no-event',rows:[]};
    const hit=fancyCache.get(id);if(hit&&at-hit.at<fancyTtl)return hit.answer;
    // One capture serves everyone: readers who ask while it is on its way share the same answer
    if(fancyPending.has(id))return fancyPending.get(id);
    const job=fancyNow(id,at).finally(()=>fancyPending.delete(id));fancyPending.set(id,job);return job;
  }
  async function fancyNow(id,at){
    let answer;
    try{const raw=await get('/api/betfair/fancy-bookmaker-odds/'+encodeURIComponent(id));const rows=sportbexFancy(raw),bookmaker=sportbexBookmaker(raw);
      // During a ball the feed zeroes the prices of suspended lines: keep showing the last ones (greyed, locked) for 5 minutes
      for(const r of rows){const k=id+'|'+r.key,last=lastLines.get(k);
        if(r.no!=null||r.yes!=null){if(!r.susp)lastLines.set(k,{no:r.no,yes:r.yes,noRate:r.noRate,yesRate:r.yesRate,at});}
        else if(r.susp&&last&&at-last.at<300_000)Object.assign(r,{no:last.no,yes:last.yes,noRate:last.noRate,yesRate:last.yesRate,held:true});}
      for(const r of bookmaker){const k=id+'|bm|'+r.n,last=lastLines.get(k);
        if(r.back!=null&&r.lay!=null){if(!r.susp)lastLines.set(k,{back:r.back,lay:r.lay,at});}
        else if(r.susp&&last&&at-last.at<300_000)Object.assign(r,{back:last.back,lay:last.lay,held:true});}
      for(const [k,v] of lastLines)if(at-v.at>600_000)lastLines.delete(k);
      const b0=(Array.isArray(raw?.bookmaker)?raw.bookmaker:[])[0];
      answer={state:rows.length?'ok':'empty',rows,bookmaker,rawBook:b0&&typeof b0==='object'?{b1:b0.b1,l1:b0.l1,s:b0.s,nat:b0.nat}:null,at};}
    catch(e){answer={state:'error',httpStatus:e?.status??null,rows:[],at};}
    fancyCache.set(id,{at,answer});
    for(const [k,v] of fancyCache)if(at-v.at>60_000)fancyCache.delete(k);
    return answer;
  }
  // The exchange ladder for a match: up to 3 Back and 3 Lay prices with volume per team, and the market's own status.
  function bookFor(names,time){
    const id=eventFor(names,time);if(!id)return null;const mk=marketOf.get(id),book=mk?bookCache.get(String(mk.marketId)):null;if(!book)return null;
    const runners=[];for(const r of mk.runners||[]){const n=teamName(r.runnerName);if(n==='Draw')continue;const l=book.runners[String(r.selectionId)];if(l)runners.push({name:n,back:l.back,lay:l.lay});}
    return {at:book.at,status:book.status,openAt:book.openAt,runners};
  }
  return {configured:!!root&&!!sportId,respond,alignTime,fancy,bookFor,forget(){fancyCache.clear();},reset(){lists={at:-Infinity,events:new Map(),markets:[]};}};
}

// One Sportbex account for the whole site: a reader per sport, made when first needed.
export function createSportbexHub({base,key='',fetchImpl=fetch,now=Date.now,fancyTtl}={}){
  const root=sportbexBase(base),feeds=new Map();
  return {configured:!!root,base:root,
    // Sportbex said "too many requests" (daily limit) and we are waiting: other odds sources may stand in meanwhile
    cooling(){return sportbexCooling(root,key)>0;},
    feed(sport){const s=sport==='soccer'?'football':sport;if(!root||!SPORTBEX_SPORTS[s])return null;
      if(!feeds.has(s))feeds.set(s,createSportbexFeed({base:root,key,sport:s,fetchImpl,now,...(fancyTtl?{fancyTtl}:{})}));return feeds.get(s);},
    // A cheap call that proves the address and key work (the cricket competition list).
    async check(){const r=await fetchImpl(root+'/api/betfair/competition-list/4',{redirect:'error',signal:AbortSignal.timeout(8000),
      headers:{accept:'application/json',...(key?{'sportbex-api-key':key}:{})}});
      const text=r.ok?await r.text():'';let n=null;try{const j=JSON.parse(text);n=(Array.isArray(j)?j:j?.data)?.length??null;}catch{}
      return {ok:r.ok&&Number.isInteger(n),status:r.status,competitions:n};}};
}
