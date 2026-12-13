/* Parmate Scramble Manager · data model and actions
 *
 * courses/{courseId}                          course data (create-only, copied from the live course list)
 * groupCodes/{CODE}                           {groupId, name, courseName}  lookup for joining by code
 * users/{uid}                                 {groups: {gid: true}}        which groups a player asked to join
 * groups/{gid}                                {name, about, courseId, courseName, defaultFormat, code,
 *                                              ownerUid, admins: {uid: role}, adminUids: [uid], createdAt}
 *   members/{memberId}                        {name, hcp, gender, status: pending|approved|declined, uid|null, demo}
 *   events/{eid}                              {name, status: poll|open|live|done, pollDates, pollClosesAt, date,
 *                                              closesAt, firstTee, interval, startType, holes, loopName, par,
 *                                              format, ctpHoles, birdiePrize, handicapsLocked, flightSize,
 *                                              flightsPublished, concludedAt}
 *     availability/{memberId}                 {dates: [..], name}
 *     entries/{memberId | guest-...}          {name, hcp, gender, tee, answer: in|out, guest, uid, flightId, checked}
 *     flights/{fid}                           {no, time, startHole, entryIds, uids, scorerUid, scorerName}
 *     scores/{entryId}                        {flightId, h: {"1": 4}, by: {"1": uid}, updatedAt}
 *     pins/{hole}                             {entryId, name, metres, flightId, at}
 *     feed/{id}                               {text, type: birdie|pin|lead|info, at}
 */
(function () {
  'use strict';
  var C = window.PMCore, D = window.PMDB;
  var G = function (gid) { return 'groups/' + gid; };
  var E = function (gid, eid) { return G(gid) + '/events/' + eid; };
  var courseCache = {};

  function loadCourse(courseId) {
    if (courseCache[courseId]) return Promise.resolve(courseCache[courseId]);
    return D.get('courses/' + courseId).then(function (c) {
      if (c) { courseCache[courseId] = c; return c; }
      return fetch(new URL('js/course-amsteldijk.json', window.PM_BASE || location.href).href).then(function (r) { return r.json(); })
        .then(function (bundled) { courseCache[courseId] = bundled; return bundled; });
    });
  }
  function ensureCourse() {
    return D.get('courses/golf-amsteldijk').then(function (c) {
      if (c) return c;
      return fetch(new URL('js/course-amsteldijk.json', window.PM_BASE || location.href).href).then(function (r) { return r.json(); })
        .then(function (data) { return D.set('courses/golf-amsteldijk', data).then(function () { return data; }); });
    });
  }
  function loopOf(course, holes) {
    var l = (course.loops || []).filter(function (x) { return x.holes === holes; })[0];
    return l || course.loops[0];
  }

  function uniqueCode() {
    var tries = 0;
    function attempt() {
      var code = C.randomCode();
      return D.get('groupCodes/' + code).then(function (d) {
        if (!d) return code; if (++tries > 8) throw new Error('No free code'); return attempt();
      });
    }
    return attempt();
  }

  var M = {
    G: G, E: E, loadCourse: loadCourse, ensureCourse: ensureCourse, loopOf: loopOf,

    /* ── groups ── */
    createGroup: function (user, info) {
      var gid = D.newId();
      return Promise.all([uniqueCode(), ensureCourse()]).then(function (r) {
        var code = r[0], course = r[1];
        var admins = {}; admins[user.uid] = 'owner';
        var adminNames = {}; adminNames[user.uid] = user.displayName || 'Owner';
        var group = { name: info.name, about: info.about || '', courseId: 'golf-amsteldijk', courseName: course.name,
          defaultFormat: info.defaultFormat || 'stableford', code: code, ownerUid: user.uid, admins: admins,
          adminNames: adminNames, adminUids: [user.uid], createdAt: D.now() };
        return D.set(G(gid), group)
          .then(function () { return D.set('groupCodes/' + code, { groupId: gid, name: info.name, courseName: course.name }); })
          .then(function () { return gid; });
      });
    },
    myAdminGroups: function (uid) { return D.list('groups', ['adminUids', 'array-contains', uid]); },
    newCode: function (gid, group) {
      return uniqueCode().then(function (code) {
        return D.set('groupCodes/' + code, { groupId: gid, name: group.name, courseName: group.courseName })
          .then(function () { return D.update(G(gid), { code: code }); })
          .then(function () { return D.del('groupCodes/' + group.code); })
          .then(function () { return code; });
      });
    },
    setRole: function (gid, uid, name, role) {
      var p = {}; p['admins.' + uid] = role || D.DELETE; p['adminNames.' + uid] = role ? name : D.DELETE;
      return D.get(G(gid)).then(function (g) {
        var list = (g.adminUids || []).filter(function (u) { return u !== uid; }); if (role) list.push(uid);
        p.adminUids = list; return D.update(G(gid), p);
      });
    },

    /* ── members ── */
    lookupCode: function (code) { return D.get('groupCodes/' + String(code || '').toUpperCase()); },
    requestJoin: function (user, code, profile) {
      code = String(code || '').toUpperCase();
      return M.lookupCode(code).then(function (gc) {
        if (!gc) throw new Error('Code not found');
        return D.set(G(gc.groupId) + '/members/' + user.uid, { name: profile.name || user.displayName, hcp: +profile.hcp,
          gender: profile.gender || 'M', status: 'pending', uid: user.uid, demo: false, code: code, requestedAt: D.now() })
          .then(function () { var u = {}; u[gc.groupId] = true; return D.set('users/' + user.uid, { groups: u, name: profile.name || user.displayName }, { merge: true }); })
          .then(function () { return gc; });
      });
    },
    setMemberStatus: function (gid, mid, status) { return D.update(G(gid) + '/members/' + mid, { status: status, decidedAt: D.now() }); },
    addMember: function (gid, m) {
      var id = m.id || ('demo-' + D.slug(m.name));
      return D.set(G(gid) + '/members/' + id, { name: m.name, hcp: +m.hcp, gender: m.gender || 'M', status: 'approved', uid: m.uid || null, demo: !m.uid, requestedAt: D.now() }).then(function () { return id; });
    },

    /* ── events ── */
    createEvent: function (gid, ev) {
      var eid = D.newId();
      var data = Object.assign({ status: 'poll', createdAt: D.now(), firstTee: '10:20', interval: 10, startType: 'tee', startHole: 1,
        holes: 9, format: 'stableford', ctpHoles: [1, 9], birdiePrize: true, handicapsLocked: false, flightSize: 4, flightsPublished: false }, ev);
      return D.set(E(gid, eid), data).then(function () { return eid; });
    },
    updateEvent: function (gid, eid, patch) { return D.update(E(gid, eid), patch); },
    setAvailability: function (gid, eid, mid, name, dates) { return D.set(E(gid, eid) + '/availability/' + mid, { dates: dates, name: name, at: D.now() }); },
    fixDate: function (gid, eid, date, closesAt) { return D.update(E(gid, eid), { date: date, closesAt: closesAt || '', status: 'open' }); },

    answer: function (gid, eid, member, answer) {
      return D.set(E(gid, eid) + '/entries/' + member._id, { name: member.name, hcp: member.hcp, gender: member.gender,
        tee: C.defaultTee(member.gender), answer: answer, guest: false, uid: member.uid || null, flightId: null, checked: false, at: D.now() }, { merge: true });
    },
    addGuest: function (gid, eid, g) {
      var id = 'guest-' + D.slug(g.name) + '-' + D.newId().slice(-4);
      return D.set(E(gid, eid) + '/entries/' + id, { name: g.name, hcp: +g.hcp, gender: g.gender || 'M', tee: C.defaultTee(g.gender),
        answer: 'in', guest: true, uid: null, flightId: null, checked: false, at: D.now() }).then(function () { return id; });
    },
    updateEntry: function (gid, eid, id, patch) { return D.update(E(gid, eid) + '/entries/' + id, patch); },
    removeEntry: function (gid, eid, id) { return D.update(E(gid, eid) + '/entries/' + id, { answer: 'out', flightId: null }); },

    /* ── flights ── */
    drawFlights: function (gid, ev, entries, existing) {
      var ins = entries.filter(function (e) { return e.answer === 'in'; });
      var groups = C.drawFlights(ins.map(function (e) { return e._id; }), ev.flightSize || 4);
      var ops = [];
      (existing || []).forEach(function (f) { ops.push({ type: 'delete', path: E(gid, ev._id) + '/flights/' + f._id }); });
      groups.forEach(function (ids, i) {
        var fid = 'f' + (i + 1);
        var uids = ids.map(function (id) { var e = ins.filter(function (x) { return x._id === id; })[0]; return e && e.uid; }).filter(Boolean);
        var time = ev.startType === 'shotgun' ? ev.firstTee : C.addMinutes(ev.firstTee, i * (ev.interval || 10));
        var hole = ev.startType === 'shotgun' ? ((i % ev.holes) + 1) : (ev.startHole || 1);
        ops.push({ type: 'set', path: E(gid, ev._id) + '/flights/' + fid, data: { no: i + 1, time: time, startHole: hole, entryIds: ids, uids: uids, scorerUid: null, scorerName: null } });
        ids.forEach(function (id) { ops.push({ type: 'update', path: E(gid, ev._id) + '/entries/' + id, data: { flightId: fid } }); });
      });
      ops.push({ type: 'update', path: E(gid, ev._id), data: { flightsPublished: false } });
      return D.batch(ops);
    },
    moveToFlight: function (gid, ev, entries, flights, entryId, toFid) {
      var ops = [];
      flights.forEach(function (f) {
        var ids = f.entryIds.filter(function (x) { return x !== entryId; });
        if (f._id === toFid) ids.push(entryId);
        var uids = ids.map(function (id) { var e = entries.filter(function (x) { return x._id === id; })[0]; return e && e.uid; }).filter(Boolean);
        ops.push({ type: 'update', path: E(gid, ev._id) + '/flights/' + f._id, data: { entryIds: ids, uids: uids } });
      });
      ops.push({ type: 'update', path: E(gid, ev._id) + '/entries/' + entryId, data: { flightId: toFid } });
      return D.batch(ops);
    },
    publishFlights: function (gid, eid) { return D.update(E(gid, eid), { flightsPublished: true, status: 'live', handicapsLocked: true }); },

    /* ── round ── */
    claimScorer: function (gid, eid, fid, user) { return D.update(E(gid, eid) + '/flights/' + fid, { scorerUid: user.uid, scorerName: user.displayName || 'Player' }); },
    setScore: function (gid, eid, entryId, fid, hole, value, uid) {
      var h = {}; h[String(hole)] = value; var by = {}; by[String(hole)] = uid;
      return D.set(E(gid, eid) + '/scores/' + entryId, { flightId: fid, h: h, by: by, updatedAt: D.now() }, { merge: true });
    },
    setPin: function (gid, eid, hole, pin) {
      var p = E(gid, eid) + '/pins/' + hole;
      return D.get(p).then(function (cur) {
        if (cur && cur.metres <= pin.metres) return { kept: cur };
        return D.set(p, Object.assign({ at: D.now() }, pin)).then(function () {
          return M.feed(gid, eid, 'pin', pin.name + ' ' + pin.metres + ' m on hole ' + hole).then(function () { return { lead: true }; });
        });
      });
    },
    feed: function (gid, eid, type, text) { return D.add(E(gid, eid) + '/feed', { type: type, text: text, at: D.now() }); },
    conclude: function (gid, eid) { return D.update(E(gid, eid), { status: 'done', concludedAt: D.now() }); },
    reopen: function (gid, eid) { return D.update(E(gid, eid), { status: 'live', concludedAt: null }); },

    /* ── leaderboard ── */
    board: function (ev, loop, entries, scores) {
      var byId = {}; scores.forEach(function (s) { byId[s._id] = s; });
      var rows = entries.filter(function (e) { return e.answer === 'in'; }).map(function (e) {
        var s = byId[e._id]; return { id: e._id, name: e.name, hcp: e.hcp, guest: !!e.guest, flightId: e.flightId, totals: C.playerTotals(e, loop, s ? s.h : null) };
      });
      var started = rows.filter(function (r) { return r.totals.thru > 0; });
      var waiting = rows.filter(function (r) { return r.totals.thru === 0; });
      var ranked = C.rank(started, ev.format);
      return { ranked: ranked, waiting: waiting, all: rows };
    },
    allComplete: function (board) { return board.all.length > 0 && board.all.every(function (r) { return r.totals.complete; }); },
    /** Prize ranking: guests excluded. */
    prizeRanking: function (board) {
      var pos = 0; return board.ranked.filter(function (r) { return !r.guest; }).map(function (r) { pos++; return Object.assign({}, r, { prizePos: pos }); });
    }
  };
  /** Season statistics over concluded events (guests excluded). Resolves to rows sorted by average points. */
  M.season = function (gid, course, events) {
    var done = events.filter(function (e) { return e.status === 'done'; });
    return Promise.all(done.map(function (ev) {
      return Promise.all([D.list(E(gid, ev._id) + '/entries'), D.list(E(gid, ev._id) + '/scores'), D.list(E(gid, ev._id) + '/pins')])
        .then(function (r) { return { ev: ev, entries: r[0], scores: r[1], pins: r[2] }; });
    })).then(function (all) {
      var stats = {};
      all.forEach(function (x) {
        var b = M.board(x.ev, loopOf(course, x.ev.holes || 9), x.entries, x.scores);
        M.prizeRanking(b).forEach(function (r) {
          var s = stats[r.id] || (stats[r.id] = { id: r.id, name: r.name, played: 0, pts: 0, net: 0, birdies: 0, pins: 0, best: 99, wins: 0 });
          s.played++; s.pts += r.totals.points; s.net += r.totals.netToPar; s.birdies += r.totals.birdies.length;
          s.best = Math.min(s.best, r.prizePos); if (r.prizePos === 1) s.wins++;
        });
        x.pins.forEach(function (p) { if (stats[p.entryId]) stats[p.entryId].pins++; });
      });
      return { events: done.length, rows: Object.keys(stats).map(function (k) { return stats[k]; })
        .sort(function (a, b) { return b.pts / b.played - a.pts / a.played || a.name.localeCompare(b.name); }) };
    });
  };
  window.PMModel = M;
})();
