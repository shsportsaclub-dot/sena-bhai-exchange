import test from 'node:test';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {convertGuide,parseXmltvTime} from '../scripts/sync-guide.mjs';

const fx={teams:[{name:'Nepal'},{name:'Kuwait'}],dateTimeGMT:'2026-12-21T09:15:00'};
const programme=(extra='<live/>')=>`<programme channel="one" stop="20261221173000 +0530" start="20261221143000 +0530"><title>Nepal vs Kuwait</title>${extra}</programme>`;
test('positive and negative XMLTV offsets, leap date validation and no assumed timezone',()=>{
  assert.equal(parseXmltvTime('20261221143000 +0530'),Date.parse('2026-12-21T09:00:00Z'));
  assert.equal(parseXmltvTime('20261221050000 -0400'),Date.parse('2026-12-21T09:00:00Z'));
  for(const t of ['20260229140000 +0000','20261221143000','20261221143000 +0560',null])assert.equal(parseXmltvTime(t),null);
});
test('gzip XMLTV joins to fixture start instead of the earlier broadcast time',()=>{
  assert.deepEqual(convertGuide(gzipSync('<tv>'+programme()+'</tv>'),[fx],{one:'approved'}),{programmes:[{
    channelId:'approved',teams:['Nepal','Kuwait'],eventStart:'2026-12-21T09:15:00Z',from:'2026-12-21T09:00:00Z',until:'2026-12-21T12:00:00Z'
  }]});
});
test('no exact fixture, unapproved channel, replay and ambiguity all return no programme',()=>{
  for(const [p,f,map] of [[programme(),[],{one:'approved'}],[programme(),[fx],{}],
      [programme('<live/><previously-shown/>'),[fx],{one:'approved'}],[programme(''),[fx],{one:'approved'}],
      [programme()+programme(),[fx],{one:'approved'}],[programme(),[fx,fx],{one:'approved'}]]) {
    assert.deepEqual(convertGuide('<tv>'+p+'</tv>',f,map),{programmes:[]});
  }
  assert.throws(()=>convertGuide('<!DOCTYPE tv [<!ENTITY x "x">]><tv/>',[fx],{one:'approved'}));
});
