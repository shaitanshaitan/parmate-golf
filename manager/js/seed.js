/* Parmate Scramble Manager · demo data (TEST PROJECT ONLY)
 * Fills The Internationals with demo members and a January event, and can play
 * the other flights' holes so a small group can test a full round.
 * Demo members have no account; their ids start with "demo-".
 */
(function () {
  'use strict';
  var M = window.PMModel, D = window.PMDB, C = window.PMCore;
  var DEMO = [
    ['Anna S.', 48.5, 'F'], ['Bas G.', 9.0, 'M'], ['Chris D.', 13.1, 'M'], ['Hanna T.', 11.5, 'F'], ['Marc S.', 17.0, 'M'],
    ['Lotte V.', 21.4, 'F'], ['Pieter M.', 33.0, 'M'], ['Eva J.', 19.8, 'F'], ['Daan H.', 5.4, 'M'], ['Ines R.', 30.2, 'F'],
    ['Joost N.', 14.7, 'M'], ['Kim L.', 24.0, 'F'], ['Femke O.', 36.1, 'F'], ['Wim de G.', 12.2, 'M'], ['Ruud K.', 15.2, 'M']
  ];

  function nextWeekendDates(n) {
    var out = [], d = new Date(); d.setDate(d.getDate() + 7);
    while (out.length < n) { if (d.getDay() === 0 || d.getDay() === 6) out.push(d.toISOString().slice(0, 10)); d.setDate(d.getDate() + 1); }
    return out;
  }

  var S = {
    createDemo: function (user, me) {
      var gid;
      return M.createGroup(user, { name: 'The Internationals', about: 'Monthly individual tournament at Golf Amsteldijk. Trophy for the winner.', defaultFormat: 'stableford' })
        .then(function (id) { gid = id;
          var ops = DEMO.map(function (d) { return M.addMember(gid, { name: d[0], hcp: d[1], gender: d[2] }); });
          ops.push(M.addMember(gid, { id: user.uid, uid: user.uid, name: me.name || user.displayName || 'Me', hcp: me.hcp || 14.5, gender: me.gender || 'M' }));
          return Promise.all(ops);
        })
        .then(function () {
          var dates = nextWeekendDates(4);
          return M.createEvent(gid, { name: 'January tournament', pollDates: dates, pollClosesAt: '', holes: 9, format: 'stableford' })
            .then(function (eid) {
              var ops = DEMO.slice(0, 12).map(function (d, i) {
                var pick = dates.filter(function (_, k) { return (i + k) % 3 !== 0; });
                return M.setAvailability(gid, eid, 'demo-' + D.slug(d[0]), d[0], pick);
              });
              return Promise.all(ops);
            });
        })
        .then(function () { return gid; });
    },

    /** Demo members answer "I'm in" (all but two). */
    demoAnswers: function (gid, ev, members) {
      var demo = members.filter(function (m) { return m.demo && m.status === 'approved'; });
      return Promise.all(demo.map(function (m, i) { return M.answer(gid, ev._id, m, i >= demo.length - 2 ? 'out' : 'in'); }));
    },

    /** Play holes for flights without a real player, up to `upTo` holes (default: all). */
    /** Fill scores for test purposes. By default only flights without a real player; with opts.includeReal also
     *  real flights, filling only the holes that are still empty (scores already entered are kept). */
    playOtherFlights: function (gid, ev, loop, entries, flights, upTo, opts) {
      opts = opts || {}; var have = {}; (opts.scores || []).forEach(function (sc) { have[sc._id] = sc.h || {}; });
      var ops = [], uid = (D.auth.current() || {}).uid || 'demo';
      flights.forEach(function (f) {
        if (f.uids && f.uids.length && !opts.includeReal) return; // a real player scores this flight
        var n = Math.min(loop.holes, upTo || loop.holes);
        f.entryIds.forEach(function (id) {
          var e = entries.filter(function (x) { return x._id === id; })[0]; if (!e) return;
          var tee = C.teeFor(loop, e.gender, e.tee), ph = C.playingHandicap(e.hcp, tee, loop.holes) || 0;
          var st = C.strokesPerHole(ph, loop.indexPerHole), h = {}, by = {};
          for (var k = 1; k <= n; k++) {
            if (have[id] && have[id][String(k)] != null) continue;
            var r = Math.random(), base = loop.parPerHole[k - 1] + st[k - 1];
            h[String(k)] = Math.max(1, base + (r < 0.12 ? -1 : r < 0.55 ? 0 : r < 0.85 ? 1 : 2)); by[String(k)] = uid;
          }
          ops.push({ type: 'set', path: M.E(gid, ev._id) + '/scores/' + id, data: { flightId: f._id, h: h, by: by, updatedAt: D.now() }, merge: true });
        });
      });
      return D.batch(ops);
    }
  };
  window.PMSeed = S;
})();
