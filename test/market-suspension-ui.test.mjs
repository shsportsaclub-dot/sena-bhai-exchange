import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {scoreMetrics,selectCompactPrices,formatCompactPrice} from '../public/compact-score.mjs';

const src=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const css=readFileSync(new URL('../public/style.css',import.meta.url),'utf8');
const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
const part=(from,to)=>src.slice(src.indexOf(from),src.indexOf(to));
const fixture={id:'fixture-1',fmt:'T20',teams:[{n:'Team A'},{n:'Team B'}],oddsSource:'exchange',markets:[]};
const render=fields=>{
 const ctx=vm.createContext({CUR:{...fixture,...fields},GUEST:false,ME:{role:'user',pts:0},st:{tv:false},MINE:[],matchOddsRefresh:null,oddsChangeNoticeId:null,
  esc:s=>String(s??'').replaceAll('<','&lt;'),fmt:String,isResult:()=>false,line:()=>'',scoreBannerHTML:()=>'',mcLogo:()=>'',mcKey:s=>s,scoreMetrics,selectCompactPrices,formatCompactPrice,ballTimelineV:()=>'',matchOutcomePreview:()=>[],teamOutcomePanel:()=>'',matchReceipts:()=>'',matchTvDock:()=>''});
 vm.runInContext('const isClosed=m=>!!(m?.ended||m?.marketClosed);',ctx);
 return vm.runInContext(part('function mcTime(','function mcLeague(')+part('const freshExchange =','function mcTeamPair(')+part('function sbar(','function px(')+part('function matchOddsStatus(','async function refreshMatchOdds(')+part('function match()','const pointSign =')+'\nmatch()',ctx);
};
test('an automatic suspension shows SUSPENDED with its reason, on the panel and under each team, and nothing can be pressed',()=>{
 for(const [reason,label,note] of [['BALL_RUNNING','Ball running',/Ball running/],['WICKET','Wicket',/Wicket/],['REVIEW','Third umpire review',/review/],['RAIN','Rain / weather stoppage',/rain/],['TECHNICAL','Technical issue',/returned in full/]]){
  const page=render({susp:true,marketState:{status:'SUSPENDED',reason,label}});
  assert.match(page,/data-market-status="SUSPENDED"/);
  assert.match(page,new RegExp('data-suspend-reason="'+reason+'"'));
  assert.doesNotMatch(page,/Refresh match odds/,'no odds refresh while the market is held');
  assert.match(page,new RegExp('<span class="susp-reason">'+label.replace('/','\\/')+'</span>'));
  assert.match(page,note);
  for(const name of ['Team A','Team B'])assert.match(page,new RegExp('title="'+name+'">[^<]*</strong>\\s*<small class="score-no-price susp-px"[^>]*>SUSPENDED'));
  assert.doesNotMatch(page,/slipOpen|<table/);
 }
});
test('without an automatic suspension the quiet placeholder stays as before',()=>{
 const page=render({susp:true});
 assert.doesNotMatch(page,/susp-px/);
});
test('the red technical notice bar sits under the header, scrolls, and has Day and Night styles',()=>{
 assert.match(html,/<\/header>\n<div id="tech-ticker" class="tech-ticker" role="alert"[^>]*hidden><span id="tech-ticker-text"><\/span><\/div>/);
 assert.match(css,/\.tech-ticker\{[^}]*background:#b91c1c/);
 assert.match(css,/@keyframes techTicker/);
 assert.match(css,/\[data-match-theme=day\] \.tech-ticker\{/);
 assert.match(css,/prefers-reduced-motion:reduce\)\{\.tech-ticker/);
 const nodes={'#tech-ticker':{hidden:true,classList:{toggle(){}}},'#tech-ticker-text':{textContent:'',style:{}}};
 const ctx=vm.createContext({$:q=>nodes[q],ME:{role:'user'},GUEST:false});
 vm.runInContext(part('let TECH_ALERTS=[]','async function loadTechAlerts(')+';paintTechTicker([{active:true,message:"Technical issue on A v B"},{active:false,message:"C v D resolved"}]);',ctx);
 assert.equal(nodes['#tech-ticker'].hidden,false);
 assert.equal(nodes['#tech-ticker-text'].textContent,'⚠ Technical issue on A v B     •     ✓ C v D resolved');
 vm.runInContext('paintTechTicker([])',ctx);
 assert.equal(nodes['#tech-ticker'].hidden,true);
});
