import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {scryptSync} from 'node:crypto';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {sportbexToEvents,sportbexBase,createSportbexFeed} from '../sportbex-feed.mjs';
import {indexExchange} from '../exchange-odds.mjs';

test('Sportbex answers become exchange Back/Lay prices: best back is the highest, best lay the lowest',()=>{
 const events=new Map([['36458561',{id:'36458561',name:'India v Sri Lanka',openDate:'2026-12-22T13:30:00.000Z'}]]);
 const markets=[{marketId:'1.267133267',eventId:'36458561',marketName:'Match Odds',runners:[{selectionId:414464,runnerName:'India'},{selectionId:7337,runnerName:'Sri Lanka'}]}];
 const books=[{marketId:'1.267133267',status:'OPEN',runners:[
  {selectionId:414464,status:'ACTIVE',ex:{availableToBack:[{price:1.27},{price:1.26}],availableToLay:[{price:1.28},{price:1.29}]}},
  {selectionId:7337,status:'ACTIVE',ex:{availableToBack:[{price:4.6},{price:4.5}],availableToLay:[{price:4.7},{price:4.8}]}}]}];
 const at=Date.parse('2026-12-22T06:45:43Z');
 const out=sportbexToEvents(events,markets,books,{at,sportKey:'sportbex_cricket'});
 assert.equal(out.length,1);
 const idx=indexExchange(out,'betfair_ex_uk','sportbex_cricket');
 const e=[...idx.values()][0];
 assert.deepEqual([...e.prices[0]],[['india',1.27],['sri lanka',4.6]]);
 assert.deepEqual([...e.prices[1]],[['india',1.28],['sri lanka',4.7]]);
 // suspended market or a runner with no price: no rate at all
 assert.equal(sportbexToEvents(events,markets,[{...books[0],status:'SUSPENDED'}]).length,0);
 assert.equal(sportbexToEvents(events,markets,[{...books[0],runners:[books[0].runners[0],{...books[0].runners[1],ex:{availableToBack:[],availableToLay:[{price:4.7}]}}]}]).length,0);
 // three runners (football): The Draw becomes Draw
 const fm=[{...markets[0],runners:[...markets[0].runners,{selectionId:58805,runnerName:'The Draw'}]}];
 const fb=[{...books[0],runners:[...books[0].runners,{selectionId:58805,status:'ACTIVE',ex:{availableToBack:[{price:3.1}],availableToLay:[{price:3.2}]}}]}];
 assert.deepEqual(sportbexToEvents(events,fm,fb)[0].bookmakers[0].markets[0].outcomes.map(o=>o.name),['India','Sri Lanka','Draw']);
 assert.equal(sportbexBase('https://trial-api.sportbex.com/api/betfair/'),'https://trial-api.sportbex.com');
 assert.equal(sportbexBase('ftp://x'),null);assert.equal(sportbexBase('https://a.b/?key=1'),null);
});

test('Sportbex reader asks for the market list once, then only for prices; 10 markets per price call',async()=>{
 const calls=[];const now=Date.parse('2026-12-22T06:00:00Z');
 const evs=Array.from({length:12},(_,i)=>({event:{id:String(100+i),name:'A'+i+' v B'+i,openDate:'2026-12-22T09:00:00.000Z'}}));
 const fetchImpl=async(u,o={})=>{const p=new URL(u).pathname;calls.push(p);
  const j=p.endsWith('competition-list/4')?[{competition:{id:'1'}}]:p.endsWith('event-list/4/1')?evs:p.includes('market-all-list/')?[{marketId:'1.'+p.split('/').pop(),marketName:'Match Odds',runners:[{selectionId:1,runnerName:'x'},{selectionId:2,runnerName:'y'}]}]:{status:true,data:[]};
  return new Response(JSON.stringify(j),{status:200});};
 const f=createSportbexFeed({base:'https://trial-api.sportbex.com',key:'k',fetchImpl,now:()=>now});
 assert.equal((await f.respond()).status,200);
 assert.equal(calls.filter(c=>c.includes('market-all-list')).length,12);
 assert.equal(calls.filter(c=>c.includes('listMarketBook')).length,2,'12 markets: two price calls');
 calls.length=0;await f.respond();
 assert.deepEqual(calls,['/api/betfair/listMarketBook','/api/betfair/listMarketBook'],'inside 5 minutes only prices are asked again');
});

const listen=s=>new Promise(r=>s.listen(0,'127.0.0.1',()=>r(s.address().port)));
async function freePort(){const s=createServer(),p=await listen(s);await new Promise(r=>s.close(r));return p;}
const password='TestOnly123',salt='sportbex-test';
const user=(id,role,by)=>({id,name:id,role,by,salt,hash:scryptSync(password,salt,32).toString('hex'),pts:role==='user'?5000:0,won:0,lost:0,n:0,created:Date.now()-60_000});

test('Super Admin connects Sportbex: key checked, kept secret, and a domestic match The Odds API never listed gets live Back/Lay',async()=>{
 const d=await mkdtemp(join(tmpdir(),'sena-sportbex-')),file=join(d,'state.json'),log=join(d,'sb.log');
 await writeFile(file,JSON.stringify({secret:'test-only',users:{root:user('root','super'),adm:user('adm','admin','root'),ravi:user('ravi','user','adm')},bets:[],demoOdds:false}));
 await writeFile(log,'');
 const time=new Date(Date.now()-3600e3).toISOString().slice(0,19);
 const up=createServer((q,r)=>{r.setHeader('content-type','application/json');
  r.end(JSON.stringify(q.url.startsWith('/api/live')?{matches:[{id:'vh-1',type:'odi',series:'Vijay Hazare Trophy 2026',teams:[{name:'Karnataka'},{name:'Tamil Nadu'}],started:true,ended:false,dateTimeGMT:time,status:'Karnataka batting',score:[{inning:'Karnataka Inning 1',r:40,w:1,o:'8.0'}]}]}:{journal:{started:true,ended:false,checkedAt:Date.now(),sc:{status:'Karnataka batting',scorecard:[{inning:'Karnataka Inning 1',totals:{r:40,w:1,o:'8.0'},batting:[],bowling:[]}]}}}));});
 const upPort=await listen(up),port=await freePort();
 const app=spawn(process.execPath,['--import','./test/fixtures/sportbex-preload.mjs','server.js'],{env:{...process.env,SENA_WHATSAPP_LOGIN:'0',PORT:String(port),DATABASE_URL:'',DATA_FILE:file,FEED_URL:'http://127.0.0.1:'+upPort,
  SENA_ODDS_TAB_ENABLED:'0',SENA_ODDS_API_KEY:'',SENA_OWNER_SETUP_HASH:'',SENA_FEED_POLL_MS:'500',ODDS_CAPTURE_INTERVAL_MS:'10000',SENA_TEST_SPORTBEX:JSON.stringify({home:'Karnataka',away:'Tamil Nadu',time:new Date(Date.parse(time+'Z')+7*60e3).toISOString()}),SENA_TEST_SPORTBEX_LOG:log,
  SENA_SPORTS_BASE:'http://127.0.0.1:1',IPTV_PLAYLISTS:'https://127.0.0.1:1/none.m3u',WATCH_GUIDE_WAIT_MS:'300'},stdio:'ignore'});
 const call=async(path,token,body)=>{const res=await fetch('http://127.0.0.1:'+port+path,{method:body?'POST':'GET',headers:{...(token?{Authorization:'Bearer '+token}:{}),'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});return {status:res.status,json:await res.json()};};
 try{
  for(let i=0;i<400;i++){try{await call('/api/setup');break;}catch(e){if(i>=399)throw e;await delay(25);}}
  const tok=async id=>(await call('/api/login',null,{id,password})).json.token;
  const [root,adm,ravi]=await Promise.all(['root','adm','ravi'].map(tok));
  assert.equal((await call('/api/admin/sportbex',root)).json.on,false);
  assert.equal((await call('/api/admin/sportbex',adm)).status,403,'Admins cannot see or set it');
  assert.equal((await call('/api/admin/sportbex',root,{key:''})).status,400,'the trial needs a key');
  const refused=await call('/api/admin/sportbex',root,{key:'bad'+'x'.repeat(37)});
  assert.equal(refused.status,400);assert.match(refused.json.error,/did not accept/);
  for(let i=0;i<3;i++)await call('/api/matches',ravi);
  assert.equal((await call('/api/match?id=vh-1',ravi)).json.match.mo,null,'no rate before Sportbex is connected');
  const key='sbtrial'+'7'.repeat(29)+'cd34';
  const saved=await call('/api/admin/sportbex',root,{key,base:'https://trial-api.sportbex.com'});
  assert.equal(saved.status,200);assert.equal(saved.json.on,true);assert.equal(saved.json.ending,'cd34');assert.equal(saved.json.competitions,1);
  assert.doesNotMatch(JSON.stringify(saved.json),new RegExp(key),'the key is never sent back');
  assert.equal(JSON.parse(await readFile(file,'utf8')).sportbex.key,key,'kept across restarts');
  let mo=null;for(let i=0;i<40&&!mo;i++){mo=(await call('/api/match?id=vh-1',ravi)).json.match.mo;if(!mo)await delay(150);}
  assert.ok(mo,'live Back/Lay rates appear for a Vijay Hazare match');
  assert.deepEqual(mo.run.map(r=>[r.n,r.b[0],r.l[0]]),[['Karnataka',1.27,1.28],['Tamil Nadu',4.6,4.7]]);
  const books=async()=>(await readFile(log,'utf8')).split('\n').filter(l=>l.startsWith('/api/betfair/listMarketBook'));
  assert.ok((await books()).every(l=>l.endsWith(' cd34')),'every call uses the saved key');
  const first=(await books()).length;
  for(let i=0;i<8;i++)await call('/api/match?id=vh-1',ravi);
  assert.equal((await books()).length,first,'no second price call inside 10 s');
  await delay(10_500);
  for(let i=0;i<5;i++){await call('/api/match?id=vh-1',ravi);await delay(100);}
  assert.equal((await books()).length,first+1,'the next price call comes 10 s later');
  // paid plan: Sportbex lets our server in by its address, so no key is needed
  const paid=await call('/api/admin/sportbex',root,{base:'https://sportbex-paid.test'});
  assert.equal(paid.status,200);assert.equal(paid.json.ending,'');
  assert.equal((await call('/api/admin/sportbex',root,{remove:true})).json.on,false);
  assert.equal(JSON.parse(await readFile(file,'utf8')).sportbex,undefined);
 }finally{app.kill();up.close();await rm(d,{recursive:true,force:true});}
});
