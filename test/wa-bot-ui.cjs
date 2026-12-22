// Browser check of the WhatsApp login check and the chat auto-reply bot, on phone-size screens.
// Needs CHROMIUM_PATH (any Chromium). Run: node test/wa-bot-ui.cjs [picture folder]
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const { spawn } = require('child_process'); const fs = require('fs'); const os = require('os'); const path = require('path');
const OUT = process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), 'wa-bot-shots-'));
const ok = (c, m) => { if (!c) throw new Error('FAILED: ' + m); console.log('ok -', m); };
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const port = 18000 + Math.floor(Math.random() * 9000), B = 'http://127.0.0.1:' + port, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sbwa-'));
  const env = { ...process.env, SENA_WHATSAPP_LOGIN: '1', PORT: String(port), DATA_FILE: path.join(dir, 'sb.json'), DATABASE_URL: '', FEED_URL: 'http://127.0.0.1:1', SENA_SPORTS_BASE: 'http://127.0.0.1:1', IPTV_PLAYLISTS: 'https://127.0.0.1:1/none.m3u', WATCH_GUIDE_WAIT_MS: '300' };
  const srv = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), stdio: 'ignore', env });
  const call = async (p, t, body) => { const r = await fetch(B + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(t ? { authorization: 'Bearer ' + t } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }); const j = await r.json(); if (!r.ok) throw new Error(p + ' ' + JSON.stringify(j)); return j; };
  let browser, page = {};
  try {
    for (let i = 0; i < 100; i++) { try { await fetch(B + '/health'); break; } catch { await wait(100); } }
    const s = (await call('/api/setup', null, { id: 'owner1', password: 'OwnerPass1234', name: 'Boss' })).token;
    await call('/api/admin/my-whatsapp', s, { mobile: '9111122222' });
    await call('/api/admin/create', s, { id: 'ravi', name: 'Ravi', role: 'admin', password: 'AdminPass1234', mobile: '9876543210' });
    // Admin's own phone: checked once through the Super Admin.
    const adev = 'ravi-phone-aaaaaaaaaaaa';
    const q = await call('/api/login', null, { id: 'ravi', password: 'AdminPass1234', device: adev });
    const rq = (await call('/api/admin/whatsapp-logins', s)).requests[0];
    await call('/api/admin/whatsapp-login', s, { id: rq.id, action: 'approve', code: q.code });
    let a = (await call('/api/whatsapp-check', null, { ticket: q.ticket, device: adev })).token;
    a = (await call('/api/password', a, { old: 'AdminPass1234', password: 'AdminPass12345' })).token;
    await call('/api/admin/create', a, { id: 'kiran', name: 'Kiran Kumar', role: 'user', password: 'Kiran12345', mobile: '9000011111' });
    // Kiran has changed the temporary password before (so no reminder banner in the pictures).
    await call('/api/admin/create', a, { id: 'sita', name: 'Sita', role: 'user', password: 'Sita123456', mobile: '9000022222' });

    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: (process.env.CHROMIUM_ARGS || '').split(' ').filter(Boolean) });
    const phone = { viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, recordVideo: { dir: OUT, size: { width: 390, height: 780 } } };
    const ctx = { p: await browser.newContext(phone), a: await browser.newContext(phone) };
    for (const c of Object.values(ctx)) await c.route(/espncdn|youtube|googlevideo|jsdelivr|unpkg/, r => r.abort());
    page = { p: await ctx.p.newPage(), a: await ctx.a.newPage() };
    const shot = (pg, name) => pg.screenshot({ path: path.join(OUT, name + '.png') });
    const tab = (pg, label) => pg.click(`#tabs button:has-text("${label}")`);

    // Admin phone is already verified: stays signed in.
    await page.a.goto(B + '/'); await page.a.evaluate(([t, d]) => { localStorage.setItem('sb_tok', t); localStorage.setItem('sb_dev', d); localStorage.setItem('sb_match_theme', 'night'); }, [a, adev]);
    await page.a.goto(B + '/'); await wait(2800);

    // 1. Player logs in on a new phone: password, on-screen PIN, then the WhatsApp check. No page opens before it.
    await page.p.goto(B + '/'); await page.p.evaluate(() => localStorage.setItem('sb_match_theme', 'night')); await page.p.goto(B + '/'); await wait(2700);
    await page.p.fill('#uid', 'kiran'); await page.p.fill('#pw', 'Kiran12345'); await page.p.click('#go'); await wait(800);
    await page.p.click('#sign-in-code-refresh'); await wait(800);
    const pin = (await page.p.textContent('#sign-in-code-display')).trim();
    await page.p.fill('#sign-in-code-entry', pin); await page.p.click('#go');
    await page.p.waitForSelector('.wa-verify .wa-code'); await wait(600);
    const code = (await page.p.textContent('.wa-code')).replace(/\D/g, '');
    const send = new URL(await page.p.getAttribute('.wa-send-code', 'href'));
    ok(send.pathname === '/919876543210' && send.searchParams.get('text').includes(code), 'Send code on WhatsApp opens the Admin’s number with the code');
    ok(!(await page.p.$('#tabs:not([hidden])')), 'no page or tab bar before the check');
    await shot(page.p, '01-player-whatsapp-check');

    // 2. Admin sees the request, types the code from WhatsApp and approves; the Player's page opens by itself.
    await page.a.reload(); await wait(2800);
    await page.a.waitForSelector('[data-wa-request]');
    await shot(page.a, '02-admin-login-request');
    await page.a.fill('[data-wa-request] input', code); await page.a.click('[data-wa-request] button:has-text("Approve")'); await wait(800);
    await page.p.waitForSelector('#tabs:not([hidden])', { timeout: 10000 }); await wait(1500);
    ok(await page.p.isVisible('#tabs button:has-text("Chat")'), 'Player enters after approval');
    const later = await page.p.$('button:has-text("Later")'); if (later) { await later.click(); await wait(400); }
    await shot(page.p, '03-player-in-after-approval');

    // 3. Chat bot: Telugu "Hi" → menu → Refills → points → request to the Admin.
    await tab(page.p, 'Chat'); await page.p.waitForSelector('.wa-chip:has-text("Chat ready")'); await wait(500);
    await page.p.fill('#wa-input', 'నమస్తే'); await page.p.click('.wa-send');
    await page.p.waitForSelector('.wa-msg.bot .wa-options button', { timeout: 8000 }); await wait(800);
    await shot(page.p, '04-bot-menu-telugu');
    await page.p.click('.wa-msg.bot .wa-options button:nth-child(2)'); await wait(2500);
    await page.p.fill('#wa-input', '1500'); await page.p.click('.wa-send'); await page.p.waitForSelector('.wa-request', { timeout: 8000 }); await wait(1000);
    ok(/1,500/.test(await page.p.textContent('#wa-msgs')), 'refill request for 1,500 points');
    await shot(page.p, '05-bot-refill-request');
    // Other languages.
    for (const t of ['mujhe password bhool gaya', 'मुझे पॉइंट्स चाहिए', 'naku login avvatledu enduku', 'எனக்கு பாயிண்ட் வேண்டும்']) { await page.p.fill('#wa-input', t); await page.p.click('.wa-send'); await wait(2600); }
    const txt = await page.p.textContent('#wa-msgs');
    ok(/Aapke Admin/.test(txt) && /सिर्फ़ आपके एडमिन/.test(txt) && /Mee Admin ichina/.test(txt) && /இலவச டெமோ/.test(txt), 'bot answers in Hindi, Telugu (English letters) and Tamil');
    await shot(page.p, '06-bot-many-languages');
    await page.p.click('#mc-theme'); await wait(500); await shot(page.p, '07-bot-day'); await page.p.click('#mc-theme');

    // 4. Admin sees the request card in Chats; bot editor in Telugu.
    await tab(page.a, 'Chats'); await page.a.waitForSelector('.wa-row'); await wait(800);
    await shot(page.a, '08-admin-chats-unread');
    await page.a.click('[data-chat-room="ravi~kiran"]'); await page.a.waitForSelector('.wa-request'); await wait(1200);
    await page.a.$eval('#wa-msgs', e => { const r = e.querySelector('.wa-request'); e.scrollTop = r.closest('.wa-msg').offsetTop - 120; }); await wait(300);
    await shot(page.a, '09-admin-sees-refill-request');
    await tab(page.a, 'Admin'); await wait(1500);
    await page.a.click('#bot-editor summary'); await page.a.selectOption('#bot-lang', 'te'); await wait(500);
    await page.a.$eval('#bot-editor', e => e.scrollIntoView({ block: 'start' })); await wait(300);
    await shot(page.a, '10-admin-bot-editor-telugu');

    // 5. No WhatsApp number: the Player stays on the notice.
    await call('/api/admin/account-mobile', a, { id: 'sita', mobile: '' });
    const ctx2 = await browser.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true });
    const p2 = await ctx2.newPage(); await p2.goto(B + '/'); await wait(2700);
    await p2.fill('#uid', 'sita'); await p2.fill('#pw', 'Sita123456'); await p2.click('#go'); await wait(700);
    await p2.click('#sign-in-code-refresh'); await wait(700);
    await p2.fill('#sign-in-code-entry', (await p2.textContent('#sign-in-code-display')).trim()); await p2.click('#go'); await wait(1200);
    ok(/WhatsApp number needed/.test(await p2.textContent('#view')), 'no number: no entry');
    await p2.screenshot({ path: path.join(OUT, '11-no-whatsapp-number.png') }); await ctx2.close();

    const videos = { p: await page.p.video().path(), a: await page.a.video().path() };
    await Promise.all(Object.values(ctx).map(c => c.close()));
    fs.writeFileSync(path.join(OUT, 'videos.json'), JSON.stringify(videos));
    console.log('pictures in', OUT);
  } catch (e) { for (const [n, pg] of Object.entries(page)) await pg.screenshot({ path: path.join(OUT, 'fail-' + n + '.png') }).catch(() => {}); throw e; }
  finally { await browser?.close(); srv.kill(); }
})().catch(e => { console.error(e); process.exit(1); });
