// BCCI finals for two exact stale feed fixtures. Availability only: this does
// not supply the settlement winner or mutate live account balances.
const finals=new Map([
 ['ykmc6e7055356',{teams:['Tamil Nadu','Andhra'],start:'2026-12-21T03:30:00Z',status:'Tamil Nadu won by 119 runs',
   source:'https://www.bcci.tv/matches/ec9076ad-cd01-4300-b33a-a3517541532c/tamil-nadu-vs-andhra'}],
 ['ykm1cf409e5a5',{teams:['Madhya Pradesh','Bihar'],start:'2026-12-21T03:30:00Z',status:'Madhya Pradesh won by 124 runs',
   source:'https://www.bcci.tv/matches/a5a4889a-8c48-41da-ba54-9f063f745b0c/madhya-pradesh-vs-bihar'}],
]);
const exactStart=t=>Date.parse(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(t??'')?t+'Z':t);
export function officialDomesticClosure(m){
 const f=finals.get(m?.id);
 if(!f||m.demo||!/^Vijay Hazare Trophy Elite 2026-27$/i.test(m.league??'')||
    exactStart(m.time)!==Date.parse(f.start)||m.teams?.length!==2||
    [...m.teams.map(t=>t.n)].sort().join('|')!==[...f.teams].sort().join('|'))return null;
 return f;
}
