import test from 'node:test';
import assert from 'node:assert/strict';
import { makeExchangeOdds } from '../exchange-odds.mjs';

const start='2026-12-21T07:30:00Z', now=Date.parse(start);
const match={time:'2026-12-21T07:30:00',teams:[{n:'Kuwait'},{n:'Nepal'}],started:true};
const source=(when=start)=>[{home_team:' Nepal ',away_team:'Kuwait',commence_time:start,bookmakers:[{key:'example_exchange',last_update:when,markets:[
  {key:'h2h',outcomes:[{name:'Kuwait',price:2.05},{name:'Nepal',price:1.90}]},
  {key:'h2h_lay',outcomes:[{name:'Nepal',price:1.93},{name:'Kuwait',price:2.10}]}
]}]}];
const settings={url:'https://odds.example.com/odds',exchangeKey:'example_exchange',now:()=>now};
const cache=async data=>{const f=makeExchangeOdds({...settings,fetchImpl:async()=>new Response(JSON.stringify(data))});await f.refresh();return f;};
test('external odds uses exact unambiguous fixture, paired markets from one exchange and freshness on read',async()=>{
  const f=await cache(source());
  assert.deepEqual(f.resolve(match,[match]).market.run,[{n:'Kuwait',b:[2.05],l:[2.1]},{n:'Nepal',b:[1.9],l:[1.93]}]);
  assert.equal(f.resolve(match,[match],now+60_000),null);
  assert.equal(f.resolve(match,[match],now-1),null);
  assert.equal(f.resolve(match,[match,{...match}]),null);
  const wrong={...match,time:'2026-12-21T07:31:00'};
  assert.equal(f.resolve(wrong,[wrong]),null);
  for(const input of [[],source('2026-12-21T07:00:00Z'),[...source(),...source()],source().map(e=>({...e,bookmakers:e.bookmakers.map(b=>({...b,markets:[b.markets[0]]}))}))]) {
    const missing=await cache(input);
    assert.equal(missing.enabled,true);
    assert.equal(missing.resolve(match,[match]),null);
  }
});
test('unset feed stays off and query credentials never trigger remote requests',async()=>{
  assert.equal(makeExchangeOdds().enabled,false);
  const f=makeExchangeOdds({...settings,url:settings.url+'?apiKey=bad',fetchImpl:()=>assert.fail('must not fetch')});
  assert.equal(f.enabled,true);
  assert.equal(await f.refresh(),false);
  assert.equal(f.resolve(match,[match]),null);
});
