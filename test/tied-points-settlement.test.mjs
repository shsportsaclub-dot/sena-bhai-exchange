import test from 'node:test';
import assert from 'node:assert/strict';
import {settleOutcome} from '../public/rates.mjs';
import {freshMatchMarket} from '../verified-points.mjs';
const match={id:'match-a',ended:true,winner:-1,inn:0,teams:[{n:'A'},{n:'B'}],sc:[{b:95,w:2,r:84},{b:0,w:0,r:0}],overRuns:{'0_10':62}};
const session={type:'fancy',o:10,inn:0,kind:'yes',line:55,stake:100};
test('a tied match returns the Match Odds hold but retains verified completed Session gains and losses',()=>{
 assert.equal(settleOutcome({type:'odds',kind:'lay',runner:'A',stake:100,rate:3.5},match),0);
 assert.equal(settleOutcome({type:'odds',kind:'back',runner:'A',stake:100,rate:1.9},{...match,winner:0,statusText:'A won in the Super Over'}),0);
 assert.equal(settleOutcome(session,match),100);
 assert.equal(settleOutcome({...session,kind:'no'},match),-100);
 assert.equal(settleOutcome({...session,o:20},match),0);
 assert.equal(settleOutcome(session,{...match,overRuns:{}}),null,'no fabricated over total from a later score');
});
test('an ordinary match winner quote cannot become a Super Over price',()=>{
 const now=100000,m={...match,ended:false,winner:null,statusText:'Super Over in progress'};
 const quote={id:m.id,updatedAt:now-200,expiresAt:now+59800,runners:[{name:'A',back:1.9,lay:1.95},{name:'B',back:1.9,lay:1.95}]};
 assert.equal(freshMatchMarket(m,quote,now),null);
 assert.ok(freshMatchMarket({...m,statusText:'In progress'},quote,now));
});
