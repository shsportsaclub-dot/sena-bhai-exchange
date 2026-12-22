import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as overlay from '../score-ball-events.mjs';
const ball=(id,ball,runs,extra={})=>({id,inning:1,over:3,ball,runs,...extra});

test('start on history, replay no duplicate or correction, then show each real new delivery',()=>{
 const m={started:true};const j=(...balls)=>({balls});
 const B=(id,runs,n,extra)=>ball(id,n,runs,extra);
 overlay.observeBallEvents(m,j(B('a',1,1)),100);
 assert.equal(m.scoreEvent,null);
 overlay.observeBallEvents(m,j(B('a',1,1),B('b',0,2)),120);
 assert.equal(m.scoreEvent.code,'dot');
 const k=m.scoreEvent.id;
 overlay.observeBallEvents(m,j(B('a',1,1),B('b',0,2)),130);
 assert.equal(m.scoreEvent.id,k);
 overlay.observeBallEvents(m,j(B('a',1,1),B('b',2,2)),140);
 assert.equal(m.scoreEvent,null);
 overlay.observeBallEvents(m,j(B('a',1,1),B('b',2,2),B('c',4,3,{four:true})),160);
 assert.equal(m.scoreEvent.code,'four');
 overlay.observeBallEvents(m,j(B('a',1,1),B('b',2,2),B('c',4,3,{four:true}),B('d',0,4,{wicket:true})),170);
 assert.equal(m.scoreEvent.code,'out');
});

test('only explicit score-feed phases drive Ball Running and Review, never market suspension',()=>{
 const m={started:true,susp:true};
 overlay.observeBallEvents(m,{status:'Rain delay'},100);
 assert.equal(m.scorePhase,null);
 overlay.observeBallEvents(m,{status:'Review completed'},200);
 assert.equal(m.scorePhase,null);
 overlay.observeBallEvents(m,{checkedAt:299,sc:{live:{state:'ball_running'}}},300);
 assert.equal(m.scorePhase.code,'running');
 overlay.observeBallEvents(m,{checkedAt:399,status:'Third Umpire Review'},400);
 assert.equal(m.scorePhase.code,'review');
 overlay.observeBallEvents(m,{checkedAt:100,status:'Ball Running'},30_000);
 assert.equal(m.scorePhase,null);
 overlay.observeBallEvents(m,{status:'Innings break'},500);
 assert.equal(m.scorePhase,null);
 overlay.observeBallEvents(m,{status:'Ball Running',ended:true},600);
 assert.equal(m.scorePhase,null);
});

test('the score feed ball-state code drives Ball Running and Review (live Philippines v Thailand shape)',()=>{
 const m={started:true};
 overlay.observeBallEvents(m,{checkedAt:990,sc:{live:{state:'live',code:'in_play',text:'Ball in play'}}},1000);
 assert.equal(m.scorePhase.code,'running');
 overlay.observeBallEvents(m,{checkedAt:1990,sc:{live:{state:'live',code:'review',text:'Review'}}},2000);
 assert.equal(m.scorePhase.code,'review');
 assert.equal(m.scorePhase.label,'THIRD UMPIRE · REVIEW');
 for(const code of ['wicket','innings_break','drinks','strategic_timeout','']){
  overlay.observeBallEvents(m,{checkedAt:2990,sc:{live:{state:'live',code,text:code}}},3000);
  assert.equal(m.scorePhase,null,code);
 }
 overlay.observeBallEvents(m,{checkedAt:1000,sc:{live:{state:'live',code:'in_play'}}},27_000);
 assert.equal(m.scorePhase,null,'an old ball state is not shown');
});

test('a re-bowled delivery after a wide is the newest ball, not the wide',()=>{
 const m={started:true};
 const r=(id,ball,extra={})=>({id,inning:2,over:2,ball,runs:0,...extra});
 overlay.observeBallEvents(m,{balls:[r('2.2.5',5),r('2.2.6',6,{wide:true,runs:1})]},100);
 overlay.observeBallEvents(m,{balls:[r('2.2.6.2',6,{runs:4,four:true}),r('2.2.5',5),r('2.2.6',6,{wide:true,runs:1})]},200);
 assert.equal(m.scoreEvent.code,'four');
 assert.equal(m.scoreEvent.id,'2.2.6.2');
});

test('each over shows its own runs in brackets and the team total under it: (13-1) 13/1 | (3) 16/1',()=>{
 const B=(id,over,ball,f,score)=>({id,inning:2,over,ball,...f,score});
 const balls=[
  B('2.1.1',1,1,{runs:0},'0/0'),B('2.1.2',1,2,{runs:2},'2/0'),B('2.1.3',1,3,{runs:0},'2/0'),B('2.1.4',1,4,{runs:4,four:true},'6/0'),
  B('2.1.5',1,5,{runs:1,wide:true},'7/0'),B('2.1.5.2',1,5,{runs:0,wicket:true,out:'A'},'7/1'),B('2.1.6',1,6,{runs:6,six:true},'13/1'),
  B('2.2.3',2,3,{runs:0},'13/1'),B('2.2.1',2,1,{runs:0},'13/1'),B('2.2.2',2,2,{runs:0},'13/1'),B('2.2.4',2,4,{runs:1},'14/1'),B('2.2.5',2,5,{runs:2},'16/1'),B('2.2.6',2,6,{runs:0},'16/1'),
  {id:'1.19.6',inning:1,over:19,ball:6,runs:0,score:'122/9'}];
 const got=overlay.recentOvers(balls,2,2);
 assert.equal(got.map(g=>g.balls.join(',')+' ('+g.score+')').join(' | '),'0,2,0,4,wd,wk,6 (13-1) | 0,0,0,1,2,0 (3)');
 assert.deepEqual(got.map(g=>g.total),['13-1','16-1'],'the team total after each over is still kept');
 assert.deepEqual(got.map(g=>g.over),[2,3]);
 assert.equal(overlay.recentOvers(balls,1,2)[0].balls.join(),'0');
 assert.deepEqual(overlay.recentOvers(balls,3,2),[]);
 assert.equal(overlay.recentOvers([{id:'x',inning:1,over:0,ball:1,runs:1,xtype:'lb',score:'1/0'},{id:'y',inning:1,over:0,ball:2,runs:5,wide:true,score:'6/0'},{id:'z',inning:1,over:0,ball:2,noball:true,runs:5,bruns:4,score:'11/0'}],1)[0].balls.join(),'1lb,5wd,4nb');
});

test('the front end accepts the scoreboard event without exposing a market control',()=>{
 const m={started:true};
 overlay.observeBallEvents(m,{balls:[ball('a',1,0)]},100);
 overlay.observeBallEvents(m,{balls:[ball('a',1,0),ball('b',2,6,{noball:true})]},105);
 assert.equal(m.scoreEvent.code,'no-ball');
 assert.equal(overlay.classifyBall(ball('x',3,4)).code,'runs');
 assert.equal(overlay.classifyBall(ball('y',4,6,{six:true})).code,'six');
 assert.equal(overlay.classifyBall(ball('z',5,undefined)),null);
});

test('a wide and the ball bowled again under the same id both stay in the over',()=>{
 const balls=[{id:'2.1.1',inning:2,over:1,ball:1,runs:1},{id:'2.1.2',inning:2,over:1,ball:2,runs:1,wide:true},{id:'2.1.2',inning:2,over:1,ball:2,runs:0,wicket:true,out:'A'},
  {id:'2.1.3',inning:2,over:1,ball:3,runs:0},{id:'2.1.3',inning:2,over:1,ball:3,runs:2}];
 const g=overlay.buildBallTimeline(balls,'t20');
 assert.deepEqual(g[0].balls.map(b=>b.result),['1','Wd +1','W','2'],'the revised third ball replaces the first record; the wide stays');
});
