// Availability only. Settlement still requires the trusted ended flag and result.
const low=value=>typeof value==='string'?value.trim().toLowerCase().replace(/\s+/g,' '):'';
export function finalStatus(match,text){
 const status=low(text);
 if (/^(?:match (?:ended|finished|complete|completed|abandoned|cancelled|canceled|tied|drawn)|no result|tie|tied|abandoned)[.!]?$/.test(status)) return true;
 const names=(match?.teams??[]).flatMap(t=>[low(t?.n),low(t?.s)]).filter(Boolean);
 return names.some(n=>status.startsWith(n+' ')&&/^(?:won|wins)(?: by \d+ (?:runs?|wickets?)(?:\b.*)?| \((?:dls|dl|d\/l|super over)[^)]*\)| on a super over)[.!]?$/.test(status.slice(n.length+1)));
}
export function recordFinalStatus(match,text){
 if(finalStatus(match,text))match.marketFinal=text.trim();
}
export function resultKnown(m){return !!(m?.ended||m?.marketFinal||finalStatus(m,m?.statusText));}
export function marketClosed(m){
 if(resultKnown(m))return true;
 const target=m?.target;
 return !!(m?.started&&m.inn===1&&/^(?:t20|odi|t10)$/i.test(m.fmt||'')&&
   Number.isSafeInteger(target)&&target>0&&Number.isSafeInteger(m.sc?.[1]?.r)&&m.sc[1].r>=target);
}

export function isSuperOverPhase(m){
 return [m?.stage,m?.statusText,m?.status,m?.marketFinal].some(x=>/\bsuper[- ]over\b/i.test(String(x??'')));
}
