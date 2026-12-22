// Chat rooms between each account and its Admin, the Helpline cycle, and Admin sessions that stay signed in.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import crypto from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { tickState, safeWhatsApp } from '../public/chat.mjs';

test('chat ticks and WhatsApp links', () => {
  assert.equal(tickState({ from: 'a', at: 5 }, 'a', 0, 0), 'sent');
  assert.equal(tickState({ from: 'a', at: 5 }, 'a', 6, 0), 'delivered');
  assert.equal(tickState({ from: 'a', at: 5 }, 'a', 6, 5), 'seen');
  assert.equal(tickState({ from: 'b', at: 5 }, 'a', 6, 5), '');
  assert.equal(tickState({ from: 'a', at: 5, pending: true }, 'a', 9, 9), 'pending');
  assert.equal(safeWhatsApp('https://wa.me/919876543210?text=Hi%20there'), 'https://wa.me/919876543210?text=Hi%20there');
  assert.equal(safeWhatsApp('https://evil.example/919876543210'), null);
  assert.equal(safeWhatsApp('javascript:alert(1)'), null);
});

test('chat rooms, helpline cycle and permanent Admin sign-in', async () => {
  const d = await mkdtemp(join(tmpdir(), 'sb-chat-'));
  const port = 15000 + Math.floor(Math.random() * 20000);
  const start = () => spawn(process.execPath, ['server.js'], { env: { ...process.env, SENA_WHATSAPP_LOGIN: "0", PORT: String(port), DATABASE_URL: '', DATA_FILE: join(d, 'state.json'), FEED_URL: 'http://127.0.0.1:1' }, stdio: 'ignore' });
  let app = start();
  const stop = async () => { const old = app; if (old.exitCode === null && old.signalCode === null) { const exited = new Promise(r => old.once('exit', r)); old.kill(); await exited; } };
  const call = async (path, token, body, status = 200) => {
    const res = await fetch('http://127.0.0.1:' + port + path, { method: body ? 'POST' : 'GET', headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const j = await res.json(); assert.equal(res.status, status, path + ' ' + JSON.stringify(j)); return j;
  };
  const ready = async () => { for (let i = 0; i < 80; i++) { try { await call('/health'); return; } catch (e) { if (i === 79) throw e; await delay(50); } } };
  try {
    await ready();
    const s = (await call('/api/setup', null, { id: 'owner1', password: 'OwnerPass123', name: 'Boss' })).token;
    // Super Admin creates an Admin with a mobile: that number is the Admin's WhatsApp Helpline.
    await call('/api/admin/create', s, { id: 'ravi', name: 'Ravi', role: 'admin', password: 'SecurePass123', mobile: '9876543210' });
    const a = (await call('/api/login', null, { id: 'ravi', password: 'SecurePass123' })).token;
    await call('/api/admin/create', a, { id: 'kiran', name: 'Kiran', role: 'user', password: 'Player123', mobile: '9000011111' });
    await call('/api/admin/create', a, { id: 'sita', name: 'Sita', role: 'user', password: 'Player123', mobile: '9000300040' });
    await call('/api/admin/create', s, { id: 'direct', name: 'Direct', role: 'user', password: 'Player123', mobile: '9000300041' });
    const k = (await call('/api/login', null, { id: 'kiran', password: 'Player123' })).token;
    const si = (await call('/api/login', null, { id: 'sita', password: 'Player123' })).token;

    // The room is ready straight after the account is made: no message needed first.
    const kr = await call('/api/chat/rooms', k);
    assert.equal(kr.rooms.length, 1);
    const room = kr.rooms[0];
    assert.equal(room.id, 'ravi~kiran');
    assert.equal(room.peer.name, 'Ravi');
    assert.equal(room.mine, true);
    assert.match(room.last.text, /Chat ready with Ravi/);
    const help = new URL(room.whatsapp);
    assert.equal(help.origin + help.pathname, 'https://wa.me/919876543210');
    assert.match(help.searchParams.get('text'), /Sena Bhai/);
    assert.equal(kr.helplineUrl, room.whatsapp);

    // Admin sees every one of their players; Super Admin sees Admins and their own direct players only.
    const ar = await call('/api/chat/rooms', a);
    assert.deepEqual(ar.rooms.map(r => r.id).sort(), ['owner1~ravi', 'ravi~kiran', 'ravi~sita']);
    assert.equal(ar.rooms.find(r => r.id === 'ravi~kiran').whatsapp, 'https://wa.me/919000011111');
    assert.equal(ar.rooms.find(r => r.id === 'ravi~sita').whatsapp, 'https://wa.me/919000300040');
    const sr = await call('/api/chat/rooms', s);
    assert.deepEqual(sr.rooms.map(r => r.id).sort(), ['owner1~direct', 'owner1~ravi']);

    // Both ways, with unread counts and ticks.
    const m1 = (await call('/api/chat/send', k, { room: 'ravi~kiran', text: '  Hi Ravi, add points please  ', cid: 'abc123xyz' })).msg;
    assert.equal(m1.text, 'Hi Ravi, add points please');
    const dup = await call('/api/chat/send', k, { room: 'ravi~kiran', text: 'Hi Ravi, add points please', cid: 'abc123xyz' });
    assert.equal(dup.duplicate, true);
    assert.equal((await call('/api/chat/rooms', a)).unread, 1);
    let kv = await call('/api/chat/room?id=ravi~kiran', k);
    assert.equal(kv.msgs.filter(m => !m.sys && !m.bot).length, 1);
    assert.ok(kv.msgs.some(m => m.bot && /demo points/.test(m.text)), 'auto-reply answered the points question');
    assert.equal(kv.peerSeen, 0);
    const av = await call('/api/chat/room?id=ravi~kiran', a);
    assert.equal(av.room.peer.id, 'kiran');
    assert.equal((await call('/api/chat/rooms', a)).unread, 0, 'opening the room marks it read');
    kv = await call('/api/chat/room?id=ravi~kiran', k);
    assert.ok(kv.peerSeen >= m1.at, 'blue ticks once the Admin opened it');
    await call('/api/chat/send', a, { room: 'ravi~kiran', text: 'Done 👍 1000 points added', cid: 'reply0001' });
    assert.equal((await call('/api/chat/rooms', k)).unread, 1);
    assert.equal((await call('/api/chat/room?id=ravi~kiran', k)).msgs.at(-1).text, 'Done 👍 1000 points added');

    // Nobody else can read or write the room.
    await call('/api/chat/room?id=ravi~kiran', si, undefined, 404);
    await call('/api/chat/room?id=ravi~kiran', s, undefined, 404);
    await call('/api/chat/send', si, { room: 'ravi~kiran', text: 'hello' }, 404);
    await call('/api/chat/send', k, { room: 'owner1~kiran', text: 'hello' }, 404);
    await call('/api/chat/send', k, { room: 'ravi~kiran', text: '   ' }, 400);
    await call('/api/chat/send', k, { room: 'ravi~kiran', text: 'x'.repeat(1001) }, 400);
    await call('/api/chat/rooms', null, undefined, 401);

    // Helpline cycle: WhatsApp unavailable pauses the panel and the Helpline; a new number reactivates both.
    await call('/api/admin/whatsapp-status', s, { id: 'ravi', action: 'suspend' });
    assert.equal((await call('/api/chat/rooms', k)).rooms[0].whatsapp, null);
    assert.equal((await call('/api/me', k)).helplineUrl, null);
    await call('/api/admin/users', a, undefined, 423);
    // The paused Admin can still chat with the Super Admin about it.
    await call('/api/chat/send', a, { room: 'owner1~ravi', text: 'My WhatsApp got blocked', cid: 'blocked01' });
    assert.equal((await call('/api/chat/rooms', s)).unread, 1);
    await call('/api/admin/helpline-recovery', a, { mobile: '9123456780' });
    await call('/api/admin/whatsapp-status', s, { id: 'ravi', action: 'approve', mobile: '+919123456780' });
    const after = await call('/api/chat/rooms', k);
    assert.equal(new URL(after.rooms[0].whatsapp).pathname, '/919123456780');
    assert.equal(new URL((await call('/api/me', k)).helplineUrl).pathname, '/919123456780');
    assert.match((await call('/api/chat/room?id=ravi~kiran', k)).msgs.at(-1).text, /Helpline WhatsApp number updated/);

    // Everyone stays signed in past the old 1-hour idle limit, and after a restart, until Logout.
    const old = Date.now() - 3 * 3600e3;
    const forge = (id, secret, pwVersion = 0) => { const p = Buffer.from(JSON.stringify({ id, t: old, a: old, v: pwVersion })).toString('base64url'); return p + '.' + crypto.createHmac('sha256', secret).update(p).digest('base64url'); };
    await stop(); app = start(); await ready();
    const saved = JSON.parse(await readFile(join(d, 'state.json'), 'utf8'));
    assert.equal(saved.chats['ravi~kiran'].msgs.filter(m => !m.sys && !m.bot).length, 2, 'messages kept after a restart');
    assert.equal((await call('/api/me', forge('ravi', saved.secret))).me.id, 'ravi');
    assert.equal((await call('/api/me', forge('owner1', saved.secret))).expiresAt, null);
    assert.equal((await call('/api/me', forge('kiran', saved.secret))).me.id, 'kiran', 'Players stay signed in too');
    assert.equal((await call('/api/me', a)).me.id, 'ravi', 'same device token works after restart');
    const act = await call('/api/session/activity', a, {});
    assert.equal(act.expiresAt, null);
    assert.equal((await call('/api/session/activity', k, {})).expiresAt, null);
    // Blocking still ends an Admin session at once.
    await call('/api/admin/block', s, { id: 'ravi', blocked: true });
    await call('/api/me', a, undefined, 401);
  } finally { await stop(); await rm(d, { recursive: true, force: true }); }
});

test('chat alert plays a short original chime and vibration only for new unread messages',async()=>{
 const {createChatAlert}=await import('../public/chat.mjs');
 const calls=[]; const param={setValueAtTime(){},exponentialRampToValueAtTime(){}};
 const ctx={state:'running',currentTime:1,destination:{},createGain:()=>({gain:param,connect(){}}),
   createOscillator:()=>({frequency:param,connect(){},start(){calls.push('tone')},stop(){}})};
 const alert=createChatAlert({makeAudio:()=>ctx,vibrate:()=>calls.push('vibrate'),visible:()=>true});
 alert.unlock();
 alert.notify(1,0); alert.notify(1,1); alert.notify(0,1);
 assert.deepEqual(calls,['vibrate','tone','tone']);
});
