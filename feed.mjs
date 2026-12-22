import {observeBallEvents,buildBallTimeline,recentOvers,overScores} from './score-ball-events.mjs';
import {firstInningsAt,readChaseSnapshot} from './public/compact-score.mjs';
import {recordFinalStatus} from './market-close.mjs';
import {officialDomesticClosure} from './official-domestic-closure.mjs';
import {autoSuspend,noteScoreChange,scoreSnapshot,trackScore} from './market-state.mjs';
// Live cricket matches from the scoring server (server-to-server, so no browser CORS problems).
// If the feed cannot be reached, two demo matches keep the site usable and are labelled DEMO.
const FEED = (process.env.FEED_URL || 'https://scoring-heroes-api.onrender.com').replace(/\/$/, '');
export const matches = new Map();   // id -> match state
export let source = 'loading';
export let lastListOkAt = 0;   // last time the live list answered
const oversToBalls = o => { const [a, b] = String(o ?? 0).split('.'); return (+a || 0) * 6 + (+b || 0); };
export const isTestFormat = fmt=>/\btest\b/i.test(fmt??'');
const formatBalls = t => /odi|50/i.test(t) ? 300 : /t10/i.test(t) ? 60 : isTestFormat(t) ? 0 : 120;
const low = s => String(s || '').toLowerCase();
export function winnerFrom(m) {
  const s = low(m.statusText).trim().replace(/\s+/g,' ');
  if (/^(?:match\s+)?(?:tie|tied|no result|abandoned|drawn|cancelled|canceled)(?:\b|[.!]?$)/.test(s)) return -1;
  const i = m.teams.findIndex(t => {
    const name=low(t.n).trim().replace(/\s+/g,' ');
    return name && s.startsWith(name+' ') && /^(?:won|wins)(?: by \d+ (?:runs?|wickets?)(?:\b.*)?| \((?:dls|dl|d\/l|super over)[^)]*\)| on a super over)?[.!]?$/.test(s.slice(name.length+1));
  });
  return i<0 ? null : i;
}
async function getJSON(url, ms = 12000) { const r = await fetch(url, { signal: AbortSignal.timeout(ms), headers: { accept: 'application/json' } }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }
export function fromList(r) {
  const T = (r.teams || []).map(x => ({ n: x.name, s: x.short || String(x.name).slice(0, 3).toUpperCase(), img: x.img || '' }));
  const N = formatBalls(r.type); if (T.length !== 2) return null;
  const old = matches.get(r.id) || {};
  const rows = (r.score || []).filter(x => x && x.r != null);
  let bf = rows.length ? T.findIndex(t => low(rows[0].inning).startsWith(low(t.n))) : 0; if (bf < 0) bf = old.batFirst ?? 0;
  const sc = [{ r: 0, w: 0, b: 0 }, { r: 0, w: 0, b: 0 }]; rows.slice(0, 2).forEach((x, i) => sc[i] = { r: +x.r || 0, w: +x.w || 0, b: oversToBalls(x.o) });
  const fresh = old.detailAt && Date.now() - old.detailAt < 45e3;   // the per-match journal is fresher than the list
  const m = { ...old, id: r.id, live: true, league: r.series || '', venue: r.venue || '', teams: T, balls: N, fmt: r.type, rank: r.drawRank ?? 999,
    time: r.dateTimeGMT || r.date || '', started: !!r.started, ended: !!r.ended || !!old.ended, seenAt: Date.now() };
  if (isTestFormat(m.fmt) && (!fresh || !old.testInnings?.length)) m.testInnings=rows.slice(0,4).map(x=>({team:String(x.inning??'').replace(/ innings.*$/i,''),r:+x.r,w:+x.w||0,b:oversToBalls(x.o)}));
  recordFinalStatus(m,r.status);
  if (!fresh) { const before=old.sc?scoreSnapshot(old):null; m.chase=null; m.comparison=null; m.sc = sc; m.inn = rows.length > 1 ? 1 : 0; m.batFirst = bf; m.statusText = r.status || old.statusText || ''; noteScoreChange(m,before); if(!isTestFormat(m.fmt))trackScore(m,'list'); }
  if (m.ended && m.winner == null) { m.statusText = r.status || m.statusText; m.winner = winnerFrom(m); if (m.winner === null) delete m.winner; }
  const official=officialDomesticClosure(m);
  // Expose the official final only as a display/availability override. The
  // score provider still owns ended/winner for normal automatic settlement.
  if(official&&!m.ended){m.marketFinal=official.status;m.resultSource=official.source;}
  return m;
}
export async function refreshList() {
  try {
    const j = await getJSON(FEED + '/api/live'); if (!Array.isArray(j.matches)) throw new Error('bad list');
    for (const r of j.matches) { const m = fromList(r); if (m) matches.set(m.id, m); }
    for (const [id, m] of matches) if (m.demo) matches.delete(id);
    source = 'live'; lastListOkAt = Date.now();
  } catch (e) { if (source !== 'live') { source = 'demo'; if (![...matches.values()].some(m => m.demo)) seedDemo(); } }
  // forget old matches nobody needs (kept 2 days after they leave the list)
  for (const [id, m] of matches) if (!m.demo && Date.now() - (m.seenAt || 0) > 2 * 864e5) matches.delete(id);
}
export async function refreshDetail(m) {
  if (!m || !m.live) return;
  try {
    const j = await getJSON(FEED + '/api/match-journal?id=' + encodeURIComponent(m.id)); const J = j.journal || {}, sc = J.sc || {};
    m = matches.get(m.id) || m;
    const before = m.sc ? scoreSnapshot(m) : null;
    for(const status of [J.mi?.status, J.status, sc.status]) recordFinalStatus(m,status);
    const priorEvent=m.scoreEvent?.id, now=Date.now();
    observeBallEvents(m,J,now);
    if(m.scorePhase?.code==='review')autoSuspend(m,'REVIEW');
    if(m.scoreEvent?.code==='out'&&m.scoreEvent.id!==m.wicketSuspendedFor){m.wicketSuspendedFor=m.scoreEvent.id;autoSuspend(m,'WICKET');}
    if(Array.isArray(J.balls))m.ballTimeline=buildBallTimeline(J.balls,m.fmt);
    const cards = sc.scorecard || []; if (!cards.length) { if (J.ended && J.status) { m.statusText = J.status; m.ended = true; m.winner = winnerFrom(m); } return; }
    if(isTestFormat(m.fmt)){
      m.testInnings=cards.slice(0,4).filter(c=>c.totals?.r!=null).map(c=>({team:String(c.inning??'').replace(/ innings.*$/i,''),r:+c.totals.r,w:+c.totals.w||0,b:oversToBalls(c.totals.o)}));
      if(sc.status||J.status)m.statusText=sc.status||J.status;
      if(J.ended||sc.live?.state==='complete'){m.ended=true;m.winner=winnerFrom(m);}
      m.detailAt=Date.now();
      return;
    }
    const ix = Math.min(1, cards.length - 1), card = cards[cards.length - 1];
    cards.slice(0, 2).forEach((c, i) => { const t = c.totals || {}; if (t.r != null) m.sc[i] = { r: +t.r, w: +t.w || 0, b: oversToBalls(t.o) }; });
    const prevInn = m.inn; m.inn = ix;
    const bt = m.teams.findIndex(t => low(card.inning).startsWith(low(t.n))); if (bt >= 0) m.batFirst = ix === 0 ? bt : 1 - bt;
    const nm = b => b.batsman?.name || b.name || '';
    const count = v => Number.isSafeInteger(+v) && +v >= 0 ? +v : 0;
    m.allBat = (card.batting || []).map(b => {
      const r = +b.r || 0, balls = +b.b || 0, sr = Number.isFinite(+b.sr) && b.sr !== '' && b.sr != null ? +b.sr : balls ? r * 100 / balls : null;
      return { name: nm(b), r, b: balls, f: count(b['4s']), x: count(b['6s']), sr: sr === null ? null : Math.round(sr * 100) / 100, out: !/not out|batting/i.test(b['dismissal-text'] || 'not out'), s: b.strike === 'S', ns: b.strike === 'N' };
    }).filter(b => b.name);
    const inningBalls = (J.balls || []).filter(b => +(b.inning ?? b.innings) === ix + 1);
    const lastBall = inningBalls.reduce((a, b) => !a || +b.over > +a.over || (+b.over === +a.over && +b.ball >= +a.ball) ? b : a, null);
    m.batters = m.allBat.filter(b => !b.out).slice(-2);
    // Who is on strike: the scorecard's S mark, else the batter who is not marked N, else the batter who faced the last ball.
    if (m.batters.length === 2 && !m.batters.some(b => b.s)) {
      const k = m.batters.findIndex(b => b.ns) >= 0 ? m.batters.findIndex(b => !b.ns) : m.batters.findIndex(b => b.name === lastBall?.batsman);
      if (k >= 0) m.batters[k] = { ...m.batters[k], s: true };
    }
    m.batters = m.batters.map(({ ns, ...b }) => b);
    const bowlers = card.bowling || [], bname = b => b.bowler?.name || b.name || '';
    const bw = bowlers.filter(b => b.on || b.current).pop() || (lastBall?.bowler && bowlers.find(b => bname(b) === lastBall.bowler)) || bowlers.slice(-1)[0];
    m.bowler = bw ? { name: bname(bw), o: bw.o, r: bw.r, w: bw.w } : null;
    m.recentOvers = recentOvers(J.balls, ix + 1, 2);
    m.overScores = overScores(J.balls);
    const target = sc.live?.target;
    m.target = Number.isSafeInteger(target) && target > 0 ? target : null;
    // Metrics are separate from the engine's target/settlement state.
    const status=sc.status||J.status||m.statusText;
    const chasing=m.teams[1-m.batFirst];
    const firstLabel=cards[0]?.inning;
    m.shortenedInnings=[...cards.map(c=>c.inning),sc.live?.text,sc.live?.status,status].some(x=>/\b(?:rain|revised|reduced|shortened|dls|duckworth)\b/i.test(String(x??'')));
    m.chase=ix===1?readChaseSnapshot(sc.live,m.sc[ix],[chasing?.n,chasing?.s],status):null;
    m.comparison=ix===1&&!/\bsuper[- ]over\b/i.test(String(status??''))?firstInningsAt(J.points,firstLabel,m.sc[0],m.sc[1].b,J.balls):null;

    const balls = (J.balls || []).filter(b => { const i = b.inning ?? b.innings; return i == null || +i === ix + 1; }).slice(-18);
    const strip = balls.map(b => { if (b.wicket || b.dismissal || b.out) return 'W'; if (b.wide) return 'wd'; if (b.noball) return 'nb'; return +(b.runs ?? b.batsman_run ?? 0) || 0; });
    if (m.strip && strip.length && (strip.length !== m.strip.length || strip.join() !== m.strip.join())) {
      const last = strip[strip.length - 1]; const ev = last === 'W' ? 'OUT' : last === 6 ? 'SIX' : last === 4 ? 'FOUR' : null;
      if (ev) { m.ev = ev; m.evAt = Date.now(); }
    }
    m.strip = strip;
    // OUT animation: from the delivery list, or from the scorecard when its wicket count rises before the delivery is listed.
    const wk = m.sc[ix]?.w, wkKey = ix + ':' + wk, freshEvent = m.scoreEvent && m.scoreEvent.id !== priorEvent;
    if (freshEvent && m.scoreEvent.code === 'out') {
      if (m.outShown === wkKey) m.scoreEvent = null; else m.outShown = wkKey;
    } else if (before && prevInn === ix && Number.isSafeInteger(wk) && wk > (before.sc?.[ix]?.w ?? wk) && m.outShown !== wkKey && m.started) {
      m.scoreEvent = { code: 'out', label: 'OUT · WICKET', id: 'w' + wkKey, at: now }; m.scorePhase = null; m.outShown = wkKey;
      if (m.wicketSuspendedFor !== m.scoreEvent.id) { m.wicketSuspendedFor = m.scoreEvent.id; autoSuspend(m, 'WICKET'); }
    }
    noteScoreChange(m, before ? { ...before, inn: prevInn } : null);
    trackScore(m, 'journal');
    if (sc.status || J.status) m.statusText = sc.status || J.status;
    if (J.ended || sc.live?.state === 'complete') { m.ended = true; m.winner = winnerFrom(m); }
    m.detailAt = Date.now(); m.started = m.started || m.sc[0].b > 0;
    trackLines(m);
  } catch { }
}
// Session runs at the moment an over finishes are remembered, so a late poll still settles on the right number.
export function trackLines(m) {
  const s = m.sc[m.inn]; m.overRuns = m.overRuns || {};
  for (const o of [3, 6, 10, 15, 20, 30, 40, 50]) { const k = m.inn + '_' + o; if (!(k in m.overRuns) && s.b === o * 6) m.overRuns[k] = s.r; }
  m.plines = m.plines || {};
  for (const x of m.batters || []) { const k = x.name + '_' + m.inn; if (!(m.plines[k] > x.r)) m.plines[k] = x.r + 10 + Math.round(Math.random() * 12); }
}
/* ---------- demo matches (only when the feed is down) ---------- */
const T = (n, s, p) => ({ n, s, p });
function seedDemo() {
  const mk = (id, a, b, league) => { const m = { id, demo: true, league, teams: [a, b], balls: 120, fmt: 't20', batFirst: 0, inn: 0, started: true, ended: false, sc: [{ r: 0, w: 0, b: 0 }, { r: 0, w: 0, b: 0 }], strip: [], batters: [{ name: a.p[0], r: 0, b: 0, s: true }, { name: a.p[1], r: 0, b: 0 }], next: 2, bowler: { name: b.p[10], o: 0, r: 0, w: 0 }, rank: 1, seenAt: Date.now() }; for (let i = 0; i < 40; i++) demoStep(m); m.ev = null; m.susp = 0; matches.set(id, m); };
  mk('demo1', T('India', 'IND', ['R Sharma', 'S Gill', 'V Kohli', 'S Iyer', 'KL Rahul', 'H Pandya', 'R Jadeja', 'A Patel', 'K Yadav', 'J Bumrah', 'M Siraj']), T('Australia', 'AUS', ['T Head', 'D Warner', 'M Marsh', 'S Smith', 'G Maxwell', 'M Stoinis', 'A Carey', 'P Cummins', 'M Starc', 'A Zampa', 'J Hazlewood']), 'DEMO · T20');
  mk('demo2', T('Hyderabad Strikers', 'HYD', ['A Rao', 'K Reddy', 'S Varma', 'P Naidu', 'R Goud', 'V Chary', 'M Khan', 'T Babu', 'N Raju', 'S Kumar', 'Y Prasad']), T('Vizag Titans', 'VIZ', ['R Murthy', 'D Sastry', 'K Teja', 'B Ravi', 'H Sai', 'L Naveen', 'G Pavan', 'J Kiran', 'C Vamsi', 'P Ajay', 'M Arjun']), 'DEMO · Local T20');
}
export function demoStep(m) {
  if (m.ended) return; const s = m.sc[m.inn]; let r = Math.random() * 99, o = 0;
  for (const x of [[0, 34], [1, 33], [2, 9], [4, 11], [6, 5], ['W', 5], ['wd', 2]]) if ((r -= x[1]) < 0) { o = x[0]; break; }
  const bt = m.teams[m.inn], bo = m.teams[1 - m.inn], k = Math.max(0, m.batters.findIndex(b => b.s));
  if (o === 'wd') { s.r++; m.bowler.r++; m.strip.push('wd'); }
  else {
    s.b++; m.batters[k].b++;
    if (o === 'W') { s.w++; m.bowler.w++; m.strip.push('W'); m.ev = 'OUT'; m.evAt = Date.now(); m.batters[k] = { name: bt.p[m.next++] || 'Last man', r: 0, b: 0, s: true }; m.susp = Date.now() + 4000; m.suspReason = 'WICKET'; }
    else { s.r += o; m.batters[k].r += o; m.bowler.r += o; m.strip.push(o); if (o === 4 || o === 6) { m.ev = o === 4 ? 'FOUR' : 'SIX'; m.evAt = Date.now(); } if (o % 2) m.batters.forEach(b => b.s = !b.s); }
    if (s.b % 6 === 0) { m.batters.forEach(b => b.s = !b.s); m.bowler = { name: bo.p[10 - ((s.b / 6) % 5)], o: 0, r: 0, w: 0 }; m.susp = Date.now() + 3000; m.suspReason = 'BALL_RUNNING'; }
  }
  m.strip = m.strip.slice(-18); m.allBat = [...(m.allBat || []).filter(x => x.out || !m.batters.some(b => b.name === x.name)).map(x => ({ ...x, out: true })), ...m.batters.map(b => ({ ...b, out: false }))];
  const chased = m.inn === 1 && m.sc[1].r > m.sc[0].r;
  if (s.b >= 120 || s.w >= 10 || chased) {
    if (m.inn === 0) { m.inn = 1; m.batters = [{ name: bo.p[0], r: 0, b: 0, s: true }, { name: bo.p[1], r: 0, b: 0 }]; m.next = 2; m.bowler = { name: bt.p[10], o: 0, r: 0, w: 0 }; m.strip = []; m.allBat = []; m.susp = Date.now() + 5000; m.suspReason = 'INNINGS_BREAK'; }
    else { m.ended = true; m.winner = m.sc[1].r > m.sc[0].r ? 1 : m.sc[1].r === m.sc[0].r ? -1 : 0; }
  }
  m.statusText = m.ended ? (m.winner < 0 ? 'Match tied' : m.teams[m.winner].n + ' won') : m.inn ? `${bo.n} need ${m.sc[0].r + 1 - m.sc[1].r} from ${120 - m.sc[1].b} balls` : `${bt.n} batting`;
  trackLines(m);
}
