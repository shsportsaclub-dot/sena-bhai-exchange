// Browser check of automatic WhatsApp login approval (Cloud API webhook), on phone-size screens.
// Needs CHROMIUM_PATH (any Chromium). Run: node test/wa-cloud-ui.cjs [picture folder]
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const { spawn } = require('child_process'); const fs = require('fs'); const os = require('os'); const path = require('path'); const crypto = require('crypto');
const OUT = process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), 'wa-cloud-shots-'));
const ok = (c, m) => { if (!c) throw new Error('FAILED: ' + m); console.log('ok -', m); };
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const port = 18000 + Math.floor(Math.random() * 9000), B = 'http://127.0.0.1:' + port, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sbwac-'));
  const env = { ...process.env, SENA_WHATSAPP_LOGIN: '1', PORT: String(port), DATA_FILE: path.join(dir, 'sb.json'), DATABASE_URL: '', FEED_URL: 'http://127.0.0.1:1', SENA_SPORTS_BASE: 'http://127.0.0.1:1', IPTV_PLAYLISTS: 'https://127.0.0.1:1/none.m3u', WATCH_GUIDE_WAIT_MS: '300' };
  const srv = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), stdio: 'ignore', env });
  const call = async (p, t, body) => { const r = await fetch(B + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(t ? { authorization: 'Bearer ' + t } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }); const j = await r.json(); if (!r.ok) throw new Error(p + ' ' + JSON.stringify(j)); return j; };
  const SECRET = crypto.randomBytes(16).toString('hex'), PNID = '109876543210987';
  const hook = async (from, body) => { const raw = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: 'waba', changes: [{ field: 'messages', value: { messaging_product: 'whatsapp', metadata: { display_phone_number: '919000099999', phone_number_id: PNID }, messages: [{ from, id: 'wamid.' + crypto.randomUUID(), timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body } }] } }] }] });
    const r = await fetch(B + '/api/whatsapp/webhook', { method: 'POST', headers: { 'content-type': 'application/json', 'x-hub-signature-256': 'sha256=' + crypto.createHmac('sha256', SECRET).update(raw).digest('hex') }, body: raw }); return r.status; };
  let browser;
  try {
    for (let i = 0; i < 100; i++) { try { await fetch(B + '/health'); break; } catch { await wait(100); } }
    const s = (await call('/api/setup', null, { id: 'owner1', password: 'OwnerPass1234', name: 'Boss' })).token;
    await call('/api/admin/my-whatsapp', s, { mobile: '9111122222' });
    await call('/api/admin/create', s, { id: 'ravi', name: 'Ravi', role: 'admin', password: 'AdminPass1234', mobile: '9876543210' });

    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: (process.env.CHROMIUM_ARGS || '').split(' ').filter(Boolean) });
    const phone = { viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, recordVideo: { dir: OUT, size: { width: 390, height: 780 } } };
    const ctx = { s: await browser.newContext(phone), p: await browser.newContext(phone) };
    for (const c of Object.values(ctx)) await c.route(/espncdn|youtube|googlevideo|jsdelivr|unpkg/, r => r.abort());
    const sp = await ctx.s.newPage(), pp = await ctx.p.newPage();
    const shot = (pg, name) => pg.screenshot({ path: path.join(OUT, name + '.png') });

    // 1. Super Admin opens the settings and fills the three Meta details.
    await sp.goto(B + '/'); await sp.evaluate(t => { localStorage.setItem('sb_tok', t); localStorage.setItem('sb_match_theme', 'night'); }, s);
    await sp.goto(B + '/'); await wait(2500);
    await sp.click('#tabs button:has-text("Super Admin")');
    await sp.waitForSelector('#wa-cloud'); await sp.evaluate(() => document.querySelector('#wa-cloud').scrollIntoView({ block: 'start' })); await wait(500);
    const token = await sp.inputValue('#wc-token'), url = await sp.inputValue('#wc-url');
    ok(/^sena-/.test(token) && /\/api\/whatsapp\/webhook$/.test(url), 'Callback URL and Verify token are ready to copy');
    await shot(sp, 'c01-superadmin-settings-empty');
    await sp.fill('#wc-number', '9000099999'); await sp.fill('#wc-pnid', PNID); await sp.fill('#wc-secret', SECRET);
    await sp.click('#wa-cloud button:has-text("Save")'); await wait(1200);
    // Meta's "Verify and save" check.
    const hs = await fetch(B + '/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=' + encodeURIComponent(token) + '&hub.challenge=1158201444');
    ok(hs.status === 200 && (await hs.text()) === '1158201444', 'Meta subscription check passes');
    await sp.reload(); await wait(2500); await sp.click('#tabs button:has-text("Super Admin")');
    await sp.waitForSelector('#wa-cloud'); await sp.evaluate(() => { const d = document.querySelector('#wa-cloud'); d.open = true; d.scrollIntoView({ block: 'start' }); }); await wait(500);
    const st = await sp.textContent('#wa-cloud');
    ok(/On/.test(await sp.textContent('#wa-cloud summary')) && /saved ✓/.test(st) && /done ✓/.test(st), 'automatic approval is on, secret saved, Meta check done');
    ok(!(await sp.content()).includes(SECRET), 'App Secret never shown back on the page');
    await sp.evaluate(() => document.querySelector('#wa-cloud .wc-status').scrollIntoView({ block: 'end' })); await wait(300);
    await shot(sp, 'c02-superadmin-settings-on');

    // 2. Admin Ravi logs in on a new phone: code goes to the Sena Bhai business number, page opens by itself.
    await pp.goto(B + '/'); await pp.evaluate(() => localStorage.setItem('sb_match_theme', 'night')); await pp.goto(B + '/'); await wait(2500);
    await pp.fill('#uid', 'ravi'); await pp.fill('#pw', 'AdminPass1234'); await pp.click('#go');
    await pp.waitForSelector('.wa-verify .wa-code'); await wait(600);
    const code = (await pp.textContent('.wa-code')).replace(/\D/g, '');
    const send = new URL(await pp.getAttribute('.wa-send-code', 'href'));
    ok(send.pathname === '/919000099999' && send.searchParams.get('text').includes(code), 'Send code on WhatsApp opens the Sena Bhai business number with the code');
    ok(/approves it by itself/.test(await pp.textContent('.wa-verify')) && await pp.isVisible('.wa-alt a'), 'screen says it is automatic, with the Super Admin as fallback');
    ok(!(await pp.$('#tabs:not([hidden])')), 'no page before the check');
    await shot(pp, 'c03-admin-auto-check');
    // The WhatsApp message arrives at Meta, which calls the webhook.
    ok(await hook('919876543210', 'Sena Bhai login code: ' + code + '\nLogin ID: ravi\nPlease approve my login.') === 200, 'webhook accepted the signed message');
    await pp.waitForSelector('#tabs:not([hidden])', { timeout: 10000 }); await wait(1800);
    const later = await pp.$('button:has-text("Later")'); if (later) { await later.click(); await wait(400); }
    ok(await pp.isVisible('#tabs'), 'Admin page opened by itself, no one typed the code');
    await shot(pp, 'c04-admin-in-automatically');

    // 3. Super Admin sees the count.
    await wait(6500); await sp.evaluate(() => { const d = document.querySelector('#wa-cloud'); if (d) { d.open = true; d.querySelector('.wc-status').scrollIntoView({ block: 'end' }); } }); await wait(400);
    ok(/approved automatically: 1/.test(await sp.textContent('#wa-cloud')), 'Super Admin sees 1 login approved automatically');
    await shot(sp, 'c05-superadmin-count');
    await sp.click('#mc-theme').catch(() => {}); await wait(500); await sp.evaluate(() => document.querySelector('#wa-cloud summary').scrollIntoView({ block: 'start' })); await wait(300); await shot(sp, 'c06-superadmin-day');
    const vids = [await sp.video()?.path(), await pp.video()?.path()];
    await ctx.s.close(); await ctx.p.close();
    console.log('videos', JSON.stringify(vids));
    console.log('pictures in', OUT);
  } catch (e) { console.error(e); process.exitCode = 1; }
  finally { await browser?.close(); srv.kill(); fs.rmSync(dir, { recursive: true, force: true }); }
})();
