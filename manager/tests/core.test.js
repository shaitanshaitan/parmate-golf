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
  const t = C.teeFor(nine, 'F', 'Champion');           // no ladies' Champion tee at Amsteldijk
  assert.ok(nine.women.includes(t)); assert.strictEqual(t.label, 'Forward');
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
t('handicap cap: index above the cap plays off the cap on its own tee', () => {
  const anna = { hcp: 48.5, gender: 'F', tee: 'Forward' };
  assert.strictEqual(C.cappedIndex(48.5, 36), 36); assert.strictEqual(C.cappedIndex(12.2, 36), 12.2); assert.strictEqual(C.cappedIndex(48.5, null), 48.5);
  const t18 = C.playerTotals(anna, eighteen, {}, { cap: 36 });
  assert.strictEqual(t18.ph, 39); assert.strictEqual(t18.capped, 48.5);
  assert.strictEqual(C.playerTotals(anna, nine, {}, { cap: 36 }).ph, 19);   // cap first, then half: 36 -> 18
  assert.strictEqual(C.playerTotals(anna, nine, {}).ph, 26);                  // no cap
});
t('9 holes in an 18-hole event: back nine uses the 9-hole handicap and only holes 10-18', () => {
  const pieter = { hcp: 33, gender: 'M', tee: 'Medal', nine: 'back' };
  const t = C.playerTotals(pieter, eighteen, { '1': 5, '10': 4, '11': 5 }, { nineLoop: nine });
  assert.strictEqual(t.ph, 16);
  assert.deepStrictEqual(t.holesPlayed, [10, 11, 12, 13, 14, 15, 16, 17, 18]);
  assert.strictEqual(t.thru, 2);                                   // hole 1 is ignored
  assert.deepStrictEqual(t.strokes.slice(0, 9), [0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepStrictEqual(t.strokes.slice(9), [1, 2, 2, 2, 2, 2, 2, 2, 1]);   // same spread as the 9-hole card
  const full = {}; for (let h = 10; h <= 18; h++) full[h] = 5;
  assert.ok(C.playerTotals(pieter, eighteen, full, { nineLoop: nine }).complete);
});
t('9 holes in an 18-hole event: front nine', () => {
  const hanna = { hcp: 11.5, gender: 'F', tee: 'Forward', nine: 'front' };
  const t = C.playerTotals(hanna, eighteen, {}, { nineLoop: nine });
  assert.strictEqual(t.ph, 6); assert.deepStrictEqual(t.holesPlayed, [1, 2, 3, 4, 5, 6, 7, 8, 9]);
});
t('nine flag is ignored in a 9-hole event', () => {
  const t = C.playerTotals({ hcp: 9, gender: 'M', tee: 'Medal', nine: 'back' }, nine, {});
  assert.strictEqual(t.nine, null); assert.strictEqual(t.holesPlayed.length, 9);
});
t('flight requests: first and last flight are honoured, others are swapped out', () => {
  const g = [['a', 'b'], ['c', 'd'], ['e', 'f']];
  const out = C.applyRequests(g, { e: 'first', a: 'last' });
  assert.ok(out[0].includes('e')); assert.ok(out[2].includes('a'));
  assert.deepStrictEqual(out.flat().sort(), ['a', 'b', 'c', 'd', 'e', 'f']);
  // first flight full of requests: the extra request stays unmet
  const full = C.applyRequests([['a', 'b'], ['c', 'd']], { a: 'first', b: 'first', c: 'first' });
  assert.ok(full[1].includes('c'));
});
t('picked up hole: 0 points, net double bogey in the strokes (WHS)', () => {
  const e = { hcp: 9, gender: 'M' }, par = nine.parPerHole, st = C.strokesPerHole(4, nine.indexPerHole);
  const all = {}; par.forEach((p, i) => { all[i + 1] = p; });
  const base = C.playerTotals(e, nine, all), h2 = C.playerTotals(e, nine, { ...all, 2: 0 }), h1 = C.playerTotals(e, nine, { ...all, 1: 0 });
  assert.strictEqual(h2.perHole[1].gross, par[1] + 2 + 1);               // hole 2 gives a stroke: par + 3
  assert.strictEqual(h1.perHole[0].gross, par[0] + 2);                   // hole 1 gives none: par + 2
  assert.strictEqual(h2.gross, base.gross + 3); assert.strictEqual(h2.netToPar, base.netToPar + 3); // net par -1 becomes net +2
  assert.strictEqual(h2.points, base.points - 3); assert.strictEqual(h2.parThru, nine.par); assert.ok(h2.complete);
  // never better off than the same player who holes out in a net double bogey
  const out = C.playerTotals(e, nine, { ...all, 2: par[1] + 3 });
  assert.deepStrictEqual([h2.gross, h2.netToPar, h2.points], [out.gross, out.netToPar, out.points]);
});
t('cap 36: index 40 plays off 36, 39 strokes for a lady on Forward over 18 holes', () => {
  // 36 x 120/113 + (68.3 - 68) = 38.53 -> 39; without the cap 40 would give 43
  const e = { hcp: 40, gender: 'F' }, on = C.playerTotals(e, eighteen, null, { cap: 36 }), off = C.playerTotals(e, eighteen, null, { cap: null });
  assert.deepStrictEqual([on.ph, on.index, on.capped], [39, 36, 40]); assert.deepStrictEqual([off.ph, off.capped], [43, null]);
});
console.log(n + ' tests passed');
