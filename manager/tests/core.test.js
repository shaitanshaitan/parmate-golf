// Run: node manager/tests/core.test.js
const assert = require('assert');
const C = require('../js/core.js');
const course = require('../js/course-amsteldijk.json');
const nine = course.loops[0], eighteen = course.loops[1];
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok', name); };

t('9-hole playing handicap, man on yellow (Medal 33.0/119)', () => {
  // 9.0/2 × 119/113 + (33.0 − 34) = 3.739 → 4
  assert.strictEqual(C.playingHandicap(9.0, C.teeFor(nine, 'M'), 9), 4);
});
t('9-hole playing handicap, lady on red (Forward 34.2/120)', () => {
  // 11.5/2 × 120/113 + 0.2 = 6.306 → 6
  assert.strictEqual(C.playingHandicap(11.5, C.teeFor(nine, 'F'), 9), 6);
  // half index is rounded to one decimal first (WHS 6.1b): 17.5 -> 8.8, not 8.75 -> 10 strokes, not 9
  assert.strictEqual(C.playingHandicap(17.5, C.teeFor(nine, 'M', 'Champion'), 9), 10);
});
t('18-hole playing handicap uses the full index', () => {
  // 14.5 × 119/113 + (65.9 − 68) = 13.17 → 13
  assert.strictEqual(C.playingHandicap(14.5, C.teeFor(eighteen, 'M'), 18), 13);
});
t('ladies never fall back to men tees', () => {
  assert.strictEqual(C.teeFor(nine, 'F', 'Champion'), null);
});
t('strokes follow stroke index, lowest SI first', () => {
  const st = C.strokesPerHole(4, nine.indexPerHole); // SI [17,1,3,11,13,7,9,5,15]
  assert.deepStrictEqual(st, [0, 1, 1, 0, 0, 1, 0, 1, 0]);
  const st11 = C.strokesPerHole(11, nine.indexPerHole);
  assert.strictEqual(st11.reduce((a, b) => a + b, 0), 11);
  assert.strictEqual(st11[1], 2); // SI 1 gets 2 strokes
});
t('plus handicap gives strokes back on easiest holes', () => {
  const st = C.strokesPerHole(-1, nine.indexPerHole);
  assert.strictEqual(st[0], -1); // SI 17 is the easiest
});
t('stableford points', () => {
  assert.strictEqual(C.stablefordPoints(4, 4, 0), 2);
  assert.strictEqual(C.stablefordPoints(3, 4, 1), 4);
  assert.strictEqual(C.stablefordPoints(8, 4, 0), 0);
  assert.strictEqual(C.stablefordPoints(0, 4, 1), 0);
  assert.strictEqual(C.stablefordPoints(null, 4, 1), null);
});
t('player totals, net to par and birdies', () => {
  const r = C.playerTotals({ hcp: 9.0, gender: 'M' }, nine, { 1: 3, 2: 5, 3: 5, 4: 2 });
  assert.strictEqual(r.ph, 4); assert.strictEqual(r.thru, 4);
  assert.strictEqual(r.gross, 15);
  assert.strictEqual(r.points, 2 + 2 + 3 + 3);
  assert.deepStrictEqual(r.birdies, [4]);
  assert.strictEqual(r.netToPar, 15 - 15 - 2);
});
t('ranking: stableford most points, tie on lowest handicap', () => {
  const rows = [{ id: 'a', hcp: 9.0, totals: { points: 20 } }, { id: 'b', hcp: 5.4, totals: { points: 20 } }, { id: 'c', hcp: 11.5, totals: { points: 21 } }];
  assert.deepStrictEqual(C.rank(rows, 'stableford').map(r => r.id), ['c', 'b', 'a']);
});
t('ranking: net lowest to par', () => {
  const rows = [{ id: 'a', hcp: 9, totals: { netToPar: 2 } }, { id: 'b', hcp: 25, totals: { netToPar: 0 } }];
  assert.deepStrictEqual(C.rank(rows, 'net').map(r => r.id), ['b', 'a']);
});
t('flight sizes stay between 2 and 5', () => {
  assert.deepStrictEqual(C.flightSizes(16, 4), [4, 4, 4, 4]);
  assert.deepStrictEqual(C.flightSizes(17, 4), [4, 4, 3, 3, 3]);
  assert.deepStrictEqual(C.flightSizes(5, 4), [3, 2]);
  assert.deepStrictEqual(C.flightSizes(3, 2), [3]);
});
t('draw flights uses everyone once', () => {
  const ids = Array.from({ length: 13 }, (_, i) => 'p' + i);
  const fl = C.drawFlights(ids, 4); const all = fl.flat().sort();
  assert.deepStrictEqual(all, ids.slice().sort()); assert.ok(fl.every(f => f.length >= 2 && f.length <= 5));
});
t('codes use the shared alphabet', () => {
  const c = C.randomCode(); assert.strictEqual(c.length, 5); assert.ok([...c].every(ch => C.CODE_CHARS.includes(ch)));
});
t('tee times', () => { assert.strictEqual(C.addMinutes('10:20', 30), '10:50'); });
t('par 3 holes of Amsteldijk', () => { assert.deepStrictEqual(C.par3Holes(nine), [1, 4, 7, 9]); });
console.log(n + ' tests passed');
