// Browser check of the IP TV player, channel page, Super Admin IP TV desk and the opening logo screen.
// Needs: CHROMIUM_PATH, HLS_JS (path to hls.light.min.js 1.6.15) and HLS_DIR (an ffmpeg HLS folder with index.m3u8).
// Every stream host is answered from HLS_DIR, so nothing goes to the network.
// Run: node test/iptv-ui.cjs [picture folder]
const { chromium, devices } = require('playwright');
const { spawn } = require('child_process'); const fs = require('fs'); const os = require('os'); const path = require('path'); const http = require('http');
const OUT = process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), 'iptv-shots-'));
const ok = (c, m) => { if (!c) throw new Error('FAILED: ' + m); console.log('ok -', m); };
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const fx = f => fs.readFileSync(path.join(__dirname, 'fixtures/espn', f));
  const fake = http.createServer((q, r) => { const f = q.url === '/soccer/eng.1/scoreboard' ? fx('soccer-eng.1.json') : '{}'; r.writeHead(200, { 'content-type': 'application/json' }); r.end(f); });
  await new Promise(r => fake.listen(0, '127.0.0.1', r));
  const port = 18000 + Math.floor(Math.random() * 9000), B = 'http://127.0.0.1:' + port, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sbui-'));
  const srv = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), stdio: 'ignore', env: { ...process.env, SENA_WHATSAPP_LOGIN: "0", PORT: String(port), DATA_FILE: path.join(dir, 'sb.json'), DATABASE_URL: '', FEED_URL: 'http://127.0.0.1:1', SENA_SPORTS_BASE: 'http://127.0.0.1:' + fake.address().port, IPTV_PLAYLISTS: 'https://127.0.0.1:1/none.m3u', WATCH_GUIDE_WAIT_MS: '500' } });
  const call = async (p, t, body) => { const r = await fetch(B + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(t ? { authorization: 'Bearer ' + t } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }); const j = await r.json(); if (!r.ok) throw new Error(p + ' ' + JSON.stringify(j)); return j; };
  let browser;
  try {
    for (let i = 0; i < 80; i++) { try { await fetch(B + '/health'); break; } catch { await new Promise(r => setTimeout(r, 100)); } }
    const s = (await call('/api/setup', null, { id: 'owner1', password: 'OwnerPass123' })).token;
    await call('/api/admin/create', s, { id: 'player1', role: 'user', password: 'SecurePass123', mobile: '9000300020' });
    const u = (await call('/api/login', null, { id: 'player1', password: 'SecurePass123' })).token;
    const club = (await call('/api/admin/iptv/channel', s, { name: 'Club Sports TV', url: 'https://streams.example.org/club/index.m3u8', group: 'Sports', authorized: true })).channel;
    await call('/api/admin/iptv/link', s, { mid: 'x:football:704501', channel: club.id });
    for (let i = 0; i < 30 && !(await call('/api/sports', u)).sports?.some(x => x.id === 'football'); i++) await new Promise(r => setTimeout(r, 300));

    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
    const hlsJs = fs.readFileSync(process.env.HLS_JS);
    const route = async ctx => {
      await ctx.route(/espncdn|youtube|googlevideo/, r => r.abort());
      await ctx.route(/cdn\.jsdelivr\.net\/npm\/hls\.js@1\.6\.15/, r => r.fulfill({ body: hlsJs, headers: { 'content-type': 'text/javascript', 'access-control-allow-origin': '*' } }));
      await ctx.route(u => /(^|\.)(streams\.example\.org|unified-streaming\.com|test-streams\.mux\.dev)$/.test(u.hostname), r => {
        const name = path.basename(new URL(r.request().url()).pathname), file = path.join(process.env.HLS_DIR, name.endsWith('.m3u8') ? 'index.m3u8' : name);
        if (!fs.existsSync(file)) return r.fulfill({ status: 404, body: '' });
        r.fulfill({ body: fs.readFileSync(file), headers: { 'content-type': name.endsWith('.m3u8') ? 'application/vnd.apple.mpegurl' : 'video/mp2t', 'access-control-allow-origin': '*' } });
      });
    };
    const playing = async (page, sel = '.match-tv-dock iframe') => {
      const f = await (await page.waitForSelector(sel)).contentFrame();
      for (let i = 0; i < 40; i++) { const t = await f.evaluate(() => document.querySelector('video')?.currentTime || 0).catch(() => 0); if (t > 0.5) return f; await page.waitForTimeout(250); }
      return null;
    };

    // Phone, Night: opening screen, channel page, a channel playing, the football match playing its attached channel
    const phone = await browser.newContext({ ...devices['iPhone 13'], hasTouch: true });
    await route(phone);
    await phone.addInitScript(t => { try { localStorage.setItem('sb_tok', t); } catch {} }, u);
    let p = await phone.newPage();
    await p.goto(B + '/', { waitUntil: 'commit' });
    await p.waitForSelector('#splash');
    ok(await p.$('#splash') !== null, 'opening logo screen shows when the site opens');
    ok(await p.evaluate(() => /^url\("?data:image\/webp/.test(getComputedStyle(document.querySelector('#splash .sp-img')).backgroundImage)), 'the logo is inside the page, so nothing waits for a download');
    const at = ms => p.evaluate(ms => { for (const x of document.getAnimations()) { x.pause(); x.currentTime = ms; } }, ms);
    await at(0); const first = await p.screenshot({ path: OUT + '/0-opening-first-frame.png', clip: { x: 95, y: 300, width: 200, height: 160 } });
    ok(first.length > 9000, 'the very first frame already shows the logo (not a plain dark screen)');
    await at(420); await p.screenshot({ path: OUT + '/1-opening-zoom.png' });
    await at(1150); await p.screenshot({ path: OUT + '/2-opening-flash.png' });
    await p.evaluate(() => { for (const x of document.getAnimations()) x.play(); });
    await p.waitForSelector('#splash', { state: 'detached', timeout: 4000 });
    ok(true, 'opening screen goes away by itself and the site shows');
    await p.waitForSelector('#tabs:not([hidden])');
    await p.click('#sport-drawer summary'); await p.waitForSelector('#sport-directory .sn-tv');
    await p.screenshot({ path: OUT + '/3-menu-live-tv-channels.png' });
    await p.click('#sport-directory .sn-tv');
    await p.waitForSelector('.tvch'); await p.screenshot({ path: OUT + '/4-channels.png' });
    const names = await p.$$eval('.tvch b', x => x.map(e => e.textContent));
    ok(names.includes('Club Sports TV') && names.length === 4, 'channel page lists the test channels and the licensed channel');
    ok((await p.$$eval('.tvch-test', x => x.length)) >= 3, 'test channels carry a TEST badge');
    await p.click('.tvch[data-id="' + club.id + '"]');
    let f = await playing(p); ok(!!f, 'licensed channel plays in Live TV');
    await p.waitForTimeout(800); await p.screenshot({ path: OUT + '/5-channel-playing.png' });
    await p.click('.tvch[data-id="test-live"]');
    f = await playing(p); ok(!!f, 'test channel plays');
    ok(await f.evaluate(() => !document.querySelector('#tag').hidden && /TEST CHANNEL/.test(document.querySelector('#tag').textContent)), 'test channel shows the TEST CHANNEL tag');
    await p.waitForTimeout(500); await p.screenshot({ path: OUT + '/6-test-channel.png' });
    await p.evaluate(() => S.openSport('x:football:704501'));
    const matchTv=p.getByRole('switch',{name:'Live TV'});
    await matchTv.waitFor();ok(await matchTv.getAttribute('aria-checked')==='false','attached channel does not play on match opener');
    await matchTv.click();
    f = await playing(p); ok(!!f, 'football match Live TV plays its attached channel');
    ok(await f.evaluate(() => document.querySelector('#tag').hidden), 'the match shows no test tag');
    await p.waitForTimeout(500); await p.screenshot({ path: OUT + '/7-match-attached-channel.png' });

    // Phone, Day: opening screen in Day mode
    await phone.addInitScript(() => { try { localStorage.setItem('sb_match_theme', 'day'); } catch {} });
    p = await phone.newPage(); await p.goto(B + '/', { waitUntil: 'commit' });
    await p.waitForSelector('#splash'); await p.evaluate(() => { for (const x of document.getAnimations()) { x.pause(); x.currentTime = 1150; } }); await p.screenshot({ path: OUT + '/8-opening-day.png' });
    await p.evaluate(() => { for (const x of document.getAnimations()) x.play(); });
    ok(await p.evaluate(() => document.documentElement.dataset.matchTheme === 'day'), 'opening screen follows Day mode');

    // Computer, Super Admin: IP TV desk, link check, playlist import
    const pc = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    await route(pc);
    await pc.addInitScript(t => { try { localStorage.setItem('sb_tok', t); } catch {} }, s);
    const a = await pc.newPage(); await a.goto(B + '/');
    await a.waitForSelector('#splash', { state: 'detached', timeout: 5000 });
    await a.waitForSelector('.iptv-desk', { timeout: 15000 });
    await a.fill('#iptv-try', 'https://streams.example.org/check/index.m3u8');
    await a.click('text=▶ Play this link');
    ok(!!(await playing(a, '#iptv-preview iframe')), 'Super Admin can play any m3u8 link to check it');
    await a.waitForTimeout(500); await a.screenshot({ path: OUT + '/9-admin-link-check.png' });
    await a.click('#iptv-preview >> text=Close');
    await a.fill('#iptv-text', '#EXTM3U\n#EXTINF:-1 group-title="Sports",Town Sports\nhttps://streams.example.org/town/index.m3u8\n#EXTINF:-1,Star Sports 1 HD\nhttps://x.example.org/star/index.m3u8\n');
    await a.check('#iptv-import-authorized'); await a.click('text=Import channels');
    await a.waitForSelector('.iptv-result');
    const res = await a.textContent('.iptv-result');
    ok(/1 added/.test(res) && /paid channel/.test(res), 'import adds the free channel and leaves the paid one out with the reason');
    await (await a.$('.iptv-desk h3:nth-of-type(3)')).scrollIntoViewIfNeeded();
    await a.screenshot({ path: OUT + '/10-admin-import.png' });
    ok(/Club Sports TV/.test(await a.textContent('.iptv-desk')), 'attached channel is listed with its match');

    // Super Admin: one tap makes a saved channel the default for every live match with no channel of its own
    ok((await a.$$eval('.iptv-default', x => x.length)) === 2, 'each licensed channel has a "Default for all live matches" button; test channels have none');
    await a.click('.iptv-default[data-id="' + club.id + '"]');
    await a.waitForSelector('.iptv-default.on[data-id="' + club.id + '"]');
    ok(/Club Sports TV<\/b> plays in every live match/.test(await a.innerHTML('#iptv-default-note')), 'the desk says which channel is the default');
    await (await a.$('.iptv-default.on')).scrollIntoViewIfNeeded();
    await a.screenshot({ path: OUT + '/11-admin-default-channel.png' });
    await call('/api/admin/iptv/link', s, { mid: 'x:football:704501', channel: '' });
    p = await phone.newPage(); await p.goto(B + '/'); await p.waitForSelector('#tabs:not([hidden])', { timeout: 8000 });
    await p.evaluate(() => S.openSport('x:football:704501'));
    const tv2 = p.getByRole('switch', { name: 'Live TV' }); await tv2.waitFor(); await tv2.click();
    f = await playing(p); ok(!!f, 'a live match with no channel of its own plays the default channel');
    ok((await call('/api/watch-options?id=x%3Afootball%3A704501', u)).play[0].name === 'Club Sports TV', 'the default channel is the one playing');
    await p.waitForTimeout(500); await p.screenshot({ path: OUT + '/12-live-match-default-channel.png' });
    await a.click('.iptv-default.on'); await a.waitForSelector('.iptv-default.on', { state: 'detached' });
    // the picker in step 5 sets it too
    await a.selectOption('#iptv-default', club.id); await a.click('#iptv-default-set');
    await a.waitForSelector('.iptv-default.on[data-id="' + club.id + '"]');
    ok(/Now: <b>Club Sports TV<\/b>/.test(await a.innerHTML('#iptv-default-note')), 'step 5 picker sets the default');
    await (await a.$('#iptv-default-note')).scrollIntoViewIfNeeded(); await a.screenshot({ path: OUT + '/13-admin-default-picker.png' });
    await a.click('text=Turn off default'); await a.waitForSelector('.iptv-default.on', { state: 'detached' });
    ok((await call('/api/watch-options?id=x%3Afootball%3A704501', u)).play[0]?.name !== 'Club Sports TV', 'turning the default off takes it off live matches');
    // Smart pick: a saved channel with a team name plays in that live match by itself
    await call('/api/admin/iptv/channel', s, { name: 'Arsenal Club TV', url: 'https://streams.example.org/ars/index.m3u8', authorized: true });
    p = await phone.newPage(); await p.goto(B + '/'); await p.waitForSelector('#tabs:not([hidden])', { timeout: 8000 });
    await p.evaluate(() => S.openSport('x:football:704501'));
    const tv3 = p.getByRole('switch', { name: 'Live TV' }); await tv3.waitFor(); await tv3.click();
    f = await playing(p); ok(!!f, 'the team channel plays by itself in the live match');
    ok(/Arsenal Club TV/.test(await f.evaluate(() => document.body.textContent)) && (await call('/api/watch-options?id=x%3Afootball%3A704501', u)).play[0].auto === 'match', 'the player shows the team channel, picked by the team name');
    await p.waitForTimeout(500); await p.screenshot({ path: OUT + '/15-live-match-team-channel.png' });

    // Big playlist: 320 free channels plus a paid one and a bad link; 300 come in, the rest are listed by reason
    const lines = ['#EXTM3U'];
    for (let i = 0; i < 320; i++) lines.push('#EXTINF:-1 group-title="Sports",Free Channel ' + i, 'https://streams.example.org/free' + i + '/index.m3u8');
    lines.push('#EXTINF:-1,Sony Ten 1 HD', 'https://x.example.org/ten/index.m3u8', '#EXTINF:-1,Old Box', 'http://x.example.org/old.m3u8');
    await a.fill('#iptv-text', lines.join('\n')); await a.check('#iptv-import-authorized'); await a.click('text=Import channels');
    await a.waitForFunction(() => /300 added/.test(document.querySelector('.iptv-result')?.textContent || ''));
    const big = await a.textContent('.iptv-result');
    ok(/300 added/.test(big) && /22 skipped/.test(big), 'a big playlist brings in 300 channels at once');
    ok(/20\s*more than 300 channels/.test(big) && /1\s*paid channel/.test(big) && /1\s*not an https/.test(big), 'skipped channels are grouped by reason with a count');
    ok(/add it by hand in step 2/.test(big), 'the result says a licensed paid channel can be added by hand');
    await a.click('.iptv-skipped summary:has-text("paid channel")');
    await (await a.$('.iptv-result')).scrollIntoViewIfNeeded();
    await a.screenshot({ path: OUT + '/14-admin-import-300.png' });
    console.log('pictures in', OUT);
  } finally { await browser?.close(); srv.kill(); fake.close(); }
})().catch(e => { console.error(e); process.exit(1); });
