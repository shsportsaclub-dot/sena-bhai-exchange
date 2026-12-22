import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8'),css=readFileSync(new URL('../public/style.css',import.meta.url),'utf8');
const doc={querySelectorAll:()=>[]}, ctx=vm.createContext({Date,Intl,document:doc,esc:s=>String(s??'').replaceAll('<','&lt;'),isClosed:m=>!!(m.ended||m.marketClosed)});
vm.runInContext(app.slice(app.indexOf('function mcTime('),app.indexOf('function mcLeague(')),ctx);
const t=Date.parse('2026-12-22T08:15:00Z'),match={id:'m',time:'2026-12-22T08:15:00',started:false};
test('countdown appears within exactly four hours; later, passed, unknown and date-only times never show a timer',()=>{
 assert.equal(ctx.countdownText(t,t-4*3600e3),'04:00:00');
 assert.equal(ctx.countdownText(t,t-4*3600e3-1),null);
 assert.equal(ctx.countdownText(t,t-3661000),'01:01:01');
 assert.equal(ctx.countdownText(t,t-1),'00:00:01');
 assert.equal(ctx.countdownText(t,t),null);
 assert.equal(ctx.countdownText(t,t+1),null);
 assert.equal(ctx.countdownText(NaN,t),null);
 assert.equal(ctx.matchStartAt(match),t);
 assert.equal(ctx.matchStartAt({time:'2026-12-22T13:45:00+05:30'}),t);
 assert.ok(Number.isNaN(ctx.matchStartAt({time:'2026-12-22'})));
});
test('upcoming card shows scheduled India date/time on the left and countdown on the right',()=>{
 const near=ctx.upcomingScheduleMeta(match,t-1800e3), far=ctx.upcomingScheduleMeta(match,t-6*3600e3);
 assert.match(near,/class="schedule-start"[\s\S]*22 Dec[\s\S]*1:45\s*PM IST[\s\S]*class="match-countdown"[^>]*data-start-at="[0-9]+"[^>]*>[\s\S]*00:30:00/);
 assert.match(far,/data-start-at="[0-9]+" hidden/);
 for(const flag of ['started','live','ended','marketClosed'])assert.equal(ctx.upcomingScheduleMeta({...match,[flag]:true},t-1000),'');
 assert.doesNotMatch(ctx.upcomingScheduleMeta({time:'2026-12-22'},t-1000),/data-start-at|12:00\s*AM/);
 assert.match(css,/\.match-schedule\s*\{[^}]*justify-content:space-between/);
});
test('live clock updates text and visibility in place without redrawing cards',()=>{
 const label={textContent:''};const el={dataset:{startAt:String(t)},hidden:true,querySelector:()=>label};doc.querySelectorAll=()=>[el];
 ctx.updateMatchCountdowns(t-4*3600e3-1);assert.equal(el.hidden,true);
 ctx.updateMatchCountdowns(t-4*3600e3);assert.equal(el.hidden,false);assert.equal(label.textContent,'04:00:00');
 ctx.updateMatchCountdowns(t-5000);assert.equal(label.textContent,'00:00:05');
 ctx.updateMatchCountdowns(t);assert.equal(el.hidden,true);
});
