import test from 'node:test';
import assert from 'node:assert/strict';
const fixture={started:true,teams:[{n:'Melbourne Stars',s:'MLS'},{n:'Brisbane Heat',s:'BRH'}],fmt:'t20',inn:1,sc:[{r:149,b:119},{r:152,b:109}]};
test('trusted final status closes exposure even before the ended flag, and latches through a stale update',async()=>{
 const {marketClosed,recordFinalStatus}=await import('../market-close.mjs');
 const f={...fixture,ended:false,statusText:'Brisbane Heat won by 5 wickets'};
 assert.equal(marketClosed(f),true);
 recordFinalStatus(f,f.statusText);
 f.statusText='Live';
 assert.equal(marketClosed(f),true);
 assert.equal(f.ended,false,'do not settle from the market gate');
});
test('only listed team result, explicit terminal states or verified chase target close a market',async()=>{
 const {marketClosed}=await import('../market-close.mjs');
 for(const statusText of ['BRH Won by 5 wickets','Brisbane Heat won (DLS method)','Match ended','Match abandoned','No result','Match tied']) assert.equal(marketClosed({...fixture,statusText}),true,statusText);
 for(const statusText of ['Brisbane Heat need 2 runs to win','Brisbane Heat won the toss and elected to field','Other team won by 5 wickets','Innings break','Rain delay']) assert.equal(marketClosed({...fixture,statusText}),false,statusText);
 assert.equal(marketClosed({...fixture,target:150}),true);
 assert.equal(marketClosed({...fixture,target:155}),false);
 assert.equal(marketClosed({...fixture,fmt:'test',target:150}),false);
 assert.equal(marketClosed({...fixture,target:150,started:false}),false);
});

test('verified offline result closes the exact stale feed listing without changing settlement inputs',async()=>{
 const {fromList}=await import('../feed.mjs');
 const {marketClosed}=await import('../market-close.mjs');
 const {settleOutcome}=await import('../public/rates.mjs');
 const feed={id:'ykmc6e7055356',teams:[{name:'Tamil Nadu'},{name:'Andhra'}],series:'Vijay Hazare Trophy Elite 2026-27',type:'odi',dateTimeGMT:'2026-12-21T03:30:00',started:true,ended:false,status:'Tamil Nadu opt to bat'};
 const r=fromList(feed);
 assert.equal(r.marketFinal,'Tamil Nadu won by 119 runs');assert.equal(marketClosed(r),true);
 assert.equal(r.ended,false);assert.equal(r.winner,undefined);
 assert.equal(settleOutcome({type:'odds',kind:'back',runner:'Tamil Nadu',stake:100,rate:1.97},r),null);
 assert.equal(marketClosed(fromList({...feed,dateTimeGMT:'2026-12-22T03:30:00'})),false);
});
