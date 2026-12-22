// Browser check of Match Odds suspension (ball, wicket, review, rain), the technical guard
// (stale feed: market held, placement voided, points returned) and the red notice bar.
// Needs: CHROMIUM_PATH. The score feed and the exchange odds are answered locally, so nothing goes to the network.
// Run: node test/market-suspension-ui.cjs [picture folder]
const { chromium, devices } = require('playwright');
const { spawn } = require('child_process'); const fs = require('fs'); const os = require('os'); const path = require('path'); const http = require('http'); const crypto = require('crypto');
const OUT = process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), 'suspension-shots-'));
const ok = (c, m) => { if (!c) throw new Error('FAILED: ' + m); console.log('ok -', m); };
const wait = ms => new Promise(r => setTimeout(r, ms));

const TIME = new Date(Date.now() - 3600e3).toISOString().slice(0, 19);
const MID = 'bbl-demo-1', HOME = 'Sydney Sixers', AWAY = 'Perth Scorchers';
const feed = { alive: true, r: 62, w: 2, b: 47, status: 'Sydney Sixers batting', phase: null, balls: [] };
for (let i = 1; i <= 47; i++) feed.balls.push({ id: 'b' + i, inning: 1, over: Math.floor((i - 1) / 6), ball: (i - 1) % 6 + 1, runs: i % 7 === 0 ? 4 : i % 3 === 0 ? 1 : 0, four: i % 7 === 0 });
const ov = b => Math.floor(b / 6) + '.' + b % 6;
function ball(runs, extra = {}) { feed.b++; feed.r += runs; feed.balls.push({ id: 'b' + feed.b, inning: 1, over: Math.floor((feed.b - 1) / 6), ball: (feed.b - 1) % 6 + 1, runs, four: runs === 4, six: runs === 6, ...extra }); }
const list = () => ({ matches: [{ id: MID, type: 't20', series: 'Big Bash League', teams: [{ name: HOME, short: 'SIX' }, { name: AWAY, short: 'SCO' }], started: true, ended: false, dateTimeGMT: TIME, status: feed.status, score: [{ inning: HOME + ' Inning 1', r: feed.r, w: feed.w, o: ov(feed.b) }] }] });
const journal = () => ({ journal: { started: true, ended: false, checkedAt: Date.now(), balls: feed.balls, status: feed.status, sc: { status: feed.status, live: feed.phase ? { state: feed.phase } : {}, scorecard: [{ inning: HOME + ' Inning 1', totals: { r: feed.r, w: feed.w, o: ov(feed.b) },
  batting: [{ name: 'A. Rao', r: 31, b: 22, strike: 'S', 'dismissal-text': 'not out' }, { name: 'K. Mehta', r: 14, b: 11, 'dismissal-text': 'not out' }], bowling: [{ name: 'D. Shaw', o: '3.5', r: 24, w: 1, on: true }] }] } } });

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const up = http.createServer((q, r) => {
    if (!feed.alive) { r.writeHead(503); return r.end('{}'); }
    r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify(q.url.startsWith('/api/live') ? list() : journal()));
  });
  await new Promise(r => up.listen(0, '127.0.0.1', r));
  const port = 18000 + Math.floor(Math.random() * 9000), B = 'http://127.0.0.1:' + port, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sbsusp-'));
  const salt = 'ui-test-salt', password = 'TestOnly123', hash = crypto.scryptSync(password, salt, 32).toString('hex'), created = Date.now() - 86400e3;
  const users = { owner1: { id: 'owner1', name: 'Owner', role: 'super', salt, hash, pts: 0, won: 0, lost: 0, n: 0, created },
    admin1: { id: 'admin1', name: 'Admin One', role: 'admin', by: 'owner1', salt, hash, pts: 0, won: 0, lost: 0, n: 0, created },
    ravi: { id: 'ravi', name: 'Ravi', role: 'user', by: 'admin1', salt, hash, pts: 5000, won: 0, lost: 0, n: 0, created },
    kiran: { id: 'kiran', name: 'Kiran', role: 'user', by: 'admin1', salt, hash, pts: 5000, won: 0, lost: 0, n: 0, created } };
  fs.writeFileSync(path.join(dir, 'sb.json'), JSON.stringify({ secret: 'ui-test-only', users, bets: [] }));
  const srv = spawn(process.execPath, ['--import', './test/fixtures/odds-preload.mjs', 'server.js'], { cwd: path.join(__dirname, '..'), stdio: 'ignore', env: { ...process.env, SENA_WHATSAPP_LOGIN: "0", PORT: String(port), DATA_FILE: path.join(dir, 'sb.json'), DATABASE_URL: '',
    FEED_URL: 'http://127.0.0.1:' + up.address().port, SENA_ODDS_TAB_ENABLED: '1', SENA_ODDS_API_KEY: 'local-test', SENA_TEST_ODDS: JSON.stringify({ home: HOME, away: AWAY, time: TIME + 'Z' }),
    SENA_FEED_POLL_MS: '1000', SENA_FEED_STALE_MS: '6000', SENA_SPORTS_BASE: 'http://127.0.0.1:1', IPTV_PLAYLISTS: 'https://127.0.0.1:1/none.m3u', WATCH_GUIDE_WAIT_MS: '300' } });
  const call = async (p, t, body) => { const r = await fetch(B + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(t ? { authorization: 'Bearer ' + t } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }); return { status: r.status, json: await r.json() }; };
  const until = async (fn, ms = 15000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error('Timed out'); await wait(150); } };
  let browser;
  try {
    for (let i = 0; i < 100; i++) { try { await fetch(B + '/health'); break; } catch { await wait(100); } }
    const tok = async id => (await call('/api/login', null, { id, password })).json.token;
    const [ravi, kiran, owner] = await Promise.all(['ravi', 'kiran', 'owner1'].map(tok));
    await until(async () => (await call('/api/matches', ravi)).json.matches?.some(m => m.id === MID && m.mo));
    ok(true, 'live match and verified Back/Lay rates loaded');

    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
    const phone = await browser.newContext({ ...devices['iPhone 13'], hasTouch: true, recordVideo: { dir: OUT, size: { width: 390, height: 844 } } });
    await phone.route(/espncdn|youtube|googlevideo|jsdelivr|unpkg/, r => r.abort());
    await phone.addInitScript(t => { try { localStorage.setItem('sb_tok', t); } catch {} }, ravi);
    const p = await phone.newPage();
    await p.goto(B + '/');
    await p.waitForSelector('#tabs:not([hidden])', { timeout: 20000 });
    await p.waitForSelector('#splash', { state: 'detached', timeout: 8000 }).catch(() => {});
    await p.evaluate(() => S.go('home'));
    await p.waitForSelector('[data-match-id="' + MID + '"]', { timeout: 15000 });
    await p.screenshot({ path: OUT + '/01-home-open.png' });

    await p.evaluate(id => S.open(id), MID);
    await p.waitForSelector('.px.bk:not([disabled])', { timeout: 15000 });
    await p.screenshot({ path: OUT + '/02-match-open.png' });
    ok(await p.$('#match-odds-status') === null, 'open market: Back/Lay buttons can be pressed');

    const shot = async (reason, file, msg) => {
      await p.waitForSelector('#match-odds-status[data-suspend-reason="' + reason + '"]', { timeout: 15000 });
      // Under the logos: SUSPENDED, or the last captured prices kept on screen greyed (never pressable)
      const under = (await p.$$eval('.score-no-price.susp-px', x => x.map(e => e.textContent))).join();
      ok(await p.$('.px:not([disabled])') === null && (under === 'SUSPENDED,SUSPENDED' || await p.$('.score-pair-quote.held') !== null), msg);
      await wait(400); await p.screenshot({ path: OUT + '/' + file });
    };
    const showTicker = async pg => pg.evaluate(() => { const a = document.querySelector('#tech-ticker-text')?.getAnimations?.()[0]; if (a) { a.pause(); a.currentTime = a.effect.getComputedTiming().duration * 0.42; } });
    // Reopened: pressable prices, or no ball/review/rain reason left (the last captured prices may stay greyed as Rates paused)
    const reopen = async () => p.waitForSelector('.px.bk:not([disabled]), #match-odds-status[data-market-status="OPEN"], #match-odds-status[data-suspend-reason="EXCHANGE_SUSPENDED"]', { timeout: 30000 });
    ball(1); await shot('BALL_RUNNING', '03-ball-running.png', 'every ball: Match Odds SUSPENDED · Ball running, nothing can be pressed');
    const homeSusp = await call('/api/matches', ravi); ok(homeSusp.json.matches.find(m => m.id === MID).marketState.reason === 'BALL_RUNNING', 'home list carries the same suspension');
    await reopen(); ok(true, 'market reopens by itself after the ball');
    ball(4);
    await until(async () => (await call('/api/matches', ravi)).json.matches.find(m => m.id === MID)?.marketState?.status === 'SUSPENDED');
    await p.evaluate(() => S.go('home'));
    await p.waitForFunction(() => document.querySelectorAll('.home-price-placeholder.susp-px').length >= 2, null, { timeout: 25000 });
    ok(true, 'home: both teams show SUSPENDED during the ball');
    await wait(300); await p.screenshot({ path: OUT + '/03b-home-suspended.png' });
    await p.evaluate(id => S.open(id), MID); await reopen();
    feed.w++; ball(0, { wicket: true }); await shot('WICKET', '04-wicket.png', 'wicket: suspended with reason Wicket');
    await reopen();
    // Two placements made just after the feed stopped answering (server has not noticed yet).
    const quote = (await call('/api/match?id=' + MID, ravi)).json.match.mo.run.find(x => x.n === HOME);
    feed.alive = false;
    const back = await call('/api/bet', ravi, { mid: MID, mk: 'mo', runner: HOME, kind: 'back', rate: quote.b[0], stake: 500 });
    const lay = await call('/api/bet', kiran, { mid: MID, mk: 'mo', runner: HOME, kind: 'lay', rate: quote.l[0], stake: 400 });
    ok(back.status === 200 && lay.status === 200, 'Back 500 and Lay 400 placed during the silent gap');
    const layRisk = lay.json.bet.risk;
    await p.waitForSelector('#match-odds-status[data-suspend-reason="TECHNICAL"]', { timeout: 20000 });
    await p.waitForSelector('#tech-ticker:not([hidden])', { timeout: 15000 });
    ok(/live score feed interrupted/.test(await p.$eval('#tech-ticker-text', e => e.textContent)), 'red notice bar shows the technical issue');
    await wait(800); await showTicker(p); await p.screenshot({ path: OUT + '/07-stale-feed-ticker-night.png' }); await p.evaluate(() => document.querySelector('#tech-ticker-text')?.getAnimations?.()[0]?.play());
    const meR = await until(async () => { const m = (await call('/api/me', ravi)).json.me; return m.pts === 5000 && m; });
    const meK = (await call('/api/me', kiran)).json.me;
    ok(meK.pts === 5000, 'Lay liability ' + layRisk + ' returned in full; both players back to 5000');
    await p.evaluate(() => { const w = document.querySelector('#wal'); w.open = true; const d = document.querySelector('#profile-point-notices'); if (d) d.open = true; });
    await p.waitForFunction(() => /Technical issue/.test(document.querySelector('#point-notices-list')?.textContent || ''), null, { timeout: 25000 });
    ok(/\+500 pts/.test(await p.$eval('#point-notices-list', e => e.textContent)), 'points notification shows +500 returned');
    await wait(500); await p.screenshot({ path: OUT + '/08-points-returned-notice.png' });
    await p.evaluate(() => S.closeProfile());
    await p.evaluate(() => S.go('bets', 'settled'));
    await p.waitForFunction(() => /Void · Technical issue/.test(document.body.textContent), null, { timeout: 15000 });
    await wait(400); await p.screenshot({ path: OUT + '/09-bet-history-void.png', fullPage: false });

    // Day mode with the notice bar
    const day = await phone.newPage();
    await day.addInitScript(() => { try { localStorage.setItem('sb_match_theme', 'day'); } catch {} });
    await day.goto(B + '/'); await day.waitForSelector('#tabs:not([hidden])', { timeout: 20000 });
    await day.waitForSelector('#splash', { state: 'detached', timeout: 8000 }).catch(() => {});
    await day.evaluate(id => S.open(id), MID);
    await day.waitForSelector('#tech-ticker:not([hidden])', { timeout: 15000 });
    await day.waitForSelector('#match-odds-status[data-suspend-reason="TECHNICAL"]', { timeout: 15000 });
    ok(await day.evaluate(() => document.documentElement.dataset.matchTheme === 'day'), 'notice bar in Day mode');
    await wait(800); await showTicker(day); await day.screenshot({ path: OUT + '/10-stale-feed-ticker-day.png' });
    await day.close();

    // Super Admin: the record of what was voided
    const pc = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await pc.route(/espncdn|youtube|googlevideo|jsdelivr|unpkg/, r => r.abort());
    await pc.addInitScript(t => { try { localStorage.setItem('sb_tok', t); } catch {} }, owner);
    const a = await pc.newPage(); await a.goto(B + '/');
    await a.waitForSelector('#tabs:not([hidden])', { timeout: 20000 });
    await a.waitForSelector('#splash', { state: 'detached', timeout: 8000 }).catch(() => {});
    ok(/live score feed interrupted/.test(await a.$eval('#tech-ticker-text', e => e.textContent).catch(() => '')) || await a.waitForSelector('#tech-ticker:not([hidden])', { timeout: 15000 }), 'admin sees the notice bar too');
    await a.evaluate(() => S.go('review')); await a.waitForSelector('.review-match-card', { timeout: 15000 });
    await a.evaluate(id => S.reviewMatch(id), MID);
    await a.waitForSelector('.tech-incidents', { timeout: 20000 });
    const record = await a.$eval('.tech-incidents', e => e.textContent);
    ok(/ravi/.test(record) && /kiran/.test(record) && /900 points returned|\d+ points returned/.test(record), 'admin record lists both voided placements and the points returned');
    await a.$eval('.tech-incidents', e => e.scrollIntoView({ block: 'center' })); await wait(400);
    await a.screenshot({ path: OUT + '/11-admin-technical-record.png' });
    const rec = await call('/api/admin/technical-incidents?mid=' + MID, owner);
    ok(rec.json.incidents[0].points === 500 + layRisk, 'record total equals the points returned');

    // Feed back: market reopens, green "resolved" line
    feed.alive = true;
    await p.evaluate(id => S.open(id), MID);
    await p.waitForSelector('#tech-ticker.resolved:not([hidden])', { timeout: 45000 });
    await reopen(); ok(true, 'feed restored: market opens again, notice turns green');
    await wait(800); await showTicker(p); await p.screenshot({ path: OUT + '/12-feed-restored.png' }); await p.evaluate(() => document.querySelector('#tech-ticker-text')?.getAnimations?.()[0]?.play());
    feed.phase = 'review'; await shot('REVIEW', '05-review.png', 'third umpire review: suspended with reason');
    feed.phase = null; await reopen();
    feed.status = 'Rain stops play'; await shot('RAIN', '06-rain.png', 'rain stoppage: suspended with reason');
    feed.status = 'Sydney Sixers batting'; await reopen();

    await phone.close(); await pc.close();
    console.log('pictures and video in ' + OUT);
  } finally {
    await browser?.close(); srv.kill(); up.close();
  }
})().catch(e => { console.error(e); process.exit(1); });
