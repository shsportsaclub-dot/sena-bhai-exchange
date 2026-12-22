import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {scoreMetrics,selectCompactPrices,formatCompactPrice} from '../public/compact-score.mjs';

const src=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const part=(from,to)=>src.slice(src.indexOf(from),src.indexOf(to));
const fixture={id:'fixture-1',fmt:'T20',teams:[{n:'Team A'},{n:'Team B'}],oddsSource:'exchange',markets:[]};
const render=(fields,guest=false)=>{
 const ctx=vm.createContext({CUR:{...fixture,...fields},GUEST:guest,ME:guest?null:{role:'user',pts:0},st:{tv:false},MINE:[],matchOddsRefresh:null,oddsChangeNoticeId:null,
  esc:s=>String(s??'').replaceAll('<','&lt;'),fmt:String,isResult:()=>false,line:()=>'',scoreBannerHTML:()=>'',mcLogo:()=>'',mcKey:s=>s,scoreMetrics,selectCompactPrices,formatCompactPrice,ballTimelineV:()=>'',matchOutcomePreview:()=>[],teamOutcomePanel:()=>'',matchReceipts:()=>'',matchTvDock:()=>''});
 vm.runInContext('const isClosed=m=>!!(m?.ended||m?.marketClosed);',ctx);
 return vm.runInContext(part('function mcTime(','function mcLeague(')+part('const freshExchange =','function mcTeamPair(')+part('function sbar(','function px(')+part('function matchOddsStatus(','async function refreshMatchOdds(')+part('function reviewOdds(','function teamOutcomePanel(')+part('function match()','const pointSign =')+'\nmatch()',ctx);
};
test('paused Match Odds use one quiet placeholder below each name and no fake grid',()=>{
 for(const fields of [{},{susp:true},{susp:true,rateSuspended:true}]){
  const html=render(fields);
  assert.match(html,fields.susp?/Match Odds · Suspended/:/Match Odds · No live rates/);
  for(const name of ['Team A','Team B']) assert.match(html,new RegExp('title="'+name+'">[^<]*</strong>\\s*<small class="score-no-price"[^>]*>—'));
  assert.doesNotMatch(html,/<table|slipOpen/);
 }
 assert.doesNotMatch(render({fmt:'Test'}),/<table|slipOpen/);
});
test('during a management suspension, only the exact teams’ verified compact prices are visible',()=>{
 const now=Date.now(),q={susp:true,rateSuspended:true,oddsAvailable:true,oddsExpiresAt:now+50000,
  marketOdds:{updatedAt:now,expiresAt:now+50000,runners:[{name:'Team A',back:1.81,lay:1.85},{name:'Team B',back:2.05,lay:2.09}]}};
 const html=render(q);
 assert.match(html,/title="Team A">[^<]*<\/strong>[\s\S]*?>B 1\.81<[\s\S]*?>L 1\.85<[\s\S]*?title="Team B">[^<]*<\/strong>[\s\S]*?>B 2\.05<[\s\S]*?>L 2\.09</,'same prices as the Match Odds table');
 assert.doesNotMatch(html,/<table|slipOpen/);
 assert.doesNotMatch(render({...q,oddsExpiresAt:now-1}),/B 1\.81|L 2\.09/);
 assert.doesNotMatch(render(q,true),/B 1\.81|L 2\.09/);
});
test('finished matches stay closed and do not show the suspended panel',()=>{
 const html=render({ended:true,susp:true});
 assert.match(html,/Odds closed/);
 assert.doesNotMatch(html,/Match Odds|Suspended/);
});
