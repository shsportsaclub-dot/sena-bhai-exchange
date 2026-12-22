import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {gzipSync} from 'node:zlib';
import {validWebRevision} from './public/web-update.mjs';

const ANDROID_DOWNLOAD='/downloads/SenaBhai-test.apk';
const EXPECTED_APK_SHA='cc4cc36b860fb21fd67d53b685ed86719c840b52ad326897097d85f67110be5e';

export function createWebRelease(dir, renderCommit) {
  const publicDir=path.join(dir,'public');
  const index=fs.readFileSync(path.join(publicDir,'index.html'),'utf8');
  const fallbackHash=()=> {
    const hash=createHash('sha256');
    for(const filename of fs.readdirSync(publicDir).sort()) {
      if (/\.(html|css|m?js)$/.test(filename)) hash.update(filename+'\0').update(fs.readFileSync(path.join(publicDir,filename))).update('\0');
    }
    return hash.digest('hex').slice(0,40);
  };
  const revision=validWebRevision(renderCommit)?renderCommit:fallbackHash();
  const html=Buffer.from(index.replaceAll('__SENA_WEB_REVISION__',revision));
  const htmlGz=gzipSync(html,{level:9});   // the page carries the opening logo inline, so send it compressed
  let reviewHtml=null;
  try{reviewHtml=fs.readFileSync(path.join(dir,'previews','match-centre.html'));}catch{}
  let signedApk=null;
  try {
    const bytes=fs.readFileSync(path.join(dir,'release','SenaBhai-test.apk'));
    if(createHash('sha256').update(bytes).digest('hex')===EXPECTED_APK_SHA) signedApk=bytes;
  } catch { /* Keep the web service up; the APK endpoint fails explicitly. */ }
  function shell(req,res) {
    const gz=/\bgzip\b/.test(String(req.headers['accept-encoding']||'')), body=gz?htmlGz:html;
    res.writeHead(200,{'content-type':'text/html; charset=utf-8','content-length':body.length,'cache-control':'no-store','vary':'accept-encoding',...(gz?{'content-encoding':'gzip'}:{})});
    res.end(req.method==='HEAD'?undefined:body);
  }
  function serve(req,res,pathname) {
    if(req.method!=='GET'&&req.method!=='HEAD') return false;
    if(pathname==='/'||pathname==='/index.html') { shell(req,res); return true; }
    if(pathname==='/match-centre-preview'){
      if(!reviewHtml){res.writeHead(404,{'cache-control':'no-store'});res.end();return true;}
      res.writeHead(200,{
        'content-type':'text/html; charset=utf-8','content-length':reviewHtml.length,
        'cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer',
        'content-security-policy':"default-src 'none'; img-src data:; script-src 'unsafe-inline'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
      });
      res.end(req.method==='HEAD'?undefined:reviewHtml);
      return true;
    }
    if(pathname!==ANDROID_DOWNLOAD) return false;
    if(!signedApk) { res.writeHead(503,{'content-type':'text/plain; charset=utf-8','cache-control':'no-store'}); res.end(req.method==='HEAD'?undefined:'Sena Bhai APK is unavailable. Please try again later.'); return true; }
    res.writeHead(200,{
      'content-type':'application/vnd.android.package-archive',
      'content-disposition':'attachment; filename="SenaBhai-test.apk"',
      'content-length':signedApk.length,
      'cache-control':'no-cache',
      'x-content-type-options':'nosniff'
    });
    res.end(req.method==='HEAD'?undefined:signedApk);
    return true;
  }
  return {revision,serve,shell};
}
