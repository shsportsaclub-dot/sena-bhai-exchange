import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const app = readFileSync(new URL('../public/app.js', import.meta.url),'utf8');
const html = readFileSync(new URL('../public/index.html', import.meta.url),'utf8');
const css = readFileSync(new URL('../public/style.css', import.meta.url),'utf8');
test('top balance opens a native profile menu with separate net and sign out',()=>{
 assert.match(html,/<details[^>]*id="wal"[^>]*hidden/);
 for (const id of ['wallet-net','account-signout','manage-accounts']) assert.match(html,new RegExp('id="'+id+'"'));
 assert.match(css,/#wallet-net\.pos\{color:var\(--ok\)\}/); assert.match(css,/#wallet-net\.neg\{color:var\(--bad\)\}/);
});
test('wallet renders net from settled wins less losses, not from balance or exposure',()=>{
 const body = app.slice(app.indexOf('function wallet() {',app.indexOf('async function loadMe')),app.indexOf('function flash'));
 const nodes=new Map();
 const env={ $:k=>{if(!nodes.has(k)) nodes.set(k,{});return nodes.get(k);},fmt:n=>String(n),ME:{role:'super',name:'Owner',pts:900,exposure:50,won:120,lost:100}};
 const ctx=vm.createContext(env);vm.runInContext(body+'wallet()',ctx);
 assert.equal(nodes.get('#pts').textContent,'900');
 assert.equal(nodes.get('#wallet-net').textContent,'Net +20');
 assert.equal(nodes.get('#wallet-net').className,'pos');
 assert.equal(nodes.get('#manage-accounts').hidden,false);
 env.ME.role='user';env.ME.won=10; vm.runInContext('wallet()',ctx);
 assert.equal(nodes.get('#wallet-net').textContent,'Net -90');
 assert.equal(nodes.get('#wallet-net').className,'neg');
 assert.equal(nodes.get('#manage-accounts').hidden,true);
 env.ME.won=100;vm.runInContext('wallet()',ctx);
 assert.equal(nodes.get('#wallet-net').textContent,'Net 0');
 assert.equal(nodes.get('#wallet-net').className,'');
});
test('profile logout invokes existing sign-out and admin shortcut is role-gated',()=>{
 assert.match(app,/#account-signout'\)\.onclick[\s\S]{0,220}logout\(\)/);
 assert.match(app,/#manage-accounts'\)\.onclick[\s\S]{0,220}go\('admin'\)/);
 assert.match(app,/id="user-accounts"/);
});
 test('guest enters Cricket by default with other sports labeled when unavailable',()=>{const guest=app.slice(app.indexOf('function showGuest'),app.indexOf('function logout'));assert.match(guest,/select\('cricket'\);\s*}/);assert.match(guest,/Football \/ Soccer/);assert.match(guest,/No feed connected for this sport/);assert.match(guest,/data-guest-match/);});
