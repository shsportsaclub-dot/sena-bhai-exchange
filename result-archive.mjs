const LIMIT=300;
export function recentResults(records){
  return Object.values(records).sort((a,b)=>b.finishedAt-a.finishedAt||a.id.localeCompare(b.id));
}
export function rememberResult(records,match,view,now=Date.now()){
  if (!match?.ended || match.demo || ![-1,0,1].includes(match.winner) || typeof match.id!=='string') return false;
  const old=Object.hasOwn(records,match.id)?records[match.id]:null;
  const {id,league,teams,fmt,balls,inn,sc,batFirst,status,time,rank,venue,target,testInnings,comparison}=view;
  const snapshot={id,league,teams,fmt,balls,inn,sc,batFirst,status,time,rank,venue,target,testInnings,comparison,
    started:true,ended:true,resultKnown:true,marketClosed:true,oddsAvailable:false,susp:true,mo:null,markets:[],
    finishedAt:old?.finishedAt??now};
  // Copy the view: the live feed mutates score arrays in place.
  const archived=JSON.stringify(snapshot);
  if(JSON.stringify(old)===archived)return false;
  Object.defineProperty(records,match.id,{value:JSON.parse(archived),enumerable:true,writable:true,configurable:true});
  if (Object.keys(records).length>LIMIT) for(const row of recentResults(records).slice(LIMIT))delete records[row.id];
  return true;
}
