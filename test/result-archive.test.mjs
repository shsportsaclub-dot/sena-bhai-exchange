import test from 'node:test';
import assert from 'node:assert/strict';
import {rememberResult,recentResults} from '../result-archive.mjs';
const final={id:'match-1',ended:true,winner:0,teams:[{n:'Team A'},{n:'Team B'}],status:'Team A won'};
test('public results survive a persisted state reload and never contain odds or account data',()=>{
 const records=Object.create(null);
 assert.equal(rememberResult(records,{...final,ended:false},{...final},1),false);
 assert.equal(rememberResult(records,{...final,winner:null},final,1),false);
 assert.equal(rememberResult(records,{...final,demo:true},final,1),false);
 assert.equal(rememberResult(records,final,{...final,markets:[{}],mine:[{id:'private'}]},1),true);
 const restored=JSON.parse(JSON.stringify(records));
 const [saved]=recentResults(restored);
 assert.equal(saved.status,'Team A won');
 assert.equal(saved.finishedAt,1);
 assert.deepEqual(saved.markets,[]);
 assert.equal(Object.hasOwn(saved,'mine'),false);
 assert.equal(rememberResult(restored,final,final,2),false);
 assert.equal(recentResults(restored)[0].finishedAt,1);
});
