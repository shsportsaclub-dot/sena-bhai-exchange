import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import * as slots from '../public/guest-slots.mjs';
import * as rates from '../public/rates.mjs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8').replace(/^import .*;$/gm, '');
function openApp(search, storedToken, fetch) {
  const elements = new Map();
  const get = id => {
    if (!elements.has(id)) elements.set(id, { value: '', focus() {} });
    return elements.get(id);
  };
  const storage = new Map(storedToken ? [['sb_tok', storedToken]] : []);
  const context = {addEventListener() {}};
  Object.assign(context, {
    ...slots, ...rates, window:context, fetch, URLSearchParams, AbortSignal, location: {hash:'',search,pathname:'/'},
    history: {replaceState() {}},
    document: {querySelector:get,addEventListener() {}},
    localStorage: {getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
    setInterval() {}, scrollTo() {},
  });
  vm.runInNewContext(app, context);
  return {get,storage};
}
const response = (body, ok=true) => ({ok,status:ok?200:503,json:async()=>body});
test('direct demo opens at 1,000 and preserves an existing sign-in without network', () => {
  const requests = [];
  const {get,storage} = openApp('?demo=1','saved-account', p=>{requests.push(p);return new Promise(()=>{});});
  assert.match(get('#view').innerHTML, /Slot Demo/);
  assert.equal(get('#pts').textContent,'1,000');
  assert.equal(storage.get('sb_tok'),'saved-account');
  assert.deepEqual(requests, []);
});
test('guest entry still works after the login session check fails', async () => {
  const {get,storage} = openApp('',null,async p=>p==='/api/setup'?response({needAdmin:false}):p==='/api/login'?response({token:'partial',me:{id:'player'}}):response({error:'Try again'},false));
  await new Promise(resolve=>setImmediate(resolve));
  await get('#go').onclick();
  get('#guest').onclick();
  assert.match(get('#view').innerHTML, /Slot Demo/);
  assert.equal(get('#pts').textContent,'1,000');
  assert.equal(storage.has('sb_tok'),false);
});
