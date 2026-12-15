/* Parmate Scramble Manager · core calculations
 * Pure functions, no Firebase. Used by the admin manager, the player page and the tests.
 *
 * WHS course handicap
 *   18 holes: Index × (Slope ÷ 113) + (Rating − Par)
 *    9 holes: (Index ÷ 2) × (Slope ÷ 113) + (Rating − Par)   (9-hole rating and par)
 * Individual play uses 100% allowance, so playing handicap = course handicap, rounded.
 * Strokes are spread over the holes by stroke index (lowest SI first).
 */
(function (root) {
  'use strict';

  var CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // same set as the player app (no 0, O, 1, I)

  function round1(x) { return Math.round(x * 10) / 10; }

  /** Default tee: men play Medal (yellow), ladies Forward (red), as The Internationals do. */
  function defaultTee(gender) { return gender === 'F' ? 'Forward' : 'Medal'; }

  var MEN_PREF = ['medal', 'geel', 'yellow'], WOMEN_PREF = ['forward', 'rood', 'red'];
  /** Default tee of a loop: men yellow/Medal, ladies red/Forward; otherwise the middle (men) or last (ladies) tee. */
  function defaultTeeFor(loop, gender) {
    var list = gender === 'F' ? (loop.women || []) : (loop.tees || []);
    if (!list.length) return null;
    var pref = gender === 'F' ? WOMEN_PREF : MEN_PREF;
    for (var p = 0; p < pref.length; p++) for (var i = 0; i < list.length; i++) if (String(list[i].label).toLowerCase().indexOf(pref[p]) >= 0) return list[i];
    return gender === 'F' ? list[list.length - 1] : list[Math.floor((list.length - 1) / 2)];
  }

  /** Find the tee object for a gender in a loop; an unknown label falls back to that gender's default tee.
   *  Never falls back to the other gender's data. */
  function teeFor(loop, gender, teeLabel) {
    var list = gender === 'F' ? (loop.women || []) : (loop.tees || []);
    var label = teeLabel || defaultTee(gender);
    for (var i = 0; i < list.length; i++) if (list[i].label === label) return list[i];
    return defaultTeeFor(loop, gender);
  }

  function courseHandicap(index, tee, holes) {
    if (tee == null || index == null || isNaN(index)) return null;
    // WHS 6.1b: over 9 holes use half the Handicap Index, rounded to one decimal, before the formula.
    var idx = holes === 9 ? Math.round((index / 2) * 10) / 10 : index;
    return idx * (tee.slope / 113) + (tee.rating - tee.par);
  }

  function playingHandicap(index, tee, holes, allowance) {
    var ch = courseHandicap(index, tee, holes);
    if (ch == null) return null;
    var a = allowance == null ? 1 : allowance;
    var v = ch * a;
    return v >= 0 ? Math.round(v) : -Math.round(-v);
  }

  /** Strokes per hole (array, same order as the loop) from a playing handicap and stroke index list. */
  function strokesPerHole(ph, si) {
    var n = si.length, out = new Array(n).fill(0);
    if (!ph) return out;
    var order = si.map(function (v, i) { return { v: v, i: i }; }).sort(function (a, b) { return a.v - b.v; });
    if (ph > 0) {
      var base = Math.floor(ph / n), rem = ph % n;
      for (var k = 0; k < n; k++) out[order[k].i] = base + (k < rem ? 1 : 0);
    } else {
      // plus handicap: give strokes back on the easiest holes first
      var give = -ph, b2 = Math.floor(give / n), r2 = give % n;
      for (var j = 0; j < n; j++) out[order[n - 1 - j].i] = -(b2 + (j < r2 ? 1 : 0));
    }
    return out;
  }

  /** Stableford points for one hole. gross 0 = picked up = 0 points, null = not played. */
  function stablefordPoints(gross, par, strokes) {
    if (gross == null || gross === '') return null;
    if (gross === 0) return 0;
    return Math.max(0, par + strokes - gross + 2);
  }

  /** Handicap index used for play: the event's cap applies before anything else (WHS 7.2a terms of competition). */
  function cappedIndex(hcp, cap) {
    if (cap == null || cap === '' || isNaN(cap) || hcp == null) return hcp;
    return hcp > +cap ? +cap : hcp;
  }

  /** 9-hole tee data for a player playing only half of an 18-hole loop. Uses the course's own 9-hole loop
   *  when it has one (WHS 9-hole ratings), else half the 18-hole rating with the same slope. */
  function nineTee(loop18, nineLoop, gender, teeLabel, holeNos) {
    if (nineLoop && nineLoop.front !== undefined) nineLoop = holeNos[0] > 9 ? nineLoop.back : nineLoop.front;
    if (nineLoop) { var t = teeFor(nineLoop, gender, teeLabel); if (t) return t; }
    var t18 = teeFor(loop18, gender, teeLabel); if (!t18) return null;
    var par = holeNos.reduce(function (a, h) { return a + loop18.parPerHole[h - 1]; }, 0);
    return { label: t18.label, rating: round1(t18.rating / 2), slope: t18.slope, par: par };
  }

  /** Hole numbers a player plays: all, or the front/back nine of an 18-hole loop. */
  function holesPlayed(loop, nine) {
    var out = [], from = 1, to = loop.holes;
    if (nine && loop.holes === 18) { from = nine === 'back' ? 10 : 1; to = from + 8; }
    for (var h = from; h <= to; h++) out.push(h);
    return out;
  }

  /**
   * Totals for one player.
   * entry: {hcp, gender, tee, nine?: 'front'|'back'}; loop: course loop; scores: {"1":4,...} (hole numbers 1-based)
   * opts: allowance number (legacy) or {allowance, cap, nineLoop}
   *   cap: maximum Handicap Index for the event; nineLoop: the course's 9-hole loop, for 9-of-18 players.
   */
  function playerTotals(entry, loop, scores, opts) {
    if (typeof opts === 'number') opts = { allowance: opts };
    opts = opts || {};
    var par = loop.parPerHole, si = loop.indexPerHole;
    var nine = loop.holes === 18 && (entry.nine === 'front' || entry.nine === 'back') ? entry.nine : null;
    var played = holesPlayed(loop, nine);
    var idx = cappedIndex(entry.hcp, opts.cap);
    var tee, ph;
    if (nine) {
      tee = nineTee(loop, opts.nineLoop, entry.gender, entry.tee, played);
      ph = playingHandicap(idx, tee, 9, opts.allowance);
    } else {
      tee = teeFor(loop, entry.gender, entry.tee);
      ph = playingHandicap(idx, tee, loop.holes, opts.allowance);
    }
    // strokes over the holes actually played, hardest first by the card's stroke index
    var stSub = strokesPerHole(ph || 0, played.map(function (h) { return si[h - 1]; }));
    var st = new Array(loop.holes).fill(0);
    played.forEach(function (h, i) { st[h - 1] = stSub[i]; });
    var r = { ph: ph, index: idx, capped: idx !== entry.hcp ? entry.hcp : null, nine: nine, holesPlayed: played,
              thru: 0, gross: 0, points: 0, netToPar: 0, parThru: 0, pickups: 0,
              front: { gross: 0, points: 0 }, back: { gross: 0, points: 0 }, perHole: [], birdies: [], strokes: st };
    for (var h = 1; h <= loop.holes; h++) {
      var g = scores ? scores[String(h)] : null;
      if (played.indexOf(h) < 0 || g == null || g === '') { r.perHole.push(null); continue; }
      var p = par[h - 1], s = st[h - 1], pts = stablefordPoints(g, p, s);
      r.thru++;
      r.points += pts;
      // Picked up: 0 points, and in strokes a net double bogey (WHS Rule 3.1): par + 2 + handicap strokes on the hole.
      var picked = g === 0; if (picked) { r.pickups++; g = p + 2 + s; }
      r.gross += g; r.parThru += p; r.netToPar += g - p - s;
      var half = h <= 9 ? r.front : r.back; half.gross += g; half.points += pts;
      if (!picked && g <= p - 1) r.birdies.push(h);
      r.perHole.push({ gross: g, points: pts, strokes: s, picked: picked });
    }
    r.complete = r.thru === played.length;
    return r;
  }

  /** Rank rows {id, hcp, totals}. Stableford: most points; net: lowest net to par. Ties: lowest handicap index. */
  function rank(rows, format) {
    var sorted = rows.slice().sort(function (a, b) {
      if (format === 'net') {
        if (a.totals.netToPar !== b.totals.netToPar) return a.totals.netToPar - b.totals.netToPar;
      } else if (a.totals.points !== b.totals.points) return b.totals.points - a.totals.points;
      return (a.hcp || 0) - (b.hcp || 0);
    });
    sorted.forEach(function (r, i) { r.pos = i + 1; });
    return sorted;
  }

  function fmtToPar(n) { return n === 0 ? 'E' : (n > 0 ? '+' + n : String(n)); }

  function randomCode(rand) {
    rand = rand || Math.random; var s = '';
    for (var i = 0; i < 5; i++) s += CODE_CHARS[Math.floor(rand() * CODE_CHARS.length)];
    return s;
  }

  function shuffle(arr, rand) {
    rand = rand || Math.random; var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(rand() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }

  /** Split n players into flights of about `size` (2-5), as even as possible. Returns sizes. */
  function flightSizes(n, size) {
    if (n <= 0) return [];
    size = Math.min(5, Math.max(2, size || 4));
    var count = Math.ceil(n / size);
    while (count > 1 && n / count < 2) count--;
    var base = Math.floor(n / count), rem = n % count, out = [];
    for (var i = 0; i < count; i++) out.push(base + (i < rem ? 1 : 0));
    return out;
  }

  /** Random flights. ids: entry ids. Returns [[id,...],...] */
  function drawFlights(ids, size, rand) {
    var s = shuffle(ids, rand), sizes = flightSizes(ids.length, size), out = [], k = 0;
    sizes.forEach(function (n) { out.push(s.slice(k, k + n)); k += n; });
    return out;
  }

  /** Honour flight requests the admin noted (made in person): {id: 'first'|'last'}. Swaps a requested player into
   *  the first or last flight with someone who asked for nothing there. A request that can't fit stays unmet. */
  function applyRequests(groups, req) {
    var g = groups.map(function (x) { return x.slice(); }), n = g.length;
    if (n < 2) return g;
    ['first', 'last'].forEach(function (kind) {
      var target = kind === 'first' ? 0 : n - 1;
      Object.keys(req || {}).forEach(function (id) {
        if (req[id] !== kind || g[target].indexOf(id) >= 0) return;
        var from = -1; g.forEach(function (fl, i) { if (fl.indexOf(id) >= 0) from = i; });
        if (from < 0) return;
        var swap = g[target].filter(function (x) { return !req[x]; })[0];
        if (!swap) return;
        g[target][g[target].indexOf(swap)] = id; g[from][g[from].indexOf(id)] = swap;
      });
    });
    return g;
  }

  /** "10:20" + minutes → "10:30" */
  function addMinutes(hhmm, mins) {
    var p = String(hhmm || '10:00').split(':'), t = (+p[0]) * 60 + (+p[1]) + mins;
    var h = Math.floor(t / 60) % 24, m = t % 60;
    return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
  }

  /** Par 3 hole numbers of a loop (closest-to-the-pin candidates). */
  function par3Holes(loop) {
    var out = []; (loop.parPerHole || []).forEach(function (p, i) { if (p === 3) out.push(i + 1); }); return out;
  }

  var api = { CODE_CHARS: CODE_CHARS, round1: round1, defaultTee: defaultTee, teeFor: teeFor,
    courseHandicap: courseHandicap, playingHandicap: playingHandicap, strokesPerHole: strokesPerHole,
    stablefordPoints: stablefordPoints, playerTotals: playerTotals, rank: rank, fmtToPar: fmtToPar,
    randomCode: randomCode, shuffle: shuffle, flightSizes: flightSizes, drawFlights: drawFlights,
    addMinutes: addMinutes, par3Holes: par3Holes, cappedIndex: cappedIndex, defaultTeeFor: defaultTeeFor, applyRequests: applyRequests, holesPlayed: holesPlayed, nineTee: nineTee };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PMCore = api;
})(this);
