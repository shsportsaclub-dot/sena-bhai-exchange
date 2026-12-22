// Phone check of the Fancy / Session lines from Sportbex on a live cricket match (view only), next to Match Odds.
// Sportbex is answered by test/fixtures/sportbex-preload.mjs; the score feed is answered locally. Nothing goes to the network.
// Needs: CHROMIUM_PATH. Run: node test/fancy-ui.cjs [picture folder]
const { chromium, devices } = require('playwright');
const { spawn } = require('child_process'); const fs = require('fs'); const os = require('os'); const path = require('path'); const http = require('http'); const crypto = require('crypto');
const OUT = process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), 'fancy-shots-'));
const ok = (c, m) => { if (!c) throw new Error('FAILED: ' + m); console.log('ok -', m); };
const wait = ms => new Promise(r => setTimeout(r, ms));
const TIME = new Date(Date.now() - 1800e3).toISOString().slice(0, 19);
const MID = 'mlr-sys-check', HOME = 'Melbourne Renegades', AWAY = 'Sydney Sixers';
const status = 'Melbourne Renegades opt to bat';
const list = () => ({ matches: [{ id: MID, type: 't20', series: 'Big Bash League 2026-27', teams: [{ name: HOME, short: 'MLR' }, { name: AWAY, short: 'SYS' }], started: true, ended: false, dateTimeGMT: TIME,
  status, score: [{ inning: HOME + ' Inning 1', r: 54, w: 1, o: '6.2' }] }] });
const journal = () => ({ journal: { started: true, ended: false, checkedAt: Date.now(), balls: [{ id: '1.6.2', inning: 1, over: 6, ball: 2, runs: 1, batsman: 'Jake Fraser-McGurk', bowler: 'Sean Abbott', team: HOME, score: '54/1' }],
  status, sc: { status, live: { state: 'live', code: '', text: '' }, scorecard: [{ inning: HOME + ' Inning 1', totals: { r: 54, w: 1, o: '6.2' },
    batting: [{ batsman: { name: 'Jake Fraser-McGurk' }, r: 31, b: 19, '4s': 3, '6s': 2, sr: 163.16, 'dismissal-text': 'not out' }, { batsman: { name: 'Tim Seifert' }, r: 18, b: 15, '4s': 2, '6s': 0, sr: 120, 'dismissal-text': 'not out', strike: 'N' }],
    bowling: [{ bowler: { name: 'Sean Abbott' }, o: '1.2', r: 9, w: 0 }] }] } } });
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const up = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify(q.url.startsWith('/api/live') ? list() : journal())); });
  await new Promise(r => up.listen(0, '127.0.0.1', r));
  const port = 18000 + Math.floor(Math.random() * 9000), B = 'http://127.0.0.1:' + port, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sbfancy-'));
  const salt = 'ui-test-salt', password = 'TestOnly123', hash = crypto.scryptSync(password, salt, 32).toString('hex'), created = Date.now() - 86400e3;
  const users = { owner1: { id: 'owner1', name: 'Owner', role: 'super', salt, hash, pts: 0, won: 0, lost: 0, n: 0, created },
    admin1: { id: 'admin1', name: 'Admin One', role: 'admin', by: 'owner1', salt, hash, pts: 0, won: 0, lost: 0, n: 0, created },
    ravi: { id: 'ravi', name: 'Ravi', role: 'user', by: 'admin1', salt, hash, pts: 5000, won: 0, lost: 0, n: 0, created } };
  fs.writeFileSync(path.join(dir, 'sb.json'), JSON.stringify({ secret: 'ui-test-only', users, bets: [], sportbex: { base: 'https://trial-api.sportbex.com', key: 'goodtestkey1234567890', savedAt: Date.now() } }));
  const srv = spawn(process.execPath, ['--import', './test/fixtures/sportbex-preload.mjs', 'server.js'], { cwd: path.join(__dirname, '..'), stdio: 'ignore', env: { ...process.env, SENA_WHATSAPP_LOGIN: '0', PORT: String(port), DATA_FILE: path.join(dir, 'sb.json'), DATABASE_URL: '',
    SENA_TEST_SPORTBEX: JSON.stringify({ home: HOME, away: AWAY, time: TIME + 'Z', code: 'MLR' }), SENA_TEST_SPORTBEX_STATE: path.join(dir, 'book-state'), ODDS_CAPTURE_INTERVAL_MS: '2000',
    FEED_URL: 'http://127.0.0.1:' + up.address().port, SENA_FEED_POLL_MS: '1000', SENA_SPORTS_BASE: 'http://127.0.0.1:1', IPTV_PLAYLISTS: 'https://127.0.0.1:1/none.m3u', WATCH_GUIDE_WAIT_MS: '300' } });
  let browser;
  try {
    for (let i = 0; i < 100; i++) { try { await fetch(B + '/health'); break; } catch { await wait(100); } }
    const health = await (await fetch(B + '/health')).json();
    ok(health.sportbex === true, 'health says the Sportbex key is saved');
    const token = (await (await fetch(B + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: 'ravi', password }) })).json()).token;
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
    const phone = await browser.newContext({ ...devices['iPhone 13'], hasTouch: true });
    await phone.route(/espncdn|youtube|googlevideo|jsdelivr|unpkg|yorker99/, r => r.abort());
    await phone.addInitScript(t => { try { localStorage.setItem('sb_tok', t); } catch {} }, token);
    const p = await phone.newPage();
    await p.goto(B + '/'); await p.waitForSelector('#tabs:not([hidden])', { timeout: 20000 });
    await p.waitForSelector('#splash', { state: 'detached', timeout: 8000 }).catch(() => {});
    await p.evaluate(id => S.open(id), MID);
    await p.waitForSelector('.fancy-pick .run', { timeout: 30000 });
    const rows = await p.$$eval('.fancy-pick .run', l => l.map(e => e.innerText.replace(/\s+/g, ' ').trim()));
    ok(rows.length === 4 && /6 over runs MLR 48 100 49 100/.test(rows[0]) && /10 over runs MLR 79 110 79 90/.test(rows[1]), 'fancy lines with NO and YES and their rates: ' + JSON.stringify(rows));
    ok(/Ball Running/.test(rows[2]) && (await p.$$eval('.fancy-pick .run', l => l[2].classList.contains('susp'))), 'a line that is not open shows its state: ' + rows[2]);
        ok(!(await p.$('.fancy-view')) && await p.$('.fancy-pick'), 'a player can pick the Fancy lines (not view only)');
    const bm = await p.$$eval('.mk', l => l.filter(e => /Bookmaker/.test(e.querySelector('.mkh')?.innerText || '')).map(e => e.innerText.replace(/\s+/g, ' ')));
    ok(bm.length === 1 && /Melbourne Renegades 45 48/.test(bm[0]) && /Sydney Sixers 190 210/.test(bm[0]), 'Bookmaker rows with back and lay per 100: ' + bm);
    // YES on 6 over runs at 49 (rate 100) through the bet slip
    await p.$$eval('.fancy-pick .run', l => l[0].querySelectorAll('button.px')[1].click());
    await p.waitForSelector('#stk', { timeout: 5000 });
    await p.fill('#stk', '1000'); await p.dispatchEvent('#stk', 'input'); await wait(300);
    const review = await p.$eval('#calc', e => e.innerText.replace(/\s+/g, ' '));
    ok(/\+1,?000 pts/.test(review) && /−1,?000 pts/.test(review), 'slip shows win 1,000 and risk 1,000 for YES at rate 100: ' + review);
    await p.$eval('.fancy-pick', e => { e.scrollIntoView({ block: 'start' }); window.scrollBy(0, -60); }); await wait(300);
    await p.screenshot({ path: OUT + '/11-fancy-session.jpg', type: 'jpeg', quality: 72 });
    await p.click('#pl'); await wait(1200);
    const api = (pathname, body, tok) => fetch(B + pathname, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok }, body: JSON.stringify(body) }).then(async r => [r.status, await r.json()]);
    let [st, j] = await api('/api/bet', { mid: MID, mk: 'sbf302', kind: 'no', line: 79, rate: 110, stake: '1000' }, token);
    ok(st === 200 && j.bet.risk === 1100 && j.bet.type === 'fancy', 'NO at 79 with rate 110 holds 1,100 points: ' + st + ' ' + JSON.stringify(j.error || j.bet.risk));
    [st, j] = await api('/api/bet', { mid: MID, mk: 'sbf302', kind: 'no', line: 78, rate: 110, stake: '1000' }, token);
    ok(st === 409 && j.code === 'ODDS_CHANGED', 'a stale line is refused: ' + st);
    [st, j] = await api('/api/bet', { mid: MID, mk: 'sbf303', kind: 'yes', line: 0, rate: 0, stake: '500' }, token);
    ok(st === 409, 'a suspended line takes no points: ' + st);
    [st, j] = await api('/api/bet', { mid: MID, mk: 'sbbm', kind: 'back', rate: 45, runner: HOME, stake: '1000' }, token);
    ok(st === 200 && j.bet.type === 'bm' && j.bet.risk === 1000, 'Bookmaker back 45 on Melbourne Renegades placed: ' + st + ' ' + (j.error || ''));
    ok(j.me.pts === 5000 - 1000 - 1100 - 1000, 'points held: 1,000 + 1,100 + 1,000; balance ' + j.me.pts);
    // Cash out: purple with no bet (Match Odds), red with the locked loss on Bookmaker (back 45 on MLR, lay now 48)
    p.on('dialog', d => d.accept());
    await p.evaluate(id => S.open(id), MID); await p.waitForSelector('.cashout', { timeout: 20000 });
    await wait(800);
    const cash = await p.$$eval('.cashout', l => l.map(e => [e.className.replace('cashout', '').trim(), e.innerText.trim(), e.disabled]));
    ok(cash.length === 2 && cash[0][0] === 'none' && cash[0][1] === 'Cashout' && cash[1][0] === 'down' && /Cashout −21/.test(cash[1][1]) && !cash[1][2], 'Cashout: purple with no bet, red −21 on Bookmaker: ' + JSON.stringify(cash));
    await p.$eval('.cashout.down', e => { e.closest('.mk').scrollIntoView({ block: 'center' }); }); await wait(300);
    await p.screenshot({ path: OUT + '/14-cashout.jpg', type: 'jpeg', quality: 72 });
    await p.click('.cashout.down'); await wait(1500);
    const afterCash = await (await fetch(B + '/api/me', { headers: { authorization: 'Bearer ' + token } })).json();
    ok(afterCash.me.pts === 1900 + 1000 - 21, 'cash out closed the Bookmaker bet at −21: balance ' + afterCash.me.pts);
    // Desktop: side menu fixed at the left edge; batters and bowler inside the score card; 3 Back / 3 Lay visible
    const desk = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await desk.route(/espncdn|youtube|googlevideo|jsdelivr|unpkg|yorker99/, r => r.abort());
    await desk.addInitScript(t => { try { localStorage.setItem('sb_tok', t); } catch {} }, token);
    const dp = await desk.newPage();
    await dp.goto(B + '/'); await dp.waitForSelector('#tabs:not([hidden])', { timeout: 20000 });
    await dp.waitForSelector('#splash', { state: 'detached', timeout: 8000 }).catch(() => {});
    await dp.evaluate(id => S.open(id), MID); await dp.waitForSelector('.fancy-pick .run', { timeout: 30000 }); await wait(800);
    const nav = await dp.$eval('#sidenav', e => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return [c.position, Math.round(r.left)]; });
    ok(nav[0] === 'fixed' && nav[1] === 0, 'desktop: side menu fixed at the left edge: ' + nav);
    const dc = await dp.$eval('.desk-crease', e => e.innerText.replace(/\s+/g, ' ')).catch(() => '');
    ok(/FRASER-MCGURK\* 31 \(19\) SR: 163/.test(dc) && /ABBOTT 0-9 \(1\.2\) ER: 6\.75/.test(dc), 'desktop score card shows batters and bowler: ' + dc);
    ok((await dp.$$eval('.depth-cell', l => l.filter(e => e.offsetWidth > 0).length)) >= 4, 'desktop shows the deeper Back and Lay levels');
    await dp.screenshot({ path: OUT + '/15-desktop.jpg', type: 'jpeg', quality: 70 });
    await desk.close();
    // Match Odds show three Back and three Lay levels with volume (the exchange sends two here)
    const mo = await p.$$eval('.mk', l => l.filter(e => /^Match Odds/.test(e.querySelector('.mkh')?.innerText || '')).map(e => e.innerText.replace(/\s+/g, ' ')));
    ok(/Melbourne Renegades 1\.27 4\.4K 1\.28 10\.7K/.test(mo[0] || '') && (await p.$$eval('.depth-cell', l => l.length)) === 8, 'Match Odds show volume under the best prices, with the deeper levels kept for wider screens: ' + mo[0]);
    // Ball running on the exchange: prices stay on screen, greyed and locked, with BALL RUNNING over them
    fs.writeFileSync(path.join(dir, 'book-state'), 'SUSPENDED');
    let held = false;
    for (let i = 0; i < 40 && !held; i++) { await p.evaluate(() => S.refreshMatchOdds && S.refreshMatchOdds()).catch(() => {}); await wait(1000);
      held = await p.$$eval('.mk', l => l.some(e => /^Match Odds/.test(e.querySelector('.mkh')?.innerText || '') && [...e.querySelectorAll('.run')].every(r => r.classList.contains('susp') && r.dataset.suspLabel === 'BALL RUNNING'))).catch(() => false); }
    ok(held, 'ball running: Match Odds rows are locked with BALL RUNNING over them');
    const heldText = await p.$$eval('.mk', l => l.filter(e => /^Match Odds/.test(e.querySelector('.mkh')?.innerText || '')).map(e => e.innerText.replace(/\s+/g, ' '))[0] || '');
    ok(/1\.27/.test(heldText) && /4\.6/.test(heldText), 'the last prices stay on screen during the ball: ' + heldText);
    [st, j] = await api('/api/bet', { mid: MID, mk: 'mo', kind: 'back', rate: 1.27, runner: HOME, stake: '100' }, token);
    ok(st === 409, 'no points go on Match Odds during the ball: ' + st);
    await p.$$eval('.mk', l => l.find(e => /^Match Odds/.test(e.querySelector('.mkh')?.innerText || ''))?.scrollIntoView({ block: 'start' })); await p.evaluate(() => window.scrollBy(0, -80)); await wait(300);
    await p.screenshot({ path: OUT + '/13-ball-running.jpg', type: 'jpeg', quality: 72 });
    fs.writeFileSync(path.join(dir, 'book-state'), 'OPEN');
    // The exchange says "too many requests": the Fancy lines stay on screen, greyed and locked, until it answers again
    fs.writeFileSync(path.join(dir, 'book-state'), 'RATELIMIT');
    let kept = null;
    for (let i = 0; i < 40 && !kept; i++) { await p.evaluate(() => S.refreshMatchOdds && S.refreshMatchOdds()).catch(() => {}); await wait(1000);
      kept = await p.$$eval('.mk', l => { const f = l.find(e => /^Fancy/.test(e.querySelector('.mkh')?.innerText || '')); const rows = f ? [...f.querySelectorAll('.run')] : [];
        return rows.length >= 3 && rows.every(r => r.classList.contains('susp') && /paused/i.test(r.innerText + ' ' + (r.dataset.suspLabel || ''))) ? rows.map(r => r.innerText.replace(/\s+/g, ' ')) : null; }).catch(() => null); }
    if (!kept) { await p.screenshot({ path: OUT + '/16-fancy-kept-when-busy.jpg', type: 'jpeg', quality: 60, fullPage: true });
      console.log('MKS', JSON.stringify(await p.$$eval('.mk', l => l.map(e => [e.className, (e.querySelector('.mkh')?.innerText || '').slice(0, 40), [...e.querySelectorAll('.run')].map(r => r.className + '|' + (r.dataset.suspLabel || '') + '|' + r.innerText.replace(/\s+/g, ' ').slice(0, 40))]))));
      console.log('VIEW', (await p.$eval('#view', x => x.innerText)).slice(0, 1500).replace(/\s+/g, ' ')); }
    ok(!!kept, 'exchange busy (429): Fancy lines stay on screen, locked, with Rates paused: ' + JSON.stringify(kept));
    await p.$$eval('.mk', l => l.find(e => /^Fancy/.test(e.querySelector('.mkh')?.innerText || ''))?.scrollIntoView({ block: 'start' })); await p.evaluate(() => window.scrollBy(0, -80)); await wait(300);
    await p.screenshot({ path: OUT + '/16-fancy-kept-when-busy.jpg', type: 'jpeg', quality: 72 });
    [st, j] = await api('/api/bet', { mid: MID, mk: 'sbf301', kind: 'yes', line: 49, rate: 100, stake: '100' }, token);
    ok(st >= 400, 'no points go on a Fancy line while the exchange is busy: ' + st);
    fs.writeFileSync(path.join(dir, 'book-state'), 'OPEN'); await wait(4000);
    // Super Admin declares the 6 over line and voids the 10 over line
    const ownerToken = (await (await fetch(B + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: 'owner1', password }) })).json()).token;
    const own = await browser.newContext({ ...devices['iPhone 13'], hasTouch: true });
    await own.route(/espncdn|youtube|googlevideo|jsdelivr|unpkg|yorker99/, r => r.abort());
    await own.addInitScript(t => { try { localStorage.setItem('sb_tok', t); } catch {} }, ownerToken);
    const a = await own.newPage(); a.on('dialog', d => d.accept());
    await a.goto(B + '/'); await a.waitForSelector('#tabs:not([hidden])', { timeout: 20000 });
    await a.waitForSelector('#splash', { state: 'detached', timeout: 8000 }).catch(() => {});
    await a.evaluate(() => S.go('review')); await wait(1500);
    await a.evaluate(id => S.reviewMatch(id), MID);
    await a.waitForSelector('.fancy-declare .fd-row', { timeout: 20000 }).catch(async e => { await a.screenshot({ path: OUT + '/12-fancy-declare.jpg', type: 'jpeg', quality: 60, fullPage: true }); console.log('VIEW', (await a.$eval('#view', x => x.innerText).catch(() => 'no view')).slice(0, 900).replace(/\s+/g, ' ')); console.log('CUR', await a.evaluate(() => JSON.stringify({ role: typeof ME !== 'undefined' && ME?.role, fd: typeof CUR !== 'undefined' && CUR?.fancyDeclare, tab: typeof st !== 'undefined' && st.tab }))); throw e; });
    const lines = await a.$$eval('.fancy-declare .fd-row', l => l.map(e => e.innerText.replace(/\s+/g, ' ')));
    ok(lines.length === 2 && /6 over runs MLR 1 open · 1,?000 pts/.test(lines.join('|')), 'Super Admin sees each Fancy line with open points: ' + JSON.stringify(lines));
    await a.$eval('.fancy-declare', e => { e.scrollIntoView({ block: 'start' }); window.scrollBy(0, -60); }); await wait(300);
    await a.fill('.fd-runs[data-fd="sbf301"]', '52');
    await a.screenshot({ path: OUT + '/12-fancy-declare.jpg', type: 'jpeg', quality: 72 });
    await a.click('.fd-row:has(.fd-runs[data-fd="sbf301"]) button:has-text("Declare")'); await wait(1500);
    await a.waitForFunction(() => /Runs 52/.test(document.querySelector('.fancy-declare')?.innerText || ''), null, { timeout: 10000 });
    await a.click('.fd-row:has(.fd-runs[data-fd="sbf302"]) button:has-text("Void")'); await wait(1500);
    await a.waitForFunction(() => /Void/.test(document.querySelector('.fancy-declare')?.innerText || ''), null, { timeout: 10000 });
    const me = await (await fetch(B + '/api/me', { headers: { authorization: 'Bearer ' + token } })).json();
    ok(me.me.pts === 2879 + 2000 + 1100, 'YES at 49 won with 52 runs (+1,000) and the voided NO returned 1,100: balance ' + me.me.pts);
    [st, j] = await api('/api/admin/fancy-result', { mid: MID, key: 'sbf301', runs: 40 }, ownerToken);
    ok(st === 409, 'a declared line cannot be declared again: ' + st);
    // Odds companies in Super Admin: save the OddsPapi and Fancy Odds keys, see the order and who gives rates now
    [st, j] = await api('/api/admin/odds-providers', { id: 'oddspapi', key: 'op-test-key-1234' }, ownerToken);
    ok(st === 200 && j.providers.find(x => x.id === 'oddspapi').state === 'ok', 'OddsPapi key saved and accepted: ' + st);
    [st, j] = await api('/api/admin/odds-providers', { id: 'fancyodds', key: 'fg_test_ui12345678' }, ownerToken);
    ok(st === 200 && j.providers.map(x => x.id).join() === 'sportbex,theoddsapi,oddspapi,fancyodds', 'Fancy Odds key saved; order Sportbex, The Odds API, OddsPapi, Fancy Odds');
    // Sportbex busy: Fancy lines now come from Fancy Odds
    fs.writeFileSync(path.join(dir, 'book-state'), 'RATELIMIT'); await wait(6000);
    const fm = await (await fetch(B + '/api/match?id=' + MID, { headers: { authorization: 'Bearer ' + token } })).json();
    ok((fm.match.fancy?.rows || []).some(r => r.n === '12 over runs MLR' && r.yes === 96 && !r.susp), 'Sportbex busy: Fancy lines come from Fancy Odds: ' + JSON.stringify((fm.match.fancy?.rows || []).map(r => r.n)));
    await a.evaluate(() => S.go('admin')); await wait(2500);
    await a.waitForSelector('#odds-providers .prov-list', { timeout: 15000 });
    const prov = await a.$eval('#odds-providers', e => e.innerText.replace(/\s+/g, ' '));
    ok(/Fancy now from: (Fancy Odds|Sportbex)/.test(prov) && /OddsPapi/.test(prov), 'Super Admin shows the companies and who gives rates now: ' + prov.slice(0, 300));
    await a.$eval('#odds-providers', e => { e.scrollIntoView({ block: 'start' }); window.scrollBy(0, -70); }); await wait(300);
    await a.screenshot({ path: OUT + '/17-odds-companies.jpg', type: 'jpeg', quality: 75 });
    fs.writeFileSync(path.join(dir, 'book-state'), 'OPEN');
    await own.close();
    console.log('pictures in', OUT);
  } finally { await browser?.close(); srv.kill(); up.close(); }
})().catch(e => { console.error(e); process.exit(1); });
