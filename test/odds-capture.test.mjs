import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {scryptSync} from 'node:crypto';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {createOddsTab} from '../odds-tab.mjs';
import {createSportbexFeed} from '../sportbex-feed.mjs';
import {createDemoMarkets,demoSelection} from '../demo-markets.mjs';

const start='2026-12-22T08:15:00Z';
const fixture={id:'fx',league:'Big Bash League 2026-27',time:start,teams:[{n:'Melbourne Stars'},{n:'Brisbane Heat'}],started:true};
const ev=at=>[{sport_key:'sportbex_cricket',home_team:'Melbourne Stars',away_team:'Brisbane Heat',commence_time:start,bookmakers:[{key:'betfair_ex_uk',last_update:new Date(at).toISOString(),markets:[
 {key:'h2h',outcomes:[{name:'Melbourne Stars',price:1.8},{name:'Brisbane Heat',price:2.05}]},{key:'h2h_lay',outcomes:[{name:'Melbourne Stars',price:1.85},{name:'Brisbane Heat',price:2.1}]}]}]}];

test('100 players asking at once for Match Odds make 1 upstream call; the next comes only after the capture interval',async()=>{
 let at=Date.parse(start),calls=0;
 const sbFeed={respond:async()=>{calls++;await delay(20);return Response.json(ev(at));},alignTime:(n,t)=>t};
 const hub={configured:true,cooling:()=>false,feed:()=>sbFeed};
 const tab=createOddsTab({enabled:true,key:'',sportbex:hub,sbGap:30_000,now:()=>at});
 const answers=await Promise.all(Array.from({length:100},()=>tab.read(()=>[fixture],'auto')));
 assert.equal(calls,1);
 assert.ok(answers.every(a=>a.matches[0].runners?.[0].back===1.8),'every player gets the same captured price');
 at+=20_000;await Promise.all(Array.from({length:100},()=>tab.read(()=>[fixture],'auto')));assert.equal(calls,1,'inside 30 s nothing is asked again');
 at+=11_000;await tab.read(()=>[fixture],'auto');assert.equal(calls,2);
 await tab.read(()=>[fixture],'force');assert.equal(calls,3,'Capture now asks at once');
 const held=createOddsTab({enabled:true,key:'',sportbex:hub,sbGap:30_000,now:()=>at+999_999,paused:()=>true});
 await held.read(()=>[fixture],'force');assert.equal(calls,3,'held odds: nothing is asked upstream');
});

test('100 players opening a match at once make 1 Fancy call, shared by all',async()=>{
 const calls=[];const now=Date.parse('2026-12-22T09:00:00Z');
 const fetchImpl=async u=>{const p=new URL(u).pathname;calls.push(p);await delay(20);
  const j=p.endsWith('competition-list/4')?[{competition:{id:'1'}}]:p.endsWith('event-list/4/1')?[{event:{id:'777',name:'Melbourne Stars v Brisbane Heat',openDate:start}}]:
   p.includes('market-all-list/')?[{marketId:'1.9',marketName:'Match Odds',runners:[{selectionId:1,runnerName:'Melbourne Stars'},{selectionId:2,runnerName:'Brisbane Heat'}]}]:
   p.includes('fancy-bookmaker-odds')?{bookmaker:[],fancy:[{RunnerName:'6 over runs MLS',LayPrice1:'48',LaySize1:'100',BackPrice1:'49',BackSize1:'100',GameStatus:'',SelectionId:'301'}]}:[];
  return new Response(JSON.stringify(j),{status:200});};
 const f=createSportbexFeed({base:'https://capture-test.example',key:'k',fetchImpl,now:()=>now,fancyTtl:30_000});
 const answers=await Promise.all(Array.from({length:100},()=>f.fancy(['Melbourne Stars','Brisbane Heat'],start)));
 assert.equal(calls.filter(c=>c.includes('fancy-bookmaker-odds')).length,1);
 assert.ok(answers.every(a=>a.state==='ok'&&a.rows[0].yes===49));
});

const live={id:'m1',teams:[{n:'Melbourne Stars',s:'MLS'},{n:'Brisbane Heat',s:'BRH'}],started:true,ended:false,inn:0,batFirst:0,balls:120,sc:[{r:54,w:1,b:38},{r:0,w:0,b:0}],fmt:'t20'};
test('Demo odds are worked out once per score change and served to every request from that capture',()=>{
 let n=0;const d=createDemoMarkets({build:st=>{n++;return [{key:'mo',name:'Match Odds',type:'odds',run:st.teams.map(t=>({n:t.n,b:[1.9],l:[1.92]}))}];}});
 for(let i=0;i<1000;i++)d.capture(live);
 assert.equal(n,1);
 d.capture({...live,sc:[{r:58,w:1,b:39},{r:0,w:0,b:0}]});assert.equal(n,2,'a new ball builds once more');
 assert.equal(d.capture({...live,demo:true}),null,'never for the built-in demo matches');
 assert.equal(d.capture({...live,ended:true}),null,'never after the match ends');
});
test('a demo pick must match the price or line on screen',()=>{
 const cap=createDemoMarkets().capture(live);
 const mo=cap.markets.find(x=>x.key==='mo'),r=mo.run[0];
 assert.ok(cap.markets.some(x=>x.key==='bm')&&cap.markets.some(x=>x.type==='fancy'),'Match Odds, Bookmaker and sessions');
 const ok=demoSelection(cap,{mk:'mo',kind:'back',runner:r.n,rate:r.b[0]});
 assert.equal(ok.ok,true);assert.equal(ok.selection.marketSource,'demo');
 assert.equal(demoSelection(cap,{mk:'mo',kind:'back',runner:r.n,rate:r.b[0]+0.5}).code,'ODDS_CHANGED');
 const line=cap.markets.find(x=>x.type==='fancy').run[0];
 const f=demoSelection(cap,{mk:line.key,kind:'no',line:line.no});
 assert.equal(f.ok,true);assert.equal(f.selection.o,line.o);assert.equal(f.selection.inn,0);
 assert.equal(demoSelection(null,{mk:'mo'}).ok,false);
});

const listen=s=>new Promise(r=>s.listen(0,'127.0.0.1',()=>r(s.address().port)));
async function freePort(){const s=createServer(),p=await listen(s);await new Promise(r=>s.close(r));return p;}
const password='TestOnly123',salt='capture-test';
const user=(id,role,by)=>({id,name:id,role,by,salt,hash:scryptSync(password,salt,32).toString('hex'),pts:role==='user'?5000:0,won:0,lost:0,n:0,created:Date.now()-60_000});
async function boot(state,env={}){
 const d=await mkdtemp(join(tmpdir(),'sena-capture-')),file=join(d,'state.json'),log=join(d,'sb.log');
 await writeFile(file,JSON.stringify({secret:'test-only',users:{root:user('root','super'),adm:user('adm','admin','root'),ravi:user('ravi','user','adm')},bets:[],...state}));await writeFile(log,'');
 const time=new Date(Date.now()-3600e3).toISOString().slice(0,19);
 const up=createServer((q,r)=>{r.setHeader('content-type','application/json');
  r.end(JSON.stringify(q.url.startsWith('/api/live')?{matches:[{id:'cap-1',type:'t20',series:'Big Bash League 2026-27',teams:[{name:'Melbourne Renegades',short:'MLR'},{name:'Sydney Sixers',short:'SYS'}],started:true,ended:false,dateTimeGMT:time,status:'MLR batting',score:[{inning:'Melbourne Renegades Inning 1',r:54,w:1,o:'6.2'}]}]}:
   {journal:{started:true,ended:false,checkedAt:Date.now(),balls:[{id:'1.6.2',inning:1,over:6,ball:2,runs:1,team:'Melbourne Renegades',score:'54/1'}]}}));});
 const upPort=await listen(up),port=await freePort();
 const app=spawn(process.execPath,['--import','./test/fixtures/sportbex-preload.mjs','server.js'],{env:{...process.env,SENA_WHATSAPP_LOGIN:'0',PORT:String(port),DATABASE_URL:'',DATA_FILE:file,FEED_URL:'http://127.0.0.1:'+upPort,
  SENA_ODDS_TAB_ENABLED:'0',SENA_ODDS_API_KEY:'',SENA_OWNER_SETUP_HASH:'',SENA_FEED_POLL_MS:'500',SENA_TEST_SPORTBEX:JSON.stringify({home:'Melbourne Renegades',away:'Sydney Sixers',time:time+'Z',code:'MLR'}),SENA_TEST_SPORTBEX_LOG:log,
  SENA_SPORTS_BASE:'http://127.0.0.1:1',IPTV_PLAYLISTS:'https://127.0.0.1:1/none.m3u',WATCH_GUIDE_WAIT_MS:'300',...env},stdio:'ignore'});
 const call=async(path,token,body)=>{const res=await fetch('http://127.0.0.1:'+port+path,{method:body?'POST':'GET',headers:{...(token?{Authorization:'Bearer '+token}:{}),'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});return {status:res.status,json:await res.json()};};
 for(let i=0;i<400;i++){try{await call('/api/setup');break;}catch(e){if(i>=399)throw e;await delay(25);}}
 const tok=async id=>(await call('/api/login',null,{id,password})).json.token;
 return {call,tok,log,file,stop:async()=>{app.kill();up.close();await rm(d,{recursive:true,force:true});}};
}

test('server: 100 players on a live match make 1 Sportbex price call and 1 Fancy call per capture',async()=>{
 const s=await boot({sportbex:{base:'https://trial-api.sportbex.com',key:'goodtestkey1234567890',savedAt:Date.now()},demoOdds:false},{ODDS_CAPTURE_INTERVAL_MS:'30000'});
 try{
  const ravi=await s.tok('ravi');
  let mo=null;for(let i=0;i<60&&!mo;i++){mo=(await s.call('/api/match?id=cap-1',ravi)).json.match?.mo;if(!mo)await delay(150);}
  assert.ok(mo,'exchange Match Odds come through');
  await delay(300);
  const count=async p=>(await readFile(s.log,'utf8')).split('\n').filter(l=>l.startsWith(p)).length;
  const books=await count('/api/betfair/listMarketBook'),fancy=await count('/api/betfair/fancy-bookmaker-odds');
  const all=await Promise.all(Array.from({length:100},(_,i)=>s.call(i%2?'/api/match?id=cap-1':'/api/matches',ravi)));
  assert.ok(all.every(r=>r.status===200));
  assert.equal(await count('/api/betfair/listMarketBook'),books,'no new price call for 100 requests');
  assert.equal(await count('/api/betfair/fancy-bookmaker-odds'),fancy,'no new Fancy call for 100 requests');
  assert.ok(all.filter((r,i)=>i%2).every(r=>r.json.match.oddsSource==='exchange'&&r.json.match.mo?.run[0].b[0]===1.27),'everyone gets the captured exchange price');
  const saved=JSON.parse(await readFile(s.file,'utf8'));
  // Super Admin holds the odds: no outside calls, the capture stays on screen greyed and locked, no points go on
  const root=await s.tok('root');
  const held=await s.call('/api/admin/odds-capture',root,{action:'hold'});assert.equal(held.status,200);assert.ok(held.json.held);
  const m=(await s.call('/api/match?id=cap-1',ravi)).json.match;
  assert.equal(m.heldOdds,true);assert.equal(m.marketState.label,'Rates held');assert.equal(m.pointsMarketEnabled,false);
  assert.ok(m.mo.run[0].b[0]===1.27,'held capture still shows');
  const bet=await s.call('/api/bet',ravi,{mid:'cap-1',mk:'mo',kind:'back',runner:'Melbourne Renegades',rate:1.27,stake:'100'});assert.equal(bet.status,409);
  assert.equal((await s.call('/api/admin/odds-capture',root,{action:'now'})).status,409,'Capture now waits until the odds are released');
  assert.equal((await s.call('/api/admin/odds-capture',await s.tok('adm'),{action:'hold'})).status,403,'only the Super Admin');
  assert.equal((await s.call('/api/admin/odds-capture',root,{action:'release'})).json.held,null);
 }finally{await s.stop();}
});

test('server: with no odds key, live matches get Demo odds from the score, built once and served to every request; points can go on',async()=>{
 const s=await boot({});
 try{
  const ravi=await s.tok('ravi');
  let m=null;for(let i=0;i<60;i++){m=(await s.call('/api/match?id=cap-1',ravi)).json.match;if(m?.markets?.length)break;await delay(150);}
  assert.equal(m.oddsSource,'demo');assert.equal(m.pointsMarketEnabled,true);
  assert.deepEqual(m.markets.map(x=>x.key).slice(0,2),['mo','bm']);assert.ok(m.markets.some(x=>x.type==='fancy'));
  const builds=(await s.call('/health')).json.demoBuilds;
  const all=await Promise.all(Array.from({length:100},(_,i)=>s.call(i%2?'/api/match?id=cap-1':'/api/matches',ravi)));
  assert.ok(all.every(r=>r.status===200));
  assert.equal((await s.call('/health')).json.demoBuilds,builds,'no new build for 100 requests while the score is the same');
  assert.ok(all.filter((r,i)=>i%2).every(r=>JSON.stringify(r.json.match.mo)===JSON.stringify(m.mo)),'everyone sees the same demo prices');
  const r=m.mo.run[0];
  const bet=await s.call('/api/bet',ravi,{mid:'cap-1',mk:'mo',kind:'back',runner:r.n,rate:r.b[0],stake:'100'});
  assert.equal(bet.status,200,JSON.stringify(bet.json));assert.equal(bet.json.bet.marketSource,'demo');
  const changed=await s.call('/api/bet',ravi,{mid:'cap-1',mk:'mo',kind:'back',runner:r.n,rate:r.b[0]+1,stake:'100'});assert.equal(changed.status,409);
  const line=m.markets.find(x=>x.type==='fancy').run[0];
  assert.equal((await s.call('/api/bet',ravi,{mid:'cap-1',mk:line.key,kind:'yes',line:line.yes,stake:'50'})).status,200);
  // Super Admin turns Demo odds off: no markets and no points
  const root=await s.tok('root');
  assert.equal((await s.call('/api/admin/odds-capture',root,{action:'demo',on:false})).json.demoOdds,false);
  const off=(await s.call('/api/match?id=cap-1',ravi)).json.match;
  assert.equal(off.oddsSource,'exchange');assert.deepEqual(off.markets,[]);assert.equal(off.pointsMarketEnabled,false);
 }finally{await s.stop();}
});
