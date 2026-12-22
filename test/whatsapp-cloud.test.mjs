import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { cloudCfg, cloudActive, applySettings, handshake, signatureOk, handleDelivery, cloudView } from '../whatsapp-cloud.mjs';
import { startRequest, checkRequest } from '../whatsapp-login.mjs';

const SECRET = 'a'.repeat(32);
const norm = m => /^\+[1-9]\d{7,14}$/.test(m) ? m : /^\d{10}$/.test(m) ? '+91' + m : null;
const msg = (from, body, id = crypto.randomUUID(), pnid = '111222333444') => ({ object: 'whatsapp_business_account', entry: [{ id: 'w', changes: [{ field: 'messages', value: { metadata: { phone_number_id: pnid }, messages: [{ id, from, type: 'text', text: { body } }] } }] }] });
function world() {
  const db = { users: {
    boss: { id: 'boss', role: 'super', mobile: '+919000000001', created: 1 },
    adm: { id: 'adm', role: 'admin', by: 'boss', mobile: '+919000000002' },
    p1: { id: 'p1', role: 'user', by: 'adm', mobile: '+919000000003' } } };
  const c = cloudCfg(db);
  assert.equal(applySettings(c, { number: '9876543210', phoneNumberId: '111222333444', appSecret: SECRET, enabled: true }, norm), null);
  const deps = { helplineNumber: m => m.mobile, helplineLocked: () => false, autoNumber: () => cloudActive(db.waCloud) ? db.waCloud.number : null };
  return { db, c, deps };
}
const DEV = 'device-abcdefghijklmnop';

test('settings: secret is write-only, switching on needs number and secret', () => {
  const db = { users: {} }, c = cloudCfg(db);
  assert.match(c.verifyToken, /^sena-/);
  assert.match(applySettings(c, { enabled: true }, norm), /before switching on/);
  assert.match(applySettings(c, { appSecret: 'short' }, norm), /32/);
  assert.equal(applySettings(c, { number: '9876543210', appSecret: SECRET.toUpperCase() }, norm), null);
  assert.equal(c.appSecret, SECRET);
  const v = cloudView(c, 'https://x/api/whatsapp/webhook');
  assert.equal(v.hasSecret, true); assert.equal(v.appSecret, undefined); assert.ok(!JSON.stringify(v).includes(SECRET));
  const old = c.verifyToken; applySettings(c, { newToken: true }, norm); assert.notEqual(c.verifyToken, old);
});

test('handshake echoes the challenge only with the right verify token', () => {
  const { c } = world();
  assert.deepEqual(handshake(c, { 'hub.mode': 'subscribe', 'hub.verify_token': 'wrong', 'hub.challenge': '42' }), [403, 'Forbidden']);
  assert.deepEqual(handshake(c, { 'hub.mode': 'subscribe', 'hub.verify_token': c.verifyToken, 'hub.challenge': '42' }), [200, '42']);
  assert.ok(c.verifiedAt);
});

test('signature check uses HMAC-SHA256 of the raw body with the App Secret', () => {
  const raw = Buffer.from('{"a":1}');
  const good = 'sha256=' + crypto.createHmac('sha256', SECRET).update(raw).digest('hex');
  assert.equal(signatureOk(SECRET, raw, good), true);
  assert.equal(signatureOk(SECRET, Buffer.from('{"a":2}'), good), false);
  assert.equal(signatureOk('', raw, good), false);
  assert.equal(signatureOk(SECRET, raw, undefined), false);
});

test('code from the registered number approves the login automatically', () => {
  const { db, c, deps } = world();
  const [, r] = startRequest(db, db.users.p1, DEV, deps);
  assert.equal(r.auto, true);
  assert.match(r.waUrl, /^https:\/\/wa\.me\/919876543210\?text=/);
  assert.match(r.waUrlApprover, /^https:\/\/wa\.me\/919000000002\?text=/);
  assert.equal(checkRequest(db, r.ticket, DEV)[1].pending, true);
  const out = handleDelivery(db, c, msg('919000000003', 'Sena Bhai login code: ' + r.code + '\nLogin ID: p1'));
  assert.deepEqual(out.approved, ['p1']);
  const [code, done] = checkRequest(db, r.ticket, DEV);
  assert.equal(code, 200); assert.equal(done.approved, true);
  assert.equal(db.users.p1.waDevices.at(-1).by, '~whatsapp');
});

test('wrong sender, wrong code, other business number or a replayed message approve nothing', () => {
  const { db, c, deps } = world();
  const [, r] = startRequest(db, db.users.adm, DEV, deps);
  assert.equal(handleDelivery(db, c, msg('919000000003', r.code)).approved.length, 0, 'someone else\'s number');
  assert.equal(handleDelivery(db, c, msg('919000000002', '000000')).approved.length, 0, 'wrong code');
  assert.equal(handleDelivery(db, c, msg('919000000002', r.code, 'x1', '999')).approved.length, 0, 'another business number');
  assert.equal(handleDelivery(db, c, msg('919000000002', r.code + '1')).approved.length, 0, 'seven digits');
  assert.equal(checkRequest(db, r.ticket, DEV)[1].pending, true);
  assert.deepEqual(handleDelivery(db, c, msg('919000000002', 'code ' + r.code, 'same')).approved, ['adm']);
  assert.equal(handleDelivery(db, c, msg('919000000002', 'code ' + r.code, 'same')).approved.length, 0, 'replay');
  assert.equal(c.stats.approved, 1);
});

test('expired request is not approved; turned off means the approver link is used', () => {
  const { db, c, deps } = world();
  const [, r] = startRequest(db, db.users.p1, DEV, deps, 1000);
  assert.equal(handleDelivery(db, c, msg('919000000003', r.code), 1000 + 16 * 60_000).approved.length, 0);
  applySettings(c, { enabled: false }, norm);
  const [, r2] = startRequest(db, db.users.p1, 'device-zzzzzzzzzzzzzzzzzz', deps);
  assert.equal(r2.auto, false); assert.match(r2.waUrl, /wa\.me\/919000000002/); assert.equal(r2.waUrlApprover, null);
});
