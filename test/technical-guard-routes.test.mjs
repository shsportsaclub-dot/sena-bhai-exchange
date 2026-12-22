import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {scryptSync} from 'node:crypto';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';

const listen=s=>new Promise(resolve=>s.listen(0,'127.0.0.1',()=>resolve(s.address().port)));
async function freePort(){const s=createServer(),p=await listen(s);await new Promise(r=>s.close(r));return p;}
const password='TestOnly123', salt='isolated-test-salt';
function people(){
  const users={};
  for(const [id,role,by,pts] of [['root','super'],['admin-a','admin'],['admin-b','admin'],['user-a','user','admin-a',900],['user-b','user','admin-b',500]])
    users[id]={id,name:id,role,by,salt,hash:scryptSync(password,salt,32).toString('hex'),pts:pts??0,won:0,lost:0,n:0,created:Date.now()-60_000};
  return users;
}
async function start({upstream,bets,env={}}){
  const d=await mkdtemp(join(tmpdir(),'sena-guard-')), file=join(d,'state.json');
  await writeFile(file,JSON.stringify({secret:'isolated-test-only',users:people(),bets}));
  const up=await listen(upstream), port=await freePort();
  const app=spawn(process.execPath,['server.js'],{env:{...process.env, SENA_WHATSAPP_LOGIN: "0",PORT:String(port),DATABASE_URL:'',DATA_FILE:file,FEED_URL:'http://127.0.0.1:'+up,
    SENA_ODDS_TAB_ENABLED:'0',SENA_OWNER_SETUP_HASH:'',SENA_FEED_POLL_MS:'500',SENA_FEED_STALE_MS:'2000',...env},stdio:'ignore'});
  const call=async(path,token,body)=>{
    const res=await fetch('http://127.0.0.1:'+port+path,{method:body?'POST':'GET',headers:{...(token?{Authorization:'Bearer '+token}:{}),'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
    return {status:res.status,json:await res.json()};
  };
  for(let i=0;;i++){try{await call('/api/setup');break;}catch(e){if(i>200)throw e;await delay(25);}}
  const login=async id=>(await call('/api/login',null,{id,password})).json.token;
  const stop=async()=>{app.kill();upstream.close();await rm(d,{recursive:true,force:true});};
  return {call,login,file,stop};
}
const fixture=(score)=>({id:'match-g',type:'t20',series:'Big Bash League',teams:[{name:'Team A'},{name:'Team B'}],started:true,ended:false,
  dateTimeGMT:new Date().toISOString().slice(0,19),status:'Team A batting',score:[{inning:'Team A Inning 1',r:score.r,w:score.w,o:score.o}]});
const journal=s=>({journal:{started:true,ended:false,sc:{status:'Team A batting',scorecard:[{inning:'Team A Inning 1',totals:{r:s.r,w:s.w,o:s.o},batting:[],bowling:[]}]}}});
const bet=(id,uid,at,kind,stake,risk)=>({id,uid,mid:'match-g',match:'Team A v Team B',type:'odds',mk:'mo',mkName:'Match Odds',kind,runner:'Team A',rate:kind==='lay'?2.5:1.8,stake,risk,at,st:null,pl:0,sport:'Cricket'});
async function until(fn,ms=12_000){const end=Date.now()+ms;for(;;){const v=await fn();if(v)return v;if(Date.now()>end)throw Error('Timed out');await delay(100);}}

test('stale live feed: market suspends, open placements made since the last good update are voided and refunded, players are notified, admins see the record',async()=>{
  const born=Date.now();
  let alive=true;
  const upstream=createServer((req,res)=>{
    if(!alive){res.statusCode=503;return res.end('{}');}
    res.setHeader('content-type','application/json');
    res.end(JSON.stringify(req.url.startsWith('/api/live')?{matches:[fixture({r:80,w:2,o:'10.0'})]}:journal({r:80,w:2,o:'10.0'})));
  });
  // Placements: one before the feed stops (kept), one back and one lay after (voided).
  const app=await start({upstream,bets:[bet('kept','user-a',born-30_000,'back',100,100),bet('a-back','user-a',born+2500,'back',100,100),bet('b-lay','user-b',born+2600,'lay',200,300)]});
  try{
    const [root,a,b,ua,ub]=await Promise.all(['root','admin-a','admin-b','user-a','user-b'].map(app.login));
    await until(async()=>(await app.call('/api/matches',ua)).json.matches?.some(m=>m.id==='match-g'));
    const open=(await app.call('/api/match?id=match-g',ua)).json.match;
    assert.equal(open.marketState.status,'OPEN');
    await delay(Math.max(0,born+1200-Date.now()));
    alive=false;                                   // the score feed stops answering
    const held=await until(async()=>{const j=(await app.call('/api/match?id=match-g',ua)).json;return j.match.marketState.reason==='TECHNICAL'&&j;});
    assert.equal(held.match.marketState.status,'SUSPENDED');
    assert.equal(held.match.susp,true);
    assert.match(held.technicalAlerts[0].message,/live score feed interrupted/);
    assert.equal((await app.call('/api/technical-alerts',ub)).json.alerts[0].matchId,'match-g');
    assert.equal((await app.call('/api/technical-alerts',root)).json.alerts.length,1);
    const tryBet=await app.call('/api/bet',ua,{mid:'match-g',mk:'mo',runner:'Team A',kind:'back',rate:1.8,stake:10});
    assert.equal(tryBet.status,409);assert.equal(tryBet.json.code,'MARKET_SUSPENDED');assert.equal(tryBet.json.reason,'TECHNICAL');
    assert.match(tryBet.json.error,/Technical issue/);
    await until(async()=>(await app.call('/api/me',ub)).json.me?.pts===800);
    assert.equal((await app.call('/api/me',ua)).json.me.pts,1000,'back stake returned');
    assert.equal((await app.call('/api/me',ub)).json.me.pts,800,'lay liability 300 returned');
    const notices=(await app.call('/api/point-notices',ub)).json.notices;
    assert.deepEqual(notices.map(n=>[n.kind,n.amount,n.balanceAfter,n.cause]),[['technical-void',300,800,'STALE_FEED']]);
    const mine=(await app.call('/api/mybets?filter=settled',ua)).json.bets;
    assert.deepEqual(mine.map(x=>[x.id,x.st,x.voidReason]),[['a-back','void','TECHNICAL']]);
    assert.equal((await app.call('/api/mybets?filter=open',ua)).json.bets[0].id,'kept');
    const rootRecord=(await app.call('/api/admin/technical-incidents?mid=match-g',root)).json.incidents;
    assert.equal(rootRecord.length,1);assert.equal(rootRecord[0].kind,'STALE_FEED');assert.equal(rootRecord[0].points,400);
    const adminRecord=(await app.call('/api/admin/technical-incidents?mid=match-g',a)).json.incidents;
    assert.deepEqual(adminRecord[0].voided.map(v=>[v.uid,v.risk]),[['user-a',100]]);
    assert.deepEqual((await app.call('/api/admin/technical-incidents',b)).json.incidents[0].voided.map(v=>v.uid),['user-b']);
    assert.equal((await app.call('/api/admin/technical-incidents',ua)).status,403);
    const review=(await app.call('/api/match?id=match-g',a)).json;
    assert.equal(review.technicalIncidents[0].voided.length,1);
    assert.equal(review.placementSummary.count,1,'voided placements leave the match totals');
    const ledger=(await app.call('/api/ledger',ub)).json;
    assert.deepEqual(ledger.entries.filter(e=>e.kind==='settled').map(e=>[e.status,e.credit,e.balanceAfter]),[['void',300,800]],'ledger shows the refund as a void settlement');
    const saved=JSON.parse(await readFile(app.file,'utf8'));
    assert.equal(saved.bets.find(x=>x.id==='b-lay').st,'void');assert.equal(saved.users['user-b'].pts,800);
    assert.equal(saved.technicalIncidents.length,1);
    // Feed back: market reopens after the settling time; no second refund.
    alive=true;
    const back=await until(async()=>(await app.call('/api/technical-alerts',ua)).json.alerts.find(x=>!x.active),30_000);
    assert.match(back.message,/resolved/);
    assert.equal((await app.call('/api/match?id=match-g',ua)).json.match.marketState.status,'OPEN');
    assert.equal((await app.call('/api/me',ub)).json.me.pts,800);
  }finally{await app.stop();}
});

test('every ball suspends Match Odds briefly; a score that goes backwards voids placements made on the wrong score',async()=>{
  const born=Date.now();
  const score=()=>{const t=Date.now()-born;return t<1500?{r:50,w:2,o:'6.0'}:t<9000?{r:54,w:2,o:'6.1'}:{r:50,w:2,o:'6.0'};};
  const upstream=createServer((req,res)=>{
    res.setHeader('content-type','application/json');
    res.end(JSON.stringify(req.url.startsWith('/api/live')?{matches:[fixture({r:50,w:2,o:'6.0'})]}:journal(score())));
  });
  const app=await start({upstream,bets:[bet('before','user-a',born+500,'back',100,100),bet('wrong','user-a',born+3500,'lay',100,150)],env:{SENA_FEED_STALE_MS:'60000'}});
  try{
    const ua=await app.login('user-a'), root=await app.login('root');
    await until(async()=>(await app.call('/api/matches',ua)).json.matches?.some(m=>m.id==='match-g'));
    const ball=await until(async()=>{const m=(await app.call('/api/match?id=match-g',ua)).json.match;return m.sc[0].r===54&&m;});
    assert.equal(ball.marketState.status,'SUSPENDED');assert.equal(ball.marketState.reason,'BALL_RUNNING');assert.equal(ball.marketState.label,'Ball running');
    const r=await app.call('/api/bet',ua,{mid:'match-g',mk:'mo',runner:'Team A',kind:'back',rate:1.8,stake:10});
    assert.equal(r.json.code,'MARKET_SUSPENDED');assert.equal(r.json.reason,'BALL_RUNNING');
    await until(async()=>(await app.call('/api/match?id=match-g',ua)).json.match.marketState.status==='OPEN',10_000);
    const corrected=await until(async()=>{const j=(await app.call('/api/match?id=match-g',ua)).json;return j.match.marketState.reason==='TECHNICAL'&&j;},12_000);
    assert.match(corrected.technicalAlerts[0].message,/score was corrected/);
    await until(async()=>(await app.call('/api/me',ua)).json.me?.pts===1050);
    const incident=(await app.call('/api/admin/technical-incidents',root)).json.incidents[0];
    assert.equal(incident.kind,'SCORE_ROLLBACK');
    assert.deepEqual(incident.rollback.from,{r:54,w:2,b:37});assert.deepEqual(incident.rollback.to,{r:50,w:2,b:36});
    assert.deepEqual(incident.voided.map(v=>[v.bet,v.risk]),[['wrong',150]]);
    const open=(await app.call('/api/mybets?filter=open',ua)).json.bets;
    assert.deepEqual(open.map(x=>x.id),['before'],'placement before the wrong score stays open');
  }finally{await app.stop();}
});
