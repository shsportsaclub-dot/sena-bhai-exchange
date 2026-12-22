// Sena Bhai: noncash points only. Only the Super Admin can issue points without a funding balance.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {matchOutcomePreview} from './public/points-receipt.mjs';
import { matchAmountUsed, pointPlacementCheck, settleOutcome, settleExchangeFancy, cashoutValue, ov } from './public/rates.mjs';
import { matches, refreshList, refreshDetail, demoStep } from './feed.mjs';
import * as feed from './feed.mjs';
import { accountLedger,reconcileWallet } from './ledger.mjs';
import { createProgrammeSync } from './iptv-sync.mjs';
import { createWatchGuide } from './watch-guide.mjs';
import { channelList, channelById, streamUrl, parseM3U, screenImport, fetchPlaylist, PAID, IMPORT_LIMIT, CHANNEL_LIMIT, pickChannel } from './iptv-channels.mjs';
import { createSportOdds, createScorePause, freshSportMarket, sportSelection, settleSport, sportMarketClosed } from './sport-points.mjs';
import { createSportsFeed, SPORT_FEEDS, NO_FREE_FEED } from './sports-feed.mjs';
import {controlFor,setSuspension,freshMatchMarket,verifiedSelection,isMatchVisible,visibilityFor,setMatchVisibility} from './verified-points.mjs';
import { marketClosed, resultKnown } from './market-close.mjs';
import { createOddsTab } from './odds-tab.mjs';
import { createSportbexHub, sportbexBase, SPORTBEX_TRIAL } from './sportbex-feed.mjs';
import { createOddsPapiFeed, createFancyOddsFeed } from './odds-providers.mjs';
import { createDemoMarkets, demoSelection } from './demo-markets.mjs';
import { createOddsPlan } from './odds-plan.mjs';
import {probeOddsCatalog} from './odds-provider-audit.mjs';
import {exchangeTime,usageHeaders,exchangeTeamKey} from './exchange-odds.mjs';
import { rememberResult, recentResults } from './result-archive.mjs';
import { officialTests, missingOfficialTests } from './official-test-results.mjs';
import { createWebRelease } from './web-release.mjs';
import { retainedPlacements,historyDates } from './history-retention.mjs';
import { createPointNotices,normalizeMobile } from './point-notices.mjs';
import {createPlacementFence,technicalSettlementNotice} from './placement-suspension.mjs';
import {chatList,readRoom,sendMessage,systemNote,unreadTotal,dropRooms,openRoom,addBotMessages,roomBot} from './chat.mjs';
import {botFor,botReply,menuOptions,cleanFaq,DEFAULT_FAQ,LANGS} from './chat-bot.mjs';
import {marketState} from './market-state.mjs';
import {runTechnicalGuard,technicalAlerts,technicalVoidNotice,incidentsFor} from './technical-guard.mjs';
const pointNotices=createPointNotices(), placementFence=createPlacementFence();
const iptvSync = createProgrammeSync({
  config:process.env.SENA_IPTV_PROGRAMMES_JSON,
  guideUrl:process.env.SENA_IPTV_GUIDE_URL
});
const iptvForMatch = iptvSync.match;
iptvSync.start();
// The live odds key: the one the Super Admin saved in the panel, else the server's own setting.
const oddsKey = () => (typeof db.oddsApiKey==='string'&&db.oddsApiKey) || (process.env.SENA_ODDS_TAB_ENABLED==='1' ? process.env.SENA_ODDS_API_KEY||'' : '');
const oddsPlan = createOddsPlan();
// Sportbex (Betfair exchange mirror, no monthly limit). Saved by the Super Admin; one reader per address+key.
// Single capture, unlimited relay: outside odds are asked at most once per ODDS_CAPTURE_INTERVAL_MS (default 30 s), only while
// someone is watching a live match, and every request is answered from that capture.
const CAPTURE_MS = Math.max(2000, +process.env.ODDS_CAPTURE_INTERVAL_MS || 30_000);
const demoOdds = createDemoMarkets();
let sbHub=null, sbHubFor='';
const sportbex = () => { const c=db.sportbex; if(!c||!sportbexBase(c.base))return null; const id=c.base+'|'+(c.key||'');
  if(id!==sbHubFor){sbHub=createSportbexHub({base:c.base,key:c.key||'',fancyTtl:CAPTURE_MS});sbHubFor=id;} return sbHub; };
// More odds companies, each with its own key saved by the Super Admin: they stand in when Sportbex is at its daily limit.
const PROVIDERS = { oddspapi: { name:'OddsPapi', make:createOddsPapiFeed }, fancyodds: { name:'Fancy Odds', make:createFancyOddsFeed } };
const providerFeeds = new Map();
const providerFeed = id => { const k=db.providers?.[id]?.key; if(!k||!PROVIDERS[id])return null; const hit=providerFeeds.get(id);
  if(hit?.key===k)return hit.feed; const f=PROVIDERS[id].make({key:k}); providerFeeds.set(id,{key:k,feed:f}); return f; };
const oddspapi = () => providerFeed('oddspapi'), fancyodds = () => providerFeed('fancyodds');
let lastFancySource = null;
const marketOddsTab = createOddsTab({ enabled:true, key:oddsKey, plan:oddsPlan, sportbex, oddspapi, sbGap:CAPTURE_MS, paused:()=>!!db.oddsHold });

// Other sports: match-winner points on the same verified exchange prices (own daily budget), paused after each score change.
const sportOdds = createSportOdds({ enabled:true, key:oddsKey, plan:oddsPlan, sportbex });
const scorePause = createScorePause();

const DIR = path.dirname(fileURLToPath(import.meta.url));
const webRelease = createWebRelease(DIR, process.env.RENDER_GIT_COMMIT);
const PORT = +process.env.PORT || 8090;
// Test hooks only; production uses the defaults (15 s feed poll, 90 s stale-feed limit).
const FEED_POLL_MS = Math.max(500, +process.env.SENA_FEED_POLL_MS || 15000);
const FEED_STALE_MS = Math.max(2000, +process.env.SENA_FEED_STALE_MS || 90000);
const DATA = process.env.DATA_FILE || path.join(DIR, 'data', 'sb.json');
const DB_URL = process.env.DATABASE_URL || '';
const ownerSetupHash = process.env.SENA_OWNER_SETUP_HASH || '';
const ownerSetupExpiry = Date.parse(process.env.SENA_OWNER_SETUP_EXPIRES || '');
let ownerResetInFlight = false;
const ADMIN_GRANT_MAX = 10_000_000_000_000;
// Legacy reserve is retained in storage for existing backups, not used for new Super Admin issuance.

/* ---------- storage: JSON file, or Postgres (Neon) when DATABASE_URL is set ---------- */
const freshState = () => ({ pointReserve: ADMIN_GRANT_MAX, users: {}, bets: [], results: {}, settings: { welcome: 1000, daily: 100, maxBet: 500, matchLimit: 2000, minBet: 10 }, matchLimits: {}, secret: '', lines: {} });
let db = freshState();
let pg = null, storedSnapshot = null, storageFailed = false;
async function load() {
  if (DB_URL) {
    try { const { neon } = await import('@neondatabase/serverless'); pg = neon(DB_URL); await pg`create table if not exists sb_kv(k text primary key, v text)`; const r = await pg`select v from sb_kv where k='db'`; if (r[0]) { storedSnapshot=r[0].v; db = { ...db, ...JSON.parse(storedSnapshot) }; } console.log('storage: postgres'); }
    catch (e) { console.error('Primary storage unavailable'); pg = null; storageFailed = true; }
  }
  if (!pg) { try { const text=fs.readFileSync(DATA, 'utf8'); db = { ...db, ...JSON.parse(text) }; storedSnapshot=text; } catch { } console.log('storage: file ' + DATA); }
  if (!db.secret) { db.secret = crypto.randomBytes(32).toString('hex'); save(); }
}
let saveT = null, saveQueue = Promise.resolve();
// The stored copy. During a deploy the old and new servers run side by side for a few minutes,
// so an account made on one must still be seen by the other.
async function readStored(){
  if (pg) { const r = await pg`select v from sb_kv where k='db'`; return r[0]?.v ?? null; }
  try { return fs.readFileSync(DATA, 'utf8'); } catch { return null; }
}
const adopt = text => { db = { ...freshState(), ...JSON.parse(text) }; storedSnapshot = text; storageFailed = false; rebuildNotices(); };
const rebuildNotices=()=>pointNotices.rebuild([...(db.pointGrants??[]),...db.bets.map(technicalSettlementNotice).filter(Boolean),...db.bets.map(technicalVoidNotice).filter(Boolean)].sort((a,b)=>a.at-b.at));
let lastRefresh = 0;
/** Loads a newer stored copy written by another server. Never drops unsaved local changes. */
async function refreshFromStore({ force = false } = {}) {
  if (ownerResetInFlight || saveT) return false;
  const now = Date.now(); if (!force && now - lastRefresh < 2000) return false; lastRefresh = now;
  let changed = false;
  saveQueue = saveQueue.then(async () => {
    try { const text = await readStored(); if (text && text !== storedSnapshot) { adopt(text); changed = true; console.log('storage: newer copy loaded'); } }
    catch { }
  });
  await saveQueue;
  return changed;
}
function flush() {
  clearTimeout(saveT);
  saveQueue = saveQueue.then(async () => {
    if (storageFailed) return false;
    const snapshot=JSON.stringify(db);
    try {
      if (pg) {
        const changed=storedSnapshot === null
          ? await pg`insert into sb_kv(k,v) values('db',${snapshot}) on conflict do nothing returning k`
          : await pg`update sb_kv set v=${snapshot} where k='db' and v=${storedSnapshot} returning k`;
        if (changed.length !== 1) throw Object.assign(new Error('Conflicting storage version'), { conflict: true });
        storedSnapshot=snapshot;
      } else {
        fs.mkdirSync(path.dirname(DATA),{recursive:true});
        let current=null; try{current=fs.readFileSync(DATA,'utf8');}catch{}
        if (current !== null && storedSnapshot !== null && current !== storedSnapshot) throw Object.assign(new Error('Conflicting storage version'), { conflict: true });
        fs.writeFileSync(DATA+'.tmp',snapshot);fs.renameSync(DATA+'.tmp',DATA);
        storedSnapshot=snapshot;
      }
      return true;
    } catch (e) {
      // Another server saved first (deploy overlap): take its copy so nothing it saved is lost.
      // This change is dropped; the request answers "try again" and the retry works on fresh data.
      if (e?.conflict) { try { const text = await readStored(); if (text) { adopt(text); console.error('Storage changed elsewhere; loaded the newer copy'); return false; } } catch { } }
      storageFailed=true;console.error('Storage write failed; mutations disabled until reload');
      return false;
    }
  });
  return saveQueue;
}
function save() {
  clearTimeout(saveT);if (!ownerResetInFlight && !storageFailed) saveT=setTimeout(flush,300);
}

/* ---------- accounts ---------- */
const hashPw = (pw, salt) => crypto.scryptSync(String(pw), salt, 32).toString('hex');
const sign = (id, issuedAt = Date.now(), activeAt = Date.now(), device = null) => { const p = Buffer.from(JSON.stringify({ id, t: issuedAt, a: activeAt, v: db.users[id]?.pwVersion ?? 0, ...(device ? { d: device } : {}) })).toString('base64url'); return p + '.' + crypto.createHmac('sha256', db.secret).update(p).digest('base64url'); };
function session(req) {
  const tok = (req.headers.authorization || '').replace(/^Bearer /, ''); const [p, s] = tok.split('.'); if (!p || !s) return null;
  const good = crypto.createHmac('sha256', db.secret).update(p).digest('base64url'); if (s.length !== good.length || !crypto.timingSafeEqual(Buffer.from(s), Buffer.from(good))) return null;
  let o; try { o = JSON.parse(Buffer.from(p, 'base64url').toString()); } catch { return null; }
  if (!o || !Number.isSafeInteger(o.t) || typeof o.id !== 'string' || !Object.hasOwn(db.users, o.id)) return null;
  const lastActive = o.a ?? o.t, now = Date.now();
  const u = db.users[o.id];
  // Everyone stays signed in on their device until Logout (or a password change, block or delete).
  if (!Number.isSafeInteger(lastActive) || lastActive < o.t || lastActive > now + 30000) return null;
  if (!u || u.blocked || u.deletedAt || (o.v ?? 0) !== (u.pwVersion ?? 0) || (u.pwAt && o.t < u.pwAt)) return null;
  return { u, issuedAt: o.t, expiresAt: null, d: typeof o.d === 'string' ? o.d : null };
}
const who = req => session(req)?.u ?? null;
const today = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);   // India day
function daily(u) { const d = today(); if (u.day !== d) { u.day = d; save(); } }
function newUser(id, pw, role, name) {
  const salt = crypto.randomBytes(12).toString('hex');
  return db.users[id] = { id, name: name || id, role, salt, hash: hashPw(pw, salt), pts: 0, day: today(), won: 0, lost: 0, n: 0, blocked: false, created: Date.now() };
}
const pub = u => ({ id: u.id, name: u.name, role: u.role, pts: Math.round(u.pts), exposure: Math.round(exposure(u.id)), won: Math.round(u.won), lost: Math.round(u.lost), n: u.n, blocked: u.blocked, created: u.created, needsPasswordChange: !!u.needsPasswordChange,...(u.mobile?{mobile:u.mobile}:{}),...(u.role==='admin'?{helplineLocked:!!u.helplineSuspendedAt,...(u.helplineRequest?{helplineRequest:u.helplineRequest}:{})}:{}) });
const exposure = id => db.bets.filter(b => b.uid === id && !b.st).reduce((a, b) => a + b.risk, 0);
const isAdmin = u => u && (u.role === 'admin' || u.role === 'super');
const helplineLocked=u=>u?.role==='admin'&&!!u.helplineSuspendedAt;
const helplineNumber=u=>u?.helplineDisabled?'':(u?.mobile||u?.helplineMobile||'');
const helplineLockReply=()=>[423,{error:'Admin panel paused. Request a new WhatsApp number for Super Admin approval.'}];
const randPw = () => String.fromCharCode(65 + crypto.randomInt(26)) + crypto.randomBytes(6).toString('base64url') + '@' + crypto.randomInt(10);
const validPassword = (pw, role) => typeof pw === 'string' && pw.length >= (role === 'user' ? 6 : 10) && pw.length <= 128 && /[A-Z]/.test(pw) && /[0-9]/.test(pw) && !/^abcd@?0+$/i.test(pw);
const passwordRule = role => 'Use at least ' + (role === 'user' ? 6 : 10) + ' characters, a capital letter and a number. Avoid shared passwords.';
function replacePassword(u, pw, temporary) {
  u.salt = crypto.randomBytes(12).toString('hex');
  u.hash = hashPw(pw, u.salt);
  u.pwAt = Date.now();
  u.pwVersion = (u.pwVersion || 0) + 1;
  u.needsPasswordChange = temporary;
}
const okId = s => /^[a-z0-9_.@-]{3,40}$/.test(s);

/* ---------- matches ---------- */
const suspended = m => m.ended || (m.susp && m.susp > Date.now());
const ownPlayer = (me,u) => !!u && u.role === 'user' && (me.role === 'super' || u.by === me.id);
const account = id => typeof id === 'string' && Object.hasOwn(db.users,id) ? db.users[id] : null;
const budget = u => u.pointBudget ?? 0;
const fundingStatus = u => u.role === 'super' ? {unlimitedFunding:true} : {budget:budget(u)};
function view(m, full, quote=null, actor=null) {
  const closed=marketClosed(m);
  const o = { id: m.id, demo: !!m.demo, league: m.league, teams: m.teams, fmt: m.fmt, balls: m.balls, started: m.started, ended: m.ended, inn: m.inn, sc: m.sc, batFirst: m.batFirst, status: m.marketFinal || m.statusText, time: m.time, susp: closed || suspended(m), rank: m.rank, marketClosed: closed, resultKnown: resultKnown(m) };
  const control=controlFor(db,actor,m.id), state=marketState(m,control);
  // Prices stay visible (read-only) while the market is briefly suspended; placement still checks the live state.
  const verified=feed.isTestFormat(m.fmt)?null:freshMatchMarket(state.status==='SUSPENDED'?{...m,susp:0}:m,quote);
  // Exchange ladder (3 Back / 3 Lay with volume). While the exchange suspends the market (ball running), keep the last
  // prices on screen, greyed and locked, instead of blanking the market; placement still needs a fresh verified rate.
  const book=closed||feed.isTestFormat(m.fmt)?null:exchangeBookFor(m);
  const ladderOf=n=>book?.runners.find(r=>exchangeTeamKey(r.name)===exchangeTeamKey(n))??null;
  const exchangePaused=!!book&&book.status!=='OPEN'&&Date.now()-book.at<30e3;   // the exchange itself suspended Match Odds (ball running)
  let shownMarket=exchangePaused?null:verified;
  if(shownMarket&&book)shownMarket={...verified,run:verified.run.map(r=>{const l=ladderOf(r.n);return l?{...r,depth:{b:l.back,l:l.lay}}:r;})};
  let held=false;
  if(!shownMarket&&book&&m.started&&Number.isFinite(book.openAt)&&Date.now()-book.openAt<300e3){
    const rows=(m.teams||[]).map(t=>({t,l:ladderOf(t.n)}));
    if(rows.length===2&&rows.every(x=>x.l?.back?.length&&x.l?.lay?.length)){held=true;
      shownMarket={key:'mo',name:'Match Odds',type:'odds',held:true,run:rows.map(({t,l})=>({n:t.n,b:[l.back[0][0]],l:[l.lay[0][0]],depth:{b:l.back,l:l.lay}}))};}
  }
  // Last captured exchange prices: shown greyed and locked while the outside feed is paused (limit, restart) or the
  // Super Admin holds the odds; never taken for live rates and no points go on them.
  const hold=!!db.oddsHold&&!closed, snap=db.capturedOdds?.[m.id];
  let heldLabel=null;
  if(hold&&shownMarket){heldLabel='Rates held';shownMarket={...shownMarket,held:true};held=true;}
  if(!shownMarket&&!closed&&m.started&&snap&&Date.now()-snap.at<1800e3&&(m.teams||[]).every(t=>snap.runners.some(r=>r.name===t.n))){
    held=true;heldLabel=hold?'Rates held':'Rates paused';
    shownMarket={key:'mo',name:'Match Odds',type:'odds',held:true,run:m.teams.map(t=>{const r=snap.runners.find(x=>x.name===t.n);return {n:t.n,b:[r.back],l:[r.lay]};})};
  }
  // No outside exchange price for this match: Demo odds worked out from the live score, captured once per score change
  const demo=db.demoOdds!==false&&!shownMarket&&!closed&&!feed.isTestFormat(m.fmt)?demoOdds.capture(m):null;
  const mk=shownMarket?[shownMarket]:demo?demo.markets:[];
  o.marketState=state;
  if(held){o.susp=true;o.heldOdds=true;if(state.status!=='SUSPENDED')o.marketState={status:'SUSPENDED',reason:'EXCHANGE_SUSPENDED',label:heldLabel||(book.status==='SUSPENDED'&&Date.now()-book.at<30e3?'Ball running':'Rates paused')};}
  if(demo&&hold){o.susp=true;o.heldOdds=true;if(state.status!=='SUSPENDED')o.marketState={status:'SUSPENDED',reason:'ODDS_HELD',label:'Rates held'};}
  if(state.status==='SUSPENDED')o.susp=true;
  if(m.resultSource)o.resultSource=m.resultSource;
  if(feed.isTestFormat(m.fmt))o.testInnings=m.testInnings??[];
  o.oddsSource=demo?'demo':'exchange';
  if(demo){o.demoCapturedAt=demo.at;o.oddsAvailable=!hold;o.pointsMarketEnabled=!!(!hold&&actor?.role==='user'&&state.status==='OPEN'&&!control.suspended);}
  else{o.oddsAvailable=!!verified&&!held;
  o.pointsMarketEnabled=!!(verified&&!held&&actor?.role==='user'&&state.status==='OPEN');}
  if(control.suspended){o.susp=true;o.rateSuspended=true;}
  if(actor?.role==='admin'||actor?.role==='super'){o.rateControl=control;o.visibilityControl=visibilityFor(db,actor,m.id);}
  if(verified&&!held){o.oddsExpiresAt=quote.expiresAt;o.marketOdds=quote;}
  o.mo = mk[0] ?? null;
  if (full) Object.assign(o, { markets: mk, batters: m.batters || [], bowler: m.bowler, recentOvers: m.recentOvers || [], overScores: m.overScores || [], strip: m.strip || [], ballTimeline:m.ballTimeline||[], scoreEvent: !closed && m.scoreEvent && Date.now()-m.scoreEvent.at<9_000 ? m.scoreEvent : null, scorePhase: !closed && m.scorePhase && Date.now()-m.scorePhase.at<25_000 ? m.scorePhase : null, target: m.target, chase:m.chase??null, comparison:m.comparison??null, shortenedInnings:!!m.shortenedInnings, venue: m.venue, ev: m.evAt && Date.now() - m.evAt < 9000 ? { t: m.ev, at: m.evAt } : null, live: !!m.live, tvVideoId: !m.demo && Object.hasOwn(db.tvStreams ?? {}, m.id) ? db.tvStreams[m.id].videoId : null });
  if (full) o.iptvAvailable = !!iptvForMatch(m);
  return o;
}
function guardFeed(){
  const r=runTechnicalGuard({db,matches,fence:placementFence,staleMs:FEED_STALE_MS,listOkAt:feed.lastListOkAt});
  if(!r.changed)return;
  for(const x of r.incidents)console.log('technical guard: '+x.kind+' on '+x.mid+', voided '+x.voided.length);
  void flush().then(ok=>{if(ok)r.notices.forEach(pointNotices.add);});
}
function settleAll() {
  guardFeed();
  let ch = false;
  const incidentNotices=[];
  for (const b of db.bets) {
    if (b.st) continue;
    if (b.exchangeFancy) { const pl=settleExchangeFancy(b,db.fancyResults?.[b.mid]?.[b.mk]); if(pl===null)continue; const u=db.users[b.uid]; b.st=pl>0?'won':pl<0?'lost':'void'; b.pl=Math.round(pl); b.at2=Date.now(); if(u){u.pts+=b.risk+b.pl;b.settledBalanceAfter=u.pts;if(pl>0)u.won+=b.pl;if(pl<0)u.lost-=b.pl;} ch=true; continue; }
    const m = matches.get(b.mid); if (!m) continue;
    const pl = settleOutcome(b, m); if (pl === null) continue;
    const u = db.users[b.uid]; b.st = pl > 0 ? 'won' : pl < 0 ? 'lost' : 'void'; b.pl = Math.round(pl); b.at2 = Date.now();
    if (u) { u.pts += b.risk + b.pl;b.settledBalanceAfter=u.pts; if (pl > 0) u.won += b.pl; if (pl < 0) u.lost -= b.pl; }
    const notice=technicalSettlementNotice(b);if(u&&notice)incidentNotices.push(notice);
    ch = true;
  }
  if(incidentNotices.length)void flush().then(ok=>{if(ok)incidentNotices.forEach(pointNotices.add);});
  else if (ch) save();
}
// Other sports settle from the score feed's final result. A match gone from the feed for three days is void.
async function settleSports(){
  const open=db.bets.filter(b=>!b.st&&typeof b.mid==='string'&&b.mid.startsWith('x:'));
  if(!open.length)return;
  const rows=new Map();
  for(const sp of new Set(open.map(b=>b.mid.split(':')[1])))for(const r of await sportsFeed.rows(sp).catch(()=>[]))rows.set(r.id,r);
  let ch=false;const incidentNotices=[];
  for(const b of open){
    if(b.st)continue;
    const row=rows.get(b.mid);let pl=settleSport(b,row);
    if(pl===null&&!row&&Date.now()-(b.at||0)>3*864e5)pl=0;
    if(pl===null)continue;
    const u=db.users[b.uid];b.st=pl>0?'won':pl<0?'lost':'void';b.pl=Math.round(pl);b.at2=Date.now();
    if(u){u.pts+=b.risk+b.pl;b.settledBalanceAfter=u.pts;if(pl>0)u.won+=b.pl;if(pl<0)u.lost-=b.pl;}
    const notice=technicalSettlementNotice(b);if(u&&notice)incidentNotices.push(notice);
    ch=true;
  }
  if(incidentNotices.length)void flush().then(ok=>{if(ok)incidentNotices.forEach(pointNotices.add);});
  else if(ch)save();
}
function archiveResult(m){
  if(m?.ended && [-1,0,1].includes(m.winner) && rememberResult(db.results,m,view(m,true)))save();
}
// One catalog check per production process. Catalog/event routes are free; a single
// exact-fixture price sample, if possible, uses the normal automatic quota/cooldown.
let providerAuditStarted=false;
async function runProviderAudit(){
  const fixtures=[...matches.values()].filter(m=>!m.demo&&!marketClosed(m));
  const report=await probeOddsCatalog({key:oddsKey(),fixtures});
  oddsPlan.note(report);
  console.info('SENA_ODDS_CATALOG '+JSON.stringify(report));
  if(report.state!=='ok'||!(report.quotaRemaining>0))return;
  const exact=new Set(report.fixtures.filter(r=>r.status==='exact-event').map(r=>r.id));
  const now=Date.now();
  const candidate=fixtures.filter(m=>exact.has(m.id)&&(!m.susp||typeof m.susp==='number'&&m.susp<=now)&&
    (m.started||exchangeTime(m.time,true)>=now&&exchangeTime(m.time,true)-now<=4*3600e3))
    .sort((a,b)=>Number(!!b.started)-Number(!!a.started)||exchangeTime(a.time,true)-exchangeTime(b.time,true))[0];
  if(!candidate){console.info('SENA_ODDS_SAMPLE '+JSON.stringify({state:'no-exact-nearby-fixture'}));return;}
  const out=await marketOddsTab.read(()=>fixtures,'auto',candidate.id);
  const row=out.matches.find(m=>m.id===candidate.id);
  console.info('SENA_ODDS_SAMPLE '+JSON.stringify({fixtureId:candidate.id,verifiedPair:!!row?.runners,checkedAt:out.checkedAt,retryAt:out.retryAt,requests:marketOddsTab.diagnostics()}));
}
let sportbexSampled=false;
const fancyLogAt=new Map();
const watching = new Map();   // match id -> last time someone opened it
// Someone has a live match open (in the last minute): only then are outside odds captured
const liveWatched = () => [...watching].some(([id,t])=>Date.now()-t<60e3&&matches.get(id)?.started&&!matches.get(id)?.ended);
async function loop() {
  await refreshList();
  if(!providerAuditStarted&&process.env.RENDER_SERVICE_ID&&marketOddsTab.configured&&feed.source==='live'&&matches.size){
    providerAuditStarted=true;
    void runProviderAudit().catch(()=>console.info('SENA_ODDS_CATALOG {"state":"audit-failed"}'));
  }
  if(!sportbexSampled&&db.sportbex&&feed.source==='live'&&matches.size){sportbexSampled=true;void sportbexSample().catch(()=>console.info('SENA_SPORTBEX_SAMPLE {"state":"failed"}'));}
  const need = new Set([...watching].filter(([, t]) => Date.now() - t < 60e3).map(([id]) => id));
  for (const b of db.bets) if (!b.st) need.add(b.mid);
  for (const id of need) { const m = matches.get(id); if (m && m.live && !m.ended || m && m.live && db.bets.some(b => !b.st && b.mid === id)) await refreshDetail(m); }
  for(const m of matches.values()) archiveResult(m);
  // Demo odds: worked out once per feed tick (and only again when the score changed) for every live match
  if(db.demoOdds!==false)for(const m of matches.values())if(!m.demo&&!m.ended&&!feed.isTestFormat(m.fmt))demoOdds.capture(m);
  settleAll();
  // watch other sports' scores even when nobody has the match open, so a goal pauses its market at once
  try{for(const list of Object.values(await sportsFeed.all()))list.forEach(scorePause.see);}catch{}
  await settleSports().catch(e=>console.error('sport settlement',e));
}
setInterval(() => { for (const m of matches.values()) if (m.demo) demoStep(m); settleAll(); }, Math.min(4000, FEED_POLL_MS)).unref();

/* ---------- API ---------- */
const R = {};
R['GET /api/setup'] = () => [200, { needAdmin: !Object.values(db.users).some(u => u.role === 'super') }];
R['POST /api/setup'] = (req, b) => {
  if (DB_URL && !pg) return [503, { error: 'Primary storage unavailable' }];
  if (Object.values(db.users).some(u => u.role === 'super')) return [403, { error: 'Admin already exists' }];
  const id = String(b.id || '').trim().toLowerCase(); if (!okId(id)) return [400, { error: 'User ID: 3-40 characters, no spaces (letters, numbers, email is OK)' }];
  if (!validPassword(b.password, 'super')) return [400, { error: passwordRule('super') }];
  const u = newUser(id, b.password, 'super', b.name); save(); return [200, { token: sign(u.id), me: pub(u) }];
};
R['POST /api/owner-setup'] = async (req, b) => {
  if (!/^[a-f0-9]{64}$/.test(ownerSetupHash) || !Number.isFinite(ownerSetupExpiry) || Date.now() >= ownerSetupExpiry || typeof b.ticket !== 'string' || !/^[a-f0-9]{64}$/.test(b.ticket)) return [403, { error: 'Invalid or expired setup link' }];
  const digest = crypto.createHash('sha256').update(b.ticket).digest();
  if (!crypto.timingSafeEqual(digest, Buffer.from(ownerSetupHash, 'hex'))) return [403, { error: 'Invalid or expired setup link' }];
  if (db.ownerGeneration === ownerSetupHash) return [410, { error: 'Setup link already used. Log in instead.' }];
  if (!pg) return [503, { error: 'Primary storage unavailable; nothing was reset' }];
  const previous = db.ownerGeneration || '';
  if (b.check === true) {
    const ready = await pg`select 1 from sb_kv where k='db' and coalesce(v::jsonb->>'ownerGeneration','') = ${previous}`;
    return ready.length === 1 ? [200, { ready: true }] : [503, { error: 'Setup storage unavailable' }];
  }
  if (ownerResetInFlight) return [409, { error: 'Setup is already in progress' }];
  if (!validPassword(b.password, 'super')) return [400, { error: passwordRule('super') }];
  ownerResetInFlight = true;
  try {
    clearTimeout(saveT); await saveQueue;
    const next = freshState();
    next.secret = crypto.randomBytes(32).toString('hex');
    next.ownerGeneration = ownerSetupHash;
    const salt = crypto.randomBytes(12).toString('hex');
    next.users.superadmin = { id:'superadmin', name:'Super Admin', role:'super', salt, hash:hashPw(b.password,salt), pts:0, day:today(), won:0, lost:0, n:0, blocked:false, created:Date.now() };
    const replacement = JSON.stringify(next);
    const changed = await pg`update sb_kv set v=${replacement} where k='db' and coalesce(v::jsonb->>'ownerGeneration','') = ${previous} returning k`;
    if (changed.length !== 1) return [409, { error: 'Setup data changed. Refresh and try again.' }];
    clearTimeout(saveT); db = next; storedSnapshot=replacement; storageFailed=false;pointNotices.rebuild([]);
    return [200, { ok: true, id: 'superadmin' }];
  } finally { ownerResetInFlight = false; }
};
const browserPins=new Map(), PIN_TTL=180000;
function browserPin(user,b){
  const now=Date.now();
  for(const [ticket,challenge] of browserPins)if(challenge.expiresAt<=now)browserPins.delete(ticket);
  if(b.generatePin===true){
    if(browserPins.size>=2000)return [429,{error:'Try again shortly'}];
    const pin=String(crypto.randomInt(100000,1000000)),pinTicket=crypto.randomBytes(24).toString('base64url');
    browserPins.set(pinTicket,{id:user.id,hash:user.hash,owner:db.secret,pin,expiresAt:now+PIN_TTL,tries:0});
    return [200,{needsPin:true,pin,pinTicket}];
  }
  if(!b.pinTicket&&!b.pin)return [200,{needsPin:true}];
  const c=browserPins.get(b.pinTicket);
  if(!c||c.id!==user.id||c.hash!==user.hash||c.owner!==db.secret)
    return [401,{code:'PIN_REGENERATE',error:'Generate a new on-screen PIN.'}];
  if(typeof b.pin!=='string'||b.pin!==c.pin){
    if(++c.tries>=3){browserPins.delete(b.pinTicket);return [401,{code:'PIN_REGENERATE',error:'Generate a new on-screen PIN.'}];}
    return [401,{code:'PIN_WRONG',error:'Enter the PIN shown on this screen.'}];
  }
  browserPins.delete(b.pinTicket);
  return null;
}
R['POST /api/login'] = async (req, b) => {
  const id = String(b.id || '').trim().toLowerCase();
  const bad = u => !u || u.deletedAt || hashPw(b.password, u.salt) !== u.hash;
  let u = db.users[id];
  // A miss may be an account or password saved by another server moments ago: check the store once.
  if (bad(u) && await refreshFromStore()) u = db.users[id];
  if (bad(u)) return [401, { error: 'Wrong ID or password' }];
  // Web form scope is checked against the stored role, not inferred from the account ID.
  if(b.loginAs!==undefined&&(b.loginAs==='staff'?u.role!=='super'&&u.role!=='admin':b.loginAs!=='player'||u.role!=='user'))return [401,{error:'Wrong ID or password'}];
  if (u.blocked) return [403, { error: 'This ID is blocked. Contact the admin.' }];
  if(b.flow==='browser'&&u.role==='user'){
    const check=browserPin(u,b);if(check)return check;
  }
  daily(u); return [200, { token: sign(u.id), me: pub(u) }];
};
// Retired OTP tickets cannot issue sessions, including tickets from older app versions.
R['POST /api/whatsapp-check'] = () => [410, {error:'WhatsApp login approval has been removed. Return to Login and sign in again.'}];
function playerHelpline(user){
  if(user.role!=='user')return null;
  const manager=account(user.by);
  const mobile=helplineNumber(manager);
  if(manager?.role!=='admin'||manager.blocked||manager.deletedAt||helplineLocked(manager)||!/^\+[1-9]\d{7,14}$/.test(mobile||''))return null;
  return 'https://wa.me/'+mobile.slice(1)+'?text='+encodeURIComponent('Hi, I need help with my Sena Bhai account.');
}
R['GET /api/me'] = (req) => {
  const current = session(req); if (!current) return [401, { error: 'Please log in again' }];
  daily(current.u);
  return [200, { me:pub(current.u),helplineUrl:playerHelpline(current.u),expiresAt:current.expiresAt,serverNow:Date.now() }];
};
/* ---------- chat: WhatsApp-style room with the account's Admin ---------- */
const chatSeenAt=new Map(); // account id -> last chat poll (online and delivered ticks; memory only)
const chatOnline=id=>Date.now()-(chatSeenAt.get(id)||0)<25_000;
function chatWhatsApp(me,peer){
  if(me.role==='user')return playerHelpline(me);            // the Player's own Admin number, only while that Helpline is active
  const mobile=peer.role==='admin'?helplineNumber(peer)||peer.mobile:peer.mobile;
  return /^\+[1-9]\d{7,14}$/.test(mobile||'')?'https://wa.me/'+mobile.slice(1):null;
}
const chatUser=req=>{const u=who(req);if(u)chatSeenAt.set(u.id,Date.now());return u;};
R['GET /api/chat/rooms'] = (req) => {
  const me=chatUser(req); if(!me)return [401,{error:'Please log in again'}];
  return [200,{rooms:chatList(db,me,{whatsapp:peer=>chatWhatsApp(me,peer),online:chatOnline}),unread:unreadTotal(db,me),helplineUrl:playerHelpline(me)}];
};
R['GET /api/chat/room'] = (req,b) => {
  const me=chatUser(req); if(!me)return [401,{error:'Please log in again'}];
  const r=readRoom(db,me,b.id,{delivered:id=>chatSeenAt.get(id)||0});
  if(!r)return [404,{error:'Chat not found'}];
  if(r.changed)save();
  const peer=openRoom(db,me,b.id).peer;
  const info=openRoom(db,me,b.id),bot=chatBotFor(info.manager);
  const quick=me.role==='user'&&info.member.id===me.id&&bot.enabled?menuOptions(roomBot(db,b.id)?.lang||'en'):[];
  return [200,{room:{...r.room,online:chatOnline(peer.id),whatsapp:chatWhatsApp(me,peer),bot:!!bot.enabled},msgs:r.msgs,peerSeen:r.peerSeen,peerGot:r.peerGot,unread:unreadTotal(db,me),quick}];
};
R['POST /api/chat/send'] = async (req,b) => {
  const me=chatUser(req); if(!me)return [401,{error:'Please log in again'}];
  const before=JSON.stringify(db.chats?.[b.room]??null);
  const [code,out]=sendMessage(db,me,b.room,b,Date.now(),()=>crypto.randomUUID());
  if(code!==200||out.duplicate)return [code,out];
  const r=openRoom(db,me,b.room);
  if(me.role==='user'&&r&&r.member.id===me.id){            // the auto-reply bot answers Players only, in their language
    const reply=botReply(db.chats[b.room],chatBotFor(r.manager),out.msg.text,r.manager,Date.now()+1);
    if(reply)addBotMessages(db,b.room,me,reply,Date.now()+1,()=>crypto.randomUUID());
  }
  if(await flush())return [200,out];
  if(db.chats){const prior=JSON.parse(before);if(prior)db.chats[b.room]=prior;else delete db.chats[b.room];}
  return [503,{error:'Storage unavailable; message not sent'}];
};
// With the WhatsApp login check off, the bot does not answer questions about WhatsApp login codes.
const chatBotFor=manager=>{const s=botFor(db,[manager?.id,Object.values(db.users).find(u=>u.role==='super'&&!u.deletedAt)?.id]);return !Array.isArray(s?.faq)?s:{...s,faq:s.faq.filter(f=>f.id!=='whatsapp')};};
function chatNoteForPlayers(managerId,text){
  for(const x of Object.values(db.users))if(x.role==='user'&&!x.deletedAt&&x.by===managerId)systemNote(db,x,text,Date.now(),()=>crypto.randomUUID());
}
R['POST /api/session/activity'] = (req) => {
  const current = session(req); if (!current) return [401, { error: 'Please log in again' }];
  const now = Date.now();
  return [200, { token: sign(current.u.id, current.issuedAt, now, current.d), expiresAt: null, serverNow: now }];
};
R['POST /api/password'] = (req, b) => {
  const current = session(req), u = current?.u; if (!u) return [401, { error: 'Login' }];
  if (hashPw(b.old, u.salt) !== u.hash) return [400, { error: 'Old password is wrong' }];
  if (!validPassword(b.password, u.role)) return [400, { error: passwordRule(u.role) }];
  if (b.old === b.password) return [400, { error: 'Choose a password different from your current one' }];
  replacePassword(u, b.password, false); save(); return [200, { token: sign(u.id, Date.now(), Date.now(), current.d) }];
};
R['GET /api/market-odds'] = async (req, q) => {
  const actor=who(req);if(!actor)return [401,{error:'Sign in to view market odds'}];
  if(helplineLocked(actor))return helplineLockReply();
  const mid=typeof q.mid==='string'&&q.mid?q.mid:null;
  if(!mid&&!isAdmin(actor))return [403,{error:'Market Odds page is for Admins only'}];
  if(mid&&(!matches.has(mid)||!isMatchVisible(db,actor,mid)))return [404,{error:'Match not found'}];
  const out=await marketOddsTab.read(()=>[...matches.values()].filter(m=>isMatchVisible(db,actor,m.id)),q.refresh==='1',mid);
  const current=who(req);if(!current)return [401,{error:'Sign in to view market odds'}];
  if(!mid&&!isAdmin(current))return [403,{error:'Market Odds page is for Admins only'}];
  return [200,{...out,matches:out.matches.filter(m=>(!mid||m.id===mid)&&isMatchVisible(db,current,m.id))}];
};
async function cachedQuotes(actor,refresh=false,mid=null){
  if(!actor||!marketOddsTab.configured)return new Map();
  const {matches:list}=await marketOddsTab.read(()=>[...matches.values()].filter(m=>isMatchVisible(db,actor,m.id)),refresh,mid);
  const out=new Map(list.filter(q=>q.runners).map(q=>[q.id,q]));
  // Keep the latest capture per match (kept with the saved data, so a restart or a feed limit still has it)
  db.capturedOdds??={};
  for(const q of out.values()){const prev=db.capturedOdds[q.id];if(Number.isSafeInteger(q.updatedAt)&&(!prev||q.updatedAt>prev.at))db.capturedOdds[q.id]={at:q.updatedAt,runners:q.runners};}
  for(const [id,v] of Object.entries(db.capturedOdds))if(Date.now()-v.at>6*3600e3)delete db.capturedOdds[id];
  return out;
}
const alertsFor=actor=>technicalAlerts(matches,Date.now(),id=>isMatchVisible(db,actor,id));
R['GET /api/technical-alerts'] = req => [200,{alerts:alertsFor(who(req))}];
R['GET /api/matches'] = async req => {
  const first=who(req);
  // Score requests must not wait on the odds vendor. Polling will pick up a fresh cache later.
  if(first&&!helplineLocked(first)&&liveWatched())void cachedQuotes(first,'auto').catch(()=>{});
  const quotes=await cachedQuotes(first), actor=who(req);
  const current=[...matches.values()].filter(m=>isMatchVisible(db,actor,m.id)).map(m=>view(m,false,actor?quotes.get(m.id):null,actor));
  const history=recentResults(db.results);
  const archivedTimes=new Map(history.map(m=>[m.id,m.finishedAt]));
  const currentIds=new Set(current.map(m=>m.id));
  const rows=current.map(m=>({...m,finishedAt:archivedTimes.get(m.id)})).concat(history.filter(m=>!currentIds.has(m.id)));
  rows.push(...missingOfficialTests(rows));
  return [200,{source:feed.source,technicalAlerts:alertsFor(actor),matches:rows.filter(m=>isMatchVisible(db,actor,m.id)).sort((a,b)=>(b.started&&!b.ended)-(a.started&&!a.ended)||a.rank-b.rank)}];
};
R['GET /api/iptv-match'] = (req, b) => {
  const id=String(b.id||'');
  if(!isMatchVisible(db,who(req),id))return [404,{error:'Match not found'}];
  const m = matches.get(id);
  const stream = m && !marketClosed(m) ? iptvForMatch(m) : null;
  return stream ? [200, { stream }] : [404, { error:'No approved video for this match' }];
};
// Live TV, filled in automatically: approved channel / admin video for this match, official YouTube lives of the sport's own
// channels, free-TV playlist channels run by their own broadcaster (health-checked), official broadcaster links, demo feed last.
const watchGuide = createWatchGuide({ env: process.env });
setTimeout(()=>watchGuide.freeChannels(),5000).unref();   // build the Free sports TV list soon after start
const sportsFeed = createSportsFeed({ ...(process.env.SENA_SPORTS_BASE ? { base: process.env.SENA_SPORTS_BASE } : {}), ...(+process.env.SENA_SPORTS_TTL_MS >= 200 ? { ttlMs: +process.env.SENA_SPORTS_TTL_MS } : {}) });
// Side menu: every sport with its competitions and matches (live first). Other sports are score view and Live TV only.
R['GET /api/sports'] = async (req) => {
  const u=who(req), cricket=new Map();
  for(const m of matches.values()){
    if(m.demo||!isMatchVisible(db,u,m.id)||(marketClosed(m)&&!(m.started&&!m.ended)))continue;
    const lg=String(m.league||'Other matches').trim()||'Other matches';
    (cricket.get(lg)||cricket.set(lg,[]).get(lg)).push({id:m.id,t:(m.teams||[]).map(t=>t.s||t.n).join(' v '),f:(m.teams||[]).map(t=>t.n).join(' v '),live:!!(m.started&&!m.ended),time:m.time||''});
  }
  const others=await sportsFeed.all();
  const pack=L=>{const g=new Map();for(const m of L)(g.get(m.league)||g.set(m.league,[]).get(m.league)).push({id:m.id,t:m.teams.map(t=>t.s||t.n).join(' v '),f:m.teams.map(t=>t.n).join(' v '),live:m.live,ended:m.ended,time:m.time});return [...g.entries()].map(([league,ms])=>({league,matches:ms}));};
  const sports=[{id:'cricket',name:'Cricket',leagues:[...cricket.entries()].map(([league,ms])=>({league,matches:ms.sort((a,b)=>(b.live-a.live)||String(a.time).localeCompare(String(b.time)))}))},
    ...Object.entries(SPORT_FEEDS).map(([id,f])=>({id,name:f.name,leagues:pack(others[id]||[])}))];
  for(const s of sports)s.leagues.sort((a,b)=>b.matches.filter(x=>x.live).length-a.matches.filter(x=>x.live).length);
  return [200,{sports,noFeed:NO_FREE_FEED,updated:new Date().toISOString()}];
};
// One sport match: score, and its Match Odds when a verified exchange price is fresh (same rules as cricket).
function sportView(row,actor,rows){
  const k=sportOdds.keyOf(row), closed=sportMarketClosed(row), paused=scorePause.paused(row.id), control=controlFor(db,actor,row.id);
  const q=sportOdds.quote(row,rows), mk=freshSportMarket(row,q,{paused});
  const o={...row,oddsSource:'exchange',pointsSupported:!!k,oddsConfigured:sportOdds.configured,oddsRetryAt:k?sportOdds.retryAt(k):null,
    marketClosed:closed,susp:closed||paused||control.suspended,oddsAvailable:!!mk,pointsMarketEnabled:!!(mk&&actor?.role==='user'&&!control.suspended),markets:mk?[mk]:[],mo:mk||null};
  if(control.suspended)o.rateSuspended=true;
  if(paused)o.scorePauseUntil=scorePause.until(row.id);
  if(mk){o.oddsExpiresAt=q.expiresAt;o.marketOdds=q;}
  return o;
}
R['GET /api/sport-match'] = async (req,b) => {
  const id=String(b.id||''), row=await sportsFeed.find(id);
  if(!row)return [404,{error:'Match not found'}];
  const u=who(req);
  if(!isMatchVisible(db,u,id))return [404,{error:'Match not found'}];
  scorePause.see(row);
  // a player opening the match (or pressing Refresh) asks the exchange for fresh prices, within the daily budget
  if(u?.role==='user'&&!helplineLocked(u))await sportOdds.refresh(row).catch(()=>false);
  const rows=await sportsFeed.rows(row.sport).catch(()=>[row]);
  const out={match:sportView(row,u,rows)};
  if(u?.role==='user'){out.mine=db.bets.filter(x=>x.uid===u.id&&x.mid===id);out.used=matchAmountUsed(db.bets,u.id,id);}
  return [200,out];
};
// IP TV: a channel the Super Admin attached to this match plays first in its Live TV. A live match with no channel of
// its own plays the best of the Super Admin's own saved channels: team or series, then sport, then the default channel.
function linkedChannel(mid,live=false,info={}){
  const own=db.iptv?.links?.[mid], pick=own?{id:own,by:'link'}:(live?pickChannel(db,info):null), ch=pick?channelById(db,pick.id):null;
  return ch&&!ch.test&&!ch.free?[{name:ch.name,kind:'own',type:'hls',url:ch.url,channel:ch.id,...(own?{}:{auto:pick.by,default:pick.by==='default'})}]:[];
}
// Channel list and one channel's stream, for signed-in users and the Super Admin.
R['GET /api/iptv/channels'] = (req) => who(req) ? [200,{channels:channelList(db,watchGuide.freeChannels())}] : [401,{error:'Sign in first'}];
R['GET /api/iptv/channel'] = (req,b) => {
  if(!who(req))return [401,{error:'Sign in first'}];
  const ch=channelById(db,String(b.id||''),watchGuide.freeChannels());
  return ch?[200,{channel:{id:ch.id,name:ch.name,group:ch.group,url:ch.url,test:!!ch.test,free:!!ch.free,note:ch.note||''}}]:[404,{error:'Channel not found'}];
};
const superOnly = fn => (req,b) => admin((me,body,r) => me.role==='super' ? fn(me,body,r) : [403,{error:'Super Admin only'}])(req,b);
R['GET /api/admin/iptv'] = superOnly(() => [200,{channels:channelList(db,watchGuide.freeChannels()),links:db.iptv?.links||{},defaultChannelId:db.iptv?.channels?.[db.iptv?.defaultChannelId]?db.iptv.defaultChannelId:null,own:Object.values(db.iptv?.channels||{}).map(c=>({id:c.id,name:c.name,group:c.group||'',url:c.url,at:c.at}))}]);
R['POST /api/admin/iptv/channel'] = superOnly((me,b) => {
  db.iptv ??= {channels:{},links:{}};db.iptv.channels??={};db.iptv.links??={};
  if(b.remove){const id=String(b.id||'');if(!db.iptv.channels[id])return [404,{error:'Channel not found'}];delete db.iptv.channels[id];for(const [k,v] of Object.entries(db.iptv.links))if(v===id)delete db.iptv.links[k];if(db.iptv.defaultChannelId===id)delete db.iptv.defaultChannelId;save();return [200,{ok:true}];}
  // Default for all live matches: one of the Super Admin's own saved channels, set or cleared in one call
  if(b.id!=null&&typeof b.isDefault==='boolean'&&b.name==null&&b.url==null){const id=String(b.id||'');
    if(!Object.hasOwn(db.iptv.channels,id))return [404,{error:'Only your own saved channels can be the default'}];
    if(b.isDefault)db.iptv.defaultChannelId=id;else if(db.iptv.defaultChannelId===id)delete db.iptv.defaultChannelId;
    save();return [200,{ok:true,defaultChannelId:db.iptv.defaultChannelId||null}];}
  const name=String(b.name||'').trim().slice(0,60), url=streamUrl(b.url);
  if(!name)return [400,{error:'Enter the channel name'}];
  if(!url)return [400,{error:'Enter an https link that ends in .m3u8'}];
  if(b.authorized!==true)return [400,{error:'Confirm that this site has the right to show this channel'}];
  if(Object.keys(db.iptv.channels).length>=CHANNEL_LIMIT)return [400,{error:CHANNEL_LIMIT+' channels at most'}];
  const id='c'+crypto.randomBytes(5).toString('hex');
  db.iptv.channels[id]={id,name,url,group:String(b.group||'').trim().slice(0,40),logo:/^https:\/\//.test(b.logo||'')?String(b.logo).slice(0,400):'',addedBy:me.id,at:Date.now()};
  if(b.isDefault===true)db.iptv.defaultChannelId=id;
  save();return [200,{channel:{id,name,isDefault:db.iptv.defaultChannelId===id}}];
});
// Default live channel: set with {channel:id}, clear with {channel:''}. Only the Super Admin's own saved channels, never a test one.
R['POST /api/admin/iptv/default'] = superOnly((me,b) => {
  db.iptv ??= {channels:{},links:{}};db.iptv.channels??={};
  const id=String(b.channel??b.id??'');
  if(!id){delete db.iptv.defaultChannelId;save();return [200,{ok:true,defaultChannelId:null}];}
  const ch=Object.hasOwn(db.iptv.channels,id)?channelById(db,id):null;
  if(!ch||ch.test)return [404,{error:'Choose one of your own saved channels. Test channels cannot be the default.'}];
  db.iptv.defaultChannelId=id;save();return [200,{ok:true,defaultChannelId:id}];
});
R['POST /api/admin/iptv/import'] = superOnly(async (me,b) => {
  if(b.authorized!==true)return [400,{error:'Confirm that this site has the right to show these channels'}];
  let text=typeof b.text==='string'?b.text.slice(0,1024*1024):'';
  if(!text.trim()&&b.url){try{text=await fetchPlaylist(b.url);}catch(e){return [400,{error:e.message}];}}
  if(!text.trim())return [400,{error:'Paste an m3u playlist or give its https link'}];
  const entries=parseM3U(text);if(!entries.length)return [400,{error:'No channels found in this playlist'}];
  db.iptv ??= {channels:{},links:{}};db.iptv.channels??={};db.iptv.links??={};
  const have=new Set(Object.values(db.iptv.channels).map(c=>c.url)),{ok,skipped}=screenImport(entries,Math.max(0,Math.min(IMPORT_LIMIT,CHANNEL_LIMIT-Object.keys(db.iptv.channels).length)));
  const added=[];
  for(const c of ok){if(have.has(c.url)){skipped.push({name:c.name,reason:'already in the list'});continue;}const id='c'+crypto.randomBytes(5).toString('hex');db.iptv.channels[id]={id,...c,addedBy:me.id,at:Date.now()};added.push({id,name:c.name});}
  if(added.length)save();
  return [200,{added,skipped:skipped.slice(0,2000),found:entries.length}];
});
R['POST /api/admin/iptv/link'] = superOnly((me,b) => {
  const mid=String(b.mid||''), cid=String(b.channel||'');
  if(!mid||['__proto__','prototype','constructor'].includes(mid)||!(matches.has(mid)||/^x:[\w-]+:[\w-]+$/.test(mid)))return [404,{error:'Choose a real match'}];
  db.iptv ??= {channels:{},links:{}};db.iptv.links??={};
  if(!cid){delete db.iptv.links[mid];save();return [200,{ok:true,linked:null}];}
  const ch=channelById(db,cid);if(!ch)return [404,{error:'Channel not found'}];
  if(ch.test)return [400,{error:'Test channels only check the player. They are never attached to a match.'}];
  db.iptv.links[mid]=ch.id;save();return [200,{ok:true,linked:ch.id}];
});
R['GET /api/watch-options'] = async (req, b) => {
  const id=String(b.id||'');
  if(id.startsWith('x:')){   // other sports: official broadcasters and checked free-TV channels; Sena never shows a demo video
    const x=await sportsFeed.find(id);if(!x)return [404,{error:'Match not found'}];
    const country=/^[A-Z]{2}$/.test(String(b.country||''))?b.country:'IN';
    return [200, await watchGuide.options({key:id,sport:x.sport,series:x.league,name:'',teams:x.teams.map(t=>({name:t.n,short:t.s}))},{country,own:linkedChannel(id,!!x.live&&!x.ended,{teams:x.teams,league:x.league,sport:x.sport})})];
  }
  if(!isMatchVisible(db,who(req),id))return [404,{error:'Match not found'}];
  const m=matches.get(id);
  if(!m||m.demo)return [404,{error:'Match not found'}];
  const own=linkedChannel(id,!!m.started&&!m.ended,{teams:m.teams,league:m.league,sport:m.sport||'cricket'}), tv=(db.tvStreams??{})[id], approved=!marketClosed(m)?iptvForMatch(m):null;
  if(approved)own.push({name:'Approved TV',kind:'own',type:'hls',url:approved});
  if(tv&&/^[\w-]{11}$/.test(tv.videoId||''))own.push({name:'Official video',kind:'own',type:'youtube',video:tv.videoId,embed:'https://www.youtube-nocookie.com/embed/'+tv.videoId,url:'https://www.youtube.com/watch?v='+tv.videoId});
  const country=/^[A-Z]{2}$/.test(String(b.country||''))?b.country:'IN';
  return [200, await watchGuide.options({key:id,sport:m.sport||'cricket',series:m.league||'',name:'',teams:(m.teams||[]).map(t=>({name:t.n,short:t.s}))},{country,own})];
};
function summarizeMatchPlacements(mid, visible) {
  const groups=new Map();
  let points=0,count=0;
  for(const row of db.bets){
    if(row.mid!==mid||!visible(row)||row.voidReason==='TECHNICAL'||!Number.isSafeInteger(row.stake)||row.stake<1)continue;
    const type=row.type==='fancy'?'fancy':row.type==='bm'?'bm':'odds';
    const market=row.mkName||(type==='fancy'?'Fancy / Session':type==='bm'?'Bookmaker':'Match Odds');
    const runner=row.runner||'Selection not recorded';
    const kind=['back','lay','yes','no'].includes(row.kind)?row.kind:'';
    const key=JSON.stringify([type,market,runner,kind]);
    if(!groups.has(key))groups.set(key,{type,market,runner,kind,points:0,count:0});
    const group=groups.get(key);
    group.points+=row.stake;group.count++;points+=row.stake;count++;
  }
  return {points,count,markets:[...groups.values()]};
}
function matchPlacementView(user,mid,match) {
  if(!isAdmin(user)||helplineLocked(user))return {};
  const visible=x=>user.role==='super'||ownPlayer(user,db.users[x.uid]);
  const summary=summarizeMatchPlacements(mid,visible);
  const teams=match?.teams?.map(t=>t.n)||[];
  const rows=marketClosed(match)?[]:matchOutcomePreview(db.bets.filter(x=>x.mid===mid&&visible(x)),teams);
  return {placementSummary:summary,teamOutcomes:rows.map(({team,placed,managementNet})=>({team,placed,net:managementNet})),technicalIncidents:incidentsFor(db,user,mid,ownPlayer)};
}
R['GET /api/match'] = async (req, b) => {
  const id=String(b.id||''), m=matches.get(id);
  if(!isMatchVisible(db,who(req),id))return [404,{error:'Match not found'}];
  if(!m){
    const archived=(Object.hasOwn(db.results,id)?db.results[id]:null)??officialTests.find(m=>m.id===id);
    if(!archived)return [404,{error:'Match not found'}];
    const user=who(req);
    const match=isAdmin(user)?{...archived,visibilityControl:visibilityFor(db,user,id)}:archived;
    return [200,{match,mine:user?db.bets.filter(x=>x.uid===user.id&&x.mid===id):[],...matchPlacementView(user,id,archived)}];
  }
  const first = !watching.has(m.id); watching.set(m.id, Date.now());
  if (m.live && (first || Date.now() - (m.detailAt || 0) > 12e3)) await refreshDetail(m);
  archiveResult(matches.get(m.id)||m);
  settleAll();
  const actor=who(req);
  if(actor&&!helplineLocked(actor))void cachedQuotes(actor,'auto',id).catch(()=>{});
  const cached=await cachedQuotes(actor);
  const u=who(req);if(!isMatchVisible(db,u,id))return [404,{error:'Match not found'}];
  const mine=u?db.bets.filter(x=>x.uid===u.id&&x.mid===m.id):[];
  const fancy=u?await fancyFor(matches.get(m.id)||m):null;
  if(u&&Date.now()-(fancyLogAt.get(m.id)||0)>20e3){fancyLogAt.set(m.id,Date.now());const bk=exchangeBookFor(matches.get(m.id)||m);console.info('SENA_FANCY_VIEW '+JSON.stringify({id:m.id,role:u.role,state:fancy?.state??'none',lines:fancy?.rows?.length??0,suspLines:fancy?.rows?.filter(r=>r.susp).length??0,bookmaker:fancy?.bookmaker?.length??0,book:bk?{status:bk.status,ageS:Math.round((Date.now()-bk.at)/1e3),openAgoS:bk.openAt?Math.round((Date.now()-bk.openAt)/1e3):null,levels:bk.runners.map(r=>r.back.length)}:null}));}
  const shown=view(matches.get(m.id)||m,true,u?cached.get(m.id):null,u);
  if(fancy){const {rawBook,...pub}=fancy;shown.fancy=pub;const extra=exchangeMarkets(fancy);if(extra.length){shown.markets=[...(shown.markets||[]),...extra];if(u?.role==='user'&&shown.marketState?.status==='OPEN'&&!shown.rateSuspended)shown.exchangeExtrasOpen=true;}}
  if(u?.role==='super')shown.fancyDeclare=fancyDeclareList(m.id);
  return [200,{technicalAlerts:alertsFor(u),match:shown,mine,used:u?matchAmountUsed(mine,u.id,m.id):0,...matchPlacementView(u,id,matches.get(id)||m)}];
};
R['POST /api/bet'] = async (req, b) => {
  const first=who(req);if(!first)return [401,{error:'Login'}];
  if(first.role!=='user')return [403,{error:'Player account required'}];
  const id=typeof b.mid==='string'?b.mid:'';
  const suspendedReply=(state=null)=>[409,{error:'Match Odds suspended'+(state?.label&&state.reason?' · '+state.label:'')+'. No points placed.',code:'MARKET_SUSPENDED',...(state?.reason?{reason:state.reason}:{})}];
  const live=x=>x&&matches.get(x)?marketState(matches.get(x),controlFor(db,first,x)):null;
  if(controlFor(db,first,id).suspended)return suspendedReply(live(id));
  if(live(id)?.status==='SUSPENDED')return suspendedReply(live(id));
  const ticket=placementFence.start(id,first);
  try{
    const cached=await cachedQuotes(first);
    const u=who(req);if(!u||u.id!==first.id)return [401,{error:'Login'}];
    if(ownerResetInFlight||storageFailed)return [503,{error:'Storage unavailable'}];
    if(ticket.invalid||controlFor(db,u,id).suspended)return suspendedReply();
    let m,sport='Cricket',sportSel=null;
    if(id.startsWith('x:')){   // other sports: verified exchange price, paused after a score change, closed when the match ends
      const row=await sportsFeed.find(id);if(!row||!isMatchVisible(db,u,id))return [404,{error:'Match not found'}];
      scorePause.see(row);
      if(ticket.invalid||controlFor(db,u,id).suspended)return suspendedReply();
      const rows=await sportsFeed.rows(row.sport).catch(()=>[row]);
      const picked=sportSelection(row,sportOdds.quote(row,rows),b,{paused:scorePause.paused(id)});
      if(!picked.ok)return picked.code==='MARKET_SUSPENDED'?suspendedReply():[409,{error:picked.error,code:picked.code}];
      m=row;sport=SPORT_FEEDS[row.sport]?.name||row.sport;sportSel=picked.selection;
    }else{
    m=matches.get(id);if(!m||!isMatchVisible(db,u,id))return [404,{error:'Match not found'}];
    if(feed.isTestFormat(m.fmt))return [409,{error:'Test matches are score view only'}];
    const state=marketState(m,controlFor(db,u,id));
    if(state.status==='SUSPENDED')return suspendedReply(state);
    }
    if(!sportSel&&db.oddsHold)return suspendedReply({status:'SUSPENDED',reason:'ODDS_HELD',label:'Rates held'});
    const exchangeExtra=!sportSel&&typeof b.mk==='string'&&(b.mk==='sbbm'||/^sbf[\w-]*$/.test(b.mk));
    if(!sportSel&&!exchangeExtra){const bk=exchangeBookFor(m);if(bk&&bk.status!=='OPEN'&&Date.now()-bk.at<30e3)return suspendedReply({status:'SUSPENDED',reason:'EXCHANGE_SUSPENDED',label:'Ball running'});}
    const shownNow=!sportSel&&!exchangeExtra?view(m,true,cached.get(id),u):null;
    const demoPick=shownNow?.oddsSource==='demo';
    if(demoPick&&!shownNow.pointsMarketEnabled)return suspendedReply(shownNow.marketState);
    const result=sportSel?{ok:true,selection:sportSel}:exchangeExtra?(marketClosed(m)?{ok:false,error:'Odds closed'}:exchangeSelection(await fancyFor(m),b)):demoPick?demoSelection(demoOdds.get(m.id),b):verifiedSelection(db,u,m,cached.get(id),b);
    if(!result.ok&&result.code==='MARKET_SUSPENDED')return suspendedReply();
    if(!result.ok)return [409,{error:result.error,code:result.code}];
    const stake=typeof b.stake==='number'?b.stake:typeof b.stake==='string'&&/^\d+$/.test(b.stake.trim())?Number(b.stake):NaN;
    const sel=result.selection;
    daily(u);
    const bet = { ...sel, sport, stake, id: crypto.randomBytes(5).toString('hex'), uid: u.id, mid: m.id, match: `${m.teams[0].n} v ${m.teams[1].n}`, at: Date.now(), st: null, pl: 0 };
    const used=matchAmountUsed(db.bets,u.id,m.id);
    const check=pointPlacementCheck(bet,u.pts,used);
    if (check.error) return [400,{error:check.error,code:check.code}];
    bet.risk=check.risk;
    u.pts -= bet.risk;bet.placedBalanceAfter=u.pts; u.n++; db.bets.push(bet);ticket.placement=bet;
    if(!await flush())return [503,{error:'Storage unavailable; placement was not confirmed. Refresh before retrying.'}];
    return [200, { bet, me: pub(u), used:matchAmountUsed(db.bets,u.id,m.id) }];
  }finally{placementFence.end(ticket);}
};
// Cash out Match Odds or Bookmaker now at the live lay price: the player's open bets on that market close at one equal result.
R['POST /api/cashout'] = async (req, b) => {
  const u=who(req);if(!u)return [401,{error:'Login'}];
  if(u.role!=='user')return [403,{error:'Player account required'}];
  const id=typeof b.mid==='string'?b.mid:'', mk=b.mk==='mo'||b.mk==='sbbm'||b.mk==='bm'?b.mk:null;
  const m=matches.get(id);if(!m||!mk||!isMatchVisible(db,u,id))return [404,{error:'Match not found'}];
  const paused=[409,{error:'Market suspended. Cash out reopens with the market.',code:'MARKET_SUSPENDED'}];
  if(db.oddsHold||marketClosed(m)||controlFor(db,u,id).suspended||marketState(m,controlFor(db,u,id)).status==='SUSPENDED')return paused;
  if(ownerResetInFlight||storageFailed)return [503,{error:'Storage unavailable'}];
  let layOf;
  const shownNow=view(m,true,(await cachedQuotes(u)).get(id),u);
  if(shownNow.oddsSource==='demo'){
    if(!shownNow.pointsMarketEnabled||mk==='sbbm')return paused;
    const market=demoOdds.get(id)?.markets.find(x=>x.key===mk);if(!market)return paused;
    layOf=n=>market.run.find(r=>r.n===n)?.l?.[0];
  }else if(mk==='bm')return paused;
  else if(mk==='mo'){
    const bk=exchangeBookFor(m);if(bk&&bk.status!=='OPEN'&&Date.now()-bk.at<30e3)return paused;
    const q=(await cachedQuotes(u)).get(id), market=freshMatchMarket(m,q);if(!market)return paused;
    layOf=n=>market.run.find(r=>r.n===n)?.l?.[0];
  }else{
    const f=await fancyFor(m),rows=f?.bookmaker||[];if(rows.length!==2||rows.some(r=>r.susp))return paused;
    layOf=n=>rows.find(r=>r.n===n)?.lay;
  }
  const mine=db.bets.filter(x=>x.uid===u.id&&x.mid===id);
  const cv=cashoutValue(mine,mk,(m.teams||[]).map(t=>t.n),layOf);
  if(!cv)return [409,{error:'No open bets to cash out on this market'}];
  if(typeof b.value!=='number'||b.value!==cv.value)return [409,{code:'ODDS_CHANGED',error:'Cash out value changed to '+cv.value+' pts. Check and try again.',value:cv.value}];
  const open=mine.filter(x=>cv.bets.includes(x.id)), totalRisk=open.reduce((a,x)=>a+x.risk,0);
  let left=cv.value;
  open.forEach((x,i)=>{const pl=i===open.length-1?left:Math.round(cv.value*(totalRisk?x.risk/totalRisk:1/open.length));left-=pl;
    x.st=pl>0?'won':pl<0?'lost':'void';x.pl=pl;x.at2=Date.now();x.cashout=true;
    u.pts+=x.risk+pl;x.settledBalanceAfter=u.pts;if(pl>0)u.won+=pl;if(pl<0)u.lost-=pl;});
  if(!await flush())return [503,{error:'Storage unavailable; cash out was not confirmed. Refresh before retrying.'}];
  return [200,{value:cv.value,me:pub(u),closed:open.length}];
};
R['GET /api/ledger'] = (req,b) => {const actor=who(req);return helplineLocked(actor)?helplineLockReply():accountLedger(db,actor,b);};
R['GET /api/point-notices'] = async (req,b,res) => {
  const u=who(req);
  if(!u)return [401,{error:'Please log in'}];
  if(u.role!=='user')return [403,{error:'Player notifications only'}];
  const after=String(b.after||'');
  if(after.length>40)return [400,{error:'Invalid notification cursor'}];
  let notices=pointNotices.read(u.id);
  if(b.wait==='1'&&(notices[0]?.id||'')===after){
    if(!await pointNotices.wait(u.id,res))return [429,{error:'Too many notification waits'}];
    if(who(req)?.id!==u.id)return [401,{error:'Please log in'}];
    notices=pointNotices.read(u.id);
  }
  return [200,{notices}];
};
R['GET /api/mybets'] = (req,b) => {
  const u=who(req); if(!u)return [401,{error:'Login'}];
  const filter=b.filter||'all';
  if(!['all','open','settled'].includes(filter))return [400,{error:'Invalid history filter'}];
  const match=String(b.mid||'').trim();
  if(match.length>180)return [400,{error:'Invalid Match ID'}];
  const dateMode=Object.hasOwn(b,'from')||Object.hasOwn(b,'to');
  const dates=dateMode?historyDates(b):null;
  if(dateMode&&!dates)return [400,{error:'Choose a date range within the last year, up to 360 days'}];
  const ownInRange=x=>x.uid===u.id&&(!dates||(Number.isSafeInteger(x.at)&&x.at>=dates.start&&x.at<dates.end));
  const visible=x=>ownInRange(x)&&(!match||x.mid===match)&&(filter==='all'||(filter==='open'?!x.st:!!x.st));
  const limit=dateMode?100:Math.min(300,Math.max(1,Math.trunc(Number(b.limit))||300));
  const uniqueMatches=new Map();
  if(dateMode)for(let i=db.bets.length-1;i>=0;i--){
    const r=db.bets[i];
    if(ownInRange(r)&&r.mid&&!uniqueMatches.has(r.mid))uniqueMatches.set(r.mid,{id:r.mid,name:r.match||r.mid});
  }
  const index=b.before?db.bets.findIndex(x=>visible(x)&&x.id===b.before):db.bets.length;
  if(index<0)return [400,{error:'History changed; refresh to start again'}];
  const bets=[];
  for(let i=index-1;i>=0&&bets.length<=limit;i--)if(visible(db.bets[i]))bets.push(db.bets[i]);
  const more=bets.length>limit;
  if(more)bets.pop();
  const old=bets.some(x=>!Number.isFinite(x.placedBalanceAfter)||(x.st&&!Number.isFinite(x.settledBalanceAfter)))?reconcileWallet(db,u):null;
  const history=old?bets.map(x=>({...x,placedBalanceAfter:x.placedBalanceAfter??old.get('placement:'+x.id),settledBalanceAfter:x.settledBalanceAfter??old.get('settlement:'+x.id)})):bets;
  return [200,{bets:history,nextBefore:more?bets.at(-1).id:null,me:pub(u),...(dates?{from:dates.from,to:dates.to,matches:[...uniqueMatches.values()]}:{})}];
};
R['GET /api/leaderboard'] = () => [200, { top: [] }];
/* admin */
const admin = (fn) => (req, b) => { const u = who(req); if (!isAdmin(u)) return [403, { error: 'Admin only' }]; if(helplineLocked(u))return helplineLockReply(); return fn(u, b, req); };
R['POST /api/admin/match-suspension'] = admin(async (me,b)=>{
  const id=typeof b.id==='string'?b.id:'', match=matches.get(id);
  if(!match||match.demo)return [404,{error:'Match not found'}];
  if(typeof b.suspend!=='boolean')return [400,{error:'Choose Suspend or Resume'}];
  if(marketClosed(match)&&!b.suspend)return [409,{error:'Finished markets cannot be reopened'}];
  const prior=controlFor(db,me,id).ownSuspended;
  const state=setSuspension(db,me,id,b.suspend);
  const overlapping=b.suspend&&!prior?placementFence.suspend(id,me):[];
  if(await flush()){
    overlapping.map(technicalSettlementNotice).filter(Boolean).forEach(pointNotices.add);
    return [200,{control:state}];
  }
  if(controlFor(db,me,id).ownSuspended===b.suspend)setSuspension(db,me,id,prior);
  return [503,{error:'Storage unavailable; update not confirmed'}];
});
R['GET /api/admin/technical-incidents'] = admin((me,b)=>{
  const mid=typeof b.mid==='string'?b.mid.trim():'';
  if(mid.length>180)return [400,{error:'Invalid Match ID'}];
  return [200,{incidents:incidentsFor(db,me,mid,ownPlayer)}];
});
R['POST /api/admin/match-visibility'] = admin(async (me,b)=>{
  const id=typeof b.id==='string'?b.id:'';
  const target=matches.get(id)??(Object.hasOwn(db.results,id)?db.results[id]:null)??officialTests.find(m=>m.id===id);
  if(!target||target.demo)return [404,{error:'Match not found'}];
  if(typeof b.show!=='boolean')return [400,{error:'Choose Show or Hide'}];
  const before=visibilityFor(db,me,id).ownHidden;
  const control=setMatchVisibility(db,me,id,b.show);
  if(await flush())return [200,{control}];
  if(visibilityFor(db,me,id).ownHidden===!b.show)setMatchVisibility(db,me,id,!before);
  return [503,{error:'Storage unavailable; visibility change not confirmed'}];
});
R['GET /api/admin/users'] = admin(me => {
  const all=Object.values(db.users), superUser=me.role==='super';
  const scoped=all.filter(u=>superUser?u.role!=='super':ownPlayer(me,u));
  const visible=scoped.filter(u=>!u.deletedAt);
  const counts=new Map();
  if(superUser)for(const u of visible)if(u.role==='user'&&u.by)counts.set(u.by,(counts.get(u.by)||0)+1);
  const totalsByPlayer=new Map(scoped.filter(u=>u.role==='user').map(u=>[u.id,{count:0,points:0}]));
  const placementTotals={count:0,points:0};
  for(const row of db.bets){
    const own=totalsByPlayer.get(row.uid);
    if(!own||!Number.isSafeInteger(row.stake)||row.stake<=0)continue;
    own.count++;own.points+=row.stake;
    placementTotals.count++;placementTotals.points+=row.stake;
  }
  return [200,{users:visible.map(u=>({...pub(u),
    ...(u.role==='admin'?{budget:budget(u),userCount:counts.get(u.id)||0,...(superUser?{helplineMobile:helplineNumber(u)}:{})}:{}),
    ...(u.role==='user'?{placementTotals:totalsByPlayer.get(u.id)}:{}),
    ...(superUser&&u.role==='user'?{managerId:u.by===me.id||account(u.by)?.role==='admin'?u.by:null}:{})
  })).sort((a,b)=>b.created-a.created),placementTotals,...fundingStatus(me)}];
});
function youtubeVideoId(input) {
  if (typeof input !== 'string' || input.length > 2048) return null;
  let u;
  try { u = new URL(input.trim()); } catch { return null; }
  if (u.protocol !== 'https:' || u.username || u.password || u.port) return null;
  let id;
  if (u.hostname === 'youtu.be') id = u.pathname.match(/^\/([\w-]{11})\/?$/)?.[1];
  else if (['www.youtube.com','youtube.com','m.youtube.com','www.youtube-nocookie.com'].includes(u.hostname)) {
    id = u.pathname === '/watch' ? u.searchParams.get('v') : u.pathname.match(/^\/(?:live|embed)\/([\w-]{11})\/?$/)?.[1];
  }
  return /^[\w-]{11}$/.test(id || '') ? id : null;
}
R['POST /api/admin/live-tv'] = admin((me, b) => {
  if (me.role !== 'super') return [403, { error: 'Super Admin only' }];
  const mid = String(b.mid || '');
  const m = matches.get(mid);
  if (!m || m.demo || ['__proto__','prototype','constructor'].includes(mid)) return [404, { error: 'Choose a real match' }];
  const url = typeof b.url === 'string' ? b.url.trim() : null;
  if (url === null) return [400, { error: 'A YouTube link is required' }];
  db.tvStreams ??= {};
  if (!url) { delete db.tvStreams[mid]; save(); return [200, { tvVideoId: null }]; }
  if (b.authorized !== true) return [400, { error: 'Confirm this broadcast is authorized for embedding' }];
  const videoId = youtubeVideoId(url);
  if (!videoId) return [400, { error: 'Enter a supported HTTPS YouTube watch or live link' }];
  db.tvStreams[mid] = { videoId, setBy: me.id, at: Date.now() };
  save();
  return [200, { tvVideoId: videoId }];
});
R['GET /api/admin/bot'] = admin(me => { const own=db.bot&&Object.hasOwn(db.bot,me.id); const s=own?db.bot[me.id]:chatBotFor(me); return [200,{enabled:!!s.enabled,faq:s.faq,own,langs:LANGS}]; });
R['POST /api/admin/bot'] = admin(async (me,b) => {
  db.bot ??= {};
  const before=db.bot[me.id];
  if(b.reset===true)delete db.bot[me.id];
  else{
    const faq=b.faq===undefined?(before?.faq||DEFAULT_FAQ):cleanFaq(b.faq);
    if(!faq)return [400,{error:'Questions and answers are not valid'}];
    db.bot[me.id]={enabled:b.enabled!==false,faq,at:Date.now()};
  }
  if(await flush()){const s=db.bot[me.id]||chatBotFor(me);return [200,{enabled:!!s.enabled,faq:s.faq,own:!!db.bot[me.id]}];}
  if(before)db.bot[me.id]=before;else delete db.bot[me.id];
  return [503,{error:'Storage unavailable; bot settings not saved'}];
});
// Compatibility endpoints reject all obsolete pending approvals.
R['GET /api/admin/whatsapp-logins'] = admin(me => [200, {requests:[], enabled:false, auto:false, myWhatsApp:me.mobile||''}]);
R['POST /api/admin/whatsapp-login'] = admin(() => [410, {error:'WhatsApp login approval has been removed.'}]);
R['GET /api/admin/whatsapp-cloud'] = admin(me => me.role==='super'?[410,{error:'WhatsApp login approval has been removed.'}]:[403,{error:'Super Admin only'}]);
R['POST /api/admin/whatsapp-cloud'] = R['GET /api/admin/whatsapp-cloud'];
// Live odds key (The Odds API). Only the Super Admin sets it; it is never sent back, only its last 4 characters.
const oddsKeyInfo = () => { const saved=typeof db.oddsApiKey==='string'&&db.oddsApiKey, k=oddsKey();
  return {source:saved?'saved':k?'server':'none',ending:k?k.slice(-4):'',status:oddsPlan.status(),savedAt:saved?db.oddsApiKeyAt??null:null}; };
R['GET /api/admin/odds-key'] = superOnly(() => [200, oddsKeyInfo()]);
R['POST /api/admin/odds-key'] = superOnly(async (me, b) => {
  if (b.remove === true) { delete db.oddsApiKey; delete db.oddsApiKeyAt; oddsPlan.reset();
    return await flush() ? [200, oddsKeyInfo()] : [503, {error:'Storage unavailable; key not removed'}]; }
  const key = typeof b.key === 'string' ? b.key.trim() : '';
  if (!/^[A-Za-z0-9]{20,64}$/.test(key)) return [400, {error:'Paste the API key exactly as The Odds API shows it'}];
  // The sports list is free (uses no credits) and tells us whether the key works and how many credits it has.
  let res; try { res = await fetch('https://api.the-odds-api.com/v4/sports/', {redirect:'error', signal:AbortSignal.timeout(8000), headers:{accept:'application/json','x-api-key':key}}); } catch { return [502, {error:'Could not reach The Odds API. Try again in a minute.'}]; }
  await res.body?.cancel().catch(()=>{});
  if (res.status === 401 || res.status === 403) return [400, {error:'The Odds API did not accept this key'}];
  if (!res.ok) return [502, {error:'The Odds API answered '+res.status+'. Try again in a minute.'}];
  db.oddsApiKey = key; db.oddsApiKeyAt = Date.now(); oddsPlan.reset(); oddsPlan.note(usageHeaders(res.headers));
  return await flush() ? [200, oddsKeyInfo()] : [503, {error:'Storage unavailable; key not saved'}];
});
// Sportbex live odds. Trial: their trial address and the key from their panel. Paid: the address Sportbex gives (key optional).
// Never sent back: only the address and the key's last 4 characters.
const sportbexInfo = () => { const c=db.sportbex; return c ? {on:true,base:c.base,ending:c.key?c.key.slice(-4):'',savedAt:c.savedAt??null,competitions:c.competitions??null} : {on:false,base:SPORTBEX_TRIAL,ending:''}; };
R['GET /api/admin/sportbex'] = superOnly(() => [200, sportbexInfo()]);
// Fancy results: the Super Admin declares the final runs of each session line (or voids it); open points settle at once.
function fancyDeclareList(mid){
  const groups=new Map();
  for(const b of db.bets)if(b.exchangeFancy&&b.mid===mid){const g=groups.get(b.mk)??{key:b.mk,name:b.mkName,open:0,points:0,settled:0};if(b.st)g.settled++;else{g.open++;g.points+=b.stake;}groups.set(b.mk,g);}
  const declared=db.fancyResults?.[mid]??{};
  return [...groups.values()].map(g=>({...g,result:declared[g.key]??null}));
}
R['POST /api/admin/fancy-result'] = superOnly(async (me, b) => {
  const mid=typeof b.mid==='string'?b.mid:'', key=typeof b.key==='string'?b.key:'';
  if(!/^[\w:.-]{1,100}$/.test(mid)||!/^sbf[\w-]{0,60}$/.test(key))return [400,{error:'Choose a Fancy line'}];
  if(!db.bets.some(x=>x.exchangeFancy&&x.mid===mid&&x.mk===key))return [404,{error:'No points on this Fancy line'}];
  const prev=db.fancyResults?.[mid]?.[key];
  if(prev)return [409,{error:'Result already declared for this line'}];
  let result;
  if(b.void===true)result={void:true,by:me.id,at:Date.now()};
  else{const runs=typeof b.runs==='number'?b.runs:typeof b.runs==='string'&&/^\d{1,4}$/.test(b.runs.trim())?Number(b.runs):NaN;
    if(!Number.isSafeInteger(runs)||runs<0||runs>2000)return [400,{error:'Enter the final runs as a whole number'}];
    result={runs,by:me.id,at:Date.now()};}
  db.fancyResults??={};db.fancyResults[mid]??={};db.fancyResults[mid][key]=result;
  settleAll();
  if(!await flush())return [503,{error:'Storage unavailable; result not saved'}];
  return [200,{declared:result,lines:fancyDeclareList(mid)}];
});
// The exchange ladder for a cricket match from the Sportbex reader's last read (no new call)
function exchangeBookFor(m){
  const hub=sportbex();if(!hub?.configured||!m)return null;
  try{return hub.feed('cricket')?.bookFor((m.teams||[]).map(t=>t?.n).filter(Boolean),m.time)??null;}catch{return null;}
}
// Bookmaker rows named exactly as the match's two teams (rows for other names are left out)
function bookmakerFor(m,rows){
  const teams=(m.teams||[]).map(t=>t?.n);if(teams.length!==2||!Array.isArray(rows))return [];
  const out=[];for(const t of teams){const r=rows.find(x=>exchangeTeamKey(x.n)===exchangeTeamKey(t));if(!r)return [];out.push({...r,n:t});}
  return out;
}
// Exchange Fancy and Bookmaker as markets the player can pick: fancy lines (YES/NO at a line, rate per 100) and Bookmaker (rate per 100)
function exchangeMarkets(f){
  const mk=[];if(!f)return mk;
  const rows=(f.rows||[]).filter(r=>r.no!=null||r.yes!=null||r.susp);
  if(rows.length)mk.push({key:'sbf',name:'Fancy / Session',type:'fancy',exchange:true,run:rows.map(r=>({key:r.key,n:r.n,no:r.no,yes:r.yes,noRate:r.noRate??100,yesRate:r.yesRate??100,susp:!!r.susp,status:r.status}))});
  if(f.bookmaker?.length===2)mk.push({key:'sbbm',name:'Bookmaker',type:'bm',exchange:true,run:f.bookmaker.map(r=>({n:r.n,b:[r.back??'—'],l:[r.lay??'—'],susp:!!r.susp||r.back==null||r.lay==null}))});
  return mk;
}
// Checks a Fancy or Bookmaker pick against the live exchange line right now; the line and rate must be the ones shown.
function exchangeSelection(f,input){
  const changed={ok:false,code:'ODDS_CHANGED',error:'Rate changed. No points placed. Select the new rate and place again.'};
  if(!f)return {ok:false,error:'Fancy and Bookmaker rates are not available right now'};
  if(input.mk==='sbbm'){
    const r=(f.bookmaker||[]).find(x=>x.n===input.runner);if(!r||!['back','lay'].includes(input.kind))return changed;
    if(r.susp)return {ok:false,code:'MARKET_SUSPENDED',error:'Bookmaker suspended. No points placed.'};
    const rate=input.kind==='back'?r.back:r.lay;if(typeof input.rate!=='number'||rate!==input.rate)return changed;
    return {ok:true,selection:{type:'bm',mk:'sbbm',mkName:'Bookmaker',kind:input.kind,rate,runner:r.n,marketSource:'sportbex'}};
  }
  const r=(f.rows||[]).find(x=>x.key===input.mk);if(!r||!['yes','no'].includes(input.kind))return changed;
  if(r.susp)return {ok:false,code:'MARKET_SUSPENDED',error:'This session line is suspended. No points placed.'};
  const line=input.kind==='no'?r.no:r.yes,rate=(input.kind==='no'?r.noRate:r.yesRate)??100;
  if(line==null||input.line!==line||input.rate!==rate)return changed;
  return {ok:true,selection:{type:'fancy',mk:r.key,mkName:r.n,kind:input.kind,line,rate,runner:r.n+' '+input.kind.toUpperCase(),exchangeFancy:true,marketSource:'sportbex'}};
}
// Fancy / Session lines from Sportbex for a cricket match
async function fancyFor(m){
  const hub=sportbex(),fo=fancyodds();if(!(hub?.configured||fo)||!m||marketClosed(m)||feed.isTestFormat(m.fmt))return null;
  if(db.oddsHold){const last=db.fancyLast?.[m.id];if(!last)return null;const lock=r=>({...r,susp:true,held:true,status:'Rates held'});
    return {state:'held',rows:last.rows.map(lock),bookmaker:bookmakerFor(m,(last.bookmaker||[]).map(lock)),at:last.at,rawBook:null};}
  const names=(m.teams||[]).map(t=>t?.n).filter(Boolean);
  let f={state:'off',rows:[]};
  if(hub?.configured){try{f=await hub.feed('cricket').fancy(names,m.time);f.source='sportbex';}catch{f={state:'error',rows:[]};}}
  // Sportbex could not give lines (daily limit, no such match): ask Fancy Odds, when its key is saved
  if(fo&&f.state!=='ok'){const g=await fo.fancy(names).catch(()=>({state:'error',rows:[]}));if(g.state==='ok')f=g;else if(f.state==='off')f=g;}
  if(f.state==='ok')lastFancySource=f.source||'sportbex';
  const keep=(db.fancyLast||={}),now=Date.now();
  if(f.state==='ok'&&f.rows.length){
    // Remember the last good lines (kept with the saved data, so a restart still has them); saved at most once a minute
    const prev=keep[m.id];if(!prev||now-prev.saved>60_000)keep[m.id]={saved:now,at:f.at??now,rows:f.rows,bookmaker:f.bookmaker||[]};
    for(const [id,v] of Object.entries(keep))if(now-v.saved>6*3600_000)delete keep[id];
  }else if(f.state==='error'&&keep[m.id]&&now-keep[m.id].saved<30*60_000){
    // The exchange did not answer (for example "too many requests"): keep the last lines on screen, greyed and locked
    const last=keep[m.id],lock=r=>({...r,susp:true,held:true,status:'Rates paused'});
    f={state:'held',rows:last.rows.map(lock),bookmaker:(last.bookmaker||[]).map(lock),at:last.at,rawBook:null};
  }
  return {state:f.state,rows:f.rows||[],bookmaker:bookmakerFor(m,f.bookmaker),at:f.at??now,rawBook:f.rawBook??null};
}
// After a save: read live prices for the started matches once and log what came back (no key in the log)
async function sportbexSample(){
  const live=[...matches.values()].filter(m=>m.started&&!m.ended);
  const out=await marketOddsTab.read(()=>live,true,null);
  const priced=out.matches.filter(m=>m.runners).map(m=>({id:m.id,runners:m.runners.map(x=>[x.name,x.back??null,x.lay??null])}));
  const fancy=[];for(const m of live.slice(0,6)){const f=await fancyFor(m);if(f)fancy.push({id:m.id,state:f.state,lines:f.rows.length,first:f.rows.slice(0,2).map(r=>[r.n,r.no,r.yes,r.susp]),bookmaker:f.bookmaker?.map(r=>[r.n,r.back,r.lay,r.susp]),rawBook:f.rawBook});}
  console.info('SENA_SPORTBEX_SAMPLE '+JSON.stringify({live:live.length,priced,fancy,engines:marketOddsTab.diagnostics().map(d=>({sportKey:d.sportKey,state:d.state,httpStatus:d.httpStatus}))}));
}
// Extra odds companies (Super Admin): save or remove a key; the key is never shown again, only its last 4 characters
const providersInfo = () => {
  const sb=sportbex(), plan=oddsPlan.status();
  const list=[{id:'sportbex',name:'Sportbex',on:!!sb?.configured,gives:'Match Odds, Fancy, Bookmaker',state:!sb?.configured?'off':sb.cooling?.()?'daily limit reached':'ok'},
    {id:'theoddsapi',name:'The Odds API',on:!!oddsKey(),gives:'Match Odds',state:!oddsKey()?'off':plan.remaining===0?'monthly credits used up':'ok',remaining:plan.remaining}];
  for(const [id,p] of Object.entries(PROVIDERS)){const c=db.providers?.[id],f=providerFeed(id),i=f?.info?.()||{};
    list.push({id,name:p.name,on:!!c?.key,ending:c?.key?c.key.slice(-4):'',savedAt:c?.savedAt??null,gives:id==='oddspapi'?'Match Odds':'Fancy, Bookmaker',
      state:!c?.key?'off':i.coolingUntil?'limit reached':c.check&&!c.check.ok?'key not accepted yet ('+(c.check.status??'no answer')+')':'ok',lastStatus:i.lastStatus??null,calls:i.calls??0});}
  const caps=Object.values(db.capturedOdds||{}).map(v=>v.at).filter(Number.isFinite);
  return {providers:list,matchOdds:marketOddsTab.active(),fancy:lastFancySource,captureEverySeconds:Math.round(CAPTURE_MS/1000),
    lastCaptureAt:caps.length?Math.max(...caps):null,held:db.oddsHold?{at:db.oddsHold.at}:null,demoOdds:db.demoOdds!==false};
};
// Which companies are connected and working (never the keys): at start, after a save, and every 15 minutes
const logProviders = why => { try { const i=providersInfo(); console.info('SENA_PROVIDERS '+JSON.stringify({why,matchOdds:i.matchOdds,fancy:i.fancy,
  list:i.providers.map(p=>({id:p.id,on:p.on,state:p.state,remaining:p.remaining??undefined,lastStatus:p.lastStatus??undefined,calls:p.calls||undefined}))})); } catch {} };
setTimeout(()=>logProviders('start'),20_000).unref(); setInterval(()=>logProviders('timer'),900_000).unref();
R['GET /api/admin/odds-providers'] = superOnly(() => [200, providersInfo()]);
// Super Admin: Capture now (asks the outside feed once, right away), Hold (no outside calls; everyone sees the last capture,
// greyed and locked), Release, and Demo odds on or off for matches with no outside exchange price
let captureNowAt=0;
R['POST /api/admin/odds-capture'] = superOnly(async (me, b) => {
  if(b.action==='hold'){db.oddsHold={at:Date.now(),by:me.id};}
  else if(b.action==='release'){delete db.oddsHold;}
  else if(b.action==='demo'&&typeof b.on==='boolean'){db.demoOdds=b.on;}
  else if(b.action==='now'){
    if(db.oddsHold)return [409,{error:'Odds are held. Release them first.'}];
    if(Date.now()-captureNowAt<10e3)return [429,{error:'Captured a moment ago. Try again in a few seconds.'}];
    captureNowAt=Date.now();
    try{sportbex()?.feed('cricket')?.forget?.();await cachedQuotes(me,'force');}catch{}
  }else return [400,{error:'Unknown action'}];
  if(b.action!=='now'&&!await flush())return [503,{error:'Storage unavailable'}];
  return [200, providersInfo()];
});
R['POST /api/admin/odds-providers'] = superOnly(async (me, b) => {
  const id=typeof b.id==='string'?b.id:'';if(!PROVIDERS[id])return [400,{error:'Unknown odds company'}];
  if (b.remove === true) { if(db.providers)delete db.providers[id]; providerFeeds.delete(id); return await flush() ? [200, providersInfo()] : [503, {error:'Storage unavailable; not removed'}]; }
  const key=typeof b.key==='string'?b.key.trim():'';if(!/^[\x21-\x7e]{8,200}$/.test(key))return [400,{error:'Paste the whole API key'}];
  const check=await PROVIDERS[id].make({key}).check().catch(()=>({ok:false,status:null}));
  db.providers??={};db.providers[id]={key,savedAt:Date.now(),check:{ok:!!check.ok,status:check.status??null,at:Date.now()}};providerFeeds.delete(id);
  const ok=await flush(); logProviders('saved '+id); return ok ? [200, providersInfo()] : [503, {error:'Storage unavailable; not saved'}];
});
R['POST /api/admin/sportbex'] = superOnly(async (me, b) => {
  if (b.remove === true) { delete db.sportbex; return await flush() ? [200, sportbexInfo()] : [503, {error:'Storage unavailable; not removed'}]; }
  const base = sportbexBase(typeof b.base === 'string' && b.base.trim() ? b.base : SPORTBEX_TRIAL), key = typeof b.key === 'string' ? b.key.trim() : '';
  if (!base) return [400, {error:'Paste the Sportbex address exactly, for example '+SPORTBEX_TRIAL}];
  if (key && !/^[A-Za-z0-9_\-.]{16,128}$/.test(key)) return [400, {error:'Paste the Sportbex API key exactly as the Sportbex panel shows it'}];
  if (!key && /trial-api\.sportbex\.com$/.test(new URL(base).hostname)) return [400, {error:'The trial needs the API key from your Sportbex panel'}];
  let r; try { r = await createSportbexHub({base, key}).check(); } catch { return [502, {error:'Could not reach Sportbex. Try again in a minute.'}]; }
  if (r.status === 401 || r.status === 403) return [400, {error:'Sportbex did not accept this key (or this server is not on its allowed list yet)'}];
  if (!r.ok) return [502, {error:'Sportbex answered '+r.status+'. Try again in a minute.'}];
  db.sportbex = {base, key, savedAt: Date.now(), competitions: r.competitions};
  const saved = await flush();
  console.info('SENA_SPORTBEX '+JSON.stringify({saved, competitions: r.competitions??null}));
  if (saved) void sportbexSample().catch(()=>console.info('SENA_SPORTBEX_SAMPLE {"state":"failed"}'));
  return saved ? [200, sportbexInfo()] : [503, {error:'Storage unavailable; not saved'}];
});
R['POST /api/admin/my-whatsapp'] = admin(async (me, b) => {
  if (me.role !== 'super') return [403, { error: 'Super Admin only' }];
  const mobile = normalizeMobile(b.mobile);
  if (mobile === null || typeof b.mobile !== 'string') return [400, { error: 'Enter a 10-digit Indian number or use + and the country code' }];
  if (mobile && Object.values(db.users).some(u => u.id !== me.id && !u.deletedAt && u.mobile === mobile)) return [409, { error: 'This mobile number cannot be assigned' }];
  if (mobile) me.mobile = mobile; else delete me.mobile;
  return await flush() ? [200, { me: pub(me) }] : [503, { error: 'Storage unavailable; number not saved' }];
});
R['POST /api/admin/create'] = admin(async (me, b) => {
  const id = String(b.id || '').trim().toLowerCase(); if (!okId(id)) return [400, { error: 'User ID: 3-40 characters, no spaces (letters, numbers, email is OK)' }];
  if (db.users[id]) return [409, { error: 'This ID already exists' }];
  if (b.role === 'admin' && me.role !== 'super') return [403,{error:'Super Admin only'}];
  if (DB_URL && !pg) return [503,{error:'Primary storage unavailable'}];
  const role = b.role === 'admin' ? 'admin' : 'user', pw = String(b.password || '') || randPw();
  if (!validPassword(pw, role)) return [400, { error: passwordRule(role) }];
  const mobile=normalizeMobile(b.mobile);
  if(mobile!==null&&mobile.startsWith('+91')&&!/^\+91\d{10}$/.test(mobile))return [400,{error:'Enter 10 digits after India country code +91'}];
  if(mobile===null)return [400,{error:'Enter a 10-digit Indian mobile or an international number starting with +'}];
  if(!mobile)return [400,{error:'Mobile number is required'}];
  if(Object.values(db.users).some(u=>!u.deletedAt&&u.mobile===mobile))return [409,{error:'This mobile number cannot be assigned'}];
  const u = newUser(id, pw, role, String(b.name || '').trim().slice(0, 30) || id); u.by = me.id; u.needsPasswordChange = true;u.mobile=mobile;
  systemNote(db,u,'Chat ready with '+(me.name||me.id)+(me.role==='super'?' (Super Admin)':' (Admin)'),Date.now(),()=>crypto.randomUUID());
  return await flush() ? [200,{user:pub(u),password:pw}] : [503,{error:'Storage unavailable; account not confirmed'}];
});
R['POST /api/admin/whatsapp-helpline'] = admin(async(me,b)=>{
  if(me.role!=='super')return [403,{error:'Super Admin only'}];
  const manager=account(b.id);
  if(manager?.role!=='admin'||manager.deletedAt)return [404,{error:'Choose an Admin account'}];
  if(helplineLocked(manager))return [423,{error:'Approve the Admin’s recovery request to reactivate the Helpline'}];
  if(typeof b.mobile!=='string')return [400,{error:'Enter a WhatsApp number or leave it blank to remove it'}];
  const mobile=normalizeMobile(b.mobile);
  if(mobile===null)return [400,{error:'Enter a 10-digit Indian number or use + and the country code'}];
  if(mobile&&Object.values(db.users).some(u=>u.id!==manager.id&&!u.deletedAt&&u.mobile===mobile))return [409,{error:'This mobile number cannot be assigned'}];
  const previous={...manager};
  if(mobile){manager.mobile=mobile;manager.helplineMobile=mobile;delete manager.helplineDisabled;if(previous.helplineMobile!==mobile)chatNoteForPlayers(manager.id,'Helpline WhatsApp number updated');}
  else{delete manager.helplineMobile;manager.helplineDisabled=true;}
  if(await flush())return [200,{helplineMobile:mobile}];
  if(db.users[manager.id]===manager)db.users[manager.id]=previous;
  return [503,{error:'Storage unavailable; Helpline update not confirmed'}];
});
R['POST /api/admin/helpline-recovery'] = async(req,b)=>{
  const manager=who(req);
  if(manager?.role!=='admin')return [403,{error:'Admin only'}];
  if(!helplineLocked(manager))return [409,{error:'No WhatsApp recovery is needed'}];
  const mobile=normalizeMobile(b.mobile);
  if(!mobile||mobile===manager.mobile||mobile===manager.helplineMobile)return [400,{error:'Enter a different valid WhatsApp number'}];
  if(Object.values(db.users).some(u=>u.id!==manager.id&&!u.deletedAt&&u.mobile===mobile))return [409,{error:'This mobile number cannot be assigned'}];
  if(manager.helplineRequest?.mobile===mobile)return [200,{me:pub(manager)}];
  const previous=manager.helplineRequest;
  const request={mobile,at:Date.now()};
  manager.helplineRequest=request;
  if(await flush())return [200,{me:pub(manager)}];
  if(manager.helplineRequest===request){if(previous)manager.helplineRequest=previous;else delete manager.helplineRequest;}
  return [503,{error:'Storage unavailable; recovery request not confirmed'}];
};
R['POST /api/admin/whatsapp-status'] = admin(async(me,b)=>{
  if(me.role!=='super')return [403,{error:'Super Admin only'}];
  const manager=account(b.id);
  if(manager?.role!=='admin'||manager.deletedAt)return [404,{error:'Choose an Admin account'}];
  if(!['suspend','approve'].includes(b.action))return [400,{error:'Invalid WhatsApp status action'}];
  if(b.action==='suspend'&&helplineLocked(manager))return [200,{user:pub(manager)}];
  const previous={...manager};
  if(b.action==='suspend'){
    manager.helplineSuspendedAt=Date.now();manager.helplineStatusBy=me.id;
    delete manager.helplineRequest;
  }else{
    const mobile=normalizeMobile(b.mobile);
    if(!helplineLocked(manager)||!mobile||manager.helplineRequest?.mobile!==mobile)return [409,{error:'Choose the current replacement request before approving'}];
    if(Object.values(db.users).some(u=>u.id!==manager.id&&!u.deletedAt&&u.mobile===mobile))return [409,{error:'This mobile number cannot be assigned'}];
    manager.mobile=mobile;manager.helplineMobile=mobile;manager.helplineStatusBy=me.id;
    manager.helplineReactivatedAt=Date.now();delete manager.helplineRequest;delete manager.helplineDisabled;delete manager.helplineSuspendedAt;
    chatNoteForPlayers(manager.id,'Helpline WhatsApp number updated');
  }
  if(await flush())return [200,{user:pub(manager)}];
  if(db.users[manager.id]===manager)db.users[manager.id]=previous;
  return [503,{error:'Storage unavailable; status change not confirmed'}];
});
R['POST /api/admin/account-mobile'] = admin(async(me,b)=>{
  const u=account(b.id);
  if(!u||u.deletedAt||(!ownPlayer(me,u)&&!(me.role==='super'&&u.role==='admin')))return [404,{error:'No such account you manage'}];
  if(typeof b.mobile!=='string')return [400,{error:'Enter a mobile number or leave it blank to remove it'}];
  const mobile=normalizeMobile(b.mobile);
  if(mobile!==null&&mobile.startsWith('+91')&&!/^\+91\d{10}$/.test(mobile))return [400,{error:'Enter 10 digits after India country code +91'}];
  if(mobile===null)return [400,{error:'Enter a 10-digit Indian mobile or an international number starting with +'}];
  if(mobile&&Object.values(db.users).some(v=>v.id!==u.id&&!v.deletedAt&&v.mobile===mobile))return [409,{error:'This mobile number cannot be assigned'}];
  const before=u.mobile;
  if(mobile)u.mobile=mobile;else delete u.mobile;
  if(await flush())return [200,{user:pub(u)}];
  if((u.mobile||'')===mobile){if(before)u.mobile=before;else delete u.mobile;}
  return [503,{error:'Storage unavailable; mobile update not confirmed'}];
});
async function distribute(me, target, amount, isAllocation, requestId) {
  if (DB_URL && !pg) return [503,{error:'Primary storage unavailable'}];
  const superFunding=me.role==='super';
  if (!Number.isSafeInteger(amount) || amount<=0 || (!superFunding&&amount>ADMIN_GRANT_MAX)) return [400,{error:'Enter a positive whole number of demo points within the supported range'}];
  if (typeof requestId !== 'string' || !/^[a-zA-Z0-9-]{8,64}$/.test(requestId)) return [400,{error:'Missing or invalid allocation request ID'}];
  const kind=isAllocation ? 'allocation' : 'grant';
  db.pointGrants ??= [];
  const prior=db.pointGrants.find(x=>x.grantedBy===me.id && x.requestId===requestId);
  const result=()=>[200,{user:pub(target),...fundingStatus(me),...(isAllocation ? {allocatedBudget:budget(target)} : {})}];
  if (prior) {
    if(prior.playerId!==target.id || prior.amount!==amount || prior.kind!==kind) return [409,{error:'This request ID already has a different allocation'}];
    return await flush() ? result() : [503,{error:'Storage unavailable. Refresh before retrying.'}];
  }
  if (!superFunding && amount > budget(me)) return [400,{error:'Not enough remaining demo points'}];
  const credited = isAllocation ? budget(target) + amount : target.pts + amount;
  if (!Number.isSafeInteger(Math.ceil(credited))) return [400,{error:'Balance is too high'}];
  if (!superFunding) me.pointBudget = budget(me) - amount;
  if (isAllocation) target.pointBudget = credited; else target.pts = credited;
  const event={playerId:target.id,grantedBy:me.id,kind,amount,requestId,at:Date.now(),toBalanceAfter:credited,...(!superFunding?{fromBalanceAfter:budget(me)}:{}),...(superFunding?{funding:'super-unlimited'}:{}),
    ...(!isAllocation?{noticeId:crypto.randomUUID(),noticeFor:target.id,balanceAfter:credited}:{})};
  db.pointGrants.push(event);
  if(!await flush())return [503,{error:'Storage unavailable. Refresh before retrying.'}];
  pointNotices.add(event);
  return result();
}
R['POST /api/admin/allocate'] = admin((me,b) => {
  if (me.role !== 'super') return [403,{error:'Super Admin only'}];
  const u=account(b.id);
  if (u?.role !== 'admin' || u.blocked) return [404,{error:'Choose an active Admin ID'}];
  return distribute(me,u,b.amount,true,b.requestId);
});
R['POST /api/admin/grant-points'] = admin((me,b) => {
  const u=account(b.id);
  if (!ownPlayer(me,u) || u.blocked) return [404,{error:'Choose an active Player ID you manage'}];
  return distribute(me,u,b.amount,false,b.requestId);
});
R['POST /api/admin/reset-points'] = admin(async (me,b) => {
  const u=account(b.id);
  if (u?.deletedAt || (!ownPlayer(me,u) && !(me.role==='super' && u?.role==='admin'))) return [404,{error:'No such account you manage'}];
  if (typeof b.requestId!=='string' || !/^[a-zA-Z0-9-]{8,64}$/.test(b.requestId)) return [400,{error:'Invalid return request ID'}];
  db.pointGrants ??= [];
  const prev=db.pointGrants.find(x=>x.resetBy===me.id && x.requestId===b.requestId);
  const reply=(amount)=>[200,{amount,user:pub(u),balance:u.role==='admin'?budget(u):u.pts}];
  if(prev) {
    if(prev.grantedBy!==u.id || prev.expected!==b.expected || prev.amount!==(b.amount??b.expected)) return [409,{error:'This request ID was used for a different return'}];
    return await flush()?reply(prev.amount):[503,{error:'Storage unavailable; return not confirmed'}];
  }
  const balance=u.role==='admin'?budget(u):u.pts, amount=b.amount??b.expected;
  if (b.expected!==balance) return [409,{error:'The balance changed. Refresh before returning points'}];
  if (!Number.isSafeInteger(amount)||amount<=0||amount>balance) return [400,{error:'Enter whole points within the available balance'}];
  if (u.role==='user' && db.bets.some(x=>x.uid===u.id&&!x.st)) return [409,{error:'Pending bets must settle before returning points'}];
  const zeroedAt=u.role==='admin'?-1:db.pointGrants.findLastIndex(x=>x.kind==='return'&&x.grantedBy===u.id&&x.full);
  const recipientIds=new Set(db.pointGrants.slice(zeroedAt+1).filter(g=>g.playerId===u.id &&
     (u.role==='admin'?g.kind==='allocation':(!g.kind||g.kind==='grant'))).map(g=>g.grantedBy));
  if (recipientIds.size!==1) return [409,{error:'A single original funding account could not be verified. No points were moved.'}];
  const recipient=account([...recipientIds][0]);
  if(!isAdmin(recipient)||recipient.deletedAt||recipient.id===u.id||(recipient.role==='admin'&&!Number.isSafeInteger(budget(recipient)+amount))) return [409,{error:'Original funding reserve could not be verified'}];
  if(u.role==='admin')u.pointBudget=balance-amount;else u.pts=balance-amount;
  // A return to the issuer remains in the ledger; only finite Admin allocations get a balance credit.
  if(recipient.role==='admin')recipient.pointBudget=budget(recipient)+amount;
  const event={kind:'return',grantedBy:u.id,playerId:recipient.id,resetBy:me.id,expected:balance,full:amount===balance,amount,requestId:b.requestId,at:Date.now(),fromBalanceAfter:balance-amount,...(recipient.role==='admin'?{toBalanceAfter:budget(recipient)}:{}),
    ...(u.role==='user'?{noticeId:crypto.randomUUID(),noticeFor:u.id,balanceAfter:u.pts}:{})};
  db.pointGrants.push(event);
  if(!await flush())return [503,{error:'Storage unavailable; return not confirmed'}];
  pointNotices.add(event);
  return reply(amount);
});
R['POST /api/admin/delete-account'] = admin(async (me,b) => {
  const u=account(b.id);
  if(!ownPlayer(me,u)&&!(me.role==='super'&&u?.role==='admin'))return [404,{error:'No such account you manage'}];
  if(b.confirmation!==u.id)return [400,{error:'Enter the exact account ID to confirm deletion'}];
  if(u.deletedAt)return [200,{deleted:true}];
  if(u.pts!==0||(u.role==='admin'&&budget(u)!==0)||db.bets.some(row=>row.uid===u.id&&!row.st))
    return [409,{error:'Settle open records and return this account’s points before deleting it'}];
  if(u.role==='admin'&&Object.values(db.users).some(child=>child.by===u.id&&!child.deletedAt))
    return [409,{error:'This Admin still manages active player accounts'}];
  const removed={id:u.id,role:u.role,by:u.by,created:u.created,deletedAt:Date.now(),deletedBy:me.id,blocked:true,pts:0,won:0,lost:0,n:0};
  // Keep the immutable ID and ownership only, so retained history cannot attach to a new login.
  const rooms=db.chats?JSON.stringify(db.chats):null;
  db.users[u.id]=removed;dropRooms(db,u.id);
  if(await flush())return [200,{deleted:true}];
  if(rooms)db.chats=JSON.parse(rooms);
  if(db.users[u.id]===removed)db.users[u.id]=u;
  return [503,{error:'Storage unavailable; account deletion not confirmed'}];
});
R['POST /api/admin/reset'] = admin(async(me,b)=>{
  const u=account(b.id);
  if(u?.deletedAt||(!ownPlayer(me,u)&&!(me.role==='super'&&u?.role==='admin')))return [404,{error:'No such ID'}];
  const keys=['salt','hash','pwAt','pwVersion','needsPasswordChange'];
  const before=Object.fromEntries(keys.filter(k=>Object.hasOwn(u,k)).map(k=>[k,u[k]]));
  const pw=randPw();replacePassword(u,pw,true);
  const resetVersion=u.pwVersion;
  if(!await flush()){
    if(db.users[u.id]===u&&u.pwVersion===resetVersion)for(const key of keys){
      if(Object.hasOwn(before,key))u[key]=before[key];else delete u[key];
    }
    return [503,{error:'Storage unavailable; password reset not confirmed'}];
  }
  if(db.users[u.id]!==u||u.pwVersion!==resetVersion||u.deletedAt)return [409,{error:'This reset was superseded by a newer account change'}];
  return [200,{password:pw,user:{id:u.id,name:u.name||u.id,mobile:u.mobile||null,needsPasswordChange:true}}];
});
R['POST /api/admin/block'] = admin((me,b) => {
  const u=account(b.id);
  if (u?.deletedAt || (!ownPlayer(me,u) && !(me.role === 'super' && u?.role === 'admin'))) return [404,{error:'No such ID'}];
  u.blocked=!!b.blocked; save(); return [200,{user:pub(u)}];
});
R['GET /api/admin/bets'] = admin((me, b) => {
  const mid = typeof b.mid === 'string' ? b.mid.trim() : '';
  if (mid.length > 180) return [400, { error: 'Invalid Match ID' }];
  const uid = String(b.uid || '').trim().toLowerCase();
  if (uid && !okId(uid)) return [400, { error: 'Invalid Player ID' }];
  if (me.role !== 'super' && !mid && !uid) return [403, { error: 'Select a match or a player you manage first' }];
  if (uid && me.role !== 'super' && !ownPlayer(me, db.users[uid])) return [404, { error: 'Player not found' }];
  const visible = x => (!mid || x.mid === mid) && (!uid || x.uid === uid)
    && (me.role === 'super' || ownPlayer(me, db.users[x.uid]));
  const summary=mid?summarizeMatchPlacements(mid,visible):null;
  const fancyDeclare=mid&&me.role==='super'?fancyDeclareList(mid):undefined;
  if(mid&&b.summaryOnly==='1')return [200,{bets:[],nextBefore:null,summary,fancyDeclare}];
  const limit = Math.min(100, Math.max(1, Math.trunc(Number(b.limit)) || 50));
  let found;
  if (mid) {
    // Use actual placement time; keep reverse insertion order for ties or missing timestamps.
    const placedAt = x => Number.isFinite(x.at) ? x.at : -Infinity;
    const sorted = db.bets.filter(visible).reverse().sort((a, b) => placedAt(b) - placedAt(a));
    const start = b.before ? sorted.findIndex(x => x.id === b.before) + 1 : 0;
    if (b.before && !start) return [400, { error: 'History changed; refresh to start again' }];
    found = sorted.slice(start, start + limit + 1);
  } else {
    const index = b.before ? db.bets.findIndex(x => x.id === b.before && visible(x)) : db.bets.length;
    if (index < 0) return [400, { error: 'History changed; refresh to start again' }];
    found = [];
    for (let i = index - 1; i >= 0 && found.length <= limit; i--) {
      const x = db.bets[i];
      if (visible(x)) found.push(x);
    }
  }
  const bets = found.slice(0, limit).map(({id,uid,mid,match,mkName,runner,kind,type,rate,line,stake,risk,at,st,voidReason,voidCause}) => ({id,uid,mid,match,mkName,runner,kind,type,rate,line,stake,risk,at,st,...(voidReason?{voidReason,voidCause}:{})}));
  return [200, { bets, nextBefore: found.length > limit ? bets.at(-1).id : null, ...(summary?{summary}:{}) }];
});

/* ---------- http ---------- */
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
const hits = new Map();
const limited = (k, n, ms) => { const now = Date.now(), a = (hits.get(k) || []).filter(t => now - t < ms); a.push(now); hits.set(k, a); return a.length > n; };
await load();
// For the first minutes after a start the previous server may still be answering (deploy overlap).
// Pick up anything it saves, such as a new account, so logins never miss it.
{ const REFRESH_FOR=Number(process.env.SENA_STORE_SYNC_MS)||15*60_000, started=Date.now();
  const t=setInterval(()=>{ if(Date.now()-started>REFRESH_FOR)return clearInterval(t); refreshFromStore({force:true}); },5000); t.unref(); }
rebuildNotices();
async function pruneHistory(){
  if(storageFailed||ownerResetInFlight)return;
  const retained=retainedPlacements(db.bets);
  if(retained.length===db.bets.length)return;
  db.bets=retained;
  await flush();
}
await pruneHistory();
setInterval(pruneHistory,60_000).unref();
http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x'), key = req.method + ' ' + u.pathname, ip = req.headers['x-forwarded-for']?.split(',')[0] || req.socket.remoteAddress;
  const send = (code, obj) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(obj)); };
  if (webRelease.serve(req,res,u.pathname)) return;
  if (key === 'GET /api/web-version') return send(200, { revision: webRelease.revision });
  if (ownerResetInFlight && u.pathname.startsWith('/api/') && key !== 'POST /api/owner-setup') return send(503, { error: 'Owner setup in progress; retry shortly' });
  if (storageFailed && req.method === 'POST' && u.pathname.startsWith('/api/') && !['/api/owner-setup','/api/login','/api/session/activity'].includes(u.pathname)) return send(503,{error:'Primary storage unavailable; changes are disabled'});
  if (u.pathname === '/api/whatsapp/webhook') return send(410, {error:'WhatsApp login approval has been removed.'});
  if (R[key]) {
    if (/login|setup/.test(key) && req.method === 'POST' && limited('l' + ip, 20, 6e5)) return send(429, { error: 'Too many tries, wait 10 minutes' });
    let body = Object.fromEntries(u.searchParams);
    if (req.method === 'POST') { let s = ''; for await (const c of req) { s += c; if (s.length > 1e5) return send(413, { error: 'Too big' }); } try { body = { ...body, ...JSON.parse(s || '{}') }; } catch { return send(400, { error: 'Bad JSON' }); } }
    try { const [c, o] = await R[key](req, body, res); if(!res.destroyed)return send(c, o); } catch (e) { console.error(e); return send(500, { error: 'Server error' }); }
  }
  if (u.pathname.startsWith('/api/')) return send(404, { error: 'Not found' });
  if (u.pathname === '/health') return send(200, { ok: true, demoBuilds: demoOdds.builds(), source: feed.source, matches: matches.size, freeSportsTv: watchGuide.free.list.map(c=>c.name), freeSportsTvChecked: watchGuide.free.checked, marketOddsEnabled: marketOddsTab.configured, sportbex: !!(db.sportbex&&sportbexBase(db.sportbex.base)) });
  let f = path.normalize(path.join(DIR, 'public', u.pathname === '/' ? 'index.html' : u.pathname));
  if (!f.startsWith(path.join(DIR, 'public'))) { res.writeHead(403); return res.end(); }
  fs.readFile(f, (e, d) => { if (e) return webRelease.shell(req,res);
    res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': /\.(png|webp)$/.test(f) ? 'max-age=86400' : 'no-cache' }); res.end(d); });
}).listen(PORT, () => { console.log('Sena Bhai on :' + PORT); loop(); setInterval(loop, FEED_POLL_MS); });
