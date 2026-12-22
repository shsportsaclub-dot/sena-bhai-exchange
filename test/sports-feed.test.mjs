// Other sports from ESPN's free public scoreboards: rows, side menu and score page (run against local copies of the scoreboard JSON; no network).
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import http from 'node:http'; import { spawn } from 'node:child_process'; import os from 'node:os'; import path from 'node:path';
import { rowsFrom, createSportsFeed, NO_FREE_FEED } from '../sports-feed.mjs';
const fx = n => JSON.parse(fs.readFileSync(new URL('./fixtures/espn/' + n, import.meta.url), 'utf8'));
test('scoreboard rows: football home left, tennis players with set scores, finished games kept with the winner', () => {
  const f = rowsFrom('football', fx('soccer-eng.1.json'));
  assert.equal(f.length, 2); assert.deepEqual([f[0].teams[0].n, f[0].teams[1].n, f[0].teams[0].score, f[0].teams[1].score, f[0].live], ['Arsenal', 'Chelsea', 2, 1, true]);
  assert.equal(f[0].id, 'x:football:704501'); assert.equal(f[0].league, 'English Premier League'); assert.equal(f[1].live, false);
  const t = rowsFrom('tennis', fx('tennis-atp.json'))[0];
  assert.deepEqual([t.teams[0].n, t.teams[1].n], ['Carlos Alcaraz', 'Jannik Sinner']); assert.deepEqual(t.teams[0].score, [6, 4, 3]); assert.equal(t.league, "United Cup · Men's Singles"); assert.equal(t.live, true);
  const b = rowsFrom('basketball', fx('basketball-nba.json'))[0];
  assert.deepEqual([b.ended, b.teams[0].winner, b.teams[0].score], [true, true, 112]);
  assert.ok(NO_FREE_FEED.includes('badminton') && NO_FREE_FEED.includes('kabaddi'), 'sports with no free live source are named, not faked');
});
test('feed: one bad league does not hide the others, and answers from cache while refreshing', async () => {
  let calls = 0; const fetchImpl = async u => { calls++; if (/esp\.1/.test(u)) throw Error('down'); if (/eng\.1/.test(u)) return new Response(JSON.stringify(fx('soccer-eng.1.json'))); return new Response('{"events":[]}'); };
  let t = Date.parse('2026-12-21T17:00:00Z'); const F = createSportsFeed({ fetchImpl, now: () => t });
  const all = await F.all(); assert.equal(all.football.length, 2);
  const later = Date.parse('2027-02-01T00:00:00Z'); assert.deepEqual((await createSportsFeed({ fetchImpl, now: () => later }).all()).football.map(m => m.id), ['x:football:704501'], 'only the live one stays; stale fixtures are left out');
  const early = Date.parse('2026-12-01T00:00:00Z'); assert.deepEqual((await createSportsFeed({ fetchImpl, now: () => early }).all()).football.map(m => m.id), ['x:football:704501'], 'fixtures more than a week away are left out'); assert.equal(all.football[0].live, true, 'live first');
  const n = calls; await F.all(); assert.equal(calls, n, 'cached for a minute');
  assert.equal((await F.find('x:football:704501')).teams[0].n, 'Arsenal');
});
test('server: side menu lists every sport with competitions, the score page and Live TV options work for other sports', async () => {
  const files = { '/soccer/eng.1/scoreboard': 'soccer-eng.1.json', '/tennis/atp/scoreboard': 'tennis-atp.json', '/basketball/nba/scoreboard': 'basketball-nba.json' };
  const fake = http.createServer((q, r) => { const f = files[q.url]; r.writeHead(f ? 200 : 404, { 'content-type': 'application/json' }); r.end(f ? fs.readFileSync(new URL('./fixtures/espn/' + f, import.meta.url)) : '{}'); });
  await new Promise(r => fake.listen(0, '127.0.0.1', r));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sbs-')), port = 8794;
  const srv = spawn('node', ['server.js'], { cwd: new URL('..', import.meta.url).pathname, env: { ...process.env, SENA_WHATSAPP_LOGIN: "0", PORT: String(port), DATA_FILE: path.join(dir, 'sb.json'), DATABASE_URL: '', FEED_URL: 'http://127.0.0.1:1', SENA_SPORTS_BASE: 'http://127.0.0.1:' + fake.address().port, IPTV_PLAYLISTS: 'https://127.0.0.1:1/none.m3u', WATCH_GUIDE_WAIT_MS: '800' }, stdio: 'ignore' });
  const B = 'http://127.0.0.1:' + port;
  try {
    let j; for (let i = 0; i < 40; i++) { try { j = await (await fetch(B + '/api/sports')).json(); if (j.sports) break; } catch {} await new Promise(r => setTimeout(r, 250)); }
    assert.deepEqual(j.sports.map(s => s.id), ['cricket', 'football', 'tennis', 'basketball', 'hockey', 'rugby', 'baseball']);
    const fb = j.sports.find(s => s.id === 'football'); assert.equal(fb.leagues[0].league, 'English Premier League'); assert.deepEqual(fb.leagues[0].matches.map(m => [m.t, m.live]), [['ARS v CHE', true], ['LIV v EVE', false]]);
    assert.equal(j.sports.find(s => s.id === 'tennis').leagues[0].matches[0].t, 'C. Alcaraz v J. Sinner');
    const m = await (await fetch(B + '/api/sport-match?id=' + encodeURIComponent('x:football:704501'))).json(); assert.equal(m.match.teams[1].n, 'Chelsea');
    assert.equal((await fetch(B + '/api/sport-match?id=x:football:999')).status, 404);
    const w = await (await fetch(B + '/api/watch-options?id=' + encodeURIComponent('x:football:704501'))).json();
    assert.equal(w.ok, true); assert.ok(w.official.some(o => /Star Sports|JioHotstar/.test(o.name)), 'official broadcaster for the Premier League in India');
    assert.ok(!w.play.some(p => p.kind === 'demo'), 'never a demo video');
  } finally { srv.kill(); fake.close(); }
});
