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
