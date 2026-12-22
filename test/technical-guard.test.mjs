import test from 'node:test';
import assert from 'node:assert/strict';
import {runTechnicalGuard,technicalAlerts,technicalVoidNotice,incidentsFor,STALE_MS,RECOVER_MS,ROLLBACK_SUSPEND_MS} from '../technical-guard.mjs';
import {marketState} from '../market-state.mjs';
import {createPointNotices} from '../point-notices.mjs';
import {createPlacementFence} from '../placement-suspension.mjs';

const T0=10_000_000;
function setup(){
  const m={id:'m1',live:true,started:true,ended:false,fmt:'t20',inn:0,teams:[{n:'India'},{n:'Sri Lanka'}],sc:[{r:80,w:2,b:60},{r:0,w:0,b:0}],seenAt:T0,detailAt:T0};
  const db={users:{
    alice:{id:'alice',role:'user',by:'adm1',pts:900,won:0,lost:0},
    bob:{id:'bob',role:'user',by:'adm2',pts:500,won:0,lost:0},
    adm1:{id:'adm1',role:'admin'},adm2:{id:'adm2',role:'admin'},root:{id:'root',role:'super'}
  },bets:[
    {id:'old',uid:'alice',mid:'m1',match:'India v Sri Lanka',kind:'back',runner:'India',rate:1.8,stake:100,risk:100,at:T0-5000,st:null,pl:0},
    {id:'back1',uid:'alice',mid:'m1',match:'India v Sri Lanka',kind:'back',runner:'India',rate:1.8,stake:100,risk:100,at:T0+10_000,st:null,pl:0},
    {id:'lay1',uid:'bob',mid:'m1',match:'India v Sri Lanka',kind:'lay',runner:'India',rate:2.5,stake:200,risk:300,at:T0+20_000,st:null,pl:0},
    {id:'done',uid:'bob',mid:'m1',kind:'back',stake:50,risk:50,at:T0+20_000,st:'won',pl:40},
    {id:'other',uid:'bob',mid:'m2',kind:'back',stake:50,risk:50,at:T0+20_000,st:null,pl:0}
  ]};
  return {m,db,matches:new Map([['m1',m]])};
}

test('a stale feed suspends the market and voids placements made since the last good update, refunding exactly the locked points',()=>{
  const {m,db,matches}=setup();
  assert.equal(runTechnicalGuard({db,matches,now:T0+STALE_MS}).changed,false,'not stale yet');
  const at=T0+STALE_MS+1;
  const r=runTechnicalGuard({db,matches,now:at});
  assert.equal(r.incidents.length,1);
  const bet=id=>db.bets.find(b=>b.id===id);
  assert.equal(bet('old').st,null,'placed before the last good update: kept');
  assert.equal(bet('other').st,null,'other match: kept');
  assert.equal(bet('done').st,'won','settled: untouched');
  for(const id of ['back1','lay1']){assert.equal(bet(id).st,'void');assert.equal(bet(id).pl,0);assert.equal(bet(id).voidReason,'TECHNICAL');assert.equal(bet(id).voidCause,'STALE_FEED');}
  assert.equal(db.users.alice.pts,1000,'back stake returned');
  assert.equal(db.users.bob.pts,800,'lay liability returned, not just the stake');
  assert.equal(db.users.alice.won+db.users.alice.lost+db.users.bob.won+db.users.bob.lost,0,'a void is neither a win nor a loss');
  assert.deepEqual(r.notices.map(n=>[n.noticeFor,n.amount,n.balanceAfter,n.kind]),[['alice',100,1000,'technical-void'],['bob',300,800,'technical-void']]);
  assert.equal(marketState(m,null,at).reason,'TECHNICAL');
  const [incident]=db.technicalIncidents;
  assert.equal(incident.kind,'STALE_FEED');assert.equal(incident.points,400);assert.equal(incident.windowStart,T0);
  // A second pass in the same episode does not void again.
  assert.equal(runTechnicalGuard({db,matches,now:at+5000}).changed,false);
  assert.equal(db.users.bob.pts,800);
  assert.ok(technicalAlerts(matches,at)[0].message.includes('live score feed interrupted'));
  // Feed back: market held for a short settling time, then open.
  m.seenAt=at+10_000;
  runTechnicalGuard({db,matches,now:at+10_000});
  assert.equal(marketState(m,null,at+10_000).reason,'TECHNICAL');
  assert.equal(marketState(m,null,at+10_000+RECOVER_MS+1).status,'OPEN');
  assert.match(technicalAlerts(matches,at+10_000+RECOVER_MS+1)[0].message,/resolved/);
  assert.equal(technicalAlerts(matches,at+10_000+RECOVER_MS+120_000).length,0);
});

test('a score rollback voids placements from when the wrong score first showed and suspends for 30 seconds',()=>{
  const {m,db,matches}=setup();
  const at=T0+25_000;
  m.pendingRollback={source:'journal',at,since:T0+15_000,inning:0,from:{r:86,w:2,b:61},to:{r:80,w:2,b:61}};
  const fence=createPlacementFence(), ticket=fence.start('m1',{by:'adm1'});
  const r=runTechnicalGuard({db,matches,fence,now:at});
  assert.equal(ticket.invalid,true,'in-flight placements are fenced');
  const voided=db.bets.filter(b=>b.st==='void').map(b=>b.id);
  assert.deepEqual(voided,['lay1'],'window begins when the wrong score first showed; earlier placement kept');
  assert.equal(db.users.bob.pts,800);assert.equal(db.users.alice.pts,900);
  assert.equal(r.incidents[0].rollback.from.r,86);
  assert.equal(m.pendingRollback,undefined);
  assert.equal(marketState(m,null,at+ROLLBACK_SUSPEND_MS-1).reason,'TECHNICAL');
  assert.equal(marketState(m,null,at+ROLLBACK_SUSPEND_MS+1).status,'OPEN');
  assert.match(technicalAlerts(matches,at)[0].message,/score was corrected/);
});

test('finished, demo and unstarted matches are never auto-voided',()=>{
  for(const extra of [{ended:true},{demo:true},{started:false},{marketFinal:'India won by 5 runs'}]){
    const {m,db,matches}=setup();Object.assign(m,extra);
    assert.equal(runTechnicalGuard({db,matches,now:T0+STALE_MS*3}).changed,false,JSON.stringify(extra));
    assert.equal(db.bets.filter(b=>b.st==='void').length,0);
  }
});

test('void notices rebuild from storage and reach the right player; admins see only their own players in the record',()=>{
  const {db,matches}=setup();
  runTechnicalGuard({db,matches,now:T0+STALE_MS+1});
  const inbox=createPointNotices();
  inbox.rebuild(db.bets.map(technicalVoidNotice).filter(Boolean));
  assert.deepEqual(inbox.read('bob').map(n=>[n.kind,n.amount,n.balanceAfter,n.cause]),[['technical-void',300,800,'STALE_FEED']]);
  const own=(me,u)=>!!u&&u.role==='user'&&(me.role==='super'||u.by===me.id);
  assert.deepEqual(incidentsFor(db,db.users.adm1,'m1',own)[0].voided.map(v=>v.uid),['alice']);
  assert.equal(incidentsFor(db,db.users.adm1,'m1',own)[0].points,100);
  assert.equal(incidentsFor(db,db.users.root,'m1',own)[0].points,400);
  assert.deepEqual(incidentsFor(db,db.users.alice,'m1',own),[]);
});

test('a match that drops out of a working live list is not a feed fault: no suspension, no voids, no notice bar',()=>{
  const {m,db,matches}=setup();
  const now=T0+STALE_MS*2;
  const r=runTechnicalGuard({db,matches,now,listOkAt:now-5000});
  assert.equal(r.changed,false);
  assert.equal(db.bets.filter(b=>b.st==='void').length,0);
  assert.equal(technicalAlerts(matches,now).length,0);
  assert.equal(marketState(m,null,now).status,'OPEN');
  // The whole list failing is still a fault.
  assert.equal(runTechnicalGuard({db,matches,now,listOkAt:T0}).changed,true);
});
test('an earlier stale episode ends when the match simply leaves the list',()=>{
  const {m,db,matches}=setup();
  runTechnicalGuard({db,matches,now:T0+STALE_MS+1});
  assert.equal(m.tech.stale,true);
  const now=T0+STALE_MS*3;
  runTechnicalGuard({db,matches,now,listOkAt:now-1000});
  assert.equal(m.tech.stale,false);
  assert.equal(marketState(m,null,now+RECOVER_MS+1).status,'OPEN');
});
