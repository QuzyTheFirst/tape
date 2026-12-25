import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../js/logic.js';

const evening = new Date(2026, 11, 25, 20, 0);
const today = new Date(2026, 11, 25);
const choice = { idea: 3, options: [{ date: '2026-12-26', from: '18:00', to: '20:00' }, { date: '2026-12-27', from: '12:00', to: '15:00' }] };

test('codes ignore capitals, spaces and ё', () => {
  assert.equal(L.normalizeCode(' Ё ж '), 'еж');
});
test('spontaneous ideas start today, arranged ones a week later', () => {
  assert.deepEqual(L.earliestDate({ arranged: false }, evening), today);
  assert.deepEqual(L.earliestDate({ arranged: true }, evening), new Date(2027, 0, 1));
});
test('time order and past times', () => {
  const tomorrow = new Date(2026, 11, 26);
  assert.equal(L.checkTime(tomorrow, '18:00', '20:00', evening), 'ok');
  assert.equal(L.checkTime(tomorrow, '18:00', '18:00', evening), 'order');
  assert.equal(L.checkTime(tomorrow, '20:00', '18:00', evening), 'order');
  assert.equal(L.checkTime(today, '18:00', '22:00', evening), 'past');
  assert.equal(L.checkTime(today, '20:30', '22:00', evening), 'ok');
});
const place = (n) => ({ n, task: `task ${n}`, what: `what ${n}` });
const groups = [[1, 2, 3, 4, 5].map(place), [6, 7, 8, 9].map(place), [10, 11, 12].map(place)];
test('five places: new ones first, then earlier ones that were not chosen', () => {
  assert.deepEqual(L.pickPlaces(groups.slice(0, 1), []).map((p) => p.n), [1, 2, 3, 4, 5]);
  for (const used of [[], [3], [1, 6], [5, 9]]) {
    const n = L.pickPlaces(groups, used).map((p) => p.n);
    assert.deepEqual(n.slice(0, 3), [10, 11, 12]);
    assert.equal(new Set(n).size, 5);
    assert.ok(!n.some((x) => used.includes(x)));
  }
});
test('a new code uses up the idea and opens the next date', () => {
  const s = L.applyCode(L.choose(L.newState(), choice), ['a'], groups.slice(0, 2));
  assert.deepEqual([s.codes, s.used, s.choice, s.places.length], [['a'], [3], null, 5]);
  assert.equal(L.dateNumber(s), 2);
});
test('an old code changes nothing', () => {
  const s = L.choose({ codes: ['a', 'b'], used: [1, 2], choice: null }, choice);
  assert.deepEqual(L.applyCode(s, ['a'], groups), s);
});
test('changing a choice clears it without using the idea', () => {
  assert.deepEqual(L.changeChoice(L.choose(L.newState(), choice)), L.newState());
});
test('finished after seven codes', () => {
  assert.equal(L.isFinished({ codes: Array(6).fill('a') }), false);
  assert.equal(L.isFinished({ codes: Array(7).fill('a') }), true);
});
test('broken storage gives a fresh start', () => {
  for (const bad of ['{bad', null, '[]', '{"codes":5}', '{"codes":[1],"used":[],"choice":null}',
    '{"codes":[],"used":[],"choice":{"idea":"x"}}',
    '{"codes":[],"used":[],"places":[],"choice":{"idea":3,"options":[]}}']) {
    assert.deepEqual(L.parseState(bad), L.newState());
  }
  const good = L.choose({ codes: ['a'], used: [1], places: [place(3)], choice: null }, choice);
  assert.deepEqual(L.parseState(JSON.stringify({ ...good, places: [] })), L.newState());
  assert.deepEqual(L.parseState(JSON.stringify(good)), good);
});
test('dates survive the trip to text and back', () => {
  assert.equal(L.toISO(today), '2026-12-25');
  assert.deepEqual(L.fromISO('2026-12-25'), today);
});
