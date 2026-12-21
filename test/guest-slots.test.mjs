import {test} from 'node:test';
import assert from 'node:assert/strict';
import { createGuestSlots } from '../public/guest-slots.mjs';
const sequence = (...values) => () => values.shift() ?? 0;
test('guest points start at 1,000, cost 10 per spin, and are isolated', () => {
  const guest = createGuestSlots(sequence(0,0,0,0,.4,.8));
  const other = createGuestSlots();
  assert.equal(guest.balance,1000);
  const win=guest.spin();assert.equal(win.reward,50);assert.equal(win.balance,1040);
  const loss=guest.spin();assert.equal(loss.reward,0);assert.equal(loss.balance,1030);
  assert.equal(other.balance,1000);
  guest.reset();assert.equal(guest.balance,1000);
});
test('empty demo requires a reset and never goes negative', () => {
  let i=0;const guest=createGuestSlots(()=>[0,.4,.8][i++%3]);
  for(let n=0;n<100;n++) assert.equal(guest.spin().balance,990-n*10);
  assert.equal(guest.spin(),null);
  guest.reset();assert.equal(guest.balance,1000);
});
