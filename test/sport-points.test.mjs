// Points on sports other than cricket: league mapping, exchange prices with a Draw, the score pause,
// placement rules and settlement from the final result. The server case runs against a local score feed and a
// stand-in for The Odds API (test/fixtures/fake-odds-api.mjs); nothing goes to the network.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import http from 'node:http'; import { spawn } from 'node:child_process'; import os from 'node:os'; import path from 'node:path';
import { sportOddsKey, createSportOdds, createScorePause, freshSportMarket, sportSelection, settleSport } from '../sport-points.mjs';

const T = '2026-12-21T16:30:00Z';
const odds = (home, away, back, lay, at) => ({ sport_key: 'soccer_epl', home_team: home, away_team: away, commence_time: T, bookmakers: [{ key: 'betfair_ex_uk', last_update: at, markets: [
  { key: 'h2h', last_update: at, outcomes: Object.entries(back).map(([name, price]) => ({ name, price })) },
  { key: 'h2h_lay', last_update: at, outcomes: Object.entries(lay).map(([name, price]) => ({ name, price })) }] }] });
const row = (over = {}) => ({ id: 'x:football:1', sport: 'football', src: 'soccer/eng.1', league: 'English Premier League', time: '2026-12-21T16:30Z', live: true, ended: false, status: "63'",
  teams: [{ n: 'Brighton & Hove Albion', s: 'BHA', score: 1, winner: false }, { n: 'Chelsea', s: 'CHE', score: 0, winner: false }], ...over });

test('competitions with an exchange price', () => {
  assert.equal(sportOddsKey(row()), 'soccer_epl');
  assert.equal(sportOddsKey({ src: 'basketball/nba' }), 'basketball_nba');
  assert.equal(sportOddsKey({ src: 'tennis/atp', league: "Australian Open · Men's Singles" }), 'tennis_atp_aus_open_singles');
  assert.equal(sportOddsKey({ src: 'tennis/wta', league: "Wimbledon · Women's Singles" }), 'tennis_wta_wimbledon');
  assert.equal(sportOddsKey({ src: 'tennis/atp', league: "United Cup · Men's Singles" }), null, 'no exchange market: score view only');
  assert.equal(sportOddsKey({ src: 'soccer/ind.1' }), null);
});

test('exchange prices: three runners with the Draw, "&" and "and" spellings match, a daily budget and 5 minutes per competition', async () => {
  let now = Date.parse('2026-12-21T17:00:00Z'), calls = 0;
  const fetchImpl = async () => { calls++; const at = new Date(now).toISOString().replace('.000', ''); return new Response(JSON.stringify([odds('Brighton and Hove Albion', 'Chelsea', { 'Brighton and Hove Albion': 2.1, Chelsea: 3.6, Draw: 3.4 }, { 'Brighton and Hove Albion': 2.14, Chelsea: 3.7, Draw: 3.5 }, at)])); };
  const O = createSportOdds({ enabled: true, key: 'k', now: () => now, fetchImpl });
  assert.equal(O.quote(row()), null, 'nothing before the first price check');
  assert.equal(await O.refresh(row()), true);
  const q = O.quote(row());
  assert.deepEqual(q.runners, [{ name: 'Brighton & Hove Albion', back: 2.1, lay: 2.14 }, { name: 'Chelsea', back: 3.6, lay: 3.7 }, { name: 'Draw', back: 3.4, lay: 3.5 }]);
  assert.equal(await O.refresh(row()), false, 'same competition again within 5 minutes: no call');
  assert.equal(calls, 1); assert.ok(O.retryAt('soccer_epl') > now);
  now += 61_000; assert.equal(O.quote(row()), null, 'a price older than 60 seconds is not used');
  assert.equal(await createSportOdds({ enabled: false, key: 'k', fetchImpl }).refresh(row()), false, 'switched off: no call');
  assert.equal(await O.refresh(row({ ended: true })), false, 'finished match: no call');
});

test('market, suspension and selection rules', () => {
  const at = Date.parse('2026-12-21T17:00:00Z');
  const q = { id: 'x:football:1', updatedAt: at - 5000, expiresAt: at + 55000, runners: [{ name: 'Brighton & Hove Albion', back: 2.1, lay: 2.14 }, { name: 'Chelsea', back: 3.6, lay: 3.7 }, { name: 'Draw', back: 3.4, lay: 3.5 }] };
  assert.equal(freshSportMarket(row(), q, { at }).run.length, 3);
  assert.equal(freshSportMarket(row(), q, { at, paused: true }), null, 'paused after a goal');
  assert.equal(freshSportMarket(row({ ended: true }), q, { at }), null, 'closed at full time');
  assert.equal(freshSportMarket(row({ status: 'Postponed', live: false }), q, { at }), null, 'closed when called off');
  assert.equal(freshSportMarket(row(), { ...q, runners: [...q.runners, { name: 'Other', back: 9, lay: 10 }] }, { at }), null);
  const ok = sportSelection(row(), q, { mk: 'mo', kind: 'back', runner: 'Draw', rate: 3.4 }, { at });
  assert.equal(ok.ok, true); assert.equal(ok.selection.drawListed, true);
  assert.equal(sportSelection(row(), q, { mk: 'mo', kind: 'back', runner: 'Draw', rate: 3.3 }, { at }).code, 'ODDS_CHANGED');
  assert.equal(sportSelection(row(), q, { mk: 'mo', kind: 'lay', runner: 'Chelsea', rate: 3.7 }, { at, paused: true }).code, 'MARKET_SUSPENDED');
  let now = 0; const P = createScorePause({ now: () => now });
  P.see(row()); assert.equal(P.paused('x:football:1'), false);
  P.see(row({ teams: [{ n: 'Brighton & Hove Albion', score: 2 }, { n: 'Chelsea', score: 0 }] })); assert.equal(P.paused('x:football:1'), true, 'goal: suspended');
  now = 10_001; assert.equal(P.paused('x:football:1'), false, 'reopens after 10 seconds');
  const nba = { id: 'x:basketball:1', sport: 'basketball', live: true, teams: [{ n: 'A', score: 50 }, { n: 'B', score: 48 }] };
  P.see(nba); P.see({ ...nba, teams: [{ n: 'A', score: 52 }, { n: 'B', score: 48 }] }); assert.equal(P.paused('x:basketball:1'), false, 'basketball scores too often to pause on each basket');
});

test('settlement from the final result', () => {
  const back = (runner, rate, extra = {}) => ({ type: 'odds', kind: 'back', runner, rate, stake: 100, ...extra });
  const lay = (runner, rate, extra = {}) => ({ type: 'odds', kind: 'lay', runner, rate, stake: 100, ...extra });
  const won = row({ live: false, ended: true, status: 'FT', teams: [{ n: 'Brighton & Hove Albion', score: 2, winner: true }, { n: 'Chelsea', score: 1, winner: false }] });
  const level = row({ live: false, ended: true, status: 'FT', teams: [{ n: 'Brighton & Hove Albion', score: 1, winner: false }, { n: 'Chelsea', score: 1, winner: false }] });
  assert.equal(settleSport(back('Brighton & Hove Albion', 2.1), row()), null, 'still playing');
  assert.equal(Math.round(settleSport(back('Brighton & Hove Albion', 2.1), won)), 110);
  assert.equal(settleSport(back('Chelsea', 3.6), won), -100);
  assert.equal(Math.round(settleSport(lay('Brighton & Hove Albion', 2.14), won)), -114, 'lay pays the liability');
  assert.equal(settleSport(lay('Chelsea', 3.7), won), 100);
  assert.equal(Math.round(settleSport(back('Draw', 3.4, { drawListed: true }), level)), 240);
  assert.equal(settleSport(back('Chelsea', 3.6, { drawListed: true }), level), -100, 'a team loses on a draw when the Draw was listed');
  assert.equal(settleSport(back('A', 1.9), { ...level, sport: 'hockey' }), 0, 'level with no Draw runner: void');
  assert.equal(settleSport(back('Chelsea', 3.6), row({ live: false, status: 'Postponed' })), 0, 'called off: void');
});

test('server: open, pause after a goal, place, refuse a changed rate, settle at full time with the points notice and balance', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sbp-')), oddsFile = path.join(dir, 'odds.json');
  const at = '__NOW__';
  fs.writeFileSync(oddsFile, JSON.stringify({ soccer_epl: [odds('Arsenal', 'Chelsea', { Arsenal: 1.8, Chelsea: 5, Draw: 3.9 }, { Arsenal: 1.82, Chelsea: 5.2, Draw: 4 }, at)] }));
  let game = { state: 'in', home: 2, away: 1, detail: "63'", completed: false, winner: null };
  const board = () => ({ leagues: [{ name: 'English Premier League' }], events: [{ id: '9001', date: '2026-12-21T16:30Z', competitions: [{ id: '9001', date: '2026-12-21T16:30Z',
    status: { type: { state: game.state, completed: game.completed, shortDetail: game.detail } },
    competitors: [{ homeAway: 'home', score: String(game.home), winner: game.winner === 'home', team: { displayName: 'Arsenal', abbreviation: 'ARS' } }, { homeAway: 'away', score: String(game.away), winner: game.winner === 'away', team: { displayName: 'Chelsea', abbreviation: 'CHE' } }] }] }] });
  const fake = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify(q.url === '/soccer/eng.1/scoreboard' ? board() : {})); });
  await new Promise(r => fake.listen(0, '127.0.0.1', r));
  const port = 21000 + Math.floor(Math.random() * 9000), B = 'http://127.0.0.1:' + port;
  const srv = spawn(process.execPath, ['--import', './test/fixtures/fake-odds-api.mjs', 'server.js'], { cwd: new URL('..', import.meta.url).pathname, stdio: 'ignore', env: { ...process.env, SENA_WHATSAPP_LOGIN: "0", PORT: String(port), DATA_FILE: path.join(dir, 'sb.json'), DATABASE_URL: '', FEED_URL: 'http://127.0.0.1:1',
    SENA_SPORTS_BASE: 'http://127.0.0.1:' + fake.address().port, SENA_SPORTS_TTL_MS: '200', SENA_ODDS_TAB_ENABLED: '1', SENA_ODDS_API_KEY: 'test-key', SENA_FAKE_ODDS_FILE: oddsFile, IPTV_PLAYLISTS: 'https://127.0.0.1:1/none.m3u', WATCH_GUIDE_WAIT_MS: '300' } });
  const call = async (p, token, body, status = 200) => {
    const r = await fetch(B + p, { method: body ? 'POST' : 'GET', headers: { ...(token ? { authorization: 'Bearer ' + token } : {}), 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const j = await r.json(); assert.equal(r.status, status, p + ' ' + JSON.stringify(j)); return j;
  };
  const sleep = ms => new Promise(r => setTimeout(r, ms)), mid = 'x:football:9001';
  // the score feed answers from its cache and refreshes behind it, so read until the page shows the score the feed now has
  const view = async t => { let j; for (let i = 0; i < 30; i++) { j = await call('/api/sport-match?id=' + encodeURIComponent(mid), t); const sc = j.match.teams.map(x => x.score); if (sc[0] === game.home && sc[1] === game.away && j.match.ended === (game.state === 'post')) return j; await sleep(150); } return j; };
  try {
    for (let i = 0; i < 80; i++) { try { await fetch(B + '/health'); break; } catch { await sleep(100); } }
    const s = (await call('/api/setup', null, { id: 'owner1', password: 'OwnerPass123' })).token;
    await call('/api/admin/create', s, { id: 'player1', role: 'user', password: 'SecurePass123', mobile: '9000300096' });
    await call('/api/admin/grant-points', s, { id: 'player1', amount: 1000, requestId: crypto.randomUUID() });
    const u = (await call('/api/login', null, { id: 'player1', password: 'SecurePass123' })).token;

    const guest = (await view(null)).match;
    assert.equal(guest.pointsSupported, true); assert.equal(guest.pointsMarketEnabled, false, 'only players place points');
    const open = (await view(u)).match;
    assert.equal(open.pointsMarketEnabled, true, 'a player opening the match gets the verified price');
    assert.deepEqual(open.markets[0].run.map(r => [r.n, r.b[0], r.l[0]]), [['Arsenal', 1.8, 1.82], ['Chelsea', 5, 5.2], ['Draw', 3.9, 4]]);
    await call('/api/sport-match?id=' + encodeURIComponent(mid), u);
    assert.equal(fs.readFileSync(oddsFile + '.calls', 'utf8').trim().split('\n').length, 1, 'one exchange call, not one per view');

    await call('/api/bet', u, { mid, mk: 'mo', kind: 'back', runner: 'Arsenal', rate: 1.7, stake: 100 }, 409);
    const placed = await call('/api/bet', u, { mid, mk: 'mo', kind: 'back', runner: 'Arsenal', rate: 1.8, stake: 100 });
    assert.equal(placed.bet.sport, 'Football / Soccer'); assert.equal(placed.bet.match, 'Arsenal v Chelsea'); assert.equal(placed.me.pts, 900);
    const layBet = await call('/api/bet', u, { mid, mk: 'mo', kind: 'lay', runner: 'Draw', rate: 4, stake: 100 });
    assert.equal(layBet.me.pts, 600, 'lay holds the liability: 100 x (4 - 1)');

    game = { ...game, home: 3, detail: "70'" };
    const paused = (await view(u)).match;
    assert.equal(paused.susp, true); assert.equal(paused.markets.length, 0, 'goal: Match Odds suspended');
    const refused = await call('/api/bet', u, { mid, mk: 'mo', kind: 'back', runner: 'Arsenal', rate: 1.8, stake: 50 }, 409);
    assert.equal(refused.code, 'MARKET_SUSPENDED');

    game = { state: 'post', home: 3, away: 1, detail: 'FT', completed: true, winner: 'home' };
    await view(u);
    let mine;
    for (let i = 0; i < 40; i++) { mine = (await call('/api/sport-match?id=' + encodeURIComponent(mid), u)).mine; if (mine.every(b => b.st)) break; await sleep(1000); }
    const byKind = Object.fromEntries(mine.map(b => [b.kind, b]));
    assert.equal(byKind.back.st, 'won'); assert.equal(byKind.back.pl, 80);
    assert.equal(byKind.lay.st, 'won'); assert.equal(byKind.lay.pl, 100, 'no draw: the Draw lay wins its stake');
    assert.equal((await call('/api/me', u)).me.pts, 1180, '1000 + 80 + 100');
    const closed = (await call('/api/sport-match?id=' + encodeURIComponent(mid), u)).match;
    assert.equal(closed.marketClosed, true);
    await call('/api/bet', u, { mid, mk: 'mo', kind: 'back', runner: 'Arsenal', rate: 1.8, stake: 10 }, 409);
  } finally { srv.kill(); fake.close(); }
});
