// Demo odds made from the live score itself (no outside odds key): Match Odds, Bookmaker and over-runs sessions.
// They are worked out once per score change and the same capture is served to every viewer.
// Always labelled "Demo odds"; "Exchange odds" stay only for verified outside exchange prices.
import { buildMarkets } from './public/rates.mjs';
import { marketClosed, isSuperOverPhase } from './market-close.mjs';

const signature = m => JSON.stringify([m.inn, m.batFirst, m.balls, m.target ?? null, (m.sc || []).map(s => [s?.r, s?.w, s?.b]), !!m.started, (m.teams || []).map(t => t?.n)]);
const usable = m => !!m && !m.demo && !marketClosed(m) && !isSuperOverPhase(m) && m.started && !m.ended &&
  Array.isArray(m.teams) && m.teams.length === 2 && m.teams.every(t => typeof t?.n === 'string' && t.n) &&
  Array.isArray(m.sc) && m.sc.length === 2 && m.sc.every(s => Number.isSafeInteger(s?.r) && Number.isSafeInteger(s?.b) && Number.isSafeInteger(s?.w)) &&
  Number.isSafeInteger(m.balls) && m.balls > 0 && m.balls <= 300 && (m.inn === 0 || m.inn === 1);

export function createDemoMarkets({ build = buildMarkets, now = Date.now } = {}) {
  const captured = new Map();   // match id -> {sig, at, markets}
  let builds = 0;
  function capture(m) {
    if (!usable(m)) { captured.delete(m?.id); return null; }
    const sig = signature(m), hit = captured.get(m.id);
    if (hit && hit.sig === sig) return hit;
    // Short names for the session line titles; no player lines (those would need a guess)
    const teams = m.teams.map(t => ({ n: t.n, s: t.s || t.n.slice(0, 3).toUpperCase() }));
    const markets = build({ teams, started: true, inn: m.inn, sc: m.sc, balls: m.balls, batFirst: m.batFirst === 1 ? 1 : 0, target: m.target });
    builds++;
    const cap = { sig, at: now(), markets };
    captured.set(m.id, cap);
    if (captured.size > 200) captured.delete(captured.keys().next().value);
    return cap;
  }
  return { capture, get: id => captured.get(id) ?? null, builds: () => builds, forget: id => captured.delete(id) };
}

// Check a player's pick against the captured demo market: same price or line as on screen, else "Odds changed".
export function demoSelection(cap, input) {
  if (!cap) return { ok: false, error: 'Demo odds unavailable. No points placed.' };
  const changed = { ok: false, code: 'ODDS_CHANGED', error: 'Odds changed. No bet placed. Select the new odds and place again.' };
  if (input.mk === 'mo' || input.mk === 'bm') {
    const mk = cap.markets.find(x => x.key === input.mk); if (!mk || !['back', 'lay'].includes(input.kind)) return { ok: false, error: 'This market is not open' };
    const r = mk.run.find(x => x.n === input.runner), rate = r?.[input.kind === 'back' ? 'b' : 'l']?.[0];
    if (!r || typeof input.rate !== 'number' || rate !== input.rate) return changed;
    return { ok: true, selection: { type: mk.type, mk: mk.key, mkName: mk.name, kind: input.kind, rate, runner: r.n, marketSource: 'demo' } };
  }
  const fancy = cap.markets.find(x => x.type === 'fancy'), r = fancy?.run.find(x => x.key === input.mk);
  if (!r || !['yes', 'no'].includes(input.kind)) return { ok: false, error: 'This session line is not open' };
  const line = input.kind === 'no' ? r.no : r.yes;
  if (typeof input.line !== 'number' || input.line !== line) return changed;
  return { ok: true, selection: { type: 'fancy', mk: r.key, mkName: r.n, kind: input.kind, line, o: r.o, inn: r.inn, runner: r.n + ' ' + input.kind.toUpperCase(), marketSource: 'demo' } };
}
