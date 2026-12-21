import {makeExchangeOdds} from './exchange-odds.mjs';

const EXCHANGE = 'betfair_ex_uk';
const START = '2026-12-21T08:15:00Z';
const DEADLINE = Date.parse('2026-12-21T09:20:00Z');
const TEAMS = ['Melbourne Stars', 'Brisbane Heat'];
const URL = 'https://api.the-odds-api.com/v4/sports/cricket_big_bash/odds?bookmakers=betfair_ex_uk&markets=h2h&oddsFormat=decimal';

export async function probeStarsHeat({key, now=Date.now, fetchImpl=fetch}={}) {
  if (!key?.trim() || now() >= DEADLINE) return {status:'skipped'};
  let http, code, exact = false;
  const allowedCodes = new Set(['MISSING_KEY','INVALID_KEY','DEACTIVATED_KEY','OUT_OF_USAGE_CREDITS','EXCEEDED_FREQ_LIMIT','INVALID_BOOKMAKERS','UNDEFINED_SPORT','MARKET_NOT_SUPPORTED']);
  // The existing adapter enforces same event, same exchange, both prices and freshness.
  const fixture = {time:START, teams:TEAMS.map(n=>({n}))};
  // Observe exact fixture presence from the same response, without a second API call.
  const probe = makeExchangeOdds({url:URL, key:key.trim(), exchangeKey:EXCHANGE, now, fetchImpl:async (...args)=>{
    const response=await fetchImpl(...args);
    http=response.status;
    if (!response.body) return response;
    const stream=response.body.getReader();
    const parts=[];
    let size=0;
    try {
      for (;;) {
        const {done,value}=await stream.read();
        if(done)break;
        size+=value.byteLength;
        if(size>(response.ok?1024*1024:4096)){await stream.cancel();throw Error('Response size');}
        parts.push(value);
      }
    } finally {stream.releaseLock();}
    const rows=JSON.parse(Buffer.concat(parts,size).toString('utf8'));
    if(!response.ok) {
      if(allowedCodes.has(rows?.error_code))code=rows.error_code;
      return new Response(null,{status:http});
    }
    if(!Array.isArray(rows))throw Error('Response format');
    const expected=TEAMS.map(n=>n.toLowerCase()).sort().join('|');
    const matching=rows.filter(r=>Date.parse(r?.commence_time)===Date.parse(START) &&
      [r?.home_team,r?.away_team].map(n=>typeof n==='string'?n.normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' '):'').sort().join('|')===expected);
    exact=matching.length>0;
    return Response.json(matching);
  }});
  if(!await probe.refresh())return {status:'request_failed',http,...(code?{code}:{})};
  if(!exact)return {status:'fixture_missing',http};
  return {status:probe.resolve(fixture,[fixture])?'verified':'pair_unusable',http};
}
