import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(new URL('../public/sena-web-sw.js',import.meta.url),'utf8');
const valid='<html><head><meta name="sena-web-revision" content="'+'a'.repeat(40)+'"></head><body>Live shell</body></html>';
const host='https://sena.example';
function worker(fetch,timeout=setTimeout){
 const listeners={};const context={self:{location:{origin:host},addEventListener:(name,fn)=>listeners[name]=fn},fetch,Response,URL,AbortController,setTimeout:timeout,clearTimeout,Promise};
 vm.runInNewContext(source,context);
 return (path='/',mode='navigate',method='GET')=>{
  let result;listeners.fetch({request:{url:host+path,mode,method},respondWith(p){result=p;}});
  return result;
 };
}
test('valid current app shell is returned; a Render loading page is never shown',async()=>{
 const shell=new Response(valid,{headers:{'content-type':'text/html'}});
 const ready=await worker(async()=>shell)();assert.equal(await ready.text(),valid);
 for(const status of [200,503]){
  const result=await worker(async()=>new Response('<html>Render APPLICATION LOADING</html>',{status,headers:{'content-type':'text/html'}}))();
  const html=await result.text();
  assert.match(html,/Sena Bhai/);assert.match(html,/Loading/i);assert.match(html,/data:image\/webp;base64,/);
  assert.match(html,/\/api\/web-version/);assert.doesNotMatch(html,/Render APPLICATION LOADING/);
  assert.equal(result.headers.get('cache-control'),'no-store');
 }
});
test('offline and hung navigation show the branded startup screen; APIs and other routes pass through',async()=>{
 for(const run of [worker(async()=>{throw Error('offline')}),worker(()=>new Promise(()=>{}),(fn)=>setTimeout(fn,0))]){
  const r=await run();assert.match(await r.text(),/Sena Bhai/);
  assert.equal(run('/api/me','navigate'),undefined);
  assert.equal(run('/','cors'),undefined);
  assert.equal(run('/','navigate','POST'),undefined);
 }
});
test('loader polls only public version and preserves launch query on a verified response',async()=>{
 const startup=await worker(async()=>new Response('not the app',{status:503}))();
 const script=(await startup.text()).match(/<script>([\s\S]*?)<\/script>/)[1];
 let replaced=null,probePath=null;
 const nodes={status:{},retry:{hidden:true}};
 const ctx={document:{getElementById:id=>nodes[id],documentElement:{classList:{add(){}}}},
   localStorage:{getItem:()=>null},navigator:{onLine:true},AbortController,URL,setTimeout:()=>0,clearTimeout(){},
   window:{addEventListener(){}},location:{href:host+'/?demo=1',replace:v=>{replaced=v}},
   fetch:async(p)=>{probePath=p;return new Response(JSON.stringify({revision:'a'.repeat(40)}),{headers:{'content-type':'application/json'}});}};
 vm.runInNewContext(script,ctx);
 await new Promise(r=>setImmediate(r));
 assert.equal(probePath,'/api/web-version');assert.equal(replaced,host+'/?demo=1&sena_wake=1');
});
