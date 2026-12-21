import { isIP } from 'node:net';
import { createIptvMatcher } from './iptv.mjs';

const POLL_INTERVAL=60*60_000, MAX_AGE=2*POLL_INTERVAL, LIMIT=1024*1024;
function guideAddress(raw) {
  try {
    const u=new URL(raw);
    return u.protocol==='https:' && !u.port && !u.username && !u.password && !u.hash && !u.search
      && u.hostname.includes('.') && !isIP(u.hostname) && !u.hostname.endsWith('.local') ? u.href : null;
  } catch { return null; }
}
async function readGuide(response) {
  if (!response.ok || !response.body || Number(response.headers.get('content-length'))>LIMIT) {
    await response.body?.cancel();
    throw new Error('Guide unavailable');
  }
  const reader=response.body.getReader(), chunks=[];
  let bytes=0;
  try {
    for (;;) {
      const {done,value}=await reader.read();
      if (done) break;
      bytes+=value.byteLength;
      if (bytes>LIMIT) { await reader.cancel(); throw new Error('Guide too large'); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const value=JSON.parse(Buffer.concat(chunks,bytes).toString('utf8'));
  if (!Array.isArray(value?.programmes) || value.programmes.length>10000) throw new Error('Invalid guide');
  return value.programmes;
}

export function createProgrammeSync({config,guideUrl,fetchImpl=fetch,now=Date.now}={}) {
  let local;
  try { local=JSON.parse(config || '{}'); } catch { local={}; }
  if (!guideUrl) return {match:createIptvMatcher(config), refresh:async()=>false, start:()=>()=>{}};
  const address=guideAddress(guideUrl);
  const channels=Array.isArray(local?.channels) ? local.channels : [];
  const enabled=!!address && channels.some(c=>c?.authorizedForSite===true);
  let active=null, validUntil=0, pending;
  function refresh() {
    if (!enabled) return Promise.resolve(false);
    if (pending) return pending;
    pending=(async()=>{
      try {
        const response=await fetchImpl(address,{redirect:'error',signal:AbortSignal.timeout(6000),headers:{accept:'application/json'}});
        const programmes=await readGuide(response);
        active=createIptvMatcher(JSON.stringify({channels,programmes}));
        validUntil=now()+MAX_AGE;
        return true;
      } catch { return false; }
    })().finally(()=>{pending=null});
    return pending;
  }
  return {
    match:match=>active && now()<validUntil ? active(match,now()) : null,
    refresh,
    start() {
      if (!enabled) return ()=>{};
      void refresh();
      const timer=setInterval(refresh,POLL_INTERVAL);
      timer.unref();
      return ()=>clearInterval(timer);
    }
  };
}
