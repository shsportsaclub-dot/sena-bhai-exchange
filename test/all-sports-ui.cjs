// Browser check (phone and computer, Night and Day) of the all-sports side menu and the score page for other sports.
// Runs the real server against local copies of the scoreboards; no outside network. Run: CHROMIUM_PATH=... node test/all-sports-ui.cjs [shots dir]
const {chromium}=require('playwright');const http=require('http'),fs=require('fs'),os=require('os'),path=require('path');const {spawn}=require('child_process');
const ROOT=path.resolve(__dirname,'..'),OUT=process.argv[2]||path.join(os.tmpdir(),'sena-sports');fs.mkdirSync(OUT,{recursive:true});
let fails=0;const ok=(c,m)=>{console.log((c?'ok   ':'FAIL ')+m);if(!c)fails++};
const FX=n=>fs.readFileSync(path.join(__dirname,'fixtures','espn',n));
const t0=new Date(Date.now()-3600e3).toISOString().slice(0,19),t1=new Date(Date.now()+5*3600e3).toISOString().slice(0,19);
const cricket={matches:[
 {id:'c1',name:'India vs Sri Lanka, 2nd T20I',series:'Sri Lanka tour of India, 2026',type:'t20',dateTimeGMT:t0,started:true,ended:false,status:'India need 42 runs in 30 balls',teams:[{name:'Sri Lanka',short:'SL'},{name:'India',short:'IND'}],score:[{inning:'Sri Lanka Inning 1',r:176,w:6,o:20},{inning:'India Inning 1',r:135,w:3,o:15}]},
 {id:'c2',name:'Sydney Sixers vs Melbourne Renegades',series:'Big Bash League 2026-27',type:'t20',dateTimeGMT:t1,started:false,ended:false,status:'Starts later',teams:[{name:'Sydney Sixers',short:'SYS'},{name:'Melbourne Renegades',short:'MLR'}],score:[]}]};
(async()=>{
 const files={'/soccer/eng.1/scoreboard':FX('soccer-eng.1.json'),'/tennis/atp/scoreboard':FX('tennis-atp.json'),'/basketball/nba/scoreboard':FX('basketball-nba.json')};
 const fake=http.createServer((q,r)=>{const u=q.url.split('?')[0];if(u==='/api/live'){r.writeHead(200,{'content-type':'application/json'});return r.end(JSON.stringify(cricket))}if(u.startsWith('/api/match-journal')){r.writeHead(200,{'content-type':'application/json'});return r.end('{"journal":{}}')}const f=files[u];r.writeHead(f?200:404,{'content-type':'application/json'});r.end(f||'{}')});
 await new Promise(r=>fake.listen(0,'127.0.0.1',r));const FP='http://127.0.0.1:'+fake.address().port;
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sbui-')),port=8795,B='http://127.0.0.1:'+port;
 const srv=spawn('node',['server.js'],{cwd:ROOT,env:{...process.env, SENA_WHATSAPP_LOGIN: "0",PORT:String(port),DATA_FILE:path.join(dir,'sb.json'),DATABASE_URL:'',FEED_URL:FP,SENA_SPORTS_BASE:FP,IPTV_PLAYLISTS:'https://127.0.0.1:1/none.m3u',WATCH_GUIDE_WAIT_MS:'800'},stdio:'ignore'});
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  for(let i=0;i<60;i++){try{const j=await (await fetch(B+'/api/sports')).json();if(j.sports&&j.sports[0].leagues.length)break}catch{}await new Promise(r=>setTimeout(r,300))}
  const post=async(p,tok,body)=>(await fetch(B+p,{method:'POST',headers:{'content-type':'application/json',...(tok?{authorization:'Bearer '+tok}:{})},body:JSON.stringify(body)})).json();
  const sup=await post('/api/setup',null,{id:'owner',password:'Owner12345A',name:'Owner'});
  const usr=await post('/api/admin/create',sup.token,{id:'player1',password:'Play123A', mobile: '9000300021',name:'Player One'});
  const lg=await post('/api/login',null,{id:'player1',password:usr.password||'Play123A'});ok(!!lg.token,'player signs in');
  const ctx=await b.newContext({viewport:{width:1440,height:900},deviceScaleFactor:2}),p=await ctx.newPage(),errs=[];p.on('pageerror',e=>errs.push(e.message));
  await ctx.route(/espncdn|youtube|googlevideo|jsdelivr/,r=>r.abort());
  await p.goto(B+'/');await p.evaluate(t=>{localStorage.setItem('sb_tok',t);localStorage.setItem('sb_match_theme','night')},lg.token);await p.goto(B+'/');
  await p.waitForSelector('#sidenav .sn-s',{timeout:15000});await p.waitForTimeout(800);
  await p.waitForSelector('#hdr > #mc-theme');
  await p.click('#mc-theme');
  ok(await p.evaluate(()=>document.documentElement.dataset.matchTheme==='day'),'desktop: Day toggle works without the sports drawer');
  await p.click('#mc-theme');
  ok(await p.evaluate(()=>document.documentElement.dataset.matchTheme==='night'),'desktop: Night toggle switches back');
  ok(await p.innerText('#profile-initials')==='PO'&&await p.locator('#profile-panel').isHidden(),'header shows Player One initials while account details are closed');
  for(const sport of ['all','football','volleyball','badminton','kho-kho','tennis'])ok(await p.locator(`#sports button[data-sport-filter="${sport}"] .sport-mark`).count()===1,`${sport}: has an original top-bar icon`);
  await p.click('#wal > summary');
  ok((await p.innerText('#profile-panel')).includes('Player One'),'profile details still open from the round avatar and balance');
  const testPng=await p.locator('#profile-initials').screenshot();
  await p.locator('#profile-photo-input').setInputFiles({name:'avatar.png',mimeType:'image/png',buffer:testPng});
  await p.waitForSelector('#profile-avatar-image');
  ok(await p.locator('#profile-initials').isHidden(),'chosen photo replaces initials');
  await p.reload();await p.waitForSelector('#profile-avatar-image');
  await p.click('#wal > summary');
  await p.click('#profile-photo-remove');
  ok(await p.locator('#profile-avatar-image').isHidden()&&await p.innerText('#profile-initials')==='PO','removing local photo restores the initials');
  await p.click('#profile-close');
  let t=await p.innerText('#sidenav');
  ok(/Cricket\s*1 live/.test(t)&&/Football \/ Soccer\s*1 live/.test(t)&&/Tennis\s*1 live/.test(t),'computer: side menu shows each sport with its live count');
  ok(/Badminton\s*No free live feed/.test(t)&&/Kabaddi\s*No free live feed/.test(t),'sports with no free live feed are marked honestly');
  ok(/Sri Lanka tour of India, 2026/.test(t),'cricket opens to its competitions');
  const box=await p.evaluate(()=>{const s=document.querySelector('#sidenav').getBoundingClientRect(),v=document.querySelector('#view').getBoundingClientRect();return {sl:s.left,sw:s.width,vl:v.left}});ok(box.sl<box.vl&&box.sw>=200,'side menu sits on the left of the match content');
  await p.click('#sidenav .sn-s[data-sport="football"] > summary');await p.waitForTimeout(200);
  await p.click('#sidenav .sn-l[data-k="football|English Premier League"] > summary');await p.waitForTimeout(300);
  await p.screenshot({path:path.join(OUT,'sena-sports-menu-computer-night.png')});
  await p.click('#sidenav .sn-m[data-id="x:football:704501"]');await p.waitForSelector('.sm-board',{timeout:10000});await p.waitForTimeout(1500);
  t=await p.innerText('#view');ok(/Arsenal v Chelsea/.test(t)&&/LIVE/.test(t)&&/Score view · exchange prices are switched off, so points stay closed/.test(t),'football score page opens with the live score (points closed while exchange prices are off)');
  const tv=p.getByRole('switch',{name:'Live TV'});
  ok(await tv.getAttribute('aria-checked')==='false'&&await p.locator('#view .tvauto iframe').count()===0,'football opens with TV off');
  await tv.getByText('📺 Live TV').click();await p.waitForTimeout(800);t=await p.innerText('#view');
  ok(/JioHotstar|Star Sports/.test(t),'football page shows the official broadcaster after opt-in');
  ok(/No authorized TV stream/.test(t),'no demo video: says there is no authorized stream');
  {const fr=p.frameLocator('#view .tvauto iframe');await fr.locator('#anim .sc').waitFor({timeout:10000}).catch(()=>{});
   const at=await fr.locator('#anim').innerText().catch(()=>'');ok(/ANIMATED LIVE/.test(at)&&/(ARS|Arsenal)/.test(at)&&/LIVE/.test(at),'football Live TV plays the animated live score (not a video)');
   ok(await fr.locator('#anim.pitch.run .ball').count()===1,'football: the ball moves on the pitch while the match is live');
   ok(await fr.locator('video,iframe').count()===0,'no video or test stream inside the animated score');}
  ok(await p.evaluate(()=>!!document.querySelector('#sidenav .sn-m.on[data-id="x:football:704501"]')),'the open match is marked in the side menu');
  await p.screenshot({path:path.join(OUT,'sena-football-page-computer.png')});
  await p.click('#sidenav .sn-s[data-sport="tennis"] > summary');await p.waitForTimeout(200);await p.click('#sidenav .sn-s[data-sport="tennis"] .sn-l > summary');await p.waitForTimeout(200);await p.click('#sidenav .sn-s[data-sport="tennis"] .sn-m');await p.waitForTimeout(1200);
  t=await p.innerText('#view');ok(/Carlos Alcaraz v Jannik Sinner/.test(t)&&/6 4 3/.test(t),'tennis page shows set scores');
  await p.click('#sidenav .sn-s[data-sport="cricket"] .sn-l > summary');await p.waitForTimeout(200);await p.click('#sidenav .sn-m[data-id="c1"]');await p.waitForTimeout(1500);
  ok(await p.evaluate(()=>/India/.test(document.querySelector('#view .mtitle')?.innerText||'')),'cricket match opens the normal cricket match centre');
  ok(await tv.getAttribute('aria-checked')==='false'&&await p.locator('#view .tvauto iframe').count()===0,'the next match also opens with TV off');
  await tv.click();
  {const fr=p.frameLocator('#view .tvauto iframe');await fr.locator('#anim .sc').waitFor({timeout:10000}).catch(()=>{});
   const at=await fr.locator('#anim').innerText().catch(()=>'');ok(/IND/.test(at)&&/ANIMATED LIVE/.test(at)&&await fr.locator('#anim.cricket').count()===1,'cricket with no authorized video: animated live score with the batting side on the left');
   await p.waitForTimeout(600);await p.screenshot({path:path.join(OUT,'sena-cricket-animated-live-computer.png')});}
  await tv.click();ok(await tv.getAttribute('aria-checked')==='false'&&await p.locator('#view .tvauto iframe').count()===0,'clicking TV again removes the player');
  // Day appearance
  await p.evaluate(()=>S.toggleMatchTheme());await p.waitForTimeout(300);await p.click('#sidenav .sn-inplay');await p.waitForTimeout(800);
  ok(await p.evaluate(()=>getComputedStyle(document.querySelector('#sidenav')).backgroundColor==='rgb(245, 249, 255)'),'Day appearance colours the side menu');
  await p.screenshot({path:path.join(OUT,'sena-sports-menu-computer-day.png')});
  await p.evaluate(()=>S.toggleMatchTheme());
  // phone: no fixed side menu; the ☰ menu holds the same sports tree
  await p.setViewportSize({width:390,height:844});await p.waitForTimeout(400);
  ok(await p.evaluate(()=>getComputedStyle(document.querySelector('#sidenav')).display==='none'),'phone: no fixed side menu');
  await p.click('#sport-drawer > summary');await p.waitForTimeout(400);
  await p.click('#mc-theme');
  ok(await p.evaluate(()=>!document.querySelector('#sport-drawer').open&&document.documentElement.dataset.matchTheme==='day'),'mobile: outside tap closes menu and the Day/Night button still responds');
  await p.click('#mc-theme');
  await p.click('#sport-drawer > summary');
  await p.click('#sport-search');
  ok(await p.evaluate(()=>document.querySelector('#sport-drawer').open),'mobile: tapping inside the menu does not close it');
  t=await p.innerText('#sport-directory');ok(/Football \/ Soccer/.test(t)&&/In-Play/.test(t),'phone: ☰ menu shows the sports tree');
  await p.fill('#sport-search','arsenal');await p.waitForTimeout(300);t=await p.innerText('#sport-directory');ok(/ARS v CHE/.test(t)&&!/Tennis/.test(t),'phone: search finds a team inside the tree');
  await p.screenshot({path:path.join(OUT,'sena-sports-menu-phone.png')});
  await p.click('#sport-directory .sn-m[data-id="x:football:704501"]');await p.waitForTimeout(1500);
  ok(await p.evaluate(()=>!document.querySelector('#sport-drawer').open&&!!document.querySelector('.sm-board')),'phone: match opens and the menu closes');
  await p.screenshot({path:path.join(OUT,'sena-football-page-phone.png')});
  ok(await p.evaluate(()=>{const s=document.querySelector('#sport-drawer');s.open=true;const r=[...s.querySelectorAll('.sn-l>summary')].map(x=>x.getBoundingClientRect().width);s.open=false;return r.length&&r.every(w=>w>200)}),'phone: menu rows use the full menu width');
  await p.evaluate(()=>S.go('home','football'));await p.waitForTimeout(500);t=await p.innerText('#view');ok(/English Premier League/.test(t)&&/Arsenal/.test(t)&&/LIVE/.test(t),'Football button lists the football matches');
  await p.screenshot({path:path.join(OUT,'sena-football-list-phone.png')});
  ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'fits the phone width');
  ok(!errs.length,'no page errors '+errs.join(' | '));
 }finally{await b.close();srv.kill();fake.close()}
 console.log(fails?'FAILED '+fails:'PASS all sports ui');process.exitCode=fails?1:0})();
