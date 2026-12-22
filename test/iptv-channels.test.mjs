// IP TV channels: the m3u reader, the paid-channel screen, link checks and the Super Admin routes (no network).
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import http from 'node:http'; import { spawn } from 'node:child_process'; import os from 'node:os'; import path from 'node:path';
import { parseM3U, screenImport, streamUrl, channelList, channelById, TEST_CHANNELS, IMPORT_LIMIT } from '../iptv-channels.mjs';

const M3U = `#EXTM3U
#EXTINF:-1 tvg-logo="https://example.org/a.png" group-title="Sports",Club TV
https://cdn.example.org/club/index.m3u8
#EXTINF:-1 group-title="Sports",Star Sports 1 HD
https://bad.example.org/star/index.m3u8
#EXTINF:-1,Plain http
http://cdn.example.org/plain/index.m3u8
#EXTINF:-1,Club TV again
https://cdn.example.org/club/index.m3u8
#EXTINF:-1,Local box
https://192.168.1.5/live/index.m3u8
#EXTINF:-1 group-title="News",Town News
https://news.example.org/live/master.m3u8?lang=en
`;

test('m3u reader keeps name, logo, group and link', () => {
  const e = parseM3U(M3U);
  assert.equal(e.length, 6);
  assert.deepEqual(e[0], { name: 'Club TV', logo: 'https://example.org/a.png', group: 'Sports', url: 'https://cdn.example.org/club/index.m3u8' });
  assert.equal(e[5].group, 'News');
});

test('import screen: paid channels, bad links and copies are left out with the reason', () => {
  const { ok, skipped } = screenImport(parseM3U(M3U));
  assert.deepEqual(ok.map(c => c.name), ['Club TV', 'Town News']);
  const why = Object.fromEntries(skipped.map(s => [s.name, s.reason]));
  assert.match(why['Star Sports 1 HD'], /paid channel/);
  assert.match(why['Plain http'], /link/);
  assert.match(why['Local box'], /link/);
  assert.match(why['Club TV again'], /twice/);
  for (const n of ['Sony Ten 1', 'Willow HD', 'JioHotstar Cricket', 'Sky Sports Main Event', 'beIN Sports 1', 'PTV Sports'])
    assert.equal(screenImport([{ name: n, url: 'https://x.example.org/a.m3u8' }]).ok.length, 0, n);
});

test('import screen: up to 300 channels in one go; paid names stay out even in a big playlist', () => {
  assert.equal(IMPORT_LIMIT, 300);
  const big = Array.from({ length: 350 }, (_, i) => ({ name: 'Club ' + i, url: `https://cdn.example.org/c${i}/index.m3u8` }));
  big.splice(10, 0, { name: 'Star Sports 1 HD', url: 'https://cdn.example.org/star/index.m3u8' }, { name: 'Plain', url: 'http://cdn.example.org/p.m3u8' });
  const { ok, skipped } = screenImport(big);
  assert.equal(ok.length, 300);
  assert.ok(!ok.some(c => /star/i.test(c.name)), 'paid channel is not imported');
  assert.ok(skipped.some(x => x.name === 'Star Sports 1 HD' && x.paid && /by hand/.test(x.reason)));
  assert.ok(skipped.some(x => x.name === 'Plain' && /https \.m3u8/.test(x.reason)));
  assert.equal(skipped.filter(x => /more than 300/.test(x.reason)).length, 50);
  assert.match(screenImport(big, 5).skipped.at(-1).reason, /full/);
});

test('stream links: https and .m3u8 only, no passwords or private addresses', () => {
  assert.equal(streamUrl('https://cdn.example.org/a/index.m3u8'), 'https://cdn.example.org/a/index.m3u8');
  assert.ok(streamUrl('https://cdn.example.org/a/index.m3u8?token=1'));
  for (const bad of ['http://cdn.example.org/a.m3u8', 'https://u:p@cdn.example.org/a.m3u8', 'https://cdn.example.org/a.mp4', 'https://127.0.0.1/a.m3u8', 'https://10.0.0.2/a.m3u8', 'https://localhost/a.m3u8', 'javascript:alert(1)', ''])
    assert.ok(!streamUrl(bad), bad);
});

test('channel list: test channels always there and marked, own channels after them, links kept server side', () => {
  const db = { iptv: { channels: { c1: { id: 'c1', name: 'Club TV', url: 'https://cdn.example.org/club/index.m3u8', group: 'Sports' } } } };
  const list = channelList(db);
  assert.equal(list.length, TEST_CHANNELS.length + 1);
  assert.ok(list.slice(0, TEST_CHANNELS.length).every(c => c.test));
  assert.equal(list.at(-1).name, 'Club TV'); assert.equal(list.at(-1).test, false);
  assert.ok(list.every(c => !('url' in c)), 'the list never carries stream links');
  assert.equal(channelById(db, 'c1').url, 'https://cdn.example.org/club/index.m3u8');
  assert.equal(channelById(db, 'nope'), null);
});

test('server: Super Admin adds, imports and attaches channels; the match Live TV plays the attached channel first', async () => {
  const files = { '/soccer/eng.1/scoreboard': 'soccer-eng.1.json' };
  const fake = http.createServer((q, r) => {
    if (q.url === '/list.m3u') { r.writeHead(200, { 'content-type': 'audio/x-mpegurl' }); return r.end(M3U); }
    const f = files[q.url]; r.writeHead(f ? 200 : 404, { 'content-type': 'application/json' }); r.end(f ? fs.readFileSync(new URL('./fixtures/espn/' + f, import.meta.url)) : '{}');
  });
  await new Promise(r => fake.listen(0, '127.0.0.1', r));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sbi-')), port = 17000 + Math.floor(Math.random() * 20000);
  const srv = spawn('node', ['server.js'], { cwd: new URL('..', import.meta.url).pathname, stdio: 'ignore', env: { ...process.env, SENA_WHATSAPP_LOGIN: "0", PORT: String(port), DATA_FILE: path.join(dir, 'sb.json'), DATABASE_URL: '', FEED_URL: 'http://127.0.0.1:1', SENA_SPORTS_BASE: 'http://127.0.0.1:' + fake.address().port, IPTV_PLAYLISTS: 'https://127.0.0.1:1/none.m3u', WATCH_GUIDE_WAIT_MS: '800' } });
  const B = 'http://127.0.0.1:' + port;
  const call = async (p, token, body, status = 200) => {
    const r = await fetch(B + p, { method: body ? 'POST' : 'GET', headers: { ...(token ? { authorization: 'Bearer ' + token } : {}), 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const j = await r.json(); assert.equal(r.status, status, p + ' ' + JSON.stringify(j)); return j;
  };
  try {
    for (let i = 0; i < 60; i++) { try { await fetch(B + '/health'); break; } catch { await new Promise(r => setTimeout(r, 100)); } }
    const s = (await call('/api/setup', null, { id: 'owner1', password: 'OwnerPass123' })).token;
    await call('/api/admin/create', s, { id: 'admin1', role: 'admin', password: 'SecurePass123', mobile: '9000300073' });
    await call('/api/admin/create', s, { id: 'player1', role: 'user', password: 'SecurePass123', mobile: '9000300074' });
    const a = (await call('/api/login', null, { id: 'admin1', password: 'SecurePass123' })).token;
    const u = (await call('/api/login', null, { id: 'player1', password: 'SecurePass123' })).token;

    await call('/api/iptv/channels', null, undefined, 401);
    assert.ok((await call('/api/iptv/channels', u)).channels.every(c => c.test), 'only test channels at first');
    assert.match((await call('/api/iptv/channel?id=test-live', u)).channel.url, /^https:\/\/.+\.m3u8$/);
    await call('/api/admin/iptv', a, undefined, 403);
    await call('/api/admin/iptv/channel', u, { name: 'X', url: 'https://cdn.example.org/x.m3u8', authorized: true }, 403);

    await call('/api/admin/iptv/channel', s, { name: 'Club TV', url: 'https://cdn.example.org/club/index.m3u8' }, 400);
    await call('/api/admin/iptv/channel', s, { name: 'Club TV', url: 'http://cdn.example.org/club/index.m3u8', authorized: true }, 400);
    const club = (await call('/api/admin/iptv/channel', s, { name: 'Club TV', url: 'https://cdn.example.org/club/index.m3u8', group: 'Sports', authorized: true })).channel;

    await call('/api/admin/iptv/import', s, { text: M3U }, 400);
    const imp = await call('/api/admin/iptv/import', s, { text: M3U, authorized: true });
    assert.deepEqual(imp.added.map(c => c.name), ['Town News']);
    assert.ok(imp.skipped.some(x => /paid channel/.test(x.reason)));
    assert.ok(imp.skipped.some(x => x.name === 'Club TV' && /already/.test(x.reason)));
    assert.equal(imp.found, 6);
    await call('/api/admin/iptv/import', s, { url: 'http://127.0.0.1:' + fake.address().port + '/list.m3u', authorized: true }, 400);

    const list = (await call('/api/iptv/channels', u)).channels;
    assert.deepEqual(list.filter(c => !c.test).map(c => c.name), ['Club TV', 'Town News']);
    assert.ok(list.every(c => !c.url));

    const mid = 'x:football:704501';
    await call('/api/admin/iptv/link', s, { mid: 'x:nope', channel: club.id }, 404);
    await call('/api/admin/iptv/link', s, { mid, channel: 'test-live' }, 400);
    await call('/api/admin/iptv/link', a, { mid, channel: club.id }, 403);
    await call('/api/admin/iptv/link', s, { mid, channel: club.id });
    assert.equal((await call('/api/admin/iptv', s)).links[mid], club.id);
    const w = await call('/api/watch-options?id=' + encodeURIComponent(mid), u);
    assert.deepEqual([w.play[0].name, w.play[0].type, w.play[0].url], ['Club TV', 'hls', 'https://cdn.example.org/club/index.m3u8']);
    assert.ok(!w.play.some(p => p.test || p.kind === 'demo'), 'no test channel or demo in a match');

    // Default channel for all live matches: one of the Super Admin's own channels, set in one call
    const town = imp.added[0], later = 'x:football:704502';
    const watch = async id => (await call('/api/watch-options?id=' + encodeURIComponent(id), u)).play[0];
    assert.equal((await call('/api/admin/iptv', s)).defaultChannelId, null);
    await call('/api/admin/iptv/channel', a, { id: town.id, isDefault: true }, 403);
    await call('/api/admin/iptv/channel', s, { id: 'test-live', isDefault: true }, 404);
    await call('/api/admin/iptv/channel', s, { id: '__proto__', isDefault: true }, 404);
    assert.equal((await call('/api/admin/iptv/channel', s, { id: town.id, isDefault: true })).defaultChannelId, town.id);
    assert.equal((await call('/api/admin/iptv', s)).defaultChannelId, town.id);
    assert.equal((await watch(mid)).name, 'Club TV', 'a match with its own channel keeps it');
    await call('/api/admin/iptv/link', s, { mid, channel: '' });
    const d = await watch(mid);
    assert.deepEqual([d.name, d.type, d.url, d.default], ['Town News', 'hls', 'https://news.example.org/live/master.m3u8?lang=en', true], 'a live match with no channel plays the default');
    assert.notEqual((await watch(later))?.name, 'Town News', 'a match that has not started does not get the default');
    await call('/api/admin/iptv/link', s, { mid, channel: club.id });
    assert.equal((await watch(mid)).name, 'Club TV');
    const club2 = (await call('/api/admin/iptv/channel', s, { name: 'Club TV 2', url: 'https://cdn.example.org/club2/index.m3u8', authorized: true, isDefault: true })).channel;
    assert.equal(club2.isDefault, true);
    assert.equal((await call('/api/admin/iptv', s)).defaultChannelId, club2.id, 'saving a channel as default replaces the old default');
    await call('/api/admin/iptv/channel', s, { id: club2.id, isDefault: false });
    assert.equal((await call('/api/admin/iptv', s)).defaultChannelId, null, 'the default can be turned off');
    // the separate default route sets and clears it the same way
    await call('/api/admin/iptv/default', a, { channel: club2.id }, 403);
    await call('/api/admin/iptv/default', s, { channel: 'test-mux' }, 404);
    await call('/api/admin/iptv/default', s, { channel: 'nope' }, 404);
    assert.equal((await call('/api/admin/iptv/default', s, { channel: town.id })).defaultChannelId, town.id);
    assert.equal((await call('/api/admin/iptv', s)).defaultChannelId, town.id);
    assert.equal((await call('/api/admin/iptv/default', s, { channel: '' })).defaultChannelId, null);
    await call('/api/admin/iptv/default', s, { channel: club2.id });
    await call('/api/admin/iptv/channel', s, { id: club2.id, remove: true });
    assert.equal((await call('/api/admin/iptv', s)).defaultChannelId, null, 'removing the default channel clears the default');

    // Smart pick on a live match with no channel of its own: team or series, then sport, then default
    await call('/api/admin/iptv/link', s, { mid, channel: '' });
    await call('/api/admin/iptv/default', s, { channel: town.id });
    assert.deepEqual([(await watch(mid)).name, (await watch(mid)).auto], ['Town News', 'default']);
    await call('/api/admin/iptv/channel', s, { name: 'Soccer World', url: 'https://cdn.example.org/soccer/index.m3u8', authorized: true });
    assert.deepEqual([(await watch(mid)).name, (await watch(mid)).auto], ['Soccer World', 'sport'], 'the sport beats the default');
    await call('/api/admin/iptv/channel', s, { name: 'Arsenal Player', url: 'https://cdn.example.org/ars/index.m3u8', authorized: true });
    assert.deepEqual([(await watch(mid)).name, (await watch(mid)).auto], ['Arsenal Player', 'match'], 'a team channel beats the sport');
    assert.notEqual((await watch(later))?.name, 'Arsenal Player', 'a match that has not started gets nothing automatically');
    await call('/api/admin/iptv/link', s, { mid, channel: club.id });
    assert.equal((await watch(mid)).name, 'Club TV', 'the channel attached to the match still comes first');
    await call('/api/admin/iptv/default', s, { channel: '' });

    await call('/api/admin/iptv/channel', s, { id: club.id, remove: true });
    assert.equal((await call('/api/admin/iptv', s)).links[mid], undefined, 'removing a channel also takes it off its matches');
    assert.notEqual((await call('/api/watch-options?id=' + encodeURIComponent(mid), u)).play[0]?.name, 'Club TV');
  } finally { srv.kill(); fake.close(); }
});
