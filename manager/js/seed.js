/* Parmate Scramble Manager · demo data (TEST PROJECT ONLY)
 * Fills The Internationals with demo members and a January event, and can play
 * the other flights' holes so a small group can test a full round.
 * 12 fake members who count as Parmate app users (demo: true, a fake uid); their ids start with "demo-".
 */
(function () {
  'use strict';
  var M = window.PMModel, D = window.PMDB, C = window.PMCore;
  var DEMO = [
    ['Anna S.', 48.5, 'F'], ['Bas G.', 9.0, 'M'], ['Chris D.', 13.1, 'M'], ['Hanna T.', 11.5, 'F'], ['Marc S.', 17.0, 'M'],
    ['Lotte V.', 21.4, 'F'], ['Pieter M.', 33.0, 'M'], ['Eva J.', 19.8, 'F'], ['Daan H.', 5.4, 'M'], ['Ines R.', 30.2, 'F'],
    ['Joost N.', 14.7, 'M'], ['Kim L.', 24.0, 'F']
  ];

  /** Flights with only demo members (their uid starts with "demo-app-") or guests: nobody scores them on a phone. */
  function isDemoFlight(f) { return !(f.uids || []).some(function (u) { return u.indexOf('demo-app-') !== 0; }); }

  var S = {
    isDemoFlight: isDemoFlight,
    /** The Internationals with 12 fake members (with the app), the signed-in user as owner and player, and next month's event as a draft (step 1). */
    /** Add the 12 fake members (with the app) to an existing group; existing ones are kept. */
    addDemoMembers: function (gid) {
      return Promise.all(DEMO.map(function (d) { return M.addMember(gid, { name: d[0], hcp: d[1], gender: d[2], uid: 'demo-app-' + D.slug(d[0]), demo: true }); }));
    },
    createDemo: function (user, me) {
      var gid;
      return M.createGroup(user, { name: 'The Internationals', about: 'Monthly individual tournament at Golf Amsteldijk. 9 holes in winter, 18 in summer. Trophy for the winner.',
        defaultFormat: 'stableford', courseId: 'golf-amsteldijk', capDefault: 36 })
        .then(function (id) { gid = id;
          var ops = DEMO.map(function (d) { return M.addMember(gid, { name: d[0], hcp: d[1], gender: d[2], uid: 'demo-app-' + D.slug(d[0]), demo: true }); });
          ops.push(M.addMember(gid, { id: user.uid, uid: user.uid, name: me.name || user.displayName || 'Me', hcp: me.hcp || 14.5, gender: me.gender || 'M' }));
          return Promise.all(ops);
        })
        .then(function () {
          var m = new Date(); m.setMonth(m.getMonth() + 1);
          return M.createEvent(gid, { name: m.toLocaleDateString('en-GB', { month: 'long' }) + ' tournament', courseId: 'golf-amsteldijk', courseName: 'Golf Amsteldijk',
            loopName: '9-holes', holes: 9, format: 'stableford', cap: 36 });
        })
        .then(function () { return gid; });
    },

    /** Demo members mark dates in the poll (some dates each, a few don't answer). */
    demoPoll: function (gid, ev, members) {
      var dates = ev.pollDates || [];
      var demo = members.filter(function (m) { return m.demo && m.status === 'approved'; });
      return Promise.all(demo.slice(0, Math.max(0, demo.length - 3)).map(function (m, i) {
        var pick = dates.filter(function (_, k) { return (i + k) % 3 !== 0; });
        return M.setAvailability(gid, ev._id, m._id, m.name, pick.length ? pick : dates.slice(0, 1));
      }));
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
      var ops = [], uid = (D.auth.current() || {}).uid || 'demo', base0 = M.E(gid, ev._id), pins = {};
      function news(type, text) { ops.push({ type: 'set', path: base0 + '/feed/' + D.newId(), data: { type: type, text: text, at: D.now(), by: 'demo' } }); }
      flights.forEach(function (f) {
        if (!isDemoFlight(f) && !opts.includeReal) return; // a real player scores this flight
        var n = Math.min(loop.holes, upTo || loop.holes);
        f.entryIds.forEach(function (id) {
          var e = entries.filter(function (x) { return x._id === id; })[0]; if (!e) return;
          var tee = C.teeFor(loop, e.gender, e.tee), ph = C.playingHandicap(e.hcp, tee, loop.holes) || 0;
          var st = C.strokesPerHole(ph, loop.indexPerHole), h = {}, by = {};
          var plays = C.holesPlayed(loop, loop.holes === 18 ? e.nine : null);
          for (var k = 1; k <= n; k++) {
            if (plays.indexOf(k) < 0) continue;
            if (have[id] && have[id][String(k)] != null) continue;
            var r = Math.random(), base = loop.parPerHole[k - 1] + st[k - 1];
            h[String(k)] = Math.max(1, base + (r < 0.12 ? -1 : r < 0.55 ? 0 : r < 0.85 ? 1 : 2)); by[String(k)] = uid;
            if (!e.guest && h[String(k)] < loop.parPerHole[k - 1]) news('birdie', e.name + (h[String(k)] <= loop.parPerHole[k - 1] - 2 ? ' made an eagle' : ' birdied') + ' hole ' + k);
            if (!e.guest && (ev.ctpHoles || []).indexOf(k) >= 0 && Math.random() < 0.5) { var mt = Math.round((1.5 + Math.random() * 9) * 10) / 10; if (!pins[k] || mt < pins[k].metres) pins[k] = { entryId: id, name: e.name, metres: mt, flightId: f._id }; }
          }
          if (!Object.keys(h).length) return; // nothing new: an empty map would wipe the scores already there
          ops.push({ type: 'set', path: M.E(gid, ev._id) + '/scores/' + id, data: { flightId: f._id, h: h, by: by, updatedAt: D.now() }, merge: true });
        });
      });
      return (ops.length ? D.batch(ops) : Promise.resolve()).then(function () { return Promise.all(Object.keys(pins).map(function (k) { return M.setPin(gid, ev._id, +k, pins[k]); })); });
    }
  };
  window.PMSeed = S;
})();
