/* Match play (League) calculations. Run: node manager/tests/match.test.js */
global.PMCore = require('../js/core.js');
const MC = require('../js/matchcore.js');
const course = require('../js/courses.json').courses.find(c => c.courseId === 'golf-amsteldijk');
const lp = course.loops.find(l => l.holes === 9);
let n = 0;
function ok(c, m) { if (!c) { console.error('FAIL ' + m); process.exit(1); } n++; console.log('ok ' + m); }
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// The artboard example: Joost 12.4 vs Daan 21.8, both Medal, 9 holes at Amsteldijk
const m = { a: { id: 'j', hcp: 12.4, gender: 'M' }, b: { id: 'd', hcp: 21.8, gender: 'M' },
  s: { 1: { a: 3, b: 4 }, 2: { a: 5, b: 5 }, 3: { a: 5, b: 6 }, 4: { a: 4, b: 3 }, 5: { a: 5, b: 6 }, 6: { a: 4, b: 5 }, 7: { a: 3, b: 4 }, 8: { a: 5, b: 5 }, 9: { a: 3, b: 4 } } };
let r = MC.calc(m, lp, { cap: 36 });
ok(r.a.ph === 6 && r.b.ph === 10, '9 hole playing handicaps 6 and 10 (half the index first, WHS 6.1b)');
ok(r.strokes.receiver === 'b' && r.strokes.diff === 4 && eq(r.strokes.b, [0, 1, 1, 0, 0, 1, 0, 1, 0]), 'Daan receives the difference, 4 strokes, on the 4 hardest holes (2, 3, 6, 8)');
ok(eq(r.results, ['a', 'b', 'H', 'b', 'a', 'H', 'a', 'b', 'a']), 'hole by hole on net scores');
ok(r.out.done && r.out.winner === 'a' && r.out.text === '1 up', 'Joost wins 1 up');
ok(eq(MC.points({ result: { winner: 'a' } }), { a: 2, b: 0 }) && eq(MC.points({ result: { winner: 'H' } }), { a: 1, b: 1 }), 'win 2, tie 1, loss 0');

const r75 = MC.calc(m, lp, { cap: 36, allowance: 0.75 }), r50 = MC.calc(m, lp, { cap: 36, allowance: 0.5 });
ok(Math.abs(r50.a.ph - 3) <= 1 && Math.abs(r50.b.ph - 5) <= 1 && r50.strokes.diff < r75.strokes.diff + 1 && r50.strokes.diff <= 3 && r50.strokes.diff >= 1, '50% allowance: about half the playing handicaps (' + r50.a.ph + ' and ' + r50.b.ph + '), difference ' + r50.strokes.diff);
const early = { a: { id: 'x', hcp: 5, gender: 'M' }, b: { id: 'y', hcp: 5, gender: 'M' }, s: { 1: { a: 2, b: 4 }, 2: { a: 3, b: 5 }, 3: { a: 4, b: 6 }, 4: { a: 2, b: 4 }, 5: { a: 4, b: 6 } } };
r = MC.calc(early, lp, {});
ok(r.out.text === '5 & 4' && r.lastHole === 5, 'the match stops as soon as it is decided: 5 & 4');
r = MC.calc(early, lp, { stop: false });
ok(!r.out.done && r.next === 6, 'with stop off all holes are played');

const cc = { a: { id: 'x', hcp: 5, gender: 'M' }, b: { id: 'y', hcp: 5, gender: 'M' }, s: { 1: { a: 5, b: 3 } }, c: { 1: 'b', 2: 'a' } };
r = MC.calc(cc, lp, {});
ok(r.results[0] === 'a' && r.results[1] === 'b' && r.next === 3, 'a concede goes to the other player, whatever the scores');
ok(MC.holeResult(0, 5, 0, 0) === 'b' && MC.holeResult(0, 0, 0, 0) === 'H', 'a pick up loses the hole unless both pick up');

const sq = JSON.parse(JSON.stringify(m)); sq.s[9] = { a: 3, b: 3 }; sq.s[8] = { a: 5, b: 4 };
r = MC.calc(sq, lp, {});
ok(r.out.done && r.out.winner === 'H', 'League: all square after 9 is a tie');
sq.round = 'semi1'; r = MC.calc(sq, lp, {});
ok(!r.out.done && r.next === 10, 'Play-offs: all square after 9 goes to sudden death on hole 10');
sq.s[10] = { a: 4, b: 4 }; r = MC.calc(sq, lp, {}); ok(!r.out.done && r.next === 11, 'a halved extra hole plays on');
sq.s[11] = { a: 4, b: 6 }; r = MC.calc(sq, lp, {});
ok(r.out.done && r.out.winner === 'a' && r.out.text === 'at the 11th' && MC.courseHole(11, 9) === 2, 'decided at the 11th (course hole 2, strokes on the same holes)');

// standings and tiebreaks
const mem = ['A', 'B', 'C', 'D'].map(x => ({ _id: x, name: x }));
function done(a, b, w) { return { status: 'done', round: 'league', a: { id: a }, b: { id: b }, result: { winner: w } }; }
const games = [done('A', 'B', 'b'), done('A', 'C', 'a'), done('B', 'D', 'b'), done('C', 'D', 'H'), done('A', 'D', 'a'), done('B', 'C', 'H')];
const t = MC.standings(mem, games);
ok(t[0].id === 'A' && t[0].pts === 4 && t[0].p === 3, 'A leads with 4 points from 3 matches');
const tie = MC.standings([{ _id: 'P', name: 'P' }, { _id: 'Q', name: 'Q' }, { _id: 'R', name: 'R' }], [done('P', 'Q', 'b'), done('P', 'R', 'a'), done('Q', 'R', 'b')]);
ok(tie.every(x => x.pts === 2) && tie.every(x => x.shared && x.pos === 1), 'three players equal on points, head to head and wins share the place (the organizer decides)');
const hh = MC.standings(['P', 'Q', 'W', 'Z'].map(x => ({ _id: x, name: x })), [done('P', 'Q', 'a'), done('Q', 'W', 'a'), done('Q', 'Z', 'a'), done('W', 'P', 'a')]);
ok(hh.map(x => x.id).join() === 'Q,W,P,Z' && hh[2].byH2h && !hh[1].shared, 'equal points: W is above P on head to head');
const wins = MC.standings(['P', 'Q', 'W'].map(x => ({ _id: x, name: x })), [done('P', 'Q', 'a'), done('W', 'Q', 'H'), done('W', 'Q', 'H')]);
ok(wins[0].id === 'P' && !wins[0].shared && wins[1].shared && wins[2].shared && wins[1].pos === 2, 'all on 2 points and equal head to head: most wins first, the rest share 2nd');
ok(MC.pairCount([done('A', 'B', 'a'), Object.assign(done('B', 'A', 'b'), { status: 'planned' }), Object.assign(done('A', 'B', 'a'), { status: 'declined' })], 'A', 'B') === 2, 'a pair has 2 matches; a declined challenge does not count');
const s = MC.semis(t, '1v3'); ok(s[0][0].id === t[0].id && s[0][1].id === t[2].id && s[1][0].id === t[1].id && s[1][1].id === t[3].id, 'semi finals 1 vs 3 and 2 vs 4');
console.log(n + ' tests passed');
