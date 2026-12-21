import test from 'node:test';
import assert from 'node:assert/strict';
import { createProgrammeSync } from '../iptv-sync.mjs';

const staticConfig = JSON.stringify({channels:[{id:'one',url:'https://tv.example.com/live.m3u8',authorizedForSite:true}],programmes:[]});
const programme = {teams:['A','B'],channelId:'one',eventStart:'2026-12-21T07:00:00Z',from:'2026-12-21T07:00:00Z',until:'2026-12-21T15:00:00Z'};
const item = {started:true,teams:[{n:'A'},{n:'B'}],time:'2026-12-21T07:00:00'};
const start=Date.parse('2026-12-21T07:30:00Z');
test('approved guide sync updates schedule, never its stream allowlist, and expires on errors', async()=>{
  let at=start, body={programmes:[programme],channels:[{id:'one',url:'https://other.example/a.m3u8',authorizedForSite:true}]}, fail=false;
  let calls=0;
  const sync=createProgrammeSync({config:staticConfig,guideUrl:'https://tv.example.com/guide.json',now:()=>at,fetchImpl:async (url, options)=>{
    calls++;assert.equal(url,'https://tv.example.com/guide.json');assert.equal(options.redirect,'error');
    if(fail)throw Error('unreachable');
    return new Response(JSON.stringify(body));
  }});
  assert.equal(sync.match(item),null);
  await Promise.all([sync.refresh(),sync.refresh()]);
  assert.equal(calls,1);
  assert.equal(sync.match(item),'https://tv.example.com/live.m3u8');
  fail=true;at+=60_000;assert.equal(await sync.refresh(),false);
  assert.ok(sync.match(item));
  at=start+2*60*60_000+1;assert.equal(sync.match(item),null);
  fail=false;body={programmes:[{...programme,channelId:'unapproved'}]};
  assert.equal(await sync.refresh(),true);assert.equal(sync.match(item),null);
});
test('an unsupplied or invalid guide creates no network requests',async()=>{
  for(const guideUrl of ['','http://tv.example.com/guide.json','https://user:pass@tv.example.com/guide.json','https://127.0.0.1/guide']){
    const sync=createProgrammeSync({config:staticConfig,guideUrl,now:()=>start,fetchImpl:()=>assert.fail('unexpected fetch')});
    assert.equal(await sync.refresh(),false);
    assert.equal(sync.match(item),null);
  }
});
