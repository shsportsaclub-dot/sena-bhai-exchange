// Verified public results, read only. These are not live-feed fixtures or eligible to take points.
const finals = [
  ['official-test-ca-40186','Australia','AUS','New Zealand','NZ','2026-12-17T00:30:00Z','Adelaide Oval','New Zealand won','https://www.cricket.com.au/news/4625004/live-blog-scores-video-highlights-wicket-replays-updates-latest-news-australia-new-zealand-first-test-xi-adelaide-oval'],
  ['official-test-ecb-113400','South Africa','SA','England','ENG','2026-12-17T08:00:00Z','DP World Wanderers','England won by 218 runs','https://www.icc-cricket.com/tournaments/world-test-championship/news/england-breach-south-africa-resistance-to-win-wanderers-test']
];
export const officialTests=finals.map(([id,a,sa,b,sb,time,venue,status,resultSource])=>({
  id,league:'ICC World Test Championship',fmt:'Test',teams:[{n:a,s:sa},{n:b,s:sb}],time,venue,status,resultSource,
  started:true,ended:true,resultKnown:true,marketClosed:true,oddsAvailable:false,susp:true,mo:null,markets:[],rank:999,testInnings:[]
}));
const sides=m=>m.teams.map(t=>t.n.toLowerCase().replace(/\s+men$/,'')).sort().join('|');
export function missingOfficialTests(rows){
  return officialTests.filter(m=>!rows.some(r=>/\btest\b/i.test(r.fmt)&&String(r.time).slice(0,10)===m.time.slice(0,10)&&sides(r)===sides(m)));
}
