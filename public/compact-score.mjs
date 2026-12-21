const clean=s=>String(s??'').trim().toLowerCase().replace(/\s+/g,' ');
const int=x=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0;
const num=x=>typeof x==='string'&&/^\d+$/.test(x)?Number(x):x;
const rate=(runs,balls)=>balls>0?Math.round(runs*600/balls)/100:null;
const validScore=s=>s&&int(s.r)&&int(s.w)&&s.w<=10&&int(s.b);
const special=s=>/\bsuper[- ]over\b/i.test(String(s??''));
const interruption=s=>/\b(?:rain|reduced|revised|shortened|dls|duckworth|abandoned|delay)\b/i.test(String(s??''));
const scheduledOvers=fmt=>/\bt20i?\b/i.test(fmt??'')?20:/\bodi\b/i.test(fmt??'')?50:/\bt10\b/i.test(fmt??'')?10:null;

export function readChaseSnapshot(live,score,teamNames,status=''){
  if(!validScore(score)||!live||special(status)||special(live.state)||special(live.text))return null;
  const target=num(live.target),gotInnings=live.innings!=null&&live.innings!=='',inn=num(live.innings);
  const team=clean(live.team);
  const knownTeam=!!team&&teamNames.some(n=>clean(n)===team);
  if((gotInnings&&inn!==2&&!/\b(?:innings?|inn)\s*2\b/i.test(String(inn)))||(team&&!knownTeam)||(!gotInnings&&!knownTeam)||!int(target)||target===0)return null;
  const runsLeft=Math.max(0,target-score.r),givenNeed=num(live.need),left=num(live.ballsLeft);
  if(live.need!=null&&(!int(givenNeed)||givenNeed!==runsLeft))return null;
  const ballsLeft=int(left)&&left<=300?left:null;
  return {target,runsLeft,ballsLeft,rrr:rate(runsLeft,ballsLeft),r:score.r,b:score.b};
}

export function firstInningsAt(points,label,final,at,deliveries=[]){
  if(!validScore(final)||!int(at)||at>final.b||!clean(label))return null;
  if(at===final.b)return {r:final.r,w:final.w,b:at};
  if(!at)return {r:0,w:0,b:0};
  const snapshot=(Array.isArray(points)?points:[]).findLast(p=>clean(p?.inning)===clean(label)&&num(p?.balls)===at&&int(num(p.r))&&num(p.r)<=final.r&&int(num(p.w))&&num(p.w)<=final.w);
  if(snapshot)return {r:num(snapshot.r),w:num(snapshot.w),b:at};

  // Rebuild a checkpoint only from a complete, reconciled first innings, never from a truncated feed.
  const isOn=v=>v===true||v===1||v==='1';
  const picks=new Map();
  for(const [index,row] of (Array.isArray(deliveries)?deliveries:[]).entries()){
    if(num(row?.inning??row?.innings)!==1||isOn(row?.superOver)||special(row?.stage))continue;
    picks.set(row.id??row._key??'row:'+index,row);
  }
  const rows=[...picks.values()].sort((a,b)=>Number(a.over)-Number(b.over)||Number(a.ball)-Number(b.ball));
  let r=0,w=0,b=0,found=null;
  for(const row of rows){
    const over=num(row.over),slot=typeof row.ball==='string'&&/^\d+(?:\.\d+)?$/.test(row.ball)?Number(row.ball):row.ball;
    const value=num(row.runs),extra=isOn(row.wide)||isOn(row.noball);
    if(!int(over)||!Number.isFinite(slot)||slot<0||slot>=7||!int(value))return null;
    if(!extra){
      if(!Number.isInteger(slot)||slot<1||slot>6||over*6+slot!==b+1)return null;
      b++;
    }
    r+=value;if(isOn(row.wicket)||isOn(row.out))w++;
    if(b===at)found={r,w,b};
  }
  return b===final.b&&r===final.r&&w===final.w?found:null;
}

export function scoreMetrics(match){
  const s=match.sc?.[match.inn],closing=match.ended||match.marketClosed;
  const active=validScore(s)&&(match.started||s.b>0);
  const crr=active?rate(s.r,s.b):null;
  const limit=scheduledOvers(match.fmt);
  const openRegulation=!closing&&!special(match.status);
  let projection=null,chase=null,comparison=null;
  if(active&&openRegulation&&match.inn===0&&crr!==null&&limit&&s.b<=limit*6&&!interruption(match.status)&&!match.shortenedInnings){
    const total=Math.round(s.r*limit*6/s.b);
    projection={overs:limit,total,target:total+1};
  }
  if(active&&match.inn===1&&!special(match.status)){
    const c=match.chase;
    if(openRegulation&&c&&c.r===s.r&&c.b===s.b)chase=c;
    const first=match.comparison;
    if(validScore(first)&&first.b===s.b&&s.b>0)comparison={first,second:s};
  }
  return {crr,projection,chase,comparison};
}

export function selectCompactPrices(rows){
  if(!Array.isArray(rows)||rows.length!==2||!rows.every(r=>r?.team&&Number.isFinite(r.back)&&Number.isFinite(r.lay)&&r.back>1&&r.lay>=r.back)||rows[0].team===rows[1].team||rows[0].back===rows[1].back)return [];
  const favourite=rows[0].back<rows[1].back?0:1;
  return rows.map((row,i)=>i===favourite
    ?{team:row.team,label:'Back',style:'bk',price:row.back}
    :{team:row.team,label:'Lay',style:'ly',price:row.lay});
}
export function formatCompactPrice(price,format='decimal'){
  if(!Number.isFinite(price)||price<=1)return '';
  if(format!=='board')return price.toFixed(2);
  const profitHundredths=Math.round(price*100)-100;
  if(!Number.isSafeInteger(profitHundredths)||profitHundredths<1)return '';
  // Compact board convention: 1.67 displays as 67; 2.54 displays as 1.54.
  return profitHundredths<100?String(profitHundredths).padStart(2,'0'):(profitHundredths/100).toFixed(2);
}
