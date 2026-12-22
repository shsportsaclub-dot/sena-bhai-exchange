import test from 'node:test';
import assert from 'node:assert/strict';
import {probeOddsCatalog} from '../odds-provider-audit.mjs';
import {makeExchangeOdds} from '../exchange-odds.mjs';
const start='2026-12-22T08:15:00Z',at=Date.parse(start)-10000;
const m={id:'bbl',league:'Big Bash League',fmt:'t20',time:'2026-12-22T08:15:00',teams:[{n:'Sydney Sixers'},{n:'Melbourne Renegades'}]};
const response=(body,status=200)=>Response.json(body,{status,headers:{'x-requests-remaining':'473','x-requests-used':'27','x-requests-last':'0'}});
test('free catalog checks identify exact fixtures, kickoff offsets and unavailable competition mappings without making an odds request',async()=>{
 const calls=[];
 const fetchImpl=async(url,opts)=>{calls.push(url);assert.equal(opts.headers['x-api-key'],'private-test-key');assert.doesNotMatch(url,/private-test-key/);
  return url.endsWith('/sports/')?response([{key:'cricket_big_bash',active:true}]):response([{home_team:'Sydney Sixers',away_team:'Melbourne Renegades',commence_time:'2026-12-22T08:20:00Z'}]);};
 const r=await probeOddsCatalog({key:'private-test-key',fixtures:[m,{...m,id:'domestic',league:'Vijay Hazare Trophy Elite'}],fetchImpl,now:()=>at});
 assert.equal(r.httpStatus,200);assert.equal(r.quotaRemaining,473);assert.equal(r.unmapped,1);
 assert.equal(r.fixtures[0].status,'kickoff-mismatch');assert.equal(r.fixtures[0].offsetSeconds,300);
 assert.equal(calls.length,2);assert.ok(calls.every(x=>!x.includes('/odds')));
 assert.doesNotMatch(JSON.stringify(r),/private-test-key/);
});
test('invalid provider credential is reported without requesting events or exposing response secrets',async()=>{
 let calls=0;
 const r=await probeOddsCatalog({key:'test-secret',fixtures:[m],fetchImpl:async()=>{calls++;return response({message:'test-secret'},401)},now:()=>at});
 assert.equal(r.httpStatus,401);assert.equal(r.state,'http-error');assert.equal(calls,1);
 assert.doesNotMatch(JSON.stringify(r),/test-secret/);
});
test('an existing odds refresh exposes safe upstream status and pair counts, not credentials or rates',async()=>{
 const e=makeExchangeOdds({url:'https://odds.example.com/api',key:'test-secret',exchangeKey:'example',now:()=>at,fetchImpl:async()=>response([{home_team:'Sydney Sixers',away_team:'Melbourne Renegades',commence_time:start,bookmakers:[]}])});
 await e.refresh();
 const status=e.diagnostics();
 assert.equal(status.httpStatus,200);assert.equal(status.events,1);assert.equal(status.paired,0);assert.equal(status.quotaRemaining,473);
 assert.doesNotMatch(JSON.stringify(status),/test-secret|bookmakers|Sydney/);
 const fail=makeExchangeOdds({url:'https://odds.example.com/api',key:'test-secret',exchangeKey:'example',now:()=>at,fetchImpl:async()=>response({error:'test-secret'},429)});
 await fail.refresh();assert.equal(fail.diagnostics().httpStatus,429);assert.doesNotMatch(JSON.stringify(fail.diagnostics()),/test-secret/);
});
