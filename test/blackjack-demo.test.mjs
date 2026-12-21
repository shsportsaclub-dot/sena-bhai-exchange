import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBlackjack, handTotal, shuffledDeck } from '../public/blackjack-demo.mjs';

const table = (...cards) => createBlackjack(() => cards.map(rank=>({rank,suit:'♠'})));
test('deck is complete and aces soften before a bust', () => {
  const cards=shuffledDeck();
  assert.equal(cards.length,52);
  assert.equal(new Set(cards.map(c=>c.rank+c.suit)).size,52);
  assert.equal(handTotal([{rank:'A'},{rank:'A'},{rank:'9'}]),21);
  assert.equal(handTotal([{rank:'A'},{rank:'6'},{rank:'K'}]),17);
});
test('deal conceals the hole card and a loss or win settles once', () => {
  const g=table('10','9','7','7','K');
  assert.equal(g.inspect().points,1000);
  let x=g.deal();
  assert.equal(x.points,990);
  assert.deepEqual(x.dealer,[{rank:'9',suit:'♠'}]);
  assert.equal(x.dealerTotal,null);
  assert.equal(g.deal().points,990);
  x=g.stand();
  assert.equal(x.outcome,'dealer-bust');
  assert.equal(x.points,1010);
  assert.equal(g.stand().points,1010);
  assert.equal(g.hit().points,1010);
});
test('push returns the demo points; reset and a fresh game are isolated', () => {
  const t=table('10','K','7','7');
  t.deal();
  assert.equal(t.stand().points,1000);
  assert.equal(t.inspect().outcome,'push');
  assert.equal(t.reset().phase,'ready');
  const loss=table('10','K','6','7','K');
  loss.deal();
  assert.equal(loss.hit().outcome,'player-bust');
  assert.equal(loss.inspect().points,990);
  assert.equal(table('A','K','A','K').deal().points,990);
  assert.equal(table('A','A','K','K').deal().outcome,'push');
  assert.equal(table('A','9','K','7').deal().points,1010);
});
test('demo cannot spend past zero', () => {
  const g=table('10','K','6','7','K');
  for(let h=0;h<100;h++){g.deal();g.hit();}
  assert.equal(g.inspect().points,0);
  assert.equal(g.deal().phase,'done');
  assert.equal(g.reset().points,1000);
});
