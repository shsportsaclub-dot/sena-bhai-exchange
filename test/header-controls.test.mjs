import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=n=>readFileSync(new URL('../public/'+n,import.meta.url),'utf8');
const app=source('app.js'), html=source('index.html');
test('theme is in the header outside the sports drawer; profile summary exposes balance and avatar only',()=>{
  const header=html.match(/<header[^>]*>[\s\S]*?<\/header>/)[0];
  assert.match(header,/<\/details>[\s\S]*id="mc-theme"[\s\S]*id="wal"/);
  const summary=header.match(/id="wal"[^>]*>\s*<summary[^>]*>(.*?)<\/summary>/s)[1];
  assert.match(summary,/id="pts"/);
  assert.match(summary,/id="profile-initials"/);
  assert.match(summary,/id="profile-avatar-image"/);
  assert.doesNotMatch(summary,/id="(?:wallet-net|exp|uname)"/);
});
test('outside interaction dismisses the sports drawer but leaves interactions inside it alone',()=>{
  const fn=app.match(/function dismissSportDrawer\(event\)\{[^\n]*\}/)?.[0];
  assert.ok(fn,'sports drawer has an outside-dismiss handler');
  const inside={},outside={},drawer={open:true,contains:target=>target===inside};
  const ctx=vm.createContext({$:()=>drawer,inside,outside});
  vm.runInContext(fn+';dismissSportDrawer({target:inside});',ctx);
  assert.equal(drawer.open,true);
  vm.runInContext('dismissSportDrawer({target:outside});',ctx);
  assert.equal(drawer.open,false);
  assert.match(app,/document\.addEventListener\?\.\('pointerdown',dismissSportDrawer/);
});
test('profile initials handle names in any script and empty profiles',()=>{
  const fn=app.match(/function profileInitials\(name\)\{[^\n]*\}/)?.[0];
  assert.ok(fn,'profile has a two-character fallback');
  const ctx=vm.createContext({});
  vm.runInContext(fn,ctx);
  for(const [input,label] of [['Player One','PO'],['Hemanth','HE'],['  ','?'],['శివ కుమార్','శికు']]){
    assert.equal(vm.runInContext('profileInitials('+JSON.stringify(input)+')',ctx),label);
  }
});
test('sports navigation reuses original sport artwork, including an independent Kho Kho mark',()=>{
  const code=app.slice(app.indexOf('function nav()'),app.indexOf('const I =',app.indexOf('function nav()')));
  for(const id of ['football','volleyball','badminton','kho-kho','tennis']){
    assert.ok(code.includes("'"+id+"'"),id+' in the main sports bar');
  }
  assert.match(code,/sportMark\(/);
  assert.match(app,/'kho-kho':'<path/);
});
test('the borderless theme shortcut shows the current mode and labels the next action',()=>{
  const css=source('style.css');
  const button={setAttribute(k,v){this[k]=v;}};
  const fn=app.slice(app.indexOf('function setMatchTheme('),app.indexOf('const ls ='));
  const ctx=vm.createContext({$:()=>button,document:{},ls:{set(){}}});
  vm.runInContext(fn+"setMatchTheme('night')",ctx);
  assert.equal(button.textContent,'🌙');
  assert.equal(button['aria-label'],'Switch to Day mode');
  vm.runInContext("setMatchTheme('day')",ctx);
  assert.equal(button.textContent,'☀');
  assert.equal(button['aria-label'],'Switch to Night mode');
  const rules=css.match(/#hdr \.mc-theme\{([^}]+)\}/)?.[1]||'';
  assert.match(rules,/border:0/);
  assert.match(rules,/background:transparent/);
  assert.doesNotMatch(css,/\[data-match-theme=day\] \.mc-theme\{[^}]*background:/);
});
