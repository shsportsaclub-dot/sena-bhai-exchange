// Live matches for sports other than cricket, from ESPN's free public scoreboards (site.api.espn.com, no key).
// Score view and Live TV for every sport; points open only where sport-points.mjs finds a verified exchange price.
// Sports with no free public live source (badminton, kabaddi, table tennis, golf, esports) stay marked "No free live feed".
const BASE = 'https://site.api.espn.com/apis/site/v2/sports';
export const SPORT_FEEDS = {
  football: { name: 'Football / Soccer', paths: ['soccer/eng.1', 'soccer/esp.1', 'soccer/ger.1', 'soccer/ita.1', 'soccer/fra.1', 'soccer/uefa.champions', 'soccer/uefa.europa', 'soccer/ind.1', 'soccer/usa.1', 'soccer/ksa.1', 'soccer/fifa.world'] },
  tennis: { name: 'Tennis', paths: ['tennis/atp', 'tennis/wta'] },
  basketball: { name: 'Basketball', paths: ['basketball/nba', 'basketball/wnba'] },
  hockey: { name: 'Hockey', paths: ['hockey/nhl'] },
  rugby: { name: 'Rugby', paths: ['rugby/164205', 'rugby/180659', 'rugby/267979', 'rugby/270557'] },
  baseball: { name: 'Baseball', paths: ['baseball/mlb'] }
};
export const NO_FREE_FEED = ['badminton', 'kabaddi', 'table-tennis', 'volleyball', 'golf', 'esports'];
const num = v => (v == null || v === '' || isNaN(+v)) ? null : +v;
const S = v => String(v ?? '').trim();
const stateOf = st => { const ty = (st && st.type) || {}, s = S(ty.state); return { live: s === 'in', ended: s === 'post' || ty.completed === true, text: S(ty.shortDetail || ty.detail || ty.description) }; };
const sideName = c => { const a = c.athlete || {}, r = c.roster || {}, t = c.team || {}; return { n: S(a.displayName || r.displayName || t.displayName || t.name), s: S(a.shortName || r.shortDisplayName || t.abbreviation || t.shortDisplayName || a.displayName || t.name).slice(0, 18), img: S((a.flag && a.flag.href) || t.logo) }; };
// one row per match: home (or first player) on the left, away (or second player) on the right
export function rowsFrom(sport, j) {
  const league = S(j && j.leagues && j.leagues[0] && (j.leagues[0].name || j.leagues[0].abbreviation)), out = [];
  for (const ev of (j && Array.isArray(j.events) ? j.events : [])) {
    const groups = Array.isArray(ev.groupings) && ev.groupings.length ? ev.groupings.map(g => ({ label: S(g.grouping && (g.grouping.displayName || g.grouping.name)), comps: g.competitions || [] })) : [{ label: '', comps: ev.competitions || [] }];
    for (const g of groups) for (const c of g.comps) {
      const cs = Array.isArray(c.competitors) ? c.competitors : []; if (cs.length !== 2) continue;
      const [a, b] = cs.some(x => x.homeAway) ? [cs.find(x => x.homeAway === 'home') || cs[0], cs.find(x => x.homeAway === 'away') || cs[1]] : [...cs].sort((x, y) => (num(x.order) ?? 0) - (num(y.order) ?? 0));
      const st = stateOf(c.status || ev.status), A = sideName(a), B = sideName(b); if (!A.n || !B.n) continue;
      const score = x => sport === 'tennis' ? (Array.isArray(x.linescores) ? x.linescores.map(l => num(l.value)).filter(v => v != null) : []) : num(x.score);
      const tour = sport === 'tennis' ? S(ev.name || ev.shortName) : '';
      out.push({ id: 'x:' + sport + ':' + S(c.id || ev.id), sport, league: [tour || league || S(ev.name), g.label].filter(Boolean).join(' · '), time: S(c.date || ev.date), live: st.live, ended: st.ended, status: st.text,
        teams: [{ ...A, score: score(a), winner: a.winner === true }, { ...B, score: score(b), winner: b.winner === true }], venue: S(c.venue && c.venue.fullName) });
    }
  }
  return out;
}
export function createSportsFeed({ fetchImpl = (...a) => fetch(...a), base = BASE, now = () => Date.now(), ttlMs = 60_000 } = {}) {
  const cache = new Map();   // sport -> {t, rows, err}
  async function one(path, sport) {
    const r = await fetchImpl(base + '/' + path + '/scoreboard', { signal: AbortSignal.timeout(9000), headers: { accept: 'application/json' } });
    if (!r.ok) throw Error('HTTP ' + r.status); return rowsFrom(sport, await r.json()).map(m => ({ ...m, src: path }));
  }
  async function refresh(sport) {
    const f = SPORT_FEEDS[sport]; if (!f) return [];
    const res = await Promise.allSettled(f.paths.map(p => one(p, sport)));
    const seen = new Set(), rows = [];
    for (const x of res) if (x.status === 'fulfilled') for (const m of x.value) if (!seen.has(m.id)) { seen.add(m.id); rows.push(m); }
    const ok = res.some(x => x.status === 'fulfilled');
    const old = cache.get(sport); cache.set(sport, { t: now(), rows: ok ? rows : (old ? old.rows : []), err: ok ? '' : 'Feed unreachable' });
    return cache.get(sport).rows;
  }
  const pending = new Map();
  async function rows(sport) {
    const c = cache.get(sport); if (c && now() - c.t < ttlMs) return c.rows;
    if (!pending.has(sport)) pending.set(sport, refresh(sport).finally(() => pending.delete(sport)));
    if (c) return c.rows;   // answer at once with what we have; the refresh runs in the background
    return pending.get(sport);
  }
  // matches worth showing: live first, then today's and coming ones; finished ones only for a few hours
  const keep = m => { const t = Date.parse(m.time) || 0; return m.live || (m.ended ? t > now() - 6 * 3600e3 : t < now() + 7 * 864e5 && t > now() - 864e5); };   // live, finished in the last 6 hours, or starting within a week
  async function all() {
    const out = {};
    await Promise.all(Object.keys(SPORT_FEEDS).map(async k => { const L = (await rows(k).catch(() => [])).filter(keep); out[k] = L.sort((x, y) => (y.live - x.live) || (x.ended - y.ended) || String(x.time).localeCompare(String(y.time))); }));
    return out;
  }
  async function find(id) { const sport = String(id).split(':')[1]; if (!SPORT_FEEDS[sport]) return null; return (await rows(sport).catch(() => [])).find(m => m.id === id) || null; }
  return { all, find, rows, state: cache };
}
