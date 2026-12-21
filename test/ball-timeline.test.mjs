import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildBallTimeline} from '../score-ball-events.mjs';

const b=(inning,over,ball,runs,plus={})=>({id:inning+'.'+over+'.'+ball,inning,over,ball,runs,...plus});
test('uses exact journal balls, preserves extras, separates overs and innings, and applies corrections by id',()=>{
 const rows=[
  b(2,0,1,1),b(1,0,1,0),
  b(1,0,2,2,{wide:true,id:'wide'}),
  b(1,0,2,4,{four:true}),b(1,0,3,0,{wicket:true}),
  b(1,0,4,1),b(1,0,5,0),b(1,0,6,6,{six:true}),
  b(1,1,1,0),b(1,1,1,3),
  b(1,1,3,null,{noball:true}),b(1,1,4,2,{xtype:'lb'}),
 ];
 const groups=buildBallTimeline(rows);
 assert.deepEqual(groups.map(g=>[g.inning,g.over,g.complete]),[[1,1,true],[1,2,false],[2,1,false]]);
 assert.deepEqual(groups[0].balls.map(x=>[x.label,x.result]),[['0.1','0'],['0.2','Wd +2'],['0.2','4'],['0.3','W'],['0.4','1'],['0.5','0'],['0.6','6']]);
 assert.deepEqual(groups[1].balls.map(x=>x.result),['3','Nb','LB +2']);
 assert.deepEqual(buildBallTimeline([b(1,8,6,1),b(1,9,1,0)]).map(x=>x.complete),[false,false]);
 assert.deepEqual(buildBallTimeline([{inning:1,over:null,ball:1,runs:2},{inning:1,over:0,ball:null,runs:0},{inning:1,over:0,ball:1,runs:null}]),[]);
});
