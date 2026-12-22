// Retired WhatsApp Cloud API routes cannot receive messages or enable approval.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

test('retired WhatsApp Cloud routes cannot accept a webhook or configure OTP', async () => {
  const d=await mkdtemp(join(tmpdir(),'sb-wac-retired-'));
  const port=15000+Math.floor(Math.random()*20000),base='http://127.0.0.1:'+port;
  const app=spawn(process.execPath,['server.js'],{env:{...process.env,SENA_WHATSAPP_LOGIN:'1',PORT:String(port),DATABASE_URL:'',DATA_FILE:join(d,'state.json'),FEED_URL:'http://127.0.0.1:1'},stdio:'ignore'});
  try {
    for(let i=0;i<80;i++){try{await fetch(base+'/health');break;}catch(e){if(i===79)throw e;await delay(50);}}
    const r=await fetch(base+'/api/setup',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({id:'owner1',password:'OwnerPass123',name:'Boss'})});
    const {token}=await r.json();assert.ok(token);
    for(const method of ['GET','POST']){
      const headers={authorization:'Bearer '+token,'content-type':'application/json'};
      assert.equal((await fetch(base+'/api/admin/whatsapp-cloud',{method,headers,...(method==='POST'?{body:'{"enabled":true}'}:{})})).status,410);
      assert.equal((await fetch(base+'/api/whatsapp/webhook',{method,...(method==='POST'?{body:'{}'}:{})})).status,410);
    }
  }finally{app.kill();await rm(d,{recursive:true,force:true});}
});
