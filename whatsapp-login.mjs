// WhatsApp sign-in check for Admin and Player logins (free). Automatic approval through the
// WhatsApp Cloud API webhook lives in whatsapp-cloud.mjs; without it, the approver confirms by hand.
// After the password, a device that is not yet verified gets a one-time code. The person taps
// "Send code on WhatsApp", which opens WhatsApp from their own number to their approver
// (a Player's Admin, an Admin's Super Admin) with the code typed in. The approver checks the
// sender is the registered number, types the code in Sena Bhai and approves. Only then does the
// device get a session. Normal logout preserves the device choice. Forget this device or a changed registered number requires a new check.
// The Super Admin is never asked, so the owner cannot be locked out.
import crypto from 'node:crypto';
export const REQUEST_TTL = 15 * 60_000, MAX_TRIES = 3, MAX_DEVICES = 10;
export const deviceHash = dev => typeof dev === 'string' && /^[A-Za-z0-9_-]{16,80}$/.test(dev) ? crypto.createHash('sha256').update('sena-device:' + dev).digest('base64url').slice(0, 32) : null;
const live = u => !!u && !u.deletedAt && !u.blocked;
const validMobile = m => /^\+[1-9]\d{7,14}$/.test(m || '');
export const needsCheck = (u, enabled) => !!enabled && !!u && u.role !== 'super';
/** Is this device (by hash) verified for the account's current WhatsApp number? */
export function deviceOk(u, h) {
  return !!h && validMobile(u?.mobile) && !!u.waDevices?.some(d => d.h === h && d.m === u.mobile);
}
export function superOf(db) {
  return Object.values(db.users).filter(u => u.role === 'super' && !u.deletedAt).sort((a, b) => (a.created || 0) - (b.created || 0))[0] || null;
}
/** Who confirms this login, and the WhatsApp number the code is sent to. */
export function approverOf(db, u, { helplineNumber, helplineLocked }) {
  const sup = superOf(db);
  if (u.role === 'user') {
    const m = Object.hasOwn(db.users, u.by || '') ? db.users[u.by] : null;
    if (live(m) && m.role === 'admin' && !helplineLocked(m)) return { user: m, mobile: helplineNumber(m) || '' };
    if (live(m) && m.role === 'super') return { user: m, mobile: m.mobile || '' };
  }
  return { user: sup, mobile: sup?.mobile || '' };
}
const masked = m => m ? m.slice(0, 3) + ' ' + '•'.repeat(Math.max(0, m.length - 7)) + m.slice(-4) : '';
function prune(db, now) {
  db.waLogins = (db.waLogins || []).filter(r => r.exp > now && r.state !== 'used');
}
/** Starts (or reuses) the request for this account and device. */
export function startRequest(db, u, dev, deps, now = Date.now()) {
  const h = deviceHash(dev);
  if (!h) return [400, { error: 'This browser could not be identified. Allow site storage and try again.' }];
  const ap = approverOf(db, u, deps);
  const who = ap.user ? { name: ap.user.name || ap.user.id, role: ap.user.role } : null;
  if (!validMobile(u.mobile)) return [200, { needsWhatsApp: true, reason: 'no-number', approver: who }];
  prune(db, now);
  let r = db.waLogins.find(x => x.uid === u.id && x.h === h && x.m === u.mobile && x.state !== 'declined');
  if (!r) {
    const mine = db.waLogins.filter(x => x.uid === u.id);
    if (mine.length >= 3) db.waLogins = db.waLogins.filter(x => x !== mine[0]);
    r = { ticket: crypto.randomBytes(24).toString('base64url'), id: crypto.randomBytes(6).toString('hex'), uid: u.id, h, m: u.mobile, code: String(crypto.randomInt(100000, 1000000)), at: now, exp: now + REQUEST_TTL, tries: 0, state: 'pending' };
    db.waLogins.push(r);
    deps.onNewRequest?.(u, now);
  }
  const text = 'Sena Bhai login code: ' + r.code + '\nLogin ID: ' + u.id + '\nPlease approve my login.';
  const link = m => validMobile(m) ? 'https://wa.me/' + m.slice(1) + '?text=' + encodeURIComponent(text) : null;
  // With automatic approval on, the code goes to the site's WhatsApp business number and is
  // approved as soon as it arrives from the registered number. The approver link stays as fallback.
  const auto = deps.autoNumber?.() || null;
  return [200, {
    needsWhatsApp: true, ticket: r.ticket, code: r.code, expiresAt: r.exp, approver: who,
    from: masked(u.mobile), auto: !!auto,
    waUrl: auto ? link(auto) : link(ap.mobile),
    waUrlApprover: auto ? link(ap.mobile) : null
  }];
}
/** The login screen asks whether its request was approved. Returns the account once approved. */
export function checkRequest(db, ticket, dev, now = Date.now()) {
  const h = deviceHash(dev);
  const r = typeof ticket === 'string' && h ? (db.waLogins || []).find(x => x.ticket === ticket && x.h === h) : null;
  if (!r) return [404, { error: 'Login request not found. Log in again.' }];
  if (r.state === 'declined') return [403, { error: 'This login was declined. Log in again or contact your Admin.' }];
  if (r.exp <= now) return [410, { error: 'The code expired. Log in again for a new code.' }];
  const u = Object.hasOwn(db.users, r.uid) ? db.users[r.uid] : null;
  if (!live(u) || u.mobile !== r.m) return [409, { error: 'Account details changed. Log in again.' }];
  if (r.state !== 'approved') return [200, { pending: true, expiresAt: r.exp }];
  r.state = 'used';
  u.waDevices = [...(u.waDevices || []).filter(d => d.h !== h), { h, m: r.m, at: now, by: r.approvedBy }].slice(-MAX_DEVICES);
  prune(db, now);
  return [200, { approved: true, user: u, h }];
}
/** Requests this approver may confirm: their own Players (and, for the Super Admin, everyone). */
export function requestsFor(db, me, deps, now = Date.now()) {
  prune(db, now);
  return db.waLogins.filter(r => r.state === 'pending').map(r => ({ r, u: db.users[r.uid] })).filter(({ u }) => u && !u.deletedAt)
    .filter(({ u }) => me.role === 'super' || approverOf(db, u, deps).user?.id === me.id)
    .map(({ r, u }) => ({ id: r.id, uid: u.id, name: u.name || u.id, role: u.role, mobile: r.m, at: r.at, exp: r.exp }))
    .sort((a, b) => b.at - a.at);
}
export function decide(db, me, body, deps, now = Date.now()) {
  prune(db, now);
  const r = db.waLogins.find(x => x.id === body?.id && x.state === 'pending');
  const u = r && db.users[r.uid];
  if (!r || !u || !(me.role === 'super' || approverOf(db, u, deps).user?.id === me.id)) return [404, { error: 'Login request not found or already handled' }];
  if (body.action === 'decline') { r.state = 'declined'; return [200, { declined: true }]; }
  if (body.action !== 'approve') return [400, { error: 'Choose Approve or Decline' }];
  const code = String(body.code ?? '').replace(/\D/g, '');
  if (code !== r.code) {
    if (++r.tries >= MAX_TRIES) { r.state = 'declined'; return [400, { error: 'Wrong code 3 times. The request was closed; they must log in again.' }]; }
    return [400, { error: 'That is not the code in their WhatsApp message.' }];
  }
  r.state = 'approved'; r.approvedBy = me.id; r.approvedAt = now;
  return [200, { approved: true, uid: u.id }];
}
