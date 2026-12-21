import {teamLogoSource,originalTeamDP} from '../public/approved-team-logos.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {winnerFrom} from '../feed.mjs';
import {settleOutcome} from '../public/rates.mjs';

const fixture={id:'finished-match',league:'Test League',teams:[{n:'Team A'},{n:'Team AB'}],started:true,ended:true};
test('unknown result does not void points and exact winner is attributed',()=>{
  assert.equal(winnerFrom({...fixture,statusText:'Match finished'}),null);
  assert.equal(winnerFrom({...fixture,statusText:'Team AB won the toss and elected to field'}),null);
  assert.equal(winnerFrom({...fixture,statusText:'Team AB won by 5 runs'}),1);
  assert.equal(winnerFrom({...fixture,statusText:'Match abandoned without a ball bowled'}),-1);
  assert.equal(settleOutcome({kind:'back',runner:'Team AB',type:'odds',stake:10,rate:2},{...fixture,winner:null}),null);
});
test('finished matches are separate from regular Cricket and live ticker',()=>{
  const code=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
  const read=(a,b)=>code.slice(code.indexOf(a),code.indexOf(b,code.indexOf(a)+a.length));
  const view=Function('teamLogoSource','originalTeamDP',`let LIST=[],st={filter:''},SOURCE='live';const GUEST=false,esc=String,line=()=>'',fixtureStrip=()=>'<aside>TICKER</aside>',SPORT_DIRECTORY=[];${read('const isClosed','const management')}${read('function mcKey','let arcadeMode')}return (list,filter)=>{LIST=list;st.filter=filter;return home();};`)(teamLogoSource,originalTeamDP);
  const list=[fixture,{...fixture,id:'live-match',ended:false}];
  assert.doesNotMatch(view(list,'all'),/finished-match/);
  assert.match(view(list,'all'),/live-match/);
  assert.match(view(list,'done'),/Finished Matches/);
  assert.match(view(list,'done'),/finished-match/);
  assert.doesNotMatch(view(list,'done'),/live-match|TICKER/);
});
