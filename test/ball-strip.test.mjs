import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const css=readFileSync(new URL('../public/style.css',import.meta.url),'utf8');
const context=vm.createContext({esc:s=>String(s??'').replaceAll('<','&lt;'),document:{addEventListener(){}},window:{matchMedia:()=>({matches:false})}});
vm.runInContext(app.slice(app.indexOf('function ballTimelineV('),app.indexOf('function matchOddsStatus(')),context);
const fixture={id:'m',started:true,ballTimeline:Array.from({length:8},(_,i)=>({inning:1,over:i+1,complete:i!==7,balls:[{label:i+'.1',result:i===7?'W':'4',code:i===7?'out':'four'}]}))};
test('one horizontal ball strip contains all chronological overs, without stacked or collapsed history',()=>{
 const markup=context.ballTimelineV(fixture);
 assert.equal((markup.match(/data-timeline-match=/g)||[]).length,1);
 assert.match(markup,/class="ball-timeline"[^>]*tabindex="0"/);
 assert.match(markup,/Over 1[\s\S]*Over 8[\s\S]*>W</);
 assert.doesNotMatch(markup,/<details|<h3>|<h4>|<p class="timeline-end"/);
 assert.match(css,/\.ball-timeline\s*\{[^}]*overflow-x:auto/);
 assert.match(css,/\.ball-timeline\s*\{[^}]*flex-wrap:nowrap/);
 assert.match(css,/\.timeline-over\s*\{[^}]*flex-wrap:nowrap/);
});
test('when full delivery history is missing, only actual recent over data is used in the same strip',()=>{
 const markup=context.ballTimelineV({id:'m',started:true,recentOvers:[{over:4,balls:['0','wd','6'],score:'12-3'}]});
 assert.match(markup,/Over 4[\s\S]*>0<[\s\S]*>wd<[\s\S]*>6<[\s\S]*12-3/);
 assert.doesNotMatch(markup,/No verified deliveries/);
});
test('opening follows latest ball, refresh preserves older-over position, and new deliveries advance only from the tail',()=>{
 const mk=(mid='m',left=0,width=900)=>({dataset:{timelineMatch:mid},scrollLeft:left,scrollWidth:width,clientWidth:300,scrollTo(o){this.scrolled=o;this.scrollLeft=o.left;},classList:{add(){},remove(){}}});
 const first=mk();context.restoreBallTimeline(first,null);assert.equal(first.scrollLeft,600);
 const old=mk('m',180),next=mk('m',0,960);context.restoreBallTimeline(next,context.captureBallTimeline(old));
 assert.equal(next.scrollLeft,180);assert.equal(next.scrolled,undefined);
 const tail=mk('m',600),grown=mk('m',0,960);context.restoreBallTimeline(grown,context.captureBallTimeline(tail));assert.equal(grown.scrollLeft,660);assert.equal(grown.scrolled.behavior,'smooth');
 const other=mk('new',0,1100);context.restoreBallTimeline(other,context.captureBallTimeline(old));assert.equal(other.scrollLeft,800);
});
test('mouse dragging scrolls horizontally and survives a same-match refresh; touch scroll is left native',()=>{
 const mk=()=>({dataset:{timelineMatch:'m'},scrollLeft:200,scrollWidth:900,clientWidth:300,classList:{add(){},remove(){}}});
 let el=mk(),prevented=0;context.document.querySelector=()=>el;
 const e={pointerType:'mouse',button:0,pointerId:1,clientX:200,target:{closest:()=>el},preventDefault:()=>prevented++};
 context.startBallTimelineDrag(e);
 context.moveBallTimelineDrag({...e,clientX:120});assert.equal(el.scrollLeft,280);
 const saved=context.captureBallTimeline(el);assert.equal(saved.dragging,true);
 el=mk();context.restoreBallTimeline(el,saved);assert.equal(el.scrollLeft,280);
 context.moveBallTimelineDrag({...e,clientX:100});assert.equal(el.scrollLeft,300);
 context.endBallTimelineDrag(e);assert.equal(context.captureBallTimeline(el).dragging,false);
 const before=prevented;context.startBallTimelineDrag({...e,pointerType:'touch'});assert.equal(prevented,before);
});
test('timeline is directly after the scoreboard on player and staff match views, before the remaining panels',()=>{
 const player=app.slice(app.indexOf('function match()'),app.indexOf('function match()',app.indexOf('function match()')+1)>0?app.indexOf('function match()',app.indexOf('function match()')+1):app.indexOf('function match()')+2500);
 assert.match(player,/sbar\(m,true\)\) \+ \(.*ballTimelineV\(m\).*\) \+ creasePanel\(m\)/);
 const staff=app.slice(app.indexOf('function reviewLivePanel('),app.indexOf('const reviewClock'));
 assert.match(staff,/\$\{board\}\$\{ballTimelineV\(detail\)\}/);
 assert.equal((staff.match(/ballTimelineV\(detail\)/g)||[]).length,1);
});
