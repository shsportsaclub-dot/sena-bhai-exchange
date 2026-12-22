import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {test} from 'node:test';

const src=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const fn=src.slice(src.indexOf('function creasePanel('),src.indexOf('function px('));
const ctx=vm.createContext({esc:s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;'),isClosed:m=>!!(m?.ended||m?.marketClosed)});
vm.runInContext(fn,ctx);
const live={started:true,fmt:'t20',inn:1,batFirst:0,teams:[{n:'Philippines',s:'PHI'},{n:'Thailand',s:'THAI'}],
 batters:[{name:'Nopphon Senamontree',r:1,b:1,f:0,x:0,sr:100,s:false},{name:'Yodsak Saranonnakkun',r:0,b:11,f:0,x:0,sr:0,s:true}],
 bowler:{name:'Daniel Smith',o:2.3,r:10,w:3},
 recentOvers:[{over:4,balls:['0','wd','0','0','0','0','0'],score:'12-3'},{over:5,balls:['wk','1','0','wd'],score:'14-4'}]};
const text=html=>html.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').replace(/ ,/g,',').replace(/, /g,',').trim();

test('batting side is on the LEFT with the green light, bowling side on the RIGHT',()=>{
 const html=ctx.creasePanel(live);
 const bat=html.indexOf('crease-bat'),bowl=html.indexOf('crease-bowl');
 assert.ok(bat>0&&bowl>bat,'batting column comes first');
 assert.match(html.slice(bat,bowl),/class="bat-light"[^>]*aria-label="Batting now"[\s\S]*THAI/);
 assert.match(html.slice(bowl),/PHI/);
 assert.doesNotMatch(html.slice(bowl),/bat-light/);
});

test('striker first: name runs (balls) 4s 6s SR, then the other batter; bowler runs/wickets (overs)',()=>{
 const t=text(ctx.creasePanel(live));
 assert.match(t,/Yodsak Saranonnakkun \* 0 \(11\) 4s 0 · 6s 0 · SR 0\.00 Nopphon Senamontree 1 \(1\) 4s 0 · 6s 0 · SR 100\.00/);
 assert.match(t,/Daniel Smith 10\/3 \(2\.3\)/);
});

test('last two overs with the team score after each: 0,wd,0,0,0,0,0 (12-3) | wk,1,0,wd (14-4)',()=>{
 const t=text(ctx.creasePanel(live));
 assert.match(t,/0,wd,0,0,0,0,0 \(12-3\) \| wk,1,0,wd \(14-4\)/);
 const html=ctx.creasePanel(live);
 assert.match(html,/<i class="ov-wk">wk<\/i>/);
 assert.match(html,/<i class="ov-ex">wd<\/i>/);
});

test('first innings: the team batting first is the batting side',()=>{
 const t=text(ctx.creasePanel({...live,inn:0}));
 assert.match(t,/^PHI Batting/);
});

test('strike rate is worked out when the feed gives none, and names are escaped',()=>{
 const t=text(ctx.creasePanel({...live,batters:[{name:'A <b>',r:9,b:6,s:true}]}));
 assert.match(t,/A &lt;b> \* 9 \(6\) 4s 0 · 6s 0 · SR 150\.00/);
});

test('no panel before the start, after the result, or for a Test',()=>{
 assert.equal(ctx.creasePanel({...live,started:false}),'');
 assert.equal(ctx.creasePanel({...live,ended:true}),'');
 assert.equal(ctx.creasePanel({...live,fmt:'Test'}),'');
 assert.equal(ctx.creasePanel({...live,batters:[],bowler:null,recentOvers:[]}),'');
});
