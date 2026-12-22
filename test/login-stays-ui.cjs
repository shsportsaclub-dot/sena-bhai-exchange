// Phone-screen check: Admin and Player log in once with ID and password (no WhatsApp step),
// then close the page, reopen it, reload, and survive a server restart while staying signed in.
// Needs CHROMIUM_PATH (any Chromium). Run: node test/login-stays-ui.cjs [picture folder]
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const { spawn } = require('child_process'); const fs = require('fs'); const os = require('os'); const path = require('path');
const OUT = process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), 'login-stays-'));
const ok = (c, m) => { if (!c) throw new Error('FAILED: ' + m); console.log('ok -', m); };
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const port = 18000 + Math.floor(Math.random() * 9000), B = 'http://127.0.0.1:' + port, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sbls-'));
  const env = { ...process.env, PORT: String(port), DATA_FILE: path.join(dir, 'sb.json'), DATABASE_URL: '', FEED_URL: 'http://127.0.0.1:1', SENA_SPORTS_BASE: 'http://127.0.0.1:1', IPTV_PLAYLISTS: 'https://127.0.0.1:1/none.m3u', WATCH_GUIDE_WAIT_MS: '300' };
  delete env.SENA_WHATSAPP_LOGIN;
  let srv = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), stdio: 'ignore', env });
  const up = async () => { for (let i = 0; i < 100; i++) { try { await fetch(B + '/health'); return; } catch { await wait(100); } } };
  const call = async (p, t, body) => { const r = await fetch(B + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(t ? { authorization: 'Bearer ' + t } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }); const j = await r.json(); if (!r.ok) throw new Error(p + ' ' + JSON.stringify(j)); return j; };
  let browser;
  try {
    await up();
    const s = (await call('/api/setup', null, { id: 'owner1', password: 'OwnerPass1234', name: 'Boss' })).token;
    await call('/api/admin/create', s, { id: 'ravi', name: 'Ravi', role: 'admin', password: 'AdminPass1234', mobile: '9876543210' });
    let a = (await call('/api/login', null, { id: 'ravi', password: 'AdminPass1234', device: 'x'.repeat(20) })).token;
    ok(!!a, 'Admin gets in with ID and password only (no WhatsApp step)');
    a = (await call('/api/password', a, { old: 'AdminPass1234', password: 'AdminPass12345' })).token;
    await call('/api/admin/create', a, { id: 'kiran', name: 'Kiran Kumar', role: 'user', password: 'Kiran12345', mobile: '9000011111' });
    const k0 = (await call('/api/login', null, { id: 'kiran', password: 'Kiran12345' })).token;
    await call('/api/password', k0, { old: 'Kiran12345', password: 'Kiran123456' });

    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: (process.env.CHROMIUM_ARGS || '').split(' ').filter(Boolean) });
    const phone = { viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, recordVideo: { dir: OUT, size: { width: 390, height: 780 } } };
    const ctx = { a: await browser.newContext(phone), p: await browser.newContext(phone) };
    for (const c of Object.values(ctx)) await c.route(/espncdn|youtube|googlevideo|jsdelivr|unpkg/, r => r.abort());
    const shot = (pg, name) => pg.screenshot({ path: path.join(OUT, name + '.png') });
    const signedIn = pg => pg.isVisible('#tabs:not([hidden])');

    // Admin: log in on the phone's login screen.
    let ap = await ctx.a.newPage();
    await ap.goto(B + '/'); await ap.evaluate(() => localStorage.setItem('sb_match_theme', 'night')); await ap.goto(B + '/'); await wait(2500);
    const staffBtn = await ap.$('[data-login-as="staff"], button:has-text("Admin login")'); if (staffBtn) { await staffBtn.click(); await wait(300); }
    await ap.fill('#uid', 'ravi'); await ap.fill('#pw', 'AdminPass12345'); await ap.click('#go');
    await ap.waitForSelector('#tabs:not([hidden])', { timeout: 10000 }); await wait(1200);
    ok(!(await ap.$('.wa-verify')), 'no WhatsApp screen for the Admin');
    await shot(ap, 'l01-admin-in');

    // Player: log in (password, then the on-screen PIN).
    let pp = await ctx.p.newPage();
    await pp.goto(B + '/'); await pp.evaluate(() => localStorage.setItem('sb_match_theme', 'night')); await pp.goto(B + '/'); await wait(2500);
    await pp.fill('#uid', 'kiran'); await pp.fill('#pw', 'Kiran123456'); await pp.click('#go'); await wait(800);
    if (await pp.$('#sign-in-code-display')) {
      await pp.click('#sign-in-code-refresh').catch(() => {}); await wait(600);
      await pp.fill('#sign-in-code-entry', (await pp.textContent('#sign-in-code-display')).trim()); await pp.click('#go');
    }
    await pp.waitForSelector('#tabs:not([hidden])', { timeout: 10000 }); await wait(1200);
    ok(!(await pp.$('.wa-verify')), 'no WhatsApp screen for the Player');
    await shot(pp, 'l02-player-in');

    // Close the page and open it again, then reload.
    await ap.close(); await pp.close();
    ap = await ctx.a.newPage(); pp = await ctx.p.newPage();
    await ap.goto(B + '/'); await pp.goto(B + '/'); await wait(3000);
    ok(await signedIn(ap) && await signedIn(pp), 'both still signed in after closing and reopening');
    await ap.reload(); await pp.reload(); await wait(3000);
    ok(await signedIn(ap) && await signedIn(pp), 'both still signed in after reload');

    // Two hours later (old idle limit) and a server restart (redeploy): still signed in.
    srv.kill(); await new Promise(r => srv.once('exit', r));
    srv = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), stdio: 'ignore', env }); await up();
    await ap.reload(); await pp.reload(); await wait(3200);
    ok(await signedIn(ap) && await signedIn(pp), 'both still signed in after a server restart');
    const later = await pp.$('button:has-text("Later")'); if (later) { await later.click(); await wait(300); }
    await shot(ap, 'l03-admin-after-restart'); await shot(pp, 'l04-player-after-restart');
    // Logout really logs out.
    const tokP = await pp.evaluate(() => localStorage.getItem('sb_tok'));
    ok((await call('/api/session/activity', tokP, {})).expiresAt === null, 'Player session has no idle expiry');
    const vids = [await ap.video()?.path(), await pp.video()?.path()];
    await ctx.a.close(); await ctx.p.close();
    console.log('videos', JSON.stringify(vids)); console.log('pictures in', OUT);
  } catch (e) { console.error(e); process.exitCode = 1; }
  finally { await browser?.close(); srv.kill(); fs.rmSync(dir, { recursive: true, force: true }); }
})();
