import test from 'node:test';
import assert from 'node:assert/strict';
import { sportbexFancy, createSportbexFeed } from '../sportbex-feed.mjs';

test('fancy rows read objects and JSON-text rows; NO is the lay line, YES the back line', () => {
  const rows = sportbexFancy({ bookmaker: [], fancy: [
    { RunnerName: '6 over runs MLR', LayPrice1: '52', LaySize1: '100', BackPrice1: '53', BackSize1: '100', GameStatus: '', SelectionId: '101', gtype: 'session' },
    JSON.stringify({ RunnerName: '10 over runs MLR', LayPrice1: 0, BackPrice1: 0, GameStatus: 'SUSPENDED', SelectionId: '102', gtype: 'session' }),
    'not json', { RunnerName: '' }
  ] });
  assert.equal(rows.length, 2);
  assert.deepEqual([rows[0].n, rows[0].no, rows[0].noRate, rows[0].yes, rows[0].yesRate, rows[0].susp], ['6 over runs MLR', 52, 100, 53, 100, false]);
  assert.equal(rows[1].susp, true);
  assert.equal(rows[1].status, 'SUSPENDED');
  assert.deepEqual(sportbexFancy({ data: { fancy: [] } }), []);
  assert.deepEqual(sportbexFancy(null), []);
});

import { sportbexBookmaker } from '../sportbex-feed.mjs';
import { settleExchangeFancy, pointsQuote } from '../public/rates.mjs';
test('bookmaker rates become per 100 whether sent as 45, 0.45 or 1.45', () => {
  const rows = sportbexBookmaker({ bookmaker: [{ nat: 'A', b1: '45', l1: '48', s: 'ACTIVE' }, { nat: 'B', b1: '0.45', l1: '1.48', s: 'SUSPENDED' }] });
  assert.deepEqual(rows.map(r => [r.n, r.back, r.lay, r.susp]), [['A', 45, 48, false], ['B', 45, 48, true]]);
});
test('exchange fancy: YES wins at or above the line at its rate; NO wins below; void returns the points', () => {
  const yes = { type: 'fancy', kind: 'yes', line: 49, rate: 90, stake: 1000 }, no = { type: 'fancy', kind: 'no', line: 49, rate: 110, stake: 1000 };
  assert.deepEqual(pointsQuote(yes), { risk: 1000, win: 900 });
  assert.deepEqual(pointsQuote(no), { risk: 1100, win: 1000 });
  assert.equal(settleExchangeFancy(yes, { runs: 49 }), 900);
  assert.equal(settleExchangeFancy(yes, { runs: 48 }), -1000);
  assert.equal(settleExchangeFancy(no, { runs: 48 }), 1000);
  assert.equal(settleExchangeFancy(no, { runs: 49 }), -1100);
  assert.equal(settleExchangeFancy(no, { void: true }), 0);
  assert.equal(settleExchangeFancy(no, null), null);
});

import { cashoutValue } from '../public/rates.mjs';
test('cash out locks the same result on both teams at the current lay price', () => {
  const bets = [{ id: 'a', mk: 'sbbm', type: 'bm', kind: 'back', runner: 'A', rate: 45, stake: 1000, st: null }];
  assert.deepEqual(cashoutValue(bets, 'sbbm', ['A', 'B'], n => ({ A: 48, B: 210 })[n]), { value: -21, bets: ['a'] });
  const mo = [{ id: 'm', mk: 'mo', type: 'odds', kind: 'back', runner: 'A', rate: 2.0, stake: 100, st: null }];
  assert.equal(cashoutValue(mo, 'mo', ['A', 'B'], n => ({ A: 1.5, B: 3 })[n]).value, 33);   // backed at 2.0, now 1.5: lay 66.67 → +33 either way
  assert.equal(cashoutValue([], 'mo', ['A', 'B'], () => 2), null);
});

test('a 429 from Sportbex makes every reader wait instead of asking again', async () => {
  let n=0;const fetchImpl=async()=>{n++;return new Response('slow down',{status:429,headers:{'retry-after':'30'}});};
  const feed=createSportbexFeed({base:'https://rate-limit-test.example',key:'k429',fetchImpl,spacing:0});
  const a=await feed.fancy(['A','B'],'2026-12-22T08:15:00Z');
  assert.equal(a.state,'error');assert.equal(n,1);
  const b=await feed.fancy(['A','B'],'2026-12-22T08:15:00Z');const r=await feed.respond();
  assert.equal(b.state,'error');assert.equal(r.status,429);
  assert.equal(n,1,'no more calls while cooling down');
});
