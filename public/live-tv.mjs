// Live TV player for one match. Sources come from the server in the order they should be tried:
// approved TV / official video for this match > official YouTube live of the sport's own channel >
// free-TV channel run by its own broadcaster (health-checked). Sena Bhai never plays a demo or test video in a match panel:
// with no authorized video the screen shows Sena Bhai's own animated live score, drawn from the real score the match page sends.
// When a stream stops working the player moves on to the next one by itself.
import { attachStream } from './iptv-demo.mjs';
const $=s=>document.querySelector(s), Q=new URLSearchParams(location.search), id=Q.get('id')||'';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let list=[], cur=0, dispose=null, failed=new Set(), closed=false;
const status=t=>{const s=$('#state');s.textContent=t||'';s.hidden=!t;if(t==='This match video is unavailable.')setTimeout(next,0)};
let ANIM=false, BAR=null, LAST=null, SPORT=String(Q.get('sport')||'').toLowerCase(), prev=null, popT=0;
const kind=()=>SPORT==='cricket'||!SPORT?'cricket':/football|soccer|rugby|hockey/.test(SPORT)?'pitch':'court';
const num=s=>{const m=/(\d+)\s*[\/-]\s*(\d+)/.exec(String(s||''));return m?{r:+m[1],w:+m[2]}:(/^\s*\d+\s*$/.test(String(s||''))?{r:+s,w:0}:null)};
function popFor(){   // what just happened: the last ball for cricket, a score change for other sports
  if(!BAR?.live)return null;
  if(kind()==='cricket'&&LAST){const c=LAST.code;if(prev?.k===LAST.k)return null;const first=!prev;prev={k:LAST.k};if(first)return null;
    return c==='out'?['WICKET!','w']:c==='six'?['SIX!','x']:c==='four'?['FOUR!','']:c==='wide'?['WIDE','']:c==='no-ball'?['NO BALL','']:c==='dot'?['DOT BALL','']:[String(LAST.result||'').slice(0,12),'']}
  const a=num(BAR.left.s),b=num(BAR.right.s),p=prev;prev={a,b,ln:BAR.left.n};if(!p||p.ln!==BAR.left.n)return null;
  const word=kind()==='pitch'?(/rugby/.test(SPORT)?'SCORE':/hockey/.test(SPORT)?'GOAL!':'GOAL!'):'POINT';
  if(a&&p.a&&a.r>p.a.r)return[word+' '+BAR.left.n,''];if(b&&p.b&&b.r>p.b.r)return[word+' '+BAR.right.n,''];return null}
function drawAnim(){
  if(!ANIM)return;const st=$('#stage');let el=$('#anim');
  if(!el){el=document.createElement('div');el.id='anim';el.setAttribute('role','img');el.setAttribute('aria-label','Animated live score');st.prepend(el)}
  const k=kind(),b=BAR||{left:{n:'',s:''},right:{n:'',s:''},live:false,status:''};
  el.className=k+(b.live?' run':'');
  const field=k==='cricket'?'<i class="oval"></i><i class="strip"></i><i class="ball"></i>':k==='pitch'?'<i class="half"></i><i class="circ"></i><i class="bx l"></i><i class="bx r"></i><i class="ball"></i>':'<i class="net"></i><i class="ball"></i>';
  const p=popFor();if(p)popT=Date.now();
  const keep=el.querySelector('.pop');
  el.innerHTML=`<div class="fld">${field}</div><div class="atag">ANIMATED LIVE · real-time score, not video</div><div class="sc"><div class="t"><b>${esc(b.left.n)}</b><span>${esc(b.left.s||'')}</span></div><div class="m">${b.live?'● LIVE':esc(b.status||'')}</div><div class="t r"><b>${esc(b.right.n)}</b><span>${esc(b.right.s||'')}</span></div></div>`;
  if(p){const d=document.createElement('div');d.className='pop '+p[1];d.textContent=p[0];el.append(d)}else if(keep&&Date.now()-popT<6000)el.append(keep);
  status('')}
function empty(){dispose?.();dispose=null;$('#stage').querySelectorAll('video,iframe').forEach(x=>x.remove());chips();ANIM=true;drawAnim()}
function next(){const s=list[cur];if(!s)return;failed.add(s.url||s.embed);const n=list.findIndex((x,i)=>!failed.has(x.url||x.embed));n<0?empty():play(n)}
function chips(){$('#src').innerHTML=list.map((s,i)=>`<button type="button" class="${i===cur?'on':''}${s.kind==='demo'?' demo':''}" data-i="${i}"${failed.has(s.url||s.embed)?' disabled':''}>${{own:'🎥',youtube:'▶','free-tv':'📺',demo:'🧪'}[s.kind]||'▶'} ${esc(s.name)}</button>`).join('')}
async function play(i){
  if(closed)return;ANIM=false;$('#anim')?.remove();cur=i<0?list.length-1:i;dispose?.();dispose=null;chips();
  const s=list[cur],stage=$('#stage');stage.querySelectorAll('video,iframe').forEach(x=>x.remove());
  $('#tag').hidden=s.kind!=='demo';$('#tag').textContent='DEMO FEED · test video, not the match';status('');
  if(s.type==='youtube'){const f=document.createElement('iframe');f.src=(s.embed||'https://www.youtube-nocookie.com/embed/'+s.video)+'?autoplay=1&mute=1&playsinline=1&rel=0';f.allow='autoplay; encrypted-media; picture-in-picture; fullscreen';f.allowFullscreen=true;f.referrerPolicy='strict-origin-when-cross-origin';f.title=s.name;stage.prepend(f);return}
  const v=document.createElement('video');v.controls=true;v.playsInline=true;v.muted=true;v.autoplay=true;v.setAttribute('aria-label',s.name);stage.prepend(v);
  dispose=await attachStream(v,s.url,status,undefined,s.kind==='demo');v.play?.().catch(()=>{});
}
$('#src').addEventListener('click',e=>{const b=e.target.closest('button[data-i]');if(b)play(+b.dataset.i)});
addEventListener('pagehide',()=>{closed=true;dispose?.()});
addEventListener('message',e=>{   // the match page sends the live score: batting side left, bowling side right
  if(e.origin!==location.origin||e.data?.type!=='sena-score')return;const b=e.data.bar,el=$('#bar');BAR=b||null;LAST=e.data.last||null;if(e.data.sport)SPORT=String(e.data.sport).toLowerCase();drawAnim();if(!b){el.hidden=true;return}
  el.querySelector('.l').innerHTML=`<b>${esc(b.left.n)}</b><span>${esc(b.left.s)}</span>`;el.querySelector('.r').innerHTML=`<span>${esc(b.right.s)}</span><b>${esc(b.right.n)}</b>`;el.querySelector('.c').textContent=b.live?'● LIVE':(b.status||'');el.hidden=false});
try{const r=await fetch('/api/watch-options?id='+encodeURIComponent(id),{cache:'no-store'});const j=r.ok?await r.json():null;
  list=(j&&j.play)||[];
}catch{list=[]}
if(list.length)play(0);else empty();
parent!==window&&parent.postMessage({type:'sena-livetv-ready',id},location.origin);
