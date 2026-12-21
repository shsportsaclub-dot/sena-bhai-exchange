import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {runBatch, renderTeamBall, QUEUE} from '../scripts/team-dp-worker.mjs';
test('daily cap is cumulative, never overwrites, then stops at twelve',()=>{
 const root=mkdtempSync(path.join(os.tmpdir(),'sena-dp-test-'));
 try {
  const when=s=>new Date(s);
  const day1=when('2026-12-21T16:00:00Z');
  assert.equal(runBatch({root,at:day1,limit:99}).added.length,5);
  const first=path.join(root,'public/team-dps/silver-2026-27',QUEUE[0][0]+'.svg');
  const content=readFileSync(first,'utf8');
  assert.equal(runBatch({root,at:day1}).added.length,0);
  assert.equal(runBatch({root,at:when('2026-12-21T18:35:00Z')}).added.length,5);
  assert.equal(runBatch({root,at:when('2026-12-22T18:35:00Z')}).added.length,2);
  assert.equal(runBatch({root,at:when('2026-12-23T18:35:00Z')}).remaining,0);
  assert.equal(readFileSync(first,'utf8'),content);
 } finally {rmSync(root,{recursive:true,force:true});}
});
test('each approved queue key gets distinct transparent artwork without external URLs or copied logos',()=>{
 assert.equal(QUEUE.length,12);
 const balls=QUEUE.map(renderTeamBall);
 assert.equal(new Set(balls).size,12);
 for(const svg of balls){
  assert.match(svg,/width="1024" height="1024"/);
  assert.doesNotMatch(svg,/<image\b|<text\b|href=|<script\b/i);
 }
});
