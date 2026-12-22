// Match-winner points for sports other than cricket (football, basketball, hockey, baseball, tennis).
// Same rules as cricket: points open only on a verified Betfair Exchange price (via The Odds API, h2h back and lay),
// the price is good for 60 seconds, the market closes when the match ends, management suspensions apply, and
// in low-scoring sports the market suspends for a few seconds after every score change.
// Settlement uses the final result from the score feed: the winner, a Draw where the exchange lists one, otherwise void.
import { makeExchangeOdds } from './exchange-odds.mjs';
import { profitIf } from './public/rates.mjs';

const URL = key => 'https://api.the-odds-api.com/v4/sports/' + key + '/odds?bookmakers=betfair_ex_uk&markets=h2h&oddsFormat=decimal';
const FRESH = 60_000, MIN_PER_KEY = 300_000, MAX_PER_DAY = 12;
export const SCORE_SUSPEND_MS = 10_000;

// score-feed league (ESPN path) -> exchange competition (The Odds API sport key)
export const SPORT_ODDS_KEYS = {
  'soccer/eng.1': 'soccer_epl', 'soccer/esp.1': 'soccer_spain_la_liga', 'soccer/ger.1': 'soccer_germany_bundesliga',
  'soccer/ita.1': 'soccer_italy_serie_a', 'soccer/fra.1': 'soccer_france_ligue_one', 'soccer/uefa.champions': 'soccer_uefa_champs_league',
  'soccer/uefa.europa': 'soccer_uefa_europa_league', 'soccer/usa.1': 'soccer_usa_mls',
  'basketball/nba': 'basketball_nba', 'basketball/wnba': 'basketball_wnba', 'hockey/nhl': 'icehockey_nhl', 'baseball/mlb': 'baseball_mlb'
};
const SLAMS = [[/australian open/i, 'aus_open_singles'], [/french open|roland[- ]garros/i, 'french_open'], [/wimbledon/i, 'wimbledon'], [/us open/i, 'us_open']];
export function sportOddsKey(row) {
  if (!row || typeof row.src !== 'string') return null;
  if (SPORT_ODDS_KEYS[row.src]) return SPORT_ODDS_KEYS[row.src];
  const tour = row.src === 'tennis/atp' ? 'atp' : row.src === 'tennis/wta' ? 'wta' : null;
  if (!tour || !/singles/i.test(row.league || '')) return null;
  const slam = SLAMS.find(([re]) => re.test(row.league || ''));
  return slam ? 'tennis_' + tour + '_' + slam[1] : null;
}
// sports whose score changes rarely enough to pause the market after each goal / run
const SCORE_PAUSE = new Set(['football', 'hockey', 'baseball', 'rugby']);
const closedStatus = s => /postponed|cancel|abandon|suspended|delayed/i.test(String(s || ''));
export const sportMarketClosed = row => !!row && (row.ended || closedStatus(row.status));
const iso = t => { const ms = Date.parse(t); return Number.isFinite(ms) ? new Date(ms).toISOString() : ''; };
// the shape exchange-odds.mjs matches on: two team names and the exact start time
const fixture = row => ({ id: row.id, teams: row.teams.map(t => ({ n: t.n })), time: iso(row.time) });

export const SPORTBEX_GAP = 10_000;
export function createSportOdds({ enabled = false, key, plan = null, sportbex = null, now = Date.now, fetchImpl = fetch } = {}) {
  // Sportbex, when the Super Admin chose it: every Betfair match of the sport, no monthly limit
  const hub = () => { const h = typeof sportbex === 'function' ? sportbex() : sportbex; return h?.configured ? h : null; };
  const sbSport = row => (row?.sport === 'football' || row?.sport === 'tennis' || row?.sport === 'basketball' || row?.sport === 'hockey' || row?.sport === 'baseball' || row?.sport === 'rugby') ? row.sport : null;
  const keyOf = row => { const h = hub(); if (h) { const s = sbSport(row); return s && h.feed(s) ? 'sportbex_' + s : null; } return sportOddsKey(row); };
  let sbHub = null;
  const keyNow = () => { const k = typeof key === 'function' ? key() : key; return typeof k === 'string' ? k.trim() : ''; };
  const isOn = () => !!(enabled && (hub() || keyNow()));
  const engines = new Map(), lastByKey = new Map();
  let day = '', count = 0, engineKey = '';
  const engine = k => {
    if (k.startsWith('sportbex_')) {
      const h = hub(); if (h !== sbHub) { for (const n of [...engines.keys()]) if (n.startsWith('sportbex_')) engines.delete(n); sbHub = h; }
      if (!engines.has(k)) { const f = h?.feed(k.slice(9)); engines.set(k, makeExchangeOdds({ url: f ? 'https://sportbex.feed/' + k : undefined, exchangeKey: 'betfair_ex_uk', sportKey: k, now, fetchImpl: () => f.respond() })); }
      return engines.get(k);
    }
    const apiKey = keyNow(); if (apiKey !== engineKey) { for (const n of [...engines.keys()]) if (!n.startsWith('sportbex_')) engines.delete(n); engineKey = apiKey; }
    if (!engines.has(k)) engines.set(k, makeExchangeOdds({ url: apiKey ? URL(k) : undefined, key: apiKey, exchangeKey: 'betfair_ex_uk', sportKey: k, now, fetchImpl }));
    return engines.get(k);
  };
  const budget = at => { const d = new Date(at).toISOString().slice(0, 10); if (d !== day) { day = d; count = 0; } return MAX_PER_DAY - count; };
  // when the next price check for this competition is allowed (null when it is allowed now)
  function retryAt(k, at = now()) {
    if (!isOn() || !k) return null;
    if (k.startsWith('sportbex_')) { const next = (lastByKey.get(k) ?? -Infinity) + SPORTBEX_GAP; return next > at ? next : null; }
    if (plan?.paid()) return plan.nextAt(k, at);
    if (budget(at) <= 0) return Date.parse(day + 'T00:00:00Z') + 86400_000;
    const next = (lastByKey.get(k) ?? -Infinity) + MIN_PER_KEY;
    return next > at ? next : null;
  }
  // Ask the exchange for fresh prices of this row's competition (one call per competition, paced by the plan).
  async function refresh(row) {
    const k = keyOf(row), at = now();
    if (!isOn() || !k || sportMarketClosed(row) || retryAt(k, at)) return false;
    if (k.startsWith('sportbex_')) { lastByKey.set(k, at); return engine(k).refresh(); }
    if (!plan?.paid()) count++;
    lastByKey.set(k, at); plan?.take(k, at);
    const e = engine(k);
    return e.refresh().finally(() => plan?.note(e.diagnostics()));
  }
  // The verified quote for one row, in the same shape cricket uses: {id, updatedAt, expiresAt, runners:[{name, back, lay}]}
  function quote(row, rows = [row], at = now()) {
    const k = keyOf(row);
    if (!isOn() || !k || !engines.has(k) || sportMarketClosed(row)) return null;
    const f = k.startsWith('sportbex_') ? hub()?.feed(k.slice(9)) : null;
    const fit = x => f ? { ...x, time: f.alignTime(x.teams.map(t => t.n), x.time) } : x;
    const same = rows.filter(r => keyOf(r) === k).map(fixture).map(fit);
    const q = engines.get(k).resolve(fit(fixture(row)), same, at);
    if (!q) return null;
    return { id: row.id, updatedAt: q.expiresAt - FRESH, expiresAt: q.expiresAt, runners: q.market.run.map(r => ({ name: r.n, back: r.b[0], lay: r.l[0] })) };
  }
  return { get configured() { return isOn(); }, refresh, quote, retryAt, keyOf };
}

// Pauses the market after a score change in low-scoring sports. Remembers the last score it saw for each match.
export function createScorePause({ now = Date.now, ms = SCORE_SUSPEND_MS } = {}) {
  const last = new Map(), until = new Map();
  return {
    see(row) {
      if (!row?.live || !SCORE_PAUSE.has(row.sport)) return;
      const s = JSON.stringify(row.teams.map(t => t.score));
      if (last.has(row.id) && last.get(row.id) !== s) until.set(row.id, now() + ms);
      last.set(row.id, s);
    },
    paused: id => (until.get(id) || 0) > now(),
    until: id => until.get(id) || 0
  };
}

const price = x => typeof x === 'number' && Number.isFinite(x) && x > 1;
// The Match Odds market a player may use right now, or null. Runners: both sides, plus Draw when the exchange lists it.
export function freshSportMarket(row, q, { paused = false, at = Date.now() } = {}) {
  if (!row || sportMarketClosed(row) || paused || !q || q.id !== row.id) return null;
  if (!Number.isSafeInteger(q.updatedAt) || !Number.isSafeInteger(q.expiresAt) || q.updatedAt > at || at - q.updatedAt >= FRESH || q.expiresAt <= at || q.expiresAt - q.updatedAt !== FRESH) return null;
  const names = row.teams.map(t => t.n), rs = q.runners;
  if (names.length !== 2 || new Set(names).size !== 2 || !Array.isArray(rs) || (rs.length !== 2 && rs.length !== 3)) return null;
  const allowed = [...names, 'Draw'];
  if (new Set(rs.map(r => r.name)).size !== rs.length || !names.every(n => rs.some(r => r.name === n)) || !rs.every(r => allowed.includes(r.name) && price(r.back) && price(r.lay) && r.back <= r.lay)) return null;
  return { key: 'mo', name: 'Match Odds', type: 'odds', run: rs.map(r => ({ n: r.name, b: [r.back], l: [r.lay] })) };
}
export function sportSelection(row, q, input, opts = {}) {
  if (!row || sportMarketClosed(row)) return { ok: false, error: 'Odds closed' };
  if (opts.paused) return { ok: false, code: 'MARKET_SUSPENDED', error: 'Match Odds suspended. No points placed.' };
  const m = freshSportMarket(row, q, opts);
  if (!m) return { ok: false, error: 'Verified market odds unavailable. No points placed.' };
  if (input.mk !== 'mo' || !['back', 'lay'].includes(input.kind)) return { ok: false, error: 'This market has no verified point rate' };
  const r = m.run.find(x => x.n === input.runner), rate = r?.[input.kind === 'back' ? 'b' : 'l']?.[0];
  if (!r || typeof input.rate !== 'number' || rate !== input.rate) return { ok: false, code: 'ODDS_CHANGED', error: 'Odds changed. No bet placed. Select the new odds and place again.' };
  return { ok: true, selection: { type: 'odds', mk: 'mo', mkName: m.name, kind: input.kind, rate, runner: r.n, marketSource: 'betfair_ex_uk', quoteUpdatedAt: q.updatedAt, ...(m.run.some(x => x.n === 'Draw') ? { drawListed: true } : {}) } };
}
// Profit / loss for a finished sport match, or null while it is still open. Called off, or level with no Draw runner: void (0).
export function settleSport(b, row) {
  if (!row) return null;
  if (closedStatus(row.status) && !row.live) return 0;
  if (!row.ended) return null;
  const w = row.teams.findIndex(t => t.winner);
  if (w >= 0) return profitIf(b, row.teams[w].n);
  const [a, c] = row.teams.map(t => t.score);
  const level = typeof a === 'number' && a === c;
  if (level && (b.runner === 'Draw' || b.drawListed)) return profitIf(b, 'Draw');
  return 0;
}
