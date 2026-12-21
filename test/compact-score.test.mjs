import {test} from 'node:test';
import assert from 'node:assert/strict';
import {scoreMetrics,firstInningsAt,readChaseSnapshot} from '../public/compact-score.mjs';

test('first innings CRR and projected target at scheduled overs are distinct from actual targets',()=>{
 const m={started:true,fmt:'T20',inn:0,sc:[{r:91,w:2,b:63}]};
 assert.deepEqual(scoreMetrics(m),{crr:8.67,projection:{overs:20,total:173,target:174},chase:null,comparison:null});
 assert.equal(scoreMetrics({...m,status:'Rain delay, overs reduced'}).projection,null);
 assert.equal(scoreMetrics({...m,fmt:'Unknown'}).projection,null);
 assert.equal(scoreMetrics({...m,sc:[{r:0,w:0,b:0}]}).crr,null);
});
test('uses a coherent chase snapshot for RRR and never guesses the ball limit or a revised target',()=>{
 const score={r:91,w:2,b:63};
 const chase=readChaseSnapshot({innings:2,team:'Team B',target:171,need:80,ballsLeft:57},score,['Team B','B'],'Live');
 assert.deepEqual(chase,{target:171,runsLeft:80,ballsLeft:57,rrr:8.42,r:91,b:63});
 assert.equal(readChaseSnapshot({innings:2,target:171,need:82,ballsLeft:57},score,['Team B'],'Live'),null);
 assert.equal(readChaseSnapshot({innings:1,target:171,ballsLeft:57},score,['Team B'],'Live'),null);
 assert.equal(readChaseSnapshot({innings:2,target:171,ballsLeft:57},score,['Team B'],'Super Over'),null);
 assert.equal(readChaseSnapshot({innings:2,target:171},score,['Team B'],'Live').rrr,null);
 assert.equal(scoreMetrics({started:true,inn:1,sc:[{},score],target:171}).chase,null);
});
test('compares only at the exact same legal-ball count in the first innings',()=>{
 const exact=firstInningsAt([{inning:'A Inning 1',r:72,w:2,balls:60},{inning:'A Inning 1',r:74,w:2,balls:60},{inning:'B Inning 2',r:91,w:3,balls:60}], 'A Inning 1',{r:150,w:6,b:120},60);
 assert.deepEqual(exact,{r:74,w:2,b:60});
 assert.equal(firstInningsAt([{inning:'A Inning 1',r:71,w:2,balls:59}],'A Inning 1',{r:150,w:6,b:120},60),null);
 const complete=firstInningsAt([], 'A Inning 1',{r:5,w:1,b:2},1,[
  {inning:1,over:0,ball:1,runs:1},{inning:1,over:0,ball:2,runs:4,wicket:true}
 ]);
 assert.deepEqual(complete,{r:1,w:0,b:1});
});

test('picks the favourite Back and the other team Lay, with unchanged market odds',async()=>{
 const {selectCompactPrices,formatCompactPrice}=await import('../public/compact-score.mjs');
 const rows=[{team:'Sydney',back:1.65,lay:1.66},{team:'Melbourne',back:2.50,lay:2.54}];
 assert.deepEqual(selectCompactPrices(rows),[{team:'Sydney',label:'Back',style:'bk',price:1.65},{team:'Melbourne',label:'Lay',style:'ly',price:2.54}]);
 assert.deepEqual(selectCompactPrices(rows.slice().reverse()).map(x=>x.label),['Lay','Back']);
 assert.deepEqual(selectCompactPrices([{...rows[0]},{...rows[1],back:1.65}]),[]);
 assert.deepEqual(selectCompactPrices([{...rows[0]},{...rows[1],lay:null}]),[]);
 assert.equal(formatCompactPrice(1.01,'board'),'01');
 assert.equal(formatCompactPrice(1.99,'board'),'99');
 assert.equal(formatCompactPrice(2,'board'),'1.00');
 assert.equal(formatCompactPrice(1.27,'board'),'27');
 assert.equal(formatCompactPrice(1.67,'board'),'67');
 assert.equal(formatCompactPrice(2.54,'board'),'1.54');
 assert.equal(formatCompactPrice(2,'decimal'),'2.00');
});
