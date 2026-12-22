// Password login without WhatsApp approval, and the chat auto-reply bot.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { detectLang, botReply, DEFAULT_FAQ, pointsIn } from '../chat-bot.mjs';

test('the bot finds the language of a message', () => {
  for (const [text, lang] of [['Hi', 'en'], ['నాకు పాయింట్లు కావాలి', 'te'], ['naku points kavali', 'te-latn'], ['मुझे पॉइंट्स चाहिए', 'hi'], ['mujhe points chahiye', 'hi-latn'],
    ['எனக்கு பாயிண்ட் வேண்டும்', 'ta'], ['ನನಗೆ ಪಾಯಿಂಟ್ ಬೇಕು', 'kn'], ['എനിക്ക് പോയിന്റ് വേണം', 'ml'], ['আমার পয়েন্ট দরকার', 'bn'], ['मला पॉइंट्स हवे आहेत', 'mr'], ['મારે પોઇન્ટ્સ જોઈએ છે', 'gu']])
    assert.equal(detectLang(text), lang, text);
  assert.equal(pointsIn('1,500 points'), 1500); assert.equal(pointsIn('2k'), 2000); assert.equal(pointsIn('१०००'), 1000); assert.equal(pointsIn('abc'), null);
  const s = { enabled: true, faq: DEFAULT_FAQ }, mgr = { id: 'ravi', name: 'Ravi' };
  const te = botReply({ msgs: [] }, s, 'హాయ్', mgr);
  assert.equal(te.lang, 'te'); assert.equal(te.replies[0].options.length, 5); assert.match(te.replies[0].options[1], /రీఫిల్/);
  assert.match(botReply({ msgs: [] }, s, 'password marchipoyanu', mgr).replies[0].text, /Mee Admin/);
  assert.match(botReply({ msgs: [] }, s, 'पासवर्ड भूल गया', mgr).replies[0].text, /एडमिन/);
  const unknown = botReply({ msgs: [] }, s, 'what is the weather', mgr);
  assert.equal(unknown.replies[0].handover, true);
  assert.equal(botReply({ msgs: [{ from: 'ravi', at: Date.now() - 1000 }] }, s, 'what is the weather', mgr), null, 'no hand-over note while the Admin is replying');
  for (const t of ['hi', '2', '3', 'Hi', '4']) assert.ok(!/upi|bank|₹|rs\.?\s?\d|pay /i.test(JSON.stringify(botReply({ msgs: [], bot: { step: 'menu', lang: 'en', at: Date.now() } }, s, t, mgr))), 'no money words in the bot');
});

test('WhatsApp OTP is retired while password login and chat bot remain', async () => {
  const d = await mkdtemp(join(tmpdir(), 'sb-wa-'));
  const port = 15000 + Math.floor(Math.random() * 20000);
  const app = spawn(process.execPath, ['server.js'], { env: { ...process.env, SENA_WHATSAPP_LOGIN: '1', PORT: String(port), DATABASE_URL: '', DATA_FILE: join(d, 'state.json'), FEED_URL: 'http://127.0.0.1:1' }, stdio: 'ignore' });
  const call = async (path, token, body, status = 200) => {
    const res = await fetch('http://127.0.0.1:' + port + path, { method: body ? 'POST' : 'GET', headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const j = await res.json(); assert.equal(res.status, status, path + ' ' + JSON.stringify(j)); return j;
  };
  try {
    for (let i = 0; i < 80; i++) { try { await call('/health'); break; } catch (e) { if (i === 79) throw e; await delay(50); } }
    const s = (await call('/api/setup', null, { id: 'owner1', password: 'OwnerPass123', name: 'Boss' })).token;
    // Super Admin: no WhatsApp check, so the owner can always get in.
    assert.ok((await call('/api/login', null, { id: 'owner1', password: 'OwnerPass123', device: 'superphone00000001' })).token);
    await call('/api/admin/my-whatsapp', s, { mobile: '9111122222' });
    await call('/api/admin/create', s, { id: 'ravi', name: 'Ravi', role: 'admin', password: 'SecurePass123', mobile: '9876543210' });

    // Admin logs in on a new device without WA approval, even with the old env flag set.
    const first = await call('/api/login', null, { id: 'ravi', password: 'SecurePass123', device: 'ravi-phone-0000000001' });
    const a = first.token; assert.ok(a, 'admin gets a session directly');
    assert.equal(first.needsWhatsApp, undefined);
    assert.equal((await call('/api/me', a)).me.id, 'ravi');
    assert.ok((await call('/api/login', null, { id: 'ravi', password: 'SecurePass123', device: 'ravi-laptop-000000001' })).token);
    await call('/api/login', null, { id: 'ravi', password: 'wrong' }, 401);
    await call('/api/whatsapp-check', null, { ticket: 'obsolete', device: 'ravi-phone-0000000001' }, 410);
    await call('/api/admin/whatsapp-login', s, { id:'obsolete', action:'approve', code:'123456' }, 410);
    const reqs=await call('/api/admin/whatsapp-logins', s);
    assert.equal(reqs.enabled,false); assert.deepEqual(reqs.requests,[]);
    assert.ok(!(await call('/api/chat/room?id=owner1~ravi',s)).msgs.some(m=>m.request?.kind==='login'));

    await call('/api/admin/create', a, { id: 'kiran', name: 'Kiran', role: 'user', password: 'Player123', mobile: '9000011111' });
    const kq=await call('/api/login',null,{id:'kiran',password:'Player123',device:'kiran-phone-00000001'});
    const k=kq.token; assert.ok(k);
    assert.equal(kq.needsWhatsApp,undefined);
    assert.ok((await call('/api/login',null,{id:'kiran',password:'Player123',device:'kiran-another-phone-002'})).token);
    // The pre-existing on-screen browser PIN remains separate from WhatsApp.
    assert.equal((await call('/api/login',null,{id:'kiran',password:'Player123',flow:'browser'})).needsPin,true);
    const pin=await call('/api/login',null,{id:'kiran',password:'Player123',flow:'browser',generatePin:true});
    assert.ok((await call('/api/login',null,{id:'kiran',password:'Player123',flow:'browser',pin:pin.pin,pinTicket:pin.pinTicket})).token);
    assert.ok(!(await call('/api/chat/rooms',s)).rooms.some(r=>r.id==='ravi~kiran'));
    assert.ok(!(await call('/api/chat/room?id=ravi~kiran',a)).msgs.some(m=>m.request?.kind==='login'));

    // The bot: Hi in Telugu opens the menu; Refills asks for points and hands the request to the Admin.
    const room = 'ravi~kiran';
    await call('/api/chat/send', k, { room, text: 'నమస్తే', cid: 'hello0001' });
    let v = await call('/api/chat/room?id=' + room, k);
    const menu = v.msgs.at(-1);
    assert.equal(menu.bot, true); assert.equal(menu.lang, 'te'); assert.equal(menu.options.length, 5);
    assert.equal(v.quick.length, 5); assert.match(v.quick[0], /కొత్త అకౌంట్/);
    await call('/api/chat/send', k, { room, text: menu.options[1], cid: 'option002' });
    await call('/api/chat/send', k, { room, text: '1500', cid: 'points003' });
    v = await call('/api/chat/room?id=' + room, k);
    const req = v.msgs.at(-1);
    assert.deepEqual(req.request, { kind: 'refill', points: 1500 }); assert.match(req.text, /1,500 పాయింట్లు/);
    assert.equal((await call('/api/chat/rooms', a)).rooms.find(r => r.id === room).unread >= 1, true);
    // Hindi in English letters gets Hindi in English letters.
    await call('/api/chat/send', k, { room, text: 'mujhe password bhool gaya', cid: 'hindi0004' });
    assert.match((await call('/api/chat/room?id=' + room, k)).msgs.at(-1).text, /Aapke Admin/);

    // Admin edits the Telugu answer; the Player gets the edited one.
    const cfg = await call('/api/admin/bot', a);
    cfg.faq.find(f => f.id === 'points').a.te = 'మా అడ్మిన్ రవి పాయింట్లు జోడిస్తారు.';
    await call('/api/admin/bot', a, { enabled: true, faq: cfg.faq });
    await call('/api/chat/send', k, { room, text: 'నాకు పాయింట్లు కావాలి', cid: 'telugu005' });
    assert.equal((await call('/api/chat/room?id=' + room, k)).msgs.at(-1).text, 'మా అడ్మిన్ రవి పాయింట్లు జోడిస్తారు.');
    await call('/api/admin/bot', a, { enabled: false });
    await call('/api/chat/send', k, { room, text: 'హాయ్', cid: 'hello0006' });
    assert.equal((await call('/api/chat/room?id=' + room, k)).msgs.at(-1).bot, undefined, 'bot off: no auto-reply');

    // Changing a contact number must not bring the retired OTP gate back.
    await call('/api/admin/account-mobile', a, { id: 'kiran', mobile: '9000099999' });
    assert.ok((await call('/api/login', null, { id: 'kiran', password: 'Player123' })).token);
  } finally { app.kill(); await rm(d, { recursive: true, force: true }); }
});
