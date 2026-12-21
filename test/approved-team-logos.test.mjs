import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as logos from '../public/approved-team-logos.mjs';

const base={id:'ordinary-match',league:'National T20 Cup Silver 2026',time:'2026-12-23T06:30:00Z'};
const approval=(slug)=>({file:slug+'.png',rights:'approved',source:'https://www.pcb.com.pk/news-detail/official-assets.html',season:'2026-27'});
test('logo intake requires exact Silver team, competition, season and approved local art',()=>{
 assert.equal(logos.SILVER_TEAM_KEYS.length,12);
 const allowed={'peshawar-panthers':approval('peshawar-panthers'),'dera-murad-jamali-ibexes':approval('dera-murad-jamali-ibexes')};
 assert.equal(logos.teamLogoSource(base,{n:'Peshawar Panthers'},allowed),'/team-logos/pk-silver-2026-27/peshawar-panthers.png');
 assert.equal(logos.teamLogoSource(base,{n:'DMJ Ibexes'},allowed),'/team-logos/pk-silver-2026-27/dera-murad-jamali-ibexes.png');
 assert.equal(logos.teamLogoSource(base,{n:'Peshawar Markhors'},allowed),null);
 assert.equal(logos.teamLogoSource(base,{n:'Sialkot Stallions'},allowed),null);
 assert.equal(logos.teamLogoSource({...base,id:'ykm59fa156d8f'},{n:'Peshawar Panthers'},allowed),null);
 assert.equal(logos.teamLogoSource({...base,league:'National T20 Cup Gold 2026'}, {n:'Peshawar Panthers'}, allowed),null);
 assert.equal(logos.teamLogoSource({...base,time:'2027-12-23T06:30:00Z'}, {n:'Peshawar Panthers'}, allowed),null);
});
test('reference-only, wrong-file and remote artwork cannot appear in Match Centre',()=>{
 for(const d of [
  {...approval('sialkot-bisons'),rights:'reference-only'},
  {...approval('sialkot-stallions')},
  {...approval('sialkot-bisons'),file:'https://example.com/sialkot-bisons.png'},
  {...approval('sialkot-bisons'),season:'2014-15'}
 ])assert.equal(logos.teamLogoSource(base,{n:'Sialkot Bisons'},{'sialkot-bisons':d}),null);
 assert.equal(logos.teamLogoSource(base,{n:'Sialkot Bisons'}),null);
 for(const key of Object.keys(logos.APPROVED_SILVER_LOGOS)) {
  const path=logos.teamLogoSource(base,{n:key.replaceAll('-',' ')});
  assert.ok(path);
  assert.ok(readFileSync(new URL('../public'+path,import.meta.url)).length>32);
 }
});

test('unapproved examples stay outside Match Centre even after generation',()=>{
  const team={n:'Larkana Bulls'};
  assert.equal(logos.teamLogoSource(base,team),null);
  assert.equal(logos.originalTeamDP(base,team),null);
  assert.equal(logos.originalTeamDP({...base,league:'National T20 Cup Gold 2026'},team),null);
  assert.equal(logos.originalTeamDP(base,{n:'Sialkot Stallions'}),null);
});

test('the old mascot generator cannot publish on a schedule or manual run',()=>{
 const workflow=readFileSync(new URL('../.github/workflows/sena-team-dps.yml',import.meta.url),'utf8');
 assert.doesNotMatch(workflow,/schedule:|contents: write|git push|node scripts\/team-dp-worker/);
 assert.match(workflow,/node --test test\/\*\.test\.mjs/);
});
