import {test} from 'node:test';
import assert from 'node:assert/strict';
import { demoBalanceCheck } from '../public/rates.mjs';
test('demo stakes use available balance, not an account or match cap',()=>{
 const order={stake:900000,kind:'back',type:'odds',rate:1.5};
 assert.deepEqual(demoBalanceCheck(order,1000000),{risk:900000,win:450000});
 assert.equal(demoBalanceCheck(order,899999).error,'Not enough demo points');
 assert.equal(demoBalanceCheck({...order,stake:1.5},1000000).error,'Enter a positive whole number of demo points');
 assert.deepEqual(demoBalanceCheck({...order,kind:'lay',rate:2.4},1300000),{risk:1260000,win:900000});
});
