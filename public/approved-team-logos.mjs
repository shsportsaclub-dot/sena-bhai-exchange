import {GENERATED_TEAM_DPS} from './generated-team-dps.mjs';
// Exact PCB National T20 Cup Silver 2026/27 identities; not reusable artwork.
const SEASON='2026-27';
export const SILVER_TEAM_KEYS=Object.freeze([
 'larkana-bulls','islamabad-leopards','azad-jammu-and-kashmir-jaguars','lahore-eagles','peshawar-panthers','sialkot-bisons',
 'rawalpindi-rams','fata-cheetahs','quetta-bears','hyderabad-hawks','dera-murad-jamali-ibexes','peshawar-markhors'
]);
const aliases=new Map([['ajk-jaguars','azad-jammu-and-kashmir-jaguars'],['dmj-ibexes','dera-murad-jamali-ibexes']]);
const keys=new Set(SILVER_TEAM_KEYS);
// Add only editor-reviewed, licensed current-season artwork. Research links do not count as approval.
export const APPROVED_SILVER_LOGOS=Object.freeze({});
function silverTeamKey(m,team){
 const league=String(m?.league??'').trim(), day=String(m?.time??'').slice(0,10);
 if(!/^national t20 cup silver 2026(?:[-/]27)?$/i.test(league)||!/^2026-12-(?:1[89]|2[0-5])$/.test(day)||m.demo)return null;
 const name=String(team?.n??'').trim().toLowerCase().replace(/[^a-z0-9]+/g,'-');
 const key=aliases.get(name)??name;
 // PCB and the score feed disagree on the Peshawar side of this particular fixture.
 if(!keys.has(key)||(m.id==='ykm59fa156d8f'&&key==='peshawar-panthers'))return null;
 return key;
}
export function teamLogoSource(m,team,approved=APPROVED_SILVER_LOGOS){
 const key=silverTeamKey(m,team);
 if(!key||!approved||!Object.hasOwn(approved,key))return null;
 const entry=approved[key];
 if(entry?.rights!=='approved'||entry.season!==SEASON||!/^https:\/\/[a-z0-9.-]+\//i.test(entry.source??''))return null;
 if(entry.file!==key+'.png'&&entry.file!==key+'.webp')return null;
 return '/team-logos/pk-silver-2026-27/'+entry.file;
}

export function originalTeamDP(m,team){
 const key=silverTeamKey(m,team);
 return key&&GENERATED_TEAM_DPS.includes(key)?'/team-dps/silver-2026-27/'+key+'.svg':null;
}
