// Fixed, unencrypted public playback fixture. This page is not a match broadcast.
export const DEMO_STREAM = 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8';
const PLAYER = 'https://cdn.jsdelivr.net/npm/hls.js@1.6.15/dist/hls.light.min.js';
const INTEGRITY = 'sha384-cO4s3b6E0GCWl1YSZBD7NT1x51lctGv+BncOG55tPsmPrMj/C1jqF0RkutOGwNO9';
let library;
function loadPlayer() {
  if (!library) library=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src=PLAYER; script.integrity=INTEGRITY; script.crossOrigin='anonymous';
    script.referrerPolicy='no-referrer';
    script.onload=()=>globalThis.Hls ? resolve(globalThis.Hls):reject(new Error('Player unavailable'));
    script.onerror=()=>{script.remove();reject(new Error('Player unavailable'));};
    document.head.append(script);
  }).catch(error=>{library=null;throw error;});
  return library;
}
export function attachDemo(video, status, getPlayer=loadPlayer) {
  return attachStream(video,DEMO_STREAM,status,getPlayer,true);
}
export async function attachStream(video, stream, status, getPlayer=loadPlayer, demo=false) {
  let player, stopped=false;
  const ready=()=>status(demo ? 'Demo video ready. Press play.' : '');
  const unavailable=()=>{close();status(demo ? 'Test stream unavailable. Try loading it again.' : 'This match video is unavailable.');};
  function close() {
    if (stopped) return;
    stopped=true;
    video.removeEventListener('canplay',ready);
    video.removeEventListener('error',unavailable);
    player?.destroy();
    video.pause();
    video.removeAttribute('src');
    video.load();
  }
  status(demo ? 'Connecting to the demo stream…' : 'Connecting to match video…');
  video.addEventListener('canplay',ready,{once:true});
  video.addEventListener('error',unavailable,{once:true});
  if (video.canPlayType('application/vnd.apple.mpegurl')) {
    video.src=stream;
  } else {
    try {
      const Hls=await getPlayer();
      if (!Hls.isSupported()) { close();status('HLS playback is not supported in this browser. Try Chrome or Safari.');return close; }
      player=new Hls({enableWorker:false,maxBufferLength:20});
      player.on(Hls.Events.ERROR,(_,details)=>{if(details.fatal) unavailable();});
      player.loadSource(stream);
      player.attachMedia(video);
    } catch {unavailable();}
  }
  return close;
}
if (typeof document!=='undefined') {
  const video=document.querySelector('#iptv-player');
  if (video) {
    const control=document.querySelector('#iptv-load');
    const state=document.querySelector('#iptv-status');
    let dispose;
    control.onclick=async()=>{
      control.disabled=true; dispose?.();
      dispose=await attachDemo(video,t=>{state.textContent=t;});
      control.disabled=false; control.textContent='Reload demo stream';
    };
    window.addEventListener('pagehide',()=>dispose?.());
  }
}
