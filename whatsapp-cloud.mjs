// Automatic WhatsApp login approval through the official WhatsApp Cloud API (Meta), receive-only.
// The person taps "Send code on WhatsApp"; WhatsApp opens from their own number to the site's
// WhatsApp business number with the code typed in. Meta delivers that incoming message to our
// webhook. We check Meta's signature, then approve the pending login whose code matches AND whose
// registered number is the sender. WhatsApp itself proves the sender's number, so this is at least
// as strong as an Admin reading the message. Nothing is ever sent back: Meta does not charge for
// messages from users to businesses, and no access token is needed. Manual approval stays as fallback.
import crypto from 'node:crypto';
export const MAX_SEEN = 300;
const validMobile = m => /^\+[1-9]\d{7,14}$/.test(m || '');
const digits = s => String(s ?? '').replace(/\D/g, '');

/** Settings stored in db.waCloud. Creates the verify token the first time. */
export function cloudCfg(db) {
  if (!db.waCloud || typeof db.waCloud !== 'object') db.waCloud = {};
  const c = db.waCloud;
  if (!c.verifyToken) c.verifyToken = 'sena-' + crypto.randomBytes(18).toString('base64url');
  c.seen ||= []; c.stats ||= { received: 0, approved: 0, unmatched: 0 };
  return c;
}
/** Automatic approval runs only when switched on and fully set up. */
export function cloudActive(c) {
  return !!(c && c.enabled && validMobile(c.number) && c.appSecret);
}
/** What the Super Admin sees. The App Secret is never sent back, only whether it is saved. */
export function cloudView(c, callbackUrl) {
  return {
    enabled: !!c.enabled, active: cloudActive(c), number: c.number || '', phoneNumberId: c.phoneNumberId || '',
    hasSecret: !!c.appSecret, verifyToken: c.verifyToken, callbackUrl,
    verifiedAt: c.verifiedAt || null, lastEventAt: c.lastEventAt || null, lastApprovedAt: c.lastApprovedAt || null,
    lastProblem: c.lastProblem || null, stats: { ...c.stats }
  };
}
/** Saves settings from the Super Admin page. Returns an error text or null. */
export function applySettings(c, b, normalizeMobile) {
  const next = {};
  if (b.number !== undefined) {
    const m = b.number === '' ? '' : normalizeMobile(String(b.number));
    if (m === null) return 'Enter the WhatsApp business number with + and the country code';
    next.number = m;
  }
  if (b.phoneNumberId !== undefined) {
    const id = digits(b.phoneNumberId);
    if (b.phoneNumberId !== '' && !/^\d{6,25}$/.test(id)) return 'Phone number ID is the long number shown in Meta (API Setup)';
    next.phoneNumberId = id;
  }
  if (b.appSecret !== undefined && b.appSecret !== '') {
    const s = String(b.appSecret).trim();
    if (!/^[0-9a-f]{32}$/i.test(s)) return 'App Secret is 32 letters and numbers (Meta: App settings → Basic → App Secret → Show)';
    next.appSecret = s.toLowerCase();
  }
  if (b.clearSecret === true) next.appSecret = '';
  if (b.enabled !== undefined) next.enabled = !!b.enabled;
  if (b.newToken === true) { next.verifyToken = 'sena-' + crypto.randomBytes(18).toString('base64url'); next.verifiedAt = null; }
  const merged = { ...c, ...next };
  if (merged.enabled && !cloudActive(merged)) return 'Save the business number and App Secret before switching on';
  Object.assign(c, next);
  if (!c.appSecret) delete c.appSecret;
  return null;
}
/** Meta's subscription check (GET). Returns [status, text]. */
export function handshake(c, q, now = Date.now()) {
  const tok = String(q['hub.verify_token'] ?? '');
  const ok = q['hub.mode'] === 'subscribe' && tok.length === c.verifyToken.length &&
    crypto.timingSafeEqual(Buffer.from(tok), Buffer.from(c.verifyToken));
  if (!ok) return [403, 'Forbidden'];
  c.verifiedAt = now;
  return [200, String(q['hub.challenge'] ?? '')];
}
/** X-Hub-Signature-256 = "sha256=" + HMAC-SHA256(raw body, App Secret). */
export function signatureOk(secret, raw, header) {
  if (!secret || typeof header !== 'string' || !header.startsWith('sha256=')) return false;
  const want = crypto.createHmac('sha256', secret).update(raw).digest('hex');
  const got = header.slice(7).toLowerCase();
  return got.length === want.length && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(want));
}
/** Text the person sent, for text, button and interactive replies. */
function bodyOf(m) {
  return m?.text?.body ?? m?.button?.text ?? m?.interactive?.button_reply?.title ?? m?.interactive?.list_reply?.title ?? '';
}
/**
 * Handles one verified webhook delivery. Approves matching pending logins in db.waLogins.
 * Returns { approved: [uid], unmatched } for logging and tests.
 */
export function handleDelivery(db, c, payload, now = Date.now()) {
  const out = { approved: [], unmatched: 0 };
  if (payload?.object !== 'whatsapp_business_account' || !Array.isArray(payload.entry)) return out;
  c.lastEventAt = now;
  for (const e of payload.entry) for (const ch of Array.isArray(e?.changes) ? e.changes : []) {
    if (ch?.field !== 'messages') continue;
    const v = ch.value || {};
    if (c.phoneNumberId && v.metadata?.phone_number_id && String(v.metadata.phone_number_id) !== c.phoneNumberId) continue;
    for (const m of Array.isArray(v.messages) ? v.messages : []) {
      if (!m?.id || c.seen.includes(m.id)) continue;
      c.seen.push(m.id); if (c.seen.length > MAX_SEEN) c.seen.splice(0, c.seen.length - MAX_SEEN);
      c.stats.received++;
      const from = '+' + digits(m.from);
      const codes = String(bodyOf(m)).match(/(?<!\d)\d{6}(?!\d)/g) || [];
      const r = (db.waLogins || []).find(x => x.state === 'pending' && x.exp > now && x.m === from && codes.includes(x.code));
      if (!r) { c.stats.unmatched++; out.unmatched++; c.lastProblem = { at: now, text: 'A WhatsApp message came in that did not match a waiting login code' }; continue; }
      r.state = 'approved'; r.approvedBy = '~whatsapp'; r.approvedAt = now;
      c.stats.approved++; c.lastApprovedAt = now; c.lastProblem = null;
      out.approved.push(r.uid);
    }
  }
  return out;
}
