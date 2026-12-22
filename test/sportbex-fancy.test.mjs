import test from 'node:test';
import assert from 'node:assert/strict';
import { sportbexFancy } from '../sportbex-feed.mjs';

test('fancy rows read objects and JSON-text rows; NO is the lay line, YES the back line', () => {
  const rows = sportbexFancy({ bookmaker: [], fancy: [
    { RunnerName: '6 over runs MLR', LayPrice1: '52', LaySize1: '100', BackPrice1: '53', BackSize1: '100', GameStatus: '', SelectionId: '101', gtype: 'session' },
    JSON.stringify({ RunnerName: '10 over runs MLR', LayPrice1: 0, BackPrice1: 0, GameStatus: 'SUSPENDED', SelectionId: '102', gtype: 'session' }),
    'not json', { RunnerName: '' }
  ] });
  assert.equal(rows.length, 2);
  assert.deepEqual([rows[0].n, rows[0].no, rows[0].noRate, rows[0].yes, rows[0].yesRate, rows[0].susp], ['6 over runs MLR', 52, 100, 53, 100, false]);
  assert.equal(rows[1].susp, true);
  assert.equal(rows[1].status, 'SUSPENDED');
  assert.deepEqual(sportbexFancy({ data: { fancy: [] } }), []);
  assert.deepEqual(sportbexFancy(null), []);
});
