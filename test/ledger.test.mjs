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
test('ten IST days by default and separate recorded settlements',()=>{
 const r=accountLedger(state,users.p1,{},at+10000);
 assert.equal(r[0],200);assert.equal(r[1].from,'2026-12-12');assert.equal(r[1].to,'2026-12-21');
 assert.deepEqual(r[1].entries.map(e=>e.kind).sort(),['placed','placed','points','settled']);
 assert.equal(r[1].entries.find(e=>e.kind==='settled').profit,80);
 assert.deepEqual(r[1].summary,{profit:80,loss:0,balance:600});
 assert.equal(r[1].entries.find(e=>e.kind==='points').deposit,'initial');
 const depositsOnly=accountLedger(state,users.p1,{type:'deposits'},at+10000)[1];
 assert.equal(depositsOnly.entries.length,1);
 assert.equal(depositsOnly.entries[0].kind,'points');
 assert.deepEqual(depositsOnly.summary,r[1].summary);
 const ledger=accountLedger({...state,bets:[...bets,{...bets[1],id:'loss',pl:-35,st:'lost'}],
    pointGrants:[...pointGrants,{...pointGrants[1],amount:40,at:at+1000}]},users.p1,{},at+10000)[1];
 assert.deepEqual(ledger.summary,{profit:80,loss:35,balance:600});
 assert.equal(ledger.entries.find(e=>e.kind==='points'&&e.amount===40).deposit,'refill');
 assert.equal(r[1].entries.find(e=>e.kind==='placed'&&e.match==='India v Australia').sport,'Cricket');
 assert.equal(r[1].entries.find(e=>e.kind==='placed'&&e.match==='India v Australia').rate,1.8);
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
 const rows=Array.from({length:101},(_,i)=>({...bets[1],id:'r'+i,at:at-i,at2:0}));
 const first=accountLedger({...state,bets:rows,pointGrants:[]},users.p1,{},at+10000)[1];
 const second=accountLedger({...state,bets:rows,pointGrants:[]},users.p1,{before:first.nextBefore},at+10000)[1];
 assert.equal(first.entries.length,100);assert.equal(second.entries.length,1);
 assert.ok(first.entries.every(e=>e.key!==second.entries[0].key));
 const separate=accountLedger({...state,bets:[{...bets[1],at:at-86400000}],pointGrants:[]},users.p1,{from:'2026-12-21',to:'2026-12-21'},at+10000)[1];
 assert.deepEqual(separate.entries.map(x=>x.kind),['settled']);
});
test('wallet columns put the reconciled balance between exact debits and credits',()=>{
 const start=at-5*86400000, wallet={id:'p1',role:'user',pts:0,created:start};
 const grants=[
 {at:at-4000,kind:'grant',grantedBy:'staff',playerId:'p1',amount:100000},
 {at:at-3000,kind:'return',grantedBy:'p1',playerId:'staff',amount:100000},
 {at:at-2000,kind:'grant',grantedBy:'staff',playerId:'p1',amount:100000},
 {at:at-1000,kind:'return',grantedBy:'p1',playerId:'staff',amount:100000}
 ];
 const r=accountLedger({users:{p1:wallet,staff:users.staff},bets:[],pointGrants:grants},wallet,{},at+1)[1];
 assert.deepEqual(r.entries.map(x=>[x.debit,x.balanceAfter,x.credit]),[[100000,0,0],[0,100000,100000],[100000,0,0],[0,100000,100000]]);
 const unreconciled=accountLedger({users:{p1:{...wallet,pts:1},staff:users.staff},bets:[],pointGrants:grants},wallet,{},at+1)[1];
 assert.ok(unreconciled.entries.every(x=>x.balanceAfter===null));
});
test('placement cuts risk once and final settlement credits only the returned amount',()=>{
 const x={...bets[1],risk:100,pl:-100,placedBalanceAfter:500,settledBalanceAfter:500,st:'lost'};
 const r=accountLedger({...state,bets:[x]},users.p1,{},at+10000)[1];
 assert.deepEqual(r.entries.filter(x=>x.kind!=='points').map(x=>[x.debit,x.balanceAfter,x.credit]),[[0,500,0],[100,500,0]]);
});
test('CSV exports one complete authorized date-range sheet, not only the loaded page',()=>{
 const rows=Array.from({length:110},(_,i)=>({...bets[1],id:'export-'+i,at:at-i,at2:0,match:'India, Australia'}));
 rows[0].match='=2+2';
 const r=accountLedger({...state,bets:rows,pointGrants:[]},users.p1,{export:'csv'},at+10000);
 assert.equal(r[0],200);
 assert.match(r[1].filename,/^Sena-Transactions-.*\.csv$/);
 assert.match(r[1].csv,/Debit \(points\),Balance after \(points\),Credit \(points\)/);
 assert.equal(r[1].csv.trimEnd().split('\r\n').length,111);
 assert.match(r[1].csv,/'=2\+2/);
 assert.match(r[1].csv,/"India, Australia"/);
 assert.equal(accountLedger(state,users.staff,{id:'p2',export:'csv'},at+10000)[0],404);
});
