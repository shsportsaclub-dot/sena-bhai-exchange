// Test helper only: stands in for The Odds API on a paid plan. Counts each odds call in a file and
// reports credits like the real provider (x-requests-remaining / x-requests-used). Keys starting "bad" are refused.
import {appendFileSync} from 'node:fs';
const spec=JSON.parse(process.env.SENA_TEST_ODDS||'null'), log=process.env.SENA_TEST_ODDS_LOG;
const real=globalThis.fetch;let used=1000;
globalThis.fetch=async(url,options)=>{
  const u=String(url);
  if(!u.startsWith('https://api.the-odds-api.com/'))return real(url,options);
  const key=options?.headers?.['x-api-key']||'';
  if(key.startsWith('bad'))return new Response('{"message":"invalid key"}',{status:401});
  const headers=()=>({'content-type':'application/json','x-requests-remaining':String(100000-used),'x-requests-used':String(used),'x-requests-last':'1'});
  if(/\/v4\/sports\/?$/.test(u))return new Response(JSON.stringify([{key:'cricket_big_bash',active:true}]),{status:200,headers:headers()});
  if(/\/events/.test(u))return new Response('[]',{status:200,headers:headers()});
  used++;if(log)appendFileSync(log,Date.now()+' '+u.split('/sports/')[1].split('/')[0]+' '+key.slice(-4)+'\n');
  const now=new Date(Date.now()-1000).toISOString().slice(0,19)+'Z';
  const side=(k,a,b)=>({key:k,last_update:now,outcomes:[{name:spec.home,price:a},{name:spec.away,price:b}]});
  const body=[{sport_key:'cricket_big_bash',home_team:spec.home,away_team:spec.away,commence_time:spec.time,
    bookmakers:[{key:'betfair_ex_uk',last_update:now,markets:[side('h2h',1.83,2.18),side('h2h_lay',1.86,2.24)]}]}];
  return new Response(JSON.stringify(body),{status:200,headers:headers()});
};
