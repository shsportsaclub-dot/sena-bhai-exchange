import { test } from 'node:test';
import assert from 'node:assert/strict';
const back={id:'p1',mid:'m1',type:'odds',kind:'back',runner:'Blue',rate:1.8,stake:100,risk:100,at:120,st:null};
const lay={id:'p2',mid:'m1',type:'odds',kind:'lay',runner:'Red',rate:2.2,stake:50,risk:60,at:140,st:null};
const fancy={id:'p3',mid:'m1',type:'fancy',kind:'yes',runner:'6 over runs YES',line:42,stake:50,risk:50,at:130,st:null};
test('receipt differentiates locked odds, placed points, lay liability and conditional net',async()=>{
 const {pointReceipt}=await import('../public/points-receipt.mjs');
 assert.deepEqual(pointReceipt(back),{rate:'1.80',stake:100,risk:100,possible:80,net:null,status:'Open'});
 assert.deepEqual(pointReceipt(lay),{rate:'2.20',stake:50,risk:60,possible:50,net:null,status:'Open'});
 assert.deepEqual(pointReceipt({...lay,st:'lost',pl:-60}),{rate:'2.20',stake:50,risk:60,possible:null,net:-60,status:'Lost'});
 assert.equal(pointReceipt({...back,st:'void',pl:0}).net,0);
 assert.equal(pointReceipt({...back,st:'won',pl:null}).net,null);
 assert.equal(pointReceipt(fancy).rate,'Line 42');
});
test('read-only Cash Out scenarios use accepted rates and exclude settled and Fancy',async()=>{
 const {matchPointScenarios}=await import('../public/points-receipt.mjs');
 assert.deepEqual(matchPointScenarios([back,lay,fancy,{...back,st:'won',pl:80}],['Blue','Red']),[
  {team:'Blue',net:130},{team:'Red',net:-160}
 ]);
 assert.deepEqual(matchPointScenarios([fancy],['Blue','Red']),[]);
 assert.deepEqual(matchPointScenarios([back],['Blue','Blue']),[]);
});

test('team outcome preview sums open placements at their saved rates and reverses only the management net',async()=>{
 const {matchOutcomePreview}=await import('../public/points-receipt.mjs');
 const bets=[{type:'odds',kind:'back',runner:'A',rate:1.65,stake:5000},{type:'odds',kind:'lay',runner:'A',rate:2,stake:100},{type:'odds',kind:'back',runner:'B',rate:2.5,stake:1000},{type:'fancy',kind:'yes',stake:800},{type:'odds',kind:'back',runner:'B',rate:2,stake:100,st:'won'}];
 assert.deepEqual(matchOutcomePreview(bets,['A','B']),[{team:'A',placed:5100,userNet:2150,managementNet:-2150},{team:'B',placed:1000,userNet:-3400,managementNet:3400}]);
 assert.deepEqual(matchOutcomePreview([{...bets[0],rate:null}],['A','B']),[]);
});
