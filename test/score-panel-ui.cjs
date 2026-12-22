// Phone check of the live score: batters and bowler panel (batting side LEFT with the green light, bowling side RIGHT,
// last two overs with the score after each) and the ball animations (BALL RUNNING, FOUR, SIX, OUT, REVIEW).
// The score feed is answered locally in the shape of the live Philippines v Thailand feed; nothing goes to the network.
// Needs: CHROMIUM_PATH. Run: node test/score-panel-ui.cjs [picture folder]
const { chromium, devices } = require('playwright');
const { spawn } = require('child_process'); const fs = require('fs'); const os = require('os'); const path = require('path'); const http = require('http'); const crypto = require('crypto');
const OUT = process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), 'score-panel-shots-'));
const ok = (c, m) => { if (!c) throw new Error('FAILED: ' + m); console.log('ok -', m); };
const wait = ms => new Promise(r => setTimeout(r, ms));
const TIME = new Date(Date.now() - 5400e3).toISOString().slice(0, 19);
const MID = 'phi-thai-check', HOME = 'Philippines', AWAY = 'Thailand';
const f = { r: 5, w: 1, b: 12, code: '', checked: () => Date.now(), balls: [] };
const ov = b => Math.floor(b / 6) + '.' + b % 6;
const bats = { 'Yodsak Saranonnakkun': { r: 0, b: 0, f: 0, x: 0 }, 'Akshay Yadav': { r: 3, b: 6, f: 0, x: 0 } };
let striker = 'Akshay Yadav', other = 'Yodsak Saranonnakkun', bowler = 'Daniel Smith';
const bowl = { 'Kulwinderjeet Singh': { o: 2, r: 3, w: 1 }, 'Daniel Smith': { o: 1, r: 3, w: 0 } };
// innings 2 so far: 0,0,1,0,1lb,1 | 1,wd,wk,0,0,0,0
const seed = [['0'], ['0'], ['1'], ['0'], ['1lb'], ['1'], ['1'], ['wd'], ['wk'], ['0'], ['0'], ['0'], ['0']];
let over = 0, ball = 0, legal = 0;
function push(t, opts = {}) {
  const wide = t === 'wd', lb = t === '1lb', wk = t === 'wk', runs = wide || lb ? 1 : wk ? 0 : +t;
  if (!wide) { ball++; legal++; }
  const prev = f.balls.at(-1), again = !wide && prev?.wide && prev.over === over && prev.ball === ball;
  const id = '2.' + over + '.' + (wide ? ball + 1 : ball) + (again || opts.re ? '.2' : '');
  const row = { id, inning: 2, over, ball: wide ? ball + 1 : ball, runs, bruns: lb || wide ? 0 : runs, wide, noball: false, wicket: wk, four: runs === 4, six: runs === 6, batsman: striker, bowler, team: AWAY };
  if (lb) row.xtype = 'lb'; if (wk) { row.out = striker; row.kind = 'caught'; }
  f.balls.push(row); return row;
}
for (const [t] of seed) { push(t); if (ball === 6) { over++; ball = 0; } }
f.balls.forEach((b, i) => { const r = f.balls.slice(0, i + 1).reduce((a, x) => a + x.runs, 0), w = f.balls.slice(0, i + 1).filter(x => x.wicket).length; b.score = r + '/' + w; });
function deliver(t) {
  const row = push(t); const runs = row.runs;
  f.r += runs; if (row.wicket) f.w++; if (!row.wide) f.b++;
  row.score = f.r + '/' + f.w;
  const s = bats[striker]; if (!row.wide && !row.xtype) { s.r += runs; s.b++; if (runs === 4) s.f++; if (runs === 6) s.x++; }
  const bw = bowl[bowler]; bw.r += runs; if (row.wicket) bw.w++; bw.o = Math.floor(bw.o) + (row.wide ? (bw.o % 1) : Math.round((bw.o % 1) * 10 + 1) / 10);
  if (row.wicket) { bats['Nopphon Senamontree'] = { r: 0, b: 0, f: 0, x: 0 }; delete bats[striker]; striker = 'Nopphon Senamontree'; }
  if (runs % 2 === 1 && !row.wide) [striker, other] = [other, striker];
  if (ball === 6) { over++; ball = 0; [striker, other] = [other, striker]; }
}
const card = () => [{ inning: HOME + ' Inning 1', totals: { r: 122, w: 9, o: 20 }, batting: [], bowling: [] },
  { inning: AWAY + ' Inning 2', totals: { r: f.r, w: f.w, o: ov(f.b) },
    batting: [{ batsman: { name: 'Phiriyapong Suanchuai' }, r: 0, b: 3, '4s': 0, '6s': 0, 'dismissal-text': 'c Isorena b Singh' },
      ...Object.entries(bats).map(([name, s]) => ({ batsman: { name }, r: s.r, b: s.b, '4s': s.f, '6s': s.x, sr: s.b ? +(s.r * 100 / s.b).toFixed(2) : 0, 'dismissal-text': 'not out', ...(name === other ? { strike: 'N' } : {}) }))],
    bowling: Object.entries(bowl).map(([name, b]) => ({ bowler: { name }, o: b.o, r: b.r, w: b.w })) }];
// A second match for the match-start alerts check: off until the end, then 10 minutes away, then live.
const soon = { on: false, live: false, time: '' };
const soonMatch = () => ({ id: 'nep-oman-soon', type: 't20', series: 'Oman tour of Nepal 2026', teams: [{ name: 'Nepal', short: 'NEP' }, { name: 'Oman', short: 'OMA' }], started: soon.live, ended: false, dateTimeGMT: soon.time,
  status: soon.live ? 'Nepal opt to bat' : 'Match starts soon', score: soon.live ? [{ inning: 'Nepal Inning 1', r: 4, w: 0, o: '0.3' }] : [] });
const list = () => ({ matches: [...(soon.on ? [soonMatch()] : []), { id: MID, type: 't20', series: 'Philippines tour of Thailand 2026', teams: [{ name: HOME, short: 'PHI' }, { name: AWAY, short: 'THAI' }], started: true, ended: false, dateTimeGMT: TIME,
  status: `${AWAY} need ${123 - f.r} runs in ${120 - f.b} balls`, score: [{ inning: HOME + ' Inning 1', r: 122, w: 9, o: 20 }, { inning: AWAY + ' Inning 2', r: f.r, w: f.w, o: ov(f.b) }] }] });
const journalFor = q => q.includes('nep-oman-soon') ? { journal: { started: soon.live, ended: false, checkedAt: Date.now(), balls: [], status: soonMatch().status, sc: { status: soonMatch().status, scorecard: [] } } } : null;
const journal = () => ({ journal: { started: true, ended: false, checkedAt: f.checked(), balls: [{ id: '1.19.6', inning: 1, over: 19, ball: 6, runs: 0, wicket: true, out: 'H', score: '122/9' }, ...f.balls],
  status: list().matches[0].status, sc: { status: list().matches[0].status, live: { state: 'live', code: f.code, text: f.code, target: 123 }, scorecard: card() } } });

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const up = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify(q.url.startsWith('/api/live') ? list() : (journalFor(q.url) || journal()))); });
  await new Promise(r => up.listen(0, '127.0.0.1', r));
  const port = 18000 + Math.floor(Math.random() * 9000), B = 'http://127.0.0.1:' + port, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sbpanel-'));
  const salt = 'ui-test-salt', password = 'TestOnly123', hash = crypto.scryptSync(password, salt, 32).toString('hex'), created = Date.now() - 86400e3;
  const users = { owner1: { id: 'owner1', name: 'Owner', role: 'super', salt, hash, pts: 0, won: 0, lost: 0, n: 0, created },
    admin1: { id: 'admin1', name: 'Admin One', role: 'admin', by: 'owner1', salt, hash, pts: 0, won: 0, lost: 0, n: 0, created },
    ravi: { id: 'ravi', name: 'Ravi', role: 'user', by: 'admin1', salt, hash, pts: 5000, won: 0, lost: 0, n: 0, created } };
  fs.writeFileSync(path.join(dir, 'sb.json'), JSON.stringify({ secret: 'ui-test-only', users, bets: [] }));
  const srv = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), stdio: 'ignore', env: { ...process.env, SENA_WHATSAPP_LOGIN: '0', PORT: String(port), DATA_FILE: path.join(dir, 'sb.json'), DATABASE_URL: '',
    FEED_URL: 'http://127.0.0.1:' + up.address().port, SENA_ODDS_TAB_ENABLED: '0', SENA_FEED_POLL_MS: '1000', SENA_SPORTS_BASE: 'http://127.0.0.1:1', IPTV_PLAYLISTS: 'https://127.0.0.1:1/none.m3u', WATCH_GUIDE_WAIT_MS: '300' } });
  let browser;
  try {
    for (let i = 0; i < 100; i++) { try { await fetch(B + '/health'); break; } catch { await wait(100); } }
    const token = (await (await fetch(B + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: 'ravi', password }) })).json()).token;
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
    const phone = await browser.newContext({ ...devices['iPhone 13'], hasTouch: true });
    await phone.route(/espncdn|youtube|googlevideo|jsdelivr|unpkg|yorker99/, r => r.abort());
    await phone.addInitScript(t => { try { localStorage.setItem('sb_tok', t); } catch {} }, token);
    const p = await phone.newPage();
    await p.goto(B + '/'); await p.waitForSelector('#tabs:not([hidden])', { timeout: 20000 });
    await p.waitForSelector('#splash', { state: 'detached', timeout: 8000 }).catch(() => {});
    await p.evaluate(id => S.open(id), MID);
    await p.waitForSelector('.crease-panel', { timeout: 20000 });
    const panel = () => p.$eval('.crease-panel', e => e.innerText.replace(/\s+/g, ' ').replace(/ ?, ?/g, ','));
    let t = await panel();
    ok(/THAI\s*Batting/.test(t) && /PHI\s*Bowling/.test(t), 'batting side THAI on the left, bowling side PHI on the right: ' + t);
    const box = await p.$eval('.crease-bat', e => e.getBoundingClientRect().left) < await p.$eval('.crease-bowl', e => e.getBoundingClientRect().left);
    ok(box && await p.$('.crease-bat .bat-light'), 'green light on the batting side, left of the bowling side');
    ok(/Akshay Yadav \* 3 \(6\)/.test(t.replace(/\*/, ' * ').replace(/\s+/g, ' ')) || /Akshay Yadav\s*\*\s*3\s*\(6\)/.test(t), 'striker marked with * and runs (balls)');
    ok(/4s 0 · 6s 0 · SR 50\.00/.test(t), 'striker 4s, 6s and strike rate');
    ok(/Daniel Smith\s*3\/0\s*\(1\)/.test(t), 'bowler runs/wickets (overs)');
    // Overs live in the one scoreboard strip (ball timeline) since the strip redesign; the panel keeps batters and bowler.
    await p.waitForSelector('.ball-timeline', { timeout: 10000 }).catch(() => {});
    const strip = await p.$eval('.ball-timeline', e => e.innerText.replace(/\s+/g, ' ')).catch(() => '');
    ok(/Over 1[\s\S]*\(3\)\s*3\/0[\s\S]*Over 2[\s\S]*\(2-1\)\s*5\/1/.test(strip) && !/\(3\)|\(2-1\)/.test(t), 'each over shows its own runs in brackets with the team total under it: ' + strip);
    ok(await p.$$eval('.ball-timeline li.timeline-ball', l => l.length >= 13 && l.every(e => { const r = getComputedStyle(e); return parseFloat(r.borderTopLeftRadius) >= 12 && Math.abs(e.offsetWidth - e.offsetHeight) <= 1; })), 'every ball in the over strip is a round ball');
    // No odds key: Demo odds worked out from the live score, clearly labelled, never called exchange odds
    ok(await p.$('#match-odds-status') === null && /Demo odds/.test(await p.$eval('#view', e => e.innerText)) && !/Verified market rates/.test(await p.$eval('#view', e => e.innerText)), 'no exchange rate: Demo odds from the score, labelled Demo odds');
    ok((await p.$$eval('.mk .mkh', l => l.map(e => e.innerText.split('\n')[0]))).filter(t => /Match Odds|Bookmaker|Fancy/.test(t)).length >= 3, 'Demo Match Odds, Bookmaker and session lines are on screen');
    await p.$$eval('.mk', l => l[0]?.scrollIntoView({ block: 'start' })); await p.evaluate(() => window.scrollBy(0, -140)); await wait(400);
    await p.screenshot({ path: OUT + '/10-demo-odds.jpg', type: 'jpeg', quality: 72 });
    await p.evaluate(() => window.scrollTo(0, 0)); await wait(300);
    const codes = await p.$$eval('#sb .compact-team-code', l => l.map(e => e.textContent.trim()));
    ok(codes.join() === 'PHI,THAI', 'short team codes under the logos, not full names: ' + codes);
    const logos = await p.$$eval('#sb .compact-side .mc-logo', l => l.map(e => [e.offsetWidth, e.offsetHeight]));
    ok(logos.length === 2 && logos.every(([w, h]) => w >= 60 && h >= 44) && logos[0][0] === logos[1][0], 'both logos large and the same size: ' + JSON.stringify(logos));
    await wait(500); await p.screenshot({ path: OUT + '/01-score-panel-night.jpg', type: 'jpeg', quality: 72 });

    f.code = 'in_play';
    await p.waitForSelector('.ball-event-banner.ev-running', { timeout: 15000 });
    ok(true, 'feed says ball in play: BALL RUNNING shows'); await wait(200);
    await p.screenshot({ path: OUT + '/02-ball-running.jpg', type: 'jpeg', quality: 72 });
    f.code = '';
    const event = async (tk, cls, file, msg) => {
      await p.waitForSelector('.ball-event-banner', { state: 'detached', timeout: 20000 }).catch(() => {});
      deliver(tk);
      await p.waitForSelector('.ball-event-banner.ev-running', { timeout: 20000 });
      await p.waitForSelector('.ball-event-banner.ev-' + cls, { timeout: 8000 });
      ok(true, msg); await wait(250);
      await p.screenshot({ path: OUT + '/' + file, type: 'jpeg', quality: 72 });
    };
    await event('4', 'four', '03-four.jpg', 'new four: BALL RUNNING, then FOUR!');
    t = await panel(); ok(/4s 1/.test(t), 'panel adds the four to the batter: ' + t);
    await event('6', 'six', '04-six.jpg', 'new six: BALL RUNNING, then SIX!');
    await event('wk', 'out', '05-out.jpg', 'wicket: BALL RUNNING, then OUT · WICKET');
    t = await panel(); const strip2 = await p.$eval('.ball-timeline', e => e.innerText.replace(/\s+/g, ' ')).catch(() => '');
    ok(/Nopphon Senamontree/.test(t) && /Over 3[\s\S]*\bW\b/.test(strip2), 'new batter in, wicket in the over: ' + t + ' / ' + strip2);
    await p.waitForSelector('.ball-event-banner', { state: 'detached', timeout: 20000 }).catch(() => {});
    f.code = 'review';
    await p.waitForSelector('.ball-event-banner.ev-review', { timeout: 15000 });
    await p.waitForSelector('#match-odds-status[data-suspend-reason="REVIEW"]', { timeout: 15000 });
    ok(true, 'feed says review: THIRD UMPIRE · REVIEW and Match Odds suspended for Review'); await wait(250);
    await p.screenshot({ path: OUT + '/06-review.jpg', type: 'jpeg', quality: 72 });
    f.code = '';

    const day = await phone.newPage();
    await day.addInitScript(() => { try { localStorage.setItem('sb_match_theme', 'day'); } catch {} });
    await day.goto(B + '/'); await day.waitForSelector('#tabs:not([hidden])', { timeout: 20000 });
    await day.waitForSelector('#splash', { state: 'detached', timeout: 8000 }).catch(() => {});
    await day.evaluate(id => S.open(id), MID); await day.waitForSelector('.crease-panel', { timeout: 20000 });
    ok(await day.evaluate(() => document.documentElement.dataset.matchTheme === 'day'), 'score panel in Day mode');
    await wait(500); await day.screenshot({ path: OUT + '/07-score-panel-day.jpg', type: 'jpeg', quality: 72 });
    await phone.close();

    // Super Admin: the live odds key field (paste once, never shown again)
    const ownerToken = (await (await fetch(B + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: 'owner1', password }) })).json()).token;
    const own = await browser.newContext({ ...devices['iPhone 13'], hasTouch: true });
    await own.route(/espncdn|youtube|googlevideo|jsdelivr|unpkg|yorker99/, r => r.abort());
    await own.addInitScript(t => { try { localStorage.setItem('sb_tok', t); } catch {} }, ownerToken);
    const a = await own.newPage();
    await a.goto(B + '/'); await a.waitForSelector('#tabs:not([hidden])', { timeout: 20000 });
    await a.waitForSelector('#splash', { state: 'detached', timeout: 8000 }).catch(() => {});
    await a.evaluate(() => S.go('admin'));
    await a.waitForSelector('#odds-key', { timeout: 20000 });
    await a.waitForFunction(() => /No key yet/.test(document.querySelector('#odds-key')?.textContent || ''), null, { timeout: 15000 });
    ok(await a.$eval('#odds-key-input', e => e.type === 'password'), 'Super Admin sees the live odds key field; the key is typed hidden');
    await a.waitForFunction(() => /Not connected/.test(document.querySelector('#sportbex')?.textContent || ''), null, { timeout: 15000 });
    ok(await a.$eval('#sportbex-key', e => e.type === 'password'), 'Super Admin sees the Sportbex field first; the key is typed hidden');
    ok(await a.$eval('#sportbex-base', e => e.value === 'https://trial-api.sportbex.com'), 'Sportbex address is filled in for the trial');
    await a.$eval('#sportbex', e => { e.scrollIntoView({ block: 'start' }); window.scrollBy(0, -90); }); await wait(300);
    await a.screenshot({ path: OUT + '/08-super-admin-odds-key.jpg', type: 'jpeg', quality: 72 });
    await own.close();

    // Match-start alerts for players: 15 minutes before, then when it goes live (every sport uses the same list)
    soon.on = true; soon.time = new Date(Date.now() + 10 * 60e3).toISOString().slice(0, 19);
    const fan = await browser.newContext({ ...devices['iPhone 13'], hasTouch: true });
    await fan.route(/espncdn|youtube|googlevideo|jsdelivr|unpkg|yorker99/, r => r.abort());
    await fan.addInitScript(t => { try { localStorage.setItem('sb_tok', t); } catch {} }, token);
    const g = await fan.newPage();
    await g.goto(B + '/'); await g.waitForSelector('#tabs:not([hidden])', { timeout: 20000 });
    await g.waitForSelector('#splash', { state: 'detached', timeout: 8000 }).catch(() => {});
    for (let i = 0; i < 30 && !(await g.$('#start-alert:not([hidden]) .start-alert-item')); i++) { await g.evaluate(() => S.loadSports(true)); await wait(1000); }
    const tabs = await g.$$eval('.home-tabs .home-tab b', l => l.map(e => e.innerText.trim()));
    ok(tabs.join('|') === 'Live Now|Upcoming|Results' && !(await g.$('text=Test Matches')), 'home tabs: Live Now first, then Upcoming and Results; no Test Matches row: ' + tabs);
    let alertText = await g.$eval('#start-alert', e => e.innerText.replace(/\s+/g, ' '));
    ok(/SOON/.test(alertText) && /Nepal v Oman starts in (9|10) min/.test(alertText), 'alert 15 minutes before: ' + alertText);
    await wait(300); await g.screenshot({ path: OUT + '/09-alert-starts-soon.jpg', type: 'jpeg', quality: 72 });
    await g.evaluate(() => S.closeStartAlert());
    await g.evaluate(() => S.loadSports(true)); await wait(800);
    ok(await g.$eval('#start-alert', e => e.hidden), 'the same alert does not come twice');
    soon.live = true; soon.time = new Date(Date.now() - 60e3).toISOString().slice(0, 19);
    for (let i = 0; i < 40 && !/LIVE/.test(await g.$eval('#start-alert', e => e.hidden ? '' : e.innerText)); i++) { await g.evaluate(() => S.loadSports(true)); await wait(1000); }
    alertText = await g.$eval('#start-alert', e => e.innerText.replace(/\s+/g, ' '));
    ok(/LIVE/.test(alertText) && /Nepal v Oman has started/.test(alertText), 'alert when the match starts: ' + alertText);
    await wait(300); await g.screenshot({ path: OUT + '/10-alert-live-now.jpg', type: 'jpeg', quality: 72 });
    await g.click('#start-alert .start-alert-item');
    await g.waitForFunction(() => /Nepal/.test(document.querySelector('#view')?.innerText || document.body.innerText), null, { timeout: 15000 });
    ok(await g.$eval('#start-alert', e => e.hidden), 'tapping the alert opens the match and closes the bar');
    await fan.close();
    console.log('pictures in ' + OUT);
  } finally { await browser?.close(); srv.kill(); up.close(); }
})().catch(e => { console.error(e); process.exit(1); });
