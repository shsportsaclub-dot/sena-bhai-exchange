// Deployment owner supplies only programme metadata and direct streams approved for this site's audience.
const norm = s => typeof s === 'string' ? s.normalize('NFKC').toLowerCase().trim().replace(/\s+/g,' ') : '';
const teamKey = teams => {
  if (!Array.isArray(teams) || teams.length !== 2) return '';
  const names = teams.map(t => norm(typeof t === 'string' ? t : t?.n));
  return names.every(Boolean) && names[0] !== names[1] ? JSON.stringify(names.sort()) : '';
};
function clock(value, allowShUtc=false) {
  if (typeof value !== 'string') return NaN;
  if (allowShUtc && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(value)) value += 'Z';
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(value)) return NaN;
  const n = Date.parse(value);
  return Number.isFinite(n) && new Date(n).toISOString().replace('.000Z','Z') === value ? n : NaN;
}
function approvedUrl(raw) {
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' && !u.username && !u.password && !u.port && !u.search && !u.hash && /\.m3u8$/i.test(u.pathname) ? u.href : '';
  } catch { return ''; }
}
export function createIptvMatcher(raw) {
  let config;
  try { config=JSON.parse(raw || '{}'); } catch { config={}; }
  const rows=Array.isArray(config?.channels) ? config.channels : [];
  const channels=new Map();
  for (const row of rows) {
    if (typeof row?.id !== 'string' || !row.id) continue;
    channels.set(row.id,!channels.has(row.id) && row.authorizedForSite === true ? approvedUrl(row.url) : '');
  }
  const programs=(Array.isArray(config?.programmes) ? config.programmes : []).flatMap(row=>{
    const key=teamKey(row?.teams), start=clock(row?.eventStart), from=clock(row?.from), until=clock(row?.until), url=channels.get(row?.channelId);
    return key && url && Number.isFinite(start) && from <= start && start < until ? [{key,start,from,until,url}] : [];
  });
  return (match,now=Date.now())=>{
    if (!match?.started || match.demo || match.ended) return null;
    const key=teamKey(match.teams), start=clock(match.time,true);
    const found=programs.filter(p=>p.key===key && p.start===start && p.from<=now && now<p.until);
    return found.length===1 ? found[0].url : null;
  };
}
