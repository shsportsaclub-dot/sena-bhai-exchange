// Automatic WhatsApp login approval through the Cloud API webhook, end to end against the real server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

test('a code sent to the business number logs the Admin in by itself; bad signatures are refused', async () => {
  const d = await mkdtemp(join(tmpdir(), 'sb-wac-'));
  const port = 15000 + Math.floor(Math.random() * 20000), base = 'http://127.0.0.1:' + port;
  const app = spawn(process.execPath, ['server.js'], { env: { ...process.env, SENA_WHATSAPP_LOGIN: '1', PORT: String(port), DATABASE_URL: '', DATA_FILE: join(d, 'state.json'), FEED_URL: 'http://127.0.0.1:1' }, stdio: 'ignore' });
  const call = async (path, token, body, status = 200) => {
    const res = await fetch(base + path, { method: body ? 'POST' : 'GET', headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const j = await res.json(); assert.equal(res.status, status, path + ' ' + JSON.stringify(j)); return j;
  };
  const SECRET = crypto.randomBytes(16).toString('hex');
  const hook = (payload, secret = SECRET) => { const raw = JSON.stringify(payload); return fetch(base + '/api/whatsapp/webhook', { method: 'POST', headers: { 'content-type': 'application/json', 'x-hub-signature-256': 'sha256=' + crypto.createHmac('sha256', secret).update(raw).digest('hex') }, body: raw }); };
  const msg = (from, body, id) => ({ object: 'whatsapp_business_account', entry: [{ id: 'waba', changes: [{ field: 'messages', value: { messaging_product: 'whatsapp', metadata: { display_phone_number: '919000011111', phone_number_id: '123456789012345' }, contacts: [{ wa_id: from }], messages: [{ from, id, timestamp: '1', type: 'text', text: { body } }] } }] }] });
  try {
    for (let i = 0; i < 80; i++) { try { await call('/health'); break; } catch (e) { if (i === 79) throw e; await delay(50); } }
    const s = (await call('/api/setup', null, { id: 'owner1', password: 'OwnerPass123', name: 'Boss' })).token;
    await call('/api/admin/create', s, { id: 'ravi', name: 'Ravi', role: 'admin', password: 'SecurePass123', mobile: '9876543210' });

    // Settings: Super Admin only; secret never comes back.
    const view = await call('/api/admin/whatsapp-cloud', s);
    assert.match(view.callbackUrl, /\/api\/whatsapp\/webhook$/); assert.match(view.verifyToken, /^sena-/); assert.equal(view.active, false);
    await call('/api/admin/whatsapp-cloud', s, { enabled: true }, 400);
    const saved = await call('/api/admin/whatsapp-cloud', s, { number: '9000011111', phoneNumberId: '123456789012345', appSecret: SECRET, enabled: true });
    assert.equal(saved.active, true); assert.equal(saved.hasSecret, true); assert.ok(!JSON.stringify(saved).includes(SECRET));

    // Meta's subscription check.
    let r = await fetch(base + '/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=777'); assert.equal(r.status, 403);
    r = await fetch(base + '/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=' + encodeURIComponent(view.verifyToken) + '&hub.challenge=777');
    assert.equal(r.status, 200); assert.equal(await r.text(), '777');
    assert.ok((await call('/api/admin/whatsapp-cloud', s)).verifiedAt);

    // Admin logs in on a new phone: the code goes to the business number.
    const dev = 'ravi-phone-0000000001';
    const first = await call('/api/login', null, { id: 'ravi', password: 'SecurePass123', device: dev });
    assert.equal(first.auto, true); assert.equal(new URL(first.waUrl).pathname, '/919000011111');
    assert.equal((await call('/api/admin/whatsapp-logins', s)).auto, true);

    // Forged delivery (wrong secret) is refused and approves nothing.
    assert.equal((await hook(msg('919876543210', 'Sena Bhai login code: ' + first.code, 'm0'), 'f'.repeat(32))).status, 401);
    assert.equal((await call('/api/whatsapp-check', null, { ticket: first.ticket, device: dev })).pending, true);
    // Right code from someone else's number: nothing.
    assert.equal((await hook(msg('919999999999', first.code, 'm1'))).status, 200);
    assert.equal((await call('/api/whatsapp-check', null, { ticket: first.ticket, device: dev })).pending, true);
    // Real message from Ravi's own number: approved, the login screen gets a session.
    assert.equal((await hook(msg('919876543210', 'Sena Bhai login code: ' + first.code + '\nLogin ID: ravi\nPlease approve my login.', 'm2'))).status, 200);
    const done = await call('/api/whatsapp-check', null, { ticket: first.ticket, device: dev });
    assert.ok(done.token); assert.equal(done.me.id, 'ravi');
    // The same phone stays verified next time.
    assert.ok((await call('/api/login', null, { id: 'ravi', password: 'SecurePass123', device: dev })).token);
    const after = await call('/api/admin/whatsapp-cloud', s);
    assert.equal(after.stats.approved, 1); assert.equal(after.stats.received, 2); assert.ok(after.lastApprovedAt);
    // Admins cannot read or change these settings.
    await call('/api/admin/whatsapp-cloud', done.token, null, 403);
    // Turned off: the code goes back to the Super Admin's own WhatsApp path (manual approval).
    await call('/api/admin/whatsapp-cloud', s, { enabled: false });
    const again = await call('/api/login', null, { id: 'ravi', password: 'SecurePass123', device: 'ravi-tablet-000000001' });
    assert.equal(again.auto, false);
  } finally { app.kill(); await rm(d, { recursive: true, force: true }); }
});
