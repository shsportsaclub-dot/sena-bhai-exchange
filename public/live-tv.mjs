// Live TV player for one match. Sources come from the server in the order they should be tried:
// approved TV / official video for this match > official YouTube live of the sport's own channel >
// free-TV channel run by its own broadcaster (health-checked). Sena Bhai never plays a demo or test video in a match panel.
// When a stream stops working the player moves on to the next one by itself.
import { attachStream } from './iptv-demo.mjs';
const $=s=>document.querySelector(s), id=new URLSearchParams(location.search).get('id')||'';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let list=[], cur=0, dispose=null, failed=new Set(), closed=false;
const status=t=>{const s=$('#state');s.textContent=t||'';s.hidden=!t;if(t==='This match video is unavailable.')setTimeout(next,0)};
function empty(){dispose?.();dispose=null;$('#stage').querySelectorAll('video,iframe').forEach(x=>x.remove());chips();status('No authorized TV stream is playing for this match right now.')}
function next(){const s=list[cur];if(!s)return;failed.add(s.url||s.embed);const n=list.findIndex((x,i)=>!failed.has(x.url||x.embed));n<0?empty():play(n)}
function chips(){$('#src').innerHTML=list.map((s,i)=>`<button type="button" class="${i===cur?'on':''}${s.kind==='demo'?' demo':''}" data-i="${i}"${failed.has(s.url||s.embed)?' disabled':''}>${{own:'🎥',youtube:'▶','free-tv':'📺',demo:'🧪'}[s.kind]||'▶'} ${esc(s.name)}</button>`).join('')}
async function play(i){
  if(closed)return;cur=i<0?list.length-1:i;dispose?.();dispose=null;chips();
  const s=list[cur],stage=$('#stage');stage.querySelectorAll('video,iframe').forEach(x=>x.remove());
  $('#tag').hidden=s.kind!=='demo';$('#tag').textContent='DEMO FEED · test video, not the match';status('');
  if(s.type==='youtube'){const f=document.createElement('iframe');f.src=(s.embed||'https://www.youtube-nocookie.com/embed/'+s.video)+'?autoplay=1&mute=1&playsinline=1&rel=0';f.allow='autoplay; encrypted-media; picture-in-picture; fullscreen';f.allowFullscreen=true;f.referrerPolicy='strict-origin-when-cross-origin';f.title=s.name;stage.prepend(f);return}
  const v=document.createElement('video');v.controls=true;v.playsInline=true;v.muted=true;v.autoplay=true;v.setAttribute('aria-label',s.name);stage.prepend(v);
  dispose=await attachStream(v,s.url,status,undefined,s.kind==='demo');v.play?.().catch(()=>{});
}
$('#src').addEventListener('click',e=>{const b=e.target.closest('button[data-i]');if(b)play(+b.dataset.i)});
addEventListener('pagehide',()=>{closed=true;dispose?.()});
addEventListener('message',e=>{   // the match page sends the live score: batting side left, bowling side right
  if(e.origin!==location.origin||e.data?.type!=='sena-score')return;const b=e.data.bar,el=$('#bar');if(!b){el.hidden=true;return}
  el.querySelector('.l').innerHTML=`<b>${esc(b.left.n)}</b><span>${esc(b.left.s)}</span>`;el.querySelector('.r').innerHTML=`<span>${esc(b.right.s)}</span><b>${esc(b.right.n)}</b>`;el.querySelector('.c').textContent=b.live?'● LIVE':(b.status||'');el.hidden=false});
try{const r=await fetch('/api/watch-options?id='+encodeURIComponent(id),{cache:'no-store'});const j=r.ok?await r.json():null;
  list=(j&&j.play)||[];
}catch{list=[]}
if(list.length)play(0);else empty();
parent!==window&&parent.postMessage({type:'sena-livetv-ready',id},location.origin);
