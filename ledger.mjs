import {createHmac} from 'node:crypto';
const DAY = 86400000, IST = 19800000, PAGE = 100;
const isoDay = ms => new Date(ms).toISOString().slice(0,10);
const viewDate = text => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return NaN;
  const utc = Date.parse(text+'T00:00:00Z');
  return Number.isFinite(utc) && isoDay(utc) === text ? utc-IST : NaN;
};
const numeric = x => Number.isFinite(x) ? x : null;
const order = (a,b) => b.at-a.at || (a.key < b.key ? 1 : a.key > b.key ? -1 : 0);
const settlementCredit=b=>Number.isFinite(b.risk)&&Number.isFinite(b.pl)?b.risk+b.pl:null;
const samePoints=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<1e-7;
export function reconcileWallet(db,u,now=Date.now()){
  if(u?.role!=='user'||u.deletedAt||!Number.isSafeInteger(u.created)||u.created<now-365*DAY||u.created>now||!Number.isFinite(u.pts))return new Map();
  const movements=[];
  for(const [i,b] of (db.bets??[]).entries()){
    if(b.uid!==u.id)continue;
    movements.push({ref:'placement:'+(b.id??i),at:b.at,delta:Number.isFinite(b.risk)?-b.risk:null,recorded:b.placedBalanceAfter});
    if(b.st)movements.push({ref:'settlement:'+(b.id??i),at:b.at2,delta:settlementCredit(b),recorded:b.settledBalanceAfter});
  }
  for(const [i,g] of (db.pointGrants??[]).entries()){
    if(g.kind==='allocation')continue;
    if(g.kind==='return'?g.grantedBy===u.id:g.playerId===u.id)movements.push({
      ref:'grant:'+i,at:g.at,delta:Number.isFinite(g.amount)&&g.amount>0?(g.kind==='return'?-g.amount:g.amount):null,
      recorded:g.kind==='return'?g.fromBalanceAfter??g.balanceAfter:g.toBalanceAfter??g.balanceAfter
    });
  }
  if(movements.some(x=>!Number.isSafeInteger(x.at)||x.at<u.created||x.at>now||!Number.isFinite(x.delta)))return new Map();
  movements.sort((a,b)=>a.at-b.at);
  let balance=0,tiedBalance=0;
  const results=new Map();
  for(let i=0;i<movements.length;i++){
    const x=movements[i],prior=movements[i-1],next=movements[i+1];
    if(prior?.at!==x.at)tiedBalance=balance;
    balance+=x.delta;
    if(prior?.at===x.at||next?.at===x.at)continue;
    if(balance<-1e-7||(Number.isFinite(x.recorded)&&!samePoints(balance,x.recorded)))return new Map();
    if(tiedBalance>=-1e-7)results.set(x.ref,Math.round(balance*1e8)/1e8||0);
  }
  return samePoints(balance,u.pts)?results:new Map();
}
function csvCell(v){
  if(v==null)return '';
  if(typeof v==='number')return Number.isFinite(v)?String(v):'';
  let text=String(v);
  if(/^[\s\u0000-\u001f]*[=+@-]/.test(text)||/^[\t\r\n]/.test(text))text="'"+text;
  return /[",\r\n]/.test(text)?'"'+text.replaceAll('"','""')+'"':text;
}
const csvTime=new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:true});
function transactionCsv(entries){
  const cell=(values)=>values.map(csvCell).join(',');
  const headers=['Date and time (IST)','Account','Transaction','Match','Market','Selection','Rate','Stake (points)','Risk (points)','Status','Result net (points)','Debit (points)','Balance after (points)','Credit (points)','Balance source'];
  return '\uFEFF'+[cell(headers),...entries.map(x=>cell([
    csvTime.format(x.at).replace(/\b(am|pm)\b/i,s=>s.toUpperCase()),x.walletAccount||x.account,
    x.kind==='points'?(x.deposit==='refill'?'Refill points deposit':'Initial points deposit'):({allocation:'Admin allocation',return:x.credit>0?'Points Transfer In':'Points Transfer Out',placed:'Placement',settled:'Settlement'})[x.kind],
    x.match,x.market,x.selection,x.rate??x.line,x.stake,x.risk,x.status,x.profit,x.debit,x.balanceAfter,x.credit,x.balanceSource
  ]))].join('\r\n')+'\r\n';
}
export function accountLedger(db,viewer,input={},now=Date.now()) {
  if (!viewer) return [401,{error:'Please log in to open the account ledger'}];
  const permitted = u => u.id===viewer.id || viewer.role==='super' ||
    (viewer.role==='admin' && u.role==='user' && u.by===viewer.id);
  const visible = new Map(Object.values(db.users).filter(permitted).map(u=>[u.id,u]));
  const selected=input.id || (viewer.role==='user' ? viewer.id : '');
  if (selected && !visible.has(selected)) return [404,{error:'No such ledger account'}];
  const from=input.from ?? isoDay(now+IST-9*DAY), to=input.to ?? isoDay(now+IST);
  const start=viewDate(from), last=viewDate(to);
  if (!Number.isFinite(start) || !Number.isFinite(last) || start>last || last-start>=360*DAY || from<isoDay(now+IST-365*DAY) || to>isoDay(now+IST))
    return [400,{error:'Choose a valid From and To date, up to 360 days at a time'}];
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
  const selectedUser=visible.get(selected);
  const reconciled=reconcileWallet(db,selectedUser,now);
  const wallet=(uid,delta,after,ref)=>{
    const persisted=numeric(after),inferred=uid===selected?numeric(reconciled.get(ref)):null;
    return {walletAccount:visible.has(uid)?uid:null,debit:delta==null?null:Math.max(-delta,0),balanceAfter:persisted??inferred,credit:delta==null?null:Math.max(delta,0),
      balanceSource:persisted!==null?'recorded':inferred!==null?'reconciled':null};
  };
  for (const [i,b] of (db.bets??[]).entries()) {
    if(!eligible(b.uid) || (!inRange(b.at) && !inRange(b.at2)))continue;
    // Existing Exchange records are Cricket-only. New entries may carry an explicit sport.
    const common={account:b.uid,sport:b.sport||'Cricket',match:b.match||null,matchId:b.mid||null,market:b.mkName||null,
      selection:b.runner||null,side:b.kind||null,marketType:b.type||null,
      rate:numeric(b.rate),line:numeric(b.line),stake:numeric(b.stake),risk:numeric(b.risk),status:b.st||'open'};
    if(inRange(b.at))entries.push({...common,key:key('placement',b.id??i),at:b.at,kind:'placed',...wallet(b.uid,Number.isFinite(b.risk)?-b.risk:null,b.placedBalanceAfter,'placement:'+(b.id??i))});
    if(b.st && inRange(b.at2))entries.push({...common,key:key('settlement',b.id??i),at:b.at2,kind:'settled',profit:numeric(b.pl),...wallet(b.uid,settlementCredit(b),b.settledBalanceAfter,'settlement:'+(b.id??i))});
  }
  const creditedAccounts=new Set();
  for (const [i,g] of (db.pointGrants??[]).entries()) {
    const credit=g.kind!=='allocation'&&g.kind!=='return'&&Number.isFinite(g.amount)&&g.amount>0&&!!g.playerId;
    const deposit=credit?(creditedAccounts.has(g.playerId)?'refill':'initial'):null;
    if(credit)creditedAccounts.add(g.playerId);
    if (!inRange(g.at) || !Number.isFinite(g.amount) || (!eligible(g.playerId) && !eligible(g.grantedBy))) continue;
    const perspective=selected||((g.kind==='return')?g.grantedBy:g.playerId);
    const fromSide=perspective===g.grantedBy;
    const walletRole=visible.get(perspective)?.role;
    const after=fromSide?(g.fromBalanceAfter??(g.kind==='return'?g.balanceAfter:null)):
      (g.toBalanceAfter??(g.kind!=='return'?g.balanceAfter:null));
    const walletMove=walletRole==='super'?wallet(perspective,null,null,''):
      wallet(perspective,fromSide?-g.amount:g.amount,after,'grant:'+i);
    entries.push({...walletMove,key:key('grant',i),at:g.at,kind:g.kind==='allocation'?'allocation':g.kind==='return'?'return':'points',
      fromAccount:visible.has(g.grantedBy)?g.grantedBy:null,toAccount:visible.has(g.playerId)?g.playerId:null,amount:g.amount,...(deposit?{deposit}:{}),
      ...(viewer.role==='super'&&g.funding==='super-unlimited'?{funding:g.funding}:{})});
  }
  const summary=selectedUser?.role==='user'?{profit:0,loss:0,balance:numeric(selectedUser.pts)}:null;
  if(summary)for(const row of entries)if(row.kind==='settled'&&Number.isFinite(row.profit)){
    if(row.profit>0)summary.profit+=row.profit;
    else if(row.profit<0)summary.loss-=row.profit;
  }
  entries.sort(order);
  if(input.export==='csv')return [200,{csv:transactionCsv(entries),filename:'Sena-Transactions-'+from+'-to-'+to+'.csv'}];
  const view=input.type==='deposits'?'deposits':'all';
  const filtered=entries.filter(e=>(view==='all'||e.kind==='points')&&(!cursor||order(e,cursor)>0));
  const page=filtered.slice(0,PAGE);
  const accounts=viewer.role==='user'?[]:[...visible.values()].map(u=>({id:u.id,name:u.name||u.id,role:u.role}));
  return [200,{from,to,selected,accounts,summary,view,entries:page,nextBefore:filtered.length>PAGE?page.at(-1).at+':'+page.at(-1).key:null}];
}
