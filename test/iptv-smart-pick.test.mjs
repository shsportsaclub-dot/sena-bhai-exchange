// Live matches pick the Super Admin's best saved channel: team or series, then sport, then the default channel.
import test from 'node:test'; import assert from 'node:assert/strict';
import { pickChannel } from '../iptv-channels.mjs';

const ch = (id, name, group = '', at = 1) => ({ id, name, group, url: `https://cdn.example.org/${id}/index.m3u8`, at });
const db = (list, def) => ({ iptv: { channels: Object.fromEntries(list.map(c => [c.id, c])), links: {}, ...(def ? { defaultChannelId: def } : {}) } });
const bbl = { teams: [{ n: 'Melbourne Renegades', s: 'MLR' }, { n: 'Sydney Sixers', s: 'SYS' }], league: 'Big Bash League 2026-27', sport: 'cricket' };

test('a team name in the channel name or group picks that channel', () => {
  const d = db([ch('a', 'Cricket Live', 'Sports', 1), ch('b', 'Sixers TV', '', 2), ch('c', 'Sydney Sixers Live', 'Clubs', 3)], 'a');
  assert.deepEqual(pickChannel(d, bbl), { id: 'c', by: 'match' });
  assert.equal(pickChannel(db([ch('g', 'Club feed', 'Melbourne Renegades')]), bbl).id, 'g', 'the group counts too');
});

test('the series picks a channel: full name, name without the year, or its short form', () => {
  assert.equal(pickChannel(db([ch('x', 'Big Bash League HD')]), bbl).id, 'x');
  assert.equal(pickChannel(db([ch('x', 'Big Bash Live')]), bbl).id, 'x');
  assert.equal(pickChannel(db([ch('x', 'BBL Channel')]), bbl).id, 'x');
  assert.equal(pickChannel(db([ch('x', 'Premier Football', 'EPL')]), { teams: [{ n: 'Arsenal' }, { n: 'Chelsea' }], league: 'English Premier League', sport: 'football' }).id, 'x');
});

test('weak matches are left out: short team codes, parts of words, placeholder teams', () => {
  const india = { teams: [{ n: 'India', s: 'IND' }, { n: 'Sri Lanka', s: 'SL' }], league: 'Sri Lanka tour of India 2026', sport: 'cricket' };
  assert.equal(pickChannel(db([ch('x', 'IND Movies'), ch('y', 'SL Music')]), india), null, 'short codes never match');
  assert.equal(pickChannel(db([ch('x', 'Indiana Sports')]), india), null, 'part of a word never matches');
  assert.equal(pickChannel(db([ch('x', 'Team 1 Movies')]), { teams: [{ n: 'Team 1 (TBC)' }, { n: 'Team 2 (TBC)' }], league: 'Oman D20', sport: 'cricket' }), null);
  assert.equal(pickChannel(db([ch('x', 'Big League Movies')]), bbl), null, 'a single generic series word does not match');
});

test('with no team or series match, the sport picks a channel', () => {
  const d = db([ch('m', 'Movies'), ch('f', 'Soccer Plus', '', 2), ch('k', 'Cricket World', '', 3)], 'm');
  assert.deepEqual(pickChannel(d, { teams: [{ n: 'Arsenal' }, { n: 'Chelsea' }], league: 'English Premier League', sport: 'football' }), { id: 'f', by: 'sport' });
  assert.deepEqual(pickChannel(d, bbl), { id: 'k', by: 'sport' });
  assert.deepEqual(pickChannel(d, { teams: [{ n: 'Lakers' }, { n: 'Celtics' }], league: 'NBA', sport: 'basketball' }), { id: 'm', by: 'default' });
});

test('the default channel comes last; test and free channels are never picked', () => {
  assert.deepEqual(pickChannel(db([ch('m', 'Movies')], 'm'), bbl), { id: 'm', by: 'default' });
  assert.equal(pickChannel(db([{ ...ch('t', 'Cricket test'), test: true }, { ...ch('f', 'Big Bash Free'), free: true }]), bbl), null);
  assert.equal(pickChannel(db([ch('m', 'Movies')], 'gone'), bbl), null, 'a removed default is not used');
  assert.equal(pickChannel(db([]), bbl), null);
});

test('when several match, the stronger match wins, then the channel saved first', () => {
  const d = db([ch('s', 'Sixers Sydney', '', 1), ch('b', 'Sydney Sixers', 'Big Bash League', 5), ch('r', 'Sydney Sixers', '', 3)]);
  assert.equal(pickChannel(d, bbl).id, 'b', 'team plus series beats team only');
  assert.equal(pickChannel(db([ch('r2', 'Sydney Sixers', '', 4), ch('r1', 'Sydney Sixers Live', '', 2)]), bbl).id, 'r1');
});
