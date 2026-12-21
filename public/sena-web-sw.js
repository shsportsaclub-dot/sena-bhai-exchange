// The installed app is network-first. Never cache accounts, live data or authenticated responses.
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
  const {request}=event;
  if(request.method!=='GET'||request.mode!=='navigate')return;
  const url=new URL(request.url);
  if(url.origin!==self.location.origin||(url.pathname!=='/'&&url.pathname!=='/index.html'))return;
  event.respondWith(fetch(request).catch(()=>new Response(
    '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sena Bhai offline</title><body style="background:#100820;color:#fff;font:18px system-ui;padding:24px"><h1>Sena Bhai</h1><p>You’re offline. Reconnect to sign in, view live scores, or open your account.</p><a style="color:#ffe094" href="/">Try again</a></body></html>',
    {status:503,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}}
  )));
});
