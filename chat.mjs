// Sena Bhai chat: a WhatsApp-style room between every account and the person who manages it.
// A Player talks with the Admin who created the ID (or the Super Admin when no Admin manages it);
// an Admin talks with the Super Admin. The room exists from the moment the account exists.
export const CHAT_MAX_TEXT = 1000, CHAT_KEEP = 300, CHAT_RATE = 30;
const SEP = '~';
const live = u => !!u && !u.deletedAt;
export const roomId = (manager, member) => manager.id + SEP + member.id;
export function superAccount(db) {
  return Object.values(db.users).filter(u => u.role === 'super' && live(u)).sort((a, b) => (a.created || 0) - (b.created || 0))[0] || null;
}
/** The account that answers this account's chat (its Admin, else the Super Admin). */
export function chatManager(db, u) {
  if (!live(u) || u.role === 'super') return null;
  if (u.role === 'user') {
    const m = Object.hasOwn(db.users, u.by || '') ? db.users[u.by] : null;
    if (live(m) && (m.role === 'admin' || m.role === 'super')) return m;
  }
  return superAccount(db);
}
function parse(db, id) {
  if (typeof id !== 'string' || id.length > 90) return null;
  const at = id.indexOf(SEP); if (at < 1) return null;
  const managerId = id.slice(0, at), memberId = id.slice(at + 1);
  const member = Object.hasOwn(db.users, memberId) ? db.users[memberId] : null;
  const manager = chatManager(db, member);
  if (!manager || manager.id !== managerId) return null;
  return { id, manager, member };
}
/** Room the account may read and write, or null. */
export function openRoom(db, u, id) {
  const r = parse(db, id);
  if (!r || !u || (u.id !== r.manager.id && u.id !== r.member.id)) return null;
  return { ...r, peer: u.id === r.manager.id ? r.member : r.manager };
}
const store = (db, id) => {
  db.chats ??= {};
  if (!Object.hasOwn(db.chats, id)) db.chats[id] = { msgs: [], seen: {} };
  return db.chats[id];
};
const peek = (db, id) => db.chats && Object.hasOwn(db.chats, id) ? db.chats[id] : null;
/** All rooms of an account: its own room with its manager, then the rooms of every account it manages. */
export function roomsOf(db, u) {
  if (!live(u)) return [];
  const out = [];
  const mine = chatManager(db, u);
  if (mine) out.push({ id: roomId(mine, u), manager: mine, member: u, peer: mine });
  if (u.role === 'admin' || u.role === 'super')
    for (const x of Object.values(db.users)) if (x.id !== u.id && live(x) && chatManager(db, x)?.id === u.id) out.push({ id: roomId(u, x), manager: u, member: x, peer: x });
  return out;
}
// Bot replies are not unread for anyone, except the requests the bot hands to the Admin (refill, return, new account, issue).
const unreadFor = (room, uid) => room ? room.msgs.filter(m => m.from !== uid && !m.sys && (!m.bot || (m.request && m.member !== uid)) && m.at > (room.seen?.[uid] || 0)).length : 0;
const cleanText = s => String(s ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').replace(/\n{4,}/g, '\n\n\n').trim();
/** List for the chat screen. whatsapp(peer) gives a wa.me link or null. */
export function chatList(db, u, { whatsapp = () => null, online = () => false } = {}) {
  return roomsOf(db, u).map(r => {
    const room = peek(db, r.id), last = room?.msgs.at(-1) || null;
    return {
      id: r.id,
      peer: { id: r.peer.id, name: r.peer.name || r.peer.id, role: r.peer.role, online: online(r.peer.id), blocked: !!r.peer.blocked },
      mine: r.member.id === u.id,
      whatsapp: whatsapp(r.peer),
      last: last ? { text: last.text, at: last.at, from: last.from, sys: !!last.sys, ...(last.bot ? { bot: true } : {}) } : null,
      unread: unreadFor(room, u.id),
      peerSeen: room?.seen?.[r.peer.id] || 0
    };
  }).sort((a, b) => (b.last?.at || 0) - (a.last?.at || 0) || a.peer.name.localeCompare(b.peer.name));
}
export const unreadTotal = (db, u) => roomsOf(db, u).reduce((n, r) => n + unreadFor(peek(db, r.id), u.id), 0);
/** Messages of a room. Opening the room marks the peer's messages as seen; returns changed=true when that must be saved. */
export function readRoom(db, u, id, { delivered = () => 0 } = {}) {
  const r = openRoom(db, u, id); if (!r) return null;
  const room = peek(db, id);
  const msgs = room?.msgs ?? [];
  let changed = false;
  const newest = msgs.filter(m => m.from !== u.id).at(-1)?.at || 0;
  if (room && newest > (room.seen?.[u.id] || 0)) { room.seen ??= {}; room.seen[u.id] = newest; changed = true; }
  return {
    room: { id, peer: { id: r.peer.id, name: r.peer.name || r.peer.id, role: r.peer.role, blocked: !!r.peer.blocked }, mine: r.member.id === u.id },
    msgs: msgs.map(m => ({ id: m.id, from: m.from, text: m.text, at: m.at, ...(m.sys ? { sys: true } : {}), ...(m.bot ? { bot: true, lang: m.lang, ...(m.options ? { options: m.options } : {}), ...(m.request ? { request: m.request } : {}) } : {}) })),
    peerSeen: room?.seen?.[r.peer.id] || 0,
    peerGot: Math.max(delivered(r.peer.id) || 0, room?.seen?.[r.peer.id] || 0),
    changed
  };
}
const sent = new Map(); // account id -> recent send times (rate limit, memory only)
/** Adds a message. cid is the phone's own message id, so a resend after a bad network is not doubled. */
export function sendMessage(db, u, id, body, now = Date.now(), newId = () => Math.random().toString(36).slice(2)) {
  const r = openRoom(db, u, id); if (!r) return [404, { error: 'Chat not found' }];
  if (u.blocked) return [403, { error: 'This ID is blocked. Contact the admin.' }];
  const text = cleanText(body?.text);
  if (!text) return [400, { error: 'Type a message' }];
  if (text.length > CHAT_MAX_TEXT) return [400, { error: 'Message is too long (' + CHAT_MAX_TEXT + ' characters max)' }];
  const cid = typeof body?.cid === 'string' && /^[A-Za-z0-9_-]{6,40}$/.test(body.cid) ? body.cid : null;
  const room = store(db, id);
  if (cid) { const prior = room.msgs.find(m => m.from === u.id && m.cid === cid); if (prior) return [200, { msg: { id: prior.id, from: prior.from, text: prior.text, at: prior.at }, duplicate: true }]; }
  const times = (sent.get(u.id) || []).filter(t => now - t < 60_000);
  if (times.length >= CHAT_RATE) return [429, { error: 'Too many messages. Wait a minute.' }];
  times.push(now); sent.set(u.id, times);
  const last = room.msgs.at(-1)?.at || 0;
  const msg = { id: newId(), from: u.id, text, at: Math.max(now, last + 1), ...(cid ? { cid } : {}) };
  room.msgs.push(msg);
  if (room.msgs.length > CHAT_KEEP) room.msgs.splice(0, room.msgs.length - CHAT_KEEP);
  room.seen ??= {}; room.seen[u.id] = msg.at;
  return [200, { msg: { id: msg.id, from: msg.from, text: msg.text, at: msg.at } }];
}
/** System line in the room ("Chat ready", number changes). */
export function systemNote(db, member, text, now = Date.now(), newId = () => Math.random().toString(36).slice(2)) {
  const manager = chatManager(db, member); if (!manager) return null;
  const room = store(db, roomId(manager, member));
  const msg = { id: newId(), from: '', sys: true, text: cleanText(text).slice(0, 200), at: Math.max(now, (room.msgs.at(-1)?.at || 0) + 1) };
  room.msgs.push(msg);
  if (room.msgs.length > CHAT_KEEP) room.msgs.splice(0, room.msgs.length - CHAT_KEEP);
  return msg;
}
/** Records a new-device login request without the code, password, or ticket. */
export function loginChatNotice(db, member, now = Date.now(), newId = () => Math.random().toString(36).slice(2)) {
  const manager = chatManager(db, member);
  if (!manager) return null;
  const room = store(db, roomId(manager, member));
  const msg = { id: newId(), from: '~bot', bot: true, member: member.id, lang: 'en',
    text: 'New device login request. Verify the registered WhatsApp sender and code before approving.',
    request: { kind: 'login' }, at: Math.max(now, (room.msgs.at(-1)?.at || 0) + 1) };
  room.msgs.push(msg);
  if (room.msgs.length > CHAT_KEEP) room.msgs.splice(0, room.msgs.length - CHAT_KEEP);
  return msg;
}
/** Removes the rooms of a deleted account. */
export function dropRooms(db, accountId) {
  if (!db.chats) return;
  for (const id of Object.keys(db.chats)) { const [a, b] = id.split(SEP); if (a === accountId || b === accountId) delete db.chats[id]; }
}
/** Adds the auto-reply bot's messages to a room (see chat-bot.mjs). */
export function addBotMessages(db, id, member, reply, now = Date.now(), newId = () => Math.random().toString(36).slice(2)) {
  const room = store(db, id);
  let at = Math.max(now, (room.msgs.at(-1)?.at || 0) + 1);
  for (const x of reply.replies) {
    room.msgs.push({ id: newId(), from: '~bot', bot: true, member: member.id, text: String(x.text).slice(0, 1200), at: at++, lang: reply.lang,
      ...(x.options?.length ? { options: x.options.slice(0, 8) } : {}), ...(x.request ? { request: x.request } : {}), ...(x.handover ? { handover: true } : {}) });
  }
  room.bot = reply.state;
  if (room.msgs.length > CHAT_KEEP) room.msgs.splice(0, room.msgs.length - CHAT_KEEP);
}
export const roomBot = (db, id) => peek(db, id)?.bot || null;
