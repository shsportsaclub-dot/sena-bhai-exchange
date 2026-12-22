// Extra odds companies that stand in when Sportbex is at its daily limit.
//  - OddsPapi (oddspapi.io): Betfair Exchange Match Odds for cricket. Free plan ~250 requests a month, so it is asked rarely.
//  - Fancy Odds (fancyodds.live): Match Odds, Bookmaker and Fancy lines. Sandbox keys (fg_test_…) use the sandbox address.
// Each reader answers in the shape the rest of Sena Bhai already reads (The Odds API events, or Sportbex fancy rows).
import { exchangeTeamKey } from './exchange-odds.mjs';

const LIMIT = 4 * 1024 * 1024;
const num = v => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : null; };
const pairKey = names => names.map(exchangeTeamKey).sort().join('|');

async function getJson(fetchImpl, url, headers, gate) {
  if (Date.now() < gate.until) { const e = Error('cooling down'); e.status = 429; e.cooling = true; throw e; }
  gate.calls++; gate.lastAt = Date.now();
  const r = await fetchImpl(url, { redirect: 'error', signal: AbortSignal.timeout(8000), headers: { accept: 'application/json', ...headers } });
  gate.lastStatus = r.status;
  if (r.status === 429 || r.status === 402) gate.until = Date.now() + 3600_000;   // quota used up: wait an hour before asking again
  if (!r.ok) { await r.body?.cancel?.(); const e = Error('HTTP ' + r.status); e.status = r.status; throw e; }
  const text = await r.text(); if (text.length > LIMIT) throw Error('answer too large');
  return JSON.parse(text);
}
const gateInfo = g => ({ calls: g.calls, lastAt: Number.isFinite(g.lastAt) ? g.lastAt : null, lastStatus: g.lastStatus, coolingUntil: g.until > Date.now() ? g.until : null });

// ---------- OddsPapi: Match Odds from Betfair Exchange (market 271, outcomes 271 = first team, 272 = second team) ----------
export const ODDSPAPI_BASE = 'https://api.oddspapi.io/v4';
const startOf = f => { for (const k of ['startTime', 'trueStartTime', 'scheduledTime', 'startDate', 'start']) { const v = f?.[k]; if (v == null) continue;
  const t = typeof v === 'number' ? (v < 1e12 ? v * 1000 : v) : Date.parse(v); if (Number.isFinite(t)) return t; } return null; };
export function oddspapiToEvents(fixture, odds, at = Date.now()) {
  const bf = odds?.bookmakerOdds?.['betfair-ex'], mk = bf?.markets?.['271'];
  const home = String(fixture?.participant1Name ?? '').trim(), away = String(fixture?.participant2Name ?? '').trim(), t = startOf(fixture);
  if (!mk || !home || !away || t == null) return null;
  const side = id => { const p = mk.outcomes?.[id]?.players?.['0'], meta = p?.exchangeMeta || {};
    const back = (meta.availableToBack || []).map(x => num(x?.price)).filter(x => x > 1), lay = (meta.availableToLay || []).map(x => num(x?.price)).filter(x => x > 1);
    const b = back.length ? Math.max(...back) : num(p?.price), l = lay.length ? Math.min(...lay) : null; return b > 1 && l > 1 ? { b, l } : null; };
  const h = side('271'), a = side('272'); if (!h || !a) return null;
  const stamp = new Date(at).toISOString();
  return { sport_key: 'oddspapi_cricket', home_team: home, away_team: away, commence_time: new Date(t).toISOString(),
    bookmakers: [{ key: 'betfair_ex_uk', last_update: stamp, markets: [
      { key: 'h2h', last_update: stamp, outcomes: [{ name: home, price: h.b }, { name: away, price: a.b }] },
      { key: 'h2h_lay', last_update: stamp, outcomes: [{ name: home, price: h.l }, { name: away, price: a.l }] }] }] };
}
export function createOddsPapiFeed({ key = '', fetchImpl = fetch, now = Date.now, base = ODDSPAPI_BASE } = {}) {
  const gate = { until: 0, calls: 0, lastAt: -Infinity, lastStatus: null };
  let fixtures = { at: -Infinity, list: [] };
  const q = p => base + p + (p.includes('?') ? '&' : '?') + 'apiKey=' + encodeURIComponent(key);
  // Answers like a fetch Response with The Odds API events, for the matches in play or starting within an hour (3 at most)
  async function respond() {
    const at = now();
    if (!key) return new Response('[]', { status: 400 });
    try {
      if (at - fixtures.at >= 6 * 3600_000) {
        const day = d => new Date(d).toISOString().slice(0, 10);
        const list = await getJson(fetchImpl, q(`/fixtures?sportId=27&from=${day(at - 86400_000)}&to=${day(at + 86400_000)}`), {}, gate);
        fixtures = { at, list: Array.isArray(list) ? list : Array.isArray(list?.data) ? list.data : [] };
      }
      const due = fixtures.list.filter(f => f?.hasOdds !== false && f?.statusId !== 2 && (f?.statusId === 1 || (startOf(f) != null && startOf(f) <= at + 3600_000 && startOf(f) >= at - 12 * 3600_000))).slice(0, 3);
      const out = [];
      for (const f of due) { const o = await getJson(fetchImpl, q('/odds?fixtureId=' + encodeURIComponent(f.fixtureId)), {}, gate); const ev = oddspapiToEvents(f, o, now()); if (ev) out.push(ev); }
      return new Response(JSON.stringify(out), { status: 200, headers: { 'content-type': 'application/json' } });
    } catch (e) { return new Response('[]', { status: e?.status || 502 }); }
  }
  async function check() { try { const s = await getJson(fetchImpl, q('/sports'), {}, gate); return { ok: Array.isArray(s), status: 200 }; } catch (e) { return { ok: false, status: e?.status ?? null }; } }
  return { configured: !!key, respond, check, cooling: () => gate.until > Date.now(), info: () => gateInfo(gate) };
}

// ---------- Fancy Odds: Fancy lines and Bookmaker (and Match Odds) by event ----------
export const FANCYODDS_LIVE = 'https://api.fancyodds.live', FANCYODDS_SANDBOX = 'https://api-sandbox.fancyodds.live';
// A fancy "line" runner: back = YES (price is the run line, size the rate), lay = NO. Bookmaker "rate": price per 100.
export function fancyoddsRows(event) {
  const rows = [], bookmaker = [];
  for (const m of Array.isArray(event?.markets) ? event.markets : []) {
    const open = String(m?.status ?? '').toUpperCase() === 'OPEN' && !m?.stale;
    if (m?.type === 'fancy' && m?.format === 'line') {
      const r = (m.runners || [])[0]; if (!r) continue; const name = String(m.name ?? r.name ?? '').trim(); if (!name || name.length > 80) continue;
      const y = (r.back || [])[0], n = (r.lay || [])[0], status = String(m.status ?? '').replace(/_/g, ' ');
      rows.push({ key: 'sbffo' + String(m.id ?? rows.length).replace(/[^\w-]/g, ''), n: name, no: num(n?.price), noRate: num(n?.size), yes: num(y?.price), yesRate: num(y?.size),
        susp: !open || String(r.status ?? 'OPEN').toUpperCase() !== 'OPEN' || (num(n?.price) == null && num(y?.price) == null), status: open ? null : status.charAt(0) + status.slice(1).toLowerCase(), kind: 'session' });
    } else if (m?.type === 'bookmaker' && bookmaker.length === 0) {
      for (const r of m.runners || []) { const name = String(r?.name ?? '').trim(); if (!name) continue;
        const back = num((r.back || [])[0]?.price), lay = num((r.lay || [])[0]?.price);
        bookmaker.push({ n: name, back, lay, susp: !open || String(r.status ?? 'OPEN').toUpperCase() !== 'OPEN' || back == null || lay == null, status: open ? null : String(m.status), market: String(m.name ?? 'Bookmaker').slice(0, 60) }); }
    }
  }
  return { rows: rows.slice(0, 60), bookmaker: bookmaker.slice(0, 10) };
}
export function createFancyOddsFeed({ key = '', fetchImpl = fetch, now = Date.now, ttl = 5_000 } = {}) {
  const base = /^fg_test_/.test(key) ? FANCYODDS_SANDBOX : FANCYODDS_LIVE, headers = { 'x-api-key': key };
  const gate = { until: 0, calls: 0, lastAt: -Infinity, lastStatus: null };
  let events = { at: -Infinity, list: [] }; const cache = new Map(), pending = new Map();
  async function list(at) {
    if (at - events.at < 60_000) return events.list;
    const j = await getJson(fetchImpl, base + '/v1/events?sport=cricket&state=inplay', headers, gate);
    events = { at, list: Array.isArray(j?.events) ? j.events : Array.isArray(j) ? j : [] }; return events.list;
  }
  // The event whose name holds both team names (e.g. "Melbourne Renegades v Sydney Sixers"), or null
  async function eventFor(names, at) {
    if (names.length !== 2) return null; const want = pairKey(names);
    const hits = (await list(at)).filter(e => { const parts = String(e?.name ?? '').split(/\s+(?:v|vs|v\.)\s+/i); return parts.length === 2 && pairKey(parts) === want; });
    return hits.length === 1 ? hits[0] : null;
  }
  async function fancy(names) {
    const at = now(); if (!key) return { state: 'off', rows: [] };
    try {
      const ev = await eventFor(names, at); if (!ev) return { state: 'no-event', rows: [] };
      const hit = cache.get(ev.id); if (hit && at - hit.at < ttl) return hit.answer;
      if (pending.has(ev.id)) return pending.get(ev.id);   // one capture on its way serves every reader
      const job = (async () => { try { return await capture(ev, at); } finally { pending.delete(ev.id); } })(); pending.set(ev.id, job); return job;
    } catch (e) { return { state: 'error', httpStatus: e?.status ?? null, rows: [] }; }
  }
  async function capture(ev, at) {
    try {
      const j = await getJson(fetchImpl, base + '/v1/events/' + encodeURIComponent(ev.id), headers, gate);
      const { rows, bookmaker } = fancyoddsRows(j?.event ?? j);
      const answer = { state: rows.length ? 'ok' : 'empty', rows, bookmaker, at, source: 'fancyodds' };
      cache.set(ev.id, { at, answer }); for (const [k, v] of cache) if (at - v.at > 60_000) cache.delete(k);
      return answer;
    } catch (e) { return { state: 'error', httpStatus: e?.status ?? null, rows: [] }; }
  }
  async function check() { try { await getJson(fetchImpl, base + '/v1/events?sport=cricket', headers, gate); return { ok: true, status: 200 }; } catch (e) { return { ok: false, status: e?.status ?? null }; } }
  return { configured: !!key, sandbox: base === FANCYODDS_SANDBOX, fancy, check, cooling: () => gate.until > Date.now(), info: () => gateInfo(gate) };
}
