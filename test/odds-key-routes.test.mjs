import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {scryptSync} from 'node:crypto';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {createOddsPlan} from '../odds-plan.mjs';

const listen=s=>new Promise(r=>s.listen(0,'127.0.0.1',()=>r(s.address().port)));
async function freePort(){const s=createServer(),p=await listen(s);await new Promise(r=>s.close(r));return p;}
const password='TestOnly123',salt='odds-key-test';
const user=(id,role,by)=>({id,name:id,role,by,salt,hash:scryptSync(password,salt,32).toString('hex'),pts:role==='user'?5000:0,won:0,lost:0,n:0,created:Date.now()-60_000});

test('free plan keeps the careful limits; a paid plan spreads its credits over the month, never faster than 10 s per competition',()=>{
 let t=Date.parse('2026-12-22T06:00:00Z');const p=createOddsPlan({now:()=>t});
 assert.equal(p.status().plan,'unknown');assert.equal(p.nextAt('k'),null);
 p.note({quotaRemaining:401,quotaUsed:99});
 assert.equal(p.paid(),false);assert.equal(p.status().plan,'free');assert.equal(p.gap(),null,'free plan uses the old daily caps');
 p.note({quotaRemaining:19000,quotaUsed:1000});
 assert.equal(p.paid(),true);
 // 10 days left in December, 16 active hours a day, 19,000 credits: one check about every 30 s
 assert.equal(Math.round(p.gap()/1000),30);
 p.take('cricket_big_bash');
 assert.equal(Math.round(p.nextAt('cricket_big_bash')-t),30_316);
 p.note({quotaRemaining:5000000,quotaUsed:0});
 assert.equal(p.perKey(),10_000,'never faster than 10 s per competition');
 assert.equal(p.status().checkEverySeconds,10);
 p.note({quotaRemaining:0,quotaUsed:20000});
 assert.equal(p.nextAt('x'),Infinity,'no credits left: no checks');
});

test('Super Admin pastes the paid key: it is checked, saved, never shown again, and live rates flow at the paid pace',async()=>{
 const d=await mkdtemp(join(tmpdir(),'sena-oddskey-')),file=join(d,'state.json'),log=join(d,'odds.log');
 await writeFile(file,JSON.stringify({secret:'test-only',users:{root:user('root','super'),adm:user('adm','admin','root'),ravi:user('ravi','user','adm')},bets:[],demoOdds:false}));
 await writeFile(log,'');
 const time=new Date(Date.now()-3600e3).toISOString().slice(0,19);
 const up=createServer((q,r)=>{r.setHeader('content-type','application/json');
  r.end(JSON.stringify(q.url.startsWith('/api/live')?{matches:[{id:'bbl-1',type:'t20',series:'Big Bash League',teams:[{name:'Sydney Sixers'},{name:'Perth Scorchers'}],started:true,ended:false,dateTimeGMT:time,status:'Sydney Sixers batting',score:[{inning:'Sydney Sixers Inning 1',r:40,w:1,o:'5.0'}]}]}:{journal:{started:true,ended:false,checkedAt:Date.now(),sc:{status:'Sydney Sixers batting',scorecard:[{inning:'Sydney Sixers Inning 1',totals:{r:40,w:1,o:'5.0'},batting:[],bowling:[]}]}}}));});
 const upPort=await listen(up),port=await freePort();
 const app=spawn(process.execPath,['--import','./test/fixtures/paid-odds-preload.mjs','server.js'],{env:{...process.env,SENA_WHATSAPP_LOGIN:'0',PORT:String(port),DATABASE_URL:'',DATA_FILE:file,FEED_URL:'http://127.0.0.1:'+upPort,
  SENA_ODDS_TAB_ENABLED:'0',SENA_ODDS_API_KEY:'',SENA_OWNER_SETUP_HASH:'',SENA_FEED_POLL_MS:'500',SENA_TEST_ODDS:JSON.stringify({home:'Sydney Sixers',away:'Perth Scorchers',time:time+'Z'}),SENA_TEST_ODDS_LOG:log,
  SENA_SPORTS_BASE:'http://127.0.0.1:1',IPTV_PLAYLISTS:'https://127.0.0.1:1/none.m3u',WATCH_GUIDE_WAIT_MS:'300'},stdio:'ignore'});
 const call=async(path,token,body)=>{const res=await fetch('http://127.0.0.1:'+port+path,{method:body?'POST':'GET',headers:{...(token?{Authorization:'Bearer '+token}:{}),'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});return {status:res.status,json:await res.json()};};
 try{
  for(let i=0;;i++){try{await call('/api/setup');break;}catch(e){if(i>200)throw e;await delay(25);}}
  const tok=async id=>(await call('/api/login',null,{id,password})).json.token;
  const [root,adm,ravi]=await Promise.all(['root','adm','ravi'].map(tok));
  assert.equal((await call('/api/admin/odds-key',root)).json.source,'none');
  assert.equal((await call('/api/admin/odds-key',adm)).status,403,'Admins cannot see or set it');
  assert.equal((await call('/api/admin/odds-key',adm,{key:'a'.repeat(32)})).status,403);
  assert.equal((await call('/api/admin/odds-key',root,{key:'short'})).status,400);
  const refused=await call('/api/admin/odds-key',root,{key:'bad'+'x'.repeat(29)});
  assert.equal(refused.status,400);assert.match(refused.json.error,/did not accept/);
  const key='paidkey'+'9'.repeat(21)+'ab12';
  // players see no rates before the key
  for(let i=0;i<3;i++)await call('/api/matches',ravi);
  assert.equal((await call('/api/match?id=bbl-1',ravi)).json.match.mo,null);
  const saved=await call('/api/admin/odds-key',root,{key});
  assert.equal(saved.status,200);assert.equal(saved.json.source,'saved');assert.equal(saved.json.ending,'ab12');
  assert.equal(saved.json.status.plan,'paid');
  assert.doesNotMatch(JSON.stringify(saved.json),new RegExp(key),'the key is never sent back');
  assert.doesNotMatch(JSON.stringify((await call('/api/admin/odds-key',root)).json),new RegExp(key));
  assert.equal(JSON.parse(await readFile(file,'utf8')).oddsApiKey,key,'kept across restarts');
  // rates flow without anyone pressing refresh
  let mo=null;for(let i=0;i<40&&!mo;i++){mo=(await call('/api/match?id=bbl-1',ravi)).json.match.mo;if(!mo)await delay(150);}
  assert.ok(mo,'live Back/Lay rates appear');assert.deepEqual(mo.run.map(r=>[r.b[0],r.l[0]]),[[1.83,1.86],[2.18,2.24]]);
  const calls=()=>readFile(log,'utf8').then(t=>t.trim().split('\n').filter(Boolean));
  const first=(await calls()).length;assert.ok(first>=1);assert.ok((await calls()).every(l=>l.endsWith(' ab12')),'every check uses the saved key');
  for(let i=0;i<10;i++)await call('/api/match?id=bbl-1',ravi);
  assert.equal((await calls()).length,first,'no second check of the same competition inside 10 s');
  await delay(10_500);
  for(let i=0;i<5;i++){await call('/api/match?id=bbl-1',ravi);await delay(100);}
  assert.equal((await calls()).length,first+1,'the next check comes once the paid pace allows');
  const removed=await call('/api/admin/odds-key',root,{remove:true});
  assert.equal(removed.json.source,'none');
  assert.equal(JSON.parse(await readFile(file,'utf8')).oddsApiKey,undefined);
 }finally{app.kill();up.close();await rm(d,{recursive:true,force:true});}
});
