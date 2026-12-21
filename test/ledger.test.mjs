import test from 'node:test';
import assert from 'node:assert/strict';
import { accountLedger } from '../ledger.mjs';
const at=Date.parse('2026-12-21T01:00:00+05:30');
const users={owner:{id:'owner',role:'super'},staff:{id:'staff',role:'admin'},rival:{id:'rival',role:'admin'},p1:{id:'p1',role:'user',by:'staff',pts:600},p2:{id:'p2',role:'user',by:'rival',pts:400}};
const bets=[
  {id:'past',uid:'p1',match:'Old match',at:Date.parse('2026-12-13T23:59:59+05:30')},
  {id:'one',uid:'p1',match:'India v Australia',at,at2:at+1000,rate:1.8,stake:100,st:'won',risk:100,pl:80},
  {id:'two',uid:'p2',match:'Secret match',at,stake:50,st:null},
  {id:'edge',uid:'p1',match:'Outside',at:Date.parse('2026-12-22T00:00:00+05:30')}
];
const pointGrants=[{playerId:'staff',grantedBy:'owner',kind:'allocation',amount:3000,at},{playerId:'p1',grantedBy:'staff',amount:100,at}];
const state={users,bets,pointGrants,pointReserve:3000};
test('seven IST days by default and separate recorded settlements',()=>{
 const r=accountLedger(state,users.p1,{},at+10000);
 assert.equal(r[0],200);assert.equal(r[1].from,'2026-12-15');assert.equal(r[1].to,'2026-12-21');
 assert.deepEqual(r[1].entries.map(e=>e.kind).sort(),['placed','points','settled']);
 assert.equal(r[1].entries.find(e=>e.kind==='settled').profit,80);
 assert.equal(r[1].entries.find(e=>e.kind==='placed').sport,'Cricket');
 assert.equal(r[1].entries.find(e=>e.kind==='placed').rate,1.8);
 assert.ok(!JSON.stringify(r).includes('"staff"'));
 assert.equal(accountLedger(state,users.staff,{id:'p2'},at)[0],404);
 assert.equal(accountLedger(state,users.staff,{id:'rival'},at)[0],404);
 assert.equal(accountLedger(state,users.p1,{id:'p2'},at)[0],404);
 assert.ok(!JSON.stringify(accountLedger(state,users.staff,{},at+10000)).includes('Secret match'));
 assert.deepEqual(accountLedger(state,users.staff,{},at+10000)[1].accounts.map(u=>u.id),['staff','p1']);
 assert.ok(JSON.stringify(accountLedger(state,users.owner,{},at+10000)).includes('Secret match'));
});
test('date validation, older records, settled-only range and pagination',()=>{
 assert.equal(accountLedger(state,users.p1,{from:'2026-02-30',to:'2026-12-21'},at)[0],400);
 assert.equal(accountLedger(state,users.p1,{from:'2026-12-21',to:'2026-12-20'},at)[0],400);
 assert.equal(accountLedger(state,users.p1,{from:'2026-12-13',to:'2026-12-13'},at)[1].entries[0].match,'Old match');
 const rows=Array.from({length:51},(_,i)=>({...bets[1],id:'r'+i,at:at-i,at2:0}));
 const first=accountLedger({...state,bets:rows,pointGrants:[]},users.p1,{},at+10000)[1];
 const second=accountLedger({...state,bets:rows,pointGrants:[]},users.p1,{before:first.nextBefore},at+10000)[1];
 assert.equal(first.entries.length,50);assert.equal(second.entries.length,1);
 assert.ok(first.entries.every(e=>e.key!==second.entries[0].key));
 const separate=accountLedger({...state,bets:[{...bets[1],at:at-86400000}],pointGrants:[]},users.p1,{from:'2026-12-21',to:'2026-12-21'},at+10000)[1];
 assert.deepEqual(separate.entries.map(x=>x.kind),['settled']);
});
