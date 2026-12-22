// Test helper only: stands in for Sportbex (trial address with a key header, and a paid address with no key).
// Shapes copied from the real trial answers seen on Dec 22, 2026. Keys starting "bad" are refused. Each call is logged.
import {appendFileSync,readFileSync} from 'node:fs';
const spec=JSON.parse(process.env.SENA_TEST_SPORTBEX||'null'), log=process.env.SENA_TEST_SPORTBEX_LOG;
const real=globalThis.fetch;
const json=(b,s=200)=>new Response(JSON.stringify(b),{status:s,headers:{'content-type':'application/json'}});
globalThis.fetch=async(url,options={})=>{
  const u=new URL(String(url));
  // Stand-ins for the extra odds companies: OddsPapi (key check only) and the Fancy Odds sandbox (one in-play match)
  if(u.hostname==='api.oddspapi.io')return u.pathname==='/v4/sports'?json([{sportId:27,slug:'cricket',name:'Cricket'}]):json([]);
  if(u.hostname==='api-sandbox.fancyodds.live'){
    if(u.pathname==='/v1/events')return json({events:spec?[{id:'ev777',name:spec.home+' v '+spec.away,sport:'cricket',state:'inplay'}]:[]});
    if(u.pathname==='/v1/events/ev777')return json({event:{id:'ev777',name:spec.home+' v '+spec.away,markets:[
      {id:'fo1',name:'12 over runs '+(spec.code||'HOME'),type:'fancy',format:'line',status:'OPEN',runners:[{name:'12 over runs',status:'OPEN',back:[{price:96,size:100}],lay:[{price:95,size:100}]}]},
      {id:'bm1',name:'Bookmaker',type:'bookmaker',format:'rate',status:'OPEN',runners:[{name:spec.home,status:'OPEN',back:[{price:40,size:1e5}],lay:[{price:44,size:1e5}]},{name:spec.away,status:'OPEN',back:[{price:220,size:1e5}],lay:[{price:240,size:1e5}]}]}]}});
    return json({error:'not found'},404);
  }
  if(u.hostname!=='trial-api.sportbex.com'&&u.hostname!=='sportbex-paid.test')return real(url,options);
  const key=options.headers?.['sportbex-api-key']||'';
  if(log)appendFileSync(log,u.pathname+' '+(key?key.slice(-4):'-')+'\n');
  if(u.hostname==='trial-api.sportbex.com'&&(!key||key.startsWith('bad')))return json({status:false,message:'Invalid API key'},401);
  {let limited=false;try{limited=!!process.env.SENA_TEST_SPORTBEX_STATE&&readFileSync(process.env.SENA_TEST_SPORTBEX_STATE,'utf8').trim()==='RATELIMIT';}catch{}
   if(limited&&u.hostname==='trial-api.sportbex.com')return new Response('{"message":"Too many requests"}',{status:429,headers:{'content-type':'application/json','retry-after':'2'}});}
  const p=u.pathname;
  if(p==='/api/betfair/competition-list/4')return json([{competition:{id:'10957170',name:'Vijay Hazare Trophy'},competitionRegion:'IND',marketCount:39}]);
  if(p==='/api/betfair/event-list/4/10957170')return json([{event:{id:'777',name:spec.home+' v '+spec.away,countryCode:'GB',timezone:'GMT',openDate:spec.time},isPremiumActive:'1',marketCount:3}]);
  if(p==='/api/betfair/market-all-list/777')return json([
    {marketId:'1.5',marketName:'Tied Match',event:{id:'777',openDate:spec.time},runners:[{selectionId:1,runnerName:'Yes'},{selectionId:2,runnerName:'No'}]},
    {marketId:'1.9',competition:{id:'10957170'},event:{id:'777',name:spec.home+' v '+spec.away,openDate:spec.time},eventType:{id:'4',name:'Cricket'},marketName:'Match Odds',
     runners:[{selectionId:11,runnerName:spec.home,handicap:0,sortPriority:1},{selectionId:22,runnerName:spec.away,handicap:0,sortPriority:2}],marketStartTime:spec.time}]);
  if(p==='/api/betfair/listMarketBook'){
    const ids=JSON.parse(options.body).marketIds;
    let paused=false;try{paused=!!process.env.SENA_TEST_SPORTBEX_STATE&&readFileSync(process.env.SENA_TEST_SPORTBEX_STATE,'utf8').trim()==='SUSPENDED';}catch{}
    if(paused&&ids==='1.9')return json({status:true,data:[{marketId:'1.9',status:'SUSPENDED',inplay:true,runners:[{selectionId:11,status:'ACTIVE',ex:{availableToBack:[],availableToLay:[]}},{selectionId:22,status:'ACTIVE',ex:{availableToBack:[],availableToLay:[]}}]}]});
    return json({status:true,data:ids==='1.9'?[{marketId:'1.9',isMarketDataDelayed:false,status:'OPEN',inplay:true,numberOfRunners:2,runners:[
      {selectionId:11,status:'ACTIVE',ex:{availableToBack:[{price:1.27,size:4388},{price:1.26,size:100}],availableToLay:[{price:1.28,size:10706},{price:1.29,size:5}]}},
      {selectionId:22,status:'ACTIVE',ex:{availableToBack:[{price:4.6,size:103},{price:4.5,size:3719}],availableToLay:[{price:4.7,size:81},{price:4.8,size:1130}]}}]}]:[]});
  }
  if(p==='/api/betfair/fancy-bookmaker-odds/777')return json({bookmaker:[{mid:'9001',mname:'Bookmaker',sid:'1',nat:spec.home,b1:'45',bs1:'100',l1:'48',ls1:'100',s:'ACTIVE'},{mid:'9001',mname:'Bookmaker',sid:'2',nat:spec.away,b1:'190',bs1:'100',l1:'210',ls1:'100',s:'ACTIVE'}],fancy:[
    {RunnerName:'6 over runs '+(spec.code||'HOME'),LayPrice1:'48',LaySize1:'100',BackPrice1:'49',BackSize1:'100',GameStatus:'',SelectionId:'301',gtype:'session'},
    JSON.stringify({RunnerName:'10 over runs '+(spec.code||'HOME'),LayPrice1:'79',LaySize1:'110',BackPrice1:'79',BackSize1:'90',GameStatus:'',SelectionId:'302',gtype:'session'}),
    {RunnerName:'20 over runs '+(spec.code||'HOME'),LayPrice1:'0',LaySize1:'0',BackPrice1:'0',BackSize1:'0',GameStatus:'Ball Running',SelectionId:'303',gtype:'session'},
    {RunnerName:'Fall of 1st wkt '+(spec.code||'HOME'),LayPrice1:'31',LaySize1:'100',BackPrice1:'32',BackSize1:'100',GameStatus:'',SelectionId:'304',gtype:'session'}]});
  return json({status:false},404);
};
