// Sena Bhai chat screen: WhatsApp-style room between a Player and their Admin (and an Admin and the Super Admin).
// Phone first. Bubbles, day dividers, time, ticks (✓ sent, ✓✓ delivered, blue ✓✓ seen), unread counts, Helpline button.
const TICK1 = '<svg viewBox="0 0 16 11" aria-hidden="true"><path d="M11.1.6 4.6 7.9 1.9 5.2.8 6.3l3.8 3.9L12.2 1.7z" fill="currentColor"/></svg>';
const TICK2 = '<svg viewBox="0 0 18 11" aria-hidden="true"><path d="M12.3.6 5.8 7.9 3.1 5.2 2 6.3l3.8 3.9L13.4 1.7zM16.7.6l-6.5 7.3-.9-.9-1.1 1.2 2 2 7.6-8.5z" fill="currentColor"/></svg>';
const CLOCK = '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M8 4.5V8l2.4 1.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
const WA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2c-1.6 0-3.1-.4-4.4-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.4.1-.6.3-.2.2-.8.8-.8 2s.8 2.3 1 2.5c.1.2 1.7 2.6 4.1 3.6 1.5.7 2.1.7 2.9.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.1-1.2l-.4-.2z"/></svg>';
const SEND = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3.4 20.4 21 12 3.4 3.6 3.4 10l12.6 2-12.6 2z"/></svg>';
const BACK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M20 11H7.8l5.6-5.6L12 4l-8 8 8 8 1.4-1.4L7.8 13H20z"/></svg>';
const BOT_LABEL = {"en": "Auto-reply", "te": "ఆటో జవాబు", "te-latn": "Auto reply", "hi": "स्वचालित जवाब", "hi-latn": "Auto reply", "ta": "தானியங்கி பதில்", "kn": "ಸ್ವಯಂ ಉತ್ತರ", "ml": "ഓട്ടോ മറുപടി", "bn": "স্বয়ংক্রিয় উত্তর", "mr": "स्वयंचलित उत्तर", "gu": "આપમેળે જવાબ"};
const REQUEST = { refill: 'Points refill request', return: 'Points return request', account: 'New account request', issue: 'Issue for Admin', login: 'Previous login request (retired)' };
const COLORS = ['#7c3aed', '#e3122c', '#0e9f6e', '#d97706', '#2563eb', '#db2777', '#0891b2', '#65a30d'];
const colour = s => COLORS[[...String(s)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % COLORS.length];
const initials = n => String(n || '?').trim().split(/\s+/).map(x => x[0]).join('').slice(0, 2).toUpperCase() || '?';
const roleName = r => r === 'super' ? 'Super Admin' : r === 'admin' ? 'Admin' : 'Player';
const dayKey = t => { const d = new Date(t); return d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate(); };
function dayLabel(t, now = Date.now()) {
  const k = dayKey(t);
  if (k === dayKey(now)) return 'Today';
  if (k === dayKey(now - 864e5)) return 'Yesterday';
  return new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}
const clock = t => new Date(t).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
function listTime(t, now = Date.now()) {
  if (!t) return '';
  if (dayKey(t) === dayKey(now)) return clock(t);
  if (dayKey(t) === dayKey(now - 864e5)) return 'Yesterday';
  return new Date(t).toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: '2-digit' });
}
export const safeWhatsApp = url => typeof url === 'string' && /^https:\/\/wa\.me\/[1-9]\d{7,14}(\?text=[^\s]+)?$/.test(url) ? url : null;
/** One tick, two grey ticks or two blue ticks for a message I sent. */
export function tickState(m, me, peerGot, peerSeen) {
  if (m.from !== me || m.sys || m.bot) return '';
  if (m.pending) return 'pending';
  if (m.failed) return 'failed';
  if (peerSeen >= m.at) return 'seen';
  if (peerGot >= m.at) return 'delivered';
  return 'sent';
}
const tickHtml = s => s === 'pending' ? `<i class="wa-tick" title="Sending">${CLOCK}</i>` : s === 'failed' ? '<i class="wa-tick fail" title="Not sent">!</i>'
  : s === 'seen' ? `<i class="wa-tick seen" title="Seen">${TICK2}</i>` : s === 'delivered' ? `<i class="wa-tick" title="Delivered">${TICK2}</i>` : s === 'sent' ? `<i class="wa-tick" title="Sent">${TICK1}</i>` : '';

/** In-app notification. Audio and vibration depend on browser/user permissions. */
export function createChatAlert({
  makeAudio=()=>{const C=globalThis.AudioContext||globalThis.webkitAudioContext;return C ? new C() : null;},
  vibrate=()=>globalThis.navigator?.vibrate?.([90,60,90]),
  visible=()=>!globalThis.document?.hidden
}={}){
  let ctx=null;
  function unlock(){
    try{ctx??=makeAudio();if(ctx?.state==='suspended')ctx.resume()?.catch?.(()=>{});}catch{}
  }
  function notify(count, previous){
    if(!(count>previous)||!visible())return;
    try{vibrate();}catch{}
    if(ctx?.state!=='running')return;
    try{
      for(const [offset,hz] of [[0,740],[.15,990]]){
        const at=ctx.currentTime+offset, oscillator=ctx.createOscillator(), gain=ctx.createGain();
        oscillator.frequency.setValueAtTime(hz,at);
        gain.gain.setValueAtTime(.06,at);gain.gain.exponentialRampToValueAtTime(.001,at+.16);
        oscillator.connect(gain);gain.connect(ctx.destination);
        oscillator.start(at);oscillator.stop(at+.17);
      }
    }catch{}
  }
  return { unlock, notify };
}

export function createChat({ api, esc, toast, me, active, onUnread }) {
  const S = { quick: [], rooms: null, unread: 0, open: null, room: null, msgs: [], peerGot: 0, peerSeen: 0, pending: [], drafts: {}, filter: '', error: '', helpline: null, loadingRoom: false, seq: 0 };
  const el = id => document.getElementById(id);
  const mine = () => S.rooms?.find(r => r.mine) || null;
  const managerMode = () => { const u = me(); return u?.role === 'admin' || u?.role === 'super'; };
  const setUnread = n => { if (S.unread !== n) { const previous=S.unread; S.unread = n; onUnread?.(n, previous); } };
  function reset() { Object.assign(S, { rooms: null, open: null, room: null, msgs: [], pending: [], drafts: {}, filter: '', error: '', helpline: null, peerGot: 0, peerSeen: 0 }); S.seq++; setUnread(0); }

  async function loadRooms() {
    if (!me()) return;
    const seq = S.seq;
    try {
      const j = await api('/api/chat/rooms');
      if (seq !== S.seq) return;
      S.rooms = j.rooms || []; S.helpline = safeWhatsApp(j.helplineUrl); S.error = '';
      setUnread(j.unread || 0);
      // A Player has one chat (with their Admin): open it straight away.
      if (!managerMode() && !S.open && mine()) { S.open = mine().id; const r = mine(); S.room = { id: r.id, peer: r.peer, online: r.peer.online, whatsapp: r.whatsapp }; if (active()) { paint(); loadRoom(); return; } }
    } catch (e) { if (seq === S.seq) S.error = e.message; }
    // With a room open, refresh only its messages and header: rebuilding the whole room would
    // replace the message box and close the phone keyboard mid-typing.
    if (active()) { if (S.open) paintRoom(undefined, true); else paint(); }
  }
  async function loadRoom(quiet = false) {
    const id = S.open; if (!id || !me()) return;
    const seq = S.seq;
    if (!quiet) S.loadingRoom = true;
    try {
      const j = await api('/api/chat/room?id=' + encodeURIComponent(id));
      if (seq !== S.seq || S.open !== id) return;
      const changed = JSON.stringify([j.msgs.length, j.msgs.at(-1)?.id, j.peerGot, j.peerSeen, j.room.online, j.room.whatsapp]) !== JSON.stringify([S.msgs.length, S.msgs.at(-1)?.id, S.peerGot, S.peerSeen, S.room?.online, S.room?.whatsapp]);
      const headChanged = (S.room?.whatsapp || null) !== (j.room.whatsapp || null) || S.room?.peer?.name !== j.room.peer.name;
      S.room = { ...j.room, loaded: true }; S.msgs = j.msgs; const quickChanged = JSON.stringify(S.quick) !== JSON.stringify(j.quick || []); S.quick = j.quick || []; S.peerGot = j.peerGot; S.peerSeen = j.peerSeen; S.loadingRoom = false; S.error = '';
      S.pending = S.pending.filter(p => !j.msgs.some(m => m.from === me().id && m.text === p.text && m.at >= p.at - 5000) || p.failed);
      setUnread(j.unread || 0);
      const r = S.rooms?.find(x => x.id === id); if (r) r.unread = 0;
      if (active() && (changed || headChanged || quickChanged || !quiet)) paintRoom(undefined, headChanged || !quiet || quickChanged);
    } catch (e) { if (seq === S.seq) { S.loadingRoom = false; if (!quiet) { S.error = e.message; if (active()) paint(); } } }
  }
  function openRoom(id) {
    const r = S.rooms?.find(x => x.id === id);
    S.open = id; S.room = r ? { id, peer: r.peer, online: r.peer.online, whatsapp: r.whatsapp } : null;
    S.msgs = []; S.pending = []; S.peerGot = S.peerSeen = 0; paint(); loadRoom();
  }
  function back() { S.open = null; S.room = null; paint(); loadRooms(); }
  async function send(text, retry) {
    const id = S.open, body = String(text ?? '').trim(); if (!id || !body) return;
    const cid = retry?.cid || (Date.now().toString(36) + Math.random().toString(36).slice(2, 10));
    const p = retry || { cid, text: body, at: Date.now(), from: me().id, pending: true };
    p.pending = true; p.failed = false;
    if (!retry) S.pending.push(p);
    S.drafts[id] = ''; paintRoom(true);
    try {
      const j = await api('/api/chat/send', { room: id, text: body, cid });
      if (S.open !== id) return;
      S.pending = S.pending.filter(x => x !== p);
      if (!S.msgs.some(m => m.id === j.msg.id)) S.msgs.push(j.msg);
      paintRoom(true); loadRoom(true);
    } catch (e) { p.pending = false; p.failed = true; if (S.open === id) paintRoom(true); toast(e.message || 'Message not sent'); }
  }

  /* ---------- markup ---------- */
  function avatar(peer, big) { return `<span class="wa-av${big ? ' big' : ''}" style="background:${colour(peer.id)}" aria-hidden="true">${esc(initials(peer.name))}</span>`; }
  function helplineButton(url, compact) {
    const u = safeWhatsApp(url);
    return u ? `<a class="wa-helpline${compact ? ' compact' : ''}" href="${esc(u)}" target="_blank" rel="noopener noreferrer" aria-label="WhatsApp Helpline">${WA}<span>Helpline</span></a>` : '';
  }
  function listMarkup() {
    const rooms = (S.rooms || []).filter(r => !S.filter || (r.peer.name + ' ' + r.peer.id).toLowerCase().includes(S.filter.toLowerCase()));
    const row = r => {
      const last = r.last, mineLast = last && last.from === me().id;
      const preview = !last ? 'Chat ready · tap to message' : last.sys ? esc(last.text) : last.bot ? '🤖 ' + esc(last.text) : (mineLast ? tickHtml(r.peerSeen >= last.at ? 'seen' : 'sent') : '') + esc(last.text);
      return `<button type="button" class="wa-row" data-chat-room="${esc(r.id)}" onclick="S.chat.open(this.dataset.chatRoom)">
        ${avatar(r.peer)}<span class="wa-row-main"><span class="wa-row-top"><b>${esc(r.peer.name)}</b><small class="${r.unread ? 'unread' : ''}">${esc(listTime(last?.at))}</small></span>
        <span class="wa-row-bottom"><span class="wa-preview">${preview}</span>${r.unread ? `<em class="wa-badge" aria-label="${r.unread} unread">${r.unread > 99 ? '99+' : r.unread}</em>` : ''}</span>
        <span class="wa-row-role">${esc(roleName(r.peer.role))} · ${esc(r.peer.id)}${r.peer.online ? ' · <i class="wa-on">online</i>' : ''}${r.peer.blocked ? ' · blocked' : ''}</span></span></button>`;
    };
    const own = mine();
    return `<section class="wa wa-list" aria-label="Chats">
      <div class="wa-bar"><h2>Chats</h2>${S.unread ? `<em class="wa-badge">${S.unread}</em>` : ''}</div>
      <label class="wa-search"><span aria-hidden="true">⌕</span><input type="search" id="wa-search" placeholder="Search name or Login ID" value="${esc(S.filter)}" oninput="S.chat.filter(this.value)" autocomplete="off"></label>
      ${S.error && !S.rooms ? `<p class="wa-empty">${esc(S.error)} <button type="button" class="mini-btn" onclick="S.chat.reload()">Retry</button></p>` : ''}
      ${S.rooms === null && !S.error ? '<p class="wa-empty">Loading chats…</p>' : ''}
      ${own && !S.filter ? `<p class="wa-section">Your ${esc(roleName(own.peer.role))}</p>${row(own)}` : ''}
      ${S.rooms ? `<p class="wa-section">${me().role === 'super' ? 'Admins and your players' : 'Your players'}</p>` : ''}
      <div id="wa-rows">${rooms.filter(r => !r.mine).map(row).join('') || (S.rooms ? `<p class="wa-empty">${S.filter ? 'No chat matches.' : 'No chats yet. Create a user and the chat is ready straight away.'}</p>` : '')}</div>
    </section>`;
  }
  function msgsMarkup() {
    const u = me(), all = [...S.msgs, ...S.pending].sort((a, b) => a.at - b.at);
    let out = '', day = '';
    const peerName = S.room?.peer?.name || '';
    out += `<p class="wa-chip wa-lock">🔒 Messages here stay inside Sena Bhai between you and ${esc(peerName || 'your Admin')}.</p>`;
    for (const m of all) {
      const k = dayKey(m.at);
      if (k !== day) { day = k; out += `<p class="wa-chip wa-day">${esc(dayLabel(m.at))}</p>`; }
      if (m.sys) { out += `<p class="wa-chip">${esc(m.text)}</p>`; continue; }
      if (m.bot) {
        const forAdmin = u.role !== 'user', req = m.request;
        const reqCard = req ? `<span class="wa-request"><b>🔔 ${esc(REQUEST[req.kind] || 'Request')}</b>${req.points ? ` · ${esc(Number(req.points).toLocaleString('en-IN'))} points` : ''}${req.text ? `<br>${esc(req.text)}` : ''}${forAdmin && (req.kind === 'refill' || req.kind === 'return' || req.kind === 'account') ? `<br><button type="button" class="mini-btn" onclick="S.go('admin')">Open Manage Users</button>` : ''}</span>` : '';
        const opts = !forAdmin && m.options?.length && m === all.filter(x => x.bot).at(-1) ? `<span class="wa-options">${m.options.map(o => `<button type="button" data-chat-send="${esc(o)}" onclick="S.chat.quick(this.dataset.chatSend)">${esc(o)}</button>`).join('')}</span>` : '';
        out += `<div class="wa-msg in bot"><span class="wa-bot-label">🤖 Sena Bhai Bot · ${esc(BOT_LABEL[m.lang] || BOT_LABEL.en)}</span><span class="wa-text">${esc(req?.kind==='login'?'Previous WhatsApp login request. Approval is no longer needed.':m.text)}</span>${reqCard}${opts}<span class="wa-meta">${esc(clock(m.at))}</span></div>`;
        continue;
      }
      const out1 = m.from === u.id, ts = tickState(m, u.id, S.peerGot, S.peerSeen);
      out += `<div class="wa-msg ${out1 ? 'out' : 'in'}${m.failed ? ' failed' : ''}" ${m.failed ? `data-retry="${esc(m.cid)}" onclick="S.chat.retry(this.dataset.retry)" title="Tap to send again"` : ''}><span class="wa-text">${esc(m.text)}</span><span class="wa-meta">${esc(clock(m.at))}${tickHtml(ts)}</span></div>`;
    }
    if (!all.length && !S.loadingRoom && S.room?.loaded) out += '<p class="wa-chip">Say hi 👋</p>';
    return out;
  }
  function quickMarkup() {
    if (me()?.role !== 'user' || !S.quick.length) return '';
    return `<div class="wa-quick" role="group" aria-label="Quick replies"><button type="button" onclick="S.chat.quick('Hi')">👋 Hi</button>${S.quick.map(q => `<button type="button" data-chat-send="${esc(q)}" onclick="S.chat.quick(this.dataset.chatSend)">${esc(q)}</button>`).join('')}</div>`;
  }
  function headMarkup() {
    const r = S.room, peer = r?.peer || { id: '?', name: '…' }, u = me();
    const status = r?.online ? 'online' : roleName(peer.role) + ' · ' + peer.id;
    const wa = safeWhatsApp(r?.whatsapp);
    const waTitle = `<a class="wa-icon" href="${esc(wa || '')}" target="_blank" rel="noopener noreferrer" aria-label="Open WhatsApp chat with ${esc(peer.name)}" ${wa ? '' : 'hidden'}>${WA}</a>`;
    return `<div class="wa-head">${managerMode() ? `<button type="button" class="wa-icon" aria-label="Back to chats" onclick="S.chat.back()">${BACK}</button>` : ''}
        ${avatar(peer, true)}<span class="wa-who"><b>${esc(peer.name)}</b><small id="wa-status" class="${r?.online ? 'wa-on' : ''}">${esc(status)}</small></span>
        ${u.role === 'user' ? helplineButton(wa, true) : waTitle}</div>
      ${u.role === 'user' && !wa && r?.loaded ? '<p class="wa-note">WhatsApp Helpline is not available right now. Message your Admin here.</p>' : ''}`;
  }
  function roomMarkup() {
    const peer = S.room?.peer || { name: '…' };
    return `<section class="wa wa-room" id="wa-room" data-room="${esc(S.open)}" aria-label="Chat with ${esc(peer.name)}">
      <div id="wa-headwrap">${headMarkup()}</div>
      <div class="wa-msgs" id="wa-msgs" aria-live="polite">${msgsMarkup()}</div>
      <div id="wa-quickwrap">${quickMarkup()}</div>
      <form class="wa-compose" onsubmit="event.preventDefault();S.chat.sendNow()">
        <textarea id="wa-input" rows="1" maxlength="1000" placeholder="Message" aria-label="Message" oninput="S.chat.typing(this)" onkeydown="if(event.key==='Enter'&&!event.shiftKey&&!event.isComposing&&matchMedia('(pointer:fine)').matches){event.preventDefault();S.chat.sendNow()}">${esc(S.drafts[S.open] || '')}</textarea>
        <button type="submit" class="wa-send" aria-label="Send">${SEND}</button></form>
    </section>`;
  }
  function view() { if (!S.rooms && !S.open) loadRooms(); else if (S.open && !S.room?.loaded) setTimeout(() => loadRoom(), 0); return `<div id="wa-host">${S.open ? roomMarkup() : listMarkup()}</div>`; }
  function fit() {
    const room = el('wa-room'); if (!room) return;
    const top = room.getBoundingClientRect().top + window.scrollY;
    const bar = document.getElementById('tabs'), bottom = bar && !bar.hidden ? bar.getBoundingClientRect().height : 0;
    room.style.setProperty('--wa-h', Math.max(320, window.innerHeight - top - bottom) + 'px');
  }
  function scrollEnd(force) { const box = el('wa-msgs'); if (!box) return; if (force || box.scrollHeight - box.scrollTop - box.clientHeight < 140) box.scrollTop = box.scrollHeight; }
  // Repaint only when something changed: the list refreshes every few seconds, and replacing
  // identical rows would swallow a tap that lands mid-repaint.
  const painted = new WeakMap();
  function paint(force = false) { const host = el('wa-host'); if (!host) return; const html = S.open ? roomMarkup() : listMarkup(); if (!force && painted.get(host) === html && host.childElementCount) return; host.innerHTML = html; painted.set(host, html); mounted(true); }
  function paintRoom(force, head) {
    if (!el('wa-room') || el('wa-room').dataset.room !== S.open) return paint();
    const box = el('wa-msgs'); const near = box.scrollHeight - box.scrollTop - box.clientHeight < 160; box.innerHTML = msgsMarkup();
    if (head) { el('wa-headwrap').innerHTML = headMarkup(); const q = el('wa-quickwrap'); if (q) q.innerHTML = quickMarkup(); fit(); }
    const st = el('wa-status'); if (st && S.room) { st.textContent = S.room.online ? 'online' : roleName(S.room.peer.role) + ' · ' + S.room.peer.id; st.className = S.room.online ? 'wa-on' : ''; }
    if (force !== undefined) { const i = el('wa-input'); if (i && force === true && !S.drafts[S.open]) { i.value = ''; grow(i); } }
    scrollEnd(force === true || near);
  }
  function grow(t) { t.style.height = 'auto'; t.style.height = Math.min(120, t.scrollHeight) + 'px'; }
  function mounted(force) {
    if (!el('wa-host')) return;
    fit(); scrollEnd(force ?? true);
    const s = el('wa-search'); if (s && document.activeElement?.id !== 'wa-search' && S.filter) { s.focus(); s.setSelectionRange(S.filter.length, S.filter.length); }
  }
  globalThis.addEventListener?.('resize', () => { if (active()) { fit(); scrollEnd(); } });
  let timer = null, beat = 0;
  function tick() {
    if (!me()) return;
    beat++;
    if (active() && !document.hidden) { if (S.open) { loadRoom(true); if (beat % 4 === 0) loadRooms(); } else loadRooms(); }
    else if (beat % (managerMode() ? 2 : 6) === 0) loadRooms();      // badge for the tab bar while on other screens
  }
  function start() { clearInterval(timer); timer = setInterval(tick, 2500); timer?.unref?.(); loadRooms(); }
  function stop() { clearInterval(timer); timer = null; reset(); }
  const actions = {
    open: openRoom, back, reload: () => { S.error = ''; loadRooms(); },
    filter: v => { S.filter = String(v || ''); const rows = el('wa-rows'); if (rows) { const host = el('wa-host'); host.innerHTML = listMarkup(); mounted(false); } },
    typing: t => { S.drafts[S.open] = t.value; grow(t); },
    sendNow: () => { const i = el('wa-input'); if (!i) return; const v = i.value; if (!v.trim()) return; i.value = ''; grow(i); S.drafts[S.open] = ''; send(v); i.focus(); },
    quick: text => send(text),
    retry: cid => { const p = S.pending.find(x => x.cid === cid && x.failed); if (p) send(p.text, p); }
  };
  return { view, mounted, start, stop, actions, helplineButton, unread: () => S.unread, state: S };
}
