import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const start='2026-12-21T08:15:00Z';
const fixture={id:'fixture-a',league:'Big Bash League 2026-27',time:start,teams:[{n:'Melbourne Stars'},{n:'Brisbane Heat'}],started:true};
function market(at,kind='betfair_ex_uk'){
 const p=[{name:'Melbourne Stars',price:1.8},{name:'Brisbane Heat',price:2.05}];
 return [{home_team:p[0].name,away_team:p[1].name,commence_time:start,bookmakers:[{key:kind,last_update:new Date(at).toISOString(),markets:[{key:'h2h',outcomes:p},{key:'h2h_lay',outcomes:p.map(x=>({...x,price:x.price+.05}))}]}]}];
}
test('read-only BBL tab returns exact fresh pairs and never fills missing odds',async()=>{
 const {createOddsTab}=await import('../odds-tab.mjs');
 let at=Date.parse(start), calls=0;
 const service=createOddsTab({enabled:true,key:'test-server-only',now:()=>at,fetchImpl:async (url,opts)=>{
  assert.equal(new URL(url).origin,'https://api.the-odds-api.com');
  assert.equal(opts.headers['x-api-key'],'test-server-only');
  calls++; return Response.json(market(at));
 }});
 const matches=()=>[fixture,{...fixture,id:'ended',ended:true},{...fixture,id:'mock',demo:true},{...fixture,id:'other',league:'Another League'}];
 assert.equal((await service.read(matches)).matches[0].runners,null);
 const j=await service.read(matches,true);
 assert.equal(calls,1);
 assert.equal(j.matches.length,1);
 assert.equal(j.matches[0].runners[0].back,1.8);
 assert.equal(j.matches[0].runners[1].lay,2.0999999999999996);
 assert.equal(j.matches[0].updatedAt,at);
 assert.equal(j.matches[0].expiresAt,at+60000);
 assert.equal(JSON.stringify(j).includes('test-server-only'),false);
 at+=60_000;
 assert.equal((await service.read(matches,true)).matches[0].runners,null);
 assert.equal(calls,1);
});
test('quota is shared across callers; 12 calls per UTC day and 5 min between attempts',async()=>{
 const {createOddsTab}=await import('../odds-tab.mjs');
 let at=Date.parse(start), calls=0;
 const service=createOddsTab({enabled:true,key:'key',now:()=>at,fetchImpl:async()=>{calls++;return Response.json(market(at));}});
 const fixtures=()=>[fixture];
 await Promise.all(Array.from({length:12},()=>service.read(fixtures,true)));
 assert.equal(calls,1);
 for(let i=0;i<12;i++){at+=300_000;await service.read(fixtures,true);}
 assert.equal(calls,12);
 at=Date.parse('2026-12-22T00:00:00Z');
 await service.read(fixtures,true);
 assert.equal(calls,13);
});
test('disabled, closed, suspended, stale and ambiguous fixtures never expose odds',async()=>{
 const {createOddsTab}=await import('../odds-tab.mjs');
 const at=Date.parse(start), fail=async()=>assert.fail('should not spend a request');
 const off=createOddsTab({enabled:false,key:'key',now:()=>at,fetchImpl:fail});
 assert.equal((await off.read(()=>[fixture],true)).configured,false);
 const service=createOddsTab({enabled:true,key:'key',now:()=>at,fetchImpl:async()=>Response.json(market(at))});
 assert.equal((await service.read(()=>[{...fixture,susp:at+10000}],true)).matches[0].runners,null);
 assert.equal((await service.read(()=>[fixture,{...fixture,id:'duplicate'}],true)).matches[0].runners,null);
 assert.equal((await service.read(()=>[{...fixture,seenAt:at-65_000}],true)).matches.length,0);
});
test('server isolates Odds route from the existing points route',()=>{
 const server=readFileSync(new URL('../server.js',import.meta.url),'utf8');
 assert.match(server,/R\['GET \/api\/market-odds'\]\s*=.*who\(req\)/s);
 assert.match(server,/R\['POST \/api\/bet'\]/);
});
test('health exposes configured status for deployment checks without odds or secrets',()=>{
 const src=readFileSync(new URL('../server.js',import.meta.url),'utf8');
 const health=src.split('\n').find(l=>l.includes("u.pathname === '/health'"));
 assert.ok(health.includes('marketOddsEnabled: marketOddsTab.configured'));
 assert.ok(!health.includes('process.env'));
});

test('covered cricket leagues and international formats match independently, without borrowing quotes',async()=>{
 const {createOddsTab}=await import('../odds-tab.mjs');
 const at=Date.parse(start),calls=[];
 const international={id:'ind-sl',league:'Sri Lanka tour of India 2026',fmt:'t20',time:start,teams:[{n:'India'},{n:'Sri Lanka'}]};
 const odi={id:'wi-odi',league:'India Women tour of South Africa 2026',fmt:'odi',time:start,teams:[{n:'South Africa Women'},{n:'India Women'}]};
 const unsupported={id:'domestic',league:'Vijay Hazare Trophy Elite 2026-27',fmt:'odi',time:start,teams:[{n:'Karnataka'},{n:'Kerala'}]};
 const qualifiers={...odi,id:'qualifiers',league:'ICC World Cup Qualifier Playoff'};
 const staleId={...international,id:'wrong-time',time:'2026-12-21T08:16:00Z'};
 const make=(teams,key)=>market(at).map(e=>({...e,sport_key:key,home_team:teams[0].n,away_team:teams[1].n,bookmakers:e.bookmakers.map(b=>({...b,markets:b.markets.map(m=>({...m,outcomes:m.outcomes.map((o,i)=>({...o,name:teams[i].n}))}))}))}));
 const s=createOddsTab({enabled:true,key:'key',now:()=>at,fetchImpl:async(url)=>{
  const key=new URL(url).pathname.split('/')[3];calls.push(key);
  if(key==='cricket_big_bash')return Response.json(make(fixture.teams,key));
  if(key==='cricket_international_t20')return Response.json(make(international.teams,key));
  if(key==='cricket_odi')return Response.json(make(odi.teams,'cricket_international_t20'));
  throw Error(key);
 }});
 const read=()=>[fixture,international,odi,unsupported,qualifiers,staleId];
 const out=await s.read(read,true);
 assert.deepEqual(calls.sort(),['cricket_big_bash','cricket_international_t20','cricket_odi']);
 assert.equal(out.matches.find(x=>x.id==='ind-sl').runners[0].name,'India');
 assert.equal(out.matches.find(x=>x.id==='wrong-time').runners,null);
 assert.equal(out.matches.find(x=>x.id==='wi-odi').runners,null);
 assert.ok(!out.matches.some(x=>['domestic','qualifiers'].includes(x.id)));
 await s.read(read,true);assert.equal(calls.length,3);
});

test('automatic Home lookups refresh covered quotes once per window and preserve manual budget',async()=>{
 const {createOddsTab}=await import('../odds-tab.mjs');
 let at=Date.parse(start),calls=0;
 const s=createOddsTab({enabled:true,key:'key',now:()=>at,fetchImpl:async()=>{calls++;return Response.json(market(at));}});
 const current=()=>[fixture];
 const simultaneous=await Promise.all(Array.from({length:10},()=>s.read(current,'auto')));
 assert.equal(calls,1);
 assert.ok(simultaneous.every(r=>r.matches[0].runners?.[0]?.back===1.8));
 at+=300_000;
 assert.equal((await s.read(current,'auto')).matches[0].runners,null);
 assert.equal(calls,1);
 await s.read(current,true);assert.equal(calls,2);
 for(let i=0;i<8;i++){at+=1800_000;await s.read(current,'auto');}
 assert.equal(calls,7,'six automatic requests plus one manual');
 await s.read(current,true);assert.equal(calls,8);
});

test('one automatic refresh checks different eligible cricket buckets within the existing daily quota',async()=>{
 const {createOddsTab}=await import('../odds-tab.mjs');
 let at=Date.parse(start), calls=[];
 const fixtures=[fixture,
  {...fixture,id:'intl-t20',league:'Sri Lanka tour of India 2026',fmt:'t20',teams:[{n:'India'},{n:'Sri Lanka'}]},
  {...fixture,id:'intl-odi',league:'India Women tour of South Africa 2026',fmt:'odi',teams:[{n:'India Women'},{n:'South Africa Women'}]}];
 const s=createOddsTab({enabled:true,key:'test',now:()=>at,fetchImpl:async url=>{calls.push(new URL(url).pathname.split('/')[3]);return Response.json([]);}});
 await s.read(()=>fixtures,'auto');
 assert.deepEqual(calls.sort(),['cricket_big_bash','cricket_international_t20','cricket_odi']);
 for(let i=0;i<5;i++){at+=1800_000;await s.read(()=>fixtures,'auto');}
 assert.equal(calls.length,6);
});

test('women national-team labels match explicit aliases without matching men, wrong times or duplicates',async()=>{
 const {createOddsTab}=await import('../odds-tab.mjs');
 const at=Date.parse(start);
 const women={...fixture,id:'women',league:'India Women tour of South Africa 2026',fmt:'odi',teams:[{n:'South Africa Women'},{n:'India Women'}]};
 const men={...women,id:'men',league:'India tour of South Africa 2026',teams:[{n:'South Africa'},{n:'India'}]};
 const rows=market(at).map(e=>({...e,home_team:'South Africa W',away_team:'India W',bookmakers:e.bookmakers.map(b=>({...b,markets:b.markets.map(m=>({...m,outcomes:m.outcomes.map((o,i)=>({...o,name:i?'India Women':'South Africa W'}))}))}))}));
 const s=createOddsTab({enabled:true,key:'test',now:()=>at,fetchImpl:async()=>Response.json(rows)});
 const list=[women,men,{...women,id:'wrong-start',time:'2026-12-21T08:16:00Z'}];
 const out=await s.read(()=>list,true);
 assert.deepEqual(out.matches.find(m=>m.id==='women').runners?.map(r=>[r.name,r.back]),[['South Africa Women',1.8],['India Women',2.05]]);
 assert.ok(out.matches.filter(m=>m.id!=='women').every(m=>m.runners===null));
 const collision=await s.read(()=>[women,{...women,id:'alias-collision',teams:[{n:'South Africa W'},{n:'India W'}]}]);
 assert.ok(collision.matches.every(m=>m.runners===null));
});

test('a match-specific refresh uses only its market bucket without bypassing freshness or the shared cooldown',async()=>{
 const {createOddsTab}=await import('../odds-tab.mjs');
 let at=Date.parse(start),calls=[];
 const other={id:'intl',league:'Sri Lanka tour of India 2026',fmt:'t20',time:start,teams:[{n:'India'},{n:'Sri Lanka'}],started:true};
 const service=createOddsTab({enabled:true,key:'test',now:()=>at,fetchImpl:async(url)=>{
  calls.push(new URL(url).pathname.split('/')[3]);return Response.json(market(at));
 }});
 const matches=()=>[other,fixture];
 await service.read(matches,true,'missing');
 assert.deepEqual(calls,[]);
 const out=await service.read(matches,true,fixture.id);
 assert.deepEqual(calls,['cricket_big_bash']);
 assert.equal(out.matches.find(m=>m.id===fixture.id).runners[0].back,1.8);
 at+=60000;
 assert.equal((await service.read(matches,true,fixture.id)).matches.find(m=>m.id===fixture.id).runners,null);
 assert.equal(calls.length,1);
 at+=240000;
 const duplicate=await service.read(()=>[other,fixture,{...fixture,id:'duplicate-bbl'}],true,fixture.id);
 assert.equal(duplicate.matches.find(m=>m.id===fixture.id).runners,null);
});
test('while Sportbex waits out its daily limit, the saved Odds API key gives Match Odds',async()=>{
 const {createOddsTab}=await import('../odds-tab.mjs');
 let at=Date.parse(start), calls=0, cooling=true, sbCalls=0;
 const hub={configured:true,cooling:()=>cooling,feed:()=>({respond:async()=>{sbCalls++;return new Response('[]',{status:429});},alignTime:(n,t)=>t})};
 const service=createOddsTab({enabled:true,key:'key',sportbex:hub,now:()=>at,fetchImpl:async(url)=>{assert.equal(new URL(url).origin,'https://api.the-odds-api.com');calls++;return Response.json(market(at));}});
 const j=await service.read(()=>[fixture],true);
 assert.equal(calls,1);assert.equal(sbCalls,0);
 assert.equal(j.matches[0].runners[0].back,1.8);
 cooling=false;at+=20_000;await service.read(()=>[fixture],true);
 assert.equal(sbCalls,1,'Sportbex is asked again once its wait is over');
});
test('OddsPapi stands in when Sportbex waits and there is no Odds API key; 5 minutes apart, 8 a day',async()=>{
 const {createOddsTab}=await import('../odds-tab.mjs');
 let at=Date.parse(start),calls=0;
 const hub={configured:true,cooling:()=>true,feed:()=>({respond:async()=>new Response('[]',{status:429}),alignTime:(n,t)=>t})};
 const op={configured:true,respond:async()=>{calls++;return Response.json(market(at).map(e=>({...e,sport_key:'oddspapi_cricket'})));}};
 const service=createOddsTab({enabled:true,key:'',sportbex:hub,oddspapi:op,now:()=>at,fetchImpl:async()=>{throw Error('The Odds API must not be asked');}});
 const j=await service.read(()=>[fixture],true);
 assert.equal(calls,1);assert.equal(j.matches[0].runners[0].back,1.8);assert.equal(service.active(),'oddspapi');
 at+=60_000;await service.read(()=>[fixture],true);assert.equal(calls,1);
 for(let i=0;i<10;i++){at+=300_000;await service.read(()=>[fixture],true);}
 assert.equal(calls,8);
});
