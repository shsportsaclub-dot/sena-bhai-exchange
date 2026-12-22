import test from 'node:test';
import assert from 'node:assert/strict';
import { oddspapiToEvents, fancyoddsRows, createFancyOddsFeed, createOddsPapiFeed } from '../odds-providers.mjs';

const fixture = { fixtureId: 'f1', participant1Name: 'Melbourne Renegades', participant2Name: 'Sydney Sixers', startTime: '2026-12-22T08:15:00Z', statusId: 1, hasOdds: true };
const odds = { bookmakerOdds: { 'betfair-ex': { markets: { '271': { outcomes: {
  '271': { players: { '0': { price: 1.27, exchangeMeta: { availableToBack: [{ price: 1.27, size: 400 }, { price: 1.26, size: 9 }], availableToLay: [{ price: 1.28, size: 900 }] } } } },
  '272': { players: { '0': { price: 4.6, exchangeMeta: { availableToBack: [{ price: 4.6, size: 100 }], availableToLay: [{ price: 4.8, size: 50 }, { price: 4.7, size: 80 }] } } } } } } } } } };

test('OddsPapi Betfair market 271 becomes Back/Lay Match Odds for the two teams', () => {
  const ev = oddspapiToEvents(fixture, odds, Date.parse('2026-12-22T10:00:00Z'));
  assert.equal(ev.home_team, 'Melbourne Renegades');
  assert.equal(ev.commence_time, '2026-12-22T08:15:00.000Z');
  const [back, lay] = ev.bookmakers[0].markets;
  assert.deepEqual(back.outcomes.map(o => o.price), [1.27, 4.6]);
  assert.deepEqual(lay.outcomes.map(o => o.price), [1.28, 4.7]);
  assert.equal(oddspapiToEvents(fixture, { bookmakerOdds: {} }), null);
});

test('OddsPapi asks for the fixture list once and odds only for the match in play', async () => {
  const urls = [];
  const feed = createOddsPapiFeed({ key: 'op-test-key', now: () => Date.parse('2026-12-22T10:00:00Z'), fetchImpl: async url => { urls.push(String(url));
    return Response.json(String(url).includes('/fixtures') ? [fixture, { ...fixture, fixtureId: 'f2', statusId: 0, startTime: '2026-12-25T08:15:00Z' }] : odds); } });
  const j = await (await feed.respond()).json();
  assert.equal(j.length, 1);
  assert.equal(urls.length, 2);
  assert.ok(urls[1].includes('fixtureId=f1'));
  await feed.respond();
  assert.equal(urls.filter(u => u.includes('/fixtures')).length, 1, 'fixture list kept for 6 hours');
});

const event = { id: 'ev1', name: 'Melbourne Renegades v Sydney Sixers', markets: [
  { id: 'mo1', type: 'match_odds', format: 'decimal', status: 'OPEN', runners: [] },
  { id: 'bm1', name: 'Bookmaker', type: 'bookmaker', format: 'rate', status: 'OPEN', runners: [
    { name: 'Melbourne Renegades', status: 'OPEN', back: [{ price: 45, size: 100000 }], lay: [{ price: 48, size: 100000 }] },
    { name: 'Sydney Sixers', status: 'OPEN', back: [{ price: 190, size: 100000 }], lay: [{ price: 210, size: 100000 }] }] },
  { id: 'fn1', name: '10 over runs MLR', type: 'fancy', format: 'line', status: 'OPEN', runners: [{ name: '10 over runs MLR', status: 'OPEN', back: [{ price: 61, size: 90 }], lay: [{ price: 61, size: 110 }] }] },
  { id: 'fn2', name: '15 over runs MLR', type: 'fancy', format: 'line', status: 'BALL_RUNNING', runners: [{ name: '15 over runs MLR', status: 'OPEN', back: [], lay: [] }] }] };

test('Fancy Odds lines: back is YES (line, rate), lay is NO; Bookmaker rates per 100', () => {
  const { rows, bookmaker } = fancyoddsRows(event);
  assert.deepEqual([rows[0].n, rows[0].no, rows[0].noRate, rows[0].yes, rows[0].yesRate, rows[0].susp], ['10 over runs MLR', 61, 110, 61, 90, false]);
  assert.equal(rows[0].key, 'sbffofn1');
  assert.equal(rows[1].susp, true);
  assert.equal(rows[1].status, 'Ball running');
  assert.deepEqual(bookmaker.map(b => [b.n, b.back, b.lay, b.susp]), [['Melbourne Renegades', 45, 48, false], ['Sydney Sixers', 190, 210, false]]);
});

test('Fancy Odds finds the match by its two team names and uses the sandbox for test keys', async () => {
  const urls = [];
  const feed = createFancyOddsFeed({ key: 'fg_test_abc12345', fetchImpl: async (url, opts) => { urls.push(String(url)); assert.equal(opts.headers['x-api-key'], 'fg_test_abc12345');
    return Response.json(String(url).includes('/v1/events?') ? { events: [{ id: 'ev1', name: 'Melbourne Renegades v Sydney Sixers' }, { id: 'ev2', name: 'A v B' }] } : { event }); } });
  const f = await feed.fancy(['Sydney Sixers', 'Melbourne Renegades']);
  assert.equal(f.state, 'ok'); assert.equal(f.rows.length, 2); assert.equal(f.source, 'fancyodds');
  assert.ok(urls.every(u => u.startsWith('https://api-sandbox.fancyodds.live/')));
  assert.equal((await feed.fancy(['X', 'Y'])).state, 'no-event');
});
