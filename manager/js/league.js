/* Parmate Manager · League (match play over a season): data and actions
 *
 * groups/{gid}/leagues/{lid}        {name, status: open|playoffs|done, start, end, holes, maxPerPair, courseId, courseName,
 *                                    otherCourses, stop, allowance, cap, points: {win, tie, loss}, playoffs: {on, pairing, third},
 *                                    deadlines: {semi, final}, createdAt}
 *   matches/{mid}                   {round: league|semi1|semi2|final|third, status: challenge|toplan|planned|live|done|declined|cancelled,
 *                                    a: {id, uid, name, hcp, gender}, b: {...}, uids: [uid, uid], players: [id, id],
 *                                    by (who proposed the dates), turn (who answers), slots: [{date, time}], message,
 *                                    date, time, courseId, courseName, hcpA, hcpB (indexes confirmed at the tee),
 *                                    s: {"1": {a: 4, b: 5}} (gross, 0 = picked up; above the last hole = extra holes), c: {"1": 'a'} (who conceded),
 *                                    result: {winner: a|b|H, text}, confirmedBy: {id, name}, confirmedAt,
 *                                    followers: {uid: true}, correction: {by, name, text, at} | null, fix: {"1": {side, from, name, at}}, createdAt}
 * One player confirms the result: the players agree on the holes before they end the match (Robbie, 19 Dec 2026).
 */
(function () {
  'use strict';
  var D = window.PMDB, M = window.PMModel, MC = window.PMMatch;
  var L = function (gid, lid) { return M.G(gid) + '/leagues/' + lid; };
  var MT = function (gid, lid, mid) { return L(gid, lid) + '/matches/' + mid; };
  var ACTIVE = ['challenge', 'toplan', 'planned', 'live'];

  function snap(mb) { return { id: mb._id, uid: mb.uid || null, name: mb.name, hcp: mb.hcp == null ? null : +mb.hcp, gender: mb.gender || 'M' }; }
  function side(m, memberId) { return m.a.id === memberId ? 'a' : m.b.id === memberId ? 'b' : null; }
  function other(m, memberId) { return m.a.id === memberId ? m.b : m.a; }
  function opts(lg) { return { cap: lg && lg.cap != null && lg.cap !== '' ? +lg.cap : null, allowance: lg && lg.allowance != null ? +lg.allowance : 1, stop: lg ? lg.stop !== false : true }; }
  function seasonYear() { var d = new Date(); return d.getMonth() >= 10 ? d.getFullYear() + 1 : d.getFullYear(); }

  var LG = {
    L: L, MT: MT, ACTIVE: ACTIVE, side: side, other: other, opts: opts,
    ROUND_NAME: { league: 'League match', semi1: 'Semi final 1', semi2: 'Semi final 2', final: 'Final', third: 'Match for 3rd place' },
    defaults: function (group) {
      var y = seasonYear();
      return { name: 'League ' + y, status: 'open', start: y + '-01-01', end: y + '-10-31', holes: 9, maxPerPair: 2,
        courseId: (group && group.courseId) || 'golf-amsteldijk', courseName: (group && group.courseName) || 'Golf Amsteldijk', otherCourses: true,
        stop: true, allowance: 1, cap: group && group.capDefault != null ? group.capDefault : null, points: { win: 2, tie: 1, loss: 0 },
        playoffs: { on: true, pairing: '1v3', third: true }, deadlines: { semi: '', final: '' } };
    },
    watchLeagues: function (gid, cb) { return D.watchCol(M.G(gid) + '/leagues', function (l) { cb(l.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); })); }); },
    watchMatches: function (gid, lid, cb) { return D.watchCol(L(gid, lid) + '/matches', cb); },
    createLeague: function (gid, data) { var lid = D.newId(); return D.set(L(gid, lid), Object.assign({ createdAt: D.now() }, data)).then(function () { return lid; }); },
    updateLeague: function (gid, lid, patch) { return D.update(L(gid, lid), patch); },
    /** Delete a League with all its matches. Organizers only; can't be undone. */
    deleteLeague: function (gid, lid) {
      return D.list(L(gid, lid) + '/matches').then(function (l) {
        var ops = l.map(function (m) { return { type: 'delete', path: MT(gid, lid, m._id) }; }), chunks = [];
        for (var i = 0; i < ops.length; i += 400) chunks.push(ops.slice(i, i + 400));
        return chunks.reduce(function (p, ch) { return p.then(function () { return D.batch(ch); }); }, Promise.resolve());
      }).then(function () { return D.del(L(gid, lid)); });
    },
    /** The 9 (or 18) hole loop a League match plays on its course. */
    loopFor: function (course, lg) { return M.loopOf(course, { holes: (lg && lg.holes) || 9 }); },

    /* ── planning ── */
    canChallenge: function (lg, matches, me, opp) {
      if (!lg || lg.status !== 'open') return 'The League is not open for new matches.';
      if (!opp || opp._id === me._id) return 'Pick another member.';
      var open = matches.filter(function (m) { return ACTIVE.indexOf(m.status) >= 0 && (!m.round || m.round === 'league') && side(m, me._id) && side(m, opp._id); })[0];
      if (open) return 'You already have an open match with ' + opp.name + '.';
      if (MC.pairCount(matches, me._id, opp._id) >= (lg.maxPerPair || 2)) return 'You played ' + opp.name + ' ' + (lg.maxPerPair || 2) + ' times already.';
      return null;
    },
    challenge: function (gid, lg, me, opp, slots, message, course) {
      var m = { round: 'league', status: 'challenge', a: snap(me), b: snap(opp), uids: [me.uid || null, opp.uid || null], players: [me._id, opp._id],
        by: me._id, turn: opp._id, slots: slots, message: message || '', date: '', time: '', courseId: course.courseId, courseName: course.name,
        s: {}, c: {}, followers: {}, correction: null, createdAt: D.now(), updatedAt: D.now() };
      return D.add(L(gid, lg._id) + '/matches', m);
    },
    accept: function (gid, lid, m, i) { var sl = m.slots[i]; return D.update(MT(gid, lid, m._id), { status: 'planned', date: sl.date, time: sl.time, turn: null, updatedAt: D.now() }); },
    /** Other dates back to the other player (also: the first proposal in a play-off match). */
    propose: function (gid, lid, m, byId, slots) {
      return D.update(MT(gid, lid, m._id), { status: 'challenge', by: byId, turn: other(m, byId).id, slots: slots, updatedAt: D.now() });
    },
    decline: function (gid, lid, m) { return D.update(MT(gid, lid, m._id), { status: 'declined', turn: null, declinedAt: D.now(), updatedAt: D.now() }); },
    cancel: function (gid, lid, m) { return D.update(MT(gid, lid, m._id), { status: m.round && m.round !== 'league' ? 'toplan' : 'cancelled', turn: null, date: '', time: '', cancelledAt: D.now(), updatedAt: D.now() }); },
    /** Change the date of a planned match: it goes back to the planner. */
    replan: function (gid, lid, m, byId, slots) { return LG.propose(gid, lid, m, byId, slots); },

    /* ── playing ── */
    start: function (gid, lid, m, hcpA, hcpB) { return D.update(MT(gid, lid, m._id), { status: 'live', hcpA: +hcpA, hcpB: +hcpB, startedAt: D.now(), updatedAt: D.now() }); },
    setScore: function (gid, lid, mid, hole, sd, val) { var p = {}; p['s.' + hole + '.' + sd] = val; p.updatedAt = D.now(); return D.update(MT(gid, lid, mid), p); },
    setConcede: function (gid, lid, mid, hole, sd) { var p = {}; p['c.' + hole] = sd || D.DELETE; p.updatedAt = D.now(); return D.update(MT(gid, lid, mid), p); },
    /** One player confirms; the result counts straight away. */
    confirm: function (gid, lg, m, me, course) {
      var r = MC.calc(m, LG.loopFor(course, lg), opts(lg));
      if (!r.out.done) return Promise.reject(new Error('The match is not finished yet'));
      return D.update(MT(gid, lg._id, m._id), { status: 'done', result: { winner: r.out.winner, text: r.out.text, lastHole: r.lastHole }, confirmedBy: { id: me._id, name: me.name }, confirmedAt: D.now(), updatedAt: D.now() })
        .then(function () { return LG.afterResult(gid, lg); });
    },
    follow: function (gid, lid, mid, uid, on) { var p = {}; p['followers.' + uid] = on ? true : D.DELETE; return D.update(MT(gid, lid, mid), p); },
    askCorrection: function (gid, lid, m, me, text) { return D.update(MT(gid, lid, m._id), { correction: { by: me._id, name: me.name, text: text, at: D.now() }, updatedAt: D.now() }); },

    /* ── organizer ── */
    /** Correct one score (either player) in any match; a done match gets its result worked out again. */
    fixScore: function (gid, lg, m, hole, sd, val, user, course) {
      var cur = ((m.s || {})[String(hole)] || {})[sd];
      var copy = JSON.parse(JSON.stringify(m)); copy.s = copy.s || {}; copy.s[String(hole)] = copy.s[String(hole)] || {};
      if (val && val.__delete) delete copy.s[String(hole)][sd]; else copy.s[String(hole)][sd] = val;
      var p = {}; p['s.' + hole + '.' + sd] = val; p['fix.' + hole + sd] = { side: sd, from: cur == null ? null : cur, name: user.displayName || 'Organizer', at: D.now() }; p.updatedAt = D.now();
      if (m.status === 'done') {
        var r = MC.calc(copy, LG.loopFor(course, lg), opts(lg));
        if (r.out.done) p.result = { winner: r.out.winner, text: r.out.text, lastHole: r.lastHole };
      }
      return D.update(MT(gid, lg._id, m._id), p);
    },
    clearCorrection: function (gid, lid, m) { return D.update(MT(gid, lid, m._id), { correction: null, updatedAt: D.now() }); },
    /** After the season: semi finals from the table (players plan them, the admin sets a play by date). */
    startPlayoffs: function (gid, lg, table) {
      var pairs = MC.semis(table, (lg.playoffs || {}).pairing); if (!pairs) return Promise.reject(new Error('The play-offs need at least 4 players with a result'));
      var ops = pairs.map(function (p, i) {
        return { type: 'set', path: MT(gid, lg._id, 'semi' + (i + 1)), data: LG.koMatch('semi' + (i + 1), p[0], p[1], lg) };
      });
      ops.push({ type: 'update', path: L(gid, lg._id), data: { status: 'playoffs', playoffsAt: D.now(), seeds: table.slice(0, 4).map(function (r) { return r.id; }) } });
      return D.batch(ops);
    },
    koMatch: function (round, A, B, lg) {
      function pl(r) { return { id: r.id, uid: r.uid || null, name: r.name, hcp: r.hcp == null ? null : +r.hcp, gender: r.gender || 'M' }; }
      return { round: round, status: 'toplan', a: pl(A), b: pl(B), uids: [A.uid || null, B.uid || null], players: [A.id, B.id], by: null, turn: null, slots: [], message: '',
        date: '', time: '', courseId: lg.courseId, courseName: lg.courseName, s: {}, c: {}, followers: {}, correction: null, createdAt: D.now(), updatedAt: D.now() };
    },
    /** Semi finals done: final and match for 3rd place. Final (and 3rd place) done: the League is done. */
    afterResult: function (gid, lg) {
      if (lg.status !== 'playoffs') return Promise.resolve();
      return D.list(L(gid, lg._id) + '/matches').then(function (all) {
        var by = {}; all.forEach(function (m) { by[m._id] = m; });
        var s1 = by.semi1, s2 = by.semi2, ops = [];
        function win(m) { return m.result.winner === 'a' ? m.a : m.b; } function lose(m) { return m.result.winner === 'a' ? m.b : m.a; }
        if (s1 && s2 && s1.status === 'done' && s2.status === 'done' && !by.final) {
          ops.push({ type: 'set', path: MT(gid, lg._id, 'final'), data: LG.koMatch('final', win(s1), win(s2), lg) });
          if ((lg.playoffs || {}).third !== false) ops.push({ type: 'set', path: MT(gid, lg._id, 'third'), data: LG.koMatch('third', lose(s1), lose(s2), lg) });
        }
        if (by.final && by.final.status === 'done' && (!by.third || by.third.status === 'done')) ops.push({ type: 'update', path: L(gid, lg._id), data: { status: 'done', doneAt: D.now() } });
        return ops.length ? D.batch(ops) : null;
      });
    },
    /** The League the pages show: the one picked, else the newest still running, else the newest. */
    current: function (leagues, pickId) {
      var p = pickId && leagues.filter(function (l) { return l._id === pickId; })[0];
      return p || leagues.filter(function (l) { return l.status !== 'done'; })[0] || leagues[0] || null;
    },
    /** For Past events: a finished League with its champion and runner up (play-offs, else the table). */
    summary: function (gid, lg, members) {
      return D.list(L(gid, lg._id) + '/matches').then(function (ms) {
        var pod = LG.podium(ms), t = MC.standings(members, ms.filter(function (m) { return !m.round || m.round === 'league'; }), lg.points);
        var ids = {}; ms.forEach(function (m) { if (m.status === 'done') { ids[m.a.id] = 1; ids[m.b.id] = 1; } });
        var first = pod.first ? { name: pod.first.name, note: 'won the final' } : t[0] && t[0].p ? { name: t[0].name, note: t[0].pts + ' points' } : null;
        var second = pod.second ? { name: pod.second.name, note: 'lost the final' } : t[1] && t[1].p ? { name: t[1].name, note: t[1].pts + ' points' } : null;
        return { lg: lg, players: Object.keys(ids).length, played: ms.filter(function (m) { return m.status === 'done'; }).length, first: first, second: second, third: pod.third || null, table: t };
      });
    },
    /** 1st, 2nd and 3rd once known. */
    podium: function (matches) {
      var by = {}; matches.forEach(function (m) { by[m._id] = m; });
      var out = {};
      if (by.final && by.final.status === 'done') { out.first = by.final.result.winner === 'a' ? by.final.a : by.final.b; out.second = by.final.result.winner === 'a' ? by.final.b : by.final.a; }
      if (by.third && by.third.status === 'done') out.third = by.third.result.winner === 'a' ? by.third.a : by.third.b;
      return out;
    },

    /* ── TEST helpers (demo data, test project only) ── */
    demo: {
      /** Played matches among the demo members (and a few against the organizer) so the table has something in it,
       *  plus one planned match, one live demo match to follow, one challenge waiting for the signed-in member and one correction request. */
      seed: function (gid, lg, members, meId, course) {
        var lp = LG.loopFor(course, lg), mem = members.filter(function (m) { return m.status === 'approved'; }), demo = mem.filter(function (m) { return m.demo; });
        var me = mem.filter(function (m) { return m._id === meId; })[0];
        var ops = [], count = {}, day = 86400000, now = Date.now();
        function key(x, y) { return [x._id, y._id].sort().join('|'); }
        function play(m, upTo) {
          var st = MC.calc(m, lp, opts(lg)).strokes, s = {};
          for (var h = 1; h <= (upTo || lp.holes); h++) {
            var p = lp.parPerHole[h - 1];
            s[String(h)] = { a: Math.max(2, p + st.a[h - 1] + rnd()), b: Math.max(2, p + st.b[h - 1] + rnd()) };
          }
          return s;
        }
        function rnd() { var r = Math.random(); return r < 0.15 ? -1 : r < 0.6 ? 0 : r < 0.88 ? 1 : 2; }
        function iso(t) { return new Date(t).toISOString().slice(0, 10); }
        function base(A, B) { return { round: 'league', a: snap(A), b: snap(B), uids: [A.uid || null, B.uid || null], players: [A._id, B._id], by: A._id, turn: null, slots: [], message: '',
          courseId: course.courseId, courseName: course.name, s: {}, c: {}, followers: {}, correction: null, createdAt: now, updatedAt: now }; }
        var pairs = [];
        for (var i = 0; i < demo.length; i++) for (var j = i + 1; j < demo.length; j++) pairs.push([demo[i], demo[j]]);
        pairs.sort(function () { return Math.random() - 0.5; });
        pairs.slice(0, 30).forEach(function (p, k) {
          var m = base(p[0], p[1]); m.status = 'done'; m.hcpA = p[0].hcp; m.hcpB = p[1].hcp; m.date = iso(now - (k + 3) * day); m.time = '10:00';
          m.s = play(m); var r = MC.calc(m, lp, opts(lg));
          var last = r.lastHole || lp.holes; Object.keys(m.s).forEach(function (h) { if (+h > last) delete m.s[h]; });
          m.result = { winner: r.out.winner, text: r.out.text, lastHole: r.lastHole }; m.confirmedBy = { id: p[0]._id, name: p[0].name }; m.confirmedAt = now - (k + 3) * day;
          if (k === 4) m.correction = { by: p[1]._id, name: p[1].name, text: 'Hole ' + last + ' was halved, not won.', at: now - day };
          ops.push({ type: 'set', path: MT(gid, lg._id, 'demo-' + k), data: m }); count[key(p[0], p[1])] = 1;
        });
        if (me && demo.length >= 4) {
          // two played against me, one planned, one challenge waiting for my answer
          [0, 1].forEach(function (k) {
            var m = base(me, demo[k]); m.status = 'done'; m.hcpA = me.hcp; m.hcpB = demo[k].hcp; m.date = iso(now - (10 + k) * day); m.time = '09:30';
            m.s = play(m); var r = MC.calc(m, lp, opts(lg)); var last = r.lastHole || lp.holes; Object.keys(m.s).forEach(function (h) { if (+h > last) delete m.s[h]; });
            m.result = { winner: r.out.winner, text: r.out.text, lastHole: r.lastHole }; m.confirmedBy = { id: me._id, name: me.name }; m.confirmedAt = now - (10 + k) * day;
            ops.push({ type: 'set', path: MT(gid, lg._id, 'demo-me-' + k), data: m });
          });
          var pl = base(me, demo[2]); pl.status = 'planned'; pl.date = iso(now + 3 * day); pl.time = '14:00';
          ops.push({ type: 'set', path: MT(gid, lg._id, 'demo-me-planned'), data: pl });
          var ch = base(demo[3], me); ch.status = 'challenge'; ch.by = demo[3]._id; ch.turn = me._id; ch.message = 'Fancy a match? Coffee after.';
          ch.slots = [{ date: iso(now + 5 * day), time: '09:30' }, { date: iso(now + 8 * day), time: '17:00' }];
          ops.push({ type: 'set', path: MT(gid, lg._id, 'demo-me-challenge'), data: ch });
        }
        if (demo.length >= 6) {
          var lv = base(demo[4], demo[5]); lv.status = 'live'; lv.hcpA = demo[4].hcp; lv.hcpB = demo[5].hcp; lv.date = iso(now); lv.time = '11:00'; lv.startedAt = now;
          lv.s = play(lv, 5); var r5 = MC.calc(lv, lp, opts(lg)); if (r5.out.done) lv.s = play(lv, 3);
          ops.push({ type: 'set', path: MT(gid, lg._id, 'demo-live'), data: lv });
        }
        return D.batch(ops);
      },
      /** The demo opponent answers my challenge: takes the first date. */
      answer: function (gid, lid, m) { return LG.accept(gid, lid, m, 0); },
      /** Play a match against a demo member to the end (the other holes get demo scores). */
      finish: function (gid, lg, m, course) {
        var lp = LG.loopFor(course, lg), st = MC.calc(m, lp, opts(lg)).strokes, p = { updatedAt: D.now() }, copy = JSON.parse(JSON.stringify(m)); copy.s = copy.s || {};
        for (var h = 1; h <= lp.holes + 6; h++) {
          var r = MC.calc(copy, lp, opts(lg)); if (r.out.done) break;
          var k = String(h), ch = MC.courseHole(h, lp.holes), x = copy.s[k] || {}, par = lp.parPerHole[ch - 1];
          ['a', 'b'].forEach(function (sd) { if (x[sd] == null) { x[sd] = Math.max(2, par + st[sd][ch - 1] + (Math.random() < 0.5 ? 0 : 1)); p['s.' + k + '.' + sd] = x[sd]; } });
          copy.s[k] = x;
        }
        return D.update(MT(gid, lg._id, m._id), p);
      },
      /** Every match between two demo members in the play-offs: played and confirmed. */
      playKnockout: function (gid, lg, matches, course, all) {
        var lp = LG.loopFor(course, lg);
        return Promise.all(matches.filter(function (m) { return m.round && m.round !== 'league' && m.status !== 'done' && (all || (/^demo-app-/.test(m.a.uid || '') && /^demo-app-/.test(m.b.uid || ''))); }).map(function (m) {
          var copy = JSON.parse(JSON.stringify(m)); copy.hcpA = m.a.hcp; copy.hcpB = m.b.hcp; copy.s = {};
          var st = MC.calc(copy, lp, opts(lg)).strokes;
          for (var h = 1; h <= lp.holes + 9; h++) {
            var r = MC.calc(copy, lp, opts(lg)); if (r.out.done) break;
            var ch = MC.courseHole(h, lp.holes), par = lp.parPerHole[ch - 1];
            copy.s[String(h)] = { a: par + st.a[ch - 1] + (Math.random() < 0.5 ? 0 : 1), b: par + st.b[ch - 1] + (Math.random() < 0.5 ? 0 : 1) };
          }
          var fin = MC.calc(copy, lp, opts(lg));
          return D.update(MT(gid, lg._id, m._id), { status: 'done', hcpA: copy.hcpA, hcpB: copy.hcpB, s: copy.s, date: new Date().toISOString().slice(0, 10), time: '10:00',
            result: { winner: fin.out.winner, text: fin.out.text, lastHole: fin.lastHole }, confirmedBy: { id: m.a.id, name: m.a.name }, confirmedAt: D.now(), updatedAt: D.now() });
        })).then(function () { return LG.afterResult(gid, lg); });
      }
    }
  };
  window.PMLeague = LG;
})();
