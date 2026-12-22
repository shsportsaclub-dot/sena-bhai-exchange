import { accountMessage,whatsAppNumber,whatsAppWelcome } from './account-welcome.mjs';
import { teamLogoSource, originalTeamDP } from './approved-team-logos.mjs';
// Sena Bhai · Free Points Exchange (browser). Points only — no money, no buying, no transfers.
import { ov, pointPlacementCheck, pointsQuote, cashoutValue } from './rates.mjs';
import { createGuestSlots, GUEST_SYMBOLS, SPIN_POINTS, MATCH_POINTS } from './guest-slots.mjs';
import { createBlackjack, DEAL_POINTS } from './blackjack-demo.mjs';
import { nextWebUrl, validWebRevision } from './web-update.mjs';
import {scoreMetrics,selectCompactPrices,formatCompactPrice} from './compact-score.mjs';
import {pointReceipt, matchPointScenarios, matchOutcomePreview} from './points-receipt.mjs';
import { createChat, createChatAlert } from './chat.mjs';
const $ = s => document.querySelector(s), fmt = n => Math.round(n || 0).toLocaleString('en-IN');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pendingGrants = new Map();
function dismissSportDrawer(event){const drawer=$('#sport-drawer');if(drawer?.open&&!drawer.contains(event.target))drawer.open=false;}
document.addEventListener?.('pointerdown',dismissSportDrawer,true);
document.addEventListener?.('click',dismissSportDrawer,true);
window.addEventListener?.('blur',()=>setTimeout(()=>{if(document.activeElement?.tagName==='IFRAME')dismissSportDrawer({target:document.activeElement});},0));
function setMatchTheme(value){
  const day=value==='day', theme=day?'day':'night';
  document.documentElement?.setAttribute('data-match-theme',theme);
  document.body?.setAttribute('data-match-theme',theme);
  ls.set('match_theme',theme);
  const button=$('#mc-theme');
  if(button){button.textContent=day?'☀':'🌙';button.setAttribute?.('aria-label',day?'Switch to Night mode':'Switch to Day mode');}
}
function toggleMatchTheme(){setMatchTheme(ls.get('match_theme')==='day'?'night':'day');}
const ls = { get(k) { try { return localStorage.getItem('sb_' + k) } catch { return null } }, set(k, v) { try { v == null ? localStorage.removeItem('sb_' + k) : localStorage.setItem('sb_' + k, v) } catch { } } };
let ledger = {entries:[],accounts:[]}, ledgerSeq = 0;
let TOKEN = ls.get('tok'), ME = null, SET = {}, HELPLINE = null, LIST = [], SOURCE = '', CUR = null, MINE = [], USED = 0, slip = null, lastPx = {}, activeBallBanner = null;
let GUEST = false;
const isClosed = m=>!!(m?.ended||m?.marketClosed);
const isResult = m=>!!(m?.ended||m?.resultKnown);
const isInPlay = m=>!!(m?.started&&!m.demo&&!isClosed(m));
const homeFilter = ()=>st.filter ?? (SOURCE==='live'&&!LIST.some(isInPlay)?'upcoming':'inplay');
const management = () => !GUEST && (ME?.role === 'super' || ME?.role === 'admin');
let accountsError = '', accountsRequest = 0;
let review = { match: null, bets: [], nextBefore: null, busy: false, error: '' }, reviewSeq = 0;
let reviewFeed = null;
let oddsRequest = 0, ODDS = {busy:false,data:null,error:false,retryReady:false};
const st = { tab: 'home', filter: null, mid: null, tv: false };
let pendingWrites = 0;
const ODDS_CHANGED_NOTICE='Odds changed. No bet placed. Select the new odds and place again.';
let oddsChangeNoticeId=null;
let matchOddsRefresh=null;
async function api(p, body, autoLogout = true) {
  const requestToken = TOKEN;
  if(body) pendingWrites++;
  try {
    const r = await fetch(p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(TOKEN ? { authorization: 'Bearer ' + TOKEN } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({ error: 'Network error' }));
    if (requestToken && !TOKEN) throw new Error('Session ended');
    if (r.status === 401 && autoLogout && requestToken && requestToken === TOKEN && p !== '/api/login') logout('Session expired. Please log in again.');
    if (!r.ok) throw Object.assign(new Error(j.error || 'Error'),{status:r.status,code:j.code});
    return j;
  } finally { if(body) pendingWrites--; }
}
function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(e._t); e._t = setTimeout(() => e.classList.remove('on'), 2600); }
const CHAT_ALERT=createChatAlert();
for(const event of ['pointerdown','keydown'])document.addEventListener?.(event,CHAT_ALERT.unlock,{passive:true,capture:true});
const CHAT = createChat({ api, esc, toast, me: () => (GUEST ? null : ME), active: () => st.tab === 'chat' && !!ME && !GUEST,
  onUnread: (count,previous) => { if (ME && !GUEST) {nav();if(management())CHAT_ALERT.notify(count,previous);} }
});
function syncTopOffset(){const h=document.getElementById('hdr');if(h)document.documentElement.style.setProperty('--sn-top',h.getBoundingClientRect().height+'px');}
if(typeof addEventListener==='function'){addEventListener('resize',syncTopOffset);addEventListener('load',syncTopOffset);}
if(typeof queueMicrotask==='function')queueMicrotask(()=>{try{syncTopOffset();}catch{}});
window.S = { chat: CHAT.actions, go, open, openSport, sideOpenMatch, sideToggle, toggleMatchTheme, pageFixtures, closeProfile, profileGo, openHomeQuote, claimTv, tvFullView, showVirtual: () => { st.virtual = true; render(); }, wtHow: open => { st.wtHow = !!open; }, slipOpen, slipClose, place, setStake, addStake, logout, exitGuest, arcadeAction, sport, filterSports, reviewMatch, reviewBack, loadReview, filterReview, jumpReview, loadOdds, setMatchSuspension, setVisibility, refreshMatchOdds, adm: {} };

/* ---------- idle session ---------- */
const SESSION_PACE_MS = 5000;
let idleEnd = 0, idleTimer, touchTimer, lastTouchSent = 0, touching = false, sessionEpoch = 0;
function setIdleClock(result) {
  if (result && result.expiresAt === null) { idleEnd = 0; clearTimeout(idleTimer); return; } // Admin / Super Admin: signed in until Logout
  if (!Number.isFinite(result?.expiresAt) || !Number.isFinite(result?.serverNow)) return;
  const end = Date.now() + Math.max(0, result.expiresAt - result.serverNow);
  idleEnd = Math.max(idleEnd, end);
  clearTimeout(idleTimer); idleTimer = setTimeout(checkIdle, Math.max(0, idleEnd - Date.now()));
}
function checkIdle() {
  if (TOKEN && idleEnd && Date.now() >= idleEnd) {
    logout('Signed out after 1 hour of inactivity.'); return true;
  }
  return false;
}
async function renewOnActivity() {
  touchTimer = null;
  if (!TOKEN || !ME || checkIdle() || document.hidden || touching) return;
  const epoch = sessionEpoch, old = TOKEN;
  touching = true; lastTouchSent = Date.now();
  try {
    const j = await api('/api/session/activity', {});
    if (epoch !== sessionEpoch || TOKEN !== old) return;
    TOKEN = j.token; ls.set('tok', TOKEN); setIdleClock(j);
  } catch { /* Existing deadline remains in effect when offline. */ }
  finally { if (epoch === sessionEpoch) touching = false; }
}
function recordInteraction(event) {
  if (!event.isTrusted || document.hidden || !TOKEN || !ME || checkIdle()) return;
  if (!touchTimer && !touching) touchTimer = setTimeout(renewOnActivity, Math.max(0, lastTouchSent + SESSION_PACE_MS - Date.now()));
}
for (const event of ['pointerdown', 'keydown', 'wheel']) document.addEventListener(event, recordInteraction, { passive: true, capture: true });
document.addEventListener('visibilitychange', checkIdle);
window.addEventListener('pageshow', checkIdle);

/* ---------- login / first admin ---------- */
let installPrompt=null, installComplete=false;
const standaloneApp=()=>installComplete||window.matchMedia?.('(display-mode: standalone)')?.matches===true||globalThis.navigator?.standalone===true;
function currentInstallPlatform(){
  const n=globalThis.navigator;
  const value=String(n?.userAgentData?.platform||'')+' '+String(n?.userAgent||'');
  if(/iPhone|iPad|iPod/i.test(value)||(/Mac/i.test(value)&&(n?.maxTouchPoints||0)>1))return 'iphone';
  if(/Android/i.test(value))return 'android';
  if(/Windows/i.test(value))return 'windows';
  if(/Mac/i.test(value))return 'mac';
  return '';
}
function installInstructions(current,requested){
  const chosen=requested==='apple'?(current==='mac'?'mac':'iphone'):(requested||current);
  if(chosen==='iphone')return 'Share → Add to Home Screen.';
  if(chosen==='mac')return 'File → Add to Dock (if available).';
  if(chosen==='android')return 'Browser → Install app (not Create shortcut).';
  if(chosen==='windows')return 'Browser menu → Install this site as an app (if available).';
  return 'From your browser menu, choose Install or Add to Home Screen.';
}
function updateInstallLogo(){
  const button=$('#header-install-logo');
  if(!button||!standaloneApp())return;
  button.disabled=true;
  button.setAttribute?.('aria-label','Seena Bhai');
}
S.closeInstallHelp=()=>{
  const hint=$('#header-install-help');if(hint)hint.hidden=true;
  for(const tip of document.querySelectorAll?.('.web-install-help')||[])tip.hidden=true;
  $('#header-install-logo')?.setAttribute?.('aria-expanded','false');
};
function revealInstallHelp(button,current,requested){
  const message=installInstructions(current,requested);
  if(button.id==='header-install-logo'){
    const hint=$('#header-install-help'),text=$('#header-install-instructions');
    if(hint&&text){text.textContent=message;hint.hidden=false;button.setAttribute('aria-expanded','true');}
  }else{
    const hint=button.closest('.web-app-install')?.querySelector('.web-install-help');
    if(hint){hint.querySelector('[role=status]').textContent=message;hint.hidden=false;}
  }
}
updateInstallLogo();
window.addEventListener?.('beforeinstallprompt',event=>{event.preventDefault();installPrompt=event;S.closeInstallHelp();});
window.addEventListener?.('appinstalled',()=>{
  installComplete=true;installPrompt=null;S.closeInstallHelp();updateInstallLogo();
  for(const panel of document.querySelectorAll?.('.web-app-install')||[])panel.hidden=true;
});
if(globalThis.navigator?.serviceWorker)navigator.serviceWorker.register('/sena-web-sw.js',{scope:'/'}).catch(()=>{});
function webAppInstall(){
  const device=currentInstallPlatform();
  const availablePlatform=device==='iphone'||device==='mac'?'apple':device;
  const platformAvailability=platform=>availablePlatform!==platform?' disabled':'';
  return standaloneApp()?'':`<section class="web-app-install form" aria-label="Install web app">
    <button type="button" class="btn ghost" onclick="S.installWebApp(this)"><img src="/sena-icon-192.png?art=seena-launcher-v2" alt="" width="28" height="28"> Install Sena Bhai</button>
    <div class="web-platforms" aria-label="Install by device">
      <button type="button" class="mini-btn" onclick="S.installWebApp(this,'android')"${platformAvailability('android')} aria-label="Install on Android"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 16a8 8 0 0116 0v2H4zM7 9l-2-3m12 3 2-3M9 13h.01m5.99 0h.01" stroke-linecap="round"/></svg> Android</button>
      <button type="button" class="mini-btn" onclick="S.installWebApp(this,'apple')"${platformAvailability('apple')} aria-label="Install on Apple"><svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M16 2c.2 2-1.4 3.8-3.4 3.8C12.7 4 14 2.5 16 2ZM12.2 7.2c1.4 0 2.1-.8 3.7-.8 1.4 0 2.7.7 3.5 1.8-3.1 1.8-2.8 5.5.3 6.8-.6 2-2.3 5.4-4.1 5.4-1.1 0-2-.6-3.2-.6s-2.2.7-3.3.7C7 20.5 4.3 16 4.3 12.4c0-3.5 1.9-5.8 4.5-5.8 1.5 0 2.4.6 3.4.6Z"/></svg> Apple</button>
      <button type="button" class="mini-btn" onclick="S.installWebApp(this,'windows')"${platformAvailability('windows')} aria-label="Install on Windows"><svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 3h8v8H3zm10 0h8v8h-8zM3 13h8v8H3zm10 0h8v8h-8z"/></svg> Windows</button>
    </div>
    <div class="web-install-help" hidden>
      <p role="status"></p><button type="button" class="mini-btn" aria-label="Dismiss install tip" onclick="S.closeInstallHelp()">×</button>
    </div>
  </section>`;
}
S.installWebApp=async (button,requested='')=>{
  if(standaloneApp())return;
  const platform=currentInstallPlatform();
  const family=platform==='iphone'||platform==='mac'?'apple':platform;
  if(requested&&requested!==family){revealInstallHelp(button,platform,requested);return;}
  const event=installPrompt;
  if(!event){revealInstallHelp(button,platform,requested);return;}
  S.closeInstallHelp();
  installPrompt=null;button.disabled=true;
  try{
    await event.prompt();
    const choice=await event.userChoice;
    if(choice?.outcome==='accepted'){
      installComplete=true;updateInstallLogo();
      for(const panel of document.querySelectorAll?.('.web-app-install')||[])panel.hidden=true;
    }
  }catch{revealInstallHelp(button,platform,requested);}
  finally{button.disabled=button.id==='header-install-logo'&&standaloneApp();}
};
const eyeIcon='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="3"/><path class="eye-slash" d="M3 3l18 18"/></svg>';
function passwordInput(id,attrs){
  return `<span class="password-field"><input id="${id}" type="password" ${attrs}><button type="button" class="password-eye" aria-label="Show password" aria-controls="${id}" aria-pressed="false" onclick="S.togglePassword('${id}',this)">${eyeIcon}</button></span>`;
}
S.togglePassword=(id,button)=>{
  const field=document.getElementById?.(id)||$('#'+id);
  if(!field)return;
  const show=field.type==='password';
  field.type=show?'text':'password';
  button.setAttribute('aria-label',show?'Hide password':'Show password');
  button.setAttribute('aria-pressed',String(show));
};
function ownerSetup(ticket) {
  $('#sport-drawer').open = false; $('#sport-drawer').hidden = $('#mc-theme').hidden = $('#wal').hidden = $('#sports').hidden = $('#tabs').hidden = true;
  $('#view').innerHTML = `<form class="login" id="owner-setup"><img src="logo.png?art=seena-exchange-v3" alt=""><h2>Set up Super Admin</h2>
    <p>New login ID: <b>superadmin</b></p>
    <p>This resets Sena Bhai Exchange’s old accounts, points, history and saved settings. It does not reset Scoring Heroes.</p>
    <label for="new-owner-password">New password</label>${passwordInput('new-owner-password','autocomplete="new-password" minlength="10" maxlength="128" required placeholder="10+ characters, capital letter, number"')}
    <label for="confirm-owner-password">Confirm password</label>${passwordInput('confirm-owner-password','autocomplete="new-password" required')}
    <div id="owner-setup-status" class="err" role="status">Checking private setup link…</div>
    <button id="owner-submit" class="btn" type="submit" disabled>Reset &amp; Create Super Admin</button>
    <a href="/">Back to Login</a></form>`;
  const status = $('#owner-setup-status'), button = $('#owner-submit');
  api('/api/owner-setup', {ticket, check:true}, false).then(() => {
    status.textContent = ''; button.disabled = false;
  }).catch(e => { status.textContent = e.message; });
  $('#owner-setup').onsubmit = async e => {
    e.preventDefault();
    if (button.disabled) return;
    const password = $('#new-owner-password').value;
    if (password !== $('#confirm-owner-password').value) { status.textContent = 'Passwords do not match'; return; }
    button.disabled = true;
    try {
      await api('/api/owner-setup', {ticket, password}, false);
      TOKEN = null; ME = null; ls.set('tok', null);
      boot('Reset complete. Log in as superadmin with your new password.');
    } catch (e) { status.textContent = e.message; button.disabled = false; }
  };
}
async function boot(notice = '') {
  if (TOKEN) {
    try { const j = await api('/api/me', undefined, false); ME = j.me; SET = j.settings; HELPLINE=safeHelpline(j.helplineUrl); setIdleClock(j); return start(); }
    catch(error) {
      if(error.status!==401){
        $('#view').innerHTML='<div class="login"><h2>Reconnecting</h2><p>Your sign-in is saved. Try again when the connection returns.</p><button type="button" class="btn" id="retry-session">Try again</button></div>';
        $('#retry-session').onclick=()=>boot();
        return;
      }
      TOKEN = null; ls.set('tok', null); notice = 'Please log in again.';
    }
  }
  let need = false; try { need = (await api('/api/setup')).needAdmin; } catch { }
  $('#view').innerHTML = `<div class="login"><img src="logo.png?art=seena-exchange-v3" alt=""><h2 style="justify-content:center">${need ? 'Create the main admin' : 'Login'}</h2>
  ${need ? '<input id="nm" placeholder="Your name" autocomplete="name">' : ''}<input id="uid" placeholder="User ID (name or email, no spaces)" autocapitalize="none" autocomplete="username">${passwordInput('pw','placeholder="Password" autocomplete="'+(need?'new-password':'current-password')+'"')}
  ${need?'':`<div id="player-sign-in-pin" hidden><label for="sign-in-code-entry">Enter the code shown below</label><div class="screen-code-row"><output id="sign-in-code-display" aria-live="polite" hidden></output><button type="button" class="mini-btn" id="sign-in-code-refresh">Generate PIN</button></div>
  <input id="sign-in-code-entry" inputmode="numeric" maxlength="6" autocomplete="off" disabled aria-describedby="screen-code-note"><p id="screen-code-note" class="sub">Generate the on-screen PIN. Not an SMS code.</p></div>`}
  <div class="err" id="err" role="status">${esc(notice)}</div><button class="btn" id="go">${need ? 'Create admin' : 'Login'}</button>
  <button type="button" class="btn ghost" id="guest" style="margin-top:8px">Continue as a Demo User</button>
  <p class="sub" style="margin-top:12px">Free points game for friends. No money.<br>${need ? 'This first account becomes the main admin.' : 'Ask your admin for an ID and password.'}</p>${webAppInstall()}</div>`;
  let needsPin=false,pinTicket='',busy=false,edited=0;
  const clearPin=(hide=false)=>{
    pinTicket='';
    $('#sign-in-code-display').hidden=true;$('#sign-in-code-display').textContent='';
    $('#sign-in-code-entry').disabled=true;$('#sign-in-code-entry').value='';
    if(hide){needsPin=false;$('#player-sign-in-pin').hidden=true;}
  };
  const credentials=()=>({id:$('#uid').value,password:$('#pw').value});
  const submit=async (generate=false)=>{
    if(busy||(!need&&generate&&!needsPin))return;
    if(!need&&needsPin&&!generate&&(!pinTicket||!/^\d{6}$/.test($('#sign-in-code-entry').value.trim()))){
      $('#err').textContent=pinTicket?'Enter the PIN shown on this screen.':'Tap Generate PIN to get your code.';
      $(pinTicket?'#sign-in-code-entry':'#sign-in-code-refresh').focus();return;
    }
    const epoch=edited;
    busy=true;$('#go').disabled=$('#guest').disabled=true;
    if(!need)$('#sign-in-code-refresh').disabled=true;
    $('#err').textContent='';
    try{
      const body=credentials();
      const j=need?await api('/api/setup',{...body,name:$('#nm').value}):
        await api('/api/login',{...body,flow:'browser',...(generate?{generatePin:true}:pinTicket?{pinTicket,pin:$('#sign-in-code-entry').value.trim()}:{})});
      if(epoch!==edited)return;
      if(j.needsPin&&!j.token&&!need){
        needsPin=true;$('#player-sign-in-pin').hidden=false;
        if(generate&&j.pinTicket&&/^\d{6}$/.test(j.pin)){
          pinTicket=j.pinTicket;
          $('#sign-in-code-display').textContent=j.pin;$('#sign-in-code-display').hidden=false;
          $('#sign-in-code-entry').disabled=false;$('#sign-in-code-entry').value='';$('#sign-in-code-entry').focus();
        }else $('#sign-in-code-refresh').focus();
        return;
      }
      if(!j.token)throw new Error('Sign in could not be completed.');
      TOKEN=j.token;
      const m=await api('/api/me',undefined,false);
      if(epoch!==edited){TOKEN=null;return;}
      ls.set('tok',TOKEN);ME=m.me;SET=m.settings;HELPLINE=safeHelpline(m.helplineUrl);setIdleClock(m);start();
    }catch(e){
      TOKEN=null;ME=null;ls.set('tok',null);
      if(epoch!==edited)return;
      $('#err').textContent=e.message;
      if(!need&&e.code!=='PIN_WRONG')clearPin(e.code!=='PIN_REGENERATE');
    }finally{
      busy=false;
      $('#go')?.removeAttribute?.('disabled');$('#guest')?.removeAttribute?.('disabled');$('#sign-in-code-refresh')?.removeAttribute?.('disabled');
    }
  };
  $('#go').onclick=()=>submit();
  $('#guest').onclick=()=>showGuest();
  $('#pw').onkeydown=e=>{if(e.key==='Enter')$('#go').click();};
  if(!need){
    $('#sign-in-code-refresh').onclick=()=>submit(true);
    $('#sign-in-code-entry').onkeydown=e=>{if(e.key==='Enter')$('#go').click();};
    $('#uid').oninput=$('#pw').oninput=()=>{edited++;clearPin(true);$('#err').textContent='';};
  }

}
function showGuest() {
  if (TOKEN || ME) return;
  GUEST = true;
  st.tab = 'home'; st.filter = null; st.mid = null; CUR = null; MINE = []; LIST = []; SOURCE = '';
  $('#wal').open = false;
  $('#sport-drawer').hidden = $('#mc-theme').hidden = $('#wal').hidden = $('#sports').hidden = $('#tabs').hidden = false;
  $('#account-signout').textContent = 'Back to Login';
  $('#account-signout').onclick = exitGuest;
  render();
  void loadList();
}
function exitGuest() {
  if (!GUEST) return;
  GUEST = false; st.tab = 'home'; st.mid = null; CUR = null;
  $('#wal').open = false;
  $('#sport-drawer').open = false; $('#sport-drawer').hidden = $('#mc-theme').hidden = $('#wal').hidden = $('#sports').hidden = $('#tabs').hidden = true;
  $('#side').innerHTML = '';
  if (new URLSearchParams(location.search).get('demo') === '1') { location.assign(location.pathname); return; }
  boot();
}
function logout(notice = '') { paintTechTicker([]); HELPLINE=null; CHAT.stop(); BOTCFG = null; stopPointNotices(); $('#wal').open = false; resetArcade(); sessionEpoch++; clearTimeout(idleTimer); clearTimeout(touchTimer); idleEnd = lastTouchSent = 0; touchTimer = null; touching = false; PW_LATER = false; pendingGrants.clear(); ledger={entries:[],accounts:[]};ledgerSeq++; NEWCRED = null; BETS = []; BETS_PAGE={}; betsRequest++; BOARD = []; MINE = []; CUR = null; st.tab = 'home'; st.mid = null; slipClose(); historyRequest++; HISTORY = { uid: '', bets: [], next: null, loaded: false, busy: false, error: '' }; ADM = null; accountsError = ''; review = { match: null, bets: [] }; reviewFeed = null; reviewSeq++; TOKEN = null; ME = null; ls.set('tok', null); $('#sport-drawer').open = false; $('#sport-drawer').hidden = $('#mc-theme').hidden = $('#wal').hidden = $('#sports').hidden = $('#tabs').hidden = true; $('#side').innerHTML = ''; boot(notice); }
function start() {
  if($('#profile-photo-status'))$('#profile-photo-status').textContent='';
  $('#account-signout').textContent = 'Logout';
  $('#account-signout').onclick = () => logout();
  $('#manage-accounts').onclick = () => {
    if (ME?.role !== 'super' && ME?.role !== 'admin') return;
    $('#wal').open = false;
    go('admin');
    document.getElementById('user-accounts')?.scrollIntoView();
  };
  $('#mc-theme').hidden = $('#wal').hidden = false;
  $('#tabs').hidden=!!ME.helplineLocked;
  $('#sport-drawer').hidden = $('#sports').hidden = management();
  if (management()) {
    go('admin');
    if (ME.role === 'super') void loadList(); // Used by the existing Live TV match selector.
  } else {go('home');startPointNotices();}
  CHAT.start();
}

/* ---------- data ---------- */
async function loadList() {
  try {
    const j = await api('/api/matches');
    LIST = Array.isArray(j.matches) ? j.matches.filter(m => !m.demo) : [];
    if(Array.isArray(j.technicalAlerts))paintTechTicker(j.technicalAlerts);
    SOURCE = j.source || 'live';
  } catch { if (SOURCE && SOURCE !== 'unavailable' && !(st.tab === 'review' && !review.match)) return; SOURCE = 'unavailable'; }
  if (st.tab === 'home' || st.tab==='odds' || (st.tab === 'review' && !review.match)) render();
  try{const again=typeof sessionStorage!=='undefined'&&sessionStorage.getItem('sb_reopen');if(again&&ME?.role==='user'&&st.tab==='home'){sessionStorage.removeItem('sb_reopen');if(LIST.some(m=>m.id===again))open(again);}}catch{}
  const picker = ME?.role === 'super' && document.getElementById?.('tv-match');
  if (picker) {
    const chosen = picker.value;
    picker.innerHTML = tvMatchOptions();
    if (LIST.some(m => !m.demo && m.id === chosen)) picker.value = chosen;
  }
}
let matchViewEpoch = 0, matchRequest = 0, appliedMatchRequest = 0;
async function loadMatch() {
  const mid = st.mid, epoch = matchViewEpoch;
  if (st.tab !== 'match' || !mid) return;
  const request = ++matchRequest;
  try {
    const j = await api('/api/match?id=' + encodeURIComponent(mid));
    if (st.tab !== 'match' || st.mid !== mid || epoch !== matchViewEpoch || j.match?.id !== mid || request < appliedMatchRequest) return;
    appliedMatchRequest = request;
    const prev = CUR; CUR = j.match; MINE = j.mine; USED = Number.isSafeInteger(j.used)?j.used:0;
    if(Array.isArray(j.technicalAlerts))paintTechTicker(j.technicalAlerts);
    const event=CUR.scoreEvent;
    if(isClosed(CUR)||CUR.scorePhase||!event) activeBallBanner=null;
    else if(prev&&event.id&&event.id!==prev.scoreEvent?.id){
      // Each new delivery: BALL RUNNING first, then the result (FOUR, SIX, OUT...), while Match Odds hold for the ball.
      const t0=Date.now(),banner={mid,event,runningUntil:t0+BALL_RUN_MS,expiresAt:t0+BALL_RUN_MS+BALL_RESULT_MS};activeBallBanner=banner;
      setTimeout(()=>{if(activeBallBanner===banner&&st.tab==='match'&&st.mid===mid)render();},BALL_RUN_MS);
      setTimeout(()=>{if(activeBallBanner===banner){activeBallBanner=null;if(st.tab==='match'&&st.mid===mid)render();}},BALL_RUN_MS+BALL_RESULT_MS);
    }
    if(st.tab==='match')render();
    if (isClosed(CUR)) {
      if (slip && !slip.submitting) { slipClose(); toast('Odds closed. No points placed.'); }
      const index=LIST.findIndex(m=>m.id===CUR.id);
      if(index>=0) LIST[index]={...LIST[index],ended:CUR.ended,marketClosed:true,resultKnown:CUR.resultKnown,status:CUR.status,mo:null};
    } else if (slip && CUR.susp && !slip.submitting) { slipClose(); toast('Market suspended, bet not placed'); }
    else if(slip&&!slip.submitting&&CUR.oddsSource==='exchange'&&slip.type==='odds'){
      const row=CUR.markets?.find(x=>x.key===slip.mk)?.run?.find(r=>r.n===slip.runner);
      const price=row?.[slip.kind==='back'?'b':'l']?.[0];
      if(Number.isFinite(price)&&price!==slip.rate)oddsChanged(mid);
    }
    if(slip)calc();
  } catch { }
}
async function loadMe() {
  if(checkIdle())return;
  const epoch=sessionEpoch;
  try{
    const j=await api('/api/me');
    if(epoch!==sessionEpoch||!ME)return;
    const previousLock=!!ME.helplineLocked;
    ME=j.me;SET=j.settings;HELPLINE=safeHelpline(j.helplineUrl);setIdleClock(j);wallet();
    if(ME.role==='admin'&&previousLock!==!!ME.helplineLocked){
      $('#tabs').hidden=!!ME.helplineLocked;ADM=null;NEWCRED=null;HISTORY={uid:'',bets:[],next:null,loaded:false,busy:false,error:''};
      go('admin');toast(ME.helplineLocked?'Admin panel paused. Submit a replacement WhatsApp number.':'Admin panel reactivated.');
    }
    if(ME.role==='user'&&ledger.id===ME.id&&ledger.summary){
      ledger.summary.balance=ME.pts;
      const field=$('#ledger-current-balance');if(field)field.textContent=showPoint(ME.pts)+' pts';
    }
  }catch{}
}
function profileInitials(name){const parts=String(name??'').trim().split(/[\s_-]+/u).filter(Boolean);const text=parts.length>1?parts[0]+' '+parts.at(-1):(parts[0]??'');const split=word=>Intl.Segmenter?Array.from(new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(word),x=>x.segment):Array.from(word);return (parts.length>1?text.split(' ').map(w=>split(w)[0]).join(''):split(text).slice(0,2).join('')).toLocaleUpperCase()||'?';}
function paintProfileAvatar(name,id){
  const image=$('#profile-avatar-image'), initials=$('#profile-initials'), remove=$('#profile-photo-remove');
  const value=id?ls.get('avatar:'+id):null;
  const photo=typeof value==='string'&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(value)&&value.length<=100000?value:null;
  initials.textContent=profileInitials(name);
  remove.hidden=!photo;
  initials.hidden=!!photo;
  image.hidden=!photo;
  if(photo){if(image.getAttribute?.('src')!==photo)image.setAttribute?.('src',photo);}
  else image.removeAttribute?.('src');
}
$('#profile-photo-pick')?.addEventListener?.('click',()=>{if(ME&&!GUEST)$('#profile-photo-input').click();});
$('#profile-photo-remove')?.addEventListener?.('click',()=>{
  if(!ME||GUEST)return;
  ls.set('avatar:'+ME.id,null);wallet();$('#profile-photo-status').textContent='Photo removed from this device.';
  $('#profile-photo-pick').focus();
});
$('#profile-photo-input')?.addEventListener?.('change',async event=>{
  const file=event.target.files?.[0], id=ME?.id, epoch=sessionEpoch;
  event.target.value='';
  if(!file||!id||GUEST)return;
  const status=$('#profile-photo-status');
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>5*1024*1024){status.textContent='Choose a JPG, PNG, or WebP up to 5 MB.';return;}
  let bitmap;
  try{
    bitmap=await createImageBitmap(file);
    if(ME?.id!==id||sessionEpoch!==epoch||GUEST)return;
    const size=Math.min(bitmap.width,bitmap.height),canvas=document.createElement('canvas');
    canvas.width=canvas.height=128;
    canvas.getContext('2d').drawImage(bitmap,(bitmap.width-size)/2,(bitmap.height-size)/2,size,size,0,0,128,128);
    const photo=canvas.toDataURL('image/jpeg',.85);
    ls.set('avatar:'+id,photo);
    if(ls.get('avatar:'+id)!==photo)throw new Error('Storage unavailable');
    wallet();status.textContent='Photo saved on this device.';
  }catch{if(ME?.id===id&&sessionEpoch===epoch)status.textContent='Could not save this photo. Try a different image.';}
  finally{bitmap?.close();}
});
function safeHelpline(url){return typeof url==='string'&&/^https:\/\/wa\.me\/[1-9]\d{7,14}\?text=[^\s]+$/.test(url)?url:null;}
function playerHelplineMarkup(){
  const url=ME?.role==='user'&&!GUEST?safeHelpline(HELPLINE):null;
  return url?`<div class="form"><a class="whatsapp-helpline" href="${esc(url)}" target="_blank" rel="noopener noreferrer">WhatsApp Helpline</a></div>`:'';
}
function wallet() {
  if (GUEST) {
    $('#pts').hidden=false;
    $('#wal > summary')?.setAttribute?.('aria-label','Profile and points');
    $('#pts').textContent = fmt(1000);
    paintProfileAvatar('Guest');
    $('#profile-details').hidden=true;
    $('#manage-accounts').hidden = true;
    return;
  }
  if (!ME) return;
  const adminMode=management(),owner=ME.role==='super';
  $('#pts').hidden=adminMode;
  $('#wal > summary')?.setAttribute?.('aria-label',adminMode?'Profile':'Profile and points');
  $('#pts').textContent = adminMode?'':fmt(ME.pts);
  paintProfileAvatar(ME.name||ME.id,ME.id);
  const net = Math.round((Number(ME.won) || 0) - (Number(ME.lost) || 0));
  $('#profile-details').hidden=false;
  $('#profile-player-links').hidden=adminMode;
  const help=$('#profile-helpline'),url=adminMode?null:safeHelpline(HELPLINE);
  if(help){help.hidden=!url;if(url)help.setAttribute?.('href',url);else help.removeAttribute?.('href');}
  $('#profile-name').textContent=ME.name||ME.id;
  $('#profile-id').textContent=ME.id||'';
  $('#profile-mobile').hidden=!ME.mobile;
  $('#profile-mobile').textContent=ME.mobile||'';
  $('#profile-point-notices').hidden=adminMode;
  $('#profile-balance').hidden=false;
  $('#profile-balance-label').textContent=owner?'Super Admin balance':adminMode?'Admin balance':'Available points';
  $('#profile-points').textContent=owner?'Unlimited':adminMode?(Number.isFinite(ADM?.budget)?fmt(ADM.budget):'—'):fmt(ME.pts);
  $('#profile-risk').textContent=fmt(ME.exposure||0);
  $('#profile-net').textContent=pointSign(net);
  $('#profile-net').className=pointTone(net);
  const managed=$('#profile-managed');
  managed.hidden=!adminMode||!ADM;
  managed.textContent=adminMode&&ADM?fmt(ADM.users.filter(x=>x.role==='user').length)+(ME.role==='super'?' users across all accounts':' users you manage'):'';
  $('#manage-accounts').hidden = !adminMode||!!ME.helplineLocked;
}
let noticeController=null, noticeItems=[];
function stopPointNotices(){
  noticeController?.abort();noticeController=null;noticeItems=[];
  const list=$('#point-notices-list');if(list)list.innerHTML='';
  const details=$('#profile-point-notices');if(details)details.open=false;
}
function paintPointNotices(){
  const list=$('#point-notices-list');if(!list)return;
  list.innerHTML=noticeItems.length?noticeItems.slice(0,12).map(n=>n.kind==='technical-void'?
    `<p><b class="pos">↺ +${fmt(n.amount)} pts</b> · Technical issue · ${esc(n.match)}<br><small>${n.cause==='SCORE_ROLLBACK'?'The score was corrected':'The live score feed was interrupted'}. Your placement was voided and its points returned in full. · ${esc(ledgerTime(n.at))}${Number.isFinite(n.balanceAfter)?' · Balance after: '+fmt(n.balanceAfter)+' pts':''}</small></p>`:n.kind==='technical'?
    `<p><b>Technical issue</b> · ${esc(n.match)}<small>Placement overlapped market suspension and has settled. Check your match receipt. · ${esc(ledgerTime(n.at))}</small></p>`:`<p><b class="${n.kind==='added'?'pos':'neg'}">${n.kind==='added'?'↑ +':'↓ −'}${fmt(n.amount)} pts</b> · ${n.kind==='added'?'Added':'Returned'}<small>${esc(ledgerTime(n.at))}${Number.isFinite(n.balanceAfter)?' · Balance after: '+fmt(n.balanceAfter)+' pts':''}</small></p>`).join(''):'<p class="sub">No points notifications yet.</p>';
}
function startPointNotices(){
  if(ME?.role!=='user'||!TOKEN||typeof AbortController!=='function')return;
  stopPointNotices();
  const ctrl=new AbortController(),uid=ME.id,key='notice-seen:'+uid;
  noticeController=ctrl;
  paintPointNotices();
  const same=()=>noticeController===ctrl&&!ctrl.signal.aborted&&ME?.id===uid&&!!TOKEN;
  let first=true;
  void (async()=>{
    while(same()){
      try{
        const after=ls.get(key),params=new URLSearchParams({after:after||'',wait:first?'0':'1'});
        const res=await fetch('/api/point-notices?'+params,{signal:ctrl.signal,cache:'no-store',headers:{Authorization:'Bearer '+TOKEN}});
        if(res.status===401||res.status===403)break;
        if(!res.ok)throw Error('Notifications unavailable');
        const j=await res.json();if(!same())break;
        noticeItems=Array.isArray(j.notices)?j.notices:[];paintPointNotices();
        const latest=noticeItems[0];
        if(latest&&latest.id!==after&&after!==null){
          const prior=noticeItems.findIndex(n=>n.id===after);
          if(latest.kind==='technical-void')toast('Technical issue on '+latest.match+': placement voided, +'+fmt(latest.amount)+' points returned');
          else if(latest.kind==='technical')toast('Technical issue: placement overlapped market suspension. Check your match receipt.');
          else if(prior>1)toast(prior+' new points notifications');
          else toast((latest.kind==='added'?'+':'−')+fmt(latest.amount)+' points · '+ledgerTime(latest.at));
          void loadMe();
        }
        ls.set(key,latest?.id||'');
        first=false;
      }catch{
        if(!same())break;
        await new Promise(r=>setTimeout(r,2200));
      }
    }
  })();
}
function closeProfile(){
  const tray=$('#wal');
  if(!tray?.open)return;
  tray.open=false;
  tray.querySelector?.('summary')?.focus?.({preventScroll:true});
}
function profileGo(tab,f){
  if(!ME||GUEST)return;
  closeProfile();
  if(tab==='password')return S.adm.pwNow();
  go(tab,f);
}
window.addEventListener?.('keydown',e=>{if(e.key!=='Escape')return;if($('#wal')?.open){e.preventDefault();closeProfile();}else if($('#sport-drawer')?.open){e.preventDefault();$('#sport-drawer').open=false;$('#sport-drawer > summary')?.focus?.({preventScroll:true});}});
$('#wal')?.addEventListener?.('toggle',()=>{if($('#wal').open)$('#profile-close')?.focus?.({preventScroll:true});});
const BALL_RUN_MS=1400,BALL_RESULT_MS=3600;
const SCORE_BANNER_CODES=new Set(['running','review','out','wide','no-ball','extras','four','six','dot','runs']);
function scoreBannerHTML(m){
  if(!m.started||m.demo||isClosed(m))return '';
  const b=activeBallBanner?.mid===m.id&&(activeBallBanner?.expiresAt??0)>Date.now()?activeBallBanner:null;
  const e=b?((b.runningUntil??0)>Date.now()?{code:'running',label:'BALL RUNNING'}:b.event):m.scorePhase;
  if(!e||!SCORE_BANNER_CODES.has(e.code)||typeof e.label!=='string')return '';
  return '<div class="ball-event-banner ev-'+e.code+'" role="status"><span>'+esc(e.label)+'</span></div>';
}

/* ---------- navigation ---------- */
function go(tab, f) { if (ME?.helplineLocked&&tab!=='admin')return; if (tab === 'arcade' || (['admin','review','odds'].includes(tab) && !management()) || (management() && !['admin','review','ledger','board','odds','tv','rules','chat'].includes(tab)) || (GUEST && !['home','bets','ledger','rules'].includes(tab))) return; if(tab!=='admin'&&st.tab==='admin')NEWCRED=null; st.tab = tab; if (tab === 'odds') ODDS = {busy:true,data:null,error:false,retryReady:false}; if(tab==='bets') {if(f==null)BETS_PAGE={};st.betFilter=['open','settled'].includes(f)?f:'all';} else if (tab === 'home') st.filter = f ?? null; if (tab !== 'match') { st.mid = null; CUR = null; } slipClose(); render(); scrollTo(0, 0); if (tab === 'home' || tab === 'review') loadList(); if (GUEST) return; if (tab === 'bets') bets(); if (tab === 'board') board(); if (tab === 'admin') admin(); if (tab === 'ledger') loadLedger(); if (tab === 'odds') {loadOdds();loadList();} }
function open(id) { if (management()) return; if(oddsChangeNoticeId!==id)oddsChangeNoticeId=null; matchOddsRefresh=null; USED=0; slipClose(); matchViewEpoch++; st.virtual = false; st.tv = false; st.tab = 'match'; st.mid = id; CUR = null; activeBallBanner = null; render(); scrollTo(0, 0); return loadMatch(); }
async function openHomeQuote(event, button) {
  event.stopPropagation();
  if (GUEST || ME?.role !== 'user' || !TOKEN) return;
  const {matchId, runner, side, quote} = button.dataset;
  if (side !== 'back' && side !== 'lay') return;
  const epoch = matchViewEpoch + 1;
  await open(matchId);
  if (st.tab !== 'match' || st.mid !== matchId || matchViewEpoch !== epoch || !ME) return;
  if (!CUR || CUR.id !== matchId || !mayPick(CUR)) return toast('This rate is unavailable');
  const market = CUR.markets?.find(m => m.key === 'mo' && m.type === 'odds');
  const rows = market?.run ?? [], ri = rows.findIndex(r => r.n === runner);
  const price = rows[ri]?.[side === 'back' ? 'b' : 'l']?.[0];
  if (ri < 0 || rows.filter(r => r.n === runner).length !== 1 || !Number.isFinite(price) || price <= 1)
    return toast('This rate is unavailable');
  const previous = Number(quote);
  slipOpen(market.key, ri, side, 0, Number.isFinite(previous) && previous !== price ? previous : null);
}
function claimTv() { st.tv = !st.tv; render(); }
const SPORT_MARKS = {
  all:'<path d="m5 19 2 2 10-10-2-2L5 19zm10-10 4-5 2 2-4 5"/><circle cx="6" cy="6" r="2.5"/>',
  football:'<circle cx="12" cy="12" r="9"/><path d="m12 8 4 3-2 5h-4l-2-5 4-3zm0 0V3m4 8 4-2m-6 7 3 4m-7-4-3 4m1-9L4 9"/>',
  tennis:'<circle cx="12" cy="12" r="9"/><path d="M5 6c6 1 10 5 11 12M8 4c1 7 5 11 12 13"/>',
  'table-tennis':'<path d="M7 14a6 6 0 1 1 7 3l-4 4-3-3 3-3zM6 9l8 7"/><circle cx="19" cy="18" r="2"/>',
  badminton:'<path d="m6 15 4 4a3 3 0 0 1-4 3l-4-4 4-3zm0 0L11 3l9 8-10 8m-3-3 7-10m-5 12 8-9"/>',
  basketball:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3v18M6 5q8 7 0 14M18 5q-8 7 0 14"/>',
  volleyball:'<circle cx="12" cy="12" r="9"/><path d="m12 12 6-7M12 12l2 9M12 12 3 9m10-4q-4 4-6 5m7 8q3-4 7-6m-13 7q1-4-2-7"/>',
  'kho-kho':'<path d="M3 20h18M20 20V5m-15 15v-5l4-3 4 1 3-3m-7 2 1-3 2-2m-4 6 3 4-3 3"/><circle cx="11" cy="4" r="1.6"/>',
  hockey:'<path d="m15 3-5 13q-1 4-6 4H3v-3h3l6-15m4 17h5"/><circle cx="18.5" cy="18" r="1.5"/>',
  kabaddi:'<circle cx="7" cy="5" r="2"/><circle cx="17" cy="5" r="2"/><path d="m3 20 3-7 2-4 4 4 4-4 2 4 3 7m-13-8 1 8m7-8-1 8"/>',
  baseball:'<circle cx="12" cy="12" r="9"/><path d="M5 7q8 3 6 13m8-3q-8-3-6-13M7 11l2-1m5 4 2-1m-6 4 2-1m1-8 2-1"/>',
  rugby:'<ellipse cx="12" cy="12" rx="10" ry="6" transform="rotate(-38 12 12)"/><path d="m8 15 8-6m-6 4-1-2m4 0-1-2m4 0-1-2"/>',
  golf:'<path d="M12 17V3l7 3-7 3M4 19q8-4 16 0M7 21h10"/><circle cx="17" cy="15" r="1"/>',
  esports:'<path d="M7 7h10q2 0 3 3l2 6q0 3-3 2l-4-3H9l-4 3q-3 1-3-2l2-6q1-3 3-3zm-2 5h6m-3-3v6"/><circle cx="16" cy="11" r=".8"/><circle cx="18" cy="13" r=".8"/>',
  casino:'<rect x="3" y="4" width="18" height="16" rx="4"/><circle cx="8" cy="9" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="16" cy="15" r="1"/>',
  aviator:'<path d="m3 11 6 1 5-8 2 1-2 8 5 2 2 3-8-2-4 4-2-1 2-5-5-1z"/>'
};
const SPORT_DIRECTORY = [
  ['all','Cricket'], ['football','Football / Soccer'], ['tennis','Tennis'], ['table-tennis','Table Tennis'],
  ['badminton','Badminton'], ['basketball','Basketball'], ['volleyball','Volleyball'], ['hockey','Hockey'],
  ['kabaddi','Kabaddi'], ['kho-kho','Kho Kho'], ['baseball','Baseball'], ['rugby','Rugby'], ['golf','Golf'], ['esports','Esports'],
  ['casino','Casino'], ['aviator','Aviator']
];
const SPORT_MATERIALS = {
 all:['<path d="m5 19 2 2 10-10-2-2Z"/><circle cx="6" cy="6" r="2.5"/>','<path d="m7 18 7-7M4.8 5.4l2.2 1.2"/>'],
 football:['<circle cx="12" cy="12" r="9"/><path d="m12 8 4 3-2 5h-4l-2-5z"/>','<path d="M5 8q1-2 3-3m8 12 2-2"/>'],
 tennis:['<circle cx="12" cy="12" r="9"/><path opacity=".32" d="M4 8q8 1 11 12l-5 1-5-4Z"/>','<path d="M5.5 9q.7-2.3 2.8-3.5m7.5 12.8 2-2"/>'],
 'table-tennis':['<path d="M7 14a6 6 0 1 1 7 3l-4 4-3-3 3-3Z"/><circle cx="19" cy="18" r="2"/>','<path d="M7 8q1-2 3-2m7.9 11.3.9-.7"/>'],
 badminton:['<path d="m6 15 5-12 9 8-10 8z"/><path d="m6 15 4 4a3 3 0 0 1-4 3l-4-4z"/>','<path d="m11.7 5.5 5.9 5.4m-12 6.5 2 2"/>'],
 basketball:['<circle cx="12" cy="12" r="9"/>','<path d="M5 8q1-2 3-3m7 13 2.5-1.4"/>'],
 volleyball:['<circle cx="12" cy="12" r="9"/><path d="m12 12 6-7 2 5-5 8z"/>','<path d="M6 7q1-1.5 3-2m7.5 11 2-2"/>'],
 'kho-kho':['<circle cx="11" cy="4" r="1.6"/>','<path d="M3 18h4m9-1h2"/>'],
 hockey:['<path d="m15 3-5 13q-1 4-6 4H3v-3h3l6-15z"/><ellipse cx="18.5" cy="18" rx="2.5" ry="1.2"/>','<path d="M13 5 9 15m7.8 2h2"/>'],
 kabaddi:['<circle cx="7" cy="5" r="2"/><circle cx="17" cy="5" r="2"/><path d="m8 9 4 4-3 7-3-7zm8 0 2 4-3 7-3-7z"/>','<path d="m5.8 4.8 1-1m9.8 1 1-1"/>'],
 baseball:['<circle cx="12" cy="12" r="9"/><path opacity=".35" d="M7 4q7 2 10 5l3 6-3 4-2-6-6-6Z"/>','<path d="M6 7q1-1.5 3-2m7 13 2-2"/>'],
 rugby:['<ellipse cx="12" cy="12" rx="10" ry="6" transform="rotate(-38 12 12)"/>','<path d="M5.5 13q2.5-4 6-5m2.5 9 3-2"/>'],
 golf:['<path d="m12 3 7 3-7 3zM4 19q8-4 16 0l-3 3H7z"/><circle cx="17" cy="15" r="1"/>','<path d="m13 5 3 1M8 19l3-.5"/>'],
 esports:['<path d="M7 7h10q2 0 3 3l2 6q0 3-3 2l-4-3H9l-4 3q-3 1-3-2l2-6q1-3 3-3Z"/>','<path d="M7 9h8m4 2 1 3"/>'],
 casino:['<rect x="3" y="4" width="18" height="16" rx="4"/>','<path d="M5.5 9a2 2 0 0 1 2-2h8m2 10 1-1"/>'],
 aviator:['<path d="m3 11 6 1 5-8 2 1-2 8 5 2 2 3-8-2-4 4-2-1 2-5-5-1Z"/>','<path d="m11 12 3-5m.4 8 3 .8"/>']
};
function sportMark(id){
  const [surface,shine]=SPORT_MATERIALS[id]??SPORT_MATERIALS.all;
  return '<svg class="sport-mark" data-sport-icon="'+esc(id)+'" aria-hidden="true" focusable="false" viewBox="0 0 36 36"><path class="sena-icon-frame" d="M11 2H28L34 8V24L24 34H8L2 28V11Z"/><path class="sena-icon-track" d="M4.5 24V12l7-7H24M15 31h8l8-8V13"/><path class="sena-icon-accent" d="M4 18v-6l8-8h6m9 26 3-3"/><g transform="translate(7 7) scale(.91)"><g class="sena-icon-surface">'+surface+'</g><g class="sena-icon-glyph" stroke-linecap="round" stroke-linejoin="round">'+(SPORT_MARKS[id]??SPORT_MARKS.all)+'</g><g class="sena-icon-shine">'+shine+'</g></g></svg>';
}
const comingSoonSport=id=>id==='casino'||id==='aviator';
function filterSports(value) {
  if (Array.isArray(SPORTS?.sports)) { $('#sport-directory').innerHTML = sideTree(value); $('#sport-no-results').hidden = !!$('#sport-directory').textContent.trim(); return; }
  const query = String(value).trim().toLowerCase();
  const matches = SPORT_DIRECTORY.filter(([, name]) => name.toLowerCase().includes(query));
  $('#sport-directory').innerHTML = matches.map(([id,name]) => comingSoonSport(id)
    ? '<button type="button" disabled data-category="'+esc(id)+'">'+sportMark(id)+'<span>'+name+'</span><small>Coming Soon</small></button>'
    : `<button type="button" onclick="S.sport('${id}')">${sportMark(id)}<span>${name}</span>${id === 'all' ? '' : '<small>Not connected</small>'}</button>`).join('');
  $('#sport-no-results').hidden = matches.length !== 0;
}
function sport(id) {
  if (comingSoonSport(id) || (id!=='inplay'&&!SPORT_DIRECTORY.some(([key]) => key === id))) return;
  $('#sport-drawer').open = false;
  go('home',id);
}
let fixturePage=0;
function fixturePageSize(){
  const w=Number(window.innerWidth)||1280;
  return w<650?2:w<1050?4:6;
}
function fixtureList(){
  return LIST.filter(m=>!m.demo&&!isClosed(m)&&m.teams?.length===2)
    .sort((a,b)=>Number(!!b.started)-Number(!!a.started)||(mcTime(a)||Infinity)-(mcTime(b)||Infinity));
}
function pageFixtures(delta){
  if(delta!==-1&&delta!==1)return;
  const last=Math.max(0,Math.ceil(fixtureList().length/fixturePageSize())-1);
  const next=Math.max(0,Math.min(last,fixturePage+delta));
  if(next===fixturePage)return;
  fixturePage=next;render();
  const preferred=delta>0&&fixturePage<last?'#fixture-next':fixturePage>0?'#fixture-prev':'#fixture-next';
  $(preferred)?.focus?.({preventScroll:true});
}
function fixtureStrip() {
  if (SOURCE === 'demo' || SOURCE === 'unavailable') return '';
  const full=fixtureList(), size=fixturePageSize();
  if (!full.length) return '';
  const last=Math.max(0,Math.ceil(full.length/size)-1);
  fixturePage=Math.min(last,fixturePage);
  const first=fixturePage*size,cards=full.slice(first,first+size),now=Date.now();
  return `<section class="fixture-tray" aria-label="Live and upcoming matches">
    <div class="fixture-top"><div class="fixture-label">Match Centre</div><div class="fixture-pager">
      <button type="button" id="fixture-prev" aria-label="Previous matches" onclick="S.pageFixtures(-1)" ${fixturePage===0?'disabled':''}>‹</button>
      <span class="fixture-range" aria-live="polite">${first+1}–${first+cards.length} / ${full.length}</span>
      <button type="button" id="fixture-next" aria-label="Next matches" onclick="S.pageFixtures(1)" ${fixturePage===last?'disabled':''}>›</button>
    </div></div><div class="fixture-grid" style="--fixture-columns:${Math.min(size,cards.length)}">${cards.map(m => {
    const status=m.started?'LIVE':'UPCOMING';
    const name=m.teams.map(t=>t.n).join(' vs '), quotes=m.teams.map(t=>mcQuote(m,t.n,now));
    const description=quotes.map((q,i)=>q?[m.teams[i].n,...q.map(({label,price})=>label+' '+price)].join(', '):'').filter(Boolean).join('; ');
    const team=(t,i)=>{
      const short=String(t.s||t.n.split(/\s+/).map(x=>x[0]).join('')).slice(0,7).toUpperCase();
      const key=mcKey(t.n), logo=mcLogo(key,t,m), q=quotes[i];
      return `<span class="fixture-team"><span class="fixture-team-head">${logo}<strong>${esc(short)}</strong></span>${mcQuoteMarkup(q,true)}</span>`;
    };
    return `<button type="button" class="fixture-chip" aria-label="${esc(name)} · ${status}" ${description?`aria-description="${esc(description)}"`:''} data-match-id="${esc(m.id)}" onclick="S.open(this.dataset.matchId)"><small>${status}</small>${upcomingScheduleMeta(m,now,true)}<span class="fixture-versus">${m.teams.map(team).join('<span class="fixture-vs" aria-hidden="true">VS</span>')}</span></button>`;
  }).join('')}</div></section>`;
}
window.addEventListener?.('resize',()=>{if(st.tab==='home'&&(ME||GUEST))render();});
function nav() {
  if (!$('#sport-directory').innerHTML) filterSports('');
  const filters=[['inplay','In-Play','<i class="ht-live"></i>'],['upcoming','Upcoming','<svg class="ht-ico" viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4M8 14h3"/></svg>'],['all','Cricket'],['football','Football / Soccer'],['volleyball','Volleyball'],['badminton','Badminton'],['kho-kho','Kho Kho'],['tennis','Tennis'],['done','Results','<svg class="ht-ico" viewBox="0 0 24 24"><path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 6H4v1.5A3.5 3.5 0 0 0 7.5 11M17 6h3v1.5a3.5 3.5 0 0 1-3.5 3.5M12 14v3M8.5 20h7M9.5 17h5"/></svg>']];
  const active=st.tab==='home'?homeFilter():null;
  const sports=$('#sports');
  if(!sports.innerHTML||sports._active!==active){
    sports._active=active;
    sports.innerHTML=filters.map(([k,n,indicator])=>`<button class="${active===k?'on':''}" onclick="S.go('home','${k}')" type="button" data-sport-filter="${k}" aria-pressed="${active===k}">${indicator?`<span aria-hidden="true">${indicator}</span>`:sportMark(k)}<span>${n}</span></button>`).join('');
  }
  const I = { results:'<path d="M5 3h14v18H5V3zm2 2v14h10V5H7zm2 3h6v2H9zm0 4h4v2H9zm0 4h6v1H9z"/>', odds:'<path d="M3 20h18v1H3zm2-2V9h3v9zm5 0V5h3v13zm5 0v-6h3v6z"/>', ledger:'<path d="M4 3h16v18H4z M7 7v2h10V7zm0 5v2h10v-2z"/>', home: '<path d="M3 11l9-8 9 8v10h-6v-6H9v6H3z"/>', bets: '<path d="M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2z"/>', board: '<path d="M4 21V10h4v11zm6 0V4h4v17zm6 0v-7h4v7z"/>', rules: '<path d="M12 2l8 4v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6z"/>', admin: '<path d="M12 12a4 4 0 100-8 4 4 0 000 8zm-8 9c0-4 4-6 8-6s8 2 8 6z"/>', chat: '<path d="M12 2.5a9.5 9.5 0 00-8.2 14.3L2.5 21.5l4.8-1.3A9.5 9.5 0 1012 2.5zM7.5 10.8h9v1.7h-9zm0-3.2h9v1.7h-9zm0 6.4h6v1.7h-6z"/>' };
  const tabs = management()
    ? [['admin', ME.role === 'super' ? 'Super Admin' : 'Admin'], ['review', 'Match Centre'], ['ledger', 'Ledger'], ['board', 'Account']]
    : [['home', 'Home'], ['bets', 'My Bets'], ['ledger','Ledger'], ['rules', 'Rules']];
  if (!GUEST) tabs.splice(management() ? 2 : 1, 0, management()?['odds','Odds']:['results','Results']);
  if (!GUEST) tabs.splice(management() ? 1 : 3, 0, ['chat', management() ? 'Chats' : 'Chat']);
  const unread = !GUEST ? CHAT.unread() : 0;
  const resultsActive=st.tab==='home'&&st.filter==='done'&&!GUEST;
  $('#tabs').innerHTML = tabs.map(([k, n]) => {
    const selected=k==='results'?resultsActive:k==='home'?!resultsActive&&(st.tab==='home'||st.tab==='match'):st.tab===k;
    return `<button class="${selected?'on':''}" onclick="${k==='results'?"S.go('home','done')":"S.go('"+k+"')"}"><svg viewBox="0 0 24 24" fill="currentColor">${I[k] || I.home}</svg>${n}${k === 'chat' && unread ? `<em class="tab-badge" aria-label="${unread} unread">${unread > 99 ? '99+' : unread}</em>` : ''}</button>`;
  }).join('');
}

/* ---------- views ---------- */
const line = m => { if(/\btest\b/i.test(m.fmt))return (m.testInnings??[]).map(x=>[x.team,x.r+'/'+x.w,'('+ov(x.b)+')'].join(' ')).join(' · '); if (!m.started && !m.sc[0].b) return ''; const a = m.teams[m.batFirst], b = m.teams[1 - m.batFirst], s = m.sc; return `${a.s} ${s[0].r}/${s[0].w} (${ov(s[0].b)})` + (m.inn || s[1].b ? ` · ${b.s} ${s[1].r}/${s[1].w} (${ov(s[1].b)})` : ''); };
async function loadOdds(refresh=false,quiet=false) {
  if (st.tab !== 'odds' || !management() || GUEST || !TOKEN) return;
  if(quiet && (ODDS.busy || ODDS.polling || !ODDS.data?.configured))return;
  const req = ++oddsRequest, epoch = sessionEpoch;
  if(quiet)ODDS.polling=true;else{ODDS = {...ODDS,busy:true,error:false};render();}
  try {
    const data = await api('/api/market-odds' + (refresh ? '?refresh=1' : ''));
    if (req !== oddsRequest || epoch !== sessionEpoch || st.tab !== 'odds') return;
    const unchanged=quiet && ODDS.data?.retryAt===data.retryAt && JSON.stringify(ODDS.data.matches)===JSON.stringify(data.matches);
    ODDS={busy:false,data,error:false,retryReady:false};
    if(unchanged)return;
  } catch {
    if (req !== oddsRequest || epoch !== sessionEpoch || st.tab !== 'odds') return;
    ODDS={busy:false,data:null,error:true,retryReady:false};
  }
  render();
}
function oddsDate(value) {
  const ms=typeof value==='number'?value:Date.parse(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(value)?value+'Z':value);
  return Number.isFinite(ms) ? new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',hour:'numeric',minute:'2-digit',second:'2-digit',timeZone:'Asia/Kolkata'}).format(ms)+' IST' : 'Time unavailable';
}
function oddsV() {
  const d=ODDS.data, now=Date.now(), wait=d?.retryAt>now;
  const text='<h2>Market Odds</h2><p class="sub">Betfair Exchange · Covered cricket matches · Management view. Match controls open in Match Centre.</p>';
  const action=`<button type="button" class="btn ghost" onclick="S.loadOdds(true)" ${ODDS.busy || wait ? 'disabled' : ''}>${ODDS.busy?'Checking…':'Refresh market rates'}</button>`;
  const status=ODDS.error?'Odds unavailable. Try again.':!d?'Checking market availability…':!d.configured?'Market feed is not enabled.':!d.matches?.length?'No supported cricket fixtures with an open market.':wait?'Next refresh available at '+oddsDate(d.retryAt)+'.':'Prices expire after 60 seconds without a new market update.';
  const matches=(d?.matches??[]).map(m=>{
    const fixture=LIST.find(f=>f.id===m.id);
    const teams=(m.teams??[]).slice(0,2).map(n=>fixture?.teams?.find(t=>t.n===n)??{n});
    const quoteMatch={...fixture,teams,marketOdds:m,oddsAvailable:Array.isArray(m.runners),oddsExpiresAt:m.expiresAt};
    const quotes=compactMarketQuotes(quoteMatch,now);
    return `<article class="card market-odds-card"><h3>${esc(teams.map(t=>t.n).join(' vs '))}</h3><p class="sub">${esc(oddsDate(m.startTime))}</p>
      ${mcTeamPair(quoteMatch,now,isClosed(quoteMatch)?null:quotes)}<p class="sub">${isClosed(quoteMatch)?'Odds closed':m.susp?'Match Odds · Suspended · Source update: '+esc(oddsDate(m.updatedAt)):!quotes.length?'Match Odds · No live rates':m.susp?'Match Odds · Suspended · Source update: '+esc(oddsDate(m.updatedAt)):'Source update: '+esc(oddsDate(m.updatedAt))}</p>
      ${fixture?`<button type="button" class="mini-btn" data-match-id="${esc(m.id)}" onclick="S.openOddsControls(this.dataset.matchId)">Match controls</button>`:''}</article>`;
  }).join('');
  return `${text}${(ODDS.error||d?.configured)?action:''}<p class="sub" role="status">${esc(status)}</p>${matches}`;
}
function homeQuote(m, r, side) {
  const isBack = side === 'back', label = isBack ? 'Back' : 'Lay', css = isBack ? 'bk' : 'ly';
  const price = r[isBack ? 'b' : 'l']?.[0];
  if (m.susp && m.marketState?.status==='SUSPENDED' && Number.isFinite(price) && price > 1) return `<span class="${css} susp-px" title="${esc(m.marketState.label||'Suspended')}" aria-label="${label} suspended">SUSP</span>`;
  if (m.susp || !Number.isFinite(price) || price <= 1) return `<span class="${css}">–</span>`;
  if (GUEST || ME?.role !== 'user' || !TOKEN) return `<span class="${css}">${price}</span>`;
  return `<button type="button" class="${css}" aria-label="${label} ${esc(r.n)} ${price}" data-match-id="${esc(m.id)}" data-runner="${esc(r.n)}" data-side="${side}" data-quote="${price}" onclick="S.openHomeQuote(event,this)">${price}</button>`;
}
function mcKey(name){return String(name??'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');}
const FIXTURE_FLAGS={india:'in','sri-lanka':'lk','south-africa':'za','new-zealand':'nz',bangladesh:'bd',australia:'au',england:'gb-eng',pakistan:'pk',afghanistan:'af',ireland:'ie',zimbabwe:'zw',nepal:'np',canada:'ca',uganda:'ug',kuwait:'kw'};
function mcTime(m){const t=m.time||'';return Date.parse(/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d)?$/.test(t)?t+'Z':t);}
function mcDate(ms,opts){return Number.isFinite(ms)?new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',...opts}).format(ms):'Date unavailable';}
// Schedule time is UTC when the feed omits a timezone. A date-only record is not a known start time.
function matchStartAt(m){
  const t=typeof m?.time==='string'?m.time.trim():'';
  if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:?\d{2})?$/i.test(t))return NaN;
  return Date.parse(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(t)?t:t+'Z');
}
function countdownText(start,now=Date.now()){
  const ms=start-now;
  if(!Number.isFinite(ms)||ms<=0||ms>4*3600e3)return null;
  const seconds=Math.ceil(ms/1000),pad=n=>String(n).padStart(2,'0');
  return [pad(Math.floor(seconds/3600)),pad(Math.floor(seconds%3600/60)),pad(seconds%60)].join(':');
}
function upcomingScheduleMeta(m,now=Date.now(),compact=false){
  if(!m||m.started||m.live||isClosed(m))return '';
  const start=matchStartAt(m), exact=Number.isFinite(start), date=mcTime(m);
  const stamp=exact?mcDate(start,{day:'numeric',month:'short',hour:'numeric',minute:'2-digit',hour12:true}).replace(/\b(am|pm)\b/gi,m=>m.toUpperCase())+' IST':
    Number.isFinite(date)?mcDate(date,{day:'numeric',month:'short'})+' · Time TBC':'Start time TBC';
  const left=`<span class="schedule-start">${esc(stamp)}</span>`;
  const remaining=countdownText(start,now);
  const timer=exact?`<span class="match-countdown" data-start-at="${start}"${remaining===null?' hidden':''}><span class="countdown-label">Starts in</span> <b class="countdown-value">${remaining||''}</b></span>`:'';
  return `<span class="mc-meta match-schedule${compact?' schedule-compact':''}">${left}${timer}</span>`;
}
function updateMatchCountdowns(now=Date.now()){
  for(const el of document.querySelectorAll?.('[data-start-at]')??[]){
    const remaining=countdownText(Number(el.dataset.startAt),now);
    el.hidden=remaining===null;
    const label=el.querySelector?.('.countdown-value');
    if(label&&remaining!==null&&label.textContent!==remaining)label.textContent=remaining;
  }
}
function mcLeague(name){return /big bash league|\bbbl\b/i.test(name)&&!/women|wbbl/i.test(name)?'bbl':/vijay hazare/i.test(name)?'vijay-hazare':/icc cricket world cup qualifier|icc world test championship/i.test(name)?'icc':'';}
function mcLogo(key,team,fixture){
  const checked=team?teamLogoSource(fixture,team):null;
  if(checked)return '<span class="mc-logo" aria-hidden="true"><img src="'+esc(checked)+'" alt="" loading="lazy"></span>';
  const original=team?originalTeamDP(fixture,team):null;
  if(original)return '<span class="mc-logo" title="Sena original team artwork; not the official crest" aria-hidden="true"><img src="'+esc(original)+'" alt="" loading="lazy"></span>';
  const flag=team?FIXTURE_FLAGS[key.replace(/-(?:men|women|w)$/,'')]:null;
  if(flag)return '<span class="mc-logo mc-national" aria-hidden="true"><img src="/flags/'+flag+'.svg" alt="" loading="lazy"></span>';
  const img=String(team?.img||'');
  const approved=/^(?:sydney-sixers|melbourne-stars|brisbane-heat|melbourne-renegades|adelaide-strikers|sydney-thunder|tamil-nadu|andhra|karnataka|kerala|odisha|uttar-pradesh)$/.test(key);
  const safe=/^https:\/\/[\w.-]+(?:\/|$)/i.test(img)&&!/\/badge-[^/?]+\.svg(?:[?#]|$)/i.test(img);
  if(team&&!approved&&!safe){
    const code=String(team.s||String(team.n||'').split(/\s+/).slice(0,3).map(w=>w[0]).join('')).replace(/[^a-z0-9]/gi,'').slice(0,4).toUpperCase();
    return '<span class="mc-logo mc-placeholder" title="Temporary team badge" aria-hidden="true">'+esc(code||'—')+'</span>';
  }
  const fallback=safe?'<img src="'+esc(img)+'" alt="" loading="lazy" referrerpolicy="no-referrer">':'';
  return '<span class="mc-logo" data-mark="'+esc(key)+'" aria-hidden="true">'+fallback+'</span>';
}
const freshExchange = m => m?.oddsAvailable === true && Number.isFinite(m.oddsExpiresAt) && m.oddsExpiresAt > Date.now();
const pickMatch=()=>st.tab==='smatch'?SMATCH:CUR;
function mayPick(m){return !!m&&!isClosed(m)&&!m.susp&&(m.oddsSource!=='exchange'||m.pointsMarketEnabled===true&&freshExchange(m)||m.exchangeExtrasOpen===true);}
function mcQuote(m,name,now){
  const q=m.marketOdds;
  if(GUEST||isClosed(m)||(m.susp&&!m.rateSuspended)||!Number.isFinite(q?.updatedAt)||q.updatedAt>now||!Number.isFinite(q.expiresAt)||q.expiresAt<=now||!Array.isArray(q.runners))return null;
  const matches=q.runners.filter(r=>r?.name===name);
  if(matches.length!==1)return null;
  const row=matches[0];
  const prices=[{label:'Back',style:'bk',price:row.back},{label:'Lay',style:'ly',price:row.lay}]
    .filter(({price})=>Number.isFinite(price)&&price>1);
  return prices.length?prices:null;
}
function mcQuoteMarkup(prices,ticker=false){
  if(!prices)return '';
  return '<span class="'+(ticker?'fixture-prices':'mc-rates')+'">'+prices.map(({label,style,price})=>
    '<span class="'+style+'"'+(ticker?' title="'+label+' '+price+'"':'')+'>'+(ticker?'':label+' ')+price+'</span>').join('')+'</span>';
}

const compactOddsFormat='board';
function compactMarketQuotes(m,now){
  if(!freshExchange(m))return [];
  return selectCompactPrices((m.teams??[]).map(t=>{
    const q=mcQuote(m,t.n,now);
    return {team:t.n,back:q?.find(x=>x.label==='Back')?.price,lay:q?.find(x=>x.label==='Lay')?.price};
  }));
}
function compactMarketBadge(quote){
  if(!quote)return '';
  const shown=formatCompactPrice(quote.price,compactOddsFormat);
  if(!shown)return '';
  const label=(quote.label==='Back'?'Favourite · ':'')+quote.label+' '+shown+' · market decimal '+formatCompactPrice(quote.price);
  const binding=` aria-label="${esc(label)}" title="${esc(label)}"`;
  return `<span class="mc-rates score-single-quote"><span class="${quote.style}"${binding}>${quote.label} ${esc(shown)}</span></span>`;
}

function mcTeamPair(m,now,homeQuotes=null){
  const held=m.marketState?.status==='SUSPENDED'&&!isClosed(m)&&!GUEST;
  const teamPrice=t=>held?'<small class="home-price-placeholder susp-px" aria-label="Odds suspended">SUSPENDED</small>':homeQuotes===null?mcQuoteMarkup(mcQuote(m,t.n,now)):
    compactMarketBadge(homeQuotes.find(q=>q.team===t.n))||
    '<small class="home-price-placeholder" aria-label="Odds unavailable">—</small>';
  const teams=(m.teams??[]).slice(0,2).map(t=>{
    const style=homeQuotes===null?'mc-team-copy':'mc-team-copy mc-team-home';
    return '<span class="mc-team">'+mcLogo(mcKey(t.n),t,m)+'<span class="'+style+'"><strong>'+esc(t.n)+'</strong>'+teamPrice(t)+'</span></span>';
  });
  return '<span class="mc-duel">'+teams.join('<span class="mc-vs">VS</span>')+'</span>';
}
function mcCard(m){
  const now=Date.now(), closed=isClosed(m), test=/\btest\b/i.test(m.fmt), rows=m.mo?.run??[];
  const time=mcTime(m), score=line(m)||'';
  const status=isResult(m)?[score,m.status].filter(Boolean).join(' · '):(score||m.status||'');
  const exchangeHome=m.oddsSource==='exchange'&&!closed;
  const quotes=exchangeHome?(test?[]:compactMarketQuotes(m,now)):null;
  const marketNote=closed?'':exchangeHome
    ?m.susp?'<p class="mc-status">Match Odds · Suspended</p>':!quotes.length?'<p class="mc-status">Match Odds · No live rates</p>':''
    :!m.teams.some(t=>mcQuote(m,t.n,now))?'<p class="mc-status">Market odds unavailable</p>':'<p class="mc-status">Verified market odds · view only</p>';
  const points=closed||test||m.oddsSource==='exchange'||!mayPick(m)||!rows.length?'':`<details class="mc-points" data-points-id="${esc(m.id)}"><summary>Points rates · not market odds</summary><div class="home-quotes" aria-label="Points rates"><div class="home-quote-head"><span>Team</span><span>Back</span><span>Lay</span></div>${rows.map(r=>`<div class="home-quote-row"><span class="home-quote-runner">${esc(r.n)}</span>${homeQuote(m,r,'back')}${homeQuote(m,r,'lay')}</div>`).join('')}</div></details>`;
  return `<article class="mc-match" data-match-id="${esc(m.id)}">${!m.started&&!closed?upcomingScheduleMeta(m,now)+(test?'<span class="sub">Test Match</span>':''):`<div class="mc-meta">${Number.isFinite(time)?mcDate(time,{hour:'numeric',minute:'2-digit'})+' IST':''} ${test?'· Test Match':''} ${m.started&&!closed?' <span class="live">LIVE</span>':''}</div>`}<button type="button" class="home-match-open" data-match-id="${esc(m.id)}" onclick="S.open(this.dataset.matchId)">${mcTeamPair(m,now,quotes)}</button>${status?`<p class="mc-status">${esc(status)}</p>`:''}${marketNote}${points}</article>`;
}
function mcLayout(list,finished){
  const dateOptions={day:'numeric',month:'long',year:'numeric',weekday:'long'};
  const sorted=list.slice().sort((a,b)=>finished?((b.finishedAt??0)-(a.finishedAt??0)||String(b.time??'').localeCompare(String(a.time??''))):((mcTime(a)||Infinity)-(mcTime(b)||Infinity)||String(a.league).localeCompare(String(b.league))));
  let html='',day=null,league=null,leagueOpen=false;
  for(const m of sorted){
    if(!Array.isArray(m.teams)||m.teams.length<2)continue;
    const date=mcDate(mcTime(m),dateOptions), name=m.league||'Cricket';
    if(date!==day || name!==league){if(leagueOpen)html+='</section>';leagueOpen=true;
      if(date!==day)html+='<h3 class="mc-day">'+esc(date)+'</h3>';
      const mark=mcLeague(name);
      html+='<section class="mc-league"><h4>'+(mark?mcLogo(mark):'')+esc(name)+'</h4>';day=date;league=name;
    }
    html+=mcCard(m);
  }
  return '<section aria-label="Match Centre" class="mc-layout">'+html+(leagueOpen?'</section>':'')+'</section>';
}
function home() {
  const F = homeFilter(), list = LIST.filter(m => !m.demo).filter(m => F === 'inplay' ? isInPlay(m) : F === 'upcoming' ? !m.started && !isClosed(m) : F === 'done' ? isResult(m) : F === 'tests' ? !isClosed(m)&&/\btest\b/i.test(m.fmt) : !isResult(m));
  const unavailableSport = SPORT_DIRECTORY.find(([id]) => id !== 'all' && F === id)?.[1];
  let h = GUEST ? '<div class="banner"><p>Guest preview · <b>1,000 demo points</b> · <button type="button" class="mini-btn" onclick="S.exitGuest()">Sign in</button></p></div>' : '';
  // three clear tabs, Live Now first: live, upcoming and finished matches
  h += `<nav class="home-tabs" aria-label="Match list">${[['inplay','Live Now','<span class="ht-live" aria-hidden="true"></span>'],['upcoming','Upcoming','<svg class="ht-ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4M8 14h3"/></svg>'],['done','Results','<svg class="ht-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 6H4v1.5A3.5 3.5 0 0 0 7.5 11M17 6h3v1.5a3.5 3.5 0 0 1-3.5 3.5M12 14v3M8.5 20h7M9.5 17h5"/></svg>']].map(([id,name,icon])=>`<button type="button" class="home-tab${F===id?' on':''}" aria-pressed="${F===id}" onclick="S.go('home','${id}')">${icon}<b>${name}</b></button>`).join('')}</nav>`;
  const SP = typeof SPORTS === 'undefined' ? null : SPORTS, fed = Array.isArray(SP?.sports) && SP.sports.find(x => x.id === F && x.id !== 'cricket');
  if (fed) return h + sportListV(fed);
  if (unavailableSport) return h + '<h2>' + unavailableSport + '</h2><div class="card empty">' + ((SP?.noFeed || []).includes(F) ? 'No free live feed for this sport yet.' : 'No feed connected for this sport.') + '</div>';
  if ((SOURCE === 'demo' || SOURCE === 'unavailable') && F !== 'done') return h + '<div role="status" class="card empty">Match feed unavailable. Try again shortly.</div>';
  if (F === 'done') h += '<h2>Finished Matches</h2>';
  else h += fixtureStrip();
  if (!SOURCE) return h + '<div class="card empty">Loading matches…</div>';
  if (F === 'upcoming') h += '<h2>Upcoming Matches</h2>';
  if (!list.length) return h + '<div class="card empty">No matches here right now.</div>';
  return h + mcLayout(list,F==='done');
}
let arcadeMode='blackjack', arcadeOwner=null, blackjack=null, arcadeSlots=null, arcadeReels=null;
function resetArcade() {
  arcadeOwner=null; blackjack=null; arcadeSlots=null; arcadeReels=null; arcadeMode='blackjack';
}
function arcadeSession() {
  if (!ME) return false;
  if (arcadeOwner!==ME.id || !blackjack) {
    resetArcade(); arcadeOwner=ME.id; blackjack=createBlackjack(); arcadeSlots=createGuestSlots();
  }
  return true;
}
function arcadeAction(action) {
  if (st.tab!=='arcade' || !arcadeSession()) return;
  if (action==='blackjack' || action==='slots') arcadeMode=action;
  else if (arcadeMode==='blackjack' && ['deal','hit','stand','reset'].includes(action)) blackjack[action]();
  else if (arcadeMode==='slots' && action==='spin') arcadeReels=arcadeSlots.spin() || arcadeReels;
  else if (arcadeMode==='slots' && action==='reset') { arcadeSlots.reset(); arcadeReels=null; }
  render();
  const view=$('#view');
  const next=view?.querySelector?.(`[data-game-action="${action}"]:not(:disabled)`) ||
    view?.querySelector?.('.arcade-controls button:not(:disabled)');
  next?.focus();
}
const DEMO_RESULTS = {
  blackjack:'Blackjack! You win.', win:'You win.', 'dealer-bust':'Dealer busts. You win.',
  'player-bust':'You went over 21.', loss:'Dealer wins.', push:'Tie. Your play points were returned.'
};
function arcadeV() {
  if (!arcadeSession()) return '';
  const choice=(id,label)=>`<button type="button" class="btn ghost" data-game-action="${id}" aria-pressed="${arcadeMode===id}" onclick="S.arcadeAction('${id}')">${label}</button>`;
  const button=(id,label,off=false)=>`<button type="button" class="btn ${id==='reset'?'ghost':''}" data-game-action="${id}" ${off?'disabled':''} onclick="S.arcadeAction('${id}')">${label}</button>`;
  const h=`<button type="button" class="back" onclick="S.go('home')">‹ Back to Matches</button>
  <section class="card guest-demo" aria-labelledby="arcade-title"><div class="guest-kicker">PLAY POINTS ONLY</div>
  <h2 id="arcade-title">Casino Demo</h2><p>Demo points are separate from your account. No money or prizes.</p>
  <div class="guest-actions" aria-label="Pick a game">${choice('blackjack','Blackjack')}${choice('slots','Slots')}</div>`;
  if (arcadeMode==='slots') {
    const reels=arcadeReels?.reels ?? GUEST_SYMBOLS.slice(0,3);
    return h+`<h3>Slots · ${fmt(arcadeSlots.balance)} demo points</h3>
    <div class="guest-reels">${reels.map(c=>`<span role="img" aria-label="${c.label}">${c.icon}</span>`).join('')}</div>
    <p class="guest-note" role="status">${arcadeSlots.balance<SPIN_POINTS?'Out of points. Reset to play again.':arcadeReels?(arcadeReels.reward?`Three match! +${MATCH_POINTS} points.`:'No match.'):'Match three symbols.'}</p>
    <div class="guest-actions arcade-controls">${button('spin',`Spin · ${SPIN_POINTS} points`,arcadeSlots.balance<SPIN_POINTS)}${button('reset','Reset to 1,000')}</div></section>`;
  }
  const b=blackjack.inspect(), playing=b.phase==='playing', empty=b.points<DEAL_POINTS && !playing;
  const cards=hand=>hand.map(c=>`<span class="arcade-card ${['♥','♦'].includes(c.suit)?'red':''}">${c.rank}${c.suit}</span>`).join('');
  return h+`<h3>Blackjack · ${fmt(b.points)} demo points</h3>
  <div class="arcade-hand"><strong>Dealer${b.dealerTotal===null || !b.dealer.length?'':` · ${b.dealerTotal}`}</strong><div>${cards(b.dealer)}${playing?'<span class="arcade-card concealed" aria-label="Hidden card">?</span>':''}</div></div>
  <div class="arcade-hand"><strong>You${b.player.length?` · ${b.playerTotal}`:''}</strong><div>${cards(b.player)}</div></div>
  <p class="guest-note" role="status">${empty?'Out of points. Reset to play again.':DEMO_RESULTS[b.outcome] ?? (playing?'Hit to take a card or Stand to keep this hand.':'Deal to start your first hand.')}</p>
  <div class="guest-actions arcade-controls">${button('deal',`Deal · ${DEAL_POINTS} points`,playing||empty)}${button('hit','Hit',!playing)}${button('stand','Stand',!playing)}${button('reset','Reset to 1,000')}</div>
  <p class="sub">Dealer stands on 17. Demo wins pay 1:1. No splitting or doubling down.</p></section>`;
}
let TECH_ALERTS=[], techTickerText='';
function paintTechTicker(alerts){
  if(Array.isArray(alerts))TECH_ALERTS=alerts.filter(a=>a&&typeof a.message==='string').slice(0,6);
  const bar=$('#tech-ticker'),text=$('#tech-ticker-text');if(!bar||!text)return;
  const signedIn=!!(ME||GUEST);
  const line=signedIn?TECH_ALERTS.map(a=>(a.active?'⚠ ':'✓ ')+a.message).join('     •     '):'';
  bar.hidden=!line;
  bar.classList?.toggle('resolved',!!line&&TECH_ALERTS.every(a=>!a.active));
  if(line===techTickerText)return;
  techTickerText=line;text.textContent=line;
  text.style.animationDuration=Math.max(14,Math.round(line.length*0.16))+'s';
}
async function loadTechAlerts(){
  if((!ME&&!GUEST)||document.hidden)return;
  try{const j=await api('/api/technical-alerts');paintTechTicker(j.alerts);}catch{}
}
function sbar(m,showTeamNames=false) {
  // Short team code under a logo: the feed's own short name (2-6 letters), else the initials.
  const teamCode=team=>{const s=String(team?.s||'').trim();return s&&s.length<=6?s.toUpperCase():String(team?.n||'').split(/\s+/).filter(Boolean).slice(0,3).map(w=>w[0]).join('').toUpperCase()||'—';};
  const s=m.sc?.[m.inn], underway=!!(m.started||s?.b>0);
  const inactive=/\b(?:innings break|rain delay|stumps|lunch|tea break|match suspended)\b/i.test(m.status??'');
  const current=underway&&!isClosed(m)&&!inactive&&[0,1].includes(m.batFirst)&&[0,1].includes(m.inn)?(m.inn===0?m.batFirst:1-m.batFirst):-1;
  const now=Date.now(), live=freshExchange(m);
  const sides=m.teams.map((team,index)=>{
    // the same Back and Lay as the Match Odds table, from the same verified quote, shown in full
    const heldRow=!live&&m.heldOdds?m.mo?.run?.find(r=>r.n===team.n):null;
    // during a ball the same prices stay under the logos, greyed
    const quote=live?mcQuote(m.susp?{...m,susp:false}:m,team.n,now):heldRow?[{label:'Back',style:'bk',price:heldRow.b[0]},{label:'Lay',style:'ly',price:heldRow.l[0]}]:null;
    const label=team.n, code=teamCode(team);
    return `<div class="compact-side" aria-label="${esc(label)}">${index===current?'<span class="score-batting-dot" role="img" aria-label="Batting now" title="Batting now"></span>':''}
      ${mcLogo(mcKey(label),team,m)}
      <strong class="compact-team-code" title="${esc(label)}">${esc(code)}</strong>
      ${quote?`<span class="mc-rates score-pair-quote${heldRow||m.susp?' held':''}">${quote.map(q=>`<span class="${q.style}" aria-label="${q.label} ${q.price}">${q.label==='Back'?'B':'L'} ${q.price}</span>`).join('')}</span>`:''}${!quote&&!GUEST&&!isClosed(m)?(m.marketState?.status==='SUSPENDED'?'<small class="score-no-price susp-px" aria-label="Odds suspended">SUSPENDED</small>':'<small class="score-no-price" aria-label="Odds unavailable">—</small>'):''}</div>`;
  });
  const {crr,projection,chase,comparison}=scoreMetrics(m);
  const scoreText=r=>Number.isSafeInteger(r?.r)&&Number.isSafeInteger(r?.w)?`${r.r}-${r.w}`:'—';
  const mn=n=>Number.isFinite(n)?n.toFixed(2):'—';
  const runrates=underway?`<small class="compact-rates">CRR ${mn(crr)}${m.inn===1&&!isClosed(m)?' · RRR '+mn(chase?.rrr):''}</small>`:'';
  const left=chase?`<small class="compact-target">Target ${chase.target}</small><small class="compact-left">${chase.runsLeft} runs left${chase.ballsLeft===null?'':' · '+chase.ballsLeft+' balls left'}</small>`:'';
  const estimate=projection?`<small class="compact-projection">Projected target at ${projection.overs} ov: <b>${projection.target}</b></small>`:'';
  const same=comparison&&[0,1].includes(m.batFirst)?`<div class="same-ball-scores"><small>At ${ov(comparison.second.b)} overs</small><span>${esc(m.teams[m.batFirst].s||m.teams[m.batFirst].n)} <b>${scoreText(comparison.first)}</b></span><span>${esc(m.teams[1-m.batFirst].s||m.teams[1-m.batFirst].n)} <b>${scoreText(comparison.second)}</b></span></div>`:'';
  return `<div class="sbar compact-score" id="sb">
    ${sides[0]}<div class="compact-mid"><small>${esc((m.fmt||'').toUpperCase())}${current!==-1?' · '+esc(m.teams[current].s||'Batting'):''}</small>
      <div class="big">${underway?scoreText(s):'VS'}</div>${underway&&Number.isSafeInteger(s?.b)?`<small>${ov(s.b)} ov</small>`:''}${runrates}${left}${estimate}</div>${sides[1]}${same}${deskCrease(m)}</div>`;
}
// Desktop: batters (runs (balls) SR) on the left and the bowler (W-R (overs) ER) on the right, inside the score card
function deskCrease(m){
  if(!m||isClosed(m)||!m.started||/\btest\b/i.test(m.fmt??'')||![0,1].includes(m.inn)||![0,1].includes(m.batFirst))return '';
  const bat=(Array.isArray(m.batters)?m.batters:[]).filter(b=>b&&typeof b.name==='string'&&b.name).sort((a,b)=>Number(!!b.s)-Number(!!a.s)).slice(0,2);
  const bw=m.bowler&&typeof m.bowler.name==='string'&&m.bowler.name?m.bowler:null;
  if(!bat.length&&!bw)return '';
  const n=v=>Number.isFinite(+v)&&v!==null&&v!==''?+v:null;
  const short=x=>{const p=String(x).trim().split(/\s+/);return (p.length>1?p.at(-1):p[0]).toUpperCase();};
  const sr=b=>{const v=n(b.sr)??(n(b.b)?n(b.r)*100/n(b.b):null);return v===null?'—':Math.round(v);};
  const balls=o=>{const [w,f]=String(o??'0').split('.');return (+w||0)*6+(+f||0);};
  const er=b=>{const x=balls(b.o);return x?(n(b.r)*6/x).toFixed(2):'—';};
  return `<div class="desk-crease" aria-hidden="true"><div class="dc-bat">${bat.map(b=>`<span class="${b.s?'on':''}"><b>${esc(short(b.name))}${b.s?'*':''}</b> ${esc(n(b.r)??0)} (${esc(n(b.b)??0)}) <small>SR: ${sr(b)}</small></span>`).join('')}</div>
    <div class="dc-bowl">${bw?`<span><b>${esc(short(bw.name))}</b> ${esc(n(bw.w)??0)}-${esc(n(bw.r)??0)} (${esc(bw.o??0)})</span><span><small>ER: ${er(bw)}</small></span>`:''}</div></div>`;
}
// Batters and bowler now; delivery history stays in the single scoreboard ticker.
function creasePanel(m){
  if(!m||isClosed(m)||/\btest\b/i.test(m.fmt??'')||![0,1].includes(m.inn)||![0,1].includes(m.batFirst))return '';
  const bat=Array.isArray(m.batters)?m.batters.filter(b=>b&&typeof b.name==='string'&&b.name):[];
  const bowler=m.bowler&&typeof m.bowler.name==='string'&&m.bowler.name?m.bowler:null;
  if(!m.started||(!bat.length&&!bowler))return '';
  const bi=m.inn===0?m.batFirst:1-m.batFirst, batTeam=m.teams[bi], bowlTeam=m.teams[1-bi];
  const num=v=>Number.isFinite(+v)&&v!==null&&v!==''?+v:null;
  const sr=b=>{const v=num(b.sr)??(num(b.b)?num(b.r)*100/num(b.b):null);return v===null?'—':v.toFixed(2);};
  const order=[...bat].sort((a,b)=>Number(!!b.s)-Number(!!a.s));
  const batRow=b=>`<li class="crease-row${b.s?' on-strike':''}"><span class="crease-name">${esc(b.name)}${b.s?'<i class="strike-mark" aria-label="On strike">*</i>':''}</span><span class="crease-score"><b>${esc(num(b.r)??0)}</b> <small>(${esc(num(b.b)??0)})</small></span><small class="crease-stats">4s ${esc(num(b.f)??0)} · 6s ${esc(num(b.x)??0)} · SR ${esc(sr(b))}</small></li>`;
  return `<section class="crease-panel" aria-label="Batters and bowler">
    <div class="crease-grid">
      <div class="crease-side crease-bat"><h4><span class="bat-light" role="img" aria-label="Batting now"></span>${esc(batTeam?.s||batTeam?.n||'Batting')}<small>Batting</small></h4>
        <ul>${order.length?order.map(batRow).join(''):'<li class="crease-row crease-wait">Batters not listed yet</li>'}</ul></div>
      <div class="crease-side crease-bowl"><h4>${esc(bowlTeam?.s||bowlTeam?.n||'Bowling')}<small>Bowling</small></h4>
        <ul>${bowler?`<li class="crease-row"><span class="crease-name">${esc(bowler.name)}</span><span class="crease-score"><b>${esc(num(bowler.r)??0)}/${esc(num(bowler.w)??0)}</b> <small>(${esc(bowler.o??0)})</small></span><small class="crease-stats">Runs/Wickets (Overs)</small></li>`:'<li class="crease-row crease-wait">Bowler not listed yet</li>'}</ul></div>
    </div>
  </section>`;
}
function px(mk, ri, kind, v, sub, lv) {
  const M = pickMatch(), key = `${M.id}:${mk.key}:${ri}:${kind}:${lv || 0}`, old = lastPx[key]; lastPx[key] = v; const c = old == null || old === v ? '' : (v > old ? 'up' : 'dn');
  const selected = slip?.choice === key;
  return `<button class="px ${kind === 'back' || kind === 'yes' ? 'bk' : 'ly'} ${lv ? 'dim' : ''} ${c}" ${GUEST || M.susp || M.ended ? 'disabled' : ''} data-quote-choice="${esc(key)}" aria-pressed="${selected}" onclick="S.slipOpen('${mk.key}',${ri},'${kind}',${lv || 0})"><b>${v}</b><small>${sub || ''}</small></button>`;
}
const plOf = (mk, name) => MINE.filter(b => !b.st && b.mk === mk).reduce((a, b) => { const won = b.runner === name, back = b.kind === 'back', r = b.type === 'bm' ? b.rate / 100 : b.rate - 1; return a + (back ? (won ? b.stake * r : -b.stake) : (won ? -b.stake * r : b.stake)); }, 0);
function approvedIptvFrame(m) {
  return m?.iptvAvailable && !m.demo ? `<div class="tvbox"><iframe title="Match video" src="/match-video.html?id=${encodeURIComponent(m.id)}" allow="fullscreen; picture-in-picture" allowfullscreen></iframe></div>` : '';
}
/* Live TV guide: official broadcaster for the viewer's country and how the match was linked (filled in by the server). */
const WATCH = new Map();
function loadWatch(id) {
  const c = WATCH.get(id); if (c && (c.busy || Date.now() - c.at < 60e3)) return;
  WATCH.set(id, { ...(c || {}), busy: true, at: Date.now() });
  fetch('/api/watch-options?id=' + encodeURIComponent(id), { method: 'GET', cache: 'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null).then(data => {
    const before = JSON.stringify(c?.data ?? null); WATCH.set(id, { data, at: Date.now() });
    if (((st.tab === 'match' && CUR?.id === id)||(st.tab==='smatch'&&st.mid===id)) && JSON.stringify(data) !== before) render();
  });
}
function watchPanel(m) {
  if (!m || m.demo) return '';
  loadWatch(m.id);
  const d = WATCH.get(m.id)?.data; if (!d?.ok) return '';
  const off = d.official || [], ip = d.iptv || {}, yt = d.youtube || {};
  const chip = o => o.url ? `<a class="wt-chip ${esc(o.kind)}" href="${esc(o.url)}" target="_blank" rel="noopener noreferrer">${esc(o.name)} ↗</a>` : `<span class="wt-chip ${esc(o.kind)}">${esc(o.name)}</span>`;
  const rows = [...(ip.linked || []).map(e => `<li class="ok">${esc(e.name)} · ${e.healthy ? 'stream answers, plays here' : 'did not answer, skipped'}</li>`), ...(ip.rejected || []).map(e => `<li>${esc(e.name)} <small>${esc(e.host)}</small> · not linked: ${esc(e.reason)}</li>`)].join('');
  const yts = Object.entries(yt.channels || {}).map(([k, v]) => `<li>${esc(k)}: ${esc(v)}</li>`).join('');
  return `<div class="card form wt"><div class="wt-lb">Official broadcaster · India</div><div class="wt-off">${off.map(chip).join('') || '<span class="sub">No official broadcaster listed for this match yet.</span>'}</div>
  <details class="wt-how"${st.wtHow ? ' open' : ''} ontoggle="S.wtHow(this.open)"><summary>How this match was linked</summary><ol><li>Approved TV or official video set for this match</li><li>Official YouTube live from the sport's own channel</li><li>Free-TV channel run by its own broadcaster (checked every 10 min)</li></ol><p class="sub">No demo or test video is ever shown in a match.</p><div class="wt-lb">Official YouTube channels</div><ul>${yts || '<li>Checking…</li>'}</ul><div class="wt-lb">Free-TV playlists · ${ip.channels || 0} channels read</div><ul>${rows || '<li>No channel in the playlists matches this match.</li>'}</ul></details></div>`;
}
function liveTvScore(m) {   // batting side left, bowling side right
  const i = m.inn | 0, s = m.sc?.[i], bt = m.teams?.[i === 0 ? m.batFirst : 1 - m.batFirst], bw = m.teams?.[i === 0 ? 1 - m.batFirst : m.batFirst];
  if (!s || !bt || !bw) return null;
  const other = i ? m.sc[0] : null;
  return { left: { n: bt.s || bt.n, s: m.started ? `${s.r}-${s.w} (${ov(s.b)})` : '' }, right: { n: bw.s || bw.n, s: other ? `${other.r}-${other.w}` : '' }, live: !!(m.live && m.started && !m.ended), status: '' };
}
function sendLiveTvScore() {
  const sp = st.tab === 'smatch' && SMATCH?.teams, f = (st.tab === 'match' && CUR || sp) && document.querySelector?.('#view .tvauto iframe');
  if (!f?.contentWindow) return;
  const g = !sp && Array.isArray(CUR?.ballTimeline) ? CUR.ballTimeline[CUR.ballTimeline.length - 1] : null, lb = g?.balls?.[g.balls.length - 1];
  const last = lb ? { k: `${g.inning}-${g.over}-${g.balls.length}`, code: lb.code || '', result: lb.result || '' } : null;
  f.contentWindow.postMessage({ type: 'sena-score', bar: sp ? sportBar(SMATCH) : liveTvScore(CUR), last, sport: sp ? SMATCH.sport || '' : 'cricket' }, location.origin);
}
globalThis.addEventListener?.('message', e => { if (e.origin === location.origin && e.data?.type === 'sena-livetv-ready') sendLiveTvScore(); });
function officialBroadcast(m) {
  if (m?.demo || m?.id !== 'ykm529f2c07cb') return '';
  const url = 'https://www.fancode.com/cricket/tour/icc-cricket-world-cup-qualifiers-playoff-2026-20056915/matches/nepal-vs-kuwait-4251201/live-match-info';
  return `<div class="card form"><a class="btn ghost" href="${url}" target="_blank" rel="noopener noreferrer">Open on FanCode</a><p class="sub">Official match page · playback and access are handled by FanCode.</p></div>`;
}
let activeTvBox=null, nativeTvBox=null;
function finishTvFullView(box=activeTvBox){
  if(!box)return;
  box.classList.remove('is-theater');
  const control=box.querySelector('.match-tv-full');
  if(control){control.textContent='⛶ Full view';control.setAttribute('aria-pressed','false');}
  if(activeTvBox===box)activeTvBox=null;
  if(nativeTvBox===box){nativeTvBox=null;window.screen?.orientation?.unlock?.();}
}
async function tvFullView(control){
  const box=control.closest('.tvbox');
  if(!box?.querySelector('iframe'))return;
  if(activeTvBox===box){
    if(document.fullscreenElement===box)await document.exitFullscreen?.().catch(()=>{});
    finishTvFullView(box);return;
  }
  activeTvBox=box;box.classList.add('is-theater');
  control.textContent='× Exit full view';control.setAttribute('aria-pressed','true');
  if(!box.requestFullscreen)return;
  try{
    await box.requestFullscreen();
    if(activeTvBox!==box||document.fullscreenElement!==box)return;
    nativeTvBox=box;
    if(window.matchMedia?.('(pointer: coarse)').matches)await window.screen?.orientation?.lock?.('landscape');
  }catch{/* The in-page landscape player remains usable without browser fullscreen or rotation. */}
}
document.addEventListener?.('fullscreenchange',()=>{
  if(nativeTvBox&&document.fullscreenElement!==nativeTvBox)finishTvFullView(nativeTvBox);
});
document.addEventListener?.('keydown',e=>{
  if(e.key==='Escape'&&activeTvBox&&!document.fullscreenElement)finishTvFullView();
});
function matchTvDock(m, frame, placeholder){
  const player=frame?frame.replace(/^(<div class="tvbox[^"]*">)/,'$1<div class="tv-screen">')
    .replace('</iframe></div>','</iframe><button type="button" class="match-tv-full" aria-pressed="false" onclick="S.tvFullView(this)">⛶ Full view</button></div></div>'):'';
  return `<aside class="match-tv-dock${player?' is-playing':''}" data-tv-match="${esc(m.id)}" aria-label="Match Live TV"><div class="tvbar"><button class="match-tv-toggle" type="button" aria-label="Live TV" role="switch" aria-checked="${st.tv}" onclick="S.claimTv()"><span>📺 Live TV</span><span class="sw ${st.tv ? 'on' : ''}" aria-hidden="true"><i></i></span></button></div>${player||placeholder}</aside>`;
}
function ballTimelineV(m){
  const rows=Array.isArray(m.ballTimeline)?m.ballTimeline.filter(g=>Array.isArray(g?.balls)&&g.balls.length):[];
  const recent=Array.isArray(m.recentOvers)?m.recentOvers.filter(g=>Array.isArray(g?.balls)&&g.balls.length):[];
  const ballClass=new Set(['four','six','out','dot','wide','no-ball','extras']);
  const rawClass=x=>{const t=String(x).toLowerCase();return t==='w'||t==='wk'?'out':t==='4'?'four':t==='6'?'six':t==='0'?'dot':/wd|wide/.test(t)?'wide':/nb|no.ball/.test(t)?'no-ball':/lb|b$/.test(t)?'extras':'';};
  // each delivery is a round ball with its result inside; the over.ball number is its tooltip
  const ballText=r=>{const t=String(r).replace(/\s*·\s*/g,' ').trim();if(/^W\b/i.test(t)||t==='wk')return 'W';
    const x=/^(Wd|NB|LB|B)\b\s*\+?(\d*)/i.exec(t);if(!x)return t;const k=x[1].toLowerCase(),n=+x[2]||0;
    return k==='wd'?(n>1?n-1+'wd':'wd'):k==='nb'?(n>1?n-1+'nb':'nb'):(n||'')+k;};
  const ball=(result,code,label='')=>`<li class="timeline-ball ${ballClass.has(code)?'timeline-'+code:'timeline-runs'}"${label?` title="${esc(label)}" aria-label="${esc(label+': '+result)}"`:''}><b>${esc(ballText(result))}</b></li>`;
  const divider=g=>g.complete?`<span class="timeline-end" role="separator" aria-label="End of over ${esc(g.over)}" title="End of over ${esc(g.over)}">│</span>`:'';
  // after each over: that over's own runs (and wickets) in brackets, the team total at the end of the over under it
  const score=g=>g.score?`<span class="timeline-over-sum"><b class="timeline-over-score">(${esc(g.score)})</b>${g.total?`<small class="timeline-over-total">${esc(String(g.total).replace('-','/'))}</small>`:''}</span>`:'';
  const group=(name,balls,extra='')=>`<div class="timeline-over"><span class="timeline-over-label">${name}</span><ol>${balls}</ol>${extra}</div>`;
  const allScores=Array.isArray(m.overScores)?m.overScores:[];
  const currentScore=g=>g.stage==='super'?{}:allScores.find(r=>r.inning===g.inning&&r.over===g.over)??(g.inning===m.inn+1?recent.find(r=>r.over===g.over)??{}:{});
  let content=rows.map(g=>group(`${g.stage==='super'?'Super Over · ':''}Innings ${esc(g.inning)} · Over ${esc(g.over)}`,g.balls.map(b=>ball(b.result,b.code,b.label)).join(''),score(currentScore(g))+divider(g))).join('');
  if(!content&&recent.length)content=recent.map((g,i)=>group('Over '+esc(g.over),g.balls.map(x=>ball(x,rawClass(x))).join(''),score(g)+(i<recent.length-1?divider({...g,complete:true}):''))).join('');
  if(!content&&Array.isArray(m.strip)&&m.strip.length)content=group('Recent balls',m.strip.map(x=>ball(x,rawClass(x))).join(''));
  if(!content)content=`<span class="timeline-empty">${m.started?'No verified deliveries in the feed.':'Waiting for the first recorded ball.'}</span>`;
  return `<section class="ball-timeline" aria-label="Ball by ball" tabindex="0" data-timeline-match="${esc(m.id)}">${content}</section>`;
}
// Preserve an older-over view across live score refreshes; follow the newest ball only when already at the right edge.
let ballTimelineDrag=null;
function captureBallTimeline(el){
  if(!el?.dataset?.timelineMatch)return null;
  const max=Math.max(0,el.scrollWidth-el.clientWidth),left=Math.max(0,el.scrollLeft);
  return {mid:el.dataset.timelineMatch,left,atEnd:max-left<=12,dragging:ballTimelineDrag?.mid===el.dataset.timelineMatch};
}
function restoreBallTimeline(el,saved){
  if(!el?.dataset?.timelineMatch)return;
  const max=Math.max(0,el.scrollWidth-el.clientWidth),same=saved?.mid===el.dataset.timelineMatch;
  if(!same){el.scrollLeft=max;return;}
  const left=Math.min(saved.left,max);el.scrollLeft=left;
  if(saved.dragging)el.classList?.add('timeline-dragging');
  if(saved.atEnd&&!saved.dragging&&max>left){
    if(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches||!el.scrollTo)el.scrollLeft=max;
    else el.scrollTo({left:max,behavior:'smooth'});
  }
}
function startBallTimelineDrag(e){
  if(e.pointerType!=='mouse'||e.button!==0)return;
  const el=e.target?.closest?.('.ball-timeline');
  if(!el||el.scrollWidth<=el.clientWidth)return;
  ballTimelineDrag={mid:el.dataset.timelineMatch,pointerId:e.pointerId,x:e.clientX,left:el.scrollLeft};
  el.classList?.add('timeline-dragging');e.preventDefault();
}
function moveBallTimelineDrag(e){
  const d=ballTimelineDrag;if(!d||d.pointerId!==e.pointerId)return;
  const el=document.querySelector('.ball-timeline');
  if(!el||el.dataset?.timelineMatch!==d.mid){ballTimelineDrag=null;return;}
  el.scrollLeft=d.left+d.x-e.clientX;e.preventDefault();
}
function endBallTimelineDrag(e){
  if(!ballTimelineDrag||e.pointerId!==undefined&&e.pointerId!==ballTimelineDrag.pointerId)return;
  document.querySelector('.ball-timeline')?.classList?.remove('timeline-dragging');ballTimelineDrag=null;
}
document.addEventListener?.('pointerdown',startBallTimelineDrag);
document.addEventListener?.('pointermove',moveBallTimelineDrag);
document.addEventListener?.('pointerup',endBallTimelineDrag);
document.addEventListener?.('pointercancel',endBallTimelineDrag);
window.addEventListener?.('blur',endBallTimelineDrag);
function matchOddsStatus(m){
  // Demo odds: the panel only appears to say why the market is suspended (ball running, review, management)
  if(!['exchange','demo'].includes(m.oddsSource)||isClosed(m)||m.oddsSource==='demo'&&!m.susp&&!m.rateSuspended&&m.marketState?.status!=='SUSPENDED')return '';
  const scoreOnly=/\btest\b/i.test(m.fmt), fresh=freshExchange(m);
  if(!scoreOnly&&((!GUEST&&mayPick(m)&&m.markets?.some(mk=>mk.type==='odds'&&mk.run?.length))||(GUEST&&fresh&&!m.susp)))return '';
  const state=matchOddsRefresh?.mid===m.id?matchOddsRefresh:null;
  const cooling=Number.isFinite(state?.retryAt)&&state.retryAt>Date.now();
  const note=scoreOnly?'Test Match · Score view only.':GUEST?'Sign in to check live rates.':
    m.rateSuspended?'Placement is suspended by management.':m.marketState?.status==='SUSPENDED'?suspendNote(m.marketState):m.susp?'Placement is temporarily suspended.':
    state?.message||'No live Back/Lay rate from the exchange for this match right now. Points placement opens when a fresh rate arrives.';
  const when=cooling?'<small class="sub"> Next refresh '+esc(mcDate(state.retryAt,{hour:'numeric',minute:'2-digit'}))+' IST.</small>':'';
  const held=m.rateSuspended||m.marketState?.status==='SUSPENDED', tech=m.marketState?.reason==='TECHNICAL';
  // Last captured prices kept greyed (feed limit, slow plan): a fresh rate can still be asked for
  const paused=!m.rateSuspended&&m.marketState?.reason==='EXCHANGE_SUSPENDED'&&m.marketState?.label==='Rates paused';
  const reason=m.rateSuspended?'Management':m.marketState?.label;
  return `<section class="match-odds-status${held?' market-held':''}${tech?' market-tech':''}" id="match-odds-status" aria-label="Match odds status" data-market-status="${esc(m.marketState?.status||'')}" data-suspend-reason="${esc(m.rateSuspended?'MANAGEMENT':m.marketState?.reason||'')}">
    <div class="match-odds-copy"><b>Match Odds · ${held||m.susp?'Suspended':scoreOnly?'Score view':GUEST?'Sign in to view':'No live rates'}</b>${held&&reason?` <span class="susp-reason">${esc(reason)}</span>`:''}<p role="status">${esc(note)}${when}</p></div>
    ${m.oddsSource!=='demo'&&!scoreOnly&&!fresh&&(!held||paused)&&!GUEST&&ME?.role==='user'&&!state?.uncovered?`<button type="button" class="mini-btn" onclick="S.refreshMatchOdds()" ${cooling||state?.busy?'disabled':''}>${state?.busy?'Checking odds…':'Refresh match odds'}</button>`:''}</section>`;
}
function suspendNote(state){
  return ({BALL_RUNNING:'Ball running. Match Odds reopen after the delivery.',WICKET:'Wicket. Match Odds reopen when the next batter is in.',REVIEW:'Third umpire review in progress.',RAIN:'Play stopped for rain or weather.',INNINGS_BREAK:'Innings break.',TECHNICAL:'Technical issue with the live score. Points placed during the issue are returned in full.',MANAGEMENT:'Placement is suspended by management.'})[state?.reason]||'Placement is temporarily suspended.';
}
async function refreshMatchOdds(){
  const mid=CUR?.id,epoch=sessionEpoch;
  if(!TOKEN||ME?.role!=='user'||st.tab!=='match'||!mid||isClosed(CUR)||matchOddsRefresh?.busy||
     (matchOddsRefresh?.mid===mid&&matchOddsRefresh.retryAt>Date.now()))return;
  const task={mid,busy:true,message:''};matchOddsRefresh=task;render();
  try{
    const data=await api('/api/market-odds?'+new URLSearchParams({mid,refresh:'1'}));
    if(matchOddsRefresh!==task||sessionEpoch!==epoch||st.mid!==mid)return;
    const row=data.matches?.find(x=>x.id===mid);
    task.retryAt=data.retryAt;
    task.uncovered=data.configured===false||!row;
    task.message=data.configured===false?'The live odds feed is not enabled.':
      !row?'Verified exchange odds are not available for this match.':
      row.runners?'Rates refreshed. Checking availability…':'The provider has no fresh Back/Lay pair for this match.';
    await loadMatch();
    if(matchOddsRefresh===task&&CUR?.id===mid&&!freshExchange(CUR)&&row?.runners)task.message='No selectable Back/Lay rates right now.';
  }catch(e){
    if(matchOddsRefresh===task)task.message='Could not refresh match odds. Try again.';
  }finally{
    task.busy=false;
    if(matchOddsRefresh===task&&sessionEpoch===epoch&&st.mid===mid&&st.tab==='match')render();
  }
}
function match() {
  const m = CUR; if (!m) return `<button class="back" onclick="S.go('home')">‹ Back</button><div class="card empty">Loading match…</div>`;
  // Super Admin: declare each Fancy line's final runs (or void it); open points on that line settle at once
  const fancyDeclareBox=mm=>{const list=mm.fancyDeclare;if(!Array.isArray(list)||!list.length)return '';
    return `<div class="mk fancy-declare"><div class="mkh">Declare Fancy results<small>Super Admin</small></div>${list.map(g=>`<div class="fd-row"><div class="n">${esc(g.name)}<small>${g.open} open · ${fmt(g.points)} pts${g.settled?' · '+g.settled+' settled':''}</small></div>${g.result?`<b class="fd-done">${g.result.void?'Void':'Runs '+g.result.runs}</b>`:`<input class="fd-runs" inputmode="numeric" placeholder="Runs" aria-label="Final runs for ${esc(g.name)}" data-fd="${esc(g.key)}"><button type="button" class="mini-btn" onclick="S.fancyDeclare('${esc(mm.id)}','${esc(g.key)}',false)">Declare</button><button type="button" class="mini-btn" onclick="S.fancyDeclare('${esc(mm.id)}','${esc(g.key)}',true)">Void</button>`}</div>`).join('')}</div>`;};
  let h = `<button class="back" onclick="S.go('home')">‹ ${esc(m.league)}</button><div class="mtitle">${esc(m.teams[0].n)} v ${esc(m.teams[1].n)}</div>` + upcomingScheduleMeta(m) + (/\btest\b/i.test(m.fmt)?'<div class="card score-test-board">'+esc(line(m)||'Innings scores unavailable')+scoreBannerHTML(m)+'</div>':sbar(m,true)) + (/\btest\b/i.test(m.fmt)?ballTimelineV(m):'<div class="timeline-wrap">'+ballTimelineV(m)+scoreBannerHTML(m)+'</div>') + creasePanel(m) + `<div class="status">${esc(m.status)}</div>`;
  h+=matchOddsStatus(m);
  if(ME?.role==='user'&&!isClosed(m)){
    const rows=matchOutcomePreview(MINE.filter(b=>b.mid===m.id),m.teams.map(t=>t.n));
    h+=teamOutcomePanel(rows.map(({team,placed,userNet})=>({team,placed,net:userNet})),false);
  }
  if(oddsChangeNoticeId===m.id)h+='<p id="odds-change-notice" class="odds-change-notice" role="status">'+ODDS_CHANGED_NOTICE+'</p>';
  if(m.resultSource && /^https:\/\/(?:www\.)?(?:cricket\.com\.au|icc-cricket\.com|bcci\.tv)\//i.test(m.resultSource)) h += `<p><a href="${esc(m.resultSource)}" target="_blank" rel="noopener noreferrer">Official result</a></p>`;
  if(isClosed(m)) return h + '<div class="card empty">' + (isResult(m) ? 'Match finished. Odds closed.' : 'Odds closed. Awaiting the official result.') + '</div>' + (ME?.role==='user' ? matchReceipts(m) : '') + fancyDeclareBox(m);
  if (/\btest\b/i.test(m.fmt)) return h + '<div class="card empty">Test Match · Score view only</div>';
  if(GUEST) h += '<div class="lim">Guest preview · 1,000 demo points · Read only</div>';
  if(ME?.role==='user') h += `<div class="lim">Available points: <b>${fmt(ME.pts)}</b></div>` + matchReceipts(m);
  let frame='', placeholder='', tvLinks='';
  const virtualButton=m.live&&m.started&&!isClosed(m)?'<button class="btn ghost" onclick="S.showVirtual()">Open Virtual Live</button>':'';
  if(st.tv){
    if(!m.demo)loadWatch(m.id);
    const iptv=approvedIptvFrame(m), official=iptv?'':officialBroadcast(m);
    const vid=!m.demo&&/^[\w-]{11}$/.test(m.tvVideoId||'')?m.tvVideoId:null;
    if(iptv)frame=iptv;
    else if(vid){
      frame=`<div class="tvbox"><iframe title="Official match broadcast" src="https://www.youtube-nocookie.com/embed/${vid}?playsinline=1" allow="encrypted-media; picture-in-picture; fullscreen" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe></div>`;
      tvLinks+=`<p class="sub">Official video · <a href="https://www.youtube.com/watch?v=${vid}" target="_blank" rel="noopener noreferrer">Watch on YouTube</a></p>`;
    }else if(official)tvLinks+=official;
    else if(virtualButton&&st.virtual){
      frame=`<div class="tvbox"><iframe title="Scoring Heroes Virtual Live" src="https://scoring-heroes-api.onrender.com/virtual-live.html?id=${encodeURIComponent(m.id)}&lang=en" allow="autoplay; fullscreen" allowfullscreen></iframe></div>`;
      tvLinks+='<p class="sub">Virtual Live · simulation, not match footage.</p>';
    }else if(!m.demo){   // licensed video when there is one; otherwise Sena Bhai's own animated live score, drawn from the real score (never a test video)
      frame=`<div class="tvbox tvauto"><iframe title="Live TV" src="/live-tv.html?id=${encodeURIComponent(m.id)}&sport=cricket" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe></div>`;
      if(!WATCH.get(m.id)?.data?.play?.length)tvLinks+='<p class="sub">No authorized TV stream is attached to this match. Live TV shows the animated live score.</p>';
      if(virtualButton)tvLinks+='<p class="sub">'+virtualButton+'</p>';
    }else placeholder='<div class="card empty">No authorized TV stream is attached to this match.'+(virtualButton?'<br>'+virtualButton:'')+'</div>';
    tvLinks+=watchPanel(m);
  }
  // Fancy / Session lines from the exchange feed: shown read-only when this viewer cannot place
  const fancyBox=mm=>{const f=mm.fancy;if(!f||!Array.isArray(f.rows))return '';
    if(!f.rows.length)return `<div class="mk fancy-view"><div class="mkh">Fancy / Session<small>${f.state==='error'?'Fancy lines not available from the exchange right now':'No fancy lines open right now'}</small></div></div>`;
    return `<div class="mk fancy-view"><div class="mkh">Fancy / Session<small>Live lines · view only</small></div><div class="fhd"><span>Session</span><span class="no">NO</span><span class="yes">YES</span></div>${f.rows.map(r=>`<div class="run ${r.susp?'susp':''}"${r.susp?` data-susp-label="${esc(String(r.status||'Suspended').toUpperCase())}"`:''}><div class="n">${esc(r.n)}${r.susp&&r.status?`<small class="fancy-state">${esc(r.status)}</small>`:''}</div><div class="fx no"><b>${r.no??'—'}</b><small>${r.noRate??''}</small></div><div class="fx yes"><b>${r.yes??'—'}</b><small>${r.yesRate??''}</small></div></div>`).join('')}</div>`;};
  const view=details=>matchTvDock(m,frame,placeholder)+'<div class="match-tv-details">'+details+tvLinks+'</div>';
  const lockedMarkets=!GUEST&&ME?.role==='user'&&(m.markets??[]).length>0&&!isClosed(m)&&(freshExchange(m)||m.heldOdds===true||m.susp);
  if (m.oddsSource==='exchange'&&(GUEST||!mayPick(m)&&!lockedMarkets)) return view(h+(GUEST&&freshExchange(m)&&!m.susp?reviewOdds(m,'exchange'):'')+fancyBox(m)+fancyDeclareBox(m));

  h += m.oddsSource==='exchange'?'<p class="sub">Verified market rates · points only</p>':'<p class="sub" aria-label="Demo odds">Demo odds</p>';
  // Cash out on each Match Odds / Bookmaker header: purple with no bet, green when it locks a profit, red when it locks a loss
  const cashoutButton = mk => { if (GUEST || ME?.role !== 'user' || !['mo','sbbm','bm'].includes(mk.key)) return '';
    const cv = cashoutValue(MINE, mk.key, m.teams.map(t => t.n), n => mk.run.find(r => r.n === n)?.l?.[0]);
    if (!cv) return `<button type="button" class="cashout none" disabled>Cashout</button>`;
    const tone = cv.value > 0 ? 'up' : cv.value < 0 ? 'down' : 'even';
    return `<button type="button" class="cashout ${tone}" ${m.susp ? 'disabled' : ''} onclick="S.cashout('${esc(m.id)}','${mk.key}',${cv.value})">Cashout ${cv.value > 0 ? '+' : cv.value < 0 ? '−' : ''}${fmt(Math.abs(cv.value))}</button>`; };
  const suspLabel = String(m.marketState?.status === 'SUSPENDED' && m.marketState?.label ? m.marketState.label : 'Suspended').toUpperCase();
  for (const mk of m.markets ?? []) {
    const off = m.susp;
    if (mk.type === 'fancy') { h += `<div class="mk${mk.exchange ? ' fancy-pick' : ''}"><div class="mkh">${mk.name}<small>${mk.exchange ? 'Live lines · rate per 100' : 'Even points · 1:1'}</small></div><div class="fhd"><span>Session</span><span class="no">NO</span><span class="yes">YES</span></div>`; mk.run.forEach((r, ri) => { h += `<div class="run ${off || r.susp ? 'susp' : ''}"${off || r.susp ? ` data-susp-label="${esc(off ? suspLabel : (r.status || 'SUSPENDED'))}"` : ''}><div class="n">${esc(r.n)}${r.susp && r.status ? `<small class="fancy-state">${esc(r.status)}</small>` : ''}</div>${r.no == null ? '<span></span>' : px(mk, ri, 'no', r.no, mk.exchange ? String(r.noRate ?? 100) : '100')}${r.yes == null ? '<span></span>' : px(mk, ri, 'yes', r.yes, mk.exchange ? String(r.yesRate ?? 100) : '100')}</div>`; }); h += '</div>'; continue; }
    const depth = mk.type === 'odds' && m.oddsSource === 'exchange' && mk.run.some(r => r.depth);
    const d = mk.type === 'odds' && m.oddsSource !== 'exchange' || depth;
    const vol = n => !Number.isFinite(n) ? '' : n >= 1e5 ? (n / 1e5).toFixed(1) + 'L' : n >= 1000 ? (n / 1000).toFixed(1) + 'K' : String(Math.round(n));
    const lvl = (r, kind, i) => (kind === 'back' ? r.depth?.b : r.depth?.l)?.[i] ?? null;
    const depthCell = (r, kind, i) => { const x = lvl(r, kind, i); return `<span class="px ${kind === 'back' ? 'bk' : 'ly'} dim depth-cell" aria-hidden="true"><b>${x ? x[0] : ''}</b><small>${x ? vol(x[1]) : ''}</small></span>`; };
    h += `<div class="mk"><div class="mkh">${mk.name}<span class="mkh-right">${cashoutButton(mk)}<small>${mk.type === 'bm' ? 'Rate per 100 · ' : ''}Min 1 · Max 5,00,000</small></span></div><div class="mkhd ${d ? 'd' : ''}"><span></span>${d ? '<span></span><span></span>' : ''}<span class="hb">BACK</span><span class="hl">LAY</span>${d ? '<span></span><span></span>' : ''}</div>`;
    mk.run.forEach((r, ri) => { const has = MINE.some(b => !b.st && b.mk === mk.key), pl = plOf(mk.key, r.n);
      h += `<div class="run ${d ? 'd' : ''} ${off || r.susp ? 'susp' : ''}"${off || r.susp ? ` data-susp-label="${esc(suspLabel)}"` : ''}><div><div class="n">${esc(r.n)}</div>${has ? `<div class="pnl ${pl >= 0 ? 'pos' : 'neg'}">${pl >= 0 ? '+' : ''}${fmt(pl)}</div>` : ''}<div class="draft-outcome" data-draft-market="${esc(mk.key)}" data-draft-runner="${esc(r.n)}">${draftOutcomeBadge(mk.key,r.n)}</div></div>` + (depth ? depthCell(r, 'back', 2) + depthCell(r, 'back', 1) : d ? px(mk, ri, 'back', r.b[2], '', 2) + px(mk, ri, 'back', r.b[1], '', 1) : '') + px(mk, ri, 'back', r.b[0], depth ? vol(lvl(r, 'back', 0)?.[1]) : undefined) + px(mk, ri, 'lay', r.l[0], depth ? vol(lvl(r, 'lay', 0)?.[1]) : undefined) + (depth ? depthCell(r, 'lay', 1) + depthCell(r, 'lay', 2) : d ? px(mk, ri, 'lay', r.l[1], '', 1) + px(mk, ri, 'lay', r.l[2], '', 2) : '') + `</div>`; });
    h += '</div>';
  }
  return view(h+((m.markets??[]).some(x=>x.key==='sbf')?'':fancyBox(m))+fancyDeclareBox(m));
}
const pointSign = n => !Number.isFinite(n) ? '—' : (n>0?'+':n<0?'−':'')+fmt(Math.abs(n))+' pts';
const pointTone = n => n>0?'pos':n<0?'neg':'neutral';
function receiptCard(b, matchName=false, ended=false) {
  const p=pointReceipt(b);
  if(!p)return !matchName?'':`<article class="placed-point-card"><div class="placed-title"><strong>${esc(b.runner||b.mkName||'Selection not recorded')}</strong><span class="placed-status">${esc(b.st||'Open')}</span></div><p class="sub">${esc(b.match||'Match not recorded')}${Number.isFinite(b.at)?' · '+esc(ledgerTime(b.at)):''}</p><p>${Number.isFinite(b.stake)?fmt(b.stake)+' points placed':'Points not recorded'}</p></article>`;
  const status=b.st==='void'&&b.voidReason==='TECHNICAL'?'Void · Technical issue · points returned':b.st?p.status:ended?'Awaiting settlement':'Open';
  const locked=p.stake===p.risk?-p.stake:p.stake;
  return `<article class="placed-point-card" data-point-id="${esc(b.id)}">
    <div class="placed-title"><span class="tag ${b.kind==='back'||b.kind==='yes'?'b':'l'}">${esc(b.kind.toUpperCase())}</span><strong>${esc(b.type==='fancy'?(b.mkName||b.runner):b.runner)}</strong><span class="placed-status">${status}</span></div>
    <p class="sub">${matchName?esc(b.match)+' · ':''}${b.type==='fancy'?'':esc(b.mkName??'Match Odds')+' · '}${esc(b.type==='fancy'?p.rate:'Rate '+p.rate)}${matchName&&Number.isFinite(b.at)?' · '+esc(ledgerTime(b.at)):''}</p>
    <dl class="placed-figures">
      <div><dt>Points placed</dt><dd><b class="neg">${locked<0?pointSign(locked):fmt(locked)+' pts'}</b></dd></div>
      ${p.risk!==null&&p.risk!==p.stake?`<div><dt>At risk</dt><dd><b class="neg">${pointSign(-p.risk)}</b></dd></div>`:''}
      <div><dt>${b.st?'Result net':'Extra if selection wins'}</dt><dd><b class="${pointTone(b.st?p.net:p.possible)}">${pointSign(b.st?p.net:p.possible)}</b></dd></div>
      ${Number.isFinite(b.placedBalanceAfter)?`<div><dt>Balance after placing</dt><dd>${fmt(b.placedBalanceAfter)} pts</dd></div>`:''}
      ${b.st&&Number.isFinite(b.settledBalanceAfter)?`<div><dt>Balance after result</dt><dd>${fmt(b.settledBalanceAfter)} pts</dd></div>`:''}
    </dl>
  </article>`;
}
function receiptGroups(records, opts={}) {
  const titled=(title,subset)=>subset.length?`<section class="placed-group"><h3>${title}</h3>${subset.map(b=>receiptCard(b,opts.includeMatch,opts.ended)).join('')}</section>`:'';
  const valid=(opts.includeMatch?records:records.filter(pointReceipt)).slice().sort((a,b)=>(b.at||0)-(a.at||0));
  return titled('Match points',valid.filter(b=>b.type!=='fancy'))+titled('Fancy / Session',valid.filter(b=>b.type==='fancy'));
}
function matchReceipts(m){
  if(GUEST||ME?.role!=='user')return '';
  const records=MINE.filter(b=>b.mid===m.id);
  const history=`<button type="button" class="mini-btn" data-history-match="${esc(m.id)}" onclick="S.matchHistory(this.dataset.historyMatch)">Match History</button>`;
  if(!records.length)return `<div class="mc-shortcuts">${history}</div>`;
  const scenarios=m.ended||m.marketClosed||records.some(b=>b.drawListed||b.runner==='Draw')?[]:matchPointScenarios(records,m.teams.map(t=>t.n));   // the preview has no Draw outcome, so it is left out where a Draw was listed
  const preview=scenarios.length?`<details class="card cashout-preview"><summary>Cash Out preview · points only</summary>
    <p class="sub">Net from your open match selections if either team wins. Fancy is separate. Viewing does not change points. ${scenarios[0].net===scenarios[1].net?'Both outcomes are already equal.':'The two outcomes are not yet equal.'}</p>
    <dl class="placed-figures">${scenarios.map(x=>`<div><dt>If ${esc(x.team)} wins</dt><dd><b class="${pointTone(x.net)}">${pointSign(x.net)}</b></dd></div>`).join('')}</dl></details>`:'';
  return `<section class="match-placed" aria-labelledby="match-placed-title"><h2 id="match-placed-title" tabindex="-1">Your points on this match</h2>${history}${receiptGroups(records,{ended:m.ended||m.marketClosed})}${preview}</section>`;
}
let BETS = [], BOARD = [], ADM = null, NEWCRED = null, PW_LATER = false;
let BETS_PAGE={}, betsRequest=0;
const istDate=(days=0)=>new Date(Date.now()+19800000+days*86400000).toISOString().slice(0,10);
function localHistoryDefaults(){return {from:istDate(-9),to:istDate(),mid:'',matches:[]};}
async function bets(older=false,query=null) {
  if(ME?.role!=='user')return;
  const filter=st.betFilter||'all', before=older?BETS_PAGE.next:null;
  if(older&&(!before||BETS_PAGE.busy||BETS_PAGE.filter!==filter))return;
  const epoch=sessionEpoch,seq=++betsRequest;
  const current={...localHistoryDefaults(),...BETS_PAGE,...(query||{})};
  if(!older)BETS=[];
  BETS_PAGE={...current,filter,next:before,busy:true,error:''};
  if(st.tab==='bets')render();
  try {
    // Match History from a match page: that match's bets only, all dates, no date range
    const params=current.matchOnly?new URLSearchParams({filter,limit:'300'}):new URLSearchParams({filter,from:current.from,to:current.to,limit:'100'});
    if(current.mid)params.set('mid',current.mid);
    if(before)params.set('before',before);
    const j=await api('/api/mybets?'+params);
    if(epoch!==sessionEpoch||seq!==betsRequest||!ME)return;
    BETS=older?[...BETS,...j.bets.filter(b=>!BETS.some(p=>p.id===b.id))]:j.bets;
    ME=j.me;
    const matches=j.matches||[];
    const chosen=current.mid&&current.matches?.find(m=>m.id===current.mid);
    if(chosen&&!matches.some(m=>m.id===chosen.id))matches.unshift(chosen);
    BETS_PAGE={...current,from:j.from??current.from,to:j.to??current.to,matches,filter,next:current.matchOnly?null:j.nextBefore,busy:false,error:''};
  }catch(e){
    if(epoch!==sessionEpoch||seq!==betsRequest||!ME)return;
    BETS_PAGE={...current,filter,next:before,busy:false,error:e.message};
  }
  if(st.tab==='bets')render();
}
S.moreBets=()=>void bets(true);
S.refreshBets=()=>void bets();
S.historyDates=e=>{e.preventDefault();void bets(false,{from:$('#bets-from').value,to:$('#bets-to').value,mid:$('#bets-mid').value});};
S.historyRecent=()=>void bets(false,localHistoryDefaults());
S.matchHistory=mid=>{
  if(ME?.role!=='user')return;
  const chosen=CUR?.id===mid?CUR.teams?.map(t=>t.n).join(' vs '):null;
  const time=CUR?.id===mid?mcTime(CUR):0, defaults=localHistoryDefaults();
  const playedDay=time?new Date(time+19800000).toISOString().slice(0,10):'';
  if(playedDay>=istDate(-365)&&playedDay<defaults.from){
    const before=new Date(time+19800000-9*86400000).toISOString().slice(0,10);
    defaults.from=before<istDate(-365)?istDate(-365):before;defaults.to=playedDay;
  }
  BETS_PAGE={...defaults,mid,matchOnly:true,matchName:chosen||mid,matches:[{id:mid,name:chosen||mid}]};
  go('bets','all');
};
async function board() { try { BOARD = (await api('/api/leaderboard')).top; render(); } catch { } }
function betsV(){
  const o=BETS.filter(b=>!b.st),d=BETS.filter(b=>b.st);
  const mode=st.betFilter||'all';
  const filters=`<div class="mc-shortcuts" aria-label="Bet history filters">${[['all','All'],['open','Unsettled'],['settled','Settled']].map(([id,name])=>`<button type="button" aria-pressed="${mode===id}" onclick="S.go('bets','${id}')">${name}</button>`).join('')}</div>`;
  const datesState={...localHistoryDefaults(),...BETS_PAGE};const oldest=istDate(-365),today=istDate();
  const options=[...(datesState.matches||[])];if(datesState.mid&&!options.some(m=>m.id===datesState.mid))options.unshift({id:datesState.mid,name:datesState.mid});
  const dates=`<form class="form" onsubmit="S.historyDates(event)"><div class="ledger-dates"><div><label for="bets-from">From</label><input type="date" id="bets-from" value="${esc(datesState.from)}" min="${oldest}" max="${today}" required></div><div><label for="bets-to">To</label><input type="date" id="bets-to" value="${esc(datesState.to)}" min="${oldest}" max="${today}" required></div></div>
    <label for="bets-mid">Match</label><select id="bets-mid"><option value="">All matches</option>${options.map(m=>`<option value="${esc(m.id)}"${m.id===datesState.mid?' selected':''}>${esc(m.name)}</option>`).join('')}</select>
    <button class="btn" type="submit">Show history</button> <button class="btn ghost" type="button" onclick="S.historyRecent()">Last 10 days</button><p class="sub">IST · Up to 360 days per search · 100 records per page</p></form>`;
  const paging=BETS_PAGE.busy?'<p role="status" class="sub">Loading history…</p>':BETS_PAGE.error?`<p role="alert" class="err">${esc(BETS_PAGE.error)} <button class="mini-btn" onclick="S.refreshBets()">Refresh history</button></p>`:BETS_PAGE.next?'<button type="button" class="btn ghost" onclick="S.moreBets()">Load older bets</button>':'';
  const head=datesState.matchOnly?`<div class="match-history-head"><button type="button" class="back" onclick="S.open('${esc(datesState.mid)}')">‹ Back to match</button><h2>Match History</h2><p class="sub">${esc(datesState.matchName||'')} · every bet on this match</p></div>`:dates;
  if(!BETS.length&&(BETS_PAGE.busy||BETS_PAGE.error))return head+filters+paging;
  return head+filters+(mode!=='settled'? `<h2>Open bets (${o.length})</h2>${receiptGroups(o,{includeMatch:true})||'<div class="card empty">No open bets</div>'}`:'')
   +(mode!=='open'?`<h2>Settled (${d.length})</h2>${receiptGroups(d,{includeMatch:true})||'<div class="card empty">Nothing settled yet</div>'}`:'')+paging;
}
function boardV() { const net = ME.won - ME.lost;
  return `${ME.role!=='user'?'':`<h2>My points</h2><div class="card"><table><tr><td>${esc(ME.name)} (${esc(ME.id)})</td><td><b style="color:var(--gold)">${fmt(ME.pts)}</b></td></tr><tr><td>In open bets</td><td>${fmt(ME.exposure)}</td></tr><tr><td>Won / Lost</td><td><span class="pos">+${fmt(ME.won)}</span> / <span class="neg">-${fmt(ME.lost)}</span></td></tr><tr><td>Net</td><td class="${net >= 0 ? 'pos' : 'neg'}">${net >= 0 ? '+' : ''}${fmt(net)}</td></tr></table></div>`}
  <h2>Leaderboard</h2><div class="card">${BOARD.length ? `<table><tr><th>#</th><th>Player</th><th>Points</th><th>Net</th></tr>${BOARD.map((u, i) => `<tr${u.id === ME.id ? ' style="background:#2b1250"' : ''}><td>${i + 1}</td><td>${esc(u.name)}</td><td>${fmt(u.pts)}</td><td class="${u.net >= 0 ? 'pos' : 'neg'}">${u.net >= 0 ? '+' : ''}${fmt(u.net)}</td></tr>`).join('')}</table>` : '<div class="empty">Loading…</div>'}</div>
  <div class="form"><b>Change my password</b><div class="two" style="margin-top:8px">${passwordInput('op','placeholder="Old password" autocomplete="current-password"')}${passwordInput('np','placeholder="New password" autocomplete="new-password"')}</div><p class="sub">At least ${ME.role === 'user' ? 6 : 10} characters, including a capital letter and a number.</p><div class="err" id="perr"></div><button class="btn" onclick="S.adm.pw()">Save</button> <button class="btn ghost" onclick="S.logout()">Logout</button></div>`; }
function rulesV() { return `${playerHelplineMarkup()}${webAppInstall()}<div class="lock"><div>🔒</div><div><b>Free points only.</b> Your Admin adds demo points to your ID. No one can buy, sell, withdraw or transfer points. Points have no cash value.</div></div>
  <div class="card" style="padding:12px 14px"><div class="rules"><h2>How it works</h2><ul>
  <li><b>Back</b> = you think it will happen. Win: points × (odds − 1).</li><li><b>Lay</b> = you think it will not happen. Risk: points × (odds − 1). Win: your points.</li>
  <li><b>Bookmaker</b> rates are per 100 points: back 45 with 100 points wins 45.</li><li><b>Fancy / Session</b>: YES wins if runs reach the line, NO wins if they stay below. Even points (1:1).</li>
  <li>Rates move with the real live score. Match Odds suspend for a few seconds on every ball, longer for a wicket, a third umpire review, rain or a new innings.</li><li>If the live score feed stops or the score is corrected, the market is suspended and points placed on the wrong or delayed score are voided and returned in full.</li>
  <li>Match bets settle at the official result; sessions settle when that over is done; a tie, no result or abandoned match returns match bets.</li>
  <li>Only your available demo-point balance controls what you can use.</li></ul>
  <p>A free prediction game for friends. Nothing here has cash value.</p></div></div>
  <section class="card form" aria-labelledby="whatsapp-rules"><div class="rules"><h2 id="whatsapp-rules">WhatsApp welcome and helpline</h2>
  <ol><li><b>Admin:</b> Enter the user’s WhatsApp number in Create User. After creating the account, choose WhatsApp Welcome, check the recipient and press Send in WhatsApp. The message includes the user name, login ID, sign-in link and a thank-you. Use Copy Password to share the temporary password privately and separately.</li>
  <li><b>User:</b> Tap Helpline to open a WhatsApp chat with the Admin who created your account. Press Send in WhatsApp to send your message. You can also message your Admin any time in Chat inside Sena Bhai.</li>
  <li><b>Super Admin:</b> If an Admin’s WhatsApp number is blocked, mark it WhatsApp unavailable. The Admin can request reactivation with a working number. The Super Admin saves the new number to reactivate the panel and update the Helpline for that Admin’s users. Blocks are not detected automatically.</li></ol></div></section>`; }
/* ---------- account ledger ---------- */
const ledgerTime = at => new Date(at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',day:'2-digit',month:'short',year:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit',hour12:true}).replace(/\b(am|pm)\b/i,s=>s.toUpperCase())+' IST';
const showPoint = value => Number.isFinite(value) ? fmt(value) : '—';
function ledgerColumns(row){
  const debit=Number.isFinite(row.debit)&&row.debit>0?pointSign(-row.debit):'—';
  const credit=Number.isFinite(row.credit)&&row.credit>0?pointSign(row.credit):'—';
  const balance=Number.isFinite(row.balanceAfter)?fmt(row.balanceAfter)+' pts':'—';
  const note=row.balanceSource==='reconciled'?'Reconciled from saved activity':row.balanceSource==='recorded'?'Recorded after the transaction':'Historical balance not available';
  return `<dl class="transaction-columns" aria-label="Transaction amounts">
    <div><dt>Debit</dt><dd class="${debit==='—'?'neutral':'neg'}">${debit}</dd></div>
    <div><dt>Balance after</dt><dd title="${note}">${balance}</dd></div>
    <div><dt>Credit</dt><dd class="${credit==='—'?'neutral':'pos'}">${credit}</dd></div></dl>`;
}
function ledgerRow(row) {
  const ts=esc(ledgerTime(row.at));
  const walletLabel=row.walletAccount?`<span class="sub"> · ${esc(row.walletAccount)}</span>`:'';
  if (['points','allocation','return'].includes(row.kind)) {
    const from=esc(row.fromAccount ?? 'Admin'), to=esc(row.toAccount ?? (row.kind==='return'?'Funding Admin reserve':'Player'));
    const kind=row.kind==='allocation'?'Admin allocation':row.kind==='return'?'Points returned':row.deposit==='refill'?'Refill points deposit':'Initial points deposit';
    const badge=row.kind==='return'?(row.credit>0?'Points Transfer In':'Points Transfer Out'):row.kind==='allocation'?'Points Allocation':row.debit>0?'Points Transfer Out':'Points Deposit';
    return `<article class="form ledger-row"><div class="transaction-heading"><span><b>${kind}</b>${walletLabel}</span><small class="transaction-badge">${badge}</small></div><p class="sub">${from} → ${to} · ${ts}${row.funding==='super-unlimited'?' · Issued by Super Admin':''}</p>${ledgerColumns(row)}</article>`;
  }
  const price=row.marketType==='fancy' ? (row.line==null ? '—' : 'Line '+row.line) :
    (row.rate==null ? '—' : row.marketType==='bm' ? 'Rate '+row.rate+' / 100' : 'Odds '+row.rate);
  return `<article class="form ledger-row"><b>${esc(row.match || row.matchId || 'Match not recorded')}</b>${walletLabel}<p class="sub">${ts}</p>
    <div>${row.kind==='settled'?'Result':'Placed'} · ${esc(row.market || 'Selection')} · ${esc(row.side||'')} ${esc(row.selection||'')}</div>
    <div>${esc(price)} · Points placed ${showPoint(row.stake)}${Number.isFinite(row.risk)&&row.risk!==row.stake?' · Risk '+showPoint(row.risk):''}
    ${row.kind==='settled'?` · Net result <b class="${pointTone(row.profit)}">${pointSign(row.profit)}</b>`:''}</div>
    ${ledgerColumns(row)}
    ${row.kind==='settled'&&row.credit>0?'<small class="sub">Credit includes points returned at settlement, not just profit.</small>':''}</article>`;
}
function ledgerV() {
  const adminMode=ME.role==='admin'||ME.role==='super';
  const options=ledger.accounts.map(x=>`<option value="${esc(x.id)}"${ledger.id===x.id?' selected':''}>${esc(x.name)} (${esc(x.id)})</option>`).join('');
  const totals=ledger.summary;
  const summary=totals?`<dl class="placed-figures" aria-label="Ledger summary"><div><dt>Profit ↑</dt><dd class="pos">${pointSign(totals.profit)}</dd></div><div><dt>Loss ↓</dt><dd class="neg">${pointSign(-totals.loss)}</dd></div><div><dt>Current balance</dt><dd id="ledger-current-balance">${showPoint(totals.balance)} pts</dd></div></dl>`:'';
  const view=ledger.view==='deposits'?'deposits':'all';
  return `<h2>Account Ledger</h2><p class="sub">Transactions in points. Dates use IST. The default range is the last 10 days.</p>
    <form class="form" onsubmit="S.ledger.apply(event)">
      <div class="ledger-dates"><div><label for="ledger-from">From</label><input type="date" id="ledger-from" value="${esc(ledger.from||'')}" min="${istDate(-365)}" max="${istDate()}" required></div>
      <div><label for="ledger-to">To</label><input type="date" id="ledger-to" value="${esc(ledger.to||'')}" min="${istDate(-365)}" max="${istDate()}" required></div></div>
      ${adminMode?`<label for="ledger-search">Find an account</label><input id="ledger-search" type="search" placeholder="Name or login ID" oninput="S.ledger.filter(this.value)"><label for="ledger-account">Account</label><select id="ledger-account"><option value="">All accessible accounts</option>${options}</select>`:''}
      <button class="btn" type="submit"${ledger.busy?' disabled':''}>Show records</button>
      <button class="btn ghost" type="button" onclick="S.ledger.lastWeek()"${ledger.busy?' disabled':''}>Last 10 days</button>
      <p class="err" role="status">${esc(ledger.error||'')}</p>
    </form>${summary}
    <section aria-label="Transactions"><h3>Transactions</h3><div class="mc-shortcuts transaction-actions">
      <button type="button" aria-pressed="${view==='all'}" onclick="S.ledger.view('all')">All transactions</button>
      <button type="button" aria-pressed="${view==='deposits'}" onclick="S.ledger.view('deposits')">Points Deposits</button>
      <button type="button" onclick="S.ledger.download(this)"${ledger.busy?' disabled':''}>Download all (CSV)</button>
    </div><p class="sub">A dash in Balance after means the exact historical balance is unavailable.</p><div aria-live="polite">${ledger.entries.length?ledger.entries.map(ledgerRow).join(''):ledger.busy?'Loading records…':ledger.error?'':'No recorded transactions in this date range.'}</div></section>
    ${ledger.nextBefore?`<button class="btn ghost" onclick="S.ledger.more()"${ledger.busy?' disabled':''}>Load older records</button>`:''}`;
}
async function loadLedger(query=null,more=false) {
  if (!ME) return;
  const seq=++ledgerSeq, uid=ME.id, q=query??(ledger.from?{from:ledger.from,to:ledger.to,id:ledger.id}:{}), previous=ledger;
  ledger={...previous,...q,busy:true,error:'',...(more?{}:{entries:[],nextBefore:null,summary:null})};
  if(st.tab==='ledger')render();
  try{
    const params=new URLSearchParams();
    for(const name of ['from','to','id'])if(q[name])params.set(name,q[name]);
    if((q.view??previous.view)==='deposits')params.set('type','deposits');
    if(more && previous.nextBefore)params.set('before',previous.nextBefore);
    const j=await api('/api/ledger?'+params.toString());
    if(seq!==ledgerSeq || ME?.id!==uid)return;
    ledger={...j,id:j.selected,entries:more?[...previous.entries,...j.entries]:j.entries,busy:false};
  }catch(e){if(seq!==ledgerSeq || ME?.id!==uid)return;ledger={...ledger,busy:false,error:e.message};}
  if(st.tab==='ledger')render();
}
S.ledger={
  filter(value){const q=value.trim().toLocaleLowerCase();for(const option of $('#ledger-account').options)option.hidden=!!option.value && !option.text.toLocaleLowerCase().includes(q);},
  apply(event){event.preventDefault();void loadLedger({from:$('#ledger-from').value,to:$('#ledger-to').value,id:$('#ledger-account')?.value||''});},
  lastWeek(){void loadLedger({from:'',to:'',id:$('#ledger-account')?.value||''});},
  view(view){void loadLedger({from:ledger.from,to:ledger.to,id:ledger.id,view});},
  async download(button){
    if(!ME)return;
    const epoch=sessionEpoch;
    const params=new URLSearchParams({export:'csv'});
    for(const key of ['from','to','id']){
      const val=$('#ledger-'+(key==='id'?'account':key))?.value||ledger[key];
      if(val)params.set(key,val);
    }
    button.disabled=true;
    try{
      const j=await api('/api/ledger?'+params);
      if(epoch!==sessionEpoch||!ME)return;
      const url=URL.createObjectURL(new Blob([j.csv],{type:'text/csv;charset=utf-8'}));
      const link=document.createElement('a');link.href=url;link.download=j.filename;
      document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
    }catch(e){toast(e.message);}
    finally{button.disabled=false;}
  },
  more(){void loadLedger(null,true);}
};

/* ---------- admin ---------- */
let HISTORY = { uid: '', bets: [], next: null, loaded: false, busy: false, error: '' }, historyRequest = 0;
async function loadHistory(uid = '', older = false) {
  if (ME?.role!=='admin') return;
  if (!uid) {
    historyRequest++;
    HISTORY={uid:'',bets:[],next:null,loaded:false,busy:false,error:''};
    render();
    return;
  }
  const seq = ++historyRequest, current = older && uid === HISTORY.uid ? HISTORY : { uid, bets: [], next: null, loaded: false };
  HISTORY = { ...current, busy: true, error: '' }; render();
  try {
    const params = new URLSearchParams({ limit: '50' });
    if (uid) params.set('uid', uid);
    if (older && current.next) params.set('before', current.next);
    const j = await api('/api/admin/bets?' + params);
    if (seq !== historyRequest || !management()) return;
    HISTORY = { uid, bets: [...current.bets, ...j.bets], next: j.nextBefore, busy: false, loaded: true, error: '' };
  } catch (e) {
    if (seq !== historyRequest || !management()) return;
    HISTORY = { ...current, busy: false, error: e.message };
  }
  render();
}
function reviewBack() {
  if (!management()) return;
  reviewSeq++;
  reviewFeed = null;
  review = { match: null, bets: [] };
  render();
  void loadList();
}
S.openOddsControls=id=>{
  if(!management()||st.tab!=='odds'||!LIST.some(m=>m.id===id&&!m.demo))return;
  go('review');reviewMatch(id);
};
// Super Admin: declare each Fancy line's final runs (or void it) from the match review; open points settle at once
function reviewFancyDeclare(m){const list=review.fancyDeclare;if(ME?.role!=='super'||!Array.isArray(list)||!list.length)return '';
  return `<section class="mk fancy-declare" id="fancy-declare" aria-label="Declare Fancy results"><div class="mkh">Declare Fancy results<small>Open points settle when you declare</small></div>${list.map(g=>`<div class="fd-row"><div class="n">${esc(g.name)}<small>${g.open} open · ${fmt(g.points)} pts${g.settled?' · '+g.settled+' settled':''}</small></div>${g.result?`<b class="fd-done">${g.result.void?'Void':'Runs '+g.result.runs}</b>`:`<input class="fd-runs" inputmode="numeric" placeholder="Runs" aria-label="Final runs for ${esc(g.name)}" data-fd="${esc(g.key)}"><button type="button" class="mini-btn" onclick="S.fancyDeclare('${esc(m.id)}','${esc(g.key)}',false)">Declare</button><button type="button" class="mini-btn" onclick="S.fancyDeclare('${esc(m.id)}','${esc(g.key)}',true)">Void</button>`}</div>`).join('')}</section>`;}
function reviewMatch(id) {
  if (!management() || st.tab !== 'review') return;
  const match = LIST.find(m => m.id === id && !m.demo);
  if (!match) return;
  st.tv=false;
  review = { match, bets: [], nextBefore: null, busy: false, error: '' };
  reviewFeed = { id, detail: null, busy: false, error: false };
  scrollTo(0, 0);
  void loadReview();
  void loadReviewScore();
}
function filterReview(value) {
  if (!management() || st.tab !== 'review' || !review.match) return;
  const uid = String(value ?? '').trim().toLowerCase();
  reviewSeq++;
  review = { ...review, uid, bets: [], nextBefore: null, busy: false, error: '' };
  void loadReview();
}
function jumpReview(id) {
  if (!management() || st.tab !== 'review' || !['review-summary','review-placement-totals','review-rates','review-records'].includes(id)) return;
  const target = document.getElementById(id);
  target?.scrollIntoView({block:'start'});
  target?.focus({preventScroll:true});
}
async function loadReview(more = false) {
  if (!management() || st.tab !== 'review' || !review.match || review.busy) return;
  const seq = ++reviewSeq, epoch = sessionEpoch, current = review;
  review = { ...review, busy: true, error: '' };
  render();
  try {
    const params = new URLSearchParams({ mid: current.match.id, limit: '50' });
    if(ME.role==='super')params.set('summaryOnly','1');
    else if (current.uid) params.set('uid', current.uid);
    if (more && current.nextBefore) params.set('before', current.nextBefore);
    const j = await api('/api/admin/bets?' + params);
    if (seq !== reviewSeq || epoch !== sessionEpoch || !management()) return;
    review = { ...current, bets: more ? [...current.bets, ...j.bets] : j.bets, nextBefore: j.nextBefore, summary:j.summary, fancyDeclare:j.fancyDeclare??null, busy: false, error: '' };
  } catch (e) {
    if (seq !== reviewSeq || epoch !== sessionEpoch || !management()) return;
    review = { ...current, busy: false, error: e.message };
  }
  if (st.tab === 'review') render();
}
async function loadReviewScore() {
  const item = reviewFeed;
  if (!management() || st.tab !== 'review' || !item || item.busy || document.hidden) return;
  item.busy = true;
  try {
    const j = await api('/api/match?id=' + encodeURIComponent(item.id));
    if (j.match?.id !== item.id || j.match.demo) throw new Error('Match not available');
    item.detail = j.match;
    item.placementSummary = j.placementSummary;
    item.teamOutcomes = j.teamOutcomes;
    item.technicalIncidents = j.technicalIncidents;
    item.error = false;
  } catch {
    item.error = true;
  } finally {
    item.busy = false;
    if (item === reviewFeed && st.tab === 'review' && management()) {
      const live = document.getElementById?.('review-live');
      if (!live) render();
      else {
        const priorTimeline=captureBallTimeline(live.querySelector('.ball-timeline'));
        const next = reviewLivePanel(review.match);
        if (live.dataset.markup !== next) {
          const currentVideo = live.querySelector('.tvbox iframe');
          const template = document.createElement('template');
          template.innerHTML = next;
          const nextVideo = template.content.querySelector('.tvbox iframe');
          if (currentVideo && nextVideo?.getAttribute('src') === currentVideo.getAttribute('src')) {
            for (const id of ['review-match-controls','review-summary','review-placement-totals','review-rates']) {
              const replacement = template.content.querySelector('#' + id);
              if (replacement) live.querySelector('#' + id)?.replaceWith(replacement);
            }
          } else live.innerHTML = next;
          restoreBallTimeline(live.querySelector('.ball-timeline'),priorTimeline);
          live.dataset.markup = next;
        }
      }
    }
  }
}
const reviewPrice = n => Number.isFinite(n) && n > 0 ? esc(n) : '—';
function reviewMatchCard(m) {
  const score = m.started ? (m.sc ?? []).slice(0,2).flatMap((s, i) => {
    if (!s || (i > 0 && !m.inn && !s.b) || ![s.r,s.w,s.b].every(Number.isFinite)) return [];
    const team = m.teams[i === 0 ? m.batFirst : 1 - m.batFirst];
    return [`${team?.s || team?.n || ''} ${s.r}/${s.w} (${ov(s.b)})`.trim()];
  }).join(' · ') : '';
  const state = isResult(m) ? 'Finished' : isClosed(m) ? 'Awaiting result' : m.started ? 'Live' : 'Upcoming';
  const market = m.mo?.type === 'odds' && Array.isArray(m.mo.run) ? m.mo.run : [];
  const info = isClosed(m) ? 'Odds closed' : m.susp ? 'Market suspended' : 'Odds unavailable';
  const dashboardMarket=freshExchange(m)?m:{...m,marketOdds:null}, now=Date.now();
  return `<article class="card review-match-card" data-match-id="${esc(m.id)}" onclick="S.reviewMatch(this.dataset.matchId)">
    ${upcomingScheduleMeta(m,now)}<div class="review-card-top">${m.oddsSource==='exchange'?'<button type="button" class="home-match-open">'+mcTeamPair(dashboardMarket,now)+'</button>':'<button type="button" class="mini-btn">'+esc(m.teams.map(t=>t.n).join(' v '))+'</button>'}
      <span class="sub">${state}</span></div>
    <p class="sub">${esc(m.league)}</p>
    <p class="review-card-score">${esc(score || m.status || (m.started && !isClosed(m) ? 'Score unavailable' : ''))}</p>
    ${m.oddsSource === 'exchange' ? (m.teams.some(t=>mcQuote(dashboardMarket,t.n,now))?'':'<p class="sub">'+info+'</p>') : !isClosed(m) && !m.susp && market.length ? `<table class="review-odds" aria-label="Match demo odds">
      <thead><tr><th scope="col">Demo odds</th><th scope="col">Back</th><th scope="col">Lay</th></tr></thead>
      <tbody>${market.map(r=>`<tr><th scope="row">${esc(r.n)}</th><td class="bk">${reviewPrice(r.b?.[0])}</td><td class="ly">${reviewPrice(r.l?.[0])}</td></tr>`).join('')}</tbody></table>`
      : `<p class="sub">${info}</p>`}
    </article>`;
}
let matchSuspensionBusy=false;
async function setMatchSuspension(suspend){
  if(!management()||st.tab!=='review'||!review.match||typeof suspend!=='boolean'||matchSuspensionBusy)return;
  const target=reviewFeed, mid=review.match.id, epoch=sessionEpoch;
  matchSuspensionBusy=true;
  try{
    const response=await api('/api/admin/match-suspension',{id:mid,suspend});
    if(epoch!==sessionEpoch||st.tab!=='review'||review.match?.id!==mid)return;
    if(target?.detail){
      target.detail.rateControl=response.control;
      target.detail.rateSuspended=response.control.suspended;
    }
    review.match.rateControl=response.control;
    toast(suspend?'Placement suspended':'Placement resumed when verified rates are available');
  }catch(e){if(epoch===sessionEpoch)toast(e.message);}
  finally{matchSuspensionBusy=false;if(epoch===sessionEpoch&&st.tab==='review'&&review.match?.id===mid){render();void loadReviewScore();}}
}
let visibilityBusy=false;
async function setVisibility(show){
  if(!management()||st.tab!=='review'||!review.match||typeof show!=='boolean'||visibilityBusy)return;
  const mid=review.match.id, epoch=sessionEpoch;
  visibilityBusy=true;
  try{
    const response=await api('/api/admin/match-visibility',{id:mid,show});
    if(epoch!==sessionEpoch||st.tab!=='review'||review.match?.id!==mid)return;
    if(reviewFeed?.detail)reviewFeed.detail.visibilityControl=response.control;
    review.match.visibilityControl=response.control;
    toast(response.control.hidden?'Match hidden for this scope':'Match visible for this scope');
  }catch(e){if(epoch===sessionEpoch)toast(e.message);}
  finally{visibilityBusy=false;if(epoch===sessionEpoch&&st.tab==='review'&&review.match?.id===mid){render();void loadReviewScore();}}
}
function matchVisibilityControl(detail){
  const c=detail?.visibilityControl;
  if(!management()||!c)return '';
  const blocked=ME.role==='admin'&&c.globalHidden, scope=ME.role==='super'?'All viewers':'Your users only';
  const desc=blocked?'Hidden by Super Admin':c.hidden?'Match hidden':'Match visible';
  return `<div class="form match-visibility-control"><b>Match On/Off</b><p class="sub">${desc} · ${scope}</p>
    <button type="button" class="mini-btn" onclick="S.setVisibility(${!!c.ownHidden})" ${blocked||visibilityBusy?'disabled':''}>${c.ownHidden?'Show match':'Hide match'}</button></div>`;
}
function matchSuspensionControl(detail){
  const c=detail?.rateControl;
  if(!management()||!c)return '';
  if(isClosed(detail))return '<div class="card empty">Finished market. Placement cannot reopen.</div>';
  const blocked=ME.role==='admin'&&c.globalSuspended, scoped=ME.role==='super'?'All users':'Your users only';
  const text=blocked?'Suspended by Super Admin':c.suspended?'Placement suspended':'Placement allowed only when verified rates are available';
  return `<div class="form match-rate-control"><b>Odds</b><p class="sub">${scoped} · ${text}</p>
    <button type="button" class="mini-btn" onclick="S.setMatchSuspension(${!c.ownSuspended})" ${blocked||matchSuspensionBusy?'disabled':''}>${c.ownSuspended?'Resume Odds':'Suspend Odds'}</button></div>`;
}
function reviewOdds(detail, source = detail?.oddsSource) {
  const exchange = source === 'exchange', label = exchange ? 'Exchange odds' : 'Demo odds';
  const box = body => `<section aria-label="${label}"><h2>${label}</h2><p class="sub">${exchange ? 'Read only · no point placement' : 'Read only · app demo rates, not an external odds feed.'}</p>` + body + '</section>';
  if (isClosed(detail)) return '<div class="card empty">Odds closed.</div>';
  if (!detail || detail.susp&&!detail.rateSuspended || (exchange && !freshExchange(detail))) return box('<div class="card empty">' +
    (!detail || exchange ? 'Odds unavailable.' : 'Market suspended.') + '</div>');
  const markets = (Array.isArray(detail.markets)?detail.markets:detail.mo?[detail.mo]:[]).filter(m=>Array.isArray(m.run)&&m.run.length);
  if (!markets.length) return box('<div class="card empty">Odds unavailable.</div>');
  return box(markets.map(m => {
    const session = m.type === 'fancy', unit = m.type === 'bm' ? ' · rate per 100' : session ? ' · session line' : '';
    return `<div class="mk"><div class="mkh">${esc(m.name)}${unit}</div>
      <table class="review-odds"><thead><tr><th>Selection</th><th>${session ? 'No' : 'Back'}</th><th>${session ? 'Yes' : 'Lay'}</th></tr></thead>
      <tbody>${m.run.map(r => `<tr><th scope="row">${esc(r.n)}</th><td class="bk">${reviewPrice(session ? r.no : r.b?.[0])}</td>
        <td class="ly">${reviewPrice(session ? r.yes : r.l?.[0])}</td></tr>`).join('')}</tbody></table></div>`;
  }).join(''));
}
function teamOutcomePanel(rows,managementView,m){
  const hasNet=Array.isArray(rows)&&rows.length===2;
  if(!hasNet&&!managementView)return '';
  if(!hasNet)rows=(m?.teams??[]).slice(0,2).map(t=>({team:t.n}));
  if(rows.length!==2)return '';
  const quotes=managementView?compactMarketQuotes(m,Date.now()):[];
  return `<section class="team-outcomes" aria-label="${managementView?'Admin net if a team wins':'Your net if a team wins'}"><h3>${hasNet?(managementView?'Admin net if a team wins':'Your net if a team wins'):'Team odds'}</h3><div class="team-outcome-grid">${rows.map(row=>`
    <div class="team-outcome"><strong${managementView?' class="review-team-name"':''}>${esc(row.team)}</strong>
    ${managementView?(compactMarketBadge(quotes.find(r=>r.team===row.team))||'<small class="sub">Odds unavailable</small>'):''}
    ${hasNet?`<small>${managementView?'User points placed':'Your points placed'}: <b class="pos">${fmt(row.placed)}</b></small>
    <b class="${pointTone(row.net)}">${pointSign(row.net)}</b><small>If this team wins</small>`:''}</div>`).join('')}</div>
    ${hasNet?'<p class="sub">Open match placements at saved rates · Fancy / Session not included.</p>':''}</section>`;
}
function reviewPlacementTotals(summary){
  const show=(title,rows)=>rows.length?`<h3>${title}</h3><ul>${rows.map(row=>`<li><strong class="review-team-name">${esc(row.runner)}</strong> ${row.kind?`<span class="tag ${['back','yes'].includes(row.kind)?'b':'l'}">${esc(row.kind.toUpperCase())}</span>`:''}
    <b>${fmt(row.points)} pts</b> · ${fmt(row.count)} ${row.count===1?'placement':'placements'}${row.market?`<small class="sub"> · ${esc(row.market)}</small>`:''}</li>`).join('')}</ul>`:'';
  const rows=summary?.markets??[];
  return `<section id="review-placement-totals" class="card review-placement-totals" tabindex="-1"><h2>Points placed on this match</h2>
    ${!summary?`<p class="sub">${review.error?'Placement records unavailable.':'Loading placement records…'}</p>`:!summary.count?'<p class="sub">No placements recorded for this match.</p>':`<p><b>${fmt(summary.points)} points</b> · ${fmt(summary.count)} ${summary.count===1?'placement':'placements'}</p>`+
    show('Match points',rows.filter(r=>r.type!=='fancy'))+show('Fancy / Session',rows.filter(r=>r.type==='fancy'))}</section>`;
}
function reviewMatchTv(m,current){
  const frame=st.tv?approvedIptvFrame(current?.error?null:current?.detail):'';
  const fallback=st.tv&&!frame?officialBroadcast(m)||'<p class="sub">No authorized TV stream is attached to this match.</p>':'';
  return matchTvDock(m,frame,fallback);
}
function technicalIncidentsCard(list){
  if(!Array.isArray(list)||!list.length)return '';
  const kind=x=>x.kind==='SCORE_ROLLBACK'?'Score corrected':'Live feed interrupted';
  return `<section class="card tech-incidents" aria-label="Technical voids"><h2>Technical issues on this match</h2>${list.slice(0,10).map(x=>`<article class="tech-incident">
    <p><b>${esc(kind(x))}</b> · ${esc(ledgerTime(x.detectedAt))}</p>
    <p class="sub">Placements from ${esc(ledgerTime(x.windowStart))} voided${x.rollback?` · Innings ${x.rollback.inning+1}: ${x.rollback.from.r}-${x.rollback.from.w} (${ov(x.rollback.from.b)}) corrected to ${x.rollback.to.r}-${x.rollback.to.w} (${ov(x.rollback.to.b)})`:''}</p>
    ${x.voided.length?`<ul>${x.voided.map(v=>`<li><strong>${esc(v.uid)}</strong> <span class="tag ${v.kind==='back'?'b':'l'}">${esc(String(v.kind||'').toUpperCase())}</span> ${esc(v.runner||'')} @ ${esc(v.rate??'')} · <b class="pos">+${fmt(v.risk)} pts returned</b></li>`).join('')}</ul><p><b>${fmt(x.voided.length)} voided · ${fmt(x.points)} points returned</b></p>`:'<p class="sub">No open placements were affected.</p>'}</article>`).join('')}</section>`;
}
function reviewLivePanel(m) {
  const current = reviewFeed?.id === m.id ? reviewFeed : null;
  const detail = current?.detail ?? m;
  const board = detail.sc?.[detail.inn] && detail.teams?.[0] && detail.teams?.[1] ? sbar(detail) : '<div class="card empty">Score unavailable.</div>';
  const visibility=matchVisibilityControl(detail), suspension=matchSuspensionControl(detail);
  const controls=management()?`<section class="review-match-controls" id="review-match-controls" aria-label="Match controls">
    ${visibility||'<div class="sub">Loading match visibility…</div>'}${suspension||'<div class="sub">Loading odds controls…</div>'}</section>`:'';
  return `${controls}<section id="review-summary" tabindex="-1" aria-label="Match score"><h2>Match score</h2>${upcomingScheduleMeta(detail)}${board}${ballTimelineV(detail)}
    <p class="sub">${esc(detail.status || '')}${current?.error ? ' · Updates unavailable' : ''}</p>${!isClosed(detail)?teamOutcomePanel(current?.error?null:current?.teamOutcomes,true,current?.error?{...detail,oddsAvailable:false}:detail):''}</section>
    ${reviewPlacementTotals(current?.placementSummary??review.summary)}${technicalIncidentsCard(current?.technicalIncidents)}
    ${isClosed(detail)||/\btest\b/i.test(detail.fmt)?'':reviewMatchTv(m,current)}
    <div id="review-rates" tabindex="-1">${reviewOdds(current?.error ? null : detail, detail.oddsSource)}</div>`;
}
const reviewClock = new Intl.DateTimeFormat('en-IN', { timeZone:'Asia/Kolkata', day:'2-digit', month:'short', year:'numeric', hour:'numeric', minute:'2-digit', second:'2-digit', hour12:true });
const reviewTime = at => Number.isFinite(at) && Math.abs(at) <= 8.64e15 ? reviewClock.format(at) + ' IST' : 'Time not recorded';
function reviewV() {
  if (!management()) return '';
  const scope = ME.role === 'super' ? 'All players' : 'Your players only';
  const m = review.match;
  if (!m) {
    const choices = SOURCE !== 'demo' && SOURCE !== 'unavailable' ? LIST.filter(m => !m.demo) : [];
    return `<h2>Match Centre</h2><p class="sub">Recorded placements · ${scope}</p>` +
      (choices.length ? choices.map(reviewMatchCard).join('') :
        '<div class="card empty">'+ (!SOURCE ? 'Loading matches…' : SOURCE === 'unavailable' || SOURCE === 'demo' ? 'Match feed unavailable.' : 'No matches available.') +'</div>');
  }
  const hints = (ADM?.users || []).filter(u => u.role === 'user' && u.id)
    .map(u => `<option value="${esc(u.id)}">${esc(u.name || u.id)}</option>`).join('');
  return `<button type="button" class="back" onclick="S.reviewBack()">‹ Match Centre</button>
    <h2>${esc(m.teams.map(t => t.n).join(' v '))}</h2><p class="sub">${esc(m.league)} · ${scope}</p>
    <nav class="review-jumps" aria-label="Match sections">
      <button type="button" class="mini-btn" onclick="S.jumpReview('review-summary')">Score</button>
      <button type="button" class="mini-btn" onclick="S.jumpReview('review-rates')">Back / Lay</button>
      <button type="button" class="mini-btn" onclick="S.jumpReview('review-placement-totals')">Points placed</button>
      ${ME.role==='admin'?'<button type="button" class="mini-btn" onclick="S.jumpReview(\'review-records\')">User records</button>':''}
    </nav>
    ${reviewFancyDeclare(m)}
    <div id="review-live">${reviewLivePanel(m)}</div>
    ${ME.role==='admin'?`<section id="review-records" tabindex="-1" aria-label="User records">
    <h2>Recorded placements</h2><p class="sub">Newest first · placement time in IST</p>
    <form class="form review-filter" onsubmit="event.preventDefault();S.filterReview(this.elements.userId.value)">
      <label for="review-user-id">User ID</label>
      <input id="review-user-id" name="userId" placeholder="Enter a User ID" autocomplete="off" autocapitalize="none" maxlength="40" value="${esc(review.uid || '')}" list="review-users">
      <datalist id="review-users">${hints}</datalist>
      <div><button type="submit" class="mini-btn">Find user</button>
      <button type="button" class="mini-btn" onclick="S.filterReview('')">All users</button>
      <button class="mini-btn" type="button" onclick="S.loadReview()" ${review.busy?'disabled':''}>Refresh records</button></div>
    </form>
    ${review.error ? `<p role="alert" class="err">${esc(review.error)}</p>` : ''}
    <div aria-live="polite">${review.bets.length ? review.bets.map((b, i) => {
      const price = b.type === 'fancy' ? (b.line == null ? '—' : 'Line ' + b.line) :
        b.rate == null ? '—' : b.type === 'bm' ? 'Rate ' + b.rate + ' / 100' : 'Odds ' + b.rate;
      return `<article class="form ledger-row numbered-record"><span class="row-number">S.No. ${i + 1}</span><b>${esc(b.uid)}</b> · ${showPoint(b.stake)} points
        <div>${esc(b.mkName)} · ${esc(String(b.kind || '').toUpperCase())} ${esc(b.runner)}</div>
        <div>${esc(price)} · ${esc(b.st || 'Open')}</div>
        <small class="sub">${esc(reviewTime(b.at))}</small></article>`;
    }).join('') : review.busy ? 'Loading records…' : review.error ? '' : 'No recorded bets for this match.'}</div>
    ${review.nextBefore ? `<button class="mini-btn" type="button" onclick="S.loadReview(true)" ${review.busy?'disabled':''}>Load older records</button>` : ''}</section>`:''}`;
}
function historyV() {
  if (ME?.role!=='admin') return '';
  const {uid, bets, next, busy, loaded, error} = HISTORY;
  return `<h2 id="player-history" tabindex="-1">Player Bet History</h2><div class="form"><div class="two">
  <div><label for="history-id">Player ID</label><select id="history-id" onchange="S.adm.history(this.value)"><option value="">Select a player you manage</option>${ADM.users.filter(u => u.role === 'user').map(u => `<option value="${esc(u.id)}"${u.id === uid ? ' selected' : ''}>${esc(u.id)} · ${esc(u.name)}</option>`).join('')}</select></div>
  <div><button class="btn ghost" onclick="S.adm.history(document.getElementById('history-id').value)" ${busy ? 'disabled' : ''}>${busy ? 'Loading…' : 'Refresh history'}</button></div></div>
  ${error ? `<div class="err" role="alert">${esc(error)}</div>` : ''}
  ${bets.length ? `<div style="overflow-x:auto"><table><thead><tr><th>Player / Team or selection</th><th>Placed odds / rate</th><th>Points staked</th><th>Status</th></tr></thead><tbody>${bets.map(b => {
    const price = b.type === 'fancy' ? (b.line == null ? '—' : 'Line ' + b.line + (b.rate === 100 ? ' · 1:1' : '')) : (b.rate == null ? '—' : b.type === 'bm' ? b.rate + ' / 100' : String(b.rate));
    const time=Number.isFinite(b.at)?ledgerTime(b.at):'';
    return `<tr><td><b>${esc(b.uid)}</b> · ${esc(String(b.kind || '').toUpperCase())} ${esc(b.runner)}<div class="sub">${esc(b.match)} · ${esc(b.mkName)}${time ? ' · ' + esc(time) : ''}</div></td><td>${esc(price)}</td><td>${b.stake == null ? '—' : fmt(b.stake)}${b.risk != null && b.risk !== b.stake ? `<div class="sub">Risk ${fmt(b.risk)}</div>` : ''}</td><td>${esc(b.st || 'Open')}</td></tr>`;
  }).join('')}</tbody></table></div>` : `<div class="empty">${busy ? 'Loading bet history…' : loaded ? 'No bets recorded for this selection' : 'Choose a player or refresh history'}</div>`}
  ${next ? `<button class="btn ghost" onclick="S.adm.history(document.getElementById('history-id').value, true)" ${busy ? 'disabled' : ''}>Load older bets</button>` : ''}</div>`;
}
async function admin() {
  if (!management()) return;
  if(ME.helplineLocked){render();return;}
  const epoch = sessionEpoch, request = ++accountsRequest;
  accountsError = '';
  try {
    const data = await api('/api/admin/users');
    if (epoch !== sessionEpoch || request !== accountsRequest || !management()) return;
    ADM = data;
    if(!BOTCFG)await loadBot();
    await loadOddsKey();await loadSportbex();await loadProviders();
    if (request !== accountsRequest || epoch !== sessionEpoch || st.tab !== 'admin') return;
    render();
  } catch (e) {
    if (epoch !== sessionEpoch || request !== accountsRequest || !management()) return;
    if(e.status===423&&ME.role==='admin'){void loadMe();return;}
    accountsError = e.message;
    if (st.tab === 'admin') render();
  }
}
function tvMatchOptions() {
  return '<option value="">Select a real match</option>' + LIST.filter(m => !m.demo).map(m => `<option value="${esc(m.id)}">${esc(m.teams[0].n)} vs ${esc(m.teams[1].n)} · ${esc(m.league)}</option>`).join('');
}
function liveTvAdminV() {
  if (ME?.role !== 'super') return '';
  return `<h2>Live TV</h2><div class="form"><label for="tv-match">Match</label><select id="tv-match">${tvMatchOptions()}</select>
  <label for="tv-url">Official YouTube video or livestream URL</label><input id="tv-url" type="url" placeholder="https://www.youtube.com/live/…" autocomplete="off">
  <label><input id="tv-authorized" type="checkbox" style="width:auto"> I own this broadcast or have permission to embed it here.</label>
  <p class="sub">Displayed only on the selected match. Embedding must be enabled on YouTube.</p>
  <div id="tv-message" class="err" role="status"></div>
  <button class="btn" onclick="S.adm.setTv(this)">Save Live TV</button> <button class="btn ghost" onclick="S.adm.setTv(this, true)">Remove link</button></div>`;
}
function helplineRecoveryV(){
  const pending=ME.helplineRequest;
  return `<h2>Admin panel paused</h2><div class="form" role="status">
    <p>The Super Admin marked your registered WhatsApp number unavailable. Ask to activate a different number.</p>
    ${pending?`<p><b>Pending approval:</b> ${esc(pending.mobile)}<br><small>${esc(ledgerTime(pending.at))}</small></p>`:''}
    <label for="recovery-whatsapp">New WhatsApp number</label><input id="recovery-whatsapp" type="tel" autocomplete="tel" placeholder="10 Indian digits or + country code">
    <button class="btn" type="button" onclick="S.adm.requestHelpline(this)">Send request to Super Admin</button></div>`;
}
function helplineActions(u){
  if(u.helplineLocked)return `<p class="sub"><b>Panel paused</b>${u.helplineRequest?' · Requested: '+esc(u.helplineRequest.mobile)+' · '+esc(ledgerTime(u.helplineRequest.at)):' · Waiting for a replacement request'}</p>
    ${u.helplineRequest?`<button type="button" class="mini-btn" data-helpline-review="${esc(u.id)}" onclick="S.adm.helplineStatus(this,this.dataset.helplineReview,'approve')">Enter number &amp; reactivate</button> `:''}`;
  return `<button type="button" class="mini-btn" data-helpline-admin="${esc(u.id)}" onclick="S.adm.helpline(this,this.dataset.helplineAdmin)">${u.helplineMobile?'Edit WhatsApp Helpline':'Set WhatsApp Helpline'}</button>
    <button type="button" class="mini-btn red" data-helpline-review="${esc(u.id)}" onclick="S.adm.helplineStatus(this,this.dataset.helplineReview,'suspend')">WhatsApp unavailable</button> `;
}
function credentialV(){
  if(!NEWCRED)return '';
  const account=ADM?.users.find(a=>a.id===NEWCRED.id);
  const phone=account?.mobile??NEWCRED.mobile;
  const direct=whatsAppWelcome({...NEWCRED,mobile:phone});
  const url=direct||whatsAppNumber(phone);
  const reset=NEWCRED.kind==='reset';
  return `<section class="cred credential-result" id="credential-result" aria-labelledby="credential-title" tabindex="-1">
    <h3 id="credential-title">${reset?'Password reset':'Account created'} · ${esc(NEWCRED.name||NEWCRED.id)}</h3>
    <p>Login ID: <strong>${esc(NEWCRED.id)}</strong></p>
    <label for="credential-password">Temporary password</label>
    <input id="credential-password" type="text" value="${esc(NEWCRED.pw)}" readonly autocomplete="off" spellcheck="false">
    <div class="credential-actions">
      <button class="mini-btn" type="button" onclick="S.adm.copyCredential('password')">Copy Password</button>
      <button class="mini-btn" type="button" onclick="S.adm.copyCredential('message')">${reset?'Copy Reset Message':'Copy Welcome Message'}</button>
      ${url?`<a class="mini-btn" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${direct?'WhatsApp Welcome':'Open WhatsApp'}</a>`:''}
      <button class="mini-btn" type="button" onclick="S.adm.hideCredential()">Hide</button>
    </div>
    ${account?.blocked?'<p class="err">Unblock this account before the recipient can sign in.</p>':''}
    <p class="sub">${direct?'WhatsApp Welcome opens this user’s chat with the message ready. Check the recipient, then tap Send from your Admin WhatsApp account. Share the temporary password separately.':url?'Copy the message, open WhatsApp with your Admin account, then paste and send privately.':'Save the recipient’s mobile number to open their WhatsApp chat. Share credentials privately.'} Ask them to change this password after signing in.</p>
    <div id="credential-copy-fallback" hidden><label for="credential-copy-text">Select and copy</label><textarea id="credential-copy-text" readonly rows="5"></textarea></div>
    <p class="sub" id="credential-feedback" role="status"></p>
  </section>`;
}
function focusCredential(){
  if(st.tab!=='admin'||!management()||ME.helplineLocked)return;
  const card=$('#credential-result');
  card?.focus?.({preventScroll:true});card?.scrollIntoView?.({block:'start'});
}
/* ---------- Super Admin contact and internal chat bot editor ---------- */
let BOTCFG = null, botLang = 'en';
async function loadBot(){ try{BOTCFG=await api('/api/admin/bot');}catch{BOTCFG=null;} }
/* ---------- Live odds key (Super Admin): paste the paid The Odds API key; it is never shown again ---------- */
let ODDSKEY=null;
async function loadOddsKey(){ if(ME?.role!=='super')return; try{ODDSKEY=await api('/api/admin/odds-key');}catch{ODDSKEY=null;} }
function oddsKeyV(){
  if(ME?.role!=='super')return '';
  const k=ODDSKEY,st=k?.status||{};
  const line=!k?'Checking…':k.source==='none'?'No key yet. Live Back/Lay rates are off.':
    (k.source==='saved'?'Saved key':'Server key')+(k.ending?' ending '+esc(k.ending):'')+
    (st.plan==='paid'?' · Paid plan · '+fmt(st.remaining??0)+' credits left'+(st.checkEverySeconds?' · rates checked every '+st.checkEverySeconds+' s':''):
     st.plan==='free'?' · Free plan · '+fmt(st.remaining??0)+' credits left (few checks a day)':' · Plan shows after the first check');
  return `<div class="form odds-key" id="odds-key"><label for="odds-key-input">Live odds key (The Odds API)</label>
    <p class="sub" role="status">${line}</p>
    <div class="two"><input id="odds-key-input" type="password" autocomplete="off" spellcheck="false" placeholder="Paste the API key from your The Odds API account"><button class="mini-btn" type="button" onclick="S.adm.saveOddsKey(this)">Save key</button></div>
    ${k?.source==='saved'?'<button class="mini-btn danger" type="button" onclick="S.adm.removeOddsKey(this)">Remove saved key</button>':''}</div>`;
}
S.adm.saveOddsKey=async button=>{
  const input=$('#odds-key-input'),key=input?.value.trim();if(!key)return toast('Paste the API key first');
  button.disabled=true;
  try{ODDSKEY=await api('/api/admin/odds-key',{key});input.value='';render();toast('Live odds key saved');}
  catch(e){toast(e.message);button.disabled=false;}
};
S.adm.removeOddsKey=async button=>{
  button.disabled=true;
  try{ODDSKEY=await api('/api/admin/odds-key',{remove:true});render();toast('Saved key removed');}
  catch(e){toast(e.message);button.disabled=false;}
};
/* ---------- Sportbex live odds (Super Admin): every Betfair match, no monthly limit; key never shown again ---------- */
let SPORTBEX=null;
async function loadSportbex(){ if(ME?.role!=='super')return; try{SPORTBEX=await api('/api/admin/sportbex');}catch{SPORTBEX=null;} }
function sportbexV(){
  if(ME?.role!=='super')return '';
  const c=SPORTBEX;
  const line=!c?'Checking…':!c.on?'Not connected. Paste the key from your Sportbex panel.':
    'Connected'+(c.ending?' · key ending '+esc(c.ending):'')+(c.competitions!=null?' · '+fmt(c.competitions)+' cricket competitions found':'')+' · rates checked every 10 s';
  return `<div class="form odds-key" id="sportbex"><label for="sportbex-key">Live odds (Sportbex)</label>
    <p class="sub" role="status">${line}</p>
    <input id="sportbex-base" type="url" autocomplete="off" spellcheck="false" value="${esc(c?.base||'https://trial-api.sportbex.com')}" aria-label="Sportbex address">
    <div class="two"><input id="sportbex-key" type="password" autocomplete="off" spellcheck="false" placeholder="Paste the sportbex-api-key from your Sportbex panel"><button class="mini-btn" type="button" onclick="S.adm.saveSportbex(this)">Save</button></div>
    ${c?.on?'<button class="mini-btn danger" type="button" onclick="S.adm.removeSportbex(this)">Disconnect Sportbex</button>':''}</div>`;
}
S.adm.saveSportbex=async button=>{
  const key=$('#sportbex-key')?.value.trim(),base=$('#sportbex-base')?.value.trim();
  button.disabled=true;
  try{SPORTBEX=await api('/api/admin/sportbex',{key,base});render();toast('Sportbex connected');}
  catch(e){toast(e.message);button.disabled=false;}
};
S.adm.removeSportbex=async button=>{
  button.disabled=true;
  try{SPORTBEX=await api('/api/admin/sportbex',{remove:true});render();toast('Sportbex disconnected');}
  catch(e){toast(e.message);button.disabled=false;}
};
/* ---------- Odds companies in line (Super Admin): who gives rates now, and a key box for each extra company ---------- */
let PROVIDERS=null;
async function loadProviders(){ if(ME?.role!=='super')return; try{PROVIDERS=await api('/api/admin/odds-providers');}catch{PROVIDERS=null;} }
const PROVIDER_SIGNUP={oddspapi:'Paste the API key from your OddsPapi dashboard',fancyodds:'Paste the X-API-Key Fancy Odds sent you (fg_test_… or fg_live_…)'};
function providersV(){
  if(ME?.role!=='super')return '';
  const c=PROVIDERS;if(!c||!Array.isArray(c.providers))return '<div class="form odds-key" id="odds-providers"><label>Odds companies</label><p class="sub">Checking…</p></div>';
  const nameOf=id=>c.providers.find(p=>p.id===id)?.name||'none';
  const row=p=>`<li class="prov ${p.state==='ok'?'ok':p.on?'warn':'off'}"><b>${esc(p.name)}</b> <small>${esc(p.gives)}</small><span>${p.on?esc(p.state==='ok'?'Ready':p.state):'Not connected'}${p.ending?' · key ending '+esc(p.ending):''}${p.remaining!=null&&p.on?' · '+fmt(p.remaining)+' credits left':''}</span></li>`;
  const box=p=>`<div class="two"><input id="prov-${p.id}" type="password" autocomplete="off" spellcheck="false" placeholder="${esc(PROVIDER_SIGNUP[p.id]||'Paste the API key')}" aria-label="${esc(p.name)} key"><button class="mini-btn" type="button" onclick="S.adm.saveProvider(this,'${p.id}')">Save</button>${p.on?`<button class="mini-btn danger" type="button" onclick="S.adm.removeProvider(this,'${p.id}')">Remove</button>`:''}</div>`;
  return `<div class="form odds-key" id="odds-providers"><label>Odds companies (in order)</label>
    <p class="sub" role="status">Match Odds now from: <b>${esc(c.matchOdds?nameOf(c.matchOdds):'none')}</b> · Fancy now from: <b>${esc(c.fancy?nameOf(c.fancy):'none')}</b></p>
    <ol class="prov-list">${c.providers.map(row).join('')}</ol>
    ${c.providers.filter(p=>PROVIDER_SIGNUP[p.id]).map(p=>`<label for="prov-${p.id}">${esc(p.name)} key</label>${box(p)}`).join('')}
    <p class="sub">When one company stops (daily or monthly limit), the next one in the list gives the rates.</p>
    <p class="sub" role="status">Odds are captured once every ${fmt(c.captureEverySeconds||30)} s while someone watches a live match, and every player gets that capture.${c.lastCaptureAt?' Last capture '+agoText(c.lastCaptureAt)+'.':''}${c.held?' <b>Odds are held</b>: everyone sees the last capture, greyed and locked.':''}</p>
    <div class="two cap-btns"><button class="mini-btn" type="button" onclick="S.adm.oddsCapture(this,'now')" ${c.held?'disabled':''}>Capture now</button>${c.held?`<button class="mini-btn" type="button" onclick="S.adm.oddsCapture(this,'release')">Release odds</button>`:`<button class="mini-btn danger" type="button" onclick="S.adm.oddsCapture(this,'hold')">Hold odds</button>`}</div>
    <label class="chk"><input type="checkbox" ${c.demoOdds!==false?'checked':''} onchange="S.adm.oddsCapture(this,'demo',this.checked)"> Demo odds from the live score when no exchange price</label></div>`;
}
S.adm.saveProvider=async(button,id)=>{
  const key=$('#prov-'+id)?.value.trim();if(!key)return toast('Paste the API key first');
  button.disabled=true;
  try{PROVIDERS=await api('/api/admin/odds-providers',{id,key});render();toast('Key saved');}
  catch(e){toast(e.message);button.disabled=false;}
};
const agoText=t=>{const s=Math.max(0,Math.round((Date.now()-t)/1000));return s<60?s+' s ago':s<3600?Math.round(s/60)+' min ago':Math.round(s/3600)+' h ago';};
S.adm.oddsCapture=async(button,action,on)=>{
  button.disabled=true;
  try{PROVIDERS=await api('/api/admin/odds-capture',{action,...(action==='demo'?{on:!!on}:{})});render();
    toast(action==='now'?'Odds captured':action==='hold'?'Odds held':action==='release'?'Odds released':on?'Demo odds on':'Demo odds off');}
  catch(e){toast(e.message);button.disabled=false;}
};
S.adm.removeProvider=async(button,id)=>{
  button.disabled=true;
  try{PROVIDERS=await api('/api/admin/odds-providers',{id,remove:true});render();toast('Key removed');}
  catch(e){toast(e.message);button.disabled=false;}
};
function myWhatsAppV(){
  return ME.role==='super'?`<div class="form" id="my-whatsapp"><label for="my-wa">My WhatsApp contact number</label><div class="two"><input id="my-wa" type="tel" value="${esc(ME.mobile||'')}" placeholder="10 digits or + country code"><button class="mini-btn" type="button" onclick="S.adm.myWhatsApp(this)">Save</button></div></div>`:'';
}
S.adm.myWhatsApp=async button=>{
  button.disabled=true;
  try{const j=await api('/api/admin/my-whatsapp',{mobile:$('#my-wa').value});ME=j.me;render();toast('WhatsApp number saved');}
  catch(e){toast(e.message);button.disabled=false;}
};
function botEditorV(){
  if(!BOTCFG||!Array.isArray(BOTCFG.faq))return '';
  const langs=BOTCFG.langs||{en:'English'};
  return `<details class="form bot-editor" id="bot-editor"><summary><b>🤖 Chat auto-reply bot</b> · ${BOTCFG.enabled?'On':'Off'}${BOTCFG.own?'':' · using the standard answers'}</summary>
    <p class="sub">Players who say Hi get the menu: 1 New account, 2 Refills, 3 Withdraws, 4 Any other issues, 5 Help. The bot replies in the Player’s language, never sends WhatsApp messages and only passes points requests to you.</p>
    <label class="check"><input type="checkbox" id="bot-on" ${BOTCFG.enabled?'checked':''}> Auto-reply on</label>
    <label for="bot-lang">Language to edit</label><select id="bot-lang" onchange="S.adm.botLang(this.value)">${Object.entries(langs).map(([k,v])=>`<option value="${esc(k)}" ${k===botLang?'selected':''}>${esc(v)}</option>`).join('')}</select>
    ${BOTCFG.faq.map((f,i)=>`<fieldset class="bot-faq" data-bot-faq="${i}" data-bot-id="${esc(f.id)}"><legend>Question ${i+1}</legend>
      <label>Question (${esc(langs[botLang]||botLang)})</label><input data-bot-q value="${esc(f.q?.[botLang]||'')}" maxlength="80" placeholder="${esc(f.q?.en||'')}">
      <label>Answer (${esc(langs[botLang]||botLang)})</label><textarea data-bot-a rows="3" maxlength="600" placeholder="${esc(f.a?.en||'')}">${esc(f.a?.[botLang]||'')}</textarea>
      <label>Words that trigger it (comma separated, any language)</label><input data-bot-k value="${esc((f.k||[]).join(', '))}">
      <button type="button" class="mini-btn red" onclick="S.adm.botRemove(${i})">Remove</button></fieldset>`).join('')}
    <p><button type="button" class="mini-btn" onclick="S.adm.botAdd()">+ Add question</button></p>
    <button type="button" class="btn" onclick="S.adm.botSave(this)">Save bot answers</button> ${BOTCFG.own?'<button type="button" class="btn ghost" onclick="S.adm.botReset(this)">Use standard answers</button>':''}
  </details>`;
}
function botCollect(){
  const faq=BOTCFG.faq.map(f=>({...f,q:{...f.q},a:{...f.a}}));
  for(const box of document.querySelectorAll('[data-bot-faq]')){
    const f=faq[+box.dataset.botFaq];if(!f)continue;
    const q=box.querySelector('[data-bot-q]').value.trim(),a=box.querySelector('[data-bot-a]').value.trim();
    if(q)f.q[botLang]=q;else delete f.q[botLang];
    if(a)f.a[botLang]=a;else delete f.a[botLang];
    f.k=box.querySelector('[data-bot-k]').value.split(',').map(x=>x.trim()).filter(Boolean);
  }
  BOTCFG.faq=faq;BOTCFG.enabled=!!$('#bot-on')?.checked;
}
const keepBotOpen=()=>{const d=$('#bot-editor');if(d)d.open=true;};
S.adm.botLang=v=>{botCollect();botLang=v;render();keepBotOpen();};
S.adm.botAdd=()=>{botCollect();BOTCFG.faq.push({id:'q'+Date.now().toString(36),q:{},a:{},k:[]});render();keepBotOpen();};
S.adm.botRemove=i=>{botCollect();BOTCFG.faq.splice(i,1);render();keepBotOpen();};
S.adm.botSave=async button=>{
  botCollect();button.disabled=true;
  try{BOTCFG={...BOTCFG,...await api('/api/admin/bot',{enabled:BOTCFG.enabled,faq:BOTCFG.faq})};toast('Bot answers saved');render();keepBotOpen();}
  catch(e){toast(e.message);button.disabled=false;}
};
S.adm.botReset=async button=>{
  button.disabled=true;
  try{await api('/api/admin/bot',{reset:true});await loadBot();toast('Standard answers restored');render();keepBotOpen();}
  catch(e){toast(e.message);button.disabled=false;}
};
function adminV() {
  if(ME.helplineLocked)return helplineRecoveryV();
  const owner = ME.role === 'super';
  const heading = `<h2>${owner ? 'Super Admin Panel' : 'Admin Panel'}</h2>${myWhatsAppV()}${providersV()}${sportbexV()}${oddsKeyV()}${botEditorV()}`;
  const retry = `<div class="card" role="alert">${esc(accountsError)} <button type="button" class="mini-btn" onclick="S.go('admin')">Retry</button></div>`;
  if (!ADM) return heading + (accountsError ? retry : '<div class="card empty" role="status">Loading accounts…</div>');
  const admins = ADM.users.filter(u => u.role === 'admin');
  const users = ADM.users.filter(u => u.role === 'user');
  const actions = u => `${(u.role==='admin'?u.budget:u.pts)>0 ? `<button class="mini-btn" onclick="S.adm.returnPoints(this,'${u.id}',${u.role==='admin'?u.budget:u.pts})" title="Return points"><span aria-hidden="true">−</span> Return Points</button> ` : ''}<button class="mini-btn" onclick="S.adm.reset(this,'${u.id}')">Reset Password</button> <button class="mini-btn ${u.blocked ? '' : 'red'}" onclick="S.adm.block('${u.id}',${!u.blocked})" aria-label="${u.blocked?'Unblock account':'Block account'}" title="${u.blocked?'Unblock account':'Block account'}"><span aria-hidden="true">${u.blocked?'✓':'⊘'}</span></button> <button type="button" class="mini-btn red" data-delete-account="${esc(u.id)}" onclick="S.adm.deleteAccount(this,this.dataset.deleteAccount)" aria-label="Delete Account" title="Delete Account"><span aria-hidden="true">🗑</span></button><div class="err" data-account-delete-error role="alert"></div>`;
  const rows = (list, kind) => list.length ? list.map(u => `<div class="form" data-account-search="${esc(u.name+' '+u.id+' '+(u.mobile||''))}" data-account-mobile="${esc(u.mobile||'')}" style="margin:8px 0"><b>${esc(u.name)}</b> <span class="sub">${esc(u.id)}${u.blocked ? ' · BLOCKED' : ''}</span>${u.mobile?`<p class="sub">Mobile: ${esc(u.mobile)}</p>`:''}${owner&&kind==='admin'?`<p class="sub">WhatsApp Helpline: ${u.helplineMobile?esc(u.helplineMobile):'Not configured'}</p>`:''}<p>${kind === 'admin' ? 'Remaining allocation: ' + fmt(u.budget) + ' · Users: ' + fmt(u.userCount||0) : owner ? '' : 'Balance: ' + fmt(u.pts) + ' · ' + fmt(u.placementTotals?.points||0) + ' points placed · ' + fmt(u.placementTotals?.count||0) + ' recorded placements'}</p>
    ${u.blocked ? '' : kind === 'admin' ? `<button class="mini-btn" onclick="S.adm.grant(this,'${u.id}',true)"><span aria-hidden="true">+</span> Allocate Points</button> ` : `<button class="mini-btn" onclick="S.adm.grant(this,'${u.id}')"><span aria-hidden="true">+</span> Add Points</button> `}${kind==='user'&&!owner?`<button type="button" class="mini-btn" data-history-player="${esc(u.id)}" onclick="S.adm.openPlayerHistory(this.dataset.historyPlayer)">View Bet History</button> `:''}<button class="mini-btn" type="button" data-mobile-account="${esc(u.id)}" onclick="S.adm.mobile(this,this.dataset.mobileAccount)">${u.mobile?'Edit mobile':'Add mobile'}</button> ${owner&&kind==='admin'?helplineActions(u):''}${actions(u)}</div>`).join('') : '<p class="sub">No accounts yet.</p>';
  const group=(label,list,adminAccount)=>`<section class="account-group" data-account-group><h3>${esc(label)} · ${fmt(list.length)} users</h3>${adminAccount?rows([adminAccount],'admin'):''}${rows(list,'user')}</section>`;
  const grouped=owner?[
    ...admins.map(a=>group(a.name+' ('+a.id+')',users.filter(u=>u.managerId===a.id),a)),
    ...(users.some(u=>u.managerId===ME.id)?[group('Created by Super Admin',users.filter(u=>u.managerId===ME.id))]:[]),
    ...(users.some(u=>!u.managerId)?[group('Manager not recorded',users.filter(u=>!u.managerId))]:[])
  ].join(''):rows(users,'user');
  const listing = `${owner?'<div class="mc-shortcuts"><button type="button" onclick="S.adm.refreshHelpline()">Refresh Helpline requests</button></div>':''}<section class="account-search-panel" aria-label="Find User"><label for="account-search">Find User</label><div><span aria-hidden="true">⌕</span><input type="search" id="account-search" placeholder="Search by name, Login ID or mobile" oninput="S.adm.filter(this.value)"></div></section>
    <p id="account-no-match" class="sub" hidden>No matching accounts.</p>
    <h2>${owner ? 'Admins and their users' : 'My Users'} (${users.length})</h2>${grouped||'<p class="sub">No accounts yet.</p>'}`;
  return `${heading}${accountsError ? retry : ''}${owner?listing:''}
    <h2 id="user-accounts">Create Account</h2><div class="form"><p class="sub"><button class="mini-btn" type="button" onclick="S.go('rules')">Rules: WhatsApp welcome and helpline</button></p>${credentialV()}
    <div class="two"><div><label for="cn">Name</label><input id="cn" placeholder="Account name"></div><div><label for="ci">Login ID</label><input id="ci" placeholder="e.g. ravi01" autocapitalize="none"></div></div>
    <label for="mobile-number">Mobile / WhatsApp number (required)</label><input id="mobile-number" type="tel" required value="+91" placeholder="+91 followed by 10 digits" autocomplete="tel">${owner?'<p class="sub">For Admin accounts, use the WhatsApp number their players may contact.</p>':''}<label for="cp">Temporary password (optional)</label>${passwordInput('cp','autocomplete="new-password" placeholder="Leave blank for a unique password"')}<div class="sub">User: 6+ characters. Admin: 10+. Both need a capital letter and a number.</div>
    <div class="err" id="cerr" role="status"></div><button class="btn" onclick="S.adm.create('user')">Create User</button> ${owner ? `<button class="btn ghost" onclick="S.adm.create('admin')">Create Admin</button>` : ''}</div>
    ${owner?'':listing}
    ${historyV()}${owner ? liveTvAdminV() + iptvAdminV() : ''}`;
}
S.adm.filter = value => {
  const needle=value.trim().toLocaleLowerCase(),rows=[...document.querySelectorAll('[data-account-search]')];
  const phone=/^[+\d(). -]+$/.test(needle)?needle.replace(/\D/g,''):'';
  for(const row of rows)row.hidden=!row.dataset.accountSearch.toLocaleLowerCase().includes(needle)&&!(phone&&row.dataset.accountMobile?.replace(/\D/g,'').includes(phone));
  for(const group of document.querySelectorAll('[data-account-group]'))group.hidden=!!needle&&![...group.querySelectorAll('[data-account-search]')].some(row=>!row.hidden);
  $('#account-no-match').hidden=!needle||rows.some(x=>!x.hidden);
};
S.adm.create = async role => {
  const epoch=sessionEpoch;
  try{
    const phone=$('#mobile-number'), mobile=phone.value.trim();
    if(!mobile||mobile==='+91'){
      $('#cerr').textContent='Enter the mobile number after +91';
      phone.focus();
      return;
    }
    const j=await api('/api/admin/create',{name:$('#cn').value,id:$('#ci').value,password:$('#cp').value,mobile,role});
    if(epoch!==sessionEpoch||st.tab!=='admin'||!management()||ME.helplineLocked)return;
    NEWCRED={id:j.user.id,name:j.user.name,mobile:j.user.mobile,pw:j.password,role:j.user.role??role,kind:'welcome'};
    render();focusCredential();
    await admin();focusCredential();
  }catch(e){
    if(epoch===sessionEpoch&&st.tab==='admin'){const field=$('#cerr');if(field)field.textContent=e.message;}
  }
};
S.adm.deleteAccount=async(button,id)=>{
  const confirmation=prompt('Delete '+id+'? The ID cannot sign in or be reused. Existing records follow the retention policy. Type the exact account ID to confirm.');
  if(confirmation===null)return;
  if(confirmation!==id)return toast('Account ID does not match. Nothing was deleted.');
  const epoch=sessionEpoch;
  const error=button.closest?.('[data-account-search]')?.querySelector('[data-account-delete-error]');
  if(error)error.textContent='';
  button.disabled=true;
  try{
    const result=await api('/api/admin/delete-account',{id,confirmation});
    if(epoch!==sessionEpoch||!management())return;
    if(result.deleted!==true)throw Error('Account deletion not confirmed');
    // Invalidate reads started before this confirmed deletion.
    accountsRequest++;
    if(ADM){
      const removed=ADM.users.find(u=>u.id===id);
      ADM={...ADM,users:ADM.users.filter(u=>u.id!==id).map(u=>
        removed?.role==='user'&&removed.managerId===u.id&&u.role==='admin'
          ? {...u,userCount:Math.max(0,(u.userCount||0)-1)} : u)};
    }
    if(NEWCRED?.id===id)NEWCRED=null;
    if(HISTORY.uid===id){
      historyRequest++;HISTORY={uid:'',bets:[],next:null,loaded:false,busy:false,error:''};
    }
    accountsError='';
    if(st.tab==='admin'){render();toast('Account deleted');await admin();}
  }catch(e){if(epoch===sessionEpoch&&management()){if(error)error.textContent=e.message;toast(e.message);}}
  finally{button.disabled=false;}
};
S.adm.mobile=async(button,id)=>{
  const user=ADM?.users.find(u=>u.id===id);if(!user)return;
  const value=prompt('Mobile number for '+user.name+' (+91 followed by 10 Indian digits, or another country code). Leave blank to remove.',user.mobile||'+91');
  if(value===null)return;
  button.disabled=true;
  try{await api('/api/admin/account-mobile',{id,mobile:value});await admin();toast(value.trim()?'Mobile number saved':'Mobile number removed');}
  catch(e){toast(e.message);}
  finally{button.disabled=false;}
};
S.adm.helpline=async(button,id)=>{
  if(ME?.role!=='super')return;
  const manager=ADM?.users.find(u=>u.id===id&&u.role==='admin');if(!manager)return;
  const value=prompt('WhatsApp Helpline for '+manager.name+'. Only their players will get this link. Leave blank to remove it.',manager.helplineMobile||manager.mobile||'');
  if(value===null)return;
  button.disabled=true;
  try{await api('/api/admin/whatsapp-helpline',{id,mobile:value});await admin();toast(value.trim()?'WhatsApp Helpline saved':'WhatsApp Helpline removed');}
  catch(e){toast(e.message);}
  finally{button.disabled=false;}
};
S.adm.requestHelpline=async(button)=>{
  if(ME?.role!=='admin'||!ME.helplineLocked)return;
  const mobile=$('#recovery-whatsapp').value.trim();
  if(!mobile)return toast('Enter the new WhatsApp number');
  button.disabled=true;
  try{const j=await api('/api/admin/helpline-recovery',{mobile});ME=j.me;render();toast('Replacement sent to Super Admin for approval');}
  catch(e){toast(e.message);}
  finally{button.disabled=false;}
};
S.adm.helplineStatus=async(button,id,action)=>{
  if(ME?.role!=='super')return;
  const manager=ADM?.users.find(u=>u.id===id&&u.role==='admin');if(!manager)return;
  let mobile='';
  if(action==='suspend'){
    if(!confirm('Pause '+manager.name+'’s Admin panel and WhatsApp link? They can still sign in to request a new number.'))return;
  }else if(action==='approve'&&manager.helplineRequest){
    const entry=prompt('After checking their new WhatsApp works, enter the requested number to reactivate '+manager.name+': '+manager.helplineRequest.mobile,'');
    if(entry===null)return;
    mobile=entry.trim();if(!mobile)return toast('Enter the approved WhatsApp number');
  }else return;
  button.disabled=true;
  try{await api('/api/admin/whatsapp-status',{id,action,mobile});await admin();toast(action==='approve'?'Admin panel reactivated':'Admin panel and Helpline paused');}
  catch(e){toast(e.message);}
  finally{button.disabled=false;}
};
S.adm.refreshHelpline=()=>{if(ME?.role==='super')void admin();};
S.adm.history = loadHistory;
S.adm.openPlayerHistory = uid => {
  if(ME?.role!=='admin'||!ADM?.users.some(u=>u.role==='user'&&u.id===uid))return;
  void loadHistory(uid).then(()=>{
    if(st.tab!=='admin'||HISTORY.uid!==uid)return;
    const heading=$('#player-history');
    heading?.focus?.({preventScroll:true});
    heading?.scrollIntoView?.({block:'start'});
  });
};
S.adm.setTv = async (button, remove = false) => {
  const msg = $('#tv-message'), mid = $('#tv-match').value, url = $('#tv-url').value.trim();
  if (!mid) { msg.textContent = 'Select a real match'; return; }
  if (!remove && !url) { msg.textContent = 'Enter the official YouTube link'; return; }
  if (remove && !confirm('Remove the Live TV link for this match?')) return;
  button.disabled = true;
  try {
    await api('/api/admin/live-tv', { mid, url: remove ? '' : url, authorized: $('#tv-authorized').checked });
    msg.textContent = remove ? 'Live TV link removed' : 'Live TV link saved for this match';
    if (remove) $('#tv-url').value = '';
  } catch (e) { msg.textContent = e.message; }
  finally { button.disabled = false; }
};
/* ---------- IP TV channels (users) and the Super Admin's IP TV desk ---------- */
let TVCH={list:null,error:'',sel:''}, IPA=null;
async function loadTvChannels(){
  try{const j=await api('/api/iptv/channels');TVCH.list=Array.isArray(j.channels)?j.channels:[];TVCH.error='';}
  catch(e){TVCH.error=e.message;TVCH.list=TVCH.list||[];}
  if(st.tab==='tv')render();
}
function tvChannels(){const d=$('#sport-drawer');if(d)d.open=false;st.tv=false;go('tv');loadTvChannels();}
function tvPick(id){if(!TVCH.list?.some(c=>c.id===id))return;TVCH.sel=id;st.tv=true;render();scrollTo(0,0);}
const chGroups=list=>{const g=new Map();for(const c of list){const k=c.group||'Channels';if(!g.has(k))g.set(k,[]);g.get(k).push(c);}return [...g];};
function tvChannelsV(){
  const head='<h2 class="tv-head"><svg class="ht-ico" viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="12.5" rx="2.5"/><path d="M8.5 2.5 12 6l3.5-3.5M9 21h6"/></svg>Live TV channels</h2>';
  if(!TVCH.list)return head+'<div class="card empty" role="status">Loading channels…</div>';
  const sel=TVCH.list.find(c=>c.id===TVCH.sel)||null;
  const frame=sel&&st.tv?`<div class="tvbox tvauto"><iframe title="Live TV" src="/live-tv.html?ch=${encodeURIComponent(sel.id)}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe></div>`:'';
  const dock=sel?matchTvDock({id:'ch:'+sel.id},frame,'<div class="card empty">Live TV is off.</div>'):'';
  const card=c=>`<button type="button" class="tvch${c.id===TVCH.sel?' on':''}" data-id="${esc(c.id)}" aria-pressed="${c.id===TVCH.sel}" onclick="S.tvPick(this.dataset.id)">${c.logo&&/^https:\/\//.test(c.logo)?`<img src="${esc(c.logo)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">`:'<span class="tvch-ico" aria-hidden="true">📺</span>'}<b>${esc(c.name)}</b>${c.test?'<small class="tvch-test">TEST</small>':c.free?'<small class="tvch-lic">FREE</small>':'<small class="tvch-lic">LIVE</small>'}</button>`;
  const body=`${sel?`<p class="tvch-now">Now playing: <b>${esc(sel.name)}</b>${sel.test?' · test channel, not a match':''}</p>`:'<p class="sub">Pick a channel to start watching.</p>'}
    ${TVCH.error?`<div class="card" role="alert">${esc(TVCH.error)} <button type="button" class="mini-btn" onclick="S.tvChannels()">Retry</button></div>`:''}
    ${chGroups(TVCH.list).map(([g,cs])=>`<section class="tvch-group"><h3>${esc(g)}</h3><div class="tvch-grid">${cs.map(card).join('')}</div></section>`).join('')}
    <p class="sub">Free sports TV: official free channels sent by their own broadcaster, checked to play every 6 hours. Test channels only check the player. Licensed channels appear when the Super Admin adds them.</p>`;
  return dock+'<div class="match-tv-details">'+head+body+'</div>';
}
async function loadIptvAdmin(){
  if(ME?.role!=='super')return;
  try{const j=await api('/api/admin/iptv');IPA={...j,msg:IPA?.msg||'',imp:IPA?.imp||null};}
  catch(e){IPA={channels:[],own:[],links:{},msg:e.message,imp:null};}
  if(st.tab==='admin')render();
}
function iptvMatchName(id){
  const m=LIST.find(x=>x.id===id);if(m)return m.teams[0].n+' vs '+m.teams[1].n;
  for(const s of SPORTS?.sports||[])for(const l of s.leagues)for(const x of l.matches)if(x.id===id)return s.name+' · '+(x.f||x.t);
  return id;
}
function iptvMatchOptions(){
  const cricket=LIST.filter(m=>!m.demo).map(m=>`<option value="${esc(m.id)}">${esc(m.teams[0].n)} vs ${esc(m.teams[1].n)} · ${esc(m.league)}</option>`).join('');
  const other=(SPORTS?.sports||[]).filter(s=>s.id!=='cricket').map(s=>{const o=s.leagues.flatMap(l=>l.matches.filter(m=>!m.ended&&/^x:/.test(m.id)).slice(0,30).map(m=>`<option value="${esc(m.id)}">${esc(m.f||m.t)} · ${esc(l.league)}</option>`)).join('');return o?`<optgroup label="${esc(s.name)}">${o}</optgroup>`:'';}).join('');
  return '<option value="">Select a real match</option>'+(cricket?`<optgroup label="Cricket">${cricket}</optgroup>`:'')+other;
}
function iptvAdminV(){
  if(ME?.role!=='super')return '';
  if(!IPA){loadIptvAdmin();return '<h2>IP TV channels</h2><div class="card empty" role="status">Loading IP TV…</div>';}
  const own=IPA.own||[], links=Object.entries(IPA.links||{}), licensed=(IPA.channels||[]).filter(c=>!c.test&&!c.free);
  const imp=IPA.imp?(()=>{const by=new Map();for(const x of IPA.imp.skipped){const k=String(x.reason||'skipped');if(!by.has(k))by.set(k,[]);by.get(k).push(x.name||'(no name)');}
    return `<div class="iptv-result" role="status"><p><b>${IPA.imp.added.length} added</b> · ${IPA.imp.skipped.length} skipped · ${IPA.imp.found} found in the playlist</p>${by.size?`<div class="iptv-skipped">${[...by].map(([why,names])=>`<details${by.size===1?' open':''}><summary><b>${names.length}</b> ${esc(why)}</summary><ul>${names.map(n=>`<li>${esc(n)}</li>`).join('')}</ul></details>`).join('')}</div>${IPA.imp.skipped.some(x=>x.paid)?'<p class="sub">Paid channels are never added from a playlist. If this site holds a licence for one, add it by hand in step 2 with the rights box ticked.</p>':''}`:''}</div>`;})():'';
  return `<h2>IP TV channels</h2>
  <div class="form iptv-desk">
    <p class="sub">Developers: paste only stream links this site has a licence or the owner’s permission to show. Paid channels are never imported from a playlist.</p>
    <div id="iptv-message" class="err" role="status">${esc(IPA.msg||'')}</div>
    <h3>1 · Try any m3u8 link</h3>
    <label for="iptv-try">Stream link (https, ends in .m3u8)</label><input id="iptv-try" type="url" placeholder="https://…/index.m3u8" autocomplete="off">
    <button class="btn ghost" type="button" onclick="S.adm.iptvTry()">▶ Play this link</button>
    <h3>2 · Add a licensed channel</h3>
    <label for="iptv-name">Channel name</label><input id="iptv-name" maxlength="60" autocomplete="off">
    <label for="iptv-url">Stream link (https, ends in .m3u8)</label><input id="iptv-url" type="url" placeholder="https://…/index.m3u8" autocomplete="off">
    <label for="iptv-group">Group (optional)</label><input id="iptv-group" maxlength="40" placeholder="Sports" autocomplete="off">
    <label for="iptv-logo">Logo link (optional, https)</label><input id="iptv-logo" type="url" autocomplete="off">
    <label><input id="iptv-authorized" type="checkbox" style="width:auto"> This site has the right to show this channel.</label>
    <button class="btn" type="button" onclick="S.adm.iptvAdd(this)">Add channel</button>
    <h3>3 · Import an m3u playlist</h3>
    <label for="iptv-text">Paste the playlist</label><textarea id="iptv-text" rows="5" placeholder="#EXTM3U&#10;#EXTINF:-1 group-title=&quot;Sports&quot;,Channel name&#10;https://…/index.m3u8"></textarea>
    <label for="iptv-list-url">or its https link</label><input id="iptv-list-url" type="url" placeholder="https://…/playlist.m3u" autocomplete="off">
    <label><input id="iptv-import-authorized" type="checkbox" style="width:auto"> This site has the right to show these channels.</label>
    <button class="btn" type="button" onclick="S.adm.iptvImport(this)">Import channels</button>${imp}
    <h3>4 · Attach a channel to a match</h3>
    <label for="iptv-match">Match</label><select id="iptv-match">${iptvMatchOptions()}</select>
    <label for="iptv-channel">Channel</label><select id="iptv-channel"><option value="">Select a licensed channel</option>${licensed.map(c=>`<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select>
    <p class="sub">${licensed.length?'The channel plays first in that match’s Live TV.':'Add a licensed channel first. Test channels are never attached to a match.'}</p>
    <button class="btn" type="button" onclick="S.adm.iptvLink(this)">Attach</button>
    ${links.length?`<ul class="iptv-list">${links.map(([mid,cid])=>`<li><span>${esc(iptvMatchName(mid))} → <b>${esc((IPA.channels||[]).find(c=>c.id===cid)?.name||cid)}</b></span><button type="button" class="mini-btn red" data-mid="${esc(mid)}" onclick="S.adm.iptvUnlink(this,this.dataset.mid)">Remove</button></li>`).join('')}</ul>`:''}
    <h3>5 · Default channel for all live matches</h3>
    <p class="sub">A live match with no channel of its own plays, in this order: your saved channel whose name or group has a team or the series, then one with the sport (Cricket, Football, Tennis…), then the default below.</p>
    <p class="sub" id="iptv-default-note">${(()=>{const d=licensed.find(c=>c.id===IPA.defaultChannelId);return d?`Now: <b>${esc(d.name)}</b> plays in every live match that has no channel of its own. A channel you attach to a match still comes first.`:licensed.length?'No default yet. Choose one of your saved channels and tap Set as Default for Live Matches.':'Save your own channel first in step 2, with the rights box ticked. Then it can be the default here. Test channels and free TV channels cannot be the default.';})()}</p>
    ${licensed.length?`<label for="iptv-default">Default channel</label><select id="iptv-default">${licensed.map(c=>`<option value="${esc(c.id)}"${c.id===IPA.defaultChannelId?' selected':''}>${esc(c.name)}</option>`).join('')}</select>
    <button class="btn" type="button" id="iptv-default-set" onclick="S.adm.iptvDefault(this,document.getElementById('iptv-default').value,true)">★ Set as Default for Live Matches</button>${IPA.defaultChannelId?` <button class="btn ghost" type="button" onclick="S.adm.iptvDefault(this,'',false)">Turn off default</button>`:''}`:''}
    <h3>Channels (${own.length} licensed + test channels)</h3>
    <ul class="iptv-list">${(IPA.channels||[]).map(c=>`<li><span><b>${esc(c.name)}</b> <small>${esc(c.group||'')}</small>${c.test?' <small class="tvch-test">TEST</small>':''}</span><span><button type="button" class="mini-btn" data-id="${esc(c.id)}" onclick="S.adm.iptvPlay(this.dataset.id)">▶ Play</button>${c.test||c.free?'':(c.id===IPA.defaultChannelId?` <button type="button" class="mini-btn iptv-default on" aria-pressed="true" data-id="${esc(c.id)}" onclick="S.adm.iptvDefault(this,this.dataset.id,false)">★ Default for live matches</button>`:` <button type="button" class="mini-btn iptv-default" aria-pressed="false" data-id="${esc(c.id)}" onclick="S.adm.iptvDefault(this,this.dataset.id,true)">☆ Set as Default for Live Matches</button>`)+` <button type="button" class="mini-btn red" data-id="${esc(c.id)}" onclick="S.adm.iptvRemove(this,this.dataset.id)">Remove</button>`}</span></li>`).join('')}</ul>
  </div>`;
}
function iptvPreview(src,title){
  let o=$('#iptv-preview');
  if(!o){o=document.createElement('div');o.id='iptv-preview';o.className='iptv-preview';o.setAttribute('role','dialog');o.setAttribute('aria-modal','true');document.body.append(o);}
  o.innerHTML=`<div class="iptv-preview-box"><div class="tvbar"><span>📺 ${esc(title)}</span><button type="button" class="mini-btn" onclick="S.adm.iptvClose()">Close</button></div><div class="tvbox"><iframe title="Stream check" src="${esc(src)}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe></div></div>`;
  o.hidden=false;
}
const iptvMsg=t=>{if(IPA)IPA.msg=t;const m=$('#iptv-message');if(m)m.textContent=t;};
S.tvChannels=tvChannels;S.tvPick=tvPick;
S.adm.iptvClose=()=>{const o=$('#iptv-preview');if(o){o.innerHTML='';o.hidden=true;}};
S.adm.iptvTry=()=>{const u=$('#iptv-try').value.trim();let ok=false;try{const x=new URL(u);ok=x.protocol==='https:'&&/\.m3u8$/i.test(x.pathname)&&!x.username&&!x.password;}catch{}
  if(!ok)return iptvMsg('Use an https link that ends in .m3u8.');iptvMsg('');iptvPreview('/live-tv.html?url='+encodeURIComponent(u),'Link check');};
S.adm.iptvPlay=id=>{const c=IPA?.channels?.find(x=>x.id===id);if(c)iptvPreview('/live-tv.html?ch='+encodeURIComponent(id),c.name);};
S.adm.iptvAdd=async button=>{
  button.disabled=true;
  try{const j=await api('/api/admin/iptv/channel',{name:$('#iptv-name').value,url:$('#iptv-url').value.trim(),group:$('#iptv-group').value,logo:$('#iptv-logo').value.trim(),authorized:$('#iptv-authorized').checked});
    IPA.msg='Channel added: '+j.channel.name;await loadIptvAdmin();}
  catch(e){iptvMsg(e.message);}finally{button.disabled=false;}
};
S.adm.iptvImport=async button=>{
  button.disabled=true;
  try{const j=await api('/api/admin/iptv/import',{text:$('#iptv-text').value,url:$('#iptv-list-url').value.trim(),authorized:$('#iptv-import-authorized').checked});
    IPA.imp=j;IPA.msg='';await loadIptvAdmin();}
  catch(e){iptvMsg(e.message);}finally{button.disabled=false;}
};
S.adm.iptvLink=async button=>{
  const mid=$('#iptv-match').value,channel=$('#iptv-channel').value;
  if(!mid)return iptvMsg('Select a real match');if(!channel)return iptvMsg('Select a licensed channel');
  button.disabled=true;
  try{await api('/api/admin/iptv/link',{mid,channel});IPA.msg='Channel attached to '+iptvMatchName(mid);await loadIptvAdmin();}
  catch(e){iptvMsg(e.message);}finally{button.disabled=false;}
};
S.adm.iptvUnlink=async(button,mid)=>{
  if(!confirm('Remove the channel from this match?'))return;button.disabled=true;
  try{await api('/api/admin/iptv/link',{mid,channel:''});IPA.msg='Channel removed from the match';await loadIptvAdmin();}
  catch(e){iptvMsg(e.message);button.disabled=false;}
};
S.adm.iptvDefault=async(button,id,on)=>{
  button.disabled=true;const c=IPA?.channels?.find(x=>x.id===id);
  try{await api('/api/admin/iptv/default',{channel:on?id:''});IPA.msg=on?(c?.name||'Channel')+' now plays in every live match that has no channel of its own':'Default channel turned off';await loadIptvAdmin();}
  catch(e){iptvMsg(e.message);button.disabled=false;}
};
S.adm.iptvRemove=async(button,id)=>{
  if(!confirm('Remove this channel? It also leaves every match it is attached to.'))return;button.disabled=true;
  try{await api('/api/admin/iptv/channel',{id,remove:true});IPA.msg='Channel removed';await loadIptvAdmin();}
  catch(e){iptvMsg(e.message);button.disabled=false;}
};
S.adm.grant = async (button, id, allocate=false) => {
  const owner=ME.role==='super';
  const input = prompt((allocate ? 'Allocate points to ' : 'Add points to ') + id + ':');
  if (input == null) return;
  const amount=Number(input);
  if (!/^\d+$/.test(input.trim()) || !Number.isSafeInteger(amount) || amount < 1) return toast('Enter a positive whole number of points');
  if (!owner && amount > ADM.budget) return toast('Enter whole points within your available allocation');
  const pendingKey=JSON.stringify([ME.id,allocate,id,amount]);
  const requestId=pendingGrants.get(pendingKey) ?? crypto.randomUUID();
  pendingGrants.set(pendingKey,requestId);
  button.disabled=true;
  try { await api(allocate ? '/api/admin/allocate' : '/api/admin/grant-points',{id,amount,requestId}); pendingGrants.delete(pendingKey);await admin();toast(fmt(amount)+' demo points added to '+id); }
  catch(e) { toast(e.message); }
  finally { button.disabled=false; }
};
S.adm.returnPoints = async (button,id,balance) => {
  const raw=prompt('How many points should be returned from '+id+'? Current balance: '+fmt(balance)+' points. Enter the exact amount.','');
  if(raw===null)return;
  const amount=Number(raw);
  if(!/^\d+$/.test(raw.trim())||!Number.isSafeInteger(amount)||amount<1||amount>balance)return toast('Enter whole points within the displayed balance');
  if(!confirm('Return '+fmt(amount)+' points from '+id+'? The balance will be '+fmt(balance-amount)+' points.'))return;
  const key=JSON.stringify([ME.id,'return',id,amount,balance]),requestId=pendingGrants.get(key)??crypto.randomUUID();
  pendingGrants.set(key,requestId);button.disabled=true;
  try {await api('/api/admin/reset-points',{id,expected:balance,amount,requestId});pendingGrants.delete(key);await admin();toast(fmt(amount)+' demo points returned');}
  catch(e){toast(e.message);}
  finally{button.disabled=false;}
};
S.adm.reset = async (button,id) => {
  if(!confirm('Generate a new password for '+id+'? Their current password and sessions will stop working.'))return;
  const epoch=sessionEpoch;
  button.disabled=true;
  try{
    const j=await api('/api/admin/reset',{id});
    if(epoch!==sessionEpoch||!management()||ME.helplineLocked)return;
    NEWCRED={id:j.user.id,name:j.user.name,mobile:j.user.mobile,pw:j.password,kind:'reset'};
    await admin();focusCredential();
  }catch(e){if(epoch===sessionEpoch)toast(e.message);}
  finally{button.disabled=false;}
};
S.adm.copyCredential=async part=>{
  if(!NEWCRED||!management()||ME.helplineLocked||!['password','message'].includes(part))return;
  const snapshot=NEWCRED;
  const out=part==='password'?snapshot.pw:accountMessage(snapshot);
  try{
    if(typeof globalThis.navigator?.clipboard?.writeText!=='function')throw Error('Clipboard unavailable');
    await navigator.clipboard.writeText(out);
    if(NEWCRED!==snapshot||st.tab!=='admin')return;
    $('#credential-feedback').textContent=part==='password'?'Password copied.':'Message copied. Paste it in the recipient’s WhatsApp chat.';
  }catch{
    if(NEWCRED!==snapshot||st.tab!=='admin')return;
    if(part==='password'){$('#credential-password').focus();$('#credential-password').select();}
    else{
      const field=$('#credential-copy-text');
      $('#credential-copy-fallback').hidden=false;field.value=out;field.focus();field.select();
    }
    $('#credential-feedback').textContent='Use your device’s Copy option to copy the selected text.';
  }
};
S.adm.block = async (id, b) => { try { await api('/api/admin/block', { id, blocked: b }); admin(); } catch (e) { toast(e.message); } };
S.adm.hideCredential = () => { NEWCRED = null; render(); };
S.fancyDeclare = async (mid, key, isVoid) => {
  const input=[...document.querySelectorAll('.fd-runs')].find(e=>e.dataset.fd===key), runs=input?.value?.trim()??'';
  if(!isVoid&&!/^\d{1,4}$/.test(runs))return toast('Enter the final runs');
  if(!confirm(isVoid?'Void this Fancy line? All open points on it are returned.':'Declare '+runs+' runs for this line? Open points settle now.'))return;
  try{await api('/api/admin/fancy-result',isVoid?{mid,key,void:true}:{mid,key,runs:Number(runs)});toast(isVoid?'Line voided':'Result declared');if(st.tab==='review')await loadReview();else await loadMatch();}catch(e){toast(e.message);}
};
S.cashout = async (mid, mk, value) => {
  if (!confirm('Cash out now for ' + (value > 0 ? '+' : value < 0 ? '−' : '') + fmt(Math.abs(value)) + ' pts? Your open bets on this market close at this result.')) return;
  try { const j = await api('/api/cashout', { mid, mk, value }); ME = j.me; toast('Cashed out ' + (j.value >= 0 ? '+' : '−') + fmt(Math.abs(j.value)) + ' pts'); await loadMatch(); }
  catch (e) { toast(e.message); await loadMatch(); }
};
S.adm.pwLater = () => { PW_LATER = true; render(); };
S.adm.pwNow = () => { go('board'); $('#op')?.focus(); };
S.adm.pw = async () => { try { const j = await api('/api/password', { old: $('#op').value, password: $('#np').value }); TOKEN = j.token; ls.set('tok', TOKEN); await loadMe(); toast('Password changed'); $('#op').value = $('#np').value = ''; render(); } catch (e) { $('#perr').textContent = e.message; } };

/* ---------- bet slip ---------- */
const QUICK_POINTS=[100,500,1000,2000,5000,10000,25000,50000,100000,150000,200000,250000];
function slipOpen(mkKey, ri, kind, lv, previousRate = null) {
  if (GUEST || ME?.role !== 'user' || !mayPick(pickMatch())) return;
  const m = pickMatch(); if (!m || isClosed(m) || m.susp) return toast('Market suspended');
  const mk = m.markets?.find(x => x.key === mkKey), r = mk?.run?.[ri];
  if (!r) return;
  const rate = (kind === 'back' ? r.b : r.l)?.[lv || 0];
  if (mk.type !== 'fancy' && (!['back','lay'].includes(kind) || !Number.isFinite(rate) || rate <= 0 || (mk.type === 'odds' && rate <= 1))) return;
  if (mk.type === 'fancy' && !['yes','no'].includes(kind)) return;
  if (r.susp) return toast('This line is suspended');
  slip = mk.type === 'fancy' ? { mk: r.key, mkName: r.n, type: 'fancy', kind, line: kind === 'no' ? r.no : r.yes, ...(mk.exchange ? { rate: kind === 'no' ? (r.noRate ?? 100) : (r.yesRate ?? 100) } : {}), runner: `${r.n} ${kind.toUpperCase()}` } : { mk: mk.key, mkName: mk.name, type: mk.type, kind, rate, runner: r.n };
  slip.mid=m.id;
  oddsChangeNoticeId=null;
  const oldNotice=$('#odds-change-notice');if(oldNotice)oldNotice.hidden=true;
  slip.choice = `${m.id}:${mk.key}:${ri}:${kind}:${lv || 0}`;
  paintQuoteChoice();
  const e = $('#slip'), isB = kind === 'back' || kind === 'yes'; e.className = 'slip on ' + (isB ? 'b' : 'l');
  e.innerHTML = `<div class="hd"><span><span class="tag ${isB ? 'b' : 'l'}">${kind.toUpperCase()}</span> ${esc(slip.runner)}</span><button onclick="S.slipClose()">✕</button></div><div class="sub" style="margin:-4px 0 8px">${esc(m.teams[0].n)} v ${esc(m.teams[1].n)} · ${esc(slip.mkName)}</div>
  ${previousRate === null ? '' : `<p class="quote-change" role="status">Rate changed from ${previousRate} to ${slip.rate}. Review updated rate before placing points.</p>`}
  <div class="row"><div><label>${slip.type === 'fancy' ? 'Line' : slip.type === 'bm' ? 'Rate' : 'Odds'}</label><input value="${slip.type === 'fancy' ? slip.line + (slip.rate ? ' · rate ' + slip.rate : '') : slip.rate}" readonly></div><div><label>Points</label><input id="stk" type="number" inputmode="numeric" min="0" step="1" value="" placeholder="0"></div></div>
  <div class="quick-points" role="group" aria-label="Quick points"><div class="quick-points-label"><span>Quick points</span><button type="button" class="mini-btn" aria-label="Clear points" onclick="S.setStake(0)">Clear</button></div><div class="quick-points-grid">${QUICK_POINTS.map(c => `<button type="button" aria-label="Add ${fmt(c)} points" onclick="S.addStake(${c})">+${c>=1000?c/1000+'k':c}</button>`).join('')}</div></div><div class="pr" id="calc" aria-live="polite"></div>
  <div class="act"><button class="btn ghost" onclick="S.slipClose()">Cancel</button><button class="btn" id="pl" onclick="S.place()">Place bet</button></div>`;
  $('#stk').oninput = calc; calc();
}
function setStake(v) {
  if(!slip||slip.submitting||!$('#stk'))return;
  $('#stk').value=v; calc();
}
function addStake(delta){
  if(!slip||slip.submitting||!$('#stk')||!QUICK_POINTS.includes(delta))return;
  const before=Number($('#stk').value);
  if(!Number.isSafeInteger(before)||before<0)return;
  const next=before+delta;
  if(!Number.isSafeInteger(next))return;
  setStake(next);
}
function draftOutcome(market, runner){
  const M=pickMatch();if(!slip?.review||M?.id!==slip.mid||isClosed(M)||M.susp||slip.mk!==market||slip.type==='fancy')return null;
  const win=slip.kind==='lay'?runner!==slip.runner:runner===slip.runner;
  return win?slip.review.win:-slip.review.risk;
}
function draftOutcomeBadge(market,runner){
  const n=draftOutcome(market,runner);
  return n===null?'':`<span class="pnl ${pointTone(n)}">Preview ${pointSign(n)}</span>`;
}
function paintDraftOutcomes(){
  for(const node of $('#view').querySelectorAll('[data-draft-market]'))node.innerHTML=draftOutcomeBadge(node.dataset.draftMarket,node.dataset.draftRunner);
}
function calc() {
  if(!slip || !$('#stk')) return;
  const order={...slip,stake:Number($('#stk').value)}, quote=pointsQuote(order);
  const check=pointPlacementCheck(order,ME.pts,Number.isSafeInteger(USED)?USED:0);
  slip.review=quote.error?null:quote;
  paintDraftOutcomes();
  const warning=check.code==='BALANCE_LIMIT'
    ? check.error+' Available: '+fmt(ME.pts)+' pts.'
    : check.error?.replace('demo points','points');
  const condition=slip.type==='fancy' ? 'If this selection wins'
    : 'If '+slip.runner+(slip.kind==='lay'?' loses':' wins');
  const lossCondition=slip.type==='fancy'?'If this selection loses':'If '+slip.runner+(slip.kind==='lay'?' wins':' loses');
  $('#calc').innerHTML=quote.error
    ? '<span class="slip-preflight-label">Review · Not placed</span><p>'+esc(warning)+'</p>'
    : '<span class="slip-preflight-label">Review · Not placed</span>'
      +'<div class="slip-preflight-grid">'
      +'<div><small>'+esc(condition)+'</small><strong class="preview-plus">+'+fmt(quote.win)+' pts</strong><span>Total returned: '+fmt(quote.risk+quote.win)+' pts</span></div>'
      +'<div><small>'+esc(lossCondition)+'</small><strong class="preview-minus">−'+fmt(quote.risk)+' pts</strong><span>Points held if placed: '+fmt(quote.risk)+' pts</span></div></div>'
      +(warning?'<p class="slip-preview-warning">'+esc(warning)+'</p>':'');
  $('#pl').disabled=!!(check.error||slip.submitting);
}
function oddsChanged(mid){oddsChangeNoticeId=mid;slipClose();toast(ODDS_CHANGED_NOTICE);render();}
async function place() {
  const M=pickMatch(), sportPage=st.tab==='smatch';
  if(GUEST||ME?.role!=='user'||!mayPick(M))return;
  const b=slip,button=$('#pl');
  if(!b||!button||button.disabled||b.submitting)return;
  b.submitting=true;
  const mid=M.id,viewEpoch=matchViewEpoch,epoch=sessionEpoch;
  const sameView=()=>st.tab===(sportPage?'smatch':'match')&&pickMatch()?.id===mid&&matchViewEpoch===viewEpoch;
  const reload=()=>sportPage?loadSportMatch():loadMatch();
  button.disabled=true;
  try{
    const j=await api('/api/bet',{mid,mk:b.mk,kind:b.kind,rate:b.rate,line:b.line,runner:b.type==='fancy'?undefined:b.runner,stake:$('#stk').value});
    if(epoch!==sessionEpoch||!ME)return;
    ME=j.me;
    if(sameView()&&j.bet?.id&&j.bet.mid===mid){
      appliedMatchRequest=Math.max(appliedMatchRequest,matchRequest+1);
      MINE=[j.bet,...MINE.filter(x=>x.id!==j.bet.id)];
      if(Number.isSafeInteger(j.used))USED=j.used;
      if(slip===b)slipClose();
      render();
      document.getElementById?.('match-placed-title')?.scrollIntoView?.({block:'center'});
      reload();
    } else if(st.tab==='bets') void bets();
    toast('Points placed · '+fmt(j.bet?.stake)+' pts');
    wallet();
  }catch(e){
    if(epoch!==sessionEpoch)return;
    b.submitting=false;
    if(e.code==='MARKET_SUSPENDED'){
      if(sameView()&&slip===b){slipClose();void reload();}
      toast(e.message);
      return;
    }
    if(e.code==='ODDS_CHANGED'){
      if(sameView()&&slip===b){oddsChanged(mid);void reload();}
      else toast(ODDS_CHANGED_NOTICE);
      return;
    }
    toast(e.message);
    if(sameView()&&slip===b){calc();reload();}
  }
}
function paintQuoteChoice() {
  for (const button of $('#view').querySelectorAll('[data-quote-choice]')) {
    button.setAttribute('aria-pressed', String(button.dataset.quoteChoice === slip?.choice));
  }
}
function slipClose() { $('#slip').className = 'slip'; slip = null; paintQuoteChoice(); paintDraftOutcomes(); }

/* ---------- render loop ---------- */
/* ---------- all sports: side menu (sports > competitions > matches, live first) and the score page for sports other than cricket ---------- */
// Match-start alerts on this phone, for every sport: once when a match is 15 minutes away, once when it goes live.
const START_SOON_MS=15*60e3, START_FRESH_MS=10*60e3, startSeen=new Map();
function matchStartAlerts(data,now=Date.now()){
  const out=[];
  for(const sport of data?.sports??[])for(const league of sport?.leagues??[])for(const m of league?.matches??[]){
    if(!m?.id||m.ended)continue;
    const start=matchStartAt(m),was=startSeen.get(m.id),key='start-alert:'+m.id,done=ls.get(key)||'';
    startSeen.set(m.id,!!m.live);
    let stage=null;
    if(m.live){if(done!=='live'&&(was===false||(Number.isFinite(start)&&now>=start&&now-start<START_FRESH_MS)))stage='live';}
    else if(!done&&Number.isFinite(start)&&start>now&&start-now<=START_SOON_MS)stage='soon';
    if(stage){ls.set(key,stage);out.push({id:m.id,sport:sport.id,name:String(m.f||m.t||'Match'),stage,start});}
  }
  return out;
}
function startAlertText(a,now=Date.now()){
  return a.stage==='live'?a.name+' has started · Live now':a.name+' starts in '+Math.max(1,Math.ceil((a.start-now)/60e3))+' min';
}
function showStartAlerts(alerts,now=Date.now()){
  if(!alerts?.length||management())return;
  const live=alerts.filter(a=>a.stage==='live'),list=live.length?live:alerts,first=list[0];
  const bar=$('#start-alert');if(!bar)return toast(startAlertText(first,now)+(list.length>1?' · +'+(list.length-1)+' more':''));
  bar.innerHTML=list.slice(0,3).map(a=>`<button type="button" class="start-alert-item${a.stage==='live'?' is-live':''}" data-alert-id="${esc(a.id)}" data-alert-sport="${esc(a.sport)}" onclick="S.openStartAlert(this.dataset.alertId,this.dataset.alertSport)"><b>${a.stage==='live'?'LIVE':'SOON'}</b> ${esc(startAlertText(a,now))}</button>`).join('')+'<button type="button" class="start-alert-close" aria-label="Close" onclick="S.closeStartAlert()">×</button>';
  bar.hidden=false;clearTimeout(bar._t);bar._t=setTimeout(()=>{bar.hidden=true;},20000);
}
function closeStartAlert(){const bar=$('#start-alert');if(bar)bar.hidden=true;}
function openStartAlert(id,sport){closeStartAlert();return sport==='cricket'?open(id):openSport(id);}
Object.assign(S,{closeStartAlert,openStartAlert,loadSports:force=>loadSports(force)});
let SPORTS=null, SPORTS_AT=0, SMATCH=null;
const sideOpen=new Map([['cricket',true]]);
async function loadSports(force=false){
  if(!ME||GUEST)return;   // guest and demo previews make no extra requests
  if(!force&&SPORTS_AT&&Date.now()-SPORTS_AT<60e3)return;SPORTS_AT=Date.now();
  try{const j=await api('/api/sports',undefined,false);if(!Array.isArray(j?.sports))return;const before=JSON.stringify(SPORTS);SPORTS=j;showStartAlerts(matchStartAlerts(j));if(JSON.stringify(j)!==before){paintSide();if(!$('#sport-search')?.value)filterSports('');}}catch{}
}
const SIDE_KEY={cricket:'all'};
function sideTree(query=''){
  const q=String(query).trim().toLowerCase();
  if(!Array.isArray(SPORTS?.sports))return '<p class="sn-empty">Loading sports…</p>';
  const live=SPORTS.sports.reduce((n,s)=>n+s.leagues.reduce((k,l)=>k+l.matches.filter(m=>m.live).length,0),0);
  const row=(sp,m)=>`<button type="button" class="sn-m${(st.tab==='match'&&st.mid===m.id)||(st.tab==='smatch'&&st.mid===m.id)?' on':''}" data-id="${esc(m.id)}" onclick="S.sideOpenMatch(this.dataset.id)"><i class="sn-dot${m.live?' live':''}" aria-label="${m.live?'Live':m.ended?'Finished':'Coming up'}"></i><span title="${esc(m.f||m.t)}">${esc(m.t)}</span></button>`;
  const sport=s=>{
    const L=s.leagues.map(l=>({...l,matches:q?l.matches.filter(m=>(s.name+' '+l.league+' '+m.t+' '+(m.f||'')).toLowerCase().includes(q)):l.matches})).filter(l=>l.matches.length);
    if(q&&!L.length&&!s.name.toLowerCase().includes(q))return '';
    const n=L.reduce((k,l)=>k+l.matches.length,0),lv=L.reduce((k,l)=>k+l.matches.filter(m=>m.live).length,0),open=q?true:!!sideOpen.get(s.id);
    return `<details class="sn-s" data-sport="${esc(s.id)}"${open?' open':''} ontoggle="S.sideToggle('${esc(s.id)}',this.open)"><summary>${sportMark(SIDE_KEY[s.id]||s.id)}<span>${esc(s.name)}</span>${lv?`<b class="sn-n live">${lv} live</b>`:n?`<b class="sn-n">${n}</b>`:''}</summary>
      ${L.length?L.map(l=>{const k=s.id+'|'+l.league,o=q?true:!!sideOpen.get(k),lv2=l.matches.filter(m=>m.live).length;return `<details class="sn-l"${o?' open':''} ontoggle="S.sideToggle(this.dataset.k,this.open)" data-k="${esc(k)}"><summary><span>${esc(l.league)}</span><b class="sn-n${lv2?' live':''}">${l.matches.length}</b></summary>${l.matches.slice(0,40).map(m=>row(s.id,m)).join('')}</details>`}).join(''):'<p class="sn-empty">No matches right now.</p>'}</details>`;
  };
  const none=[...new Set([...(SPORTS.noFeed||[]),'kho-kho'])].filter(id=>!SPORTS.sports.some(s=>s.id===id)&&(!q||id.includes(q))).map(id=>{const nm=(SPORT_DIRECTORY.find(([k])=>k===id)||[id,id])[1];return `<div class="sn-off">${sportMark(id)}<span>${esc(nm)}</span><small>No free live feed</small></div>`}).join('');
  return `${ME&&!GUEST?`<button type="button" class="sn-inplay sn-tv${st.tab==='tv'?' on':''}" onclick="S.tvChannels()"><svg class="ht-ico" viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="12.5" rx="2.5"/><path d="M8.5 2.5 12 6l3.5-3.5M9 21h6"/></svg><span>Live TV channels</span></button>`:''}<button type="button" class="sn-inplay${st.tab==='home'&&homeFilter()==='inplay'?' on':''}" onclick="S.sport('inplay')"><i class="ht-live"></i><span>In-Play</span>${live?`<b class="sn-n live">${live}</b>`:''}</button>${SPORTS.sports.map(sport).join('')}${none?`<div class="sn-head">Not connected yet</div>${none}`:''}`;
}
function paintSide(){const el=$('#sidenav');if(!el)return;const html=`<div class="sn-title">Sports</div>`+sideTree();if(el._h!==html){el._h=html;el.innerHTML=html;}}
function sideToggle(k,open){sideOpen.set(k,!!open);}
function sideOpenMatch(id){
  const d=$('#sport-drawer');if(d)d.open=false;
  if(String(id).startsWith('x:'))return openSport(id);
  return open(id);
}
async function openSport(id){
  slipClose();matchViewEpoch++;USED=0;MINE=[];st.virtual=false;st.tv=false;st.tab='smatch';st.mid=id;SMATCH=null;render();scrollTo(0,0);
  return loadSportMatch();
}
async function loadSportMatch(){
  if(st.tab!=='smatch'||!st.mid)return;const id=st.mid;
  try{const j=await api('/api/sport-match?id='+encodeURIComponent(id),undefined,false);if(st.mid===id&&st.tab==='smatch'){
    const before=JSON.stringify([SMATCH,MINE,USED]);SMATCH=j.match;
    if(Array.isArray(j.mine))MINE=j.mine;if(Number.isSafeInteger(j.used))USED=j.used;
    if(slip&&!mayPick(SMATCH))slipClose();
    if(JSON.stringify([SMATCH,MINE,USED])!==before)render();}}
  catch{if(st.mid===id&&!SMATCH){SMATCH={missing:true};render();}}
}
const scoreText=(m,t)=>Array.isArray(t.score)?(t.score.length?t.score.join(' '):'-'):t.score==null?'-':String(t.score);
function sportBar(m){
  if(!m?.teams)return null;const [a,b]=m.teams;
  return {left:{n:a.s||a.n,s:scoreText(m,a)},right:{n:b.s||b.n,s:scoreText(m,b)},live:!!m.live,status:m.live?'':m.status||''};
}
function sportListV(sp){
  if(!sp.leagues.length)return '<h2>'+esc(sp.name)+'</h2><div class="card empty">No matches right now.</div>';
  return '<h2>'+esc(sp.name)+'</h2><div class="mc-layout">'+sp.leagues.map(l=>`<section class="mc-league"><h4>${sportMark(sp.id)}<span>${esc(l.league)}</span></h4>${l.matches.map(m=>{const [a,b]=String(m.f||m.t).split(' v ');return `<button type="button" class="mc-match sl-row" data-id="${esc(m.id)}" onclick="S.openSport(this.dataset.id)">${m.live?'<p class="mc-meta"><span class="sm-live">LIVE</span></p>':m.ended?'<p class="mc-meta">Finished</p>':upcomingScheduleMeta(m)}<span class="mc-duel"><span class="mc-team">${esc(a||'')}</span><span class="mc-vs">VS</span><span class="mc-team">${esc(b||'')}</span></span></button>`}).join('')}</section>`).join('')+'</div>';
}
// Match Odds for other sports: same verified exchange price, Back / Lay, suspend and close rules as cricket.
function sportMarketV(m){
  const user=ME?.role==='user'&&!GUEST, receipts=user?matchReceipts(m):'';
  if(m.marketClosed)return '<div class="card empty">'+(m.ended?'Match finished. Odds closed.':'Odds closed: '+esc(m.status||'match not on'))+'</div>'+receipts;
  if(!m.pointsSupported)return '<p class="sub">Score view · this competition has no exchange price yet, so points stay closed.</p>'+receipts;
  if(!m.oddsConfigured)return '<p class="sub">Score view · exchange prices are switched off, so points stay closed.</p>'+receipts;
  let h=user?`<div class="lim">Available points: <b>${fmt(ME.pts)}</b></div>`+receipts:'';
  if(GUEST)h+='<div class="lim">Guest preview · Read only</div>';
  if(m.susp){
    h+=`<div class="card empty sport-susp" role="status"><b>SUSPENDED</b><br>${m.rateSuspended?'Match Odds suspended by management.':m.scorePauseUntil?'Score changed. Match Odds reopen in a few seconds.':'Match Odds suspended.'}</div>`;
  }
  if(!m.markets?.length){
    if(!m.susp)h+=`<div class="card empty" role="status">Waiting for a fresh exchange price.${m.oddsRetryAt?' Next price check '+esc(mcDate(m.oddsRetryAt,{hour:'numeric',minute:'2-digit'}))+' IST.':''}</div>`;
    return h;
  }
  h+='<p class="sub">Verified market rates · points only</p>';
  for(const mk of m.markets){
    h+=`<div class="mk"><div class="mkh">${mk.name}<small>Back / Lay</small></div><div class="mkhd"><span></span><span class="hb">BACK</span><span class="hl">LAY</span></div>`;
    mk.run.forEach((r,ri)=>{const has=MINE.some(b=>!b.st&&b.mk===mk.key),pl=plOf(mk.key,r.n);
      h+=`<div class="run ${m.susp?'susp':''}"><div><div class="n">${esc(r.n)}</div>${has?`<div class="pnl ${pl>=0?'pos':'neg'}">${pl>=0?'+':''}${fmt(pl)}</div>`:''}<div class="draft-outcome" data-draft-market="${esc(mk.key)}" data-draft-runner="${esc(r.n)}">${draftOutcomeBadge(mk.key,r.n)}</div></div>`+px(mk,ri,'back',r.b[0])+px(mk,ri,'lay',r.l[0])+'</div>';});
    h+='</div>';
  }
  return h;
}
function smatchV(){
  const m=SMATCH;
  if(!m)return `<button class="back" onclick="S.go('home')">‹ Back</button><div class="card empty">Loading match…</div>`;
  if(m.missing)return `<button class="back" onclick="S.go('home')">‹ Back</button><div class="card empty">This match is no longer in the live list.</div>`;
  const nm=(SPORTS?.sports?.find(s=>s.id===m.sport)?.name)||m.sport;
  let h=`<button class="back" onclick="S.go('home')">‹ ${esc(m.league||nm)}</button><div class="mtitle">${esc(m.teams[0].n)} v ${esc(m.teams[1].n)}</div>${upcomingScheduleMeta(m)}`;
  const side=(t,i)=>`<div class="sm-team${t.winner?' win':''}">${t.img&&/^https:\/\//.test(t.img)?`<img src="${esc(t.img)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.visibility='hidden'">`:`<span class="sm-ini">${esc((t.s||t.n).slice(0,3).toUpperCase())}</span>`}<b>${esc(t.n)}</b><strong>${esc(scoreText(m,t))}</strong></div>`;
  h+=`<div class="card sm-board"><div class="sm-top"><span class="sm-sport">${sportMark(m.sport)}${esc(nm)}</span>${m.live?'<span class="sm-live">LIVE</span>':`<span class="sm-st">${esc(m.status||'')}</span>`}</div>${side(m.teams[0],0)}${side(m.teams[1],1)}${m.live&&m.status?`<div class="sm-st">${esc(m.status)}</div>`:''}${m.venue?`<div class="sm-st">${esc(m.venue)}</div>`:''}</div>`;
  h+=sportMarketV(m);
  let frame='',placeholder='';
  if(st.tv){
    loadWatch(m.id);
    frame=`<div class="tvbox tvauto"><iframe title="Live TV" src="/live-tv.html?id=${encodeURIComponent(m.id)}&sport=${encodeURIComponent(m.sport||'')}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe></div>`;
    if(!WATCH.get(m.id)?.data?.play?.length)h+='<p class="sub">No authorized TV stream is attached to this match. Live TV shows the animated live score.</p>';
    h+=watchPanel(m);
  }
  return matchTvDock(m,frame,placeholder)+'<div class="match-tv-details">'+h+'</div>';
}
setInterval(()=>{if(document.hidden||(!ME&&!GUEST))return;if(st.tab==='smatch')loadSportMatch();},10000);
setInterval(()=>{if(document.hidden||(!ME&&!GUEST))return;loadSports();},20000);
function render() {
  if (!ME && !GUEST) return; nav(); wallet();
  $('#sports').hidden = management() || st.tab === 'chat';
  if (st.tab === 'chat' && $('#wa-host')) { $('#side').innerHTML = ''; return; } // the open chat paints itself; keep the typing box and keyboard
  const reminder = ME?.needsPasswordChange && !ME.helplineLocked && !PW_LATER ? '<div class="form" role="status"><b>You signed in with a temporary password.</b><p class="sub">Choose your own password, or continue and change it later.</p><button class="btn" onclick="S.adm.pwNow()">Change password</button> <button class="btn ghost" onclick="S.adm.pwLater()">Later</button></div>' : '';
  const guestAccount = GUEST && (st.tab === 'bets' || st.tab === 'ledger');
  const html = guestAccount ? '<div class="card empty">Sign in to view your account.<br><button type="button" class="btn ghost" onclick="S.exitGuest()">Sign in</button></div>' : reminder + { home, match, smatch: smatchV, bets: betsV, ledger: ledgerV, board: boardV, rules: rulesV, admin: adminV, review: reviewV, odds: oddsV, tv: tvChannelsV, chat: () => CHAT.view() }[st.tab]();
  const openPoints=[...document.querySelectorAll?.('.mc-points[open]')??[]].map(x=>x.dataset.pointsId);
  const priorTimeline=captureBallTimeline($('#view .ball-timeline'));
  const keepCashOutOpen = $('#view .cashout-preview')?.open;
  const fr=(st.tab==='match'||st.tab==='smatch'||st.tab==='tv')&&st.tv&&$('#view .match-tv-dock iframe');
  if(fr){
    const view=$('#view'), t=document.createElement('div');t.innerHTML=html;
    const keep=fr.closest('.match-tv-dock'), next=t.querySelector('.match-tv-dock');
    if(keep?.parentNode===view&&next?.parentNode===t&&keep.dataset.tvMatch===next.dataset.tvMatch&&
      next.querySelector('iframe')?.getAttribute('src')===fr.getAttribute('src')){
      for(const child of [...view.childNodes])if(child!==keep)child.remove();
      while(t.firstChild!==next)view.insertBefore(t.firstChild,keep);
      next.remove();view.append(...t.childNodes);
    }else{finishTvFullView();view.replaceChildren(...t.childNodes);}
  }else{finishTvFullView();$('#view').innerHTML=html;}
  for(const d of document.querySelectorAll?.('.mc-points')??[])if(openPoints.includes(d.dataset.pointsId))d.open=true;
  restoreBallTimeline($('#view .ball-timeline'),priorTimeline);
  if (keepCashOutOpen && $('#view .cashout-preview')) $('#view .cashout-preview').open=true;
  $('#side').innerHTML = '';
  paintSide();loadSports();
  sendLiveTvScore();
  if (st.tab === 'chat') CHAT.mounted();
}
setInterval(() => {
  if (document.hidden || (!ME && !GUEST)) return;
  updateMatchCountdowns();
  const visible = st.tab === 'match' ? [CUR] : st.tab === 'home' ? LIST :
    st.tab === 'review' ? (review.match ? [reviewFeed?.detail] : LIST) : [];
  let changed = false;
  for (const m of visible) if (m?.oddsSource === 'exchange' && m.oddsAvailable && !freshExchange(m)) {
    m.oddsAvailable = false;
    changed = true;
  }
  if (st.tab==='home') for(const m of LIST) if(m.marketOdds?.expiresAt<=Date.now()){m.marketOdds=null;changed=true;}
  if (st.tab==='odds' && ODDS.data) {
    const now=Date.now();
    const ready=!!ODDS.data.retryAt&&ODDS.data.retryAt<=now;
    for(const m of ODDS.data.matches??[]) if(m.runners&&m.expiresAt<=now){m.runners=null;changed=true;}
    if(ready&&!ODDS.retryReady){ODDS.retryReady=true;changed=true;}
  }
  if(st.tab==='match'&&matchOddsRefresh?.retryAt>0&&matchOddsRefresh.retryAt<=Date.now()){
    matchOddsRefresh.retryAt=null;changed=true;
  }
  if(st.tab==='match'&&slip&&!mayPick(CUR))slipClose();
  if (changed) render();
}, 1000);
setInterval(() => { if (!ME && !GUEST) return; if (st.tab === 'match') loadMatch(); if (st.tab === 'review') loadReviewScore(); if(st.tab==='odds'&&!document.hidden) loadOdds(false,true); }, 5000);
setInterval(() => { if (!ME && !GUEST) return; if (ME) loadMe(); if (!document.hidden && (st.tab === 'home' || (st.tab === 'review' && !review.match))) loadList(); }, 15000);
setInterval(() => { if (ME && st.tab === 'home' && LIST.length === 0) loadList(); }, 3000);
setInterval(loadTechAlerts, 8000);
if (document.body) setMatchTheme(ls.get('match_theme'));
const setupTicket = new URLSearchParams(location.hash.slice(1)).get('owner-setup');
if (/^[a-f0-9]{64}$/.test(setupTicket || '')) {
  history.replaceState(null, '', location.pathname + location.search);
  ownerSetup(setupTicket);
} else if (new URLSearchParams(location.search).get('demo') === '1') {
  TOKEN = null; // The guest view never uses or deletes the saved account session.
  showGuest();
} else boot();

/* ---------- safe web edition refresh (including Android WebView) ---------- */
const loadedWebRevision=$('meta[name="sena-web-revision"]')?.getAttribute?.('content');
if(loadedWebRevision && validWebRevision(loadedWebRevision)){
  let checking=false, reloading=false, startedAt=0;
  function safeToReloadWeb(){
    const el=document.activeElement;
    if(document.hidden || slip || pendingWrites || !(st.tab==='home'||st.tab==='match'&&ME?.role==='user') || location.hash ||
      $('#owner-setup') || $('#sport-drawer')?.open || $('#wal')?.open ||
      el?.matches?.('input,textarea,select,[contenteditable="true"]')) return false;
    if(ME && (!TOKEN || management() || touching)) return false;
    const loginButton=$('#go');
    if(!ME&&!GUEST&&(!loginButton||loginButton.disabled))return false;
    return !$('#uid')?.value&&!$('#pw')?.value&&!$('#nm')?.value&&!$('#sign-in-code-entry')?.value;
  }
  async function checkWebRelease(){
    const now=Date.now();
    if(checking||reloading||now-startedAt<2000||!safeToReloadWeb())return;
    startedAt=now;
    checking=true;
    try{
      const response=await fetch('/api/web-version',{cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(4000)});
      if(!response.ok)return;
      const {revision}=await response.json();
      const url=nextWebUrl({current:loadedWebRevision,next:revision,href:location.href,safe:safeToReloadWeb(),guest:GUEST});
      // a player watching a match gets the new edition too, and comes back to the same match
      if(url){reloading=true;try{if(st.tab==='match'&&st.mid)sessionStorage.setItem('sb_reopen',st.mid);}catch{}location.replace(url);}
    }catch{ /* Keep the current view usable offline. */ }
    finally{checking=false;}
  }
  document.addEventListener('visibilitychange',checkWebRelease);
  window.addEventListener('pageshow',checkWebRelease);
  window.addEventListener('focus',checkWebRelease);
  setInterval(checkWebRelease,30_000);
}
