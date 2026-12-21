export const DAY=86_400_000, IST=19_800_000, HISTORY_MAX_DAYS=360, RETENTION_DAYS=365;
const final=new Set(['won','lost','void','win','loss','refunded','cashed_out','cashed-out']);
const day=ms=>new Date(ms).toISOString().slice(0,10);
export function retainedPlacements(bets,now=Date.now()){
  const cutoff=now-RETENTION_DAYS*DAY;
  return bets.filter(b=>!final.has(b.st)||!Number.isSafeInteger(b.at)||b.at<=0||b.at>cutoff);
}
function date(text){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(text))return NaN;
  const t=Date.parse(text+'T00:00:00Z');
  return Number.isFinite(t)&&day(t)===text?t-IST:NaN;
}
export function historyDates({from,to}={},now=Date.now()){
  const today=day(now+IST),earliest=day(now+IST-RETENTION_DAYS*DAY);
  const first=from||day(now+IST-9*DAY),last=to||today;
  const start=date(first),end=date(last);
  if(!Number.isFinite(start)||!Number.isFinite(end)||first<earliest||last>today||end-start<0||end-start>=HISTORY_MAX_DAYS*DAY)return null;
  return {from:first,to:last,start,end:end+DAY,earliest,today};
}
