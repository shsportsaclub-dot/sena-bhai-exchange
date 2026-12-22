import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {scryptSync} from 'node:crypto';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';

test('no live odds means no placement; both match controls enforce their scope at the API',async()=>{
 const d=await mkdtemp(join(tmpdir(),'sena-gate-')), file=join(d,'state.json');
 const fixture={id:'match-a',type:'t20',series:'Big Bash League',teams:[{name:'Team A'},{name:'Team B'}],started:true,ended:false,dateTimeGMT:new Date().toISOString().slice(0,19),status:'In progress'};
 const upstream=createServer((req,res)=>{
   res.setHeader('content-type','application/json');
   res.end(JSON.stringify(req.url.startsWith('/api/live')?{matches:[fixture]}:{journal:{started:true,ended:false,balls:[{id:'1.0.1',inning:1,over:0,ball:1,runs:0},{id:'1.0.2',inning:1,over:0,ball:2,runs:4,four:true}]}}));
 });
 const listen=s=>new Promise(resolve=>s.listen(0,'127.0.0.1',()=>resolve(s.address().port)));
 const up=await listen(upstream),tmp=createServer(),port=await listen(tmp);
 await new Promise(r=>tmp.close(r));
 const users={}, salt='isolated-test-salt',password='TestOnly123';
 for(const [id,role,by] of [['root','super'],['admin-a','admin'],['admin-b','admin'],['user-a','user','admin-a'],['user-b','user','admin-b']]){
  users[id]={id,name:id,role,by,salt,hash:scryptSync(password,salt,32).toString('hex'),pts:100,won:0,lost:0,n:0};
 }
 await writeFile(file,JSON.stringify({secret:'isolated-test-only',users,bets:[],demoOdds:false}));
 const app=spawn(process.execPath,['server.js'],{env:{...process.env, SENA_WHATSAPP_LOGIN: "0",PORT:String(port),DATABASE_URL:'',DATA_FILE:file,FEED_URL:'http://127.0.0.1:'+up,SENA_ODDS_TAB_ENABLED:'0',SENA_OWNER_SETUP_HASH:''},stdio:'ignore'});
 const call=async (path,token,body)=>{
  const res=await fetch('http://127.0.0.1:'+port+path,{method:body?'POST':'GET',headers:{...(token?{Authorization:'Bearer '+token}:{}),'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
  return {status:res.status,json:await res.json()};
 };
 const login=async id=>(await call('/api/login',null,{id,password})).json.token;
 const control=(t,suspend)=>call('/api/admin/match-suspension',t,{id:fixture.id,suspend});
 const detail=t=>call('/api/match?id=match-a',t);
 try{
  for(let i=0;;i++){try{if((await call('/api/matches')).json.matches.some(x=>x.id===fixture.id))break;}catch(e){if(i>=100)throw e;}if(i>=100)throw Error('Fixture not loaded');await delay(30);}
  const [root,a,b,p,q]=await Promise.all(['root','admin-a','admin-b','user-a','user-b'].map(login));assert.ok(root&&a&&b&&p&&q);
  assert.equal((await call('/api/market-odds',p)).status,403);
  assert.equal((await call('/api/market-odds',a)).status,200);
  assert.equal((await call('/api/market-odds',root)).status,200);
  assert.equal((await call('/api/market-odds?mid=match-a&refresh=1',p)).status,200);
  const initial=(await detail(p)).json.match;
  assert.deepEqual(initial.ballTimeline[0].balls,[{label:'0.1',result:'0',code:'dot'},{label:'0.2',result:'4',code:'four'}]);
  assert.deepEqual((await detail(root)).json.match.ballTimeline,initial.ballTimeline);
  assert.deepEqual((await detail(a)).json.match.ballTimeline,initial.ballTimeline);
  assert.equal(initial.pointsMarketEnabled,false);assert.deepEqual(initial.markets,[]);
  const rejected=await call('/api/bet',p,{mid:fixture.id,mk:'mo',runner:'Team A',kind:'back',rate:1.91,stake:10});
  assert.equal(rejected.status,409);assert.match(rejected.json.error,/Verified market odds unavailable/);
  assert.equal((await control(p,true)).status,403);
  assert.equal((await control(a,true)).status,200);
  assert.equal((await detail(p)).json.match.rateSuspended,true);
  const duringSuspend=await call('/api/bet',p,{mid:fixture.id,mk:'mo',runner:'Team A',kind:'back',rate:1.91,stake:10});
  assert.equal(duringSuspend.status,409);
  assert.equal(duringSuspend.json.code,'MARKET_SUSPENDED');
  assert.deepEqual((await call('/api/point-notices',p)).json.notices,[]);
  assert.equal((await detail(q)).json.match.rateSuspended,undefined);
  assert.equal((await control(root,true)).status,200);
  assert.equal((await control(b,false)).json.control.suspended,true);
  assert.equal((await detail(q)).json.match.rateSuspended,true);
  assert.equal((await control(root,false)).status,200);
  assert.equal((await detail(q)).json.match.rateSuspended,undefined);
  assert.equal((await detail(p)).json.match.rateSuspended,true);
  const show=(token,enabled)=>call('/api/admin/match-visibility',token,{id:fixture.id,show:enabled});
  assert.equal((await detail(p)).status,200,'suspended odds do not hide score');
  assert.equal((await show(p,false)).status,403);
  assert.equal((await show(a,false)).status,200);
  assert.equal((await detail(p)).status,404);
  assert.equal((await detail(q)).status,200);
  assert.equal((await detail(a)).json.match.visibilityControl.ownHidden,true);
  assert.equal((await show(root,false)).status,200);
  assert.equal((await show(a,true)).json.control.hidden,true);
  assert.equal((await detail(q)).status,404);
  assert.equal((await detail(null)).status,404);
  assert.equal((await call('/api/matches',q)).json.matches.some(m=>m.id===fixture.id),false);
  assert.equal((await call('/api/matches',root)).json.matches.some(m=>m.id===fixture.id),true);
  assert.equal((await show(root,true)).status,200);
  assert.equal((await detail(q)).status,200);
  assert.equal((await detail(p)).json.match.rateSuspended,true);
  const me=(await call('/api/me',p)).json.me;assert.equal(me.pts,100);
  assert.equal((await call('/api/mybets',p)).json.bets.length,0);
 }finally{
  if(app.exitCode===null&&app.signalCode===null){const done=new Promise(r=>app.once('exit',r));app.kill();await done;}
  await new Promise(r=>upstream.close(r));await rm(d,{recursive:true,force:true});
 }
});
