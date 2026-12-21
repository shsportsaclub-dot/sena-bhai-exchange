import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
test('noncash point budgets and account privacy are enforced by the server', async () => {
  const d = await mkdtemp(join(tmpdir(), 'sb-test-'));
  const port = 15000 + Math.floor(Math.random() * 20000);
  const start = () => spawn(process.execPath,['server.js'],{env:{...process.env, PORT:String(port), DATABASE_URL:'', DATA_FILE:join(d,'state.json'),FEED_URL:'http://127.0.0.1:1'},stdio:'ignore'});
  let app = start();
  const stop = async () => { const old=app; if(old.exitCode === null && old.signalCode === null){ const exited=new Promise(r=>old.once('exit',r));old.kill();await exited; } };
  const call=async (path, token, body, status=200)=>{
    if (body && /allocate|grant-points/.test(path) && !body.requestId) body={...body,requestId:randomUUID()};
    const res=await fetch('http://127.0.0.1:'+port+path,{method:body?'POST':'GET',headers:{...(token?{Authorization:'Bearer '+token}:{}),'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
    const j=await res.json();assert.equal(res.status,status,JSON.stringify(j));return j;
  };
  const ready=async()=>{
    for(let i=0;i<60;i++){try{await call('/health');break}catch(e){if(i===59)throw e;await delay(50)}}
  };
  try {
    await ready();
    const s=(await call('/api/setup',null,{id:'owner1',password:'OwnerPass123'})).token;
    assert.equal(Object.hasOwn(await call('/api/admin/users',s),'budget'),false);
    const create=(token,id,role)=>call('/api/admin/create',token,{id,role,password:'SecurePass123'});
    const login=async id=>(await call('/api/login',null,{id,password:'SecurePass123'})).token;
    await create(s,'admin1','admin');await create(s,'admin2','admin');const a=await login('admin1'), b=await login('admin2');
    await call('/api/admin/create',a,{id:'extraadmin',role:'admin',password:'SecurePass123'},403);
    await create(a,'player1','user');await create(b,'player2','user');const u=await login('player1');
    assert.deepEqual((await call('/api/admin/users',a)).users.map(x=>x.id),['player1']);
    const groups=(await call('/api/admin/users',s)).users;
    assert.deepEqual(groups.filter(x=>x.role==='admin').map(x=>[x.id,x.userCount]).sort(),[['admin1',1],['admin2',1]]);
    assert.equal(groups.find(x=>x.id==='player1').managerId,'admin1');
    assert.equal(groups.find(x=>x.id==='player2').managerId,'admin2');
    assert.equal(Object.hasOwn((await call('/api/me',u)).me,'managerId'),false);
    assert.equal(Object.hasOwn((await call('/api/admin/users',a)).users[0],'managerId'),false);

    const ownerAllocation={id:'admin1',amount:2_000_000,requestId:randomUUID()};
    const ownerResults=await Promise.all([call('/api/admin/allocate',s,ownerAllocation),call('/api/admin/allocate',s,ownerAllocation)]);
    assert.ok(ownerResults.every(x=>!Object.hasOwn(x,'budget')&&x.allocatedBudget===2_000_000));
    const largeAllocation=await call('/api/admin/allocate',s,{id:'admin2',amount:10_000_000_000_001});
    assert.equal(largeAllocation.allocatedBudget,10_000_000_000_001);
    await call('/api/admin/allocate',s,{id:'admin2',amount:Number.MAX_SAFE_INTEGER},400);
    await call('/api/admin/allocate',s,{id:'admin2',amount:0},400);
    await create(s,'direct-player','user');const direct=await login('direct-player');
    await call('/api/admin/grant-points',s,{id:'direct-player',amount:700});
    assert.equal((await call('/api/me',direct)).me.pts,700);
    const ownerLedger=await call('/api/ledger?id=admin1',s);
    assert.equal(ownerLedger.entries.find(x=>x.kind==='allocation').funding,'super-unlimited');
    assert.equal(Object.hasOwn((await call('/api/ledger',a)).entries[0],'funding'),false);
    await call('/api/admin/allocate',a,{id:'admin2',amount:10},403);
    await call('/api/admin/grant-points',a,{id:'player2',amount:1},404);
    await call('/api/admin/reset',a,{id:'player2'},404);
    await call('/api/admin/block',a,{id:'player2',blocked:true},404);
    await call('/api/admin/grant-points',a,{id:'player1',amount:2_000_001},400);
    const grant={id:'player1',amount:1_000_000,requestId:randomUUID()};
    await Promise.all([call('/api/admin/grant-points',a,grant),call('/api/admin/grant-points',a,grant)]);
    await call('/api/admin/grant-points',a,{...grant,amount:20},409);
    assert.equal((await call('/api/admin/users',a)).budget,1_000_000);
    assert.equal((await call('/api/me',u)).me.pts,1_000_000);
    await call('/api/admin/player-limits',a,{id:'player1',maxBet:250,matchLimit:1000},404);
    assert.equal((await call('/api/me',u)).settings,undefined);
    await call('/api/admin/users',u,null,403);
    await call('/api/ledger',null,null,401);
    await call('/api/ledger?id=player2',u,null,404);
    assert.equal((await call('/api/ledger',u)).entries[0].amount,1_000_000);
    assert.equal((await call('/api/ledger',u)).entries[0].fromAccount,null);
    assert.equal(await call('/api/ledger?id=player2',a,null,404).then(x=>x.error),'No such ledger account');
    assert.ok(!(await call('/api/ledger',a)).accounts.some(x=>x.id==='player2'));
    assert.ok(!(await call('/api/ledger',a)).accounts.some(x=>x.id==='admin2'));
    await call('/api/admin/grant-points',a,{id:'player2',amount:1},404);
    assert.deepEqual((await call('/api/leaderboard',u)).top,[]);
    await call('/api/admin/settings',s,{maxBet:1000},404);
    await delay(450);await stop();
    const file=join(d,'state.json'), data=JSON.parse(await readFile(file,'utf8'));
    assert.equal(data.pointGrants.filter(x=>x.requestId===ownerAllocation.requestId).length,1);
    data.pointReserve=0; // A depleted historical reserve must not limit new Super Admin payouts.
    data.bets=[
      {id:'one-a',uid:'player1',mid:'match-a',match:'India vs Sri Lanka',runner:'India',kind:'back',stake:12,rate:1.9,st:'win',at:Date.now()-2000},
      {id:'two-a',uid:'player2',mid:'match-a',match:'India vs Sri Lanka',runner:'Sri Lanka',kind:'lay',stake:23,rate:2.1,st:'loss',at:Date.now()-3000},
      {id:'one-b',uid:'player1',mid:'match-b',stake:34,st:'void'}
    ];
    await writeFile(file,JSON.stringify(data));
    app=start();await ready();
    await call('/api/admin/grant-points',s,{id:'direct-player',amount:300});
    assert.equal((await call('/api/me',direct)).me.pts,1000);
    await call('/api/admin/reset-points',s,{id:'direct-player',expected:1000,requestId:randomUUID()});
    assert.equal((await call('/api/me',direct)).me.pts,0);
    assert.deepEqual((await call('/api/admin/bets?mid=match-a',a)).bets.map(x=>[x.uid,x.stake]),[['player1',12]]);
    assert.deepEqual((await call('/api/admin/bets?mid=match-a',b)).bets.map(x=>x.uid),['player2']);
    const page=await call('/api/admin/bets?mid=match-a&limit=1',s);
    assert.equal(page.bets[0].uid,'player1');
    assert.deepEqual((await call('/api/admin/bets?mid=match-a&before='+page.nextBefore,s)).bets.map(x=>x.uid),['player2']);
    await call('/api/admin/bets?mid=match-a&before=two-a',a,null,400);
    await call('/api/admin/bets?mid=match-a&uid=player2',a,null,404);
    await call('/api/admin/bets?mid=match-a',u,null,403);
    await call('/api/admin/bets?mid=match-a',null,null,403);
    await call('/api/admin/bets',a,null,403);
    const ownerTotals=await call('/api/admin/users',s), adminTotals=await call('/api/admin/users',a);
    assert.deepEqual(ownerTotals.placementTotals,{count:3,points:69});
    assert.deepEqual(adminTotals.placementTotals,{count:2,points:46});
    assert.deepEqual(ownerTotals.users.find(x=>x.id==='player2').placementTotals,{count:1,points:23});
    assert.deepEqual(adminTotals.users.find(x=>x.id==='player1').placementTotals,{count:2,points:46});
    const ownHistory=await call('/api/admin/bets?uid=player1&limit=1',a);
    assert.equal(ownHistory.bets[0].uid,'player1');
    const ownerHistory=await call('/api/admin/bets?uid=player1&limit=1',s);
    assert.deepEqual(ownerHistory,ownHistory);
    const olderOwn=await call('/api/admin/bets?uid=player1&before='+ownHistory.nextBefore,a);
    assert.deepEqual(olderOwn.bets.map(({uid,match,runner,kind,stake})=>[uid,match,runner,kind,stake]),[['player1','India vs Sri Lanka','India','back',12]]);
    await call('/api/admin/bets?uid=player2',a,null,404);
    await call('/api/admin/bets?uid=direct-player',a,null,404);
    await call('/api/admin/bets?uid=player1&before=two-a',a,null,400);
    await call('/api/admin/bets?uid=player1',u,null,403);
    assert.equal(Object.hasOwn(await call('/api/admin/users',s),'budget'),false);
    assert.equal((await call('/api/admin/users',a)).budget,1_000_000);
    assert.equal((await call('/api/me',u)).me.pts,1_000_000);
    assert.equal((await call('/api/me',u)).settings,undefined);
    const reset={id:'player1',expected:1_000_000,requestId:randomUUID()};
    await call('/api/admin/reset-points',b,reset,404);
    await call('/api/admin/reset-points',a,{...reset,expected:1},409);
    const partial={...reset,amount:100_000,requestId:randomUUID()};
    await call('/api/admin/reset-points',a,partial);
    assert.equal((await call('/api/me',u)).me.pts,900_000);
    assert.equal((await call('/api/admin/users',a)).budget,1_100_000);
    await call('/api/admin/reset-points',a,{...reset,expected:900_000});
    await call('/api/admin/reset-points',a,{...reset,expected:900_000});
    assert.equal((await call('/api/me',u)).me.pts,0);
    assert.equal((await call('/api/admin/users',a)).budget,2_000_000);
    assert.equal((await call('/api/ledger',u)).entries[0].kind,'return');
    await call('/api/admin/reset-points',s,{id:'admin1',expected:2_000_000,requestId:randomUUID()});
    assert.equal((await call('/api/admin/users',a)).budget,0);
    assert.equal(Object.hasOwn(await call('/api/admin/users',s),'budget'),false);
    await stop();
    const archive=JSON.parse(await readFile(file,'utf8'));
    const now=Date.now()-1000;
    archive.bets.push(
      {id:'deadline-final',uid:'player1',mid:'expired',at:now-365*86400000,st:'won',pl:80,stake:20},
      {id:'deadline-open',uid:'player1',mid:'pending',at:now-365*86400000,st:null,stake:20}
    );
    const oldBalance=archive.users.player1.pts;
    for(let i=0;i<305;i++) archive.bets.push({id:'history-'+i,uid:'player1',mid:'old-match',match:'India vs Sri Lanka',runner:'India',kind:'back',type:'match',rate:1.8,stake:20,risk:20,at:now-i,st:i%2?'win':null});
    await writeFile(file,JSON.stringify(archive));
    app=start();await ready();
    assert.equal((await call('/api/mybets',u)).bets.length,300);
    const ids=[]; let next;
    do {
      const page=await call('/api/mybets?limit=50&filter=all'+(next?'&before='+next:''),u);
      ids.push(...page.bets.map(b=>b.id));next=page.nextBefore;
    } while(next);
    assert.equal(ids.length,308);
    assert.equal(new Set(ids).size,308);
    assert.ok(!ids.includes('deadline-final')&&ids.includes('deadline-open'));
    const persisted=JSON.parse(await readFile(file,'utf8'));
    assert.ok(!persisted.bets.some(b=>b.id==='deadline-final'));
    assert.equal(persisted.users.player1.pts,oldBalance);
    const recent=await call('/api/mybets?from=&to=&mid=old-match',u);
    assert.equal(recent.bets.length,100);
    assert.ok(recent.bets.every(row=>row.mid==='old-match'));
    assert.ok(recent.matches.every(m=>m.id!=='expired'));
    assert.ok(ids.includes('history-0')&&ids.includes('history-304')&&!ids.includes('two-a'));
    const open=await call('/api/mybets?limit=50&filter=open',u);
    assert.ok(open.bets.length===50&&open.bets.every(b=>!b.st));
    const settled=await call('/api/mybets?limit=50&filter=settled',u);
    assert.ok(settled.bets.length===50&&settled.bets.every(b=>b.st));
    await call('/api/mybets?limit=50&before=two-a',u,null,400);
    await call('/api/mybets?limit=50&filter=settled&before=history-0',u,null,400);
    await call('/api/admin/delete-account',b,{id:'player1',confirmation:'player1'},404);
    await call('/api/admin/delete-account',a,{id:'player1',confirmation:'wrong'},400);
    await call('/api/admin/delete-account',a,{id:'player1',confirmation:'player1'},409);
    await call('/api/admin/delete-account',s,{id:'admin1',confirmation:'admin1'},409);
    await call('/api/admin/delete-account',s,{id:'owner1',confirmation:'owner1'},404);
    await create(a,'unused-user','user');
    const unused=await login('unused-user');
    assert.equal((await call('/api/admin/delete-account',a,{id:'unused-user',confirmation:'unused-user'})).deleted,true);
    assert.equal((await call('/api/admin/delete-account',a,{id:'unused-user',confirmation:'unused-user'})).deleted,true);
    await call('/api/me',unused,null,401);
    await call('/api/login',null,{id:'unused-user',password:'SecurePass123'},401);
    await call('/api/admin/block',a,{id:'unused-user',blocked:false},404);
    assert.ok(!(await call('/api/admin/users',a)).users.some(u=>u.id==='unused-user'));
    await stop();
    const removed=JSON.parse(await readFile(file,'utf8')).users['unused-user'];
    assert.ok(removed.deletedAt&&removed.blocked);
    assert.equal(Object.hasOwn(removed,'hash'),false);


  } finally {
    await stop();await rm(d,{recursive:true,force:true});
  }
});
