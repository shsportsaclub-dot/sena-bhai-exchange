import { spawnSync } from 'node:child_process';
import { gunzipSync } from 'node:zlib';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const MAX=16*1024*1024;
const fixturesDefault='https://scoring-heroes-api.onrender.com/api/live';
const utc=ms=>new Date(ms).toISOString().replace('.000Z','Z');
export function parseXmltvTime(value) {
  const m=/^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)\s+([+-])(\d\d)(\d\d)$/.exec(value?.trim());
  if(!m || +m[8]>23 || +m[9]>59)return null;
  const iso=`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z`, date=Date.parse(iso);
  if(!Number.isFinite(date)||utc(date)!==iso)return null;
  return date-(m[7]==='+'?1:-1)*(+m[8]*60 + +m[9])*60000;
}
const norm=s=>typeof s==='string'?s.normalize('NFKC').toLowerCase().trim().replace(/\s+/g,' '):'';
const key=names=>names.length===2&&names[0]&&names[1]&&names[0]!==names[1]?JSON.stringify(names.map(norm).sort()):'';
const fixtureClock=s=>{
  if(typeof s!=='string')return NaN;
  if(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(s))s+='Z'; // SH dateTimeGMT is UTC.
  const n=Date.parse(s);
  return Number.isFinite(n)&&utc(n)===s?n:NaN;
};
const XML_PARSER=String.raw`
import sys, json, re
import xml.etree.ElementTree as E
mapping=json.loads(sys.argv[1])
xml=sys.stdin.buffer.read()
if b'\x00' in xml: raise ValueError("Expected UTF-8 XMLTV")
xml=xml.decode("utf-8-sig")
# Permit the conventional external XMLTV declaration, without loading it.
xml=re.sub(r'<!DOCTYPE\s+tv\s+SYSTEM\s+(?:"[^"]*"|\x27[^\x27]*\x27)\s*>', '', xml, count=1, flags=re.I)
if re.search(r'<!\s*(?:DOCTYPE|ENTITY)\b',xml,re.I): raise ValueError("Unsupported XML declarations")
root=E.fromstring(xml)
if root.tag!="tv": raise ValueError("Not XMLTV")
out=[]
for p in root.findall("programme"):
    cid=p.get("channel")
    if cid not in mapping or p.find("live") is None or p.find("previously-shown") is not None: continue
    out.append([mapping[cid],p.get("start"),p.get("stop"),[t.text or "" for t in p.findall("title")]])
print(json.dumps(out))
`;
export function convertGuide(input,fixtures,channelMap) {
  const raw=Buffer.isBuffer(input)?input:Buffer.from(input);
  const xml=raw[0]===31&&raw[1]===139?gunzipSync(raw,{maxOutputLength:MAX}):raw;
  if(xml.length>MAX)throw Error('XMLTV exceeds limit');
  const channels=Object.fromEntries(Object.entries(channelMap??{}).filter(([k,v])=>k&&typeof v==='string'&&/^[a-z0-9_-]+$/i.test(v)));
  const parsed=spawnSync('python3',['-c',XML_PARSER,JSON.stringify(channels)],{input:xml,maxBuffer:MAX,timeout:15000,encoding:'utf8'});
  if(parsed.status!==0)throw Error('XMLTV could not be parsed');
  const eligible=(Array.isArray(fixtures)?fixtures:[]).flatMap(f=>{
    const teams=(Array.isArray(f?.teams)?f.teams:[]).map(t=>t?.name);
    const k=key(teams),start=fixtureClock(f?.dateTimeGMT);
    return k&&Number.isFinite(start)&&!f.ended&&!f.demo?[{k,start,teams}]:[];
  });
  const rows=[];
  for(const [channelId,a,b,titles] of JSON.parse(parsed.stdout)){
    const from=parseXmltvTime(a), until=parseXmltvTime(b);
    if(from===null||until===null||until<=from)continue;
    const keys=new Set(titles.map(t=>key(t.trim().split(/\s+(?:vs\.?|v\.?)\s+/i))).filter(Boolean));
    const matches=eligible.filter(f=>keys.has(f.k)&&from<=f.start&&f.start<until&&f.start-from<=90*60000);
    if(matches.length!==1)continue;
    const m=matches[0];
    rows.push({channelId,teams:m.teams,eventStart:utc(m.start),from:utc(from),until:utc(until)});
  }
  const counts=new Map(), id=r=>JSON.stringify([key(r.teams),r.eventStart]);
  for(const r of rows)counts.set(id(r),(counts.get(id(r))??0)+1);
  return {programmes:rows.filter(r=>counts.get(id(r))===1).sort((a,b)=>a.eventStart.localeCompare(b.eventStart)||a.channelId.localeCompare(b.channelId)||key(a.teams).localeCompare(key(b.teams)))};
}
async function download(rawUrl,limit=MAX) {
  const u=new URL(rawUrl);
  if(u.protocol!=='https:'||u.username||u.password||u.hash||u.port)throw Error('Only direct HTTPS metadata sources are supported');
  const response=await fetch(u,{redirect:'error',signal:AbortSignal.timeout(18000)});
  if(!response.ok||!response.body){await response.body?.cancel();throw Error('Metadata source unavailable');}
  const reader=response.body.getReader(), chunks=[];
  let total=0;
  try {
    for (;;) {
      const {done,value}=await reader.read();
      if(done)break;
      total+=value.length;
      if(total>limit){await reader.cancel();throw Error('Metadata source exceeds size limit');}
      chunks.push(value);
    }
  } finally {reader.releaseLock();}
  return Buffer.concat(chunks,total);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
  try {
    const { SENA_EPG_XMLTV_URL, SENA_EPG_CHANNEL_MAP, SENA_EPG_FIXTURES_URL }=process.env;
    const channelMap=JSON.parse(SENA_EPG_CHANNEL_MAP||'{}');
    if(!SENA_EPG_XMLTV_URL||!Object.keys(channelMap??{}).length)throw Error('Approved XMLTV URL and channel map required');
    const [xml,fixtureRaw]=await Promise.all([download(SENA_EPG_XMLTV_URL),download(SENA_EPG_FIXTURES_URL||fixturesDefault,2*1024*1024)]);
    const fixture=JSON.parse(fixtureRaw.toString('utf8'));
    if(!Array.isArray(fixture.matches))throw Error('Fixture source response is invalid');
    const guide=convertGuide(xml,fixture.matches,channelMap);
    await mkdir('public',{recursive:true});
    await writeFile('public/guide.json.tmp',JSON.stringify(guide,null,2)+'\n');
    await rename('public/guide.json.tmp','public/guide.json');
    console.log(`Synced ${guide.programmes.length} exact programmes.`);
  } catch (e) {
    console.error('Guide update failed; previous output left unchanged.');
    process.exitCode=1;
  }
}
