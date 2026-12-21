import test from 'node:test';
import assert from 'node:assert/strict';
import { createIptvMatcher } from '../iptv.mjs';

const start='2026-12-21T03:15:00Z';
const row={teams:['Nepal','Kuwait'],eventStart:start,from:'2026-12-21T03:10:00Z',until:'2026-12-21T11:00:00Z',channelId:'approved'};
const url='https://broadcaster.example/live/stream.m3u8';
const config={channels:[{id:'approved',url,authorizedForSite:true}],programmes:[row]};
const match={time:'2026-12-21T03:15:00',teams:[{n:'Kuwait'},{n:'Nepal'}],started:true};
const now=Date.parse('2026-12-21T07:00:00Z');
test('only one approved IPTV channel is selected for the exact live event and window',()=>{
  const choose=createIptvMatcher(JSON.stringify(config));
  assert.equal(choose(match,now),url);
  for(const candidate of [{...match,ended:true},{...match,demo:true},{...match,started:false},{...match,time:'2026-12-22T03:15:00'},{...match,teams:[{n:'Nepal U19'},{n:'Kuwait'}]}])assert.equal(choose(candidate,now),null);
  assert.equal(choose(match,Date.parse(row.until)),null);
});
test('unknown, duplicate, unapproved, or invalid playlist entries never match',()=>{
  for(const bad of [
    {},
    {...config,programmes:[{...row,channelId:'unknown'}]},
    {...config,programmes:[row,row]},
    {...config,channels:[...config.channels,...config.channels]},
    {...config,channels:[{...config.channels[0],authorizedForSite:false}]},
    ...['http://broadcaster.example/live.m3u8','https://user:secret@broadcaster.example/live.m3u8','https://broadcaster.example/live.m3u8?secret=x','https://broadcaster.example/whole-site'].map(url=>({...config,channels:[{...config.channels[0],url}]}))
  ])assert.equal(createIptvMatcher(JSON.stringify(bad))(match,now),null);
  assert.equal(createIptvMatcher('not JSON')(match,now),null);
});
