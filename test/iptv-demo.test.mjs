import {test} from 'node:test';
import assert from 'node:assert/strict';
import {attachDemo, DEMO_STREAM} from '../public/iptv-demo.mjs';

class Video extends EventTarget {
  constructor(native=false) { super(); this.native=native; this.src=''; this.paused=false; }
  canPlayType(){return this.native?'maybe':'';}
  pause(){this.paused=true;}
  removeAttribute(){this.src='';}
  load(){}
}
test('native player uses only the fixed test stream and releases it',async()=>{
 const v=new Video(true), statuses=[];
 const close=await attachDemo(v,t=>statuses.push(t),async()=>{throw new Error('unused')});
 assert.equal(v.src, DEMO_STREAM);
 v.dispatchEvent(new Event('canplay'));
 assert.match(statuses.at(-1),/Press play/);
 close();
 assert.equal(v.src,'');
 assert.equal(v.paused,true);
});
test('MSE fallback attaches the exact test stream and stops on fatal failure',async()=>{
 class Hls {
   static Events={ERROR:'error'}; static isSupported(){return true;}
   constructor(){Hls.last=this;}
   on(k,fn){this[k]=fn;}
   loadSource(url){this.url=url;}
   attachMedia(v){this.video=v;}
   destroy(){this.destroyed=true;}
 }
 const v=new Video(), statuses=[];
 const close=await attachDemo(v,t=>statuses.push(t),async()=>Hls);
 assert.equal(Hls.last.url,DEMO_STREAM);
 assert.equal(Hls.last.video,v);
 Hls.last.error('error',{fatal:true});
 assert.match(statuses.at(-1),/unavailable/);
 assert.equal(Hls.last.destroyed,true);
 close();
});
test('missing player gives a visible error instead of autoplaying another stream',async()=>{
 const v=new Video(), statuses=[];
 await attachDemo(v,t=>statuses.push(t),async()=>{throw new Error('unavailable');});
 assert.match(statuses.at(-1),/unavailable/);
 assert.equal(v.src,'');
});
