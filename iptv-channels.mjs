import { createHash } from 'node:crypto';
// IP TV channels for Sena Bhai's Live TV.
// - Test channels: public test streams that their owners publish for player testing. They are not matches and always
//   carry a TEST CHANNEL label. They show the player working before any licensed channel is added.
// - Licensed channels: added by the Super Admin, one by one or from an m3u playlist, only after confirming the right to
//   show them on this site. Channels of paid broadcasters are never taken from a public playlist: they can be added
//   by hand only, with that confirmation, once the site has a licence.
import { isIP } from 'node:net';

export const TEST_CHANNELS = [
  { id: 'test-live', name: 'Live test channel', group: 'Test channels', test: true,
    url: 'https://demo.unified-streaming.com/k8s/live/stable/scte35.isml/.m3u8',
    note: 'Public live test signal (clock and colour bars) that Unified Streaming runs for player testing. Not a match.' },
  { id: 'test-mux', name: 'Mux test stream', group: 'Test channels', test: true,
    url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
    note: 'Public test stream from Mux (Big Buck Bunny, open licence). Not a match.' },
  { id: 'test-tos', name: 'Tears of Steel test stream', group: 'Test channels', test: true,
    url: 'https://demo.unified-streaming.com/k8s/features/stable/video/tears-of-steel/tears-of-steel.ism/.m3u8',
    note: 'Public test stream from Unified Streaming (Tears of Steel, open licence). Not a match.' },
];

// Paid sports and entertainment broadcasters: never imported from a public playlist.
export const PAID = /\b(star ?sports|star ?bharat|star ?plus|sony|ten ?\d|ten ?sports|willow|jio ?hotstar|hotstar|jio ?cinema|sports ?18|sky ?sports|sky ?cricket|tnt ?sports|bt ?sport|bein|espn|dazn|fox ?sports|fox ?cricket|super ?sport|ptv ?sports|a ?sports|geo ?super|fancode|zee|colors|astro|eurosport|viaplay|canal\+|optus|kayo|tsports|t ?sports|gazi|willow)\b/i;

const PRIVATE = h => h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal') || !h.includes('.');
// A stream link the player may use: https, an .m3u8 playlist, no user name or password in it, a public host.
// A query is allowed (licensed links often carry a token).
export function streamUrl(raw) {
  try {
    const u = new URL(String(raw || '').trim());
    if (u.protocol !== 'https:' || u.username || u.password || u.hash || !/\.m3u8$/i.test(u.pathname)) return '';
    const h = u.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    if (isIP(h) || PRIVATE(h)) return '';
    return u.href.length <= 600 ? u.href : '';
  } catch { return ''; }
}
export function playlistUrl(raw) {
  try {
    const u = new URL(String(raw || '').trim());
    const h = u.hostname.toLowerCase();
    return u.protocol === 'https:' && !u.username && !u.password && !u.port && !isIP(h) && !PRIVATE(h) ? u.href : '';
  } catch { return ''; }
}

const attr = (line, k) => (new RegExp(k + '="([^"]*)"', 'i').exec(line) || [])[1] || '';
export function parseM3U(text) {
  const out = [], lines = String(text || '').split(/\r?\n/);
  let info = null;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('#EXTINF')) { info = { name: line.slice(line.lastIndexOf(',') + 1).trim() || attr(line, 'tvg-name'), logo: attr(line, 'tvg-logo'), group: attr(line, 'group-title') }; continue; }
    if (line.startsWith('#')) continue;
    out.push({ name: (info?.name || '').slice(0, 60), logo: info?.logo || '', group: (info?.group || '').slice(0, 40), url: line });
    info = null;
    if (out.length >= 2000) break;
  }
  return out;
}

// Which playlist entries may be added, and why the others are not.
export const IMPORT_LIMIT = 300, CHANNEL_LIMIT = 1000;
export function screenImport(entries, limit = IMPORT_LIMIT) {
  const ok = [], skipped = [], seen = new Set();
  for (const e of entries) {
    const name = String(e.name || '').trim();
    if (!name) { skipped.push({ name: '(no name)', reason: 'no channel name' }); continue; }
    if (PAID.test(name)) { skipped.push({ name, reason: 'paid channel: add it by hand in step 2 only with a licence', paid: true }); continue; }
    const url = streamUrl(e.url);
    if (!url) { skipped.push({ name, reason: 'not an https .m3u8 link on a public host' }); continue; }
    if (seen.has(url)) { skipped.push({ name, reason: 'same link listed twice' }); continue; }
    if (ok.length >= limit) { skipped.push({ name, reason: limit < IMPORT_LIMIT ? 'channel list is full (' + CHANNEL_LIMIT + ' at most)' : 'more than ' + IMPORT_LIMIT + ' channels in one import' }); continue; }
    seen.add(url);
    ok.push({ name, url, group: String(e.group || '').trim().slice(0, 40), logo: /^https:\/\//.test(e.logo || '') ? String(e.logo).slice(0, 400) : '' });
  }
  return { ok, skipped };
}

export async function fetchPlaylist(url, fetchImpl = fetch, limit = 1024 * 1024) {
  const address = playlistUrl(url);
  if (!address) throw new Error('Use an https playlist link on a public host');
  const r = await fetchImpl(address, { redirect: 'error', signal: AbortSignal.timeout(10000), headers: { accept: 'audio/x-mpegurl, text/plain, */*' } });
  if (!r.ok || !r.body) throw new Error('Playlist could not be read (HTTP ' + r.status + ')');
  const reader = r.body.getReader(), chunks = [];
  let bytes = 0;
  try {
    for (;;) { const { done, value } = await reader.read(); if (done) break; bytes += value.byteLength; if (bytes > limit) { await reader.cancel(); throw new Error('Playlist is larger than 1 MB'); } chunks.push(value); }
  } finally { reader.releaseLock(); }
  return Buffer.concat(chunks, bytes).toString('utf8');
}

// Channel list for viewers: test channels first, then the channels the Super Admin added. The stream links stay on the
// server until a channel is opened.
// Free sports TV (from the public playlist, checked to play) gets a stable id from its link.
export const freeId = url => 'f' + createHash('sha1').update(String(url)).digest('hex').slice(0, 10);
const freeRows = free => (free || []).map(c => ({ id: freeId(c.url), name: c.name, group: 'Free sports TV', logo: c.logo || '', url: c.url, free: true, note: 'Official free channel delivered by its own broadcaster. Not a match.' }));
export function channelList(db, free = []) {
  const own = Object.values(db.iptv?.channels || {}).map(c => ({ id: c.id, name: c.name, group: c.group || 'Licensed channels', logo: c.logo || '', test: false }));
  return [...TEST_CHANNELS.map(({ id, name, group, test, note }) => ({ id, name, group, test, note, logo: '' })), ...own,
    ...freeRows(free).map(({ id, name, group, logo, free: f }) => ({ id, name, group, logo, free: f, test: false }))];
}
export function channelById(db, id, free = []) {
  const t = TEST_CHANNELS.find(c => c.id === id);
  if (t) return t;
  const f = freeRows(free).find(c => c.id === id);
  if (f) return f;
  const c = db.iptv?.channels?.[id];
  return c ? { id: c.id, name: c.name, group: c.group || 'Licensed channels', url: c.url, test: false } : null;
}

// Live matches with no channel of their own: pick the Super Admin's best saved channel by what the match is.
// Order: team name or series in the channel's name or group, then the sport, then the default channel.
// Whole words only, team names of 4+ letters (never short codes like "IND"), years and generic words ignored.
const words = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
const has = (hay, phrase) => !!phrase && (' ' + hay + ' ').includes(' ' + phrase + ' ');
const SERIES_NOISE = /\b(19|20)\d\d(\s+\d\d)?\b|\b(season|edition|men s|mens|women s|womens|tour of|series|trophy|cup|league|t20i?|odi|test|match|matches|the|of|and)\b/g;
export const SPORT_WORDS = { cricket: ['cricket'], football: ['football', 'soccer'], tennis: ['tennis'], basketball: ['basketball', 'nba'], hockey: ['hockey', 'nhl'], baseball: ['baseball', 'mlb'], rugby: ['rugby'] };
export function pickChannel(db, match = {}) {
  const own = Object.values(db.iptv?.channels || {}).filter(c => c && !c.test && !c.free).sort((a, b) => (a.at || 0) - (b.at || 0));
  const text = own.map(c => ({ c, t: words(c.name) + ' | ' + words(c.group) }));
  const teams = (match.teams || []).map(t => words(t?.n || t?.name || t)).filter(t => t.replace(/ /g, '').length >= 4 && !/^(team|tbc|tbd)\b/.test(t));
  const league = words(match.league || match.series);
  const seriesFull = league.replace(/\b(19|20)\d\d(\s+\d\d)?\b/g, ' ').replace(/\s+/g, ' ').trim();
  const seriesCore = league.replace(SERIES_NOISE, ' ').replace(/\s+/g, ' ').trim();
  const acronym = (() => { const w = seriesFull.split(' ').filter(x => /^[a-z]/.test(x)); return w.length >= 3 ? w.map(x => x[0]).join('') : ''; })();
  let best = null;
  for (const { c, t } of text) {
    let score = 0;
    for (const team of teams) if (has(t, team)) score += 2;
    if (seriesFull.length >= 5 && has(t, seriesFull)) score += 3;
    else if (seriesCore.replace(/ /g, '').length >= 5 && seriesCore.split(' ').length >= 2 && has(t, seriesCore)) score += 3;
    else if (acronym.length >= 3 && has(t, acronym)) score += 2;
    if (score && (!best || score > best.score)) best = { c, score };
  }
  if (best) return { id: best.c.id, by: 'match' };
  const sport = SPORT_WORDS[String(match.sport || 'cricket').toLowerCase()] || [];
  const bySport = text.find(({ t }) => sport.some(w => has(t, w)));
  if (bySport) return { id: bySport.c.id, by: 'sport' };
  const d = db.iptv?.defaultChannelId;
  return d && Object.hasOwn(db.iptv?.channels || {}, d) && !db.iptv.channels[d].test ? { id: d, by: 'default' } : null;
}
