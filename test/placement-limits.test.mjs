import test from 'node:test';
import assert from 'node:assert/strict';
import {matchAmountUsed,pointPlacementCheck} from '../public/rates.mjs';
const p=(stake,type='odds')=>({type,stake,kind:'back',rate:1.97});
test('one Session submission is capped at 1 lakh, Match Odds at 5 lakh',()=>{
 assert.equal(pointPlacementCheck({...p(100000,'fancy'),kind:'yes'},3000000,0).error,undefined);
 assert.equal(pointPlacementCheck({...p(100001,'fancy'),kind:'yes'},3000000,0).code,'SESSION_LIMIT');
 assert.equal(pointPlacementCheck(p(500000),3000000,0).error,undefined);
 assert.equal(pointPlacementCheck(p(500001),3000000,0).code,'PLACEMENT_LIMIT');
});
test('the same user and match retain previously placed amounts including settled and void records',()=>{
 const bets=[{uid:'a',mid:'m',stake:1700000,st:'won'},{uid:'a',mid:'m',stake:600000,st:null},{uid:'a',mid:'m',stake:100000,st:'void'},{uid:'a',mid:'n',stake:999999},{uid:'b',mid:'m',stake:789000}];
 const used=matchAmountUsed(bets,'a','m');
 assert.equal(used,2400000);
 assert.equal(pointPlacementCheck(p(100000),3000000,used).error,undefined);
 assert.equal(pointPlacementCheck(p(100001),3000000,used).code,'MATCH_LIMIT');
 assert.equal(pointPlacementCheck(p(1),3000000,2500000).code,'MATCH_LIMIT');
});
test('available points cover the actual Lay liability, independent of amount limits',()=>{
 const check=pointPlacementCheck({...p(100),kind:'lay',rate:3},150,0);
 assert.equal(check.code,'BALANCE_LIMIT');assert.match(check.error,/Limit exceeded/);
 assert.equal(pointPlacementCheck({...p(100),kind:'lay',rate:3},200,0).error,undefined);
});
