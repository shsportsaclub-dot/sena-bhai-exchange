// Browser check: points on a football match on a phone (Back from the market, slip, receipt, goal pause, full time).
// Runs against a local score feed and the Odds API stand-in (test/fixtures/fake-odds-api.mjs). Needs CHROMIUM_PATH.
// Run: node test/sport-points-ui.cjs [picture folder]
const { chromium, devices } = require('playwright');
const { spawn } = require('child_process'); const fs = require('fs'); const os = require('os'); const path = require('path'); const http = require('http'); const crypto = require('crypto');
const OUT = process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), 'sport-points-shots-'));
const ok = (c, m) => { if (!c) throw new Error('FAILED: ' + m); console.log('ok -', m); };
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sbpu-')), oddsFile = path.join(dir, 'odds.json'), at = '__NOW__', T = '2026-12-21T16:30:00Z';
  const side = (o) => Object.entries(o).map(([name, price]) => ({ name, price }));
  fs.writeFileSync(oddsFile, JSON.stringify({ soccer_epl: [{ sport_key: 'soccer_epl', home_team: 'Arsenal', away_team: 'Chelsea', commence_time: T, bookmakers: [{ key: 'betfair_ex_uk', last_update: at, markets: [
    { key: 'h2h', last_update: at, outcomes: side({ Arsenal: 1.8, Chelsea: 5, Draw: 3.9 }) }, { key: 'h2h_lay', last_update: at, outcomes: side({ Arsenal: 1.82, Chelsea: 5.2, Draw: 4 }) }] }] }] }));
  let game = { state: 'in', home: 2, away: 1, detail: "63'", completed: false, winner: null };
  const board = () => ({ leagues: [{ name: 'English Premier League' }], events: [{ id: '9001', date: '2026-12-21T16:30Z', competitions: [{ id: '9001', date: '2026-12-21T16:30Z',
    status: { type: { state: game.state, completed: game.completed, shortDetail: game.detail } },
    competitors: [{ homeAway: 'home', score: String(game.home), winner: game.winner === 'home', team: { displayName: 'Arsenal', abbreviation: 'ARS' } }, { homeAway: 'away', score: String(game.away), winner: game.winner === 'away', team: { displayName: 'Chelsea', abbreviation: 'CHE' } }] }] }] });
  const fake = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify(q.url === '/soccer/eng.1/scoreboard' ? board() : {})); });
  await new Promise(r => fake.listen(0, '127.0.0.1', r));
  const port = 22000 + Math.floor(Math.random() * 9000), B = 'http://127.0.0.1:' + port;
  const srv = spawn(process.execPath, ['--import', './test/fixtures/fake-odds-api.mjs', 'server.js'], { cwd: path.join(__dirname, '..'), stdio: 'ignore', env: { ...process.env, SENA_WHATSAPP_LOGIN: "0", PORT: String(port), DATA_FILE: path.join(dir, 'sb.json'), DATABASE_URL: '', FEED_URL: 'http://127.0.0.1:1',
    SENA_SPORTS_BASE: 'http://127.0.0.1:' + fake.address().port, SENA_SPORTS_TTL_MS: '200', SENA_ODDS_TAB_ENABLED: '1', SENA_ODDS_API_KEY: 'test-key', SENA_FAKE_ODDS_FILE: oddsFile, IPTV_PLAYLISTS: 'https://127.0.0.1:1/none.m3u', WATCH_GUIDE_WAIT_MS: '300' } });
  const call = async (p, t, body) => { const r = await fetch(B + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(t ? { authorization: 'Bearer ' + t } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }); const j = await r.json(); if (!r.ok) throw new Error(p + ' ' + JSON.stringify(j)); return j; };
  let browser;
  try {
    for (let i = 0; i < 80; i++) { try { await fetch(B + '/health'); break; } catch { await new Promise(r => setTimeout(r, 100)); } }
    const s = (await call('/api/setup', null, { id: 'owner1', password: 'OwnerPass123' })).token;
    await call('/api/admin/create', s, { id: 'player1', role: 'user', password: 'SecurePass123', mobile: '9000300027' });
    await call('/api/admin/grant-points', s, { id: 'player1', amount: 5000, requestId: crypto.randomUUID() });
    const u = (await call('/api/login', null, { id: 'player1', password: 'SecurePass123' })).token;
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
    const ctx = await browser.newContext({ ...devices['iPhone 13'] });
    await ctx.route(/espncdn|youtube|googlevideo|jsdelivr/, r => r.abort());
    await ctx.addInitScript(t => { try { localStorage.setItem('sb_tok', t); } catch {} }, u);
    const p = await ctx.newPage(); const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.goto(B + '/'); await p.waitForSelector('#splash', { state: 'detached', timeout: 6000 });
    await p.waitForFunction(() => window.S && document.querySelector('#tabs:not([hidden])'));
    await p.evaluate(() => S.openSport('x:football:9001'));
    await p.waitForSelector('.mk .px.bk:not([disabled])', { timeout: 15000 });
    const runners = await p.$$eval('.mk .run .n', x => x.map(e => e.textContent));
    ok(JSON.stringify(runners) === JSON.stringify(['Arsenal', 'Chelsea', 'Draw']), 'football Match Odds shows Arsenal, Chelsea and the Draw');
    await (await p.$('.mk')).scrollIntoViewIfNeeded(); await p.screenshot({ path: OUT + '/1-football-match-odds.png' });
    await p.locator('.mk .run .px.bk').first().click();
    await p.waitForSelector('#slip.on'); await p.fill('#stk', '500'); await p.waitForTimeout(200);
    await p.screenshot({ path: OUT + '/2-football-slip.png' });
    ok(/Total returned: 900 pts/.test(await p.textContent('#calc')), 'slip shows the return for 500 at 1.8');
    await p.click('#pl');
    await p.waitForSelector('.placed-point-card', { timeout: 8000 });
    ok(/Arsenal/.test(await p.textContent('.placed-point-card')), 'receipt for the football points shows');
    await p.screenshot({ path: OUT + '/3-football-placed.png', fullPage: false });
    game = { ...game, home: 3, detail: "70'" };
    await p.waitForSelector('.sport-susp', { timeout: 30000 });
    ok(/SUSPENDED/.test(await p.textContent('.sport-susp')), 'goal: Match Odds shows SUSPENDED and the buttons are gone');
    await p.screenshot({ path: OUT + '/4-football-goal-suspended.png' });
    game = { state: 'post', home: 3, away: 1, detail: 'FT', completed: true, winner: 'home' };
    await p.waitForFunction(() => /Odds closed/.test(document.querySelector('#view')?.textContent || ''), null, { timeout: 15000 });
    for (let i = 0; i < 30; i++) { const mine = await call('/api/sport-match?id=x%3Afootball%3A9001', u); if (mine.mine.every(b => b.st)) break; await new Promise(r => setTimeout(r, 1000)); }
    await p.waitForFunction(() => /won|Won/.test(document.querySelector('.placed-point-card')?.textContent || ''), null, { timeout: 15000 });
    ok(true, 'full time: odds closed and the points settle as won');
    await p.screenshot({ path: OUT + '/5-football-settled.png' });
    ok((await call('/api/me', u)).me.pts === 5400, 'balance after the win: 5000 + 400');
    ok(!errors.length, 'no page errors ' + errors.join(' | '));
    console.log('pictures in', OUT);
  } finally { await browser?.close(); srv.kill(); fake.close(); }
})().catch(e => { console.error(e); process.exit(1); });
