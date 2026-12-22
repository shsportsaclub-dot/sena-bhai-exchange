// Free sports TV from the public playlist: only official free channels delivered by their own broadcaster,
// each checked to play (playlist answers and another website may play it). No network: fetch is stubbed.
import test from 'node:test'; import assert from 'node:assert/strict';
import { parseM3U, screenFree, playable, createWatchGuide } from '../watch-guide.mjs';
import { channelList, channelById, freeId } from '../iptv-channels.mjs';

const LIST = `#EXTM3U
#EXTINF:-1 tvg-id="CricketGold.au@SD" tvg-logo="https://example.org/cg.png" group-title="Sports",Cricket Gold (1080p)
https://streams2.sofast.tv/ptnr-yupptv/title-cricketgold/v1/master/abc/manifest.m3u8
#EXTINF:-1 tvg-id="ACCDigitalNetwork.us@SD" group-title="Sports",ACC Digital Network (1080p)
https://raycom-accdn-firetv.amagi.tv/playlist.m3u8
#EXTINF:-1 tvg-id="CBSSportsGolazoNetwork.us@SD" group-title="Sports",CBS Sports Golazo Network (720p)
https://dai.google.com/linear/hls/event/abc/master.m3u8
#EXTINF:-1 tvg-id="beINSPORTSXTRA.us@SD" group-title="Sports",beIN SPORTS XTRA (1080p)
https://bein-xtra-bein.amagi.tv/playlist.m3u8
#EXTINF:-1 tvg-id="ESPN.us@SD" group-title="Sports",ESPN (United States) (1080p)
http://23.237.104.27:8080/USA_ESPN1/index.m3u8
#EXTINF:-1 tvg-id="DDSports.in@SD" group-title="Sports",DD Sports (1080p)
https://d3qs3d2rkhfqrt.cloudfront.net/out/v1/b17/index.m3u8
#EXTINF:-1 tvg-id="Esport3.es@SD" group-title="Public;Sports",Esport3 (1080p) [Geo-blocked]
https://directes-tv-cat.3catdirectes.cat/live-content/esport3-hls/master.m3u8
#EXTINF:-1 tvg-id="X.us@SD" group-title="Sports",Header Channel
#EXTVLCOPT:http-user-agent=Mozilla/5.0
https://x-y.amagi.tv/playlist.m3u8
#EXTINF:-1 tvg-id="T.us@SD" group-title="Sports",Token Channel
https://t.akamaized.net/live/index.m3u8?hdnts=exp=1~hmac=2
#EXTINF:-1 tvg-id="N.us@SD" group-title="News",News On Amagi
https://news.amagi.tv/playlist.m3u8
#EXTINF:-1 tvg-id="ATGLive.se@SD" group-title="Sports",ATG Live (720p)
https://kanal75xto-llhls.akamaized.net/live/Data/atg/atg.m3u8
`;

test('only official free sports channels from the broadcaster\'s own delivery pass', () => {
  const ok = screenFree(parseM3U(LIST));
  assert.deepEqual(ok.map(c => c.name), ['Cricket Gold', 'ACC Digital Network', 'CBS Sports Golazo Network', 'ATG Live']);
  assert.equal(ok[0].logo, 'https://example.org/cg.png');
  const paid = l => screenFree(parseM3U('#EXTM3U\n#EXTINF:-1 group-title="Sports",' + l + '\nhttps://x.amagi.tv/playlist.m3u8\n')).length;
  for (const n of ['Premier Sports', 'TyC Sports', 'Tennis Channel', 'beIN SPORTS XTRA']) assert.equal(paid(n), 0, n + ' is a paid channel');
});

test('playable needs a real playlist and permission for another website to play it', async () => {
  const answer = (status, body, cors) => async () => new Response(body, { status, headers: cors ? { 'access-control-allow-origin': cors } : {} });
  const site = (files, corsOn = () => true) => async u => { const k = new URL(String(u)).pathname; return k in files ? new Response(files[k], { headers: corsOn(k) ? { 'access-control-allow-origin': '*' } : {} }) : new Response('no', { status: 404 }); };
  const master = { '/p.m3u8': '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1\nlow/index.m3u8\n', '/low/index.m3u8': '#EXTM3U\n#EXTINF:6,\nseg1.ts\n', '/low/seg1.ts': 'video' };
  assert.equal(await playable('https://a.amagi.tv/p.m3u8', site(master)), true, 'playlist, quality level and video piece all answer');
  assert.equal(await playable('https://a.amagi.tv/p.m3u8', site(master, k => !k.endsWith('.ts'))), false, 'the video piece refuses another website');
  const noSeg = { ...master }; delete noSeg['/low/seg1.ts'];
  assert.equal(await playable('https://a.amagi.tv/p.m3u8', site(noSeg)), false, 'the video piece is missing');
  assert.equal(await playable('https://a.amagi.tv/p.m3u8', answer(200, '#EXTM3U', null)), false, 'no CORS: a browser on our site could not play it');
  assert.equal(await playable('https://a.amagi.tv/p.m3u8', answer(403, '#EXTM3U', '*')), false);
  assert.equal(await playable('https://a.amagi.tv/p.m3u8', answer(200, '<html>blocked</html>', '*')), false);
  assert.equal(await playable('https://a.amagi.tv/p.m3u8', async () => { throw Error('down'); }), false);
});

test('the guide lists only the candidates that play, and the channel page gets them under Free sports TV', async () => {
  const fetchImpl = async (u) => {
    const url = String(u);
    if (url === 'https://lists.example.org/sports.m3u') return new Response(LIST);
    if (/sofast|amagi/.test(url)) return new Response(/\.ts$/.test(url) ? 'video' : '#EXTM3U\n#EXTINF:6,\nseg.ts\n', { headers: { 'access-control-allow-origin': '*' } });
    return new Response('nope', { status: 404 });
  };
  const G = createWatchGuide({ fetchImpl, env: { IPTV_PLAYLISTS: 'https://lists.example.org/sports.m3u' } });
  const list = await G.refreshFree();
  assert.deepEqual(list.map(c => c.name), ['Cricket Gold', 'ACC Digital Network'], 'Golazo and ATG do not answer here, so they are left out');
  const rows = channelList({ iptv: { channels: {} } }, list).filter(c => c.free);
  assert.deepEqual(rows.map(c => [c.name, c.group]), [['Cricket Gold', 'Free sports TV'], ['ACC Digital Network', 'Free sports TV']]);
  assert.ok(rows.every(c => !('url' in c)), 'the list never carries stream links');
  const one = channelById({}, freeId(list[0].url), list);
  assert.equal(one.url, list[0].url); assert.equal(one.free, true);
  assert.equal(channelById({}, freeId(list[0].url), []), null, 'gone from the checked list: gone from the page');
});
