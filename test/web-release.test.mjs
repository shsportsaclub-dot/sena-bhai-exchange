import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {once} from 'node:events';
import {mkdtempSync,rmSync} from 'node:fs';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';

const rev = 'a'.repeat(40);
const next = 'b'.repeat(40);
const sha = 'cc4cc36b860fb21fd67d53b685ed86719c840b52ad326897097d85f67110be5e';

test('login shell installs as a web app and preserves the old signed APK endpoint', async t=>{
  const s=createServer();
  await new Promise(resolve=>s.listen(0,'127.0.0.1',resolve));
  const port=s.address().port;
  await new Promise(resolve=>s.close(resolve));
  const d=mkdtempSync(join(tmpdir(),'sena-apk-test-'));
  const child=spawn(process.execPath,['server.js'],{ env:{...process.env, SENA_WHATSAPP_LOGIN: "0", PORT:String(port), DATA_FILE:join(d,'db.json'), DATABASE_URL:'', FEED_URL:'http://127.0.0.1:1', RENDER_GIT_COMMIT:rev}, stdio:['ignore','pipe','pipe']});
  t.after(async()=>{if(child.exitCode===null){const exit=once(child,'exit');child.kill();await exit;}rmSync(d,{recursive:true,force:true});});
  await new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>reject(Error('Server startup timeout')),5000);
    child.stdout.on('data',x=>{if(String(x).includes('Sena Bhai on :')){clearTimeout(timeout);resolve();}});
    child.on('exit',x=>{clearTimeout(timeout);reject(Error('Server exited: '+x));});
  });
  const base='http://127.0.0.1:'+port;
  const login=await fetch(base+'/');
  assert.match(login.headers.get('cache-control'),/no-store/i);
  const html=await login.text();
  assert.match(html,new RegExp('name="sena-web-revision" content="'+rev+'"'));
  assert.match(html,new RegExp('src="app\\.js\\?v='+rev+'"'));
  const app=await (await fetch(base+'/app.js')).text();
  assert.doesNotMatch(app,/Download Sena Bhai Android APK/);
  assert.match(app,/Install Sena Bhai/);
  assert.match(html,/<button[^>]+id="header-install-logo"[^>]+S\.installWebApp/);
  assert.doesNotMatch(html,/header-install-symbol/);
  assert.doesNotMatch(app,/On Android, tap|Home Screen or desktop/);
  assert.doesNotMatch(app.match(/function installInstructions[\s\S]*?function updateInstallLogo/)[0], /Chrome|Safari|Edge/);
  assert.match(app,/Browser → Install app/);
  assert.match(app,/class="web-install-help" hidden/);
  assert.match(app,/aria-label="Dismiss install tip"/);
  assert.match(app,/event\.prompt\(\)/);
  assert.match(app,/installInstructions\(/);
  for(const system of ['android','apple','windows'])assert.ok(app.includes("S.installWebApp(this,'"+system+"')"),system+' needs an install button');
  assert.doesNotMatch(app,/Some versions show Add to Home screen/);
  assert.match(app,/platformAvailability\('android'\)/);
  assert.match(app,/platformAvailability\('apple'\)/);
  assert.match(app,/platformAvailability\('windows'\)/);
  assert.match(app,/availablePlatform!==platform/);
  assert.match(html,/<link rel="manifest" href="\/manifest.webmanifest\?v=[^"]+"/);
  assert.match(html,/<link rel="apple-touch-icon"[^>]+sena-touch-180\.png/);
  assert.match(html,/<link rel="icon"[^>]+sena-tab-32\.png/);
  assert.match(html,/src="logo.png\?art=seena-exchange-v3"/);
  const mf=await fetch(base+'/manifest.webmanifest');
  assert.match(mf.headers.get('content-type'),/application\/manifest\+json/);
  const m=await mf.json();
  assert.equal(m.start_url,'/');assert.equal(m.scope,'/');assert.equal(m.display,'standalone');
  assert.equal(m.short_name,'Sena Bhai');
  assert.ok(m.icons.some(x=>x.purpose==='maskable'));
  assert.ok(m.icons.every(x=>new URL(x.src,base).searchParams.get("art")==="seena-launcher-v3"));
  for(const icon of [...m.icons,{src:'/sena-touch-180.png',sizes:'180x180'},{src:'/sena-tab-32.png',sizes:'32x32'}]){
    const png=await fetch(new URL(icon.src,base));assert.equal(png.headers.get('content-type'),'image/png');
    const bytes=Buffer.from(await png.arrayBuffer()),[w,h]=icon.sizes.split('x').map(Number);
    assert.equal(bytes.readUInt32BE(16),w);assert.equal(bytes.readUInt32BE(20),h);
    assert.equal(bytes[25],6,'RGBA icon must include a transparent alpha channel');
  }
  const sw=await fetch(base+'/sena-web-sw.js');
  const swCode=await sw.text();
  assert.match(sw.headers.get('content-type'),/javascript/);
  assert.match(swCode,/request\.mode!=='navigate'/);
  assert.doesNotMatch(swCode,/caches\.open|cache\.put/);

  assert.match(app,/class="mc-duel"/);
  assert.doesNotMatch(app,/mename-shs-backend\/releases\/download\/android-9/);
  const version=await fetch(base+'/api/web-version');
  assert.equal(version.status,200);
  assert.match(version.headers.get('cache-control'),/no-store/i);
  assert.deepEqual(await version.json(),{revision:rev});
  const r=await fetch(base+'/downloads/SenaBhai-test.apk',{redirect:'manual'});
  assert.equal(r.status,200);
  assert.equal(r.headers.get('content-type'),'application/vnd.android.package-archive');
  assert.equal(r.headers.get('content-disposition'),'attachment; filename="SenaBhai-test.apk"');
  assert.equal(r.headers.get('location'),null);
  const binary=Buffer.from(await r.arrayBuffer());
  assert.equal(binary.subarray(0,4).toString('hex'),'504b0304');
  assert.equal(createHash('sha256').update(binary).digest('hex'),sha);
  const preview=await fetch(base+'/match-centre-preview');
  assert.equal(preview.status,200);
  assert.match(preview.headers.get('content-security-policy'),/form-action 'none'/);
  const reviewBody=await preview.text();
  assert.match(reviewBody,/id="theme-switch"/);
  assert.match(reviewBody,/Illustrative rates/);
  assert.doesNotMatch(reviewBody,/api\/bet|type="password"/);
  const meta=await fetch(base+'/downloads/SenaBhai-test.apk',{method:'HEAD'});
  assert.equal(meta.status,200);
  assert.equal(Number(meta.headers.get('content-length')),binary.length);
  assert.equal((await meta.arrayBuffer()).byteLength,0);
});

test('web update only reloads a valid changed revision in a safe, same-origin state',async()=>{
  const {nextWebUrl}=await import('../public/web-update.mjs');
  const href='https://sena-bhai-exchange.onrender.com/?demo=1';
  assert.equal(nextWebUrl({current:rev,next:next,href,safe:true}),href+'&web='+next);
  for(const args of [
    {current:rev,next:rev,href,safe:true},
    {current:rev,next:next,href,safe:false},
    {current:rev,next:'<script>',href,safe:true},
    {current:'',next,href,safe:true},
    {current:rev,next,href:href+'#owner-setup=redacted',safe:true},
    {current:rev,next,href:href+'&web='+next,safe:true},
  ]) assert.equal(nextWebUrl(args),null);
});
