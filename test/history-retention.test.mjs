import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { retainedPlacements,historyDates,DAY } from '../history-retention.mjs';
test('365-day retention removes only precisely expired final placements',()=>{
 const now=Date.parse('2026-12-21T18:29:59Z'), cutoff=now-365*DAY;
 const bets=[
  {id:'keep-open',at:cutoff-1,st:null},
  {id:'keep-disputed',at:cutoff-1,st:'disputed'},
  {id:'keep-unknown-date',st:'won'},
  {id:'keep-new',at:cutoff+1,st:'lost'},
  {id:'expired-exact',at:cutoff,st:'won'},
  {id:'expired-void',at:cutoff-1,st:'void'},
 ];
 assert.deepEqual(retainedPlacements(bets,now).map(b=>b.id),['keep-open','keep-disputed','keep-unknown-date','keep-new']);
 assert.equal(bets.length,6);
});
test('history picks ten IST calendar days by default and no more than 360 at once',()=>{
 const now=Date.parse('2026-12-21T19:00:00Z');
 const d=historyDates({},now);
 assert.equal(d.from,'2026-12-13');assert.equal(d.to,'2026-12-22');
 assert.ok(historyDates({from:'2025-12-28',to:'2026-12-22'},now));
 assert.equal(historyDates({from:'2025-12-27',to:'2026-12-22'},now),null);
 assert.equal(historyDates({from:'2026-11-31',to:'2026-12-21'},now),null);
 assert.equal(historyDates({from:'2026-12-21',to:'2026-12-23'},now),null);
});
test('login form has a visible screen-code and a password toggle, not an SMS claim',()=>{
 const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 assert.match(source,/id="sign-in-code-display"/);
 assert.match(source,/id="sign-in-code-refresh"/);
 assert.match(source,/S\.togglePassword\(/);
 assert.match(source,/Not an SMS code/);
});
