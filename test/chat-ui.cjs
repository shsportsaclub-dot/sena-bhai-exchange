// Browser check of the Chat, WhatsApp Welcome, Helpline cycle and the permanent Admin sign-in, on phone-size screens.
// Needs CHROMIUM_PATH (any Chromium). Run: node test/chat-ui.cjs [picture folder]
// Three phones side by side: Player, Admin and Super Admin. Each records a video into the picture folder.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const { spawn } = require('child_process'); const fs = require('fs'); const os = require('os'); const path = require('path');
const OUT = process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), 'chat-shots-'));
let failShot = async () => {};
const ok = (c, m) => { if (!c) throw new Error('FAILED: ' + m); console.log('ok -', m); };
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const port = 18000 + Math.floor(Math.random() * 9000), B = 'http://127.0.0.1:' + port, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sbchat-'));
  const env = { ...process.env, SENA_WHATSAPP_LOGIN: "0", PORT: String(port), DATA_FILE: path.join(dir, 'sb.json'), DATABASE_URL: '', FEED_URL: 'http://127.0.0.1:1', SENA_SPORTS_BASE: 'http://127.0.0.1:1', IPTV_PLAYLISTS: 'https://127.0.0.1:1/none.m3u', WATCH_GUIDE_WAIT_MS: '300' };
  let srv = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), stdio: 'ignore', env });
  const up = async () => { for (let i = 0; i < 100; i++) { try { await fetch(B + '/health'); return; } catch { await wait(100); } } throw new Error('server did not start'); };
  const call = async (p, t, body) => { const r = await fetch(B + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(t ? { authorization: 'Bearer ' + t } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }); const j = await r.json(); if (!r.ok) throw new Error(p + ' ' + JSON.stringify(j)); return j; };
  let browser;
  try {
    await up();
    const s = (await call('/api/setup', null, { id: 'owner1', password: 'OwnerPass123', name: 'Boss' })).token;
    await call('/api/admin/create', s, { id: 'ravi', name: 'Ravi', role: 'admin', password: 'AdminPass123', mobile: '9876543210' });
    const a = (await call('/api/login', null, { id: 'ravi', password: 'AdminPass123' })).token;
    await call('/api/password', a, { old: 'AdminPass123', password: 'AdminPass1234' });
    const a2 = (await call('/api/login', null, { id: 'ravi', password: 'AdminPass1234' })).token;
    await call('/api/password', s, { old: 'OwnerPass123', password: 'OwnerPass1234' });
    const s2 = (await call('/api/login', null, { id: 'owner1', password: 'OwnerPass1234' })).token;
    for (const [id, name] of [['sita', 'Sita'], ['mahesh', 'Mahesh']]) await call('/api/admin/create', a2, { id, name, role: 'user', password: 'Player123', mobile: id === 'sita' ? '9000300027' : '9000400027' });

    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: (process.env.CHROMIUM_ARGS || '').split(' ').filter(Boolean) });
    const phone = { viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, recordVideo: { dir: OUT, size: { width: 390, height: 780 } } };
    const ctx = { p: await browser.newContext(phone), a: await browser.newContext(phone), s: await browser.newContext(phone) };
    for (const c of Object.values(ctx)) await c.route(/espncdn|youtube|googlevideo|jsdelivr|unpkg/, r => r.abort());
    const page = { p: await ctx.p.newPage(), a: await ctx.a.newPage(), s: await ctx.s.newPage() };
    for (const pg of Object.values(page)) pg.on('dialog', d => d.accept(d.type() === 'prompt' ? (pg._answer || '') : undefined));
    failShot = async () => { for (const [n, pg] of Object.entries(page)) await pg.screenshot({ path: path.join(OUT, 'fail-' + n + '.png') }).catch(() => {}); };
    const signIn = async (pg, token, theme = 'night') => { await pg.goto(B + '/'); await pg.evaluate(([t, th]) => { localStorage.setItem('sb_tok', t); localStorage.setItem('sb_match_theme', th); }, [token, theme]); await pg.goto(B + '/'); await wait(2800); };
    const shot = (pg, name) => pg.screenshot({ path: path.join(OUT, name + '.png') });
    const tab = (pg, label) => pg.click(`#tabs button:has-text("${label}")`);

    // 1. Admin creates a user with their WhatsApp number: WhatsApp Welcome (no password) + Copy Password.
    await signIn(page.a, a2); await signIn(page.s, s2, 'day');
    await page.a.fill('#cn', 'Kiran Kumar'); await page.a.fill('#ci', 'kiran'); await page.a.fill('#mobile-number', '9000011111'); await page.a.fill('#cp', 'Player123');
    await page.a.click('button:has-text("Create User")');
    await page.a.waitForSelector('#credential-result');
    const welcome = await page.a.getAttribute('#credential-result a:has-text("WhatsApp Welcome")', 'href');
    const wurl = new URL(welcome), text = wurl.searchParams.get('text');
    ok(wurl.origin + wurl.pathname === 'https://wa.me/919000011111', 'WhatsApp Welcome opens the new user’s number');
    ok(/Kiran Kumar/.test(text) && /Login ID: kiran/.test(text) && /Thank you/.test(text) && /sena-bhai-exchange\.onrender\.com/.test(text), 'Welcome has name, Login ID, link and thanks');
    ok(!/Player123/.test(welcome), 'Welcome never carries the password');
    ok(await page.a.isVisible('button:has-text("Copy Password")'), 'Copy Password sends the password separately');
    await page.a.$eval('#credential-result', e => e.scrollIntoView({ block: 'start' })); await wait(300);
    await shot(page.a, '01-admin-whatsapp-welcome');

    // 2. Player signs in: the chat with Ravi is already there, with the Helpline button.
    const k = (await call('/api/login', null, { id: 'kiran', password: 'Player123' })).token;
    await call('/api/password', k, { old: 'Player123', password: 'Kiran12345' });
    const k2 = (await call('/api/login', null, { id: 'kiran', password: 'Kiran12345' })).token;
    await signIn(page.p, k2);
    await tab(page.p, 'Chat'); await page.p.waitForSelector('.wa-chip:has-text("Chat ready")', { timeout: 4000 }); await wait(400);
    ok(/Chat ready with Ravi/.test(await page.p.textContent('#wa-msgs')), 'chat is ready the moment the account exists');
    const help = await page.p.getAttribute('.wa-helpline', 'href');
    ok(new URL(help).pathname === '/919876543210', 'Helpline opens the creating Admin’s number');
    await shot(page.p, '02-player-chat-ready');

    // 3. Both ways: Player writes, Admin sees unread, opens, replies; ticks turn blue.
    await page.p.fill('#wa-input', 'Hi Ravi anna, please add 1000 points to my ID'); await page.p.click('.wa-send');
    await page.p.waitForSelector('.wa-msg.out'); await wait(600);
    await tab(page.a, 'Chats'); await page.a.waitForSelector('.wa-row'); await wait(3000);
    ok(/1/.test(await page.a.textContent('#tabs')), 'Admin tab shows the unread badge');
    await shot(page.a, '03-admin-chat-list');
    await page.a.click('[data-chat-room="ravi~kiran"]'); await page.a.waitForSelector('#wa-room .wa-msg.in'); await wait(3500);
    ok(await page.p.$('.wa-msg.out .wa-tick.seen'), 'Player sees blue ticks after the Admin opened the chat');
    // The open room refreshes in the background; the message box must stay the same element (keyboard stays open).
    await page.a.focus('#wa-input'); await page.a.type('#wa-input', 'Do'); await page.a.evaluate(() => { document.getElementById('wa-input').dataset.keep = '1'; });
    await wait(11000);
    ok(await page.a.evaluate(() => document.getElementById('wa-input')?.dataset.keep === '1' && document.activeElement?.id === 'wa-input'), 'message box and keyboard focus survive the background refresh');
    await page.a.fill('#wa-input', 'Done 👍 1000 points added. All the best!'); await page.a.click('.wa-send'); await wait(3500);
    ok(/1000 points added/.test(await page.p.textContent('#wa-msgs')), 'Player receives the Admin’s reply');
    await page.p.fill('#wa-input', 'Thank you anna 🙏'); await page.p.click('.wa-send'); await wait(3500);
    await shot(page.p, '04-player-chat-night'); await shot(page.a, '05-admin-chat-night');
    await page.a.click('#mc-theme'); await page.p.click('#mc-theme'); await wait(700);
    await shot(page.p, '06-player-chat-day'); await shot(page.a, '07-admin-chat-day');

    // 4. Helpline cycle: WhatsApp unavailable → paused, no old Helpline → Admin asks new number → Super Admin approves → new Helpline.
    await page.s.reload(); await wait(2500);
    await page.s.click('[data-helpline-review="ravi"]:has-text("WhatsApp unavailable")'); await wait(1500);
    await shot(page.s, '08-super-marked-unavailable');
    await wait(3500);
    ok(!(await page.p.$('.wa-helpline')) && /not available/.test(await page.p.textContent('#wa-room')), 'old Helpline hidden while paused');
    await shot(page.p, '09-player-helpline-paused');
    await page.a.reload(); await wait(2800);
    await page.a.fill('#recovery-whatsapp', '9123456780'); await page.a.click('button:has-text("Send request to Super Admin")'); await wait(1200);
    await shot(page.a, '10-admin-requests-new-number');
    page.s._answer = '+919123456780';
    await page.s.reload(); await wait(2500);
    await page.s.click('[data-helpline-review="ravi"]:has-text("Enter number")'); await wait(1800);
    await shot(page.s, '11-super-reactivated');
    await page.p.reload(); await wait(2800); await tab(page.p, 'Chat'); await page.p.waitForSelector('#wa-room'); await wait(1200);
    const help2 = await page.p.getAttribute('.wa-helpline', 'href');
    ok(new URL(help2).pathname === '/919123456780', 'Helpline now opens the new number');
    ok(/Helpline WhatsApp number updated/.test(await page.p.textContent('#wa-msgs')), 'Player sees the number change in the chat');
    await shot(page.p, '12-player-new-helpline');

    // 5. Rules page carries the policy.
    await tab(page.p, 'Rules'); await wait(600);
    ok(/WhatsApp welcome and helpline/i.test(await page.p.textContent('#view')) && /Chat inside Sena Bhai/.test(await page.p.textContent('#view')), 'policy is on the Rules page');
    await page.p.$eval('#whatsapp-rules', e => e.scrollIntoView({ block: 'start' })); await wait(300);
    await shot(page.p, '13-rules-policy');

    // 6. Permanent Admin sign-in: still signed in after a server restart (redeploy) and reopening the page.
    srv.kill(); await new Promise(r => srv.once('exit', r));
    srv = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), stdio: 'ignore', env }); await up();
    await page.a.reload(); await wait(3000);
    ok(await page.a.isVisible('#tabs button:has-text("Chats")'), 'Admin still signed in after restart');
    await tab(page.a, 'Chats'); await wait(1500);
    await shot(page.a, '14-admin-still-signed-in');
    const idle = await call('/api/session/activity', a2, {});
    ok(idle.expiresAt === null, 'Admin session has no idle expiry');

    const videos = {};
    for (const [k1, pg] of Object.entries(page)) { videos[k1] = await pg.video().path(); }
    await Promise.all(Object.values(ctx).map(c => c.close()));
    fs.writeFileSync(path.join(OUT, 'videos.json'), JSON.stringify(videos));
    console.log('pictures in', OUT);
  } catch (e) { await failShot(); throw e; } finally { await browser?.close(); srv.kill(); }
})().catch(e => { console.error(e); process.exit(1); });
