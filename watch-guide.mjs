// Shared with Scoring Heroes (same rules), kept as a separate copy so Sena Bhai stays independent.
// Watch live guide: for any match (every sport) work out, automatically, where it can be watched legally.
//  1. Official broadcasters per competition and viewer country (deep links to the rights holder's own app).
//  2. Official YouTube live streams from the sport's own channels (embedded with YouTube's own player).
//  3. Free-TV playlists (iptv-org style M3U): parsed, matched to the match, and screened. A channel is linked only
//     when its stream is run by that channel's own broadcaster (host on the allow list). Relays, links that need
//     faked headers, tokens, plain http or geo-blocks are rejected and shown with the reason. Linked streams are
//     health-checked and the player falls back to the next one, then to the demo feed.
// Nothing here proxies, re-hosts or adds headers to anyone's stream.

export const DEMO_FEED = { url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8', type: 'hls', label: 'DEMO FEED', note: 'Public test video (Mux test stream), not the match. Shows the player working until a licensed feed is plugged in.' };

const L = {   // official places to watch (links go to the rights holder's own site / app)
  jiohotstar: { name: 'JioHotstar', kind: 'app', url: 'https://www.hotstar.com/in/sports' },
  starsports: { name: 'Star Sports', kind: 'tv' },
  sonyliv: { name: 'Sony LIV', kind: 'app', url: 'https://www.sonyliv.com/sports' },
  sonysports: { name: 'Sony Sports Network', kind: 'tv' },
  fancode: { name: 'FanCode', kind: 'app', url: 'https://www.fancode.com' },
  zee5: { name: 'ZEE5', kind: 'app', url: 'https://www.zee5.com' },
  ddsports: { name: 'DD Sports (free, DD Free Dish)', kind: 'free-tv' },
  bwftv: { name: 'BWF TV on YouTube', kind: 'youtube', url: 'https://www.youtube.com/@bwf' },
  wtt: { name: 'WTT on YouTube', kind: 'youtube', url: 'https://www.youtube.com/@WTTGlobal' },
  vbtv: { name: 'Volleyball World TV', kind: 'app', url: 'https://volleyballworld.tv' },
  pcbyt: { name: 'PCB on YouTube (outside Pakistan)', kind: 'youtube', url: 'https://www.youtube.com/pakistancricketofficial' },
  icclist: { name: 'ICC official broadcasters list', kind: 'list', url: 'https://www.icc-cricket.com/tournaments/mens-t20-world-cup-2026/official-broadcasters' },
};
// Rules are checked in order; every rule that fits adds its places. `checked` is when the rights were last confirmed.
// Sources (Dec 2026): bestmediainfo.com where-to-watch-cricket-india (17 Dec 2026), indiatvnews ILT20 2025-26, khelnow Premier League 2026-27, globalgameguide BWF/WTT 2026.
export const RULES = [
  { id: 'ipl', sport: 'cricket', test: /\b(indian premier league|ipl|women'?s premier league|wpl)\b/i, IN: ['jiohotstar', 'starsports'], checked: '2026-12' },
  { id: 'icc', sport: 'cricket', test: /\b(icc|world cup|champions trophy|world test championship|wtc)\b/i, IN: ['jiohotstar', 'starsports'], ALL: ['icclist'], checked: '2026-12' },
  { id: 'asia-cup', sport: 'cricket', test: /\basia cup\b/i, IN: ['sonyliv', 'sonysports'], checked: '2026-12' },
  { id: 'bbl', sport: 'cricket', test: /\b(big bash|bbl|wbbl)\b/i, IN: ['fancode'], checked: '2026-12' },
  { id: 'aus-domestic', sport: 'cricket', test: /\b(sheffield shield|marsh (one-day )?cup|one-day cup)\b/i, IN: ['fancode'], checked: '2026-12' },
  { id: 'lpl', sport: 'cricket', test: /\blanka premier league\b|\blpl\b/i, IN: ['fancode'], checked: '2026-12' },
  { id: 'ilt20', sport: 'cricket', test: /\b(international league t20|ilt20)\b/i, IN: ['fancode', 'zee5'], checked: '2025-12' },
  { id: 'host-india', sport: 'cricket', host: 'india', IN: ['jiohotstar', 'starsports'], checked: '2026-12' },
  { id: 'host-australia', sport: 'cricket', host: 'australia', IN: ['jiohotstar', 'starsports'], checked: '2026-12' },
  { id: 'host-south-africa', sport: 'cricket', host: 'south africa', IN: ['jiohotstar', 'starsports'], checked: '2026-12' },
  { id: 'host-england', sport: 'cricket', host: 'england', IN: ['sonyliv', 'sonysports'], checked: '2026-12' },
  { id: 'host-new-zealand', sport: 'cricket', host: 'new zealand', IN: ['sonyliv', 'sonysports'], checked: '2026-12' },
  { id: 'pak-domestic', sport: 'cricket', test: /\b(national t20 cup|quaid[- ]e[- ]azam trophy|president'?s (trophy|cup))\b/i, ALL: ['pcbyt'], checked: '2026-12' },   // latestly 7 Mar 2026: PCB streams free on its YouTube channel outside Pakistan
  { id: 'india-free', sport: 'cricket', india: true, IN: ['ddsports'], checked: '2026-12' },
  { id: 'premier-league', sport: 'football', test: /\b(premier league|epl)\b/i, notTest: /\b(indian|bangladesh|caribbean|lanka|nepal)\b/i, IN: ['jiohotstar', 'starsports'], checked: '2026-12' },
  { id: 'pkl', sport: 'kabaddi', test: /\b(pro kabaddi|pkl)\b/i, IN: ['jiohotstar', 'starsports'], checked: '2026-12' },
  { id: 'bwf', sport: 'badminton', test: /\b(bwf|world tour|open|masters|super \d{3,4})\b/i, IN: ['jiohotstar'], ALL: ['bwftv'], checked: '2026-12' },
  { id: 'wtt', sport: 'table tennis', test: /\b(wtt|world table tennis|ittf|smash|contender|champions)\b/i, ALL: ['wtt'], checked: '2026-12' },
  { id: 'vnl', sport: 'volleyball', test: /\b(volleyball nations league|vnl|volleyball world|beach pro tour|fivb)\b/i, ALL: ['vbtv'], checked: '2026-12' },
];

const low = s => String(s || '').toLowerCase();
const words = s => low(s).normalize('NFKD').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const sportOf = s => { const x = low(s).replace(/[-_]/g, ' '); return x === 'tt' || x === 'tabletennis' ? 'table tennis' : x || 'cricket'; };
export function describe(m = {}) {   // normalise any match object the app sends into one shape
  const teams = (Array.isArray(m.teams) ? m.teams : []).map(t => typeof t === 'string' ? { name: t } : { name: t && t.name || '', short: t && (t.short || t.shortname) || '' }).filter(t => t.name).slice(0, 2);
  return { key: String(m.key || ''), sport: sportOf(m.sport), series: String(m.series || m.seriesName || m.league || ''), name: String(m.name || ''), teams, women: /\bwomen\b/i.test(teams.map(t => t.name).join(' ') + ' ' + (m.series || '')) };
}
export function hostOf(d) {   // "Sri Lanka tour of India, 2026" -> india ; "England in India" -> india
  const s = low(d.series + ' ' + d.name), t = /tour of ([a-z ]+?)(?:,|\s\d|$)/.exec(s) || /\bin ([a-z ]+?)(?:,|\s\d|$)/.exec(s);
  return t ? t[1].trim() : '';
}
export function officialFor(match, country = 'IN', overrides = {}) {
  const d = describe(match), cc = String(country || 'IN').toUpperCase(), out = [], seen = new Set(), text = d.series + ' ' + d.name;
  const add = (k, rule) => { const p = typeof k === 'string' ? L[k] : k; if (!p || seen.has(p.name)) return; seen.add(p.name); out.push({ ...p, region: rule.region || cc, rule: rule.id, checked: rule.checked || '' }); };
  for (const o of [...(overrides.match?.[d.key] || []), ...Object.entries(overrides.series || {}).filter(([pat]) => pat && low(text).includes(low(pat))).flatMap(([, v]) => v)]) add(o, { id: 'admin', checked: o.checked || '' });
  const host = hostOf(d), india = d.teams.some(t => /^india( women)?$/i.test(t.name.trim()));
  for (const r of RULES) {
    if (r.sport !== d.sport) continue;
    const fits = r.test ? r.test.test(text) && !(r.notTest && r.notTest.test(text)) : r.host ? host === r.host : r.india ? india : false;
    if (!fits) continue;
    for (const k of r[cc] || []) add(k, r);
    for (const k of r.ALL || []) add(k, { ...r, region: 'ALL' });
  }
  return out;
}

// ---------- Official YouTube channels ----------
export const YT_CHANNELS = [
  { handle: '@bwf', name: 'BWF TV', sports: ['badminton'] },
  { handle: '@WTTGlobal', name: 'World Table Tennis', sports: ['table tennis'] },
  { handle: '@volleyballworld', name: 'Volleyball World', sports: ['volleyball', 'beach volleyball'] },
  { handle: '@ICC', name: 'ICC', sports: ['cricket'] },
  { handle: 'pakistancricketofficial', name: 'Pakistan Cricket (PCB)', sports: ['cricket'] },
];
export function parseLivePage(html) {   // the channel's own /live page: is it on air, which video
  const s = String(html || '');
  if (!/"isLiveNow":true|"isLive":true/.test(s)) return null;
  const id = (/<link rel="canonical" href="https:\/\/www\.youtube\.com\/watch\?v=([\w-]{11})"/.exec(s) || /"videoId":"([\w-]{11})"/.exec(s) || [])[1];
  if (!id) return null;
  const title = ((/<meta name="title" content="([^"]*)"/.exec(s) || /"title":\{"simpleText":"([^"]*)"/.exec(s) || [])[1] || '').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"');
  return { id, title };
}
const tokens = d => {   // names that identify each side in a title
  const out = []; for (const t of d.teams) { const n = words(t.name).replace(/\bwomen\b/, '').trim(), last = n.split(' ').pop(); out.push([n, t.short ? words(t.short) : '', last.length > 3 ? last : ''].filter(Boolean)); } return out;
};
export function youtubeFor(match, lives = []) {   // lives: [{id,title,channel,sports}]
  const d = describe(match), side = tokens(d), lg = words(d.series), out = [];
  for (const v of lives) {
    if (v.sports && !v.sports.includes(d.sport)) continue;
    const t = ' ' + words(v.title) + ' ', has = w => w && t.includes(' ' + w + ' ');
    const both = side.length === 2 && side.every(alts => alts.some(has));
    const league = lg && lg.split(' ').filter(w => w.length > 3).slice(0, 3).every(w => t.includes(' ' + w + ' ')) && side.some(alts => alts.some(has));
    if (both || league) out.push({ name: v.channel, kind: 'youtube', video: v.id, title: v.title, url: 'https://www.youtube.com/watch?v=' + v.id, embed: 'https://www.youtube-nocookie.com/embed/' + v.id, why: both ? 'title names both sides' : 'title names the competition and a side' });
  }
  return out;
}

// ---------- Free-TV playlists (M3U) ----------
export function parseM3U(text) {
  const out = []; let cur = null;
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim(); if (!line) continue;
    if (line.startsWith('#EXTINF')) {
      const attrs = {}; for (const m of line.matchAll(/([\w-]+)="([^"]*)"/g)) attrs[m[1]] = m[2];
      const q = line.lastIndexOf('"'), name = line.slice(line.indexOf(',', q > 0 ? q : 0) + 1).trim();   // name may itself hold commas
      cur = { name, attrs, tvgId: attrs['tvg-id'] || '', group: attrs['group-title'] || '', opts: [] };
    } else if (line.startsWith('#EXTVLCOPT') || line.startsWith('#KODIPROP') || line.startsWith('#EXTHTTP')) { if (cur) cur.opts.push(line); }
    else if (!line.startsWith('#') && cur) { cur.url = line; out.push(cur); cur = null; }
  }
  return out;
}
// Channels whose own broadcaster publishes a free stream. A link is accepted only from these hosts
// (plus IPTV_ALLOWED_HOSTS, for feeds the app owner has a licence or permission for).
export const OWN_HOSTS = {};
export function screen(entries, allowHosts = []) {
  const allow = allowHosts.map(low).filter(Boolean), ok = [], rejected = [];
  for (const e of entries) {
    let reason = '', host = '';
    try { const u = new URL(e.url); host = u.hostname.toLowerCase();
      if (u.protocol !== 'https:') reason = 'plain http link (not the broadcaster\'s own secure stream)';
      else if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) reason = 'bare server address, not a broadcaster';
      else if (/[?&](token|key|auth|sig|signature|hdnts|wmsauth)=/i.test(u.search)) reason = 'link carries a private access token';
    } catch { reason = 'not a valid link'; }
    if (!reason && e.opts.some(o => /user-agent|referrer|referer|header/i.test(o))) reason = 'needs faked browser headers to play';
    if (!reason && /\[(geo-blocked|not 24\/7)\]/i.test(e.name)) reason = 'geo-blocked or not always on';
    const own = OWN_HOSTS[e.tvgId.split('@')[0]] || [];
    if (!reason && ![...allow, ...own].some(h => host === h || host.endsWith('.' + h))) reason = 'relay not run by the channel\'s own broadcaster';
    (reason ? rejected : ok).push({ name: e.name, tvgId: e.tvgId, url: e.url, host, reason });
  }
  return { ok, rejected };
}
// Free sports TV for the Live TV channels page: official free channels that the channel owner itself delivers,
// either from its own website's servers or through a playout service that rights holders use for their own free
// ad-supported channels. Anyone-can-host clouds (cloudfront, workers, github), bare IP servers, relays, links with
// tokens, faked headers, geo-locks, "not 24/7" and paid broadcaster names are left out. Each one must also answer
// with a real playlist and allow playback from another website (CORS) before it is listed.
export const FREE_DELIVERY_HOSTS = ['amagi.tv', 'dai.google.com', 'linear.zype.com', 'sofast.tv', 'wurl.tv', 'wurl.com', 'akamaized.net', 'akamaihd.net', '3catdirectes.cat', 'infomaniak.com', '30a-tv.com'];
const PAID_NAMES = /\b(star ?sports|sony|ten ?\d|willow|hotstar|sky ?sports|tnt ?sports|bt ?sport|bein|espn|dazn|fox ?sports|supersport|ptv ?sports|a ?sports|geo ?super|fancode|eurosport|canal\+|arena ?sport|digi ?sport|alkass|ssc|optus|kayo|viaplay|nova ?sport|polsat|setanta|match!|cctv|premier ?sports|tyc ?sports|tennis ?channel)/i;   // paid channels even when a free-looking copy turns up
export function screenFree(entries) {
  const ok = [];
  for (const e of entries) {
    if (!/sports/i.test(e.group || '') || PAID_NAMES.test(e.name)) continue;
    let u; try { u = new URL(e.url); } catch { continue; }
    const host = u.hostname.toLowerCase();
    if (u.protocol !== 'https:' || u.port || u.username || u.password || !/\.m3u8$/i.test(u.pathname) || /^\d+\.\d+\.\d+\.\d+$/.test(host)) continue;
    if (u.search.length > 200 || /[?&](token|key|auth|sig|signature|hdnts|wmsauth|exp|expires|policy)=/i.test(u.search)) continue;
    if (e.opts.some(o => /user-agent|referrer|referer|header/i.test(o)) || e.attrs?.['http-referrer'] || e.attrs?.['http-user-agent']) continue;
    if (/\[(geo-blocked|not 24\/7)\]/i.test(e.name)) continue;
    if (!FREE_DELIVERY_HOSTS.some(h => host === h || host.endsWith('.' + h))) continue;
    const logo = /^https:\/\//.test(e.attrs?.['tvg-logo'] || '') ? e.attrs['tvg-logo'] : '';
    ok.push({ name: e.name.replace(/\s*\((\d{3,4}[pi])\)\s*/i, ' ').trim(), url: e.url, host, logo, tvgId: e.tvgId });
  }
  const seen = new Set(); return ok.filter(c => !seen.has(c.name.toLowerCase()) && seen.add(c.name.toLowerCase()));
}
// Plays from another website: the channel playlist, its first quality level and its first video piece all
// answer and allow playback from another website (Access-Control-Allow-Origin). Checking only the first playlist
// is not enough: some channels answer there and then refuse the video itself.
export async function playable(url, fetchImpl = fetch, ms = 8000) {
  const ORIGIN = 'https://sena-bhai-exchange.onrender.com';
  const get = async (u, range) => {
    const r = await fetchImpl(u, { signal: AbortSignal.timeout(ms), headers: { origin: ORIGIN, ...(range ? { range: 'bytes=0-1023' } : {}) }, redirect: 'follow' });
    const cors = r.headers.get('access-control-allow-origin');
    if (!(r.ok || r.status === 206) || (cors !== '*' && cors !== ORIGIN)) { await r.body?.cancel?.(); return null; }
    return r;
  };
  const lines = t => t.split(/\r?\n/).map(x => x.trim()).filter(x => x && !x.startsWith('#'));
  try {
    let r = await get(url); if (!r) return false;
    let text = (await r.text()).slice(0, 200000), base = r.url || url;
    if (!/^\s*#EXTM3U/.test(text)) return false;
    if (/#EXT-X-STREAM-INF/.test(text)) {   // master playlist: go to its first quality level
      const v = lines(text)[0]; if (!v) return false;
      const vu = new URL(v, base).href; r = await get(vu); if (!r) return false;
      text = (await r.text()).slice(0, 200000); base = r.url || vu;
      if (!/^\s*#EXTM3U/.test(text)) return false;
    }
    const seg = lines(text)[0]; if (!seg) return false;
    return !!(await get(new URL(seg, base).href, true));
  } catch { return false; }
}

// Which free-TV channel carries which matches. Keyword matching on the playlist's channel names.
export const CHANNEL_MAP = [
  { channel: /\bdd sports\b/i, fits: d => d.sport === 'cricket' && d.teams.some(t => /^india( women)?$/i.test(t.name.trim())), why: 'India match: DD Sports carries it free by law' },
  { channel: /\bdd sports\b/i, fits: d => d.sport === 'football' && /\b(world cup|asian games|indian football league)\b/i.test(d.series), why: 'DD Sports free telecast' },
  { channel: /\bfifa\+/i, fits: d => d.sport === 'football' && /\bfifa\b/i.test(d.series), why: 'FIFA competition' },
  { channel: /\bkabaddi\b/i, fits: d => d.sport === 'kabaddi', why: 'kabaddi channel' },
  { channel: /\bwillow\b/i, fits: d => d.sport === 'cricket', why: 'cricket channel' },
];
export function iptvFor(match, screened) {
  const d = describe(match), pick = list => { const out = []; for (const e of list) for (const c of CHANNEL_MAP) if (c.channel.test(e.name) && c.fits(d)) { out.push({ ...e, why: c.why }); break; } return out; };
  return { linked: pick(screened.ok), rejected: pick(screened.rejected) };
}
export async function healthy(url, fetchImpl = fetch, ms = 6000) {   // stream answers 200 with a real playlist
  try { const r = await fetchImpl(url, { signal: AbortSignal.timeout(ms), headers: { range: 'bytes=0-2047' } }); if (!r.ok && r.status !== 206) return false; return /^\s*#EXTM3U/.test((await r.text()).slice(0, 2048)); } catch { return false; }
}

// ---------- Server-side poller: keeps the YouTube lives and the screened playlists fresh ----------
export function createWatchGuide({ fetchImpl = fetch, env = {}, log = () => {} } = {}) {
  const playlists = String(env.IPTV_PLAYLISTS || 'https://iptv-org.github.io/iptv/categories/sports.m3u,https://iptv-org.github.io/iptv/countries/in.m3u').split(',').map(s => s.trim()).filter(Boolean);
  const allowHosts = String(env.IPTV_ALLOWED_HOSTS || '').split(',').map(s => s.trim()).filter(Boolean);
  const busy = { yt: null, iptv: null }, waitMs = +env.WATCH_GUIDE_WAIT_MS || 4000;
  const st = { iptvTry: 0, lives: [], ytAt: 0, ytErr: '', ytChannels: {}, iptv: { ok: [], rejected: [] }, iptvAt: 0, iptvErr: '', entries: 0, health: new Map() };
  const free = { list: [], at: 0, busy: null, checked: 0 };
  const UA = { 'user-agent': 'ScoringHeroesWatchGuide/1.0', 'accept-language': 'en' };
  async function refreshYouTube() {   // all channels at once; one slow channel cannot hold the others up
    const res = await Promise.all(YT_CHANNELS.map(async c => {
      try { const r = await fetchImpl('https://www.youtube.com/' + c.handle + '/live', { headers: UA, signal: AbortSignal.timeout(12000) });
        const v = r.ok ? parseLivePage(await r.text()) : null; st.ytChannels[c.handle] = r.ok ? (v ? 'live' : 'not live') : 'HTTP ' + r.status;
        return v ? { ...v, channel: c.name, sports: c.sports } : null; } catch (e) { st.ytChannels[c.handle] = 'error'; return null; }
    }));
    st.lives = res.filter(Boolean); st.ytAt = Date.now(); return st.lives;
  }
  async function refreshIptv() {
    const all = [];
    for (const u of playlists) { try { const r = await fetchImpl(u, { headers: UA, signal: AbortSignal.timeout(20000) }); if (r.ok) all.push(...parseM3U(await r.text())); else st.iptvErr = 'HTTP ' + r.status + ' for ' + u; } catch (e) { st.iptvErr = e.message; } }
    const seen = new Set(), uniq = all.filter(e => !seen.has(e.url) && seen.add(e.url));   // the same stream listed in two playlists counts once
    if (uniq.length) { st.entries = uniq.length; st.iptv = screen(uniq, allowHosts); st.iptvAt = Date.now(); }
    if (uniq.length) st.freeCandidates = screenFree(uniq);
    return st.iptv;
  }
  async function check(url) { const h = st.health.get(url); if (h && Date.now() - h.t < 10 * 60e3) return h.ok; const ok = await healthy(url, fetchImpl); st.health.set(url, { ok, t: Date.now() }); return ok; }
  async function options(match, { country = 'IN', overrides = {}, own = [] } = {}) {
    // refresh in the background; a viewer waits at most `waitMs` for fresh lists, then gets what is already known
    if (!busy.yt && Date.now() - st.ytAt > 5 * 60e3) busy.yt = refreshYouTube().catch(e => { st.ytErr = e.message; st.ytAt = Date.now(); }).finally(() => { busy.yt = null; });
    if (!busy.iptv && Date.now() - st.iptvTry > 6 * 36e5) { st.iptvTry = Date.now(); busy.iptv = refreshIptv().catch(e => { st.iptvErr = e.message; }).finally(() => { busy.iptv = null; }); }
    const pending = [busy.yt, busy.iptv].filter(Boolean);
    if (pending.length) await Promise.race([Promise.all(pending), new Promise(r => setTimeout(r, waitMs))]);
    const iptv = iptvFor(match, st.iptv);
    await Promise.all(iptv.linked.map(async e => { e.healthy = await check(e.url); }));
    const play = [...own, ...youtubeFor(match, st.lives).map(y => ({ ...y, type: 'youtube' })), ...iptv.linked.filter(e => e.healthy).map(e => ({ name: e.name, kind: 'free-tv', type: 'hls', url: e.url }))];
    return { ok: true, match: describe(match), official: officialFor(match, country, overrides), play, iptv: { linked: iptv.linked, rejected: iptv.rejected.slice(0, 8), screenedAt: st.iptvAt, channels: st.entries }, youtube: { checkedAt: st.ytAt, channels: st.ytChannels }, demo: DEMO_FEED };
  }
  // Free sports TV list: refreshed with the playlists (every 6 hours); every candidate is checked to play before it is listed.
  async function refreshFree() {
    if (!st.freeCandidates || Date.now() - st.iptvAt > 6 * 36e5) { st.iptvTry = Date.now(); await refreshIptv().catch(e => { st.iptvErr = e.message; }); }
    const cand = (st.freeCandidates || []).slice(0, 60), out = [];
    for (let i = 0; i < cand.length; i += 6) {
      const part = cand.slice(i, i + 6), res = await Promise.all(part.map(c => playable(c.url, fetchImpl)));
      part.forEach((c, k) => { if (res[k]) out.push(c); });
    }
    free.checked = cand.length; free.list = out; free.at = Date.now(); return out;
  }
  function freeChannels() {
    if (!free.busy && Date.now() - free.at > 6 * 36e5) free.busy = refreshFree().catch(() => free.list).finally(() => { free.busy = null; });
    return free.list;
  }
  return { options, refreshYouTube, refreshIptv, refreshFree, freeChannels, state: st, free };
}
