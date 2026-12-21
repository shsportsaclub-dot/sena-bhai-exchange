import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fromList} from '../feed.mjs';
test('Test fixtures route to score-only view with four real innings',()=>{
 const m=fromList({id:'test-a',type:'Test',started:true,ended:false,teams:[{name:'A'},{name:'B'}],
  score:[{inning:'A innings',r:189,w:10,o:'55.0'},{inning:'B innings',r:203,w:10,o:'61.0'},{inning:'A innings',r:142,w:10,o:'44.0'},{inning:'B innings',r:41,w:2,o:'16.3'}]});
 assert.equal(m.balls,0);assert.equal(m.started,true);assert.equal(m.ended,false);assert.deepEqual(m.testInnings.map(x=>x.r),[189,203,142,41]);assert.equal(m.testInnings[3].b,99);
});
