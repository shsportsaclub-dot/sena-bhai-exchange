// Browser-test helper only: answers the exchange odds request locally with fixed Betfair-style
// Back/Lay prices for one fixture, so the UI check needs no odds subscription or network.
// Loaded with `node --import ./test/fixtures/odds-preload.mjs server.js` and SENA_TEST_ODDS set.
const spec=JSON.parse(process.env.SENA_TEST_ODDS||'null');
const real=globalThis.fetch;
if(spec)globalThis.fetch=async(url,options)=>{
  if(!String(url).startsWith('https://api.the-odds-api.com/'))return real(url,options);
  const now=new Date(Date.now()-1000).toISOString().slice(0,19)+'Z';
  const side=(key,a,b)=>({key,last_update:now,outcomes:[{name:spec.home,price:a},{name:spec.away,price:b}]});
  const body=[{sport_key:'cricket_big_bash',home_team:spec.home,away_team:spec.away,commence_time:spec.time,
    bookmakers:[{key:'betfair_ex_uk',last_update:now,markets:[side('h2h',1.83,2.18),side('h2h_lay',1.86,2.24)]}]}];
  return new Response(JSON.stringify(body),{status:200,headers:{'content-type':'application/json'}});
};
