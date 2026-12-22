const FRESH=60_000, LIMIT=1024*1024;
const label=v=>typeof v==='string'?v.normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' '):'';
// Normalize only known national women's suffixes. Do not remove gender,
// fold unrelated club names, or change the exact kickoff requirement.
const womenNation=/^(afghanistan|australia|bangladesh|canada|england|india|ireland|kuwait|namibia|nepal|netherlands|new zealand|oman|pakistan|scotland|south africa|sri lanka|uganda|united arab emirates|united states|usa|west indies|zimbabwe) (?:women|w)$/;
// Same team, different spelling between the score feed and the exchange: "&" or "and", dots and apostrophes.
const norm=v=>label(v).replace(womenNation,'$1 women').replace(/&/g,' and ').replace(/[.'’]/g,'').replace(/\s+/g,' ').trim();
const DRAW='draw';
function stamp(value,utcDefault=false){
  if(typeof value!=='string')return NaN;
  if(utcDefault&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?$/.test(value))value+='Z';
  if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)$/.test(value))return NaN;
  const calendar=Date.parse(value.slice(0,19)+'Z');
  if(!Number.isFinite(calendar)||new Date(calendar).toISOString().slice(0,19)!==value.slice(0,19))return NaN;
  return Date.parse(value);
}
// Same exact normalization and timestamp contract for catalog diagnostics.
export const exchangeTeamKey=norm, exchangeTime=stamp;
export const usageHeaders=headers=>{
  const read=name=>{const v=headers?.get(name);return typeof v==='string'&&/^\d+$/.test(v)&&Number.isSafeInteger(Number(v))?Number(v):null;};
  return {quotaRemaining:read('x-requests-remaining'),quotaUsed:read('x-requests-used'),quotaCost:read('x-requests-last')};
};
function identity(names,time){const x=names.map(norm).sort();return x.length===2&&x[0]&&x[1]&&x[0]!==x[1]&&Number.isFinite(time)?JSON.stringify([x,time]):null;}
const inKey=m=>!m?.demo&&!m?.ended?identity(Array.isArray(m?.teams)?m.teams.map(t=>t?.n):[],stamp(m?.time,true)):null;
export function indexExchange(data,exchangeKey,sportKey){
  if(!Array.isArray(data))throw Error('Invalid exchange feed');
  const idx=new Map();
  for(const e of data){
    if(sportKey&&e?.sport_key!=null&&e.sport_key!==sportKey)continue;
    const id=identity([e?.home_team,e?.away_team],stamp(e?.commence_time));
    if(!id)continue;if(idx.has(id)){idx.set(id,null);continue;}idx.set(id,null);
    const books=(Array.isArray(e.bookmakers)?e.bookmakers:[]).filter(b=>b?.key===exchangeKey);
    if(books.length!==1)continue;const book=books[0];
    const markets=Array.isArray(book.markets)?book.markets:[];
    const back=markets.filter(x=>x?.key==='h2h'),lay=markets.filter(x=>x?.key==='h2h_lay');
    if(back.length!==1||lay.length!==1)continue;
    const times=[back[0],lay[0]].map(s=>stamp(s.last_update??book.last_update));
    if(!times.every(Number.isFinite))continue;
    const expected=[norm(e.home_team),norm(e.away_team)];
    const sides=[back[0],lay[0]].map(m=>{
      const rows=m.outcomes;
      // two runners, or three when the exchange also lists the Draw (football and other sports that can end level)
      if(!Array.isArray(rows)||(rows.length!==2&&rows.length!==3))return null;
      const prices=new Map();for(const r of rows){const n=norm(r?.name),p=r?.price;if((!expected.includes(n)&&!(rows.length===3&&n===DRAW))||prices.has(n)||typeof p!=='number'||!Number.isFinite(p)||p<=1)return null;prices.set(n,p);}
      return expected.every(n=>prices.has(n))?prices:null;
    });
    const names=sides[0]?[...sides[0].keys()]:[];
    if(sides.includes(null)||sides[1].size!==names.length||names.some(n=>!sides[1].has(n)||sides[0].get(n)>sides[1].get(n)))continue;
    idx.set(id,{times,prices:sides});
  }
  return idx;
}
export function makeExchangeOdds({url,key,exchangeKey,sportKey,pollMs,fetchImpl=fetch,now=Date.now}={}){
  const enabled=!!url;
  let endpoint;try{const u=new URL(url);if(u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.hash&&![...u.searchParams.keys()].some(k=>/^(api[_-]?key|token|access_token)$/i.test(k)))endpoint=u.href;}catch{}
  const polling=Number.isFinite(+pollMs)&&+pollMs>=10_000&&+pollMs<=86_400_000?+pollMs:15_000;
  const usable=!!endpoint&&typeof exchangeKey==='string'&&/^[a-z0-9_-]+$/.test(exchangeKey);
  let snapshot=new Map(),pending,backoffUntil=0,attempt=null;
  function refresh(){
    if(!usable||now()<backoffUntil)return Promise.resolve(false);if(pending)return pending;
    pending=(async()=>{
      attempt={checkedAt:now(),state:'network-error',httpStatus:null,events:null,paired:null};
      try{
        const r=await fetchImpl(endpoint,{redirect:'error',signal:AbortSignal.timeout(6000),headers:{accept:'application/json',...(key?{'x-api-key':key}:{})}});
        attempt={...attempt,httpStatus:r.status,...usageHeaders(r.headers),state:r.ok?'invalid-response':'http-error'};
        if(!r.ok||!r.body||Number(r.headers.get('content-length'))>LIMIT){
          if(r.status===429){const raw=r.headers.get('retry-after'),seconds=raw&&/^\d+$/.test(raw)?+raw:NaN;backoffUntil=now()+Math.max(60_000,Number.isFinite(seconds)?seconds*1000:(Date.parse(raw)-now()||0));}
          await r.body?.cancel();throw Error('Odds feed unavailable');
        }
        const reader=r.body.getReader(),parts=[];let length=0;
        try{for(;;){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;if(length>LIMIT){await reader.cancel();throw Error('Odds feed too large');}parts.push(value);}}finally{reader.releaseLock();}
        const data=JSON.parse(Buffer.concat(parts,length).toString('utf8'));snapshot=indexExchange(data,exchangeKey,sportKey);attempt={...attempt,state:'ok',events:data.length,paired:[...snapshot.values()].filter(Boolean).length};return true;
      }catch{snapshot=new Map();return false;}
    })().finally(()=>{pending=null});return pending;
  }
  return { enabled,refresh,diagnostics:()=>attempt?{...attempt}:null,start(){if(!usable)return;void refresh();const t=setInterval(refresh,polling);t.unref();return ()=>clearInterval(t);},
    resolve(m,fixtures,at=now()){
      const id=inKey(m), entry=id&&snapshot.get(id);
      if(!entry||entry.times.some(t=>t>at||at-t>=FRESH))return null;
      let count=0;for(const f of fixtures)if(inKey(f)===id&&++count>1)return null;
      if(count!==1)return null;
      const [back,lay]=entry.prices;
      const run=m.teams.map(t=>({n:t.n,b:[back.get(norm(t.n))],l:[lay.get(norm(t.n))]}));
      if(back.has(DRAW))run.push({n:'Draw',b:[back.get(DRAW)],l:[lay.get(DRAW)]});
      return {expiresAt:Math.min(...entry.times)+FRESH,market:{key:'mo',name:'Match Odds',type:'odds',run}};
    }};
}
