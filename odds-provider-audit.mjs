// Free provider catalog/event inspection; no price retrieval and no secrets in results.
import {cricketOddsKey} from './odds-tab.mjs';
import {exchangeTeamKey, exchangeTime, usageHeaders} from './exchange-odds.mjs';
const host='https://api.the-odds-api.com/v4/sports';
const teamPair=names=>names.length===2?names.map(exchangeTeamKey).sort().join('~'):null;
const validFixture=m=>!m?.demo&&!m?.ended&&!m?.marketClosed&&Array.isArray(m?.teams)&&m.teams.length===2;
async function request(path,key,fetchImpl){
  let info={state:'network-error',httpStatus:null,quotaRemaining:null};
  try{
    const res=await fetchImpl(host+path,{redirect:'error',signal:AbortSignal.timeout(6000),headers:{accept:'application/json','x-api-key':key}});
    info={state:res.ok?'invalid-response':'http-error',httpStatus:res.status,...usageHeaders(res.headers)};
    if(!res.ok){await res.body?.cancel();return info;}
    const t=await res.text();
    if(t.length>1024*1024)return info;
    const data=JSON.parse(t);
    if(!Array.isArray(data))return info;
    return {...info,state:'ok',data};
  }catch{return info;}
}
export async function probeOddsCatalog({key,fixtures=[],fetchImpl=fetch,now=Date.now}={}){
  const checkedAt=now(),open=fixtures.filter(validFixture),mapped=open.filter(cricketOddsKey);
  const base={checkedAt,open:open.length,mapped:mapped.length,unmapped:open.length-mapped.length};
  if(!key?.trim())return {...base,state:'not-configured',httpStatus:null,fixtures:[]};
  const sports=await request('/',key.trim(),fetchImpl);
  const {data,...result}=sports;
  if(sports.state!=='ok')return {...base,...result,fixtures:[]};
  const keys=[...new Set(mapped.map(cricketOddsKey))],offers=new Set(data.filter(x=>x?.active!==false).map(x=>x?.key));
  const events=await Promise.all(keys.map(async k=>[k,offers.has(k)?await request('/'+k+'/events',key.trim(),fetchImpl):{state:'sport-not-listed',httpStatus:null}]));
  const byKey=new Map(events);
  return {...base,...result,competitions:events.map(([k,r])=>({key:k,state:r.state,httpStatus:r.httpStatus,events:r.data?.length??null})),
    fixtures:mapped.map(m=>{
      const k=cricketOddsKey(m),r=byKey.get(k),team=teamPair(m.teams.map(t=>t.n)),time=exchangeTime(m.time,true);
      const row={id:m.id,sportKey:k};
      if(r.state!=='ok')return {...row,status:r.state};
      const same=r.data.filter(e=>teamPair([e?.home_team,e?.away_team])===team);
      const exact=same.filter(e=>exchangeTime(e.commence_time)===time);
      if(exact.length===1)return {...row,status:'exact-event'};
      if(exact.length>1)return {...row,status:'ambiguous-event'};
      if(same.length===1&&Number.isFinite(time)&&Number.isFinite(exchangeTime(same[0].commence_time)))return {...row,status:'kickoff-mismatch',offsetSeconds:(exchangeTime(same[0].commence_time)-time)/1000};
      return {...row,status:same.length?'ambiguous-event':'team-event-not-listed'};
    })};
}
