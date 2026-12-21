import {createHmac} from 'node:crypto';
const DAY = 86400000, IST = 19800000, PAGE = 50;
const isoDay = ms => new Date(ms).toISOString().slice(0,10);
const viewDate = text => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return NaN;
  const utc = Date.parse(text+'T00:00:00Z');
  return Number.isFinite(utc) && isoDay(utc) === text ? utc-IST : NaN;
};
const numeric = x => Number.isFinite(x) ? x : null;
const order = (a,b) => b.at-a.at || (a.key < b.key ? 1 : a.key > b.key ? -1 : 0);
export function accountLedger(db,viewer,input={},now=Date.now()) {
  if (!viewer) return [401,{error:'Please log in to open the account ledger'}];
  const permitted = u => u.id===viewer.id || viewer.role==='super' ||
    (viewer.role==='admin' && u.role==='user' && u.by===viewer.id);
  const visible = new Map(Object.values(db.users).filter(permitted).map(u=>[u.id,u]));
  const selected=input.id || (viewer.role==='user' ? viewer.id : '');
  if (selected && !visible.has(selected)) return [404,{error:'No such ledger account'}];
  const from=input.from ?? isoDay(now+IST-6*DAY), to=input.to ?? isoDay(now+IST);
  const start=viewDate(from), last=viewDate(to);
  if (!Number.isFinite(start) || !Number.isFinite(last) || start>last || last-start>=366*DAY)
    return [400,{error:'Choose a valid From and To date, up to 366 days at a time'}];
  let cursor=null;
  if (input.before) {
    const [_,ms,key]=String(input.before).match(/^(\d{1,16}):([a-f0-9]{32})$/)??[];
    if (!key || !Number.isSafeInteger(+ms)) return [400,{error:'Invalid ledger page'}];
    cursor={at:+ms,key};
  }
  const inRange=at=>Number.isSafeInteger(at) && at>=start && at<last+DAY && at<=now;
  const eligible=id=>visible.has(id) && (!selected || selected===id);
  const key=(type,index)=>createHmac('sha256',db.secret||'local-ledger-test')
    .update(JSON.stringify(['ledger-cursor-v1',viewer.id,type,index])).digest('hex').slice(0,32);
  const entries=[];
  for (const [i,b] of (db.bets??[]).entries()) {
    if(!eligible(b.uid) || (!inRange(b.at) && !inRange(b.at2)))continue;
    // Existing Exchange records are Cricket-only. New entries may carry an explicit sport.
    const common={account:b.uid,sport:b.sport||'Cricket',match:b.match||null,matchId:b.mid||null,market:b.mkName||null,
      selection:b.runner||null,side:b.kind||null,marketType:b.type||null,
      rate:numeric(b.rate),line:numeric(b.line),stake:numeric(b.stake),risk:numeric(b.risk),status:b.st||'open'};
    if(inRange(b.at))entries.push({...common,key:key('placement',i),at:b.at,kind:'placed'});
    if(b.st && inRange(b.at2))entries.push({...common,key:key('settlement',i),at:b.at2,kind:'settled',profit:numeric(b.pl)});
  }
  for (const [i,g] of (db.pointGrants??[]).entries()) {
    if (!inRange(g.at) || !Number.isFinite(g.amount) || (!eligible(g.playerId) && !eligible(g.grantedBy))) continue;
    entries.push({key:key('grant',i),at:g.at,kind:g.kind==='allocation'?'allocation':g.kind==='return'?'return':'points',
      fromAccount:visible.has(g.grantedBy)?g.grantedBy:null,toAccount:visible.has(g.playerId)?g.playerId:null,amount:g.amount,
      ...(viewer.role==='super'&&g.funding==='super-unlimited'?{funding:g.funding}:{})});
  }
  const filtered=entries.sort(order).filter(e=>!cursor||order(e,cursor)>0);
  const page=filtered.slice(0,PAGE);
  const accounts=viewer.role==='user'?[]:[...visible.values()].map(u=>({id:u.id,name:u.name||u.id,role:u.role}));
  return [200,{from,to,selected,accounts,entries:page,nextBefore:filtered.length>PAGE?page.at(-1).at+':'+page.at(-1).key:null}];
}
