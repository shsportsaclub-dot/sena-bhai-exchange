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
 overlay.observeBallEvents(m,{checkedAt:100,status:'Ball Running'},20_000);
 assert.equal(m.scorePhase,null);
 overlay.observeBallEvents(m,{status:'Innings break'},500);
 assert.equal(m.scorePhase,null);
 overlay.observeBallEvents(m,{status:'Ball Running',ended:true},600);
 assert.equal(m.scorePhase,null);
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
