import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {test} from 'node:test';

const src=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const part=(from,to)=>src.slice(src.indexOf(from),src.indexOf(to));
const fixture={id:'fixture-1',fmt:'T20',teams:[{n:'Team A'},{n:'Team B'}],oddsSource:'exchange',markets:[]};
const render=(fields,guest=false)=>{
 const ctx=vm.createContext({CUR:{...fixture,...fields},GUEST:guest,ME:guest?null:{role:'user',pts:0},st:{tv:false},MINE:[],matchOddsRefresh:null,oddsChangeNoticeId:null,
  esc:s=>String(s??'').replaceAll('<','&lt;'),fmt:String,isResult:()=>false,line:()=>'',scoreBannerHTML:()=>'',sbar:()=>'',ballTimelineV:()=>'',matchOutcomePreview:()=>[],teamOutcomePanel:()=>'',matchReceipts:()=>'',matchTvDock:()=>''});
 vm.runInContext('const isClosed=m=>!!(m?.ended||m?.marketClosed);',ctx);
 return vm.runInContext(part('const freshExchange =','function mcQuote(')+part('function matchOddsStatus(','async function refreshMatchOdds(')+part('function reviewOdds(','function teamOutcomePanel(')+part('function match()','const pointSign =')+'\nmatch()',ctx);
};
test('missing or suspended Match Odds keep both named Back/Lay rows visible as non-interactive dashes',()=>{
 for(const fields of [{},{susp:true},{susp:true,rateSuspended:true},{fmt:'Test'}]){
  const html=render(fields);
  assert.match(html,/Match Odds[\s\S]*Suspended[\s\S]*Back[\s\S]*Lay/);
  for(const row of ['Team A','Team B']) assert.match(html,new RegExp(row+'</th><td class="bk">—</td><td class="ly">—</td>'));
  assert.doesNotMatch(html,/slipOpen/);
 }
});
test('verified quotes on a management suspension are read only; expired values never display',()=>{
 const now=Date.now(),q={susp:true,rateSuspended:true,oddsAvailable:true,oddsExpiresAt:now+50000,
  marketOdds:{runners:[{name:'Team A',back:1.81,lay:1.85},{name:'Team B',back:2.05,lay:2.09}]}};
 assert.match(render(q),/Team A<\/th><td class="bk">1\.81<\/td><td class="ly">1\.85/);
 assert.doesNotMatch(render(q),/slipOpen/);
 assert.doesNotMatch(render({...q,oddsExpiresAt:now-1}),/1\.81/);
 assert.doesNotMatch(render(q,true),/1\.81/);
});
test('finished matches stay closed and do not show the suspended panel',()=>{
 const html=render({ended:true,susp:true});
 assert.match(html,/Odds closed/);
 assert.doesNotMatch(html,/Match Odds|Suspended/);
});
