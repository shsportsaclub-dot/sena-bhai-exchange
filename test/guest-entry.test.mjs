import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import * as slots from '../public/guest-slots.mjs';
import * as blackjackDemo from '../public/blackjack-demo.mjs';
import * as rates from '../public/rates.mjs';
import * as teamLogos from '../public/approved-team-logos.mjs';
import * as receipts from '../public/points-receipt.mjs';
import * as compactScore from '../public/compact-score.mjs';
import * as chat from '../public/chat.mjs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8').replace(/^import .*;$/gm, '');
function openApp(search, storedToken, fetch) {
  const elements = new Map();
  const get = id => {
    if (!elements.has(id)) elements.set(id, { value: '', focus() {}, querySelectorAll() { return []; } });
    return elements.get(id);
  };
  const storage = new Map(storedToken ? [['sb_tok', storedToken]] : []);
  const context = {addEventListener() {}};
  Object.assign(context, {
    ...slots, ...rates, ...blackjackDemo, ...receipts, ...teamLogos, ...compactScore, ...chat, window:context, fetch, URLSearchParams, AbortSignal, location: {hash:'',search,pathname:'/'},
    history: {replaceState() {}},
    document: {querySelector:id=>id.includes(' iframe')?null:get(id),addEventListener() {}},
    localStorage: {getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
    setInterval() {}, scrollTo() {},
  });
  vm.runInNewContext(app, context);
  return {get,storage,context};
}
const response = (body, ok=true) => ({ok,status:ok?200:503,json:async()=>body});
test('direct demo opens at 1,000 and preserves an existing sign-in without authenticated requests', () => {
  const requests = [];
  const {get,storage} = openApp('?demo=1','saved-account', p=>{requests.push(p);return new Promise(()=>{});});
  assert.match(get('#view').innerHTML, /Guest preview/);
  assert.doesNotMatch(get('#view').innerHTML, /Slot Demo|Spin/);
  assert.equal(get('#pts').textContent,'1,000');
  assert.equal(storage.get('sb_tok'),'saved-account');
  assert.deepEqual(requests, ['/api/matches']);
});
test('guest entry still works after the login session check fails', async () => {
  const {get,storage} = openApp('',null,async p=>p==='/api/setup'?response({needAdmin:false}):p==='/api/login'?response({token:'partial',me:{id:'player'}}):response({error:'Try again'},false));
  await new Promise(resolve=>setImmediate(resolve));
  assert.match(get('#view').innerHTML, /id="guest"[^>]*>Continue as a Demo User</);
  await get('#go').onclick();
  get('#guest').onclick();
  assert.match(get('#view').innerHTML, /Guest preview/);
  assert.doesNotMatch(get('#view').innerHTML, /Slot Demo|Spin/);
  assert.equal(get('#pts').textContent,'1,000');
  assert.equal(storage.has('sb_tok'),false);
});

test('each match opens with Live TV off, and the TV icon toggles playback', () => {
  const {context} = openApp('?demo=1', null, ()=>new Promise(()=>{}));
  const state=vm.runInNewContext(`
    st.tv=true; render=()=>{}; open('match-b');
    CUR={id:'match-b',league:'BBL',teams:[{n:'A'},{n:'B'}],inn:0,sc:[{b:0}],batFirst:0,markets:[]};
    const off=match(); S.claimTv(); const on=match(); S.claimTv(); const again=match();
    st.tv=true; openSport('x:football:1'); [off,on,again,st.tv];
  `,context);
  for(const html of [state[0],state[2]]){
    assert.match(html,/class="match-tv-toggle"[^>]*aria-checked="false"[^>]*onclick="S.claimTv\(\)/);
    assert.doesNotMatch(html,/<iframe|Full view/);
  }
  assert.match(state[1],/aria-checked="true"[\s\S]*<iframe/);
  assert.equal(state[3],false);
});

test('a late response for the previous match cannot replace the new match broadcast', async () => {
  const pending = new Map();
  const {context} = openApp('?demo=1', null, p=>new Promise(resolve=>pending.set(p,resolve)));
  vm.runInNewContext("render = () => {}; open('old'); open('new');",context);
  pending.get('/api/match?id=new')(response({match:{id:'new',tvVideoId:'abcdefghijk'},mine:[],used:0}));
  await new Promise(resolve=>setImmediate(resolve));
  pending.get('/api/match?id=old')(response({match:{id:'old',tvVideoId:'zyxwvutsrqp'},mine:[],used:0}));
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(vm.runInNewContext("CUR.id + ':' + CUR.tvVideoId",context), 'new:abcdefghijk');
});

test('the match panel renders only its assigned authorized video or the animated live score, never a demo video', () => {
  const {context} = openApp('?demo=1', null, ()=>new Promise(()=>{}));
  const assigned = vm.runInNewContext(`
    S.claimTv(); ME = {role:'user'};
    CUR = {id:'match-a', league:'Test', teams:[{n:'A'},{n:'B'}], inn:0, sc:[{b:0}], batFirst:0, markets:[], tvVideoId:'abcdefghijk'};
    match();
  `,context);
  assert.match(assigned,/https:\/\/www\.youtube-nocookie\.com\/embed\/abcdefghijk/);
  const missing = vm.runInNewContext("CUR.tvVideoId=null; match()",context);
  assert.match(missing,/No authorized TV stream/);
  assert.match(missing,/src="\/live-tv\.html\?id=match-a&sport=cricket"/,'Live TV shows the animated live score');
  assert.doesNotMatch(missing,/youtube|test-streams|mux\.dev/);
  const demo = vm.runInNewContext("CUR.demo=true; CUR.tvVideoId='abcdefghijk'; match()",context);
  assert.doesNotMatch(demo,/<iframe/);
});

test('the sign-in-only arcade keeps both games separate from the account and network', () => {
  const requests=[];
  const {context} = openApp('?demo=1', null, p=>{requests.push(p);return new Promise(()=>{});});
  assert.equal(vm.runInNewContext("arcadeV()",context),'');
  const opening=vm.runInNewContext(`
    ME={id:'friend-one',pts:675}; st.tab='arcade'; render=()=>{};
    arcadeV()
  `,context);
  assert.match(opening,/Blackjack · 1,000 demo points/);
  assert.match(opening,/Back to Matches/);
  vm.runInNewContext("arcadeAction('deal'); arcadeAction('stand'); arcadeAction('slots'); arcadeAction('spin');",context);
  assert.match(vm.runInNewContext("arcadeV()",context),/Slots · (990|1,040) demo points/);
  assert.equal(vm.runInNewContext("ME.pts",context),675);
  assert.deepEqual(requests,['/api/matches']);
  assert.match(vm.runInNewContext("ME={id:'friend-two',pts:1}; arcadeV()",context),/Blackjack · 1,000 demo points/);
});

test('Guest uses signed-in home and match templates without enabling account actions', async () => {
  const requests=[];
  const fixture={id:'one',league:'League',teams:[{n:'First',s:'F'},{n:'Second',s:'S'}],inn:0,sc:[{b:0},{b:0}],batFirst:0,markets:[],mo:{run:[]},started:true};
  const {context,get}=openApp('?demo=1','saved',async (path,opts)=>{
    requests.push([path,opts?.headers?.authorization,opts?.method]);
    return response(path.includes('matches')?{source:'live',matches:[fixture]}:{match:fixture,mine:[]});
  });
  await new Promise(resolve=>setImmediate(resolve));
  assert.match(get('#view').innerHTML,/First vs Second/);
  assert.doesNotMatch(get('#view').innerHTML,/Slot Demo|Casino Demo|Spin/);
  assert.match(get('#tabs').innerHTML,/Home.*My Bets.*Ledger.*Rules/);
  vm.runInNewContext("open('one')",context);
  await new Promise(resolve=>setImmediate(resolve));
  assert.match(get('#view').innerHTML,/id="sb"/);
  assert.equal(requests.some(([path])=>path.includes('watch-options')),false);
  context.S.claimTv();await new Promise(resolve=>setImmediate(resolve));
  vm.runInNewContext("go('ledger')",context);
  assert.match(get('#view').innerHTML,/Sign in to view your account/);
  // the public Live TV guide is the only other request; no account request and no sign-in header
  assert.deepEqual(requests,[['/api/matches',undefined,'GET'],['/api/match?id=one',undefined,'GET'],['/api/watch-options?id=one',undefined,'GET']]);
});

test('signed-in home never renders a demo promotion or demo matches',()=>{
 const {context}=openApp('?demo=1',null,()=>new Promise(()=>{}));
 const output=vm.runInNewContext(`GUEST=false; ME={role:'user'}; SOURCE='demo';
 LIST=[{demo:true,started:true,teams:[{n:'EXAMPLE'},{n:'DEMO'}]}]; home()`,context);
 assert.match(output,/Match feed unavailable/);
 assert.doesNotMatch(output,/Casino Demo|EXAMPLE|Spin/);
});

test('shared home shows a real only fixture strip and a searchable sports drawer', async () => {
 const f={id:'schedule1',league:'League',teams:[{n:'Alpha',s:'A'},{n:'Beta',s:'B'}],inn:0,sc:[{b:0},{b:0}],batFirst:0,markets:[],mo:{run:[]},started:false};
 const {context,get}=openApp('?demo=1',null,async()=>response({source:'live',matches:[f,{...f,id:'fake',demo:true}]}));
 await new Promise(resolve=>setImmediate(resolve));
 assert.match(get('#view').innerHTML,/fixture-grid/);
 assert.match(get('#view').innerHTML,/data-match-id="schedule1"/);
 assert.doesNotMatch(get('#view').innerHTML,/data-match-id="fake"/);
 assert.match(get('#sport-directory').innerHTML,/Cricket/);
 vm.runInNewContext("go('home','tennis')",context);
 assert.match(get('#view').innerHTML,/Tennis[\s\S]+No feed connected/);
});

for (const role of ['super','admin','user']) {
  test('same login opens the '+role+' interface using the server role, not the username', async () => {
    const requests=[];
    const me={id:'arbitrary-id',name:'Account Name',role,pts:0};
    const {get,context}=openApp('',null,async path=>{
      requests.push(path);
      if(path==='/api/setup')return response({needAdmin:false});
      if(path==='/api/login')return response({token:'test',me:{...me,role:'user'}});
      if(path==='/api/me')return response({me});
      if(path==='/api/admin/users')return response({users:[],budget:0});
      if(path.startsWith('/api/admin/bets?'))return response({bets:[]});
      return response({matches:[],source:'live'});
    });
    await new Promise(resolve=>setImmediate(resolve));
  assert.match(get('#view').innerHTML, /id="guest"[^>]*>Continue as a Demo User</);
    await get('#go').onclick();
    await new Promise(resolve=>setImmediate(resolve));
    if(role==='user'){
      assert.equal(get('#sports').hidden,false);
      assert.match(get('#tabs').innerHTML,/Home.*My Bets/);
      context.S.go('admin');
      assert.ok(!requests.includes('/api/admin/users'));
    } else {
      assert.equal(get('#sports').hidden,true);
      assert.equal(get('#sport-drawer').hidden,true);
      assert.match(get('#view').innerHTML,new RegExp('<h2>'+ (role==='super'?'Super Admin':'Admin')+' Panel</h2>'));
      assert.equal(get('#view').innerHTML.includes('Create Admin'),role==='super');
      assert.match(get('#view').innerHTML,/Create User/);
      assert.doesNotMatch(get('#tabs').innerHTML,/My Bets/);
      context.S.go('home');
      context.S.open('irrelevant');
      assert.equal(vm.runInNewContext('st.tab',context),'admin');
      assert.ok(requests.includes('/api/admin/users'));
    }
  });
}

test('admin Match Centre opens only the selected match’s read-only records', async () => {
  const records = new Map();
  const fx = id => ({id,league:'League',teams:[{n:id},{n:'Visitors'}],started:true,ended:false});
  const {context,get} = openApp('','test-session',async path => {
    if (path === '/api/me') return response({me:{id:'admin-one',role:'admin'}});
    if (path === '/api/admin/users') return response({users:[],budget:0});
    if (path === '/api/matches') return response({matches:[fx('Alpha'),fx('Beta'),{...fx('fake'),demo:true}],source:'live'});
    return new Promise(resolve=>records.set(path,resolve));
  });
  const tick = () => new Promise(resolve=>setImmediate(resolve));
  await tick();
  context.S.go('review');
  await tick();
  assert.match(get('#view').innerHTML,/Alpha v Visitors/);
  assert.doesNotMatch(get('#view').innerHTML,/fake/);
  context.S.reviewMatch('Alpha');
  context.S.reviewMatch('Beta');
  records.get('/api/admin/bets?mid=Beta&limit=50')(response({bets:[{uid:'player-b',stake:24,rate:2.15,st:'Open'}]}));
  await tick();
  records.get('/api/admin/bets?mid=Alpha&limit=50')(response({bets:[{uid:'wrong-player',stake:33}]}));
  await tick();
  assert.match(get('#view').innerHTML,/Beta v Visitors/);
  assert.match(get('#view').innerHTML,/player-b<\/b> · 24 points/);
  assert.match(get('#view').innerHTML,/Odds 2.15/);
  assert.doesNotMatch(get('#view').innerHTML,/wrong-player|Place bet/);
});

test('management match page shows current score, clearly marked demo odds and recorded stake together', async () => {
  const stub={id:'cricket-one',teams:[{n:'Alpha',s:'A'},{n:'Beta',s:'B'}],league:'Test',inn:0,batFirst:0,started:true,sc:[{r:42,w:2,b:30}]};
  const {context,get}=openApp('','test',async path=>{
    if(path==='/api/me')return response({me:{id:'admin1',role:'admin'}});
    if(path==='/api/admin/users')return response({users:[],budget:0});
    if(path==='/api/matches')return response({matches:[stub],source:'live'});
    if(path==='/api/match?id=cricket-one')return response({match:{...stub,markets:[{name:'Match Odds',type:'odds',run:[{n:'Alpha',b:[1.91],l:[2.12]}]}]}});
    return response({bets:[{uid:'player1',stake:125,rate:1.80}]});
  });
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  await tick(); context.S.go('review'); await tick();
  context.S.reviewMatch('cricket-one'); await tick();
  const page=get('#view').innerHTML;
  assert.match(page,/42-2/);
  assert.match(page,/Demo odds[\s\S]*1\.91[\s\S]*2\.12/);
  assert.match(page,/player1<\/b> · 125 points/);
  assert.doesNotMatch(page,/slipOpen|Place bet/);
});

test('match record filtering clears the previous results and requests the exact selected user', async () => {
  const requested=[];
  const match={id:'match1',teams:[{n:'Alpha'},{n:'Beta'}]};
  const {context,get}=openApp('','test',async path=>{
    requested.push(path);
    if(path==='/api/me')return response({me:{id:'mgr',role:'admin'}});
    if(path==='/api/admin/users')return response({users:[{id:'player1',role:'user',name:'Player One'}],budget:0});
    if(path==='/api/matches')return response({matches:[match],source:'live'});
    if(path==='/api/match?id=match1')return response({match});
    if(path.includes('uid=player1'))return response({bets:[{uid:'player1',stake:30,at:Date.UTC(2026,11,21,6,31,9)}],nextBefore:'p1-before'});
    return response({bets:[{uid:'player1',stake:30},{uid:'player2',stake:40}]});
  });
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  await tick(); context.S.go('review'); await tick();
  context.S.reviewMatch('match1'); await tick();
  assert.match(get('#view').innerHTML,/player2<\/b>/);
  context.S.filterReview(' PLAYER1 ');
  assert.doesNotMatch(get('#view').innerHTML,/player2<\/b>/);
  await tick();
  assert.match(get('#view').innerHTML,/Player One/);
  assert.match(get('#view').innerHTML,/player1<\/b>/);
  assert.ok(requested.includes('/api/admin/bets?mid=match1&limit=50&uid=player1'));
  assert.match(get('#view').innerHTML,/S.No. 1/);
  assert.match(get('#view').innerHTML,/12:01:09 pm IST/i);
  await context.S.loadReview(true);
  assert.match(get('#view').innerHTML,/S.No. 1[\s\S]*S.No. 2/);
  assert.ok(requested.includes('/api/admin/bets?mid=match1&limit=50&uid=player1&before=p1-before'));
  context.S.filterReview(''); await tick();
  assert.match(get('#view').innerHTML,/player2<\/b>/);
});

test('management match list displays real scores and read-only demo odds before opening a fixture', async () => {
  const active={id:'a',league:'League',teams:[{n:'Alpha',s:'ALP'},{n:'Beta',s:'BET'}],batFirst:0,inn:0,
    sc:[{r:84,w:2,b:60}],started:true,mo:{type:'odds',run:[{n:'Alpha',b:[1.85],l:[2.05]}]}};
  const {context,get}=openApp('','test',async path => {
    if(path==='/api/me')return response({me:{id:'owner',role:'super'}});
    if(path==='/api/admin/users')return response({users:[],budget:0});
    if(path==='/api/matches')return response({source:'live',matches:[active,{...active,id:'b',susp:true,mo:{type:'odds',run:[{n:'Suspended',b:[8.42],l:[9.43]}]}},{...active,id:'fake',demo:true}]});
    return response({bets:[]});
  });
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  await tick(); context.S.go('review'); await tick();
  const html=get('#view').innerHTML;
  assert.match(html,/ALP 84\/2/);
  assert.match(html,/Demo odds[\s\S]*Back[\s\S]*Lay[\s\S]*1\.85[\s\S]*2\.05/);
  assert.match(html,/Market suspended/);
  assert.doesNotMatch(html,/8\.42|9\.43|data-match-id="fake"|slipOpen|Place bet/);
});

test('the match card itself opens its fixture and keeps a native keyboard button', async () => {
  const fixture={id:'fixture-a',teams:[{n:'Alpha'},{n:'Beta'}],league:'League'};
  const requests=[];
  const {context,get}=openApp('','test',async path=>{
    requests.push(path);
    if(path==='/api/me')return response({me:{id:'mgr',role:'admin'}});
    if(path==='/api/admin/users')return response({users:[],budget:0});
    if(path==='/api/matches')return response({matches:[fixture],source:'live'});
    if(path==='/api/match?id=fixture-a')return response({match:fixture});
    return response({bets:[]});
  });
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  await tick();context.S.go('review');await tick();
  const html=get('#view').innerHTML;
  assert.match(html,/<article class="card review-match-card" data-match-id="fixture-a" onclick="S\.reviewMatch\(this\.dataset\.matchId\)">/);
  assert.match(html,/<button type="button" class="mini-btn">Alpha v Beta<\/button>/);
  const click=html.match(/<article class="card review-match-card"[^>]* onclick="([^"]+)"/)[1];
  context.card={dataset:{matchId:'fixture-a'}};
  vm.runInNewContext('(function(){ '+click+' }).call(card)',context);
  await tick();
  assert.match(get('#view').innerHTML,/Recorded placements/);
  assert.ok(requests.includes('/api/match?id=fixture-a'));
  assert.ok(requests.includes('/api/admin/bets?mid=fixture-a&limit=50'));
});

test('the verified FanCode link is limited to the exact real Nepal–Kuwait fixture', () => {
  const {context}=openApp('?demo=1',null,()=>new Promise(()=>{}));
  const available=vm.runInNewContext(`
    st.tv=true; CUR={id:'ykm529f2c07cb',league:'Qualifier',teams:[{n:'Nepal'},{n:'Kuwait'}],inn:0,sc:[{b:0}],batFirst:0,markets:[]};
    match();
  `,context);
  assert.match(available,/href="https:\/\/www\.fancode\.com\/[^"]*4251201\/live-match-info"/);
  assert.match(available,/Open on FanCode/);
  assert.doesNotMatch(available,/<iframe/);
  assert.match(vm.runInNewContext('reviewLivePanel(CUR)',context),/Open on FanCode/);
  assert.doesNotMatch(vm.runInNewContext("CUR.id='different-match'; match()",context),/Open on FanCode/);
  assert.doesNotMatch(vm.runInNewContext("CUR.id='ykm529f2c07cb'; CUR.demo=true; match()",context),/Open on FanCode/);
});

test('approved IPTV displays a same-origin video-only frame and does not expose a remote iframe', () => {
  const {context}=openApp('?demo=1',null,()=>new Promise(()=>{}));
  const content=vm.runInNewContext(`
    st.tv=true; CUR={id:'ykm529f2c07cb',iptvAvailable:true,league:'Qualifier',teams:[{n:'Nepal'},{n:'Kuwait'}],inn:0,sc:[{b:0}],batFirst:0,markets:[]};
    match();
  `,context);
  assert.match(content,/src="\/match-video\.html\?id=ykm529f2c07cb"/);
  assert.doesNotMatch(content,/Open on FanCode|src="https:/);
  assert.doesNotMatch(vm.runInNewContext('CUR.demo=true; match()',context),/match-video\.html/);
});

test('external exchange mode labels verified rates and removes stale rates and all placement controls', () => {
  const {context}=openApp('?demo=1',null,()=>new Promise(()=>{}));
  const good=vm.runInNewContext(`
    const market={type:'odds',key:'mo',name:'Match Odds',run:[{n:'Nepal',b:[1.91],l:[1.96]}]};
    CUR={id:'fixture-x',teams:[{n:'Nepal'},{n:'Kuwait'}],inn:0,sc:[{b:0}],batFirst:0,
      oddsSource:'exchange',oddsAvailable:true,oddsExpiresAt:Date.now()+10_000,markets:[market],mo:market,
      marketOdds:{updatedAt:Date.now()-100,expiresAt:Date.now()+10_000,runners:[{name:'Nepal',back:1.91,lay:1.96}]}};
    match();
  `,context);
  assert.match(good,/Exchange odds[\s\S]*1\.91[\s\S]*1\.96/);
  assert.doesNotMatch(good,/Demo odds|slipOpen|Place bet/);
  assert.match(vm.runInNewContext("GUEST=false; ME={role:'admin'}; reviewMatchCard(CUR)",context),/Nepal[\s\S]*Back 1\.91[\s\S]*Lay 1\.96/);
  const stale=vm.runInNewContext('CUR.oddsExpiresAt=Date.now()-1; match()+reviewMatchCard(CUR)',context);
  assert.match(stale,/Odds unavailable/);
  assert.doesNotMatch(stale,/1\.91|1\.96|Demo odds|slipOpen/);
  assert.match(vm.runInNewContext("CUR.oddsSource='demo'; CUR.markets=[]; match()",context),/Demo odds/);
});

test('signed-in Home opens only the tapped Lay selection, without submitting points', async () => {
  const market={key:'mo',type:'odds',name:'Match Odds',run:[
    {n:'Alpha',b:[1.8],l:[1.9]},{n:'Beta',b:[2.1],l:[2.2]}
  ]};
  const fixture={id:'fixture-a',teams:[{n:'Alpha',s:'ALP'},{n:'Beta',s:'BET'}],league:'League',
    batFirst:0,inn:0,sc:[{b:1,r:0,w:0},{b:0,r:0,w:0}],started:true,oddsSource:'demo',mo:market,markets:[market]};
  const requests=[];
  const {context,get}=openApp('?demo=1',null,async (path,opts)=>{
    requests.push([path,opts?.method]);
    return response(path.startsWith('/api/match?')?{match:fixture,mine:[],used:0}:{source:'live',matches:[fixture]});
  });
  await new Promise(resolve=>setImmediate(resolve));
  vm.runInNewContext("GUEST=false; ME={role:'user',pts:1000}; TOKEN='test'; render()",context);
  const html=get('#view').innerHTML;
  assert.match(html,/class="mc-duel"/);
  assert.match(html,/Market odds unavailable/);
  assert.match(html,/<summary>Points rates · not market odds<\/summary>/);
  assert.doesNotMatch(html,/Open new Match Centre layout/);
  assert.match(html,/<button[^>]+aria-label="Lay Beta 2.2"[^>]*>/);
  assert.match(html,/class="home-quote-head"[\s\S]*Back[\s\S]*Lay/);
  assert.match(html,/class="home-quote-runner">Alpha<\/span>[\s\S]*aria-label="Back Alpha 1.8"/);
  assert.doesNotMatch(html,/<div class="card" data-match-id="fixture-a" onclick=/);
  const button=html.match(/<button[^>]+aria-label="Lay Beta 2.2"[^>]*>/)[0];
  const handler=button.match(/onclick="([^"]+)"/)[1];
  let stopped=0;
  context.tap={stopPropagation(){stopped++;}};
  context.button={dataset:{matchId:'fixture-a',runner:'Beta',side:'lay',quote:'2.2'}};
  vm.runInNewContext('(function(event){'+handler+'}).call(button,tap)',context);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(stopped,1);
  assert.match(get('#slip').className,/slip on l/);
  assert.match(get('#slip').innerHTML,/LAY<\/span> Beta/);
  assert.match(get('#slip').innerHTML,/value="2.2"/);
  assert.deepEqual(requests.filter(([p])=>p.startsWith('/api/match?')),[['/api/match?id=fixture-a','GET']]);
  assert.equal(requests.some(([,m])=>m==='POST'),false);
  await context.S.openHomeQuote(context.tap,{dataset:{matchId:'fixture-a',runner:'Alpha',side:'back',quote:'1.8'}});
  assert.match(get('#slip').className,/slip on b/);
  assert.match(get('#slip').innerHTML,/BACK<\/span> Alpha/);
  assert.equal((vm.runInNewContext('match()',context).match(/aria-pressed="true"/g) ?? []).length,1);
  vm.runInNewContext("toast = t => { lastPx.note=t; }",context);
  await context.S.openHomeQuote(context.tap,{dataset:{matchId:'fixture-a',runner:'Beta',side:'lay',quote:'2.3'}});
  assert.match(get('#slip').className,/slip on l/);
  assert.match(get('#slip').innerHTML,/LAY<\/span> Beta/);
  assert.match(get('#slip').innerHTML,/Rate changed from 2.3 to 2.2/);
  assert.match(get('#slip').innerHTML,/Review updated rate/);
  assert.equal(requests.some(([,m])=>m==='POST'),false);
  for(const state of ["GUEST=true", "GUEST=false; ME={role:'admin'}",
      "ME={role:'user'}; LIST[0].susp=true", "LIST[0].susp=false; LIST[0].oddsSource='exchange'"]){
    assert.doesNotMatch(vm.runInNewContext(state+'; home()',context),/openHomeQuote/);
  }
});

test('Odds tab is staff-only and does not fetch automatically for guests', async ()=>{
  const calls=[];
  const now=Date.now(), row={id:'fx',teams:['Team One','Team Two'],startTime:new Date(now).toISOString(),
    updatedAt:now-1000,expiresAt:now+59_000,runners:[{name:'Team One',back:1.72,lay:1.74},{name:'Team Two',back:2.01,lay:2.04}]};
  const {context,get}=openApp('','test-token',async (path,opts)=>{
    calls.push([path,opts.method]);
    if(path==='/api/me') return response({me:{id:'reviewer',role:'admin',pts:0}});
    if(path==='/api/market-odds') return response({configured:true,matches:[row],retryAt:null});
    if(path==='/api/market-odds?refresh=1') return response({configured:true,matches:[],retryAt:now+300_000});
    return response({source:'live',matches:[],users:[]});
  });
  const tick=()=>new Promise(r=>setImmediate(r));
  await tick();
  assert.match(get('#tabs').innerHTML,/S\.go\('odds'\)/);
  assert.equal(calls.some(([p])=>p.includes('market-odds')),false);
  context.S.go('odds');await tick();
  assert.match(get('#view').innerHTML,/Betfair Exchange[\s\S]*Team One[\s\S]*>Back 72<[\s\S]*Team Two[\s\S]*>Lay 1\.04</);
  assert.doesNotMatch(get('#view').innerHTML,/onclick="S\.(place|slipOpen|openHomeQuote)|id="stk"|Lay 74|Back 1\.01/);
  const expired=vm.runInNewContext("ODDS.data.matches[0].expiresAt=Date.now()-1; oddsV()",context);
  assert.doesNotMatch(expired,/Back 72|Lay 1\.04/);
  assert.equal((expired.match(/home-price-placeholder/g)||[]).length,2);
  await context.S.loadOdds(true);
  assert.ok(calls.some(([p,m])=>p==='/api/market-odds?refresh=1'&&m==='GET'));
  assert.equal(calls.some(([,m])=>m==='POST'),false);
  const guest=openApp('?demo=1',null,async()=>response({source:'live',matches:[]}));
  await tick();guest.context.S.go('odds');
  assert.doesNotMatch(guest.get('#tabs').innerHTML,/S\.go\('odds'\)/);
  assert.equal(vm.runInNewContext('st.tab',guest.context),'home');
});

test('closed match displays the result without active TV or point markets while ended bit is late',()=>{
 const {context}=openApp('?demo=1',null,()=>new Promise(()=>{}));
 const html=vm.runInNewContext(`
   CUR={id:'fixture-final',teams:[{n:'Stars',s:'MLS'},{n:'Heat',s:'BRH'}],league:'BBL',started:true,ended:false,
      marketClosed:true,resultKnown:true,sc:[{b:119,r:149,w:10},{b:109,r:152,w:5}],inn:1,batFirst:0,
      status:'Heat won by 5 wickets',markets:[{key:'mo',type:'odds',name:'Match Odds',run:[{n:'Stars',b:[66],l:[67]}]}],live:true,tvVideoId:'abcdefghijk'};
   match()
 `,context);
 assert.match(html,/Heat won by 5 wickets[\s\S]*Odds closed/);
 assert.doesNotMatch(html,/Live TV|iframe|slipOpen|>66</);
});

test('point receipts are private, separate Fancy and distinguish conditional from settled values',()=>{
 const {context}=openApp('?demo=1',null,()=>new Promise(()=>{}));
 const result=vm.runInNewContext(`
  GUEST=false;ME={role:'user',id:'one',pts:1000};
  CUR={id:'match-receipt',teams:[{n:'Blue',s:'B'},{n:'Red',s:'R'}],league:'Cricket',inn:0,sc:[{r:0,w:0,b:0}],batFirst:0,markets:[]};
  MINE=[
    {id:'a',mid:CUR.id,type:'odds',kind:'back',runner:'Blue',rate:1.8,stake:100,risk:100},
    {id:'b',mid:CUR.id,type:'fancy',kind:'yes',runner:'6 overs YES',line:30,stake:40,risk:40,st:'lost',pl:-40},
    {id:'c',mid:'other-match',type:'odds',kind:'lay',runner:'Wrong',rate:1.8,stake:100,risk:80}];
  match();
 `,context);
 assert.match(result,/Your points on this match/);
 assert.match(result,/class="pos">\+80 pts/);
 assert.match(result,/class="neg">−100 pts/);
 assert.match(result,/Fancy \/ Session[\s\S]*Line 30[\s\S]*class="neg">−40 pts/);
 assert.match(result,/Cash Out preview[\s\S]*If Blue wins[\s\S]*If Red wins/);
 assert.doesNotMatch(result,/Wrong|onclick="S.cashOut/);
 assert.doesNotMatch(vm.runInNewContext("GUEST=true;match()",context),/Your points on this match|6 overs YES/);
});

test('management dashboard renders exact-team odds with no separate quotation table',()=>{
 const {context}=openApp('',null,()=>new Promise(()=>{}));
 const result=vm.runInNewContext(`
   GUEST=false; ME={role:'admin'}; const now=Date.now();
   const f={id:'admin-fx',league:'Big Bash',oddsSource:'exchange',oddsAvailable:true,oddsExpiresAt:now+60000,
     teams:[{n:'Adelaide Strikers'},{n:'Sydney Thunder'}],
     marketOdds:{updatedAt:now-100,expiresAt:now+60000,runners:[
       {name:'Sydney Thunder',back:null,lay:2.32},{name:'Other Club',back:9.99,lay:10},{name:'Adelaide Strikers',back:1.76,lay:null}]}};
   reviewMatchCard(f)
 `,context);
 assert.match(result,/Adelaide Strikers[^]*?Back 1\.76[^]*?class="mc-vs"[^]*?Sydney Thunder[^]*?Lay 2\.32/);
 assert.doesNotMatch(result,/<table|Other Club|9\.99|Lay null|Back null|S\.place/);
});

test('compact Match Centre uses only fresh exact-team market quotes and disables closed display',()=>{
 const {context}=openApp('?demo=1',null,async()=>response({source:'live',matches:[]}));
 const render=source=>vm.runInNewContext(source,context);
 const card=render(`GUEST=false;
 const tFixture={id:'one',league:'Big Bash League',started:true,oddsSource:'demo',teams:[{n:'Alpha'},{n:'Beta'}],sc:[{b:1,r:1,w:0},{b:0,r:0,w:0}],batFirst:0,inn:0,
 marketOdds:{updatedAt:Date.now()-50,expiresAt:Date.now()+10000,runners:[{name:'Alpha',back:1.25,lay:1.26},{name:'Other',back:9.01,lay:9.02}]}};
 mcCard(tFixture)`);
 assert.match(card,/Alpha[\s\S]*Back 1\.25[\s\S]*Lay 1\.26/);
 assert.doesNotMatch(card,/9\.01|9\.02/);
 assert.match(render('tFixture.marketOdds.expiresAt=0; mcCard(tFixture)'),/Market odds unavailable/);
 assert.doesNotMatch(render('tFixture.ended=true; mcCard(tFixture)'),/Market odds unavailable|Back 1\.25/);
});

test('one quote group per team shows only that team’s available exchange prices',()=>{
 const {context}=openApp('?demo=1',null,()=>new Promise(()=>{}));
 const [card,ticker]=vm.runInNewContext(`
   GUEST=false; SOURCE='live'; innerWidth=390; const now=Date.now();
   const f={id:'by-team',started:true,inn:0,batFirst:0,sc:[{b:1,r:1,w:0},{b:0,r:0,w:0}],oddsSource:'exchange',oddsAvailable:true,oddsExpiresAt:now+60000,pointsMarketEnabled:true,
     teams:[{n:'Adelaide Strikers',s:'ADS'},{n:'Sydney Thunder',s:'SYT'}],
     mo:{run:[{n:'Adelaide Strikers',b:[1.76],l:[1.82]}]},
     marketOdds:{updatedAt:now-100,expiresAt:now+60000,runners:[
       {name:'Sydney Thunder',back:2.30,lay:2.32},{name:'Draw',back:9.99,lay:10},{name:'Adelaide Strikers',back:1.76,lay:1.82}]}};
   LIST=[f]; [mcCard(f),fixtureStrip()]
 `,context);
 assert.match(card,/Adelaide Strikers[^]*?Back 76[^]*?class="mc-vs"[^]*?Sydney Thunder[^]*?Lay 1\.32/);
 assert.doesNotMatch(card,/Lay null|Back 0|9\.99|Choose Back|mc-points|1\.82/);
 assert.equal((card.match(/class="mc-rates score-single-quote"/g)||[]).length,2);
 assert.match(ticker,/ADS[^]*?title="Back 1\.76"[^]*?class="fixture-vs"[^]*?SYT[^]*?title="Lay 2\.32"/);
 assert.doesNotMatch(ticker,/null|undefined|title="Back 0"|title="Lay 10"/);
});

test('unfunded stake still previews profit, total return and risk without placing points',async()=>{
 const calls=[];
 const {context,get}=openApp('?demo=1',null,async(p,opts)=>{calls.push(opts?.method);return response({source:'live',matches:[]});});
 await new Promise(r=>setImmediate(r));
 vm.runInNewContext(`GUEST=false; ME={role:'user',pts:0}; TOKEN='t'; CUR={id:'fixture',teams:[{n:'Tamil Nadu'},{n:'Andhra'}],markets:[{key:'mo',type:'odds',name:'Match Odds',run:[{n:'Tamil Nadu',b:[1.97],l:[1.98]}]}]}; slipOpen('mo',0,'back',0); S.setStake(100);`,context);
 assert.match(get('#calc').innerHTML,/Tamil Nadu wins[\s\S]*\+97[\s\S]*197[\s\S]*−100/);
 assert.match(get('#calc').innerHTML,/Not placed|not been placed/i);
 assert.match(get('#calc').innerHTML,/Not enough points/);
 assert.equal(get('#pl').disabled,true);
 await context.S.place();
 assert.equal(calls.includes('POST'),false);
 vm.runInNewContext("slipOpen('mo',0,'lay',0); S.setStake(100);",context);
 assert.match(get('#calc').innerHTML,/Tamil Nadu loses[\s\S]*\+100[\s\S]*198[\s\S]*−98/);
 assert.equal(get('#pl').disabled,true);
 vm.runInNewContext("ME.pts=200; S.setStake(100);",context);
 assert.equal(get('#pl').disabled,false);
 assert.equal(calls.includes('POST'),false);
});

test('top Match Centre uses a wrapping grid with two logos and short names, not a scroller',()=>{
 const {context}=openApp('?demo=1',null,async()=>response({source:'live',matches:[]}));
 const html=vm.runInNewContext(`SOURCE='live'; LIST=[{id:'bbl',started:true,teams:[{n:'Sydney Sixers',s:'SIX'},{n:'Melbourne Stars',s:'STA'}]}]; fixtureStrip()`,context);
 assert.match(html,/class="fixture-grid"/);
 assert.match(html,/aria-label="Sydney Sixers vs Melbourne Stars · LIVE"/);
 assert.match(html,/data-mark="sydney-sixers"[\s\S]*SIX[\s\S]*class="fixture-vs"[^>]*>VS[\s\S]*data-mark="melbourne-stars"[\s\S]*STA/);
 assert.doesNotMatch(html,/class="fixture-strip"/);
 const css=readFileSync(new URL('../public/style.css',import.meta.url),'utf8');
 assert.match(css,/\.fixture-grid\{display:grid;/);
 assert.doesNotMatch(css,/\.fixture-grid\{[^}]*overflow-x\s*:\s*(auto|scroll)/);
});

test('quick point buttons add to draft, remain visible with zero balance, and Clear never sends',async()=>{
 const calls=[];
 const {context,get}=openApp('?demo=1',null,async(p,opts)=>{calls.push(opts?.method);return response({source:'live',matches:[]});});
 await new Promise(r=>setImmediate(r));
 vm.runInNewContext(`GUEST=false; ME={role:'user',pts:0}; TOKEN='t'; CUR={id:'fixture',teams:[{n:'Tamil Nadu'},{n:'Andhra'}],markets:[{key:'mo',type:'odds',name:'Match Odds',run:[{n:'Tamil Nadu',b:[1.97],l:[1.98]}]}]}; slipOpen('mo',0,'back',0);`,context);
 const html=get('#slip').innerHTML;
 assert.match(html,/Quick points/);
 assert.match(html,/Add 1,000 points/);
 assert.deepEqual([...html.matchAll(/aria-label="Add ([0-9,]+) points"/g)].map(x=>x[1]).slice(-5),['50,000','1,00,000','1,50,000','2,00,000','2,50,000']);
 assert.match(html,/Clear points/);
 context.S.setStake(0);
 context.S.addStake(1000);
 context.S.addStake(2000);
 assert.equal(Number(get('#stk').value),3000);
 assert.match(get('#calc').innerHTML,/\+2,910/);
 assert.equal(vm.runInNewContext("draftOutcome('mo','Tamil Nadu')",context),2910);
 assert.equal(vm.runInNewContext("draftOutcome('mo','Andhra')",context),-3000);
 assert.equal(vm.runInNewContext("draftOutcome('bm','Tamil Nadu')",context),null);
 assert.equal(get('#pl').disabled,true);
 context.S.setStake(0);
 assert.equal(vm.runInNewContext("draftOutcome('mo','Tamil Nadu')",context),null);
 assert.equal(Number(get('#stk').value),0);
 assert.equal(get('#pl').disabled,true);
 assert.equal(calls.includes('POST'),false);
});

test('Day and Night persist and apply to the entire document and main surfaces',()=>{
 const {context,get,storage}=openApp('?demo=1',null,async()=>response({source:'live',matches:[]}));
 const root={},body={},button={};
 context.document.documentElement={setAttribute:(k,v)=>root[k]=v};
 context.document.body={setAttribute:(k,v)=>body[k]=v};
 get('#mc-theme').setAttribute=(k,v)=>button[k]=v;
 context.S.toggleMatchTheme();
 assert.equal(root['data-match-theme'],'day');
 assert.equal(body['data-match-theme'],'day');
 assert.equal(button['aria-label'],'Switch to Night mode');
 assert.equal(storage.get('sb_match_theme'),'day');
 context.S.toggleMatchTheme();
 assert.equal(root['data-match-theme'],'night');
 assert.equal(storage.get('sb_match_theme'),'night');
 const css=readFileSync(new URL('../public/style.css',import.meta.url),'utf8');
 assert.match(css,/html\[data-match-theme=day\]\{[^}]*--bg:/);
 assert.match(css,/\[data-match-theme=day\] \.slip/);
 assert.match(css,/\[data-match-theme=day\] \.bar2/);
});

test('fixture paging offers previous and next and puts only current verified rates below each team',()=>{
 const {context}=openApp('?demo=1',null,async()=>response({source:'live',matches:[]}));
 const render=code=>vm.runInNewContext(code,context);
 const first=render(`GUEST=false; SOURCE='live'; innerWidth=390; const ftime=Date.now();
 const f1={id:'m1',started:true,time:'2026-12-21T08:00:00Z',teams:[{n:'India',s:'IND'},{n:'Sri Lanka',s:'SL'}],
 marketOdds:{updatedAt:ftime-100,expiresAt:ftime+4000,runners:[{name:'India',back:1.5,lay:1.53},{name:'Sri Lanka',back:2.44,lay:2.48}]}};
 LIST=[f1,{...f1,id:'m2',marketOdds:{...f1.marketOdds,expiresAt:ftime-1}},{...f1,id:'m3',marketOdds:null},{...f1,id:'finished',ended:true}];
 fixtureStrip()`);
 assert.match(first,/Previous matches/);assert.match(first,/Next matches/);
 assert.match(first,/\/flags\/in.svg/);assert.match(first,/\/flags\/lk.svg/);
 assert.match(first,/IND[\s\S]*Back 1\.5[\s\S]*Lay 1\.53/);
 assert.match(first,/SL[\s\S]*Back 2\.44[\s\S]*Lay 2\.48/);
 assert.doesNotMatch(first,/data-match-id="m3"|data-match-id="finished"/);
 assert.equal((first.match(/title="Back 1\.5"/g)||[]).length,1);
 render('S.pageFixtures(1)');
 const next=render('fixtureStrip()');
 assert.match(next,/data-match-id="m3"/);assert.doesNotMatch(next,/data-match-id="m1"|Back 1\.5/);
 assert.doesNotMatch(next,/fixture-prices|title="(?:Back|Lay) odds unavailable"/);
});

test('profile panel shows only the signed-in user’s own balance and profit/loss',async()=>{
 const {context,get}=openApp('?demo=1',null,async()=>response({source:'live',matches:[]}));
 vm.runInNewContext("GUEST=false; ME={name:'Player One',id:'player-one',role:'user',pts:42,exposure:7,won:3,lost:11}; wallet()",context);
 assert.equal(get('#profile-name').textContent,'Player One');
 assert.equal(get('#profile-id').textContent,'player-one');
 assert.equal(get('#profile-points').textContent,'42');
 assert.equal(get('#profile-risk').textContent,'7');
 assert.match(get('#profile-net').textContent,/−8/);
 assert.equal(get('#manage-accounts').hidden,true);
 const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
 assert.match(html,/id="profile-panel"/);
 assert.match(html,/Unsettled bets/);
});

test('Super Admin keeps account groups but not placement totals on the dashboard',()=>{
 const {context}=openApp('?demo=1',null,async()=>response({source:'live',matches:[]}));
 const html=vm.runInNewContext(`GUEST=false; ME={role:'super',id:'owner'}; ADM={placementTotals:{count:5,points:85},users:[{id:'a',name:'Admin A',role:'admin',budget:77,userCount:1},{id:'b',name:'Admin B',role:'admin',budget:25,userCount:0},{id:'p',name:'Player P',role:'user',managerId:'a',pts:0,placementTotals:{count:2,points:40}},{id:'direct',name:'Direct User',role:'user',managerId:'owner',pts:13,placementTotals:{count:3,points:45}}]}; adminV()`,context);
 assert.match(html,/Admin A \(a\) · 1 users[\s\S]*Player P/);
 assert.match(html,/Admin B \(b\) · 0 users/);
 assert.match(html,/Created by Super Admin · 1 users[\s\S]*Direct User/);
 assert.doesNotMatch(html,/Exchange totals|points placed|recorded placements/);
 assert.doesNotMatch(html,/Player Bet History|View Bet History|Balance: 13/);
});

test('match review displays only its scoped placement totals and separates Fancy',()=>{
 const {context}=openApp('?demo=1',null,async()=>response({matches:[]}));
 const html=vm.runInNewContext(`GUEST=false;ME={role:'super'};review={match:{id:'fixture-a',teams:[{n:'India'},{n:'Sri Lanka'}]},bets:[{uid:'private-player'}],summary:{count:2,points:110,markets:[{runner:'India',kind:'back',count:1,points:100},{runner:'Over 6',market:'Fancy',type:'fancy',kind:'yes',count:1,points:10}]}};reviewV()`,context);
 assert.match(html,/Points placed on this match[\s\S]*110 points[\s\S]*India[\s\S]*BACK[\s\S]*100[\s\S]*Fancy \/ Session[\s\S]*Over 6/);
 assert.doesNotMatch(html,/private-player|review-user-id/);
});

test('match-level Suspend and Resume labels respect Super Admin override',()=>{
 const {context}=openApp('?demo=1',null,async()=>response({source:'live',matches:[]}));
 const render=source=>vm.runInNewContext(source,context);
 assert.match(render("GUEST=false; ME={role:'super'}; matchSuspensionControl({rateControl:{ownSuspended:false}})"),/All users[\s\S]*Suspend Odds/);
 assert.match(render("ME={role:'admin'}; matchSuspensionControl({rateControl:{ownSuspended:true,suspended:true}})"),/Your users only[\s\S]*Resume Odds/);
 assert.match(render("matchSuspensionControl({rateControl:{ownSuspended:true,suspended:true,globalSuspended:true}})"),/Suspended by Super Admin[\s\S]*disabled/);
 assert.equal(render("ME={role:'user'}; matchSuspensionControl({rateControl:{ownSuspended:false}})"),'');
});

test('a newer price closes the old slip, shows a notification and never silently resubmits',async()=>{
 const now=Date.now(), posts=[];
 const fixture={id:'match-a',team:'A',teams:[{n:'A',s:'A'},{n:'B',s:'B'}],league:'BBL',started:true,ended:false,inn:0,batFirst:0,sc:[{r:12,w:1,b:12},{r:0,w:0,b:0}],oddsSource:'exchange',pointsMarketEnabled:true,oddsAvailable:true,oddsExpiresAt:now+60000,
  markets:[{key:'mo',type:'odds',name:'Match Odds',run:[{n:'A',b:[1.97],l:[1.98]},{n:'B',b:[2.01],l:[2.02]}]}]};
 const {context,get}=openApp('?demo=1',null,async(path,o)=>{
  if(path==='/api/bet'){posts.push(JSON.parse(o.body));return {ok:false,status:409,json:async()=>({code:'ODDS_CHANGED',error:'Odds changed. No bet placed. Select the new odds and place again.'})};}
  if(path.startsWith('/api/match?'))return response({match:{...fixture,markets:[{...fixture.markets[0],run:[{n:'A',b:[1.95],l:[1.96]},{n:'B',b:[2.03],l:[2.04]}]}]},mine:[],used:0});
  return response({source:'live',matches:[]});
 });
 await new Promise(r=>setImmediate(r));
 context.matchFixture=fixture;
 vm.runInNewContext("GUEST=false; ME={id:'player',name:'Player',role:'user',pts:1000}; TOKEN='t'; st.tab='match'; st.mid=matchFixture.id; st.tv=false; CUR=matchFixture; toast=m=>{lastPx.notice=m}; slipOpen('mo',0,'back',0); S.setStake(100);",context);
 await context.S.place();await new Promise(r=>setImmediate(r));
 assert.equal(posts.length,1);
 assert.equal(posts[0].rate,1.97);
 assert.equal(vm.runInNewContext('slip',context),null);
 assert.match(get('#view').innerHTML,/Odds changed\. No bet placed\. Select the new odds and place again/);
 await context.S.place();assert.equal(posts.length,1);
});

test('signed-in Home has no recurring free-points banner and management gets a separate visibility control',()=>{
 const {context}=openApp('?demo=1',null,async()=>response({source:'live',matches:[]}));
 const view=source=>vm.runInNewContext(source,context);
 assert.doesNotMatch(view("GUEST=false; ME={role:'user',id:'p'}; SOURCE='live'; home()"),/no money, no deposits, no withdrawals/);
 assert.match(view("ME={role:'super'}; matchVisibilityControl({visibilityControl:{ownHidden:false,hidden:false}})"),/All viewers[\s\S]*Hide match/);
 assert.match(view("ME={role:'admin'}; matchVisibilityControl({visibilityControl:{ownHidden:true,hidden:true}})"),/Your users only[\s\S]*Show match/);
 assert.match(view("matchVisibilityControl({visibilityControl:{globalHidden:true,hidden:true}})"),/Hidden by Super Admin[\s\S]*disabled/);
 assert.equal(view("ME={role:'user'}; matchVisibilityControl({visibilityControl:{ownHidden:false}})"),'');
});

test('Home defaults to Upcoming without open live fixtures, but preserves explicit choices', async () => {
  const match=(id,started,other={})=>({id,started,fmt:'test',teams:[{n:id},{n:'Opposition'}],time:'2026-12-22T08:15:00Z',...other});
  const upcoming=match('next-match',false);
  const {context,get}=openApp('?demo=1',null,async()=>response({source:'live',matches:[
    upcoming,match('closed-match',true,{marketClosed:true}),match('old-match',true,{ended:true}),match('demo-only',true,{demo:true})
  ]}));
  await new Promise(resolve=>setImmediate(resolve));
  assert.match(get('#sports').innerHTML,/class="on" onclick="S.go\('home','upcoming'\)"/);
  assert.match(get('#view').innerHTML,/class="mc-match" data-match-id="next-match"/);
  assert.doesNotMatch(get('#view').innerHTML,/class="mc-match" data-match-id="closed-match"/);
  vm.runInNewContext(`LIST.push(${JSON.stringify(match('live-match',true,{susp:true}))}); render();`,context);
  assert.match(get('#sports').innerHTML,/class="on" onclick="S.go\('home','inplay'\)"/);
  assert.match(get('#view').innerHTML,/class="mc-match" data-match-id="live-match"/);
  assert.doesNotMatch(get('#view').innerHTML,/class="mc-match" data-match-id="next-match"/);
  vm.runInNewContext("S.go('home','upcoming')",context);
  assert.match(get('#view').innerHTML,/class="mc-match" data-match-id="next-match"/);
  vm.runInNewContext("S.go('home')",context);
  assert.match(get('#view').innerHTML,/class="mc-match" data-match-id="live-match"/);
});

test('sports directory provides distinct pictograms, preserves unavailable feeds, and shows disabled Coming Soon tiles',()=>{
 const {get,context}=openApp('?demo=1',null,()=>new Promise(()=>{}));
 const dir=get('#sport-directory').innerHTML;
 const marks=[...dir.matchAll(/data-sport-icon="([^"]+)"/g)].map(x=>x[1]);
 assert.ok(marks.includes('all')&&marks.includes('football')&&marks.includes('baseball')&&marks.includes('rugby')&&marks.includes('casino'));
 assert.equal(new Set(marks).size,marks.length);
 assert.match(dir,/onclick="S.sport\('football'\)"[^]*?Not connected/);
 assert.match(dir,/<button[^>]*disabled[^>]*data-category="casino"[^]*?Coming Soon<\/small><\/button>/);
 assert.match(dir,/<button[^>]*disabled[^>]*data-category="aviator"[^]*?Coming Soon<\/small><\/button>/);
 assert.ok(marks.includes('aviator'));
 vm.runInNewContext("S.sport('casino'); S.sport('aviator')",context);
 assert.equal(vm.runInNewContext("st.tab",context),'home');
});

test('unverified Silver placeholder is local and distinct from real flags and approved crests',()=>{
 const {context}=openApp('?demo=1',null,()=>new Promise(()=>{}));
 const placeholder=vm.runInNewContext("mcLogo('sialkot-bisons',{n:'Sialkot Bisons',s:'SIB',img:'https://score.yorker99.com/assets/badge-SIB-abc-123.svg'})",context);
 assert.match(placeholder,/title="Temporary team badge"/);
 assert.match(placeholder,/>SIB</);
 assert.doesNotMatch(placeholder,/https:/);
 assert.match(vm.runInNewContext("mcLogo('india',{n:'India',s:'IND'})",context),/\/flags\/in\.svg/);
 assert.doesNotMatch(vm.runInNewContext("mcLogo('sydney-sixers',{n:'Sydney Sixers',s:'SIX'})",context),/Temporary team badge/);
});

test('Sena signature icon framing retains a unique glyph for each category',()=>{
 const {context}=openApp('?demo=1',null,()=>new Promise(()=>{}));
 const marks=vm.runInNewContext("SPORT_DIRECTORY.map(([id])=>sportMark(id))",context);
 assert.equal(marks.length,16);
 assert.ok(marks.every(m=>/class="sena-icon-frame"/.test(m)&&/class="sena-icon-accent"/.test(m)));
 const glyphs=marks.map(m=>m.split('class="sena-icon-glyph"')[1]?.split('</g>')[0]);
 assert.equal(new Set(glyphs).size,16);
 assert.ok(marks.every(m=>!m.includes('http')));
});

test('score banner renders independently of suspension and disappears on final result',()=>{
 const {context}=openApp('?demo=1',null,()=>new Promise(()=>{}));
 const output=vm.runInNewContext(`
  const fx={id:'score-a',started:true,susp:true};
  const bare=scoreBannerHTML(fx);
  fx.scorePhase={code:'review',label:'THIRD UMPIRE · REVIEW'};
  const reviewBannerHTML=scoreBannerHTML(fx);
  fx.scorePhase=null;
  activeBallBanner={mid:fx.id,expiresAt:Date.now()+1000,event:{code:'four',label:'FOUR!'}};
  [bare,reviewBannerHTML,scoreBannerHTML(fx),scoreBannerHTML({...fx,ended:true})];
 `,context);
 assert.equal(output[0],'');
 assert.match(output[1],/THIRD UMPIRE/);
 assert.match(output[2],/FOUR!/);
 assert.equal(output[3],'');
});

test('Advanced Match Centre keeps the original team cards without a separate desktop odds grid',()=>{
 const {context}=openApp('?demo=1',null,()=>new Promise(()=>{}));
 const fixture=vm.runInNewContext(`
   GUEST=false;
   const f={id:'layout-lock',fmt:'test',teams:[{n:'Alpha',s:'ALP'},{n:'Beta',s:'BET'}],league:'Example League',time:'2026-12-22T08:15:00Z',started:false};
   f.marketOdds={updatedAt:Date.now()-1,expiresAt:Date.now()+60000,runners:[{name:'Alpha',back:1.8,lay:1.9},{name:'Beta',back:2.2,lay:2.3}]};
   mcLayout([f],false);
 `,context);
 assert.match(fixture,/class="mc-duel"[^]*?Alpha[^]*?class="mc-rates"[^]*?Back 1\.8[^]*?class="mc-vs"[^]*?Beta/);
 assert.doesNotMatch(fixture,/mc-market-grid|mc-compact/);
});

test('Match TV has a dedicated dock; with no video the animated live score plays there',()=>{
 const {context}=openApp('?demo=1',null,()=>new Promise(()=>{}));
 const markup=vm.runInNewContext(`
   CUR={id:'test-tv',title:'TV check',tvVideoId:'abcdefghijk',status:'Upcoming',league:'BBL',
     teams:[{n:'Adelaide'},{n:'Sydney'}],inn:0,sc:[{b:0}],batFirst:0,markets:[]};
   st.tv=true; const on=match();
   delete CUR.tvVideoId; const empty=match();
   st.tv=false; [on,empty,match()];
 `,context);
 assert.match(markup[0],/match-tv-dock[^]*?tvbox[^]*?youtube-nocookie\.com\/embed\/abcdefghijk\?playsinline=1[^]*?Full view[^]*?match-tv-details/);
 assert.match(markup[1],/match-tv-dock is-playing[^]*?live-tv\.html\?id=test-tv&sport=cricket[^]*?Full view/,'no video: the animated live score plays, with full view');
 assert.doesNotMatch(markup[1],/youtube/);
 assert.doesNotMatch(markup[2],/Full view|<iframe/);
});

test('Full view keeps the same player if native fullscreen is blocked and restores the inline control',async()=>{
 const {context}=openApp('?demo=1',null,()=>new Promise(()=>{}));
 const [open,closed]=await vm.runInNewContext(`(async()=>{
   const classes=new Set(), player={};
   const button={textContent:'Full view',attrs:{},setAttribute(k,v){this.attrs[k]=v;},closest(){return box;}};
   const box={classList:{add:k=>classes.add(k),remove:k=>classes.delete(k)},
     querySelector:selector=>selector==='iframe'?player:button,requestFullscreen:async()=>{throw Error('not supported');}};
   await tvFullView(button);
   const active=[classes.has('is-theater'),button.attrs['aria-pressed'],activeTvBox===box];
   await tvFullView(button);
   return [active,[classes.has('is-theater'),button.attrs['aria-pressed'],activeTvBox===null]];
 })()`,context);
 assert.equal(JSON.stringify(open),'[true,"true",true]');
 assert.equal(JSON.stringify(closed),'[false,"false",true]');
});
test('one sign-in reveals the PIN only after valid player credentials and only generates it on tap',async()=>{
 const requests=[];
 const {get}=openApp('',null,async(path,options)=>{
  if(path==='/api/setup')return response({needAdmin:false});
  if(path==='/api/login'){
   const body=JSON.parse(options.body);requests.push(body);
   if(body.generatePin)return response({needsPin:true,pin:'135790',pinTicket:'ticket'});
   if(body.pin)return response({error:'Test complete'},false);
   return response({needsPin:true});
  }
  return response({});
 });
 await new Promise(r=>setImmediate(r));
 assert.doesNotMatch(get('#view').innerHTML,/Admin \/ Super Admin login/);
 assert.match(get('#view').innerHTML,/id="player-sign-in-pin" hidden/);
 await get('#go').onclick();
 assert.equal(get('#player-sign-in-pin').hidden,false);
 assert.equal(get('#sign-in-code-display').textContent??'','');
 await get('#sign-in-code-refresh').onclick();
 assert.equal(get('#sign-in-code-display').textContent,'135790');
 get('#sign-in-code-entry').value='135790';
 await get('#go').onclick();
 assert.equal(requests[2].pinTicket,'ticket');
});

test('management sees fresh read-only Back and Lay, plus both sides of the net without exposing player IDs',()=>{
 const {context}=openApp('?demo=1',null,async()=>response({matches:[]}));
 const html=vm.runInNewContext(`GUEST=false;ME={role:'super'}; const testMatch={id:'game',teams:[{n:'A'},{n:'B'}],oddsSource:'exchange',oddsAvailable:true,oddsExpiresAt:Date.now()+50000,mo:{name:'Match Odds',type:'odds',run:[{n:'A',b:[1.65],l:[1.66]},{n:'B',b:[2.50],l:[2.54]}]}};
 reviewFeed={id:'game',teamOutcomes:[{team:'A',placed:5000,net:-3250},{team:'B',placed:0,net:5000}]};reviewLivePanel(testMatch)`,context);
 assert.match(html,/A<\/strong>[\s\S]*User points placed: <b class="pos">5,000[\s\S]*class="neg">−3,250 pts/);
 assert.match(html,/B<\/strong>[\s\S]*class="pos">\+5,000 pts/);
 assert.match(html,/Read only[\s\S]*1\.65[\s\S]*1\.66[\s\S]*2\.50?[\s\S]*2\.54/);
 assert.doesNotMatch(html,/slipOpen|Place bet/);
});

test('review shows red team names and its own verified odds beside each team, with marked ball-by-ball overs',()=>{
 const {context}=openApp('?demo=1',null,async()=>response({matches:[]}));
 const html=vm.runInNewContext(`GUEST=false; ME={role:'admin'}; const now=Date.now();
 const m={id:'m',started:true,teams:[{n:'Falcons'},{n:'Stars'}],oddsSource:'exchange',oddsAvailable:true,oddsExpiresAt:now+50000,marketOdds:{updatedAt:now,expiresAt:now+50000,runners:[{name:'Stars',back:2.5,lay:2.54},{name:'Falcons',back:1.67,lay:1.68}]},ballTimeline:[{inning:1,over:2,complete:true,balls:[{label:'1.6',result:'W',code:'out'}]},{inning:1,over:3,complete:false,balls:[{label:'2.1',result:'Wd +2',code:'wide'}]}]};reviewLivePanel(m)`,context);
 assert.match(html,/class="review-team-name">Falcons[\s\S]*Back 67[\s\S]*class="review-team-name">Stars[\s\S]*Lay 1\.54/);
 assert.doesNotMatch(html,/Lay 1\.66|Back 2\.50/);
 assert.match(html,/Ball by ball[\s\S]*Over 2[\s\S]*1\.6[\s\S]*>W<[\s\S]*End of over 2[\s\S]*Over 3[\s\S]*2\.1[\s\S]*Wd \+2/);
});

test('compact score puts team badges and odds beside the scores and highlights the current batting side',()=>{
 const {context}=openApp('?demo=1',null,async()=>response({matches:[]}));
 const html=vm.runInNewContext(`GUEST=false;ME={role:'admin'};const now=Date.now(); const m={id:'score-test',started:true,fmt:'T20',inn:1,batFirst:0,teams:[{n:'India',s:'IND'},{n:'Australia',s:'AUS'}],sc:[{r:170,w:5,b:120},{r:91,w:2,b:63}],comparison:{r:80,w:1,b:63},chase:{target:171,runsLeft:80,ballsLeft:57,rrr:8.42,r:91,b:63},oddsAvailable:true,oddsExpiresAt:now+50000,marketOdds:{updatedAt:now,expiresAt:now+50000,runners:[{name:'India',back:1.67,lay:1.68},{name:'Australia',back:2.5,lay:2.54}]}};sbar(m)`,context);
 assert.match(html,/aria-label="India"[\s\S]*\/flags\/in\.svg[\s\S]*>IND<[\s\S]*B 1\.67[\s\S]*L 1\.68/,'same Back and Lay as the Match Odds table, in full, with the short code');
 assert.match(html,/91-2[\s\S]*CRR 8\.67[\s\S]*RRR 8\.42[\s\S]*80 runs left[\s\S]*57 balls left/);
 assert.match(html,/aria-label="Australia"[\s\S]*Batting now[\s\S]*\/flags\/au\.svg/);
 assert.equal((html.match(/class="(?:bk|ly)"/g)||[]).length,4,'Back and Lay for both teams');
 assert.match(html,/aria-label="Australia"[\s\S]*>AUS<[\s\S]*B 2\.5<[\s\S]*L 2\.54</);
 assert.doesNotMatch(html,/compact-team-name/,'the full name is not repeated under the logo');
 assert.match(html,/At 10\.3 overs[\s\S]*80-1[\s\S]*91-2/);
});

test('user match always explains missing Odds above FanCode and places verified prices before broadcaster links',()=>{
 const {context}=openApp('?demo=1',null,async()=>response({}));
 const [missing,fresh]=vm.runInNewContext(`GUEST=false; ME={role:'user',pts:0}; st.tv=true;
 CUR={id:'fixture',teams:[{n:'A'},{n:'B'}],inn:0,sc:[{r:0,w:0,b:0}],batFirst:0,fmt:'t20',started:false,marketClosed:false,oddsSource:'exchange',oddsAvailable:false,pointsMarketEnabled:false,markets:[]};
 WATCH.set('fixture',{at:Date.now(),data:{ok:true,official:[{name:'FanCode',kind:'official',url:'https://www.fancode.com/'}]}});
 const before=match();
 CUR.oddsAvailable=CUR.pointsMarketEnabled=true;CUR.oddsExpiresAt=Date.now()+30000;
 CUR.markets=[{key:'mo',type:'odds',name:'Match Odds',run:[{n:'A',b:[1.67],l:[1.68]},{n:'B',b:[2.5],l:[2.54]}]}];
 [before,match()]`,context);
 assert.match(missing,/id="match-odds-status"[\s\S]*No live Back\/Lay rate[\s\S]*Refresh match odds[\s\S]*FanCode/);
 assert.match(fresh,/Match Odds[\s\S]*data-quote-choice[\s\S]*FanCode/);
 assert.doesNotMatch(missing,/data-quote-choice/);
});

test('Home puts one compact market price directly under its own team name and keeps placeholders when suspended',()=>{
 const {context}=openApp('?demo=1',null,()=>new Promise(()=>{}));
 const [live,suspended,missing,closed]=vm.runInNewContext(`
  GUEST=false; ME={role:'user'}; const now=Date.now();
  const f={id:'home-prices',fmt:'T20',league:'Big Bash',started:false,sc:[{b:0}],oddsSource:'exchange',oddsAvailable:true,oddsExpiresAt:now+50000,
    teams:[{n:'Sydney Sixers'},{n:'Melbourne Renegades'}],
    marketOdds:{updatedAt:now,expiresAt:now+50000,runners:[
      {name:'Melbourne Renegades',back:2.50,lay:2.54},{name:'Sydney Sixers',back:1.67,lay:1.68}]}};
  [mcCard(f),mcCard({...f,susp:true,rateSuspended:true}),mcCard({...f,marketOdds:null}),mcCard({...f,ended:true})]
 `,context);
 assert.match(live,/<strong>Sydney Sixers<\/strong><span class="mc-rates score-single-quote"><span class="bk"[^>]*>Back 67</);
 assert.match(live,/<strong>Melbourne Renegades<\/strong><span class="mc-rates score-single-quote"><span class="ly"[^>]*>Lay 1\.54</);
 assert.equal((live.match(/score-single-quote/g)||[]).length,2);
 assert.match(suspended,/Back 67[\s\S]*Lay 1\.54[\s\S]*Suspended/);
 assert.doesNotMatch(suspended,/data-quote-choice|openHomeQuote/);
 assert.equal((missing.match(/home-price-placeholder/g)||[]).length,2);
 assert.match(missing,/No live rates/);
 assert.doesNotMatch(closed,/score-single-quote|home-price-placeholder|Suspended/);
});

test('players get Results instead of the management Odds page',()=>{
 const {context,get}=openApp('?demo=1',null,()=>new Promise(()=>{}));
 vm.runInNewContext(`GUEST=false;ME={role:'user',pts:0}; SOURCE='live'; nav();`,context);
 assert.match(get('#tabs').innerHTML,/S\.go\('home','done'\)[^>]*>[\s\S]*?Results/);
 assert.doesNotMatch(get('#tabs').innerHTML,/S\.go\('odds'\)/);
 assert.equal(vm.runInNewContext("go('odds');st.tab",context),'home');
});

test('staff match controls appear together above the score: match visibility left and odds suspension right',()=>{
 const {context}=openApp('?demo=1',null,()=>new Promise(()=>{}));
 const markup=vm.runInNewContext(`GUEST=false;ME={role:'admin'}; const f={id:'staff-fixture',teams:[{n:'A'},{n:'B'}],visibilityControl:{hidden:false,ownHidden:false},rateControl:{suspended:false,ownSuspended:false}};reviewLivePanel(f)`,context);
 assert.match(markup,/id="review-match-controls"[\s\S]*Match On\/Off[\s\S]*S\.setVisibility\(false\)[\s\S]*Odds[\s\S]*S\.setMatchSuspension\(true\)[\s\S]*id="review-summary"/);
 assert.equal((markup.match(/S\.setVisibility/g)||[]).length,1);
 assert.equal((markup.match(/S\.setMatchSuspension/g)||[]).length,1);
});

test('confirmed deletion removes the exact account immediately, without waiting for refresh', async () => {
  const {context}=openApp('?demo=1',null,()=>new Promise(()=>{}));
  vm.runInNewContext(`
    GUEST=false; ME={role:'admin',id:'admin1'}; st.tab='admin';
    const gone={id:'gone-user',name:'Remove Me',role:'user'};
    const keep={id:'keep-user',name:'Keep Me',role:'user'};
    ADM={users:[gone,keep]}; HISTORY={uid:'gone-user',bets:[{uid:'gone-user'}]};
    NEWCRED={id:'gone-user',pw:'Temporary1'};
    globalThis.prompt=()=>gone.id;
    let lastRender='',notification='';
    render=()=>{lastRender=ADM.users.map(u=>u.id).join(',')};
    toast=t=>{notification=t};
    api=async(path,body)=>{if(path!=='/api/admin/delete-account'||body.id!==gone.id||body.confirmation!==gone.id)throw Error('wrong request');return {deleted:true}};
    admin=()=>new Promise(()=>{});
    S.adm.deleteAccount({},gone.id);
  `,context);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(vm.runInNewContext('lastRender',context),'keep-user');
  assert.equal(vm.runInNewContext('HISTORY.uid',context),'');
  assert.equal(vm.runInNewContext('NEWCRED',context),null);
  assert.equal(vm.runInNewContext('notification',context),'Account deleted');
});

test('rejected deletion leaves the account visible and reports the reason', async()=>{
  const {context}=openApp('?demo=1',null,()=>new Promise(()=>{}));
  await vm.runInNewContext(`
    GUEST=false; ME={role:'super',id:'owner1'}; st.tab='admin';
    ADM={users:[{id:'keep-admin',name:'Keep Admin',role:'admin',budget:100}]};
    globalThis.prompt=()=> 'keep-admin';let notification='';
    toast=t=>{notification=t};render=()=>{};
    api=async()=>{throw Error('Return points first')};
    S.adm.deleteAccount({},'keep-admin')
  `,context);
  assert.equal(vm.runInNewContext('ADM.users[0].id',context),'keep-admin');
  assert.equal(vm.runInNewContext('notification',context),'Return points first');
});

test('an account list request started before deletion cannot restore a deleted row',async()=>{
  const {context}=openApp('?demo=1',null,()=>new Promise(()=>{}));
  await vm.runInNewContext(`(async()=>{
    GUEST=false; ME={role:'super',id:'owner1'}; st.tab='admin';
    const removing={id:'remove-admin',name:'Remove Admin',role:'admin',budget:0};
    ADM={users:[removing]};
    globalThis.prompt=()=>removing.id;
    render=()=>{};toast=()=>{};
    loadBot=async()=>{};
    let resolveOld, requestCount=0;
    api=async(path)=>{
      if(path==='/api/admin/delete-account')return {deleted:true};
      if(path==='/api/admin/users'){
        if(++requestCount===1)return new Promise(r=>resolveOld=r);
        return {users:[]};
      }
      throw Error('Unexpected route');
    };
    const oldRequest=admin();
    await S.adm.deleteAccount({},removing.id);
    resolveOld({users:[removing]});
    await oldRequest;
  })()`,context);
  assert.equal(vm.runInNewContext('ADM.users.length',context),0);
});

test('Create Account shows the Indian country code by default in both staff panels',()=>{
  const {context}=openApp('?demo=1',null,()=>new Promise(()=>{}));
  const views=vm.runInNewContext(`
    GUEST=false; ADM={users:[]}; ME={role:'super',id:'owner'};
    const ownerView=adminV(); ME={role:'admin',id:'manager'};
    [ownerView,adminV()]
  `,context);
  for(const html of views)assert.match(html,/<input id="mobile-number"[^>]*value="\+91"/);
});
test('Edit mobile prefills +91 for an account without a number',async()=>{
  const {context}=openApp('?demo=1',null,()=>new Promise(()=>{}));
  await vm.runInNewContext(`
    GUEST=false;ME={role:'admin',id:'manager'}; ADM={users:[{id:'player',name:'Player'}]};
    let prefilled;globalThis.prompt=(message,value)=>{prefilled=value;return null};
    S.adm.mobile({},'player')
  `,context);
  assert.equal(vm.runInNewContext('prefilled',context),'+91');
});

test('cricket tray, fixture card, and other sport cards use confirmed upcoming time only, with four-hour clock',()=>{
 const {context}=openApp('?demo=1',null,()=>new Promise(()=>{}));
 const [near,far,live,tray,sport,detail]=vm.runInNewContext(`
   const now=Date.now(), m={id:'m',teams:[{n:'A'},{n:'B'}],league:'BBL',fmt:'t20',time:new Date(now+3600e3).toISOString(),started:false,inn:0,batFirst:0,sc:[{b:0,r:0,w:0},{b:0,r:0,w:0}],markets:[]};
   const other={...m,id:'far',time:new Date(now+5*3600e3).toISOString()};
   SOURCE='live';LIST=[m,other];CUR=m;
   [mcCard(m),mcCard(other),mcCard({...m,started:true}),fixtureStrip(),sportListV({id:'football',name:'Football',leagues:[{league:'League',matches:[{id:'s',f:'A v B',time:m.time,live:false,ended:false}]}]}),match()]
 `,context);
 for(const page of [near,tray,sport,detail])assert.match(page,/class="match-countdown"[^>]*data-start-at="[0-9]+">[\s\S]*Starts in/);
 assert.match(far,/class="match-countdown"[^>]*data-start-at="[0-9]+" hidden/);
 assert.doesNotMatch(live,/class="match-countdown"/);
});
