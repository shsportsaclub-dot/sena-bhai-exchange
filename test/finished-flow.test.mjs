import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {setTimeout as delay} from 'node:timers/promises';

test('official result credits two separate points accounts once and archives through restart',async()=>{
 const d=await mkdtemp(join(tmpdir(),'finished-flow-')), file=join(d,'state.json');
 let result='Match finished', offline=false, child;
 const fixture={id:'fixture-a',type:'t20',teams:[{name:'Team A'},{name:'Team B'}],started:true,ended:true,series:'League A',dateTimeGMT:'2026-12-21T12:00:00Z'};
 const upstream=createServer((req,res)=>{
   if(offline){res.writeHead(503).end();return;}
   const body=req.url.startsWith('/api/live')?{matches:[{...fixture,status:result}]}:{journal:{ended:true,status:result}};
   res.setHeader('content-type','application/json');res.end(JSON.stringify(body));
 });
 const listen=server=>new Promise(resolve=>server.listen(0,'127.0.0.1',()=>resolve(server.address().port)));
 const up=await listen(upstream);
 const temp=createServer(),port=await listen(temp);await new Promise(resolve=>temp.close(resolve));
 const call=async path=>{const res=await fetch('http://127.0.0.1:'+port+path);assert.equal(res.status,200);return res.json();};
 const until=async fn=>{let error;for(let i=0;i<100;i++){try{return await fn();}catch(e){error=e;await delay(30);}}throw error;};
 const start=()=>{child=spawn(process.execPath,['server.js'],{env:{...process.env, SENA_WHATSAPP_LOGIN: "0",PORT:String(port),DATABASE_URL:'',DATA_FILE:file,FEED_URL:'http://127.0.0.1:'+up},stdio:'ignore'});};
 const stop=async()=>{if(child?.exitCode===null&&child?.signalCode===null){const exited=new Promise(r=>child.once('exit',r));child.kill();await exited;}};
 const read=async()=>JSON.parse(await readFile(file,'utf8'));
 const position=(uid,runner)=>({id:uid,uid,mid:fixture.id,kind:'back',type:'odds',runner,stake:10,risk:10,rate:2});
 try{
   await writeFile(file,JSON.stringify({secret:'local-fixture-only',users:{alice:{pts:90,won:0,lost:0},bob:{pts:190,won:0,lost:0}},bets:[position('alice','Team A'),position('bob','Team B')]}));
   start();
   await until(async()=>assert.equal((await call('/api/matches')).matches.find(m=>m.id===fixture.id)?.status,result));
   await call('/api/match?id='+fixture.id);
   assert.equal((await read()).bets[0].st,undefined);
   result='Team A won by 5 runs';
   await until(async()=>assert.equal((await call('/api/match?id='+fixture.id)).match.status,result));
   await until(async()=>{const s=await read();assert.deepEqual(s.bets.map(b=>b.st),['won','lost']);assert.equal(s.users.alice.pts,110);assert.equal(s.users.bob.pts,190);});
   await call('/api/match?id='+fixture.id);
   await stop();offline=true;start();
   await until(async()=>{const j=await call('/api/matches');assert.equal(j.matches.find(m=>m.id===fixture.id)?.ended,true);});
   const saved=await call('/api/match?id='+fixture.id);
   assert.equal(saved.match.status,result);assert.deepEqual(saved.match.markets,[]);assert.deepEqual(saved.mine,[]);
   const after=await read();assert.equal(after.users.alice.pts,110);assert.equal(after.users.bob.pts,190);
 }finally{await stop();await new Promise(resolve=>upstream.close(resolve));await rm(d,{recursive:true,force:true});}
});
