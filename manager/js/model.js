/* Parmate Scramble Manager · data model and actions
 *
 * courses                                     bundled read-only copy of the Parmate course database (js/courses.json)
 * groupCodes/{CODE}                           {groupId, name, courseName}  lookup for joining by code
 * users/{uid}/tournaments/groups              {groups: {gid: true}}        which groups a player asked to join (own record, never the main user record)
 * groups/{gid}                                {name, about, logo (small data URL), courseId, courseName, capDefault,
 *                                              defaultFormat, code, ownerUid, admins: {uid: role}, adminUids: [uid], createdAt}
 *   members/{memberId}                        {name, hcp, gender, status: pending|approved|declined|removed, uid|null, demo}
 *   templates/{tid}                           {name, fields: {courseId, loopName, format, startType, firstTee, interval, ctpHoles, birdiePrize, cap}}
 *   events/{eid}                              {name, status: draft|poll|open|live|done|cancelled, pollDates, answerBy, invitedAt, date,
 *                                              closesAt, firstTee, interval, startType, courseId, courseName, loopName, holes,
 *                                              format, ctpHoles, birdiePrize, cap, handicapsLocked, flightSize,
 *                                              flightsPublished, concludedAt, reopenedAt (set while a concluded round is open for corrections)}
 *     availability/{memberId}                 {dates: [..], name}
 *     entries/{memberId | guest-...}          {name, hcp, gender, tee, nine: null|front|back, request: null|first|last (noted by the admin), answer: in|out, guest, uid, flightId, checked}
 *     flights/{fid}                           {no, time, startHole, entryIds, uids, scorerUid, scorerName}
 *     scores/{entryId}                        {flightId, h: {"1": 4}, by: {"1": uid}, fix: {"1": {from, name, at}} (corrected by the organizer), updatedAt}
 *     pins/{hole}                             {entryId, name, metres, flightId, at}
 *     feed/{id}                               {text, type: birdie|pin|lead|info, at}
 */
(function () {
  'use strict';
  var C = window.PMCore, D = window.PMDB;
  var G = function (gid) { return 'groups/' + gid; };
  var E = function (gid, eid) { return G(gid) + '/events/' + eid; };
  /** Events members may see. Same list as sentToMembers() in firestore.rules: without this filter the rules refuse the query. */
  var MEMBER_STATUSES = ['poll', 'open', 'live', 'done', 'cancelled'];
  var courseCache = {};

  var bundle = null;
  function courses() {
    if (bundle) return bundle;
    bundle = fetch(window.PM_COURSES_URL || new URL('js/courses.json', window.PM_BASE || location.href).href).then(function (r) { return r.json(); })
      .then(function (j) { return j.courses; });
    return bundle;
  }
  function loadCourse(courseId) {
    if (courseCache[courseId]) return Promise.resolve(courseCache[courseId]);
    return courses().then(function (list) {
      var c = list.filter(function (x) { return x.courseId === (courseId || 'golf-amsteldijk'); })[0] || list[0];
      courseCache[courseId] = c; return c;
    });
  }
  function ensureCourse(courseId) { return loadCourse(courseId || 'golf-amsteldijk'); }
  /** The loop an event plays (by name, else by number of holes). */
  function loopOf(course, holesOrEv) {
    var ev = typeof holesOrEv === 'object' && holesOrEv ? holesOrEv : { holes: holesOrEv };
    var l = ev.loopName ? (course.loops || []).filter(function (x) { return x.name === ev.loopName; })[0] : null;
    l = l || (course.loops || []).filter(function (x) { return x.holes === ev.holes; })[0];
    return l || course.loops[0];
  }
  /** For an 18-hole loop: the 9-hole loops that match its front and back nine (same pars), for 9-of-18 players. */
  function nineLoops(course, loop) {
    if (!loop || loop.holes !== 18) return null;
    var nines = (course.loops || []).filter(function (x) { return x.holes === 9; });
    function match(pars) { return nines.filter(function (n) { return n.parPerHole.join() === pars.join(); })[0] || null; }
    return { front: match(loop.parPerHole.slice(0, 9)), back: match(loop.parPerHole.slice(9)) };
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
    G: G, E: E, loadCourse: loadCourse, ensureCourse: ensureCourse, loopOf: loopOf, nineLoops: nineLoops, courses: courses,
    /** Scoring options for an event: its handicap cap and the 9-hole loops for 9-of-18 players. */
    opts: function (ev, course, loop) { return { cap: ev && ev.cap != null && ev.cap !== '' ? +ev.cap : null, nineLoop: course ? nineLoops(course, loop) : null }; },

    /* ── groups ── */
    createGroup: function (user, info) {
      var gid = D.newId();
      return Promise.all([uniqueCode(), ensureCourse(info.courseId)]).then(function (r) {
        var code = r[0], course = r[1];
        var admins = {}; admins[user.uid] = 'owner';
        var adminNames = {}; adminNames[user.uid] = user.displayName || 'Owner';
        var group = { name: info.name, about: info.about || '', logo: null, courseId: course.courseId, courseName: course.name,
          capDefault: info.capDefault == null ? null : +info.capDefault,
          defaultFormat: info.defaultFormat || 'stableford', code: code, ownerUid: user.uid, admins: admins,
          adminNames: adminNames, adminUids: [user.uid], createdAt: D.now() };
        return D.set(G(gid), group)
          .then(function () { return D.set('groupCodes/' + code, { groupId: gid, name: info.name, courseName: course.name }); })
          .then(function () { return gid; });
      });
    },
    /** Group profile: name, description, logo, home course, handicap cap default. Keeps the join code's name in step. */
    updateGroup: function (gid, group, patch) {
      return D.update(G(gid), patch).then(function () {
        if (patch.name || patch.courseName) return D.set('groupCodes/' + group.code, { groupId: gid, name: patch.name || group.name, courseName: patch.courseName || group.courseName });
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
        var mine = G(gc.groupId) + '/members/' + user.uid;
        return D.get(mine).then(function (m) {
        // Already a member, or already asked: just open the group (a second request would be refused).
        if (m && (m.status === 'approved' || m.status === 'pending')) return D.set(M.userRec(user.uid), { groups: JSON.parse('{"' + gc.groupId + '":true}') }, { merge: true }).then(function () { return Object.assign({ already: m.status }, gc); });
        return D.set(mine, { name: profile.name || user.displayName, hcp: +profile.hcp,
          gender: profile.gender || 'M', status: 'pending', uid: user.uid, demo: false, code: code, requestedAt: D.now() })
          // only an account without a name gets one; an existing Parmate name is never changed from here
          .then(function () { return user.displayName ? null : D.auth.setName(profile.name); })
          .then(function () { var u = {}; u[gc.groupId] = true; return D.set(M.userRec(user.uid), { groups: u }, { merge: true }); })
          .then(function () { return gc; });
        });
      });
    },
    /** Remove a member: no access to events any more; past results stay in the season. */
    removeMember: function (gid, mid) { return D.update(G(gid) + '/members/' + mid, { status: 'removed', removedAt: D.now() }); },
    setMemberStatus: function (gid, mid, status) { return D.update(G(gid) + '/members/' + mid, { status: status, decidedAt: D.now() }); },
    /** Only for the organizer's own record and the prototype's demo members. Real members join through the app (requestJoin). */
    addMember: function (gid, m) {
      var id = m.id || ('demo-' + D.slug(m.name));
      return D.set(G(gid) + '/members/' + id, { name: m.name, hcp: +m.hcp, gender: m.gender || 'M', status: 'approved', uid: m.uid || null, demo: m.demo != null ? !!m.demo : !m.uid, requestedAt: D.now() }).then(function () { return id; });
    },

    /* ── events ── */
    createEvent: function (gid, ev) {
      var eid = D.newId();
      var data = Object.assign({ status: 'draft', createdAt: D.now(), firstTee: '10:20', interval: 10, startType: 'tee', startHole: 1,
        holes: 9, format: 'stableford', ctpHoles: [1, 9], birdiePrize: true, cap: null, pollDates: [], answerBy: '', date: '', closesAt: '',
        handicapsLocked: false, flightSize: 4, flightsPublished: false }, ev);
      return D.set(E(gid, eid), data).then(function () { return eid; });
    },
    /** Step 2: members get the date poll (in-app notification; the admin may also share the link on WhatsApp). */
    sendInvitation: function (gid, eid, ev) {
      return D.update(E(gid, eid), { status: 'poll', invitedAt: D.now() })
        .then(function () { return M.feed(gid, eid, 'info', 'New event: ' + ev.name + '. Mark the dates you can play' + (ev.answerBy ? ' before ' + ev.answerBy : '') + '.'); });
    },
    /** Link members open from WhatsApp: the Parmate player page on this event. */
    eventLink: function (gid, eid) {
      // live: the player app (Menu › Tournaments opens the event after sign in); test: the member test page
      if (window.PM_CONFIG && window.PM_CONFIG.live) return 'https://play.parmate.golf/?event=' + gid + '.' + eid;
      var base = new URL('play/', window.PM_BASE || location.href).href;
      return base + (D.mode === 'local' ? '?local=1' : '') + '#ev/' + gid + '/' + eid;
    },
    /** Templates keep course, holes, format, start, side games and the cap; never dates. */
    saveTemplate: function (gid, name, ev) {
      var f = {}; ['courseId', 'courseName', 'loopName', 'holes', 'format', 'startType', 'firstTee', 'interval', 'ctpHoles', 'birdiePrize', 'cap', 'flightSize']
        .forEach(function (k) { if (ev[k] !== undefined) f[k] = ev[k]; });
      return D.add(G(gid) + '/templates', { name: name, fields: f, at: D.now() });
    },
    /** A draft (never sent) can simply be deleted. */
    deleteDraft: function (gid, eid) { return D.del(E(gid, eid)); },
    /** May this account start a group? Parmate approves organizers (organizers/{email} in the live project, set by Robbie).
     *  'approved' | 'unverified' (email not confirmed yet) | 'pending'. The test project and demo mode approve everyone. */
    organizerStatus: function (user) {
      if (!window.PM_CONFIG || !window.PM_CONFIG.live) return Promise.resolve('approved');
      if (!user || !user.email) return Promise.resolve('pending');
      if (!user.emailVerified) return Promise.resolve('unverified');
      return D.get('organizers/' + user.email.toLowerCase()).then(function (d) { return d && d.approved !== false ? 'approved' : 'pending'; }, function () { return 'pending'; });
    },
    /** Delete an event with everything in it (dates, registrations, flights, scores, pins, messages). Organizers only; can't be undone. */
    deleteEvent: function (gid, eid) {
      var subs = ['availability', 'entries', 'flights', 'scores', 'pins', 'feed'];
      return Promise.all(subs.map(function (c) { return D.list(E(gid, eid) + '/' + c).then(function (l) { return l.map(function (d) { return E(gid, eid) + '/' + c + '/' + d._id; }); }); }))
        .then(function (lists) {
          var paths = [].concat.apply([], lists), chunks = [];
          for (var i = 0; i < paths.length; i += 400) chunks.push(paths.slice(i, i + 400)); // a batch holds at most 500 writes
          return chunks.reduce(function (p, ch) { return p.then(function () { return D.batch(ch.map(function (x) { return { type: 'delete', path: x }; })); }); }, Promise.resolve());
        }).then(function () { return D.del(E(gid, eid)); });
    },
    /** Cancel an event members already know about (date poll or registration). Answers stay with it; members get a message. */
    cancelEvent: function (gid, eid, ev) {
      return D.update(E(gid, eid), { status: 'cancelled', cancelledAt: D.now(), statusBefore: ev.status })
        .then(function () { return M.feed(gid, eid, 'info', 'The ' + ev.name + ' is cancelled.'); });
    },
    /** The events a member sees: everything except drafts. */
    watchMemberEvents: function (gid, cb) { return D.watchCol(G(gid) + '/events', cb, ['status', 'in', MEMBER_STATUSES]); },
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
      var req = {}; ins.forEach(function (e) { if (e.request) req[e._id] = e.request; });
      var groups = C.applyRequests(C.drawFlights(ins.map(function (e) { return e._id; }), ev.flightSize || 4), req);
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
    /** Back to registration so the admin can still change flights or players; entered scores stay. */
    unpublishFlights: function (gid, eid) { return D.update(E(gid, eid), { flightsPublished: false, status: 'open' }); },
    /** Finish every flight and conclude (test button and admin override). */
    finishAll: function (gid, eid, flights) {
      var ops = flights.map(function (f) { return { type: 'update', path: E(gid, eid) + '/flights/' + f._id, data: { finishedAt: D.now() } }; });
      ops.push({ type: 'update', path: E(gid, eid), data: { status: 'done', concludedAt: D.now(), reopenedAt: null } });
      return D.batch(ops);
    },
    /** Change one flight's tee time (pencil). The flights after it move along, each the minutes between flights later;
     *  the flights before it keep their time. Flight 1 also sets the first tee. Shotgun: only that flight changes. */
    setFlightTime: function (gid, ev, flights, fid, time) {
      var f = flights.filter(function (x) { return x._id === fid; })[0]; if (!f) return Promise.resolve();
      if (ev.startType === 'shotgun') return D.update(E(gid, ev._id) + '/flights/' + fid, { time: time, customTime: true });
      var gap = ev.interval || 10, ops = [];
      flights.forEach(function (x) {
        if (x.no < f.no) return;
        ops.push({ type: 'update', path: E(gid, ev._id) + '/flights/' + x._id, data: { time: C.addMinutes(time, (x.no - f.no) * gap), customTime: f.no > 1 && x.no === f.no } });
      });
      if (f.no === 1) ops.push({ type: 'update', path: E(gid, ev._id), data: { firstTee: time } });
      return D.batch(ops);
    },
    /** First tee or interval changed: every flight without a time of its own starts the minutes between flights
     *  after the flight before it, so the order always holds. A flight with its own time (pencil) keeps it. */
    retime: function (gid, ev, flights) {
      var gap = ev.interval || 10, prev = null, ops = [];
      flights.slice().sort(function (a, b) { return a.no - b.no; }).forEach(function (f) {
        var t = f.customTime ? f.time : ev.startType === 'shotgun' ? ev.firstTee : prev == null ? ev.firstTee : C.addMinutes(prev, gap);
        if (t !== f.time) ops.push({ type: 'update', path: E(gid, ev._id) + '/flights/' + f._id, data: { time: t } });
        prev = t;
      });
      return ops.length ? D.batch(ops) : Promise.resolve();
    },
    publishFlights: function (gid, eid) { return D.update(E(gid, eid), { flightsPublished: true, status: 'live', handicapsLocked: true, reopenedAt: null }); },

    /* ── round ── */
    claimScorer: function (gid, eid, fid, user) { return D.update(E(gid, eid) + '/flights/' + fid, { scorerUid: user.uid, scorerName: user.displayName || 'Player', scorerAt: D.now() }); },
    setScore: function (gid, eid, entryId, fid, hole, value, uid) {
      var h = {}; h[String(hole)] = value; var by = {}; by[String(hole)] = uid;
      return D.set(E(gid, eid) + '/scores/' + entryId, { flightId: fid, h: h, by: by, updatedAt: D.now() }, { merge: true });
    },
    /** The organizer corrects one score, in a live or a concluded round. What it was and who changed it stays with the score. */
    correctScore: function (gid, ev, entry, hole, value, from, user) {
      var k = String(hole), h = {}, by = {}, fix = {}; h[k] = value; by[k] = user.uid; fix[k] = { from: from == null ? null : from, name: user.displayName || 'Organizer', at: D.now() };
      var ops = [{ type: 'set', path: E(gid, ev._id) + '/scores/' + entry._id, data: { flightId: entry.flightId || null, h: h, by: by, fix: fix, updatedAt: D.now() }, merge: true }];
      if (ev.status === 'done') ops.push({ type: 'update', path: E(gid, ev._id), data: { correctedAt: D.now() } }); // results and season count again
      return D.batch(ops);
    },
    /** Closest to the pin; guests don't play for side games. */
    setPin: function (gid, eid, hole, pin) {
      var p = E(gid, eid) + '/pins/' + hole;
      if (/^guest-/.test(pin.entryId || '')) return Promise.reject(new Error('Guests do not play for closest to the pin'));
      return D.get(p).then(function (cur) {
        if (cur && cur.metres <= pin.metres) return { kept: cur };
        return D.set(p, Object.assign({ at: D.now() }, pin)).then(function () {
          return M.feed(gid, eid, 'pin', pin.name + ' ' + pin.metres + ' m on hole ' + hole).then(function () { return { lead: true }; });
        });
      });
    },
    /** The organizer or a helper corrects a wrong closest to the pin (any distance, or no winner). The old entry is kept in fix. */
    correctPin: function (gid, ev, hole, pin, user) {
      var p = E(gid, ev._id) + '/pins/' + hole;
      if (pin && /^guest-/.test(pin.entryId || '')) return Promise.reject(new Error('Guests do not play for closest to the pin'));
      return D.get(p).then(function (cur) {
        var fix = { by: (user && user.displayName) || 'Organizer', byUid: (user && user.uid) || null, at: D.now(), old: cur ? { name: cur.name || null, metres: cur.metres == null ? null : cur.metres } : null };
        var ops = [pin ? { type: 'set', path: p, data: Object.assign({ at: (cur && cur.at) || D.now() }, pin, { fix: fix }) } : { type: 'delete', path: p }];
        if (ev.status === 'done') ops.push({ type: 'update', path: E(gid, ev._id), data: { correctedAt: D.now() } });
        return D.batch(ops);
      });
    },
    /** Which groups a player belongs to: a small record of its own under the user, so the app's main user record is never touched. */
    userRec: function (uid) { return 'users/' + uid + '/tournaments/groups'; },
    feed: function (gid, eid, type, text) { return D.add(E(gid, eid) + '/feed', { type: type, text: text, at: D.now(), by: (D.auth.current() || {}).uid || null }); },
    /** "2.5", "2,5", "2,45 m" → 2.5 / 2.45 (metres, at most two decimals); anything unclear → null, never a guess. */
    parseMetres: function (t) {
      var m = /^(\d{1,3})(?:[.,·'’](\d{1,2}))?$/.exec(String(t || '').toLowerCase().replace(/\s|meters?|metres?|m$/g, ''));
      return m ? +(m[1] + '.' + (m[2] || '0')) : null;
    },
    /** Concluded events with players, winner and runner up, newest first (Past events in the manager). */
    pastEvents: function (gid, events) {
      return Promise.all(events.filter(function (e) { return e.status === 'done'; }).map(function (ev) {
        return Promise.all([D.list(E(gid, ev._id) + '/entries'), D.list(E(gid, ev._id) + '/scores'), loadCourse(ev.courseId)]).then(function (r) {
          var lp = loopOf(r[2], ev), b = M.board(ev, lp, r[0], r[1], M.opts(ev, r[2], lp));
          var pr = M.prizeRanking(b);
          return { ev: ev, holes: lp.holes, players: b.all.length, top: pr.slice(0, 3), ranking: pr, all: b.all };
        });
      })).then(function (l) { return l.sort(function (a, b) { return (b.ev.date || '') < (a.ev.date || '') ? -1 : (b.ev.date || '') > (a.ev.date || '') ? 1 : (b.ev.concludedAt || 0) - (a.ev.concludedAt || 0); }); });
    },
    conclude: function (gid, eid) { return D.update(E(gid, eid), { status: 'done', concludedAt: D.now() }); },
    /** Reopen a concluded round for corrections: every flight can change scores again, and the round does not
     *  conclude on its own any more (all holes are already in); the admin closes it with closeAgain. */
    reopen: function (gid, eid, flights) {
      var ops = (flights || []).map(function (f) { return { type: 'update', path: E(gid, eid) + '/flights/' + f._id, data: { finishedAt: null, finishedBy: null } }; });
      ops.push({ type: 'update', path: E(gid, eid), data: { status: 'live', concludedAt: null, reopenedAt: D.now() } });
      return D.batch(ops);
    },
    closeAgain: function (gid, eid) { return D.update(E(gid, eid), { status: 'done', concludedAt: D.now(), reopenedAt: null }); },

    /* ── leaderboard ── */
    /** Leaderboard. opts: {cap, nineLoop} from M.opts. 9-of-18 players are listed apart and never ranked. */
    board: function (ev, loop, entries, scores, opts) {
      opts = opts || { cap: ev && ev.cap != null && ev.cap !== '' ? +ev.cap : null };
      var byId = {}; scores.forEach(function (s) { byId[s._id] = s; });
      var rows = entries.filter(function (e) { return e.answer === 'in'; }).map(function (e) {
        var s = byId[e._id], t = C.playerTotals(e, loop, s ? s.h : null, opts);
        return { id: e._id, name: e.name, hcp: e.hcp, guest: !!e.guest, nine: t.nine, flightId: e.flightId, by: s ? s.by || {} : {}, fix: s ? s.fix || {} : {}, totals: t };
      });
      var started = rows.filter(function (r) { return r.totals.thru > 0; });
      var waiting = rows.filter(function (r) { return r.totals.thru === 0; });
      var ranked = C.rank(started.filter(function (r) { return !r.nine; }), ev.format);
      var nines = C.rank(started.filter(function (r) { return r.nine; }), ev.format).map(function (r) { r.pos = null; return r; });
      return { ranked: ranked, nines: nines, waiting: waiting, all: rows };
    },
    /** The round can conclude when every player has all holes in, or their flight pressed Finish round. */
    allComplete: function (board, flights) {
      var fin = {}; (flights || []).forEach(function (f) { if (f.finishedAt) fin[f._id] = true; });
      return board.all.length > 0 && board.all.every(function (r) { return r.totals.complete || fin[r.flightId]; });
    },
    finishFlight: function (gid, eid, fid, user) { return D.update(E(gid, eid) + '/flights/' + fid, { finishedAt: D.now(), finishedBy: user.uid }); },
    /** Prize ranking: guests excluded. */
    prizeRanking: function (board) {
      var pos = 0; return board.ranked.filter(function (r) { return !r.guest; }).map(function (r) { pos++; return Object.assign({}, r, { prizePos: pos }); });
    }
  };
  /** Season points (Robbie, Dec 2026): places 1-10 earn 15, 12, 10, 8, 6, 5, 4, 3, 2, 1; taking part 1;
   *  birdie 2, eagle 4, hole in one 15 (instead of eagle); closest to the pin 3. Guests are skipped, so members move up.
   *  9-hole rounds inside an 18-hole event count for birdies, eagles and pins only. */
  var PLACE_PTS = [15, 12, 10, 8, 6, 5, 4, 3, 2, 1];
  M.SEASON_RULE = { place: PLACE_PTS, part: 1, birdie: 2, eagle: 4, hio: 15, pin: 3 };
  function holeBonus(t, loop) {
    var out = { birdies: 0, eagles: 0, hios: 0, pts: 0 };
    t.perHole.forEach(function (ph, i) {
      if (!ph || !ph.gross || ph.picked) return;
      var d = loop.parPerHole[i] - ph.gross;
      if (ph.gross === 1) { out.hios++; out.pts += 15; } else if (d >= 2) { out.eagles++; out.pts += 4; } else if (d === 1) { out.birdies++; out.pts += 2; }
    });
    return out;
  }
  /** Season statistics over concluded events (guests excluded). Rows sorted by season points. */
  M.season = function (gid, course, events) {
    var done = events.filter(function (e) { return e.status === 'done'; });
    return Promise.all(done.map(function (ev) {
      return Promise.all([D.list(E(gid, ev._id) + '/entries'), D.list(E(gid, ev._id) + '/scores'), D.list(E(gid, ev._id) + '/pins'),
        ev.courseId ? loadCourse(ev.courseId) : Promise.resolve(course)])
        .then(function (r) { return { ev: ev, entries: r[0], scores: r[1], pins: r[2], course: r[3] }; });
    })).then(function (all) {
      var stats = {};
      function row(id, name) { return stats[id] || (stats[id] = { id: id, name: name, played: 0, pts: 0, net: 0, birdies: 0, eagles: 0, hios: 0, pins: 0, best: 99, wins: 0, seconds: 0,
        season: 0, parts: { place: 0, part: 0, holes: 0, pins: 0 }, hist: [] }); }
      all.forEach(function (x) {
        var lp = loopOf(x.course, x.ev), b = M.board(x.ev, lp, x.entries, x.scores, M.opts(x.ev, x.course, lp));
        var pinsBy = {}; x.pins.forEach(function (p) { pinsBy[p.entryId] = (pinsBy[p.entryId] || 0) + 1; });
        var guest = {}; x.entries.forEach(function (e) { if (e.guest) guest[e._id] = true; });
        function add(r, ranked) {
          var s = row(r.id, r.name), hb = holeBonus(r.totals, lp), pinN = pinsBy[r.id] || 0;
          var place = ranked && r.prizePos <= 10 ? PLACE_PTS[r.prizePos - 1] : 0, part = ranked ? 1 : 0, ev = place + part + hb.pts + pinN * 3;
          if (ranked) { s.played++; s.pts += r.totals.points; s.net += r.totals.netToPar; s.best = Math.min(s.best, r.prizePos); if (r.prizePos === 1) s.wins++; if (r.prizePos === 2) s.seconds++; }
          s.birdies += hb.birdies; s.eagles += hb.eagles; s.hios += hb.hios; s.pins += pinN;
          s.parts.place += place; s.parts.part += part; s.parts.holes += hb.pts; s.parts.pins += pinN * 3; s.season += ev;
          s.hist.push({ eid: x.ev._id, name: x.ev.name, date: x.ev.date || '', pts: r.totals.points, net: r.totals.netToPar, pos: ranked ? r.prizePos : null,
            birdies: hb.birdies + hb.eagles + hb.hios, pins: pinN, season: ev, nine: ranked ? null : r.nine });
        }
        M.prizeRanking(b).forEach(function (r) { add(r, true); });
        b.nines.forEach(function (r) { if (!r.guest) add(r, false); });
        // a pin won by a member who is in neither list (should not happen) still counts
        x.pins.forEach(function (p) { if (!guest[p.entryId] && !stats[p.entryId]) { var s = row(p.entryId, p.name); s.pins++; s.parts.pins += 3; s.season += 3; } });
      });
      var rows = Object.keys(stats).map(function (k) { var s = stats[k]; s.hist.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; }); return s; })
        .sort(function (a, b) { return b.season - a.season || b.played - a.played || (b.played ? b.pts / b.played : 0) - (a.played ? a.pts / a.played : 0) || a.name.localeCompare(b.name); });
      var pos = 0, prev = null;
      rows.forEach(function (r, i) { if (!prev || r.season !== prev.season) pos = i + 1; r.rank = pos; prev = r; });
      return { events: done.length, list: done, rows: rows };
    });
  };
  window.PMModel = M;
})();
