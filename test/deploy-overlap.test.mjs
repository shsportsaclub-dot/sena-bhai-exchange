// During a deploy the old and new servers run side by side on the same storage.
// An account made on the old one must log in on the new one, and nothing either saves is lost.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

test('account made on the old server logs in on the new one; conflicting saves keep both', async () => {
  const d = await mkdtemp(join(tmpdir(), 'sb-overlap-')), file = join(d, 'state.json');
  const start = () => { const port = 15000 + Math.floor(Math.random() * 20000); const p = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT: String(port), DATABASE_URL: '', DATA_FILE: file, FEED_URL: 'http://127.0.0.1:1' }, stdio: 'ignore' }); return { p, base: 'http://127.0.0.1:' + port }; };
  const call = async (srv, path, token, body, status = 200) => {
    const res = await fetch(srv.base + path, { method: body ? 'POST' : 'GET', headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const j = await res.json(); assert.equal(res.status, status, path + ' ' + JSON.stringify(j)); return j;
  };
  const ready = async srv => { for (let i = 0; i < 400; i++) { try { await call(srv, '/health'); return; } catch (e) { if (i === 399) throw e; await delay(50); } } };
  const oldS = start(); let newS;
  try {
    await ready(oldS);
    const s = (await call(oldS, '/api/setup', null, { id: 'owner1', password: 'OwnerPass123', name: 'Boss' })).token;
    await delay(500);
    newS = start(); await ready(newS);                       // new server loads the store now
    // The owner makes the Admin on the old server, which still answers for a moment.
    await call(oldS, '/api/admin/create', s, { id: 'seena', name: 'Seena', role: 'admin', password: 'SeenaPass123', mobile: '9876543210' });
    // Logging in on the new server works with the right password.
    const a = await call(newS, '/api/login', null, { id: 'seena', password: 'SeenaPass123' });
    assert.ok(a.token); assert.equal(a.me.id, 'seena');
    await call(newS, '/api/login', null, { id: 'seena', password: 'wrong-pass' }, 401);
    // The old server saves again (a Player), then the new server saves without having seen it.
    await call(oldS, '/api/admin/create', s, { id: 'kiran', name: 'Kiran', role: 'user', password: 'Kiran12345', mobile: '9000011111' });
    const first = await fetch(newS.base + '/api/admin/create', { method: 'POST', headers: { Authorization: 'Bearer ' + a.token, 'content-type': 'application/json' }, body: JSON.stringify({ id: 'ravi', name: 'Ravi', role: 'user', password: 'Ravi123456', mobile: '9000022222' }) });
    if (first.status !== 200) {
      assert.equal(first.status, 503, 'a conflicting save asks to try again');
      await call(newS, '/api/admin/create', a.token, { id: 'ravi', name: 'Ravi', role: 'user', password: 'Ravi123456', mobile: '9000022222' });
    }
    const saved = JSON.parse(await readFile(file, 'utf8'));
    assert.ok(saved.users.kiran && saved.users.ravi && saved.users.seena, 'nothing either server saved is lost');
    // New server keeps working after the conflict: changes are not disabled.
    assert.ok((await call(newS, '/api/login', null, { id: 'kiran', password: 'Kiran12345', flow: 'api' })).token);
    await call(newS, '/api/admin/create', a.token, { id: 'sita', name: 'Sita', role: 'user', password: 'Sita123456', mobile: '9000033333' });
  } finally { oldS.p.kill(); newS?.p.kill(); await rm(d, { recursive: true, force: true }); }
});
