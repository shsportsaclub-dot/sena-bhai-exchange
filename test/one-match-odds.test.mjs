import assert from 'node:assert/strict';
import {test} from 'node:test';
import {probeStarsHeat} from '../one-match-odds.mjs';
const start = '2026-12-21T08:15:00Z';
const at = Date.parse('2026-12-21T08:45:10Z');
const match = {home_team:'Melbourne Stars',away_team:'Brisbane Heat',commence_time:start,
 bookmakers:[{key:'betfair_ex_uk',last_update:'2026-12-21T08:45:00Z',markets:[
  {key:'h2h',outcomes:[{name:'Melbourne Stars',price:1.5},{name:'Brisbane Heat',price:2.3}]},
  {key:'h2h_lay',outcomes:[{name:'Melbourne Stars',price:1.6},{name:'Brisbane Heat',price:2.4}]}
 ]}]};
test('authenticates via the header and validates fresh, exact paired prices without printing them',async()=>{
 let calls=0;
 const r=await probeStarsHeat({key:'mock-secret',now:()=>at,fetchImpl:async(url,opts)=>{
  calls++;const u=new URL(url);assert.equal(u.origin,'https://api.the-odds-api.com');assert.equal(u.searchParams.get('bookmakers'),'betfair_ex_uk');
  assert.equal(u.searchParams.has('apiKey'),false);assert.equal(opts.headers['x-api-key'],'mock-secret');assert.equal(opts.redirect,'error');
  return Response.json([match]);
 }});
 assert.equal(calls,1);assert.deepEqual(r,{status:'verified',http:200});
});
test('ignores wrong fixture and unavailable or stale market pairs',async()=>{
 const simulate=async m=>probeStarsHeat({key:'x',now:()=>at,fetchImpl:async()=>Response.json([m])});
 assert.equal((await simulate({...match,commence_time:'2026-12-21T08:30:00Z'})).status,'fixture_missing');
 assert.equal((await simulate({...match,bookmakers:[{...match.bookmakers[0],markets:[match.bookmakers[0].markets[0]]}]})).status,'pair_unusable');
 assert.equal((await simulate({...match,bookmakers:[{...match.bookmakers[0],last_update:'2026-12-21T08:44:00Z'}]})).status,'pair_unusable');
});
test('skips without a key or after the fixed deadline, and only reports a safe error code',async()=>{
 const unused=()=>assert.fail('unexpected request');
 assert.equal((await probeStarsHeat({now:()=>at,fetchImpl:unused})).status,'skipped');
 assert.equal((await probeStarsHeat({key:'x',now:()=>Date.parse('2026-12-22T00:00:00Z'),fetchImpl:unused})).status,'skipped');
 assert.deepEqual(await probeStarsHeat({key:'x',now:()=>at,fetchImpl:async()=>new Response('hidden detail',{status:401})}),{status:'request_failed',http:401});
});
test('reports a recognized provider auth code without ever logging an arbitrary response',async()=>{
 const base={key:'  mock-secret  ',now:()=>at};
 const r=await probeStarsHeat({...base,fetchImpl:async(url,opts)=>{
  assert.equal(opts.headers['x-api-key'],'mock-secret');
  return Response.json({error_code:'INVALID_KEY',message:'private message ignored'},{status:401});
 }});
 assert.deepEqual(r,{status:'request_failed',http:401,code:'INVALID_KEY'});
 assert.deepEqual(await probeStarsHeat({...base,fetchImpl:async()=>Response.json({error_code:'noisy-token'},{status:401})}),{status:'request_failed',http:401});
});
