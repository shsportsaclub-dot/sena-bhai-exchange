import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const app = readFileSync(new URL('../public/app.js', import.meta.url),'utf8');
const html = readFileSync(new URL('../public/index.html', import.meta.url),'utf8');
const css = readFileSync(new URL('../public/style.css', import.meta.url),'utf8');
test('top balance opens a native profile menu with separate net and sign out',()=>{
 assert.match(html,/<details[^>]*id="wal"[^>]*hidden/);
 for (const id of ['profile-net','account-signout','manage-accounts']) assert.match(html,new RegExp('id="'+id+'"'));
});
test('wallet renders net from settled wins less losses, not from balance or exposure',()=>{
 const body = app.slice(app.indexOf('function profileInitials(',app.indexOf('async function loadMe')),app.indexOf('const SCORE_BANNER_CODES'));
 const nodes=new Map();
 const env={ ls:{get:()=>null},HELPLINE:null,GUEST:false,window:{},ADM:null,management:()=>env.ME.role!=='user',
   pointSign:n=>(n<0?'−':n>0?'+':'')+Math.abs(n)+' pts',pointTone:n=>n>0?'pos':n<0?'neg':'neutral', $:k=>{if(!nodes.has(k)) nodes.set(k,{});return nodes.get(k);},fmt:n=>String(n),ME:{role:'super',name:'Owner',pts:900,exposure:50,won:120,lost:100}};
 const ctx=vm.createContext(env);vm.runInContext(body+'wallet()',ctx);
 assert.equal(nodes.get('#pts').hidden,true);
 assert.equal(nodes.get('#pts').textContent,'');
 assert.equal(nodes.get('#profile-balance').hidden,false);
 assert.equal(nodes.get('#profile-balance-label').textContent,'Super Admin balance');
 assert.equal(nodes.get('#profile-points').textContent,'Unlimited');
 assert.equal(nodes.get('#profile-net').textContent,'+20 pts');
 assert.equal(nodes.get('#profile-net').className,'pos');
 assert.equal(nodes.get('#manage-accounts').hidden,false);
 env.ME.role='admin';env.ADM={budget:600,users:[]};vm.runInContext('wallet()',ctx);
 assert.equal(nodes.get('#pts').hidden,true);
 assert.equal(nodes.get('#profile-balance-label').textContent,'Admin balance');
 assert.equal(nodes.get('#profile-points').textContent,'600');
 env.ME.role='user';env.ME.won=10; vm.runInContext('wallet()',ctx);
 assert.equal(nodes.get('#pts').hidden,false);
 assert.equal(nodes.get('#pts').textContent,'900');
 assert.equal(nodes.get('#profile-balance').hidden,false);
 assert.equal(nodes.get('#profile-net').textContent,'−90 pts');
 assert.equal(nodes.get('#profile-net').className,'neg');
 assert.equal(nodes.get('#manage-accounts').hidden,true);
 env.ME.won=100;vm.runInContext('wallet()',ctx);
 assert.equal(nodes.get('#profile-net').textContent,'0 pts');
 assert.equal(nodes.get('#profile-net').className,'neutral');
});
test('profile logout invokes existing sign-out and admin shortcut is role-gated',()=>{
 assert.match(app,/#account-signout'\)\.onclick[\s\S]{0,220}logout\(\)/);
 assert.match(app,/#manage-accounts'\)\.onclick[\s\S]{0,220}go\('admin'\)/);
 assert.match(app,/id="user-accounts"/);
});

test('the Super Admin own account and distribution screen do not render a numeric wallet',()=>{
 const start=app.indexOf('function boardV()');
 const end=app.indexOf('function rulesV()',start);
 const ctx=vm.createContext({ME:{role:'super',id:'owner',name:'Owner',pts:54321,won:0,lost:0},BOARD:[],fmt:String,esc:String,passwordInput:()=>''});
 vm.runInContext(app.slice(start,end),ctx);
 assert.doesNotMatch(vm.runInContext('boardV()',ctx),/54321|My points/);
 assert.doesNotMatch(app,/My remaining allocation/);
});

test('Admin sees exact selected team and points from an owned-player history',()=>{
 const ctx=vm.createContext({ME:{role:'admin'},management:()=>true,ADM:{users:[{id:'player1',name:'Ramu',role:'user'}]},HISTORY:{uid:'player1',bets:[{uid:'player1',match:'India vs Sri Lanka',runner:'India',kind:'back',stake:120,rate:1.8}],loaded:true},esc:String,fmt:String});
 vm.runInContext(app.slice(app.indexOf('function historyV()'),app.indexOf('async function admin()')),ctx);
 const markup=vm.runInContext('historyV()',ctx);
 assert.match(markup,/Player Bet History/);
 assert.match(markup,/player1.*Ramu/);
 assert.match(markup,/BACK India/);
 assert.match(markup,/120/);
 assert.doesNotMatch(markup,/All player IDs/);
 assert.match(app,/data-history-player=/);
 vm.runInContext("ME.role='super'",ctx);
 assert.equal(vm.runInContext('historyV()',ctx),'');
});

test('normal logout keeps this phone verified; only explicit forget clears it',()=>{
 const nodes=new Map(), values=new Map([['dev','verified-device-id']]);
 let calls=0;
 const ctx=vm.createContext({ME:{role:'user'},$:(id)=>{if(!nodes.has(id))nodes.set(id,{});return nodes.get(id);},ls:{set:(key,value)=>values.set(key,value)},logout:()=>calls++});
 const bind=app.slice(app.indexOf("  if($('#profile-photo-status'))",app.indexOf('function start()')),app.indexOf("  $('#manage-accounts').onclick",app.indexOf('function start()')));
 vm.runInContext(bind,ctx);
 nodes.get('#account-signout').onclick();
 assert.equal(values.get('dev'),'verified-device-id','ordinary logout must not discard verified device');
 assert.equal(calls,1);
 assert.match(html,/id="account-forget-device"[^>]*hidden/);
 nodes.get('#account-forget-device').onclick();
 assert.equal(values.get('dev'),null);
 assert.equal(calls,2);
});
