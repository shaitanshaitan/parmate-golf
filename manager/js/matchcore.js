/* Parmate Manager · match play calculations (pure functions, no Firebase)
 * Used by the League (match play) on the member page, the manager and the tests.
 * Same rules as the 1vs1 match in the player app (player/app-match.js):
 *   Playing Handicap per player = Course Handicap x allowance (9 holes: half the Index first, WHS 6.1b)
 *   The lower player plays off 0; the higher player receives the DIFFERENCE, one stroke per hole on the
 *   lowest stroke index holes (a second stroke when the difference is more than the holes).
 *   A hole: lowest net score wins; a pick up (0) loses the hole unless both pick up; a conceded hole goes to the other player.
 *   The match is decided when the lead is bigger than the holes left ("3 & 2"). All square after the last hole:
 *   a tie in the League, sudden death in the play-offs (extra holes from the first hole again, strokes on the same holes).
 */
(function (root) {
  'use strict';
  var C = root.PMCore || (typeof require !== 'undefined' ? require('./core.js') : null);

  /** Strokes per hole for both players from their playing handicaps. */
  function matchStrokes(phA, phB, si) {
    var n = si.length, a = Number(phA) || 0, b = Number(phB) || 0, diff = Math.abs(a - b), zero = new Array(n).fill(0);
    if (!diff) return { diff: 0, receiver: null, a: zero.slice(), b: zero.slice() };
    var recv = a > b ? 'a' : 'b', given = C.strokesPerHole(diff, si);
    return { diff: diff, receiver: recv, a: recv === 'a' ? given : zero.slice(), b: recv === 'b' ? given : zero.slice() };
  }

  /** One hole: 'a', 'b', 'H' (halved) or null (not finished). gross 0 = picked up. concede: who gave up the hole. */
  function holeResult(gA, gB, stA, stB, concede) {
    if (concede === 'a') return 'b';
    if (concede === 'b') return 'a';
    if (gA == null || gB == null) return null;
    if (gA === 0 && gB === 0) return 'H';
    if (gA === 0) return 'b';
    if (gB === 0) return 'a';
    var nA = gA - (stA || 0), nB = gB - (stB || 0);
    return nA < nB ? 'a' : nA > nB ? 'b' : 'H';
  }

  /** Match state over the stipulated holes. up > 0: player a is up. stop: the match ends once decided. */
  function matchState(results, n, stop) {
    var up = 0, played = 0, wonA = 0, wonB = 0, halved = 0, decidedAt = null, cUp = 0, cLeft = 0;
    for (var i = 0; i < n; i++) {
      var r = results[i]; if (r == null) continue;
      played++;
      if (r === 'a') { up++; wonA++; } else if (r === 'b') { up--; wonB++; } else halved++;
      if (stop !== false && decidedAt == null && Math.abs(up) > n - played) { decidedAt = i; cUp = up; cLeft = n - played; break; }
    }
    var decided = decidedAt != null, left = decided ? cLeft : n - played, fUp = decided ? cUp : up;
    if (!decided && played === n && up !== 0) { decided = true; decidedAt = n - 1; cLeft = 0; left = 0; }
    var st = { up: fUp, played: played, left: left, n: n, wonA: wonA, wonB: wonB, halved: halved, decided: decided, decidedAt: decidedAt,
      allSquareEnd: !decided && played === n && up === 0, dormie: !decided && left > 0 && Math.abs(up) === left,
      winner: decided ? (fUp > 0 ? 'a' : 'b') : null, text: '' };
    if (decided) st.text = left > 0 ? Math.abs(fUp) + ' & ' + left : Math.abs(fUp) + ' up';
    else st.text = up === 0 ? 'All square' : Math.abs(up) + ' up';
    return st;
  }

  function ordinal(k) { var s = (k % 100 >= 11 && k % 100 <= 13) ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[k % 10] || 'th'); return k + s; }

  /**
   * Everything about one match.
   * m: {a: {hcp, gender, tee}, b: {...}, s: {"1": {a: 4, b: 5}}, c: {"1": 'a'}, round: 'league'|'semi1'|'semi2'|'final'|'third', hcpA, hcpB}
   * loop: course loop (parPerHole, indexPerHole, tees, women, holes); o: {cap, allowance, stop}
   */
  function calc(m, loop, o) {
    o = o || {};
    var n = loop.holes, si = loop.indexPerHole, s = m.s || {}, c = m.c || {};
    function ph(p, idx) {
      var tee = C.teeFor(loop, p.gender, p.tee), i = C.cappedIndex(idx != null ? idx : p.hcp, o.cap);
      return { ph: C.playingHandicap(i, tee, n, o.allowance == null ? 1 : o.allowance), index: i, capped: i !== (idx != null ? idx : p.hcp), tee: tee ? tee.label : '' };
    }
    var A = ph(m.a, m.hcpA), B = ph(m.b, m.hcpB), st = matchStrokes(A.ph, B.ph, si);
    var results = [];
    for (var h = 1; h <= n; h++) { var x = s[String(h)] || {}; results.push(holeResult(x.a, x.b, st.a[h - 1], st.b[h - 1], c[String(h)])); }
    var state = matchState(results, n, o.stop);
    var knockout = m.round && m.round !== 'league', extra = [], ex = { decided: false };
    if (state.allSquareEnd && knockout) {
      for (var k = n + 1; k <= n + 18; k++) {
        var y = s[String(k)], ch = (k - 1) % n; if (!y && !c[String(k)]) break;
        y = y || {};
        var r = holeResult(y.a, y.b, st.a[ch], st.b[ch], c[String(k)]); extra.push(r);
        if (r === 'a' || r === 'b') { ex = { decided: true, winner: r, hole: k }; break; }
      }
    }
    var out;
    if (state.decided) out = { done: true, winner: state.winner, text: state.text };
    else if (state.allSquareEnd && !knockout) out = { done: true, winner: 'H', text: 'All square' };
    else if (state.allSquareEnd && ex.decided) out = { done: true, winner: ex.winner, text: 'at the ' + ordinal(ex.hole) };
    else out = { done: false, winner: null, text: state.allSquareEnd ? 'All square · sudden death' : state.text };
    // the hole to play next (1-based; above n = extra hole)
    var next = null;
    if (!out.done) {
      if (!state.allSquareEnd) { for (var j = 0; j < n; j++) if (results[j] == null) { next = j + 1; break; } }
      else next = n + extra.length + (extra.length && extra[extra.length - 1] == null ? 0 : 1);
    }
    return { a: A, b: B, strokes: st, results: results, extra: extra, state: state, out: out, next: next, n: n,
      lastHole: out.done ? (state.decided ? state.decidedAt + 1 : ex.decided ? ex.hole : n) : null };
  }

  /** Course hole for a played hole number (extra holes start again at hole 1). */
  function courseHole(k, n) { return ((k - 1) % n) + 1; }

  /** League points from a done match for both players. pts: {win, tie, loss} */
  function points(m, pts) {
    pts = pts || { win: 2, tie: 1, loss: 0 }; var w = m.result && m.result.winner;
    if (!w) return null;
    return w === 'H' ? { a: pts.tie, b: pts.tie } : w === 'a' ? { a: pts.win, b: pts.loss } : { a: pts.loss, b: pts.win };
  }

  /**
   * League table. members: [{_id, name}], matches: league-round matches (any status), pts: points rule.
   * Order: points, then head to head points between the tied players, then most wins. Still equal: shared place (the admin decides).
   */
  function standings(members, matches, pts) {
    pts = pts || { win: 2, tie: 1, loss: 0 };
    var rows = {}, done = matches.filter(function (m) { return m.status === 'done' && (!m.round || m.round === 'league') && m.result; });
    members.forEach(function (mb) { rows[mb._id] = { id: mb._id, uid: mb.uid || null, hcp: mb.hcp, gender: mb.gender, name: mb.name, p: 0, w: 0, t: 0, l: 0, pts: 0, holesUp: 0 }; });
    done.forEach(function (m) {
      var pp = points(m, pts); if (!pp) return;
      [['a', 'b'], ['b', 'a']].forEach(function (x) {
        var r = rows[m[x[0]].id]; if (!r) return;
        r.p++; r.pts += pp[x[0]];
        if (m.result.winner === 'H') r.t++; else if (m.result.winner === x[0]) r.w++; else r.l++;
      });
    });
    var list = Object.keys(rows).map(function (k) { return rows[k]; });
    function h2h(ids) {
      var out = {}; ids.forEach(function (i) { out[i] = 0; });
      done.forEach(function (m) { if (ids.indexOf(m.a.id) >= 0 && ids.indexOf(m.b.id) >= 0) { var pp = points(m, pts); out[m.a.id] += pp.a; out[m.b.id] += pp.b; } });
      return out;
    }
    var byPts = {}; list.forEach(function (r) { (byPts[r.pts] = byPts[r.pts] || []).push(r.id); });
    list.forEach(function (r) { var g = byPts[r.pts]; r.h2h = g.length > 1 ? h2h(g)[r.id] : 0; r.tiedGroup = g.length; });
    list.sort(function (x, y) { return y.pts - x.pts || y.h2h - x.h2h || y.w - x.w || String(x.name).localeCompare(String(y.name)); });
    var pos = 0;
    list.forEach(function (r, i) {
      var prev = list[i - 1];
      var same = prev && prev.pts === r.pts && prev.h2h === r.h2h && prev.w === r.w;
      if (!same) pos = i + 1;
      r.pos = pos; r.shared = !!same; if (same) prev.shared = true;
      r.byH2h = r.tiedGroup > 1 && !same && prev && prev.pts === r.pts;
    });
    return list;
  }

  /** How many matches a pair has (not counting declined or cancelled challenges). */
  function pairCount(matches, idA, idB) {
    return matches.filter(function (m) { return (!m.round || m.round === 'league') && ['declined', 'cancelled'].indexOf(m.status) < 0 &&
      ((m.a.id === idA && m.b.id === idB) || (m.a.id === idB && m.b.id === idA)); }).length;
  }

  /** Semi final pairs from the table: '1v3' (The Internationals) or '1v4'. Returns [[seedA, seedB], [seedA, seedB]] of rows. */
  function semis(table, pairing) {
    var t = table.slice(0, 4); if (t.length < 4) return null;
    return pairing === '1v4' ? [[t[0], t[3]], [t[1], t[2]]] : [[t[0], t[2]], [t[1], t[3]]];
  }

  var api = { matchStrokes: matchStrokes, holeResult: holeResult, matchState: matchState, calc: calc, courseHole: courseHole,
    points: points, standings: standings, pairCount: pairCount, semis: semis, ordinal: ordinal };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PMMatch = api;
})(this);
