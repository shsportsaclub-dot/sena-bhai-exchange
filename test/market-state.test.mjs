import test from 'node:test';
import assert from 'node:assert/strict';
import {marketState,autoSuspend,noteScoreChange,scoreSnapshot,scoreRollback,trackScore,weatherStoppage,AUTO_MS} from '../market-state.mjs';

const live=(extra={})=>({id:'m1',live:true,started:true,ended:false,fmt:'t20',inn:0,teams:[{n:'A'},{n:'B'}],sc:[{r:40,w:1,b:30},{r:0,w:0,b:0}],statusText:'In progress',...extra});

test('market state follows the exchange model: OPEN, SUSPENDED with a reason, CLOSED',()=>{
  const now=1_000_000;
  assert.deepEqual(marketState(live(),null,now),{status:'OPEN',reason:null,label:'Open'});
  assert.equal(marketState(live({ended:true}),null,now).status,'CLOSED');
  assert.equal(marketState(live({marketFinal:'A won by 5 runs'}),null,now).status,'CLOSED');
  assert.deepEqual(marketState(live(),{suspended:true},now),{status:'SUSPENDED',reason:'MANAGEMENT',label:'Suspended by management'});
  assert.equal(marketState(live({scorePhase:{code:'review'}}),null,now).reason,'REVIEW');
  assert.equal(marketState(live({scorePhase:{code:'running'}}),null,now).reason,'BALL_RUNNING');
  assert.equal(marketState(live({statusText:'Rain stops play'}),null,now).reason,'RAIN');
  assert.equal(marketState(live({statusText:'Play delayed due to wet outfield'}),null,now).reason,'RAIN');
  assert.equal(marketState(live({statusText:'A need 30 runs in 20 balls (DLS)'}),null,now).status,'OPEN');
  assert.equal(marketState(live({tech:{stale:true,until:Infinity}}),{suspended:true},now).reason,'TECHNICAL');
  const timed=marketState(live({susp:now+3000,suspReason:'WICKET'}),null,now);
  assert.deepEqual(timed,{status:'SUSPENDED',reason:'WICKET',label:'Wicket',until:now+3000});
  assert.equal(marketState(live({susp:now-1,suspReason:'WICKET'}),null,now).status,'OPEN');
  assert.equal(marketState(live({susp:now+3000}),null,now).reason,'BALL_RUNNING','legacy timers read as ball running');
});

test('every ball suspends briefly; a wicket or innings change suspends longer; weaker reasons never replace stronger ones',()=>{
  const now=5_000_000, m=live();
  let before=scoreSnapshot(m);m.sc[0]={r:41,w:1,b:31};
  assert.equal(noteScoreChange(m,before,now),'BALL_RUNNING');
  assert.equal(m.susp,now+AUTO_MS.BALL_RUNNING);
  before=scoreSnapshot(m);m.sc[0]={r:41,w:2,b:32};
  assert.equal(noteScoreChange(m,before,now+1000),'WICKET');
  assert.equal(m.susp,now+1000+AUTO_MS.WICKET);
  autoSuspend(m,'BALL_RUNNING',undefined,now+2000);
  assert.equal(m.suspReason,'WICKET','a ball does not downgrade a wicket suspension');
  before=scoreSnapshot(m);m.inn=1;
  assert.equal(noteScoreChange(m,before,now+3000),'INNINGS_BREAK');
  before=scoreSnapshot(m);
  assert.equal(noteScoreChange(m,before,now+4000),null,'no change, no suspension');
  assert.equal(noteScoreChange(live({ended:true}),before,now),null);
  assert.equal(noteScoreChange(live({demo:true}),before,now),null);
});

test('a score that goes backwards is a rollback; missing innings data is not',()=>{
  assert.deepEqual(scoreRollback([{r:50,w:2,b:36}],[{r:46,w:2,b:35}]),{inning:0,from:{r:50,w:2,b:36},to:{r:46,w:2,b:35}});
  assert.ok(scoreRollback([{r:50,w:3,b:36}],[{r:50,w:2,b:36}]),'a wicket taken back');
  assert.equal(scoreRollback([{r:50,w:2,b:36}],[{r:0,w:0,b:0}]),null);
  assert.equal(scoreRollback([{r:50,w:2,b:36}],[{r:52,w:2,b:37}]),null);
  assert.equal(scoreRollback(undefined,[{r:1,w:0,b:1}]),null);
});

test('rollback window starts when the wrong score first appeared in the same source',()=>{
  const m=live();
  trackScore(m,'journal',1000);
  m.sc[0]={r:44,w:1,b:31};trackScore(m,'journal',2000);   // wrong: phantom boundary
  m.sc[0]={r:45,w:1,b:32};trackScore(m,'journal',3000);
  m.sc[0]={r:41,w:1,b:32};trackScore(m,'journal',4000);   // corrected
  assert.deepEqual(m.pendingRollback,{source:'journal',at:4000,since:2000,inning:0,from:{r:45,w:1,b:32},to:{r:41,w:1,b:32}});
  const other=live();trackScore(other,'list',1000);other.sc[0]={r:30,w:1,b:28};trackScore(other,'journal',2000);
  assert.equal(other.pendingRollback,undefined,'different sources are never compared');
});

test('weather words are recognised only when play has stopped',()=>{
  for(const t of ['Rain stops play','Rain delay','Bad light stops play','Covers are on','Play suspended','Delayed by rain'])assert.ok(weatherStoppage(t),t);
  for(const t of ['Rain-reduced match','A won by 4 wickets (DLS)','B need 12 runs'])assert.equal(weatherStoppage(t),false,t);
});
