import {test} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

// A journal shaped like the live Philippines v Thailand feed (Dec 22): balls with re-bowled ids, scorecard with strike N.
let J;
const up=http.createServer((q,r)=>{r.writeHead(200,{'content-type':'application/json'});r.end(JSON.stringify({journal:J}));});
await new Promise(r=>up.listen(0,'127.0.0.1',r));
process.env.FEED_URL='http://127.0.0.1:'+up.address().port;
const feed=await import('../feed.mjs');
test.after(()=>up.close());

const bat=(name,r,b,f,x,dismissal,strike)=>({batsman:{name},r,b,'4s':f,'6s':x,sr:b?+(r*100/b).toFixed(2):0,'dismissal-text':dismissal,...(strike?{strike}:{})});
const journal=({balls,w=3,r=12,o=4,live={state:'live',code:'',text:''},batting})=>({checkedAt:Date.now(),started:true,ended:false,balls,
 sc:{status:'Thailand need 111 runs in 96 balls',live:{...live,target:123},scorecard:[
  {inning:'Philippines Inning 1',totals:{r:122,w:9,o:20},batting:[],bowling:[]},
  {inning:'Thailand Inning 2',totals:{r,w,o},batting:batting??[bat('Akshay Yadav',3,6,0,0,'c Donovan b Smith'),bat('Yodsak Saranonnakkun',0,10,0,0,'not out','N'),bat('Chaloemwong Chatphaisan',4,4,1,0,'not out')],
   bowling:[{bowler:{name:'Kulwinderjeet Singh'},o:2,r:3,w:1},{bowler:{name:'Daniel Smith'},o:2,r:8,w:2}]}]}});
const B=(id,over,ball,f,score,bowler='Daniel Smith',batsman='Chaloemwong Chatphaisan')=>({id,inning:2,over,ball,...f,score,bowler,batsman});
const inn1=[{id:'1.19.6',inning:1,over:19,ball:6,runs:0,wicket:true,out:'H',score:'122/9'}];
const over3=[B('2.2.1',2,1,{runs:0,wicket:true,out:'A'},'5/2'),B('2.2.2',2,2,{runs:0,wicket:true,out:'J'},'5/3'),B('2.2.3',2,3,{runs:4,four:true},'9/3'),B('2.2.4',2,4,{runs:0},'9/3'),B('2.2.5',2,5,{runs:0},'9/3'),
 B('2.2.6',2,6,{runs:1,wide:true},'10/3'),B('2.2.6.2',2,6,{runs:1,wide:true},'11/3'),B('2.2.6.3',2,6,{runs:0},'11/3')];
const over4=[B('2.3.1',3,1,{runs:0},'11/3','Kulwinderjeet Singh','Yodsak Saranonnakkun'),B('2.3.2',3,2,{runs:1,wide:true},'12/3','Kulwinderjeet Singh','Yodsak Saranonnakkun'),B('2.3.2.2',3,2,{runs:0},'12/3','Kulwinderjeet Singh','Yodsak Saranonnakkun'),
 ...[3,4,5,6].map(n=>B('2.3.'+n,3,n,{runs:0},'12/3','Kulwinderjeet Singh','Yodsak Saranonnakkun'))];
const match=()=>{const m={id:'ykmbd9eb062f5',live:true,started:true,ended:false,fmt:'t20',balls:120,league:'Philippines tour of Thailand 2026',teams:[{n:'Philippines',s:'PHI'},{n:'Thailand',s:'THAI'}],sc:[{r:122,w:9,b:120},{r:11,w:3,b:18}],inn:1,batFirst:0,time:'2026-12-22T02:30:00',seenAt:Date.now()};feed.matches.set(m.id,m);return m;};

test('score panel data: batters with 4s, 6s, SR and strike; bowler of the last ball; last two overs of this innings',async()=>{
 const m=match();
 J=journal({balls:[...inn1,...over3,...over4]});
 await feed.refreshDetail(m);
 const x=feed.matches.get(m.id);
 assert.deepEqual(x.batters.map(b=>[b.name,b.r,b.b,b.f,b.x,b.sr,b.s]),[['Yodsak Saranonnakkun',0,10,0,0,0,false],['Chaloemwong Chatphaisan',4,4,1,0,100,true]]);
 assert.equal(x.bowler.name,'Kulwinderjeet Singh');
 assert.deepEqual(x.recentOvers.map(g=>g.balls.join(',')+' ('+g.score+') '+g.total),['wk,wk,4,0,0,wd,wd,0 (6-2) 11-3','0,wd,0,0,0,0,0 (1) 12-3']);
 assert.ok(!x.strip.includes('W')||x.strip.indexOf('W')<2,'first-innings balls are not mixed into this innings strip');
 assert.equal(x.strip.length,15);
});

test('feed ball state "in_play" shows BALL RUNNING; "review" holds Match Odds for the review',async()=>{
 const m=match();
 J=journal({balls:[...inn1,...over3,...over4],live:{state:'live',code:'in_play',text:'Ball in play'}});
 await feed.refreshDetail(m);
 assert.equal(feed.matches.get(m.id).scorePhase?.code,'running');
 J=journal({balls:[...inn1,...over3,...over4],live:{state:'live',code:'review',text:'Review'}});
 await feed.refreshDetail(m);
 const x=feed.matches.get(m.id);
 assert.equal(x.scorePhase?.code,'review');
 assert.equal(x.suspReason,'REVIEW');
});

test('new delivery shows its result once; a wicket on the scorecard before the delivery is listed shows OUT once',async()=>{
 const m=match();
 J=journal({balls:[...inn1,...over3,...over4]});
 await feed.refreshDetail(m);
 assert.equal(feed.matches.get(m.id).scoreEvent,null,'history is not replayed');
 const six=B('2.4.1',4,1,{runs:6,six:true},'18/3','Daniel Smith','Yodsak Saranonnakkun');
 J=journal({balls:[...inn1,...over3,...over4,six],r:18,o:4.1});
 await feed.refreshDetail(m);
 assert.equal(feed.matches.get(m.id).scoreEvent.code,'six');
 // The scorecard already counts the 4th wicket; the ball itself is not in the list yet.
 J=journal({balls:[...inn1,...over3,...over4,six],r:18,w:4,o:4.2});
 await feed.refreshDetail(m);
 let x=feed.matches.get(m.id);
 assert.equal(x.scoreEvent.code,'out');
 assert.equal(x.marketState??x.suspReason,'WICKET');
 const firstOut=x.scoreEvent.id;
 // The delivery arrives later: it is not shown as a second OUT.
 J=journal({balls:[...inn1,...over3,...over4,six,B('2.4.2',4,2,{runs:0,wicket:true,out:'Y'},'18/4')],r:18,w:4,o:4.2});
 await feed.refreshDetail(m);
 x=feed.matches.get(m.id);
 assert.ok(x.scoreEvent===null||x.scoreEvent.id===firstOut,'no second OUT for the same wicket');
});
