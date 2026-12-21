// Watch live guide: official broadcasters, YouTube live matching, free-TV playlist screening, health check and fallback.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { officialFor, hostOf, describe, parseM3U, screen, iptvFor, youtubeFor, parseLivePage, createWatchGuide, DEMO_FEED } from '../watch-guide.mjs';

const names = l => l.map(x => x.name);
const india = { key: 'w1', sport: 'cricket', series: 'Sri Lanka tour of India, 2026', teams: [{ name: 'India', short: 'IND' }, { name: 'Sri Lanka', short: 'SL' }] };

test('host country comes from the series name', () => {
  assert.equal(hostOf(describe(india)), 'india');
  assert.equal(hostOf(describe({ series: 'India tour of England, 2026' })), 'england');
});
test('official broadcasters by competition and country', () => {
  assert.deepEqual(names(officialFor(india, 'IN')), ['JioHotstar', 'Star Sports', 'DD Sports (free, DD Free Dish)']);
  assert.deepEqual(names(officialFor({ sport: 'cricket', series: 'India tour of England, 2026', teams: [{ name: 'England' }, { name: 'India' }] }, 'IN')).slice(0, 2), ['Sony LIV', 'Sony Sports Network']);
  assert.deepEqual(names(officialFor({ sport: 'cricket', series: 'Big Bash League 2026-27', teams: [{ name: 'Perth Scorchers' }, { name: 'Sydney Sixers' }] }, 'IN')), ['FanCode']);
  assert.deepEqual(names(officialFor({ sport: 'kabaddi', series: 'Pro Kabaddi League 2026', teams: [{ name: 'Telugu Titans' }, { name: 'Patna Pirates' }] }, 'IN')), ['JioHotstar', 'Star Sports']);
  assert.deepEqual(names(officialFor({ sport: 'badminton', series: 'BWF World Tour Finals 2026', teams: [{ name: 'Lakshya Sen' }, { name: 'Viktor Axelsen' }] }, 'IN')), ['JioHotstar', 'BWF TV on YouTube']);
  assert.deepEqual(names(officialFor({ sport: 'football', series: 'Premier League', teams: [{ name: 'Arsenal' }, { name: 'Chelsea' }] }, 'IN')), ['JioHotstar', 'Star Sports']);
  assert.deepEqual(officialFor({ sport: 'cricket', series: 'Nepal Premier League', teams: [{ name: 'A' }, { name: 'B' }] }, 'IN'), []);
  // outside India only the worldwide entries show
  assert.deepEqual(names(officialFor(india, 'GB')), []);
});
test('admin overrides come first, per match and per series', () => {
  const o = { match: { w1: [{ name: 'Test App', url: 'https://example.com', kind: 'app' }] }, series: { 'tour of india': [{ name: 'Series TV', kind: 'tv' }] } };
  assert.deepEqual(names(officialFor(india, 'IN', o)).slice(0, 2), ['Test App', 'Series TV']);
});
test('M3U parsing and screening rejects relays, header tricks, plain http and geo-blocks', () => {
  const e = parseM3U(fs.readFileSync(new URL('./fixtures/iptv-sample.m3u', import.meta.url), 'utf8'));
  assert.equal(e.length, 11);
  assert.equal(e[0].tvgId, 'DDSports.in@HD');
  assert.equal(parseM3U('#EXTINF:-1 tvg-id="x" group-title="A,B",Name, with comma\nhttps://a.b/c.m3u8')[0].name, 'Name, with comma');
  const s = screen(e);
  assert.equal(s.ok.length, 0);
  const why = Object.fromEntries(s.rejected.map(r => [r.url, r.reason]));
  assert.match(why['http://103.175.73.12:8080/live/151/151_0.m3u8'], /plain http/);
  assert.match(why['https://fta.ektv.in/live/64/64_0.m3u8'], /headers/);
  assert.match(why['https://amg01269-amg01269c1-firetv-us-5377.playouts.now.amagi.tv/playlist.m3u8'], /geo-blocked/);
  assert.match(why['https://mumbai-edge.smartplaytv.in/DDSportsHD/index.m3u8'], /relay not run/);
  // a host the app owner is licensed for is accepted
  const s2 = screen(e, ['smartplaytv.in']);
  assert.deepEqual(s2.ok.map(x => x.name), ['DD Sports (720p)', 'DD Sports SD (576p)']);
});
test('free-TV channels are matched to the right matches', () => {
  const s = screen(parseM3U(fs.readFileSync(new URL('./fixtures/iptv-sample.m3u', import.meta.url), 'utf8')), ['smartplaytv.in']);
  const r = iptvFor(india, s);
  assert.deepEqual(r.linked.map(x => x.name), ['DD Sports (720p)', 'DD Sports SD (576p)']);
  assert.ok(r.rejected.some(x => /DD Sports/.test(x.name)) && r.rejected.some(x => /Willow/.test(x.name)));
  assert.equal(iptvFor({ sport: 'cricket', series: 'Big Bash League', teams: [{ name: 'Perth Scorchers' }, { name: 'Sydney Sixers' }] }, s).linked.length, 0);
  assert.deepEqual(iptvFor({ sport: 'kabaddi', teams: [{ name: 'A' }, { name: 'B' }] }, s).rejected.map(x => x.name), ['Kabaddi 24x7 (720p)']);
});
test('YouTube live pages and titles', () => {
  const page = '<link rel="canonical" href="https://www.youtube.com/watch?v=abcDEF12345"><meta name="title" content="LIVE: Lakshya Sen vs Viktor Axelsen | BWF World Tour Finals 2026">..."isLiveNow":true';
  const v = parseLivePage(page); assert.deepEqual(v, { id: 'abcDEF12345', title: 'LIVE: Lakshya Sen vs Viktor Axelsen | BWF World Tour Finals 2026' });
  assert.equal(parseLivePage(page.replace('"isLiveNow":true', '"isLiveNow":false')), null);
  const lives = [{ ...v, channel: 'BWF TV', sports: ['badminton'] }, { id: 'zzzzzzzzzzz', title: 'Court 3 | Day 1', channel: 'BWF TV', sports: ['badminton'] }];
  const y = youtubeFor({ sport: 'badminton', series: 'BWF World Tour Finals 2026', teams: [{ name: 'Lakshya Sen' }, { name: 'Viktor Axelsen' }] }, lives);
  assert.deepEqual(y.map(x => x.video), ['abcDEF12345']);
  assert.equal(youtubeFor({ sport: 'cricket', teams: [{ name: 'Lakshya Sen' }, { name: 'Viktor Axelsen' }] }, lives).length, 0);
});
test('poller: health check decides what plays, dead links fall back, demo feed last', async () => {
  const m3u = '#EXTM3U\n#EXTINF:-1 tvg-id="DDSports.in@HD",DD Sports HD\nhttps://good.example.org/dd/index.m3u8\n#EXTINF:-1 tvg-id="DDSports.in@SD",DD Sports SD\nhttps://dead.example.org/dd/index.m3u8\n';
  const calls = [];
  const fetchImpl = async (url) => { calls.push(url);
    if (/youtube\.com/.test(url)) return new Response('<html>not live</html>', { status: 200 });
    if (/playlist|\.m3u$/.test(url)) return new Response(m3u, { status: 200 });
    if (/good\./.test(url)) return new Response('#EXTM3U\n#EXT-X-VERSION:3\n', { status: 200 });
    return new Response('gone', { status: 404 }); };
  const wg = createWatchGuide({ fetchImpl, env: { IPTV_PLAYLISTS: 'https://lists.example.org/sports.m3u', IPTV_ALLOWED_HOSTS: 'good.example.org,dead.example.org' } });
  const r = await wg.options(india, { country: 'IN' });
  assert.equal(r.ok, true);
  assert.deepEqual(r.iptv.linked.map(x => [x.name, x.healthy]), [['DD Sports HD', true], ['DD Sports SD', false]]);
  assert.deepEqual(r.play.map(x => x.url), ['https://good.example.org/dd/index.m3u8']);
  assert.equal(r.demo.url, DEMO_FEED.url);
  assert.ok(Object.values(r.youtube.channels).every(x => x === 'not live'));
  // results are cached: a second call does not fetch the playlists or YouTube again
  const n = calls.length; await wg.options(india, { country: 'IN' }); assert.equal(calls.length, n);
});
