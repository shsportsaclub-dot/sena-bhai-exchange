// Shared by the server and the browser: the same rates everywhere.
// Rates are worked out from the real live score (no outside bookmaker).
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const r2 = x => +x.toFixed(2);
export function ladder(p) {
  p = clamp(p, .015, .985);
  let b = 1 / p * 0.985;
  b = b < 2 ? Math.round(b * 100) / 100 : b < 4 ? Math.round(b * 50) / 50 : b < 10 ? Math.round(b * 10) / 10 : Math.round(b);
  b = Math.max(1.01, b);
  const t = b < 2 ? .01 : b < 4 ? .02 : b < 10 ? .1 : 1;
  return { b: [r2(b), r2(Math.max(1.01, b - t)), r2(Math.max(1.01, b - 2 * t))], l: [r2(b + t), r2(b + 2 * t), r2(b + 3 * t)] };
}
export const parOf = balls => balls >= 300 ? 285 : balls >= 120 ? 165 : balls >= 60 ? 95 : balls * 1.4;
export const ov = b => Math.floor(b / 6) + '.' + b % 6;
// st: {balls, inn, sc:[{r,w,b},{r,w,b}], target, started}
export function winProb(st) {
  const s = st.sc, N = st.balls, par = parOf(N);
  if (st.inn === 0) {
    const x = s[0], rr = x.b >= 12 ? x.r / x.b * 6 : par / N * 6, res = (N - x.b) / N;
    const proj = x.r + rr * (N - x.b) / 6 * (1 - x.w * 0.04) - x.w * res * 4;
    return 1 / (1 + Math.exp(-(proj - par) / (N >= 300 ? 26 : 18)));
  }
  const tgt = st.target || s[0].r + 1, need = tgt - s[1].r, bl = N - s[1].b, wk = 10 - s[1].w;
  if (need <= 0) return 0; if (bl <= 0 || wk <= 0) return 1;
  const cap = bl / 6 * (N >= 300 ? 5.4 + wk * 0.22 : 7.4 + wk * 0.38) * (wk < 3 ? 0.72 : 1);
  return 1 / (1 + Math.exp((cap - need) / (9 + bl / 10)));
}
// Player run lines: stored on the match so every viewer sees the same line.
export function buildMarkets(st) {
  const m = [], t = st.teams;
  if (!st.started || (!st.inn && !st.sc[0].b)) {
    m.push({ key: 'mo', name: 'Match Odds', type: 'odds', run: [{ n: t[0].n, ...ladder(.5) }, { n: t[1].n, ...ladder(.5) }] });
    return m;
  }
  const p = winProb(st), pf = i => i === st.batFirst ? p : 1 - p;   // p = chance the team that batted first wins
  m.push({ key: 'mo', name: 'Match Odds', type: 'odds', run: [0, 1].map(i => ({ n: t[i].n, ...ladder(pf(i)) })) });
  const bm = x => Math.max(1, Math.round((1 / clamp(x, .02, .98) * 0.97 - 1) * 100));
  m.push({ key: 'bm', name: 'Bookmaker', type: 'bm', run: [0, 1].map(i => ({ n: t[i].n, b: [bm(pf(i))], l: [bm(pf(i)) + 2] })) });
  const s = st.sc[st.inn], rr = s.b >= 12 ? s.r / s.b * 6 : parOf(st.balls) / st.balls * 6, bt = t[st.inn === 0 ? st.batFirst : 1 - st.batFirst], fancy = [];
  const marks = st.balls >= 300 ? [10, 20, 30, 40, 50] : st.balls >= 120 ? [6, 10, 15, 20] : [3, 6, 10];
  for (const o of marks) if (s.b / 6 < o && o * 6 <= st.balls && s.w < 10) {
    const line = Math.round(s.r + rr * (o * 6 - s.b) / 6 * (1 - s.w * 0.015));
    fancy.push({ key: `f${st.inn}_${o}`, n: `${o} over runs ${bt.s}`, no: line, yes: line + 1, o, inn: st.inn });
  }
  for (const x of st.batters || []) { const line = (st.plines || {})[x.name + '_' + st.inn]; if (line) fancy.push({ key: `p${st.inn}_${x.name}`, n: `${x.name} runs`, no: line, yes: line, player: x.name, inn: st.inn }); }
  if (fancy.length) m.push({ key: 'fancy', name: 'Fancy · Session', type: 'fancy', run: fancy });
  return m;
}
// Exchange fancy lines carry a rate per 100: YES risks the points and wins points x rate / 100; NO risks points x rate / 100 and wins the points.
// Older session lines have no rate and stay even (1:1).
const fancyRate = b => b.type === 'fancy' && typeof b.rate === 'number' && Number.isFinite(b.rate) && b.rate > 0 ? b.rate : null;
export function riskOf(b) { const fr = fancyRate(b); if (fr) return b.kind === 'no' ? b.stake * fr / 100 : b.stake; return b.kind === 'lay' ? (b.type === 'bm' ? b.stake * b.rate / 100 : b.stake * (b.rate - 1)) : b.stake; }
export function pointsQuote(b) {
  if (!Number.isSafeInteger(b.stake) || b.stake < 1) return {error:'Enter a positive whole number of demo points'};
  const risk=Math.round(riskOf(b));
  const fr=fancyRate(b);
  const win=Math.round(b.type==='fancy' ? (fr&&b.kind==='yes' ? b.stake*fr/100 : b.stake) : b.kind==='lay' ? b.stake : riskOf({...b,kind:'lay'}));
  if (!Number.isSafeInteger(risk) || risk<1 || !Number.isSafeInteger(win) || win<0)
    return {error:'Enter a whole-point amount for this selection'};
  if (!Number.isSafeInteger(risk+win)) return {error:'This point amount is too large to record safely'};
  return {risk,win};
}
export function demoBalanceCheck(b, balance) {
  const quote=pointsQuote(b);
  if(quote.error)return quote;
  const {risk,win}=quote;
  if (risk > balance) return {error:'Not enough demo points'};
  if (!Number.isSafeInteger(Math.ceil(balance+win))) return {error:'This point amount is too large to record safely'};
  return {risk,win};
}
export const POINT_LIMITS=Object.freeze({session:100000,matchOrder:500000,matchTotal:2500000});
export function matchAmountUsed(bets,uid,mid){
  let used=0;
  for(const b of bets){
    if(b.uid!==uid||b.mid!==mid)continue;
    if(!Number.isSafeInteger(b.stake)||b.stake<0)return POINT_LIMITS.matchTotal;
    used+=b.stake;
    if(used>=POINT_LIMITS.matchTotal)return POINT_LIMITS.matchTotal;
  }
  return used;
}
export function pointPlacementCheck(b,balance,used){
  const session=b.type==='fancy';
  const singleLimit=session?POINT_LIMITS.session:POINT_LIMITS.matchOrder;
  if(Number.isSafeInteger(b.stake)&&b.stake>singleLimit){
    return {code:session?'SESSION_LIMIT':'PLACEMENT_LIMIT',error:session?'Limit exceeded: max 1,00,000 points per Session placement.':'Limit exceeded: max 5,00,000 points per Match Odds placement.'};
  }
  if(!Number.isSafeInteger(used)||used<0)return {code:'LIMIT_UNAVAILABLE',error:'Match point limit unavailable. Refresh before placing.'};
  if(Number.isSafeInteger(b.stake)&&b.stake>0&&b.stake>POINT_LIMITS.matchTotal-used)
    return {code:'MATCH_LIMIT',error:'Limit exceeded: max 25,00,000 total points per user per match.'};
  const checked=demoBalanceCheck(b,balance);
  if(checked.error==='Not enough demo points')return {code:'BALANCE_LIMIT',error:'Limit exceeded: Not enough points to cover this selection.'};
  return checked;
}
export function profitIf(b, winName) {
  const won = b.runner === winName, back = b.kind === 'back';
  if (b.type === 'odds') return back ? (won ? b.stake * (b.rate - 1) : -b.stake) : (won ? -b.stake * (b.rate - 1) : b.stake);
  if (b.type === 'bm') return back ? (won ? b.stake * b.rate / 100 : -b.stake) : (won ? -b.stake * b.rate / 100 : b.stake);
  return 0;
}
// Returns profit/loss if the bet can be settled now, else null. Tie/abandon (winner -1) = void (0).
export function settleOutcome(b, m) {
  if (b.type === 'fancy') {
    if (b.o) {
      const s=m.sc?.[b.inn], target=b.o*6, recorded=m.overRuns?.[b.inn+'_'+b.o];
      if(!Number.isSafeInteger(target)||target<6)return null;
      if(Number.isSafeInteger(recorded)&&recorded>=0)
        return (b.kind==='yes')===(recorded>=b.line)?b.stake:-b.stake;
      // Never substitute a later cumulative innings score for the missing session checkpoint.
      if(m.ended&&m.winner!=null&&Number.isSafeInteger(s?.b)&&s.b<target
         && (s.b>0||m.inn>b.inn||m.winner===-1))return 0;
      return null;
    }
    if (b.player) {
      const p = m.inn === b.inn ? (m.allBat || []).find(x => x.name === b.player) : null;
      if (p && p.r >= b.line) return b.kind === 'yes' ? b.stake : -b.stake;
      if(p?.out) return b.kind==='no'?b.stake:-b.stake;
      if(m.ended&&m.winner===-1&&p) return 0;
      if(m.ended&&m.winner!=null&&m.winner!==-1&&p) return b.kind==='no'?b.stake:-b.stake;
      // A missing historical batter is not evidence of a losing selection.

      return null;
    }
    return null;
  }
  if (!m.ended) return null;
  // A declared Super Over winner does not turn the tied regulation market into a win.
  if (/\b(?:won|wins)(?: (?:in|after|via|on|by winning))? (?:the |a )?super[- ]over\b/i.test(m.statusText??'') || m.winner===-1) return 0;
  if (m.winner == null) return null;
  return profitIf(b, m.teams[m.winner].n);
}

// Exchange fancy settled from the declared final runs of that session: YES wins at or above the line, NO wins below it.
export function settleExchangeFancy(b, result) {
  if (!result) return null;
  if (result.void === true) return 0;
  const runs = result.runs, fr = fancyRate(b) ?? 100;
  if (!Number.isSafeInteger(runs) || runs < 0 || !Number.isFinite(b.line)) return null;
  if (b.kind === 'yes') return runs >= b.line ? b.stake * fr / 100 : -b.stake;
  if (b.kind === 'no') return runs < b.line ? b.stake : -b.stake * fr / 100;
  return null;
}

// Cash out: the points a player locks now on Match Odds or Bookmaker by laying the team they stand to win most on, at the
// current lay price, so both results pay the same. Rounded down to a whole point. null when there is nothing to cash out.
export function cashoutValue(bets, mk, teams, layOf) {
  const open = (Array.isArray(bets) ? bets : []).filter(b => !b.st && b.mk === mk && (b.type === 'odds' || b.type === 'bm'));
  if (!open.length || !Array.isArray(teams) || teams.length !== 2) return null;
  const net = n => open.reduce((a, b) => a + profitIf(b, n), 0);
  const [A, B] = teams, a = net(A), b = net(B), hi = a >= b ? A : B, lo = Math.min(a, b), diff = Math.abs(a - b);
  const type = open[0].type, L = layOf(hi);
  if (!Number.isFinite(L) || L <= 0) return null;
  const loss = type === 'bm' ? L / 100 : L - 1;
  if (!(loss > 0)) return null;
  return { value: Math.floor(lo + diff / (loss + 1)), bets: open.map(b => b.id) };
}
