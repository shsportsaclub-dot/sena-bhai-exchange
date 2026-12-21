import { attachStream } from './iptv-demo.mjs';
const video=document.querySelector('#video'), state=document.querySelector('#state');
const status=text=>{state.textContent=text;state.hidden=!text};
const id=new URLSearchParams(location.search).get('id');
let dispose, closed=false;
addEventListener('pagehide',()=>{closed=true;dispose?.()});
try {
  if (!id) throw new Error('Match missing');
  const response=await fetch('/api/iptv-match?id='+encodeURIComponent(id),{cache:'no-store'});
  if(!response.ok)throw new Error('Video unavailable');
  const {stream}=await response.json();
  if(closed)throw new Error('Page closed');
  dispose=await attachStream(video,stream,status);
  if(closed)dispose();
} catch { status('No approved video for this match.'); }
