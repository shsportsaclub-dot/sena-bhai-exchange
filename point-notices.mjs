export function createPointNotices(maxPerAccount=40){
  const inbox=new Map(),waiting=new Map();
  let listeners=0;
  function add(row){
    if(!row?.noticeId||!row.noticeFor||!Number.isSafeInteger(row.at)||
      (row.kind!=='technical'&&(!Number.isSafeInteger(row.amount)||(row.kind==='technical-void'?row.amount<0:row.amount<=0))))return;
    const uid=row.noticeFor, current=inbox.get(uid)||[];
    if(current.some(n=>n.id===row.noticeId))return;
    const notice=row.kind==='technical'?{id:row.noticeId,kind:'technical',match:row.match,at:row.at}:
      row.kind==='technical-void'?{id:row.noticeId,kind:'technical-void',match:row.match,amount:row.amount,at:row.at,balanceAfter:row.balanceAfter,cause:row.cause}:
      {id:row.noticeId,kind:row.kind==='return'?'returned':'added',amount:row.amount,at:row.at,balanceAfter:row.balanceAfter};
    inbox.set(uid,[notice,...current].slice(0,maxPerAccount));
    for(const done of waiting.get(uid)||[])done();
  }
  function rebuild(rows){inbox.clear();for(const row of rows)add(row);for(const set of waiting.values())for(const done of set)done();}
  function read(uid){return inbox.get(uid)||[];}
  function wait(uid,response){
    if(response.destroyed)return Promise.resolve(false);
    const set=waiting.get(uid)||new Set();
    if(set.size>=4||listeners>=200)return Promise.resolve(false);
    return new Promise(resolve=>{
      const finish=()=>{
        clearTimeout(timeout);
        response.off('close',finish);
        if(set.delete(finish))listeners--;
        if(!set.size)waiting.delete(uid);
        resolve(true);
      };
      const timeout=setTimeout(finish,18000);
      set.add(finish);waiting.set(uid,set);listeners++;
      response.once('close',finish);
    });
  }
  return {add,rebuild,read,wait};
}
export function normalizeMobile(value){
  if(value==null||value==='')return '';
  if(typeof value!=='string'||value.length>35)return null;
  const text=value.trim().replace(/[\s().-]/g,'');
  if(!text)return '';
  if(/^\d{10}$/.test(text))return '+91'+text;
  if(/^91\d{10}$/.test(text))return '+'+text;
  return /^\+[1-9]\d{7,14}$/.test(text)?text:null;
}
