import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createPlacementFence,technicalSettlementNotice} from '../placement-suspension.mjs';
import {createPointNotices} from '../point-notices.mjs';

const a={role:'admin',id:'a'},owner={role:'super',id:'owner'};
const alice={id:'alice',by:'a'}, bob={id:'bob',by:'b'};
test('a suspension invalidates only matching in-flight requests even if play resumes before their quote returns',()=>{
 const fence=createPlacementFence(), p=fence.start('m',alice), q=fence.start('m',bob), r=fence.start('other',alice);
 fence.suspend('m',a,20);
 assert.equal(p.invalid,true);assert.equal(q.invalid,false);assert.equal(r.invalid,false);
 const next=fence.start('m',alice);
 assert.equal(next.invalid,false);
 fence.suspend('m',owner,23);
 assert.equal(next.invalid,true);assert.equal(q.invalid,true);assert.equal(r.invalid,false);
});
test('only a still-confirming placement that overlaps suspension and actually settles yields a private incident notice',()=>{
 const fence=createPlacementFence();
 const make=(id,uid)=>({id,uid,match:'A vs B',at:1,st:null});
 const affected=make('b1','alice'),confirmed=make('b2','alice'),other=make('b3','bob');
 fence.start('m',alice).placement=affected;
 const prior=fence.start('m',alice);prior.placement=confirmed;fence.end(prior);
 fence.start('m',bob).placement=other;
 assert.deepEqual(fence.suspend('m',a,21),[affected]);
 assert.equal(technicalSettlementNotice(affected),null);
 for(const b of [affected,confirmed,other])Object.assign(b,{st:'won',at2:22});
 assert.equal(technicalSettlementNotice(confirmed),null);assert.equal(technicalSettlementNotice(other),null);
 const event=technicalSettlementNotice(affected), inbox=createPointNotices();
 inbox.add(event);inbox.add(event);
 assert.deepEqual(inbox.read('alice'),[{id:'suspend-b1',kind:'technical',match:'A vs B',at:22}]);
 assert.deepEqual(inbox.read('bob'),[]);
});
