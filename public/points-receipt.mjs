import {profitIf,riskOf} from './rates.mjs';

function valid(b) {
  if(!Number.isSafeInteger(b?.stake)||b.stake<1)return false;
  if(b.type==='fancy')return ['yes','no'].includes(b.kind)&&Number.isFinite(b.line);
  return ['odds','bm'].includes(b.type)&&['back','lay'].includes(b.kind)&&
    Number.isFinite(b.rate)&&b.rate>(b.type==='odds'?1:0);
}
export function pointReceipt(b) {
  if(!valid(b))return null;
  const status={won:'Won',lost:'Lost',void:'Void'}[b.st] || (b.st?'Settled':'Open');
  const risk=Number.isSafeInteger(b.risk)&&b.risk>=0?b.risk:Math.round(riskOf(b));
  const possible=b.st?null:Math.round(b.type==='fancy'||b.kind==='lay'?b.stake:riskOf({...b,kind:'lay'}));
  const net=b.st&&Number.isSafeInteger(b.pl)?b.pl:null;
  return {rate:b.type==='fancy'?'Line '+b.line:b.type==='odds'?b.rate.toFixed(2):b.rate+' / 100',
    stake:b.stake,risk:Number.isSafeInteger(risk)&&risk>=0?risk:null,
    possible:Number.isSafeInteger(possible)&&possible>=0?possible:null,net,status};
}
export function matchPointScenarios(bets,teams) {
  if(teams.length!==2||new Set(teams).size!==2||teams.some(t=>typeof t!=='string'||!t))return [];
  const open=bets.filter(b=>!b?.st&&b?.type!=='fancy');
  if(!open.length||open.some(b=>!valid(b)||!teams.includes(b.runner)))return [];
  const outcomes=teams.map(team=>({team,net:open.reduce((sum,b)=>sum+Math.round(profitIf(b,team)),0)}));
  return outcomes.every(x=>Number.isSafeInteger(x.net))?outcomes:[];
}

export function matchOutcomePreview(bets,teams) {
  const open=bets.filter(b=>!b?.st&&b?.type!=='fancy');
  const scenarios=matchPointScenarios(open,teams);
  const rows=scenarios.map(({team,net})=>({
    team,placed:open.reduce((total,b)=>total+(b.runner===team?b.stake:0),0),
    userNet:net,managementNet:-net||0,
  }));
  return rows.every(x=>Number.isSafeInteger(x.placed))?rows:[];
}
