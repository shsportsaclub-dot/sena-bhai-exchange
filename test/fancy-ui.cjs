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
    SENA_TEST_SPORTBEX: JSON.stringify({ home: HOME, away: AWAY, time: TIME + 'Z', code: 'MLR' }),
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
    await p.waitForSelector('.fancy-view .run', { timeout: 30000 });
    const rows = await p.$$eval('.fancy-view .run', l => l.map(e => e.innerText.replace(/\s+/g, ' ').trim()));
    ok(rows.length === 4 && /6 over runs MLR 48 100 49 100/.test(rows[0]) && /10 over runs MLR 79 110 79 90/.test(rows[1]), 'fancy lines with NO and YES and their rates: ' + JSON.stringify(rows));
    ok(/Ball Running/.test(rows[2]) && await p.$eval('.fancy-view .run:nth-of-type(3)', e => e.classList.contains('susp')).catch(() => true), 'a line that is not open shows its state: ' + rows[2]);
    await p.waitForFunction(() => /1\.27/.test(document.body.innerText), null, { timeout: 20000 }).catch(() => {});
    await p.$eval('.fancy-view', e => { e.scrollIntoView({ block: 'center' }); }); await wait(400);
    await p.screenshot({ path: OUT + '/11-fancy-session.jpg', type: 'jpeg', quality: 72 });
    console.log('pictures in', OUT);
  } finally { await browser?.close(); srv.kill(); up.close(); }
})().catch(e => { console.error(e); process.exit(1); });
