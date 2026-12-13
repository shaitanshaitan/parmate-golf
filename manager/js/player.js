/* Parmate Scramble Manager · player demo page (screens P0-P13)
 * Shows how the "Tournaments" module would work inside the Parmate player app.
 * This page lives in manager/play/ and never touches the live player app.
 */
(function () {
  'use strict';
  var D = window.PMDB, M = window.PMModel, C = window.PMCore, U = window.PMUI;
  var esc = U.esc, $ = function (s) { return document.querySelector(s); };
  var PKEY = 'pm_pending_scores';
  var S = { user: null, route: 'menu', groups: [], gid: null, group: null, me: null, members: [], events: [], ev: null, entries: [], flights: [],
    scores: [], pins: [], feed: [], myAvail: null, course: null, un: [], unE: [], boardFmt: null, sheet: null, season: null, pending: loadPending(), syncWarn: false };

  /* ───────── offline-safe score queue (same idea as Live 1vs1) ───────── */
  function loadPending() { try { return JSON.parse(localStorage.getItem(PKEY) || '[]'); } catch (e) { return []; } }
  function savePending() { try { localStorage.setItem(PKEY, JSON.stringify(S.pending)); } catch (e) {} }
  function queueScore(item) {
    S.pending = S.pending.filter(function (p) { return !(p.eid === item.eid && p.entryId === item.entryId && p.hole === item.hole); });
    S.pending.push(item); savePending(); flushOne(item);
  }
  function flushOne(item) {
    var t = setTimeout(function () { S.syncWarn = true; render(); }, 5000);
    M.setScore(item.gid, item.eid, item.entryId, item.fid, item.hole, item.v, item.uid).then(function () {
      clearTimeout(t);
      S.pending = S.pending.filter(function (p) { return p !== item && !(p.eid === item.eid && p.entryId === item.entryId && p.hole === item.hole && p.v === item.v); });
      savePending(); if (!S.pending.length && S.syncWarn) { S.syncWarn = false; U.toast('All scores synced'); } render();
    }).catch(function (e) { clearTimeout(t); S.syncWarn = true; render(); console.warn('score not synced', e); });
  }
  function flushAll() { S.pending.slice().forEach(flushOne); }
  window.addEventListener('online', flushAll);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) flushAll(); });
  /** Server scores with this phone's unsent scores laid on top. */
  function mergedScores() {
    var out = {}; S.scores.forEach(function (s) { out[s._id] = Object.assign({}, s.h || {}); });
    S.pending.forEach(function (p) { if (S.ev && p.eid === S.ev._id) { (out[p.entryId] = out[p.entryId] || {})[String(p.hole)] = p.v; } });
    return out;
  }
  function scoreList() { var m = mergedScores(); return Object.keys(m).map(function (k) { return { _id: k, h: m[k] }; }); }

  /* ───────── data ───────── */
  function clear(l) { l.forEach(function (u) { try { u(); } catch (e) {} }); l.length = 0; }
  function loadGroups() {
    return Promise.all([D.get('users/' + S.user.uid).catch(function () { return null; }), M.myAdminGroups(S.user.uid).catch(function () { return []; })]).then(function (r) {
      var ids = Object.keys((r[0] && r[0].groups) || {}); r[1].forEach(function (g) { if (ids.indexOf(g._id) < 0) ids.push(g._id); });
      return Promise.all(ids.map(function (gid) {
        return D.get(M.G(gid) + '/members/' + S.user.uid).catch(function () { return null; }).then(function (m) {
          if (!m) return null;
          return D.get(M.G(gid)).catch(function () { return null; }).then(function (g) { return { gid: gid, name: g ? g.name : 'Group', status: m.status, member: m }; });
        });
      }));
    }).then(function (l) { S.groups = l.filter(Boolean); render(); });
  }
  function openGroup(gid) {
    clear(S.un); clear(S.unE); S.gid = gid; S.ev = null; S.season = null; localStorage.setItem('pm_play_gid', gid);
    S.un.push(D.watchDoc(M.G(gid) + '/members/' + S.user.uid, function (m) {
      var was = S.me && S.me.status; S.me = m; render();
      if (m && m.status === 'approved' && was !== 'approved') watchApproved(gid);
    }));
  }
  function watchApproved(gid) {
    S.un.push(D.watchDoc(M.G(gid), function (g) { S.group = g; if (g) M.loadCourse(g.courseId).then(function (c) { S.course = c; render(); }); render(); }));
    S.un.push(D.watchCol(M.G(gid) + '/events', function (l) {
      S.events = l.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
      var cur = S.events.filter(function (e) { return e.status !== 'done'; })[0] || S.events[0] || null;
      if (cur && (!S.ev || S.ev._id !== cur._id)) watchEvent(gid, cur._id);
      S.ev = cur; render();
    }));
  }
  function watchEvent(gid, eid) {
    clear(S.unE); S.entries = []; S.flights = []; S.scores = []; S.pins = []; S.feed = []; S.myAvail = null;
    var b = M.E(gid, eid);
    S.unE.push(D.watchCol(b + '/entries', function (l) { S.entries = l; render(); }));
    S.unE.push(D.watchCol(b + '/flights', function (l) { S.flights = l.sort(function (x, y) { return x.no - y.no; }); render(); }));
    S.unE.push(D.watchCol(b + '/scores', function (l) { S.scores = l; render(); }));
    S.unE.push(D.watchCol(b + '/pins', function (l) { S.pins = l; render(); }));
    S.unE.push(D.watchCol(b + '/feed', function (l) { S.feed = l.sort(function (x, y) { return y.at - x.at; }); render(); }));
    S.unE.push(D.watchDoc(b + '/availability/' + S.user.uid, function (a) { S.myAvail = a; render(); }));
  }
  function loop() { return S.course && S.ev ? M.loopOf(S.course, S.ev.holes || 9) : null; }
  function myEntry() { return S.entries.filter(function (e) { return e._id === S.user.uid; })[0] || null; }
  function myFlight() { var e = myEntry(); return e && e.flightId ? S.flights.filter(function (f) { return f._id === e.flightId; })[0] || null : null; }
  function entryById(id) { return S.entries.filter(function (e) { return e._id === id; })[0]; }

  /* ───────── routing ───────── */
  function go(r) { if (location.hash !== '#' + r) location.hash = r; else { S.route = r; render(); } }
  window.addEventListener('hashchange', function () { S.route = location.hash.slice(1) || 'menu'; S.sheet = null; render(); });

  /* ───────── shell pieces ───────── */
  function head(title, sub, back, tabs) {
    return U.testbar() + '<header class="p-head' + (tabs ? ' green' : '') + '"><div class="p-bar">' +
      (back ? '<a class="p-icon" href="#' + back + '" aria-label="Back">‹</a>' : '<a class="p-icon" href="#menu" aria-label="Menu">☰</a>') +
      '<div style="flex:1;min-width:0"><h1>' + esc(title) + '</h1>' + (sub ? '<div class="sub">' + sub + '</div>' : '') + '</div>' +
      (S.gid && S.me && S.me.status === 'approved' ? '<a class="p-icon" href="#feed" aria-label="Notifications">🔔</a>' : '') + '</div>' +
      (tabs ? '<nav class="p-tabs" style="margin-top:12px">' + [['group', 'Events'], ['board', 'Leaderboard'], ['season', 'Season']].map(function (t) {
        return '<a href="#' + t[0] + '" class="' + (S.route === t[0] ? 'on' : '') + '">' + t[1] + '</a>'; }).join('') + '</nav>' : '') + '</header>';
  }
  function page(h, body) { return '<div class="p-shell">' + h + '<main class="p-main">' + body + '</main></div>' + (S.sheet ? sheetHtml() : ''); }

  /* P0 sign in + app menu */
  function vSignIn() {
    var local = D.mode === 'local';
    return page(head('Parmate', 'Player app · Tournaments demo', null), '<div class="p-card col"><h2>Sign in</h2>' + (local
      ? '<p class="muted small" style="margin:0">Demo mode in this browser. Use the same name as on the manager page to play as the organizer, or a new name to try joining.</p><div class="field"><label for="ln">Your name</label><input id="ln" value="Sanne P."></div><button class="btn big" id="lgo">Sign in</button>'
      : '<button class="btn sec" id="gGo">Continue with Google</button><div class="field"><label for="em">Email</label><input id="em" type="email" autocomplete="email"></div><div class="field"><label for="pw">Password</label><input id="pw" type="password"></div><button class="btn big" id="eGo">Sign in</button><button class="btn link" id="eNew">Create an account with this email</button>') + '</div>');
  }
  function vMenu() {
    var items = [['Team handicap', false], ['Live 1vs1', false], ['My courses', false], ['Tournaments', true], ['Settings', false]];
    return page(head('Parmate', 'Signed in as ' + esc(S.user.displayName || S.user.email), null),
      '<div class="p-card" style="padding:6px 0">' + items.map(function (i) {
        return i[1] ? '<a href="#t" class="row" style="padding:14px 18px;color:var(--ink);font-weight:600;justify-content:space-between">Tournaments <span class="pill gold">NEW</span></a>'
          : '<div class="row muted" style="padding:14px 18px;border-bottom:1px solid var(--line)">' + i[0] + ' <span class="small">(in the real app)</span></div>';
      }).join('') + '</div><p class="muted small" style="margin:0">This page shows only the new Tournaments part. In the real app it sits under the menu and loads when tapped, so the rest of the app stays the same.</p>' +
      '<button class="btn link" id="so">Sign out</button>');
  }

  /* P1 tournaments list + join, P2 pending */
  function vList() {
    var appr = S.groups.filter(function (g) { return g.status === 'approved'; }), pend = S.groups.filter(function (g) { return g.status === 'pending'; });
    if (appr.length === 1 && !pend.length && !sessionStorage.getItem('pm_list_seen')) { sessionStorage.setItem('pm_list_seen', '1'); openGroup(appr[0].gid); setTimeout(function () { go('group'); }); }
    return page(head('Tournaments', 'Your golf groups', 'menu'),
      appr.map(function (g) { return '<button class="p-card row" data-open="' + g.gid + '" style="border:none;text-align:left;cursor:pointer;width:100%">' + U.av(g.name, 42) + '<div style="flex:1"><b>' + esc(g.name) + '</b><div class="small muted">Member</div></div><span style="font-size:22px;color:var(--brand)">›</span></button>'; }).join('') +
      pend.map(function (g) { return '<button class="p-card row" data-open="' + g.gid + '" style="border:none;text-align:left;cursor:pointer;width:100%">' + U.av(g.name, 42) + '<div style="flex:1"><b>' + esc(g.name) + '</b><div class="small" style="color:#6b5500">Waiting for approval</div></div></button>'; }).join('') +
      '<div class="p-card col"><h2>Join a group</h2><p class="muted small" style="margin:0">Enter the 5-letter code your organizer shared.</p>' +
      '<div class="field"><label for="jc">Group code</label><input id="jc" maxlength="5" autocomplete="off" autocapitalize="characters" style="font:700 26px Inter,sans-serif;letter-spacing:.35em;text-transform:uppercase;text-align:center"></div>' +
      '<div class="row"><div class="field" style="flex:1"><label for="jn">Name</label><input id="jn" value="' + esc(S.user.displayName || '') + '"></div><div class="field"><label for="jh">HCP index</label><input id="jh" inputmode="decimal" style="width:90px"></div></div>' +
      '<div class="field"><label for="jg">Gender (for the right tee)</label><select id="jg"><option value="M">Man</option><option value="F">Woman</option></select></div>' +
      '<button class="btn big" id="jgo">Send request</button></div>');
  }
  function vPending() {
    var g = S.groups.filter(function (x) { return x.gid === S.gid; })[0] || {};
    if (S.me && S.me.status === 'declined') return page(head(g.name || 'Group', '', 't'), '<div class="p-card col"><h2>Request not accepted</h2><p class="muted" style="margin:0">The organizer did not approve this request. Contact them if you think this is a mistake.</p></div>');
    return page(head(g.name || 'Group', '', 't'), '<div class="p-card col" style="align-items:center;text-align:center;padding:30px 20px"><div style="font-size:40px">⏳</div><h2>Request sent</h2>' +
      '<p class="muted" style="margin:0">The organizer of ' + esc(g.name || 'the group') + ' gets your request. You will see the events here as soon as you are approved.</p></div>');
  }

  /* P3 group: current event */
  function vGroup() {
    if (!S.me) return page(head('Loading…', '', 't'), '');
    if (S.me.status !== 'approved') return vPending();
    var g = S.group || {}, ev = S.ev, body = '';
    if (!ev) body = '<div class="p-card"><p class="muted" style="margin:0">No event planned yet. You get a notification when the organizer plans one.</p></div>';
    else if (ev.status === 'poll') body = pollCard(ev);
    else if (ev.status === 'open') body = registerCard(ev);
    else if (ev.status === 'live') body = liveCard(ev);
    else body = doneCard(ev);
    if (g.about) body += '<div class="p-card small muted">' + esc(g.about) + '</div>';
    return page(head(g.name || 'Group', esc(g.courseName || ''), 't', true), body);
  }
  function evLine(ev) { return (ev.holes || 9) + ' holes · ' + (ev.format === 'net' ? 'Net strokeplay' : 'Stableford') + ((ev.ctpHoles || []).length ? ' · closest to the pin ' + ev.ctpHoles.join(', ') : ''); }
  function pollCard(ev) {
    var mine = (S.myAvail && S.myAvail.dates) || [];
    return '<div class="p-card col"><span class="pill gold" style="align-self:flex-start">DATE POLL</span><h2>' + esc(ev.name) + '</h2><div class="small muted">' + evLine(ev) + '</div>' +
      '<p style="margin:0">Which dates can you play? Tap all that work.</p>' +
      (ev.pollDates || []).map(function (d) { var on = mine.indexOf(d) >= 0; return '<button class="datebtn' + (on ? ' on' : '') + '" data-date="' + d + '"><span>' + U.fmtDate(d) + '</span><b>' + (on ? '✓ I can' : '') + '</b></button>'; }).join('') +
      '<div class="small muted">' + (S.myAvail ? 'Saved. You can change this until the organizer fixes the date.' : 'Not answered yet.') + '</div></div>';
  }
  function registerCard(ev) {
    var e = myEntry(), ans = e ? e.answer : null, drawn = S.flights.length > 0;
    return '<div class="p-card col"><span class="pill" style="align-self:flex-start">REGISTRATION OPEN</span><h2>' + esc(ev.name) + '</h2>' +
      '<div><b>' + U.fmtDate(ev.date) + '</b> · ' + (ev.startType === 'shotgun' ? 'shotgun ' : 'first tee ') + esc(ev.firstTee) + '</div><div class="small muted">' + evLine(ev) + (ev.closesAt ? ' · closes ' + esc(ev.closesAt) : '') + '</div>' +
      (drawn && ans === 'in' ? '<div class="ok">You are in. The flights are being made, so changes now go through the organizer.</div>' :
        '<div class="row" style="flex-wrap:nowrap"><button class="btn big" id="in" style="' + (ans === 'in' ? '' : 'background:#fff;color:var(--brand);border:1px solid var(--line2)') + '">' + (ans === 'in' ? '✓ ' : '') + 'I\'m in</button>' +
        '<button class="btn big" id="out" style="' + (ans === 'out' ? 'background:var(--ink2)' : 'background:#fff;color:var(--ink);border:1px solid var(--line2)') + '">' + (ans === 'out' ? '✓ ' : '') + 'I\'m not in</button></div>' +
        '<div class="small muted">' + (ans ? 'You can change this until the flights are made.' : 'No answer counts as not in.') + '</div>') + '</div>';
  }
  function flightCard(f, withActions) {
    var me = S.user.uid, scorer = f.scorerUid;
    return '<div class="p-card col"><div class="row" style="justify-content:space-between"><h2>Your flight</h2><span class="pill dark">' + esc(f.time) + ' · hole ' + f.startHole + '</span></div>' +
      f.entryIds.map(function (id) { var e = entryById(id) || { name: id };
        var tee = loop() ? C.teeFor(loop(), e.gender, e.tee) : null, ph = tee ? C.playingHandicap(e.hcp, tee, loop().holes) : '';
        return '<div class="row" style="flex-wrap:nowrap">' + U.av(e.name) + '<div style="flex:1"><b style="font-weight:500">' + esc(e.name) + (id === me ? ' (you)' : '') + '</b><div class="small muted">HCP ' + e.hcp + ' · ' + esc(e.tee) + ' tee · plays ' + ph + '</div></div>' +
          (e.uid && e.uid === scorer ? '<span class="pill">scorer</span>' : '') + '</div>'; }).join('') +
      (withActions ? (!scorer ? '<button class="btn big" id="claim">I\'ll keep score</button><div class="small muted">One player scores for the whole flight. Anyone in the flight can take over later.</div>'
        : scorer === me ? '<a class="btn big" href="#card">Open scorecard</a>'
          : '<a class="btn big" href="#card">View scorecard</a><div class="small muted">' + esc(f.scorerName) + ' keeps score.</div>') : '') + '</div>';
  }
  function liveCard(ev) {
    var f = myFlight(), e = myEntry();
    if (!e || e.answer !== 'in' || !f) return '<div class="p-card col"><span class="pill">LIVE</span><h2>' + esc(ev.name) + '</h2><p class="muted" style="margin:0">You are not playing this round. Follow it on the leaderboard.</p><a class="btn" href="#board">Leaderboard</a></div>';
    var t = C.playerTotals(e, loop(), mergedScores()[e._id]);
    return '<div class="p-card col" style="background:var(--deep);color:#fff;border:none"><span class="pill gold" style="align-self:flex-start">LIVE</span><h2 style="color:#fff">' + esc(ev.name) + '</h2>' +
      '<div class="small">Thru ' + t.thru + ' · ' + (ev.format === 'net' ? 'net ' + C.fmtToPar(t.netToPar) : t.points + ' points') + '</div></div>' + flightCard(f, true);
  }
  function doneCard(ev) {
    var lp = loop(); if (!lp) return '';
    var pr = M.prizeRanking(M.board(ev, lp, S.entries, S.scores)), mine = pr.filter(function (r) { return r.id === S.user.uid; })[0];
    var top = pr.slice(0, 3), h = [64, 90, 48], order = [1, 0, 2];
    return '<div class="p-card col"><span class="pill dark" style="align-self:flex-start">RESULTS</span><h2>' + esc(ev.name) + '</h2>' +
      '<div class="podium" style="margin-top:8px">' + order.map(function (i) { var r = top[i]; if (!r) return '<div></div>';
        return '<div>' + U.av(r.name, 40) + '<b class="small" style="margin:4px 0">' + esc(r.name) + '</b><span class="small muted">' + (ev.format === 'net' ? C.fmtToPar(r.totals.netToPar) : r.totals.points + ' pts') + '</span>' +
          '<span class="blk" style="height:' + h[i] + 'px;background:' + (i === 0 ? 'var(--gold)' : 'var(--wash2)') + ';display:flex;align-items:center;justify-content:center;font-weight:700">' + (i + 1) + '</span></div>'; }).join('') + '</div>' +
      (mine ? '<div class="ok">You finished ' + U.ordinal(mine.prizePos) + ' with ' + (ev.format === 'net' ? 'net ' + C.fmtToPar(mine.totals.netToPar) : mine.totals.points + ' points') + '.</div>' : '') +
      '<a class="btn sec" href="#board">Full results</a></div>';
  }

  /* P7 scorecard, keypad, pin entry, take over, flight done */
  function vCard() {
    var ev = S.ev, f = myFlight(), lp = loop();
    if (!ev || ev.status !== 'live' || !f || !lp) return page(head('Scorecard', '', 'group'), '<div class="p-card muted">' + (ev && ev.status === 'done' ? 'The round is concluded. See the results.' : 'No live round for you right now.') + '</div>');
    var me = S.user.uid, canEdit = f.scorerUid === me, ms = mergedScores();
    var players = f.entryIds.map(function (id) { var e = entryById(id) || { _id: id, name: id, hcp: 0, gender: 'M', tee: 'Medal' }; return { e: e, t: C.playerTotals(e, lp, ms[id]) }; });
    var done = players.every(function (p) { return p.t.complete; });
    var cur = 0; for (var h = 1; h <= lp.holes; h++) { if (players.some(function (p) { return ms[p.e._id] == null || ms[p.e._id][String(h)] == null; })) { cur = h; break; } }
    if (S.openFirst && canEdit && cur) { S.openFirst = false; S.sheet = { kind: 'score', entryId: players.filter(function (p) { return !ms[p.e._id] || ms[p.e._id][String(cur)] == null; })[0].e._id, hole: cur }; }
    var head1 = '<tr><th scope="col" style="width:13%">Hole</th><th scope="col" style="width:10%">Par</th>' + players.map(function (p) { return '<th scope="col">' + esc(U.initials(p.e.name)) + '<div class="small" style="font-weight:400">' + p.t.ph + '</div></th>'; }).join('') + '</tr>';
    var rows = '';
    for (var k = 1; k <= lp.holes; k++) {
      var ctp = (ev.ctpHoles || []).indexOf(k) >= 0;
      rows += '<tr class="' + (k === cur ? 'cur' : '') + '"><th scope="row"><span' + (ctp ? ' class="ctp" style="border-radius:6px;padding:2px 6px" title="Closest to the pin"' : '') + '>' + k + '</span><div class="small muted" style="font-weight:400">SI ' + lp.indexPerHole[k - 1] + '</div></th><td>' + lp.parPerHole[k - 1] + '</td>' +
        players.map(function (p) { var g = ms[p.e._id] ? ms[p.e._id][String(k)] : null, ph = p.t.perHole[k - 1];
          var label = g == null ? (canEdit ? '+' : '') : g === 0 ? '–' : (g <= lp.parPerHole[k - 1] - 1 ? '<span class="birdie">' + g + '</span>' : g);
          var dots = ph && ph.strokes ? '<span style="position:absolute;top:3px;right:5px;font-size:9px;color:var(--muted)">' + '•'.repeat(ph.strokes) + '</span>' : (C.strokesPerHole(p.t.ph || 0, lp.indexPerHole)[k - 1] ? '<span style="position:absolute;top:3px;right:5px;font-size:9px;color:var(--muted)">' + '•'.repeat(C.strokesPerHole(p.t.ph || 0, lp.indexPerHole)[k - 1]) + '</span>' : '');
          return '<td style="position:relative">' + (canEdit ? '<button class="cell' + (g == null ? ' empty' : '') + '" data-cell="' + p.e._id + ':' + k + '" aria-label="Hole ' + k + ' ' + esc(p.e.name) + '">' + label + '</button>' : '<span>' + label + '</span>') + dots +
            (ph && ev.format !== 'net' ? '<div style="font-size:10px;color:var(--muted);line-height:1">' + ph.points + ' pt</div>' : '') + '</td>'; }).join('') + '</tr>';
    }
    var foot = '<tr><th scope="row">Tot</th><td>' + lp.par + '</td>' + players.map(function (p) { return '<td>' + (ev.format === 'net' ? C.fmtToPar(p.t.netToPar) : p.t.points) + '<div class="small muted" style="font-weight:400">' + (p.t.gross || '') + '</div></td>'; }).join('') + '</tr>';
    var banner = S.syncWarn && S.pending.length ? '<div class="note" role="status">' + S.pending.length + ' score' + (S.pending.length === 1 ? '' : 's') + ' not synced yet. They are kept on this phone and sent when you have signal.</div>' : '';
    var top = canEdit ? '' : !f.scorerUid ? '<div class="p-card col"><b>No scorer yet</b><button class="btn big" id="claim">I\'ll keep score</button></div>'
      : '<div class="p-card row" style="flex-wrap:nowrap"><div style="flex:1"><b style="font-weight:500">' + esc(f.scorerName) + ' keeps score</b><div class="small muted">Battery empty or need to fix a score? Take over.</div></div><button class="btn sec" id="takeover">Take over</button></div>';
    var fin = done ? '<div class="p-card col" style="background:var(--deep);color:#fff;border:none;text-align:center"><div style="font-size:34px">🏁</div><h2 style="color:#fff">Flight finished</h2>' +
      players.map(function (p) { return '<div>' + esc(p.e.name) + ': ' + (ev.format === 'net' ? 'net ' + C.fmtToPar(p.t.netToPar) : p.t.points + ' points') + '</div>'; }).join('') +
      '<div class="small" style="opacity:.85">You can still correct scores until the last flight is in. The round then closes by itself.</div><a class="btn gold" href="#board">See leaderboard</a></div>' : '';
    return page(head('Scorecard', 'Flight ' + f.no + ' · ' + esc(f.time) + ' · ' + (ev.format === 'net' ? 'Net strokeplay' : 'Stableford'), 'group'),
      banner + top + fin + '<div class="p-card" style="padding:8px 4px"><table class="sc"><thead>' + head1 + '</thead><tbody>' + rows + '</tbody><tfoot>' + foot + '</tfoot></table></div>' +
      '<div class="small muted">• = handicap stroke on that hole. Gold hole = closest to the pin.</div>');
  }
  function sheetHtml() {
    var sh = S.sheet, lp = loop(), ev = S.ev; if (!lp || !ev) return '';
    var e = entryById(sh.entryId) || { name: '' };
    if (sh.kind === 'pin') {
      var cur = S.pins.filter(function (p) { return String(p._id) === String(sh.hole); })[0];
      var f = myFlight();
      return '<div class="sheet-bg" id="sbg"><div class="sheet col" role="dialog" aria-label="Closest to the pin"><h2>Closest to the pin · hole ' + sh.hole + '</h2>' +
        '<div class="small muted">' + (cur ? 'Current leader: ' + esc(cur.name) + ', ' + cur.metres + ' m' : 'No one on the green yet.') + '</div>' +
        '<div class="field"><label for="pinWho">Who is closest in your flight?</label><select id="pinWho"><option value="">Nobody on the green</option>' +
        f.entryIds.map(function (id) { var x = entryById(id); return x && !x.guest ? '<option value="' + id + '">' + esc(x.name) + '</option>' : ''; }).join('') + '</select></div>' +
        '<div class="field"><label for="pinM">Distance in metres</label><input id="pinM" inputmode="decimal" placeholder="e.g. 2.4"></div>' +
        '<div class="row" style="flex-wrap:nowrap"><button class="btn sec big" id="pinSkip">Skip</button><button class="btn big" id="pinGo">Save</button></div></div></div>';
    }
    var par = lp.parPerHole[sh.hole - 1], ms = mergedScores(), val = ms[sh.entryId] ? ms[sh.entryId][String(sh.hole)] : null;
    var keys = []; for (var i = 1; i <= 10; i++) keys.push(i);
    return '<div class="sheet-bg" id="sbg"><div class="sheet col" role="dialog" aria-label="Enter score"><div class="row" style="justify-content:space-between"><h2>' + esc(e.name) + '</h2><span class="muted">Hole ' + sh.hole + ' · par ' + par + '</span></div>' +
      '<div class="keypad">' + keys.map(function (n) { return '<button data-k="' + n + '" class="' + (n === val ? 'on' : '') + '" style="' + (n === par ? 'border-color:var(--brand);font-weight:700' : '') + '">' + n + '</button>'; }).join('') + '</div>' +
      '<div class="row" style="flex-wrap:nowrap">' + (ev.format !== 'net' ? '<button class="btn sec big" data-k="0">Pick up</button>' : '') + '<button class="btn sec big" id="kClose">Close</button></div></div></div>';
  }
  function nextCell(entryId, hole) {
    var f = myFlight(), ids = f.entryIds, i = ids.indexOf(entryId);
    if (i < ids.length - 1) return { kind: 'score', entryId: ids[i + 1], hole: hole };
    if ((S.ev.ctpHoles || []).indexOf(hole) >= 0) return { kind: 'pin', hole: hole };
    var ms = mergedScores(); if (hole < loop().holes && ids.some(function (id) { return !ms[id] || ms[id][String(hole + 1)] == null; })) return { kind: 'score', entryId: ids[0], hole: hole + 1 };
    return null;
  }
  function enter(entryId, hole, v) {
    var f = myFlight(), lp = loop(), before = (mergedScores()[entryId] || {})[String(hole)];
    queueScore({ gid: S.gid, eid: S.ev._id, entryId: entryId, fid: f._id, hole: hole, v: v, uid: S.user.uid });
    var par = lp.parPerHole[hole - 1], e = entryById(entryId);
    if (v > 0 && v <= par - 1 && !(before > 0 && before <= par - 1)) M.feed(S.gid, S.ev._id, 'birdie', e.name + (v <= par - 2 ? ' made an eagle' : ' birdied') + ' hole ' + hole).catch(function () {});
    S.sheet = nextCell(entryId, hole); render(); maybeConclude();
  }
  function maybeConclude() {
    var lp = loop(); if (!lp || !S.ev || S.ev.status !== 'live') return;
    if (M.allComplete(M.board(S.ev, lp, S.entries, scoreList()))) M.conclude(S.gid, S.ev._id).catch(function () {});
  }

  /* P10 leaderboard */
  function vBoard() {
    var ev = S.ev, lp = loop();
    if (!S.me || S.me.status !== 'approved') return page(head('Leaderboard', '', 't'), '<div class="p-card muted">Open your group first.</div>');
    if (!ev || ev.status === 'poll' || ev.status === 'open' || !lp) return page(head(S.group ? S.group.name : '', '', 't', true), '<div class="p-card muted">The leaderboard appears when the round starts.</div>');
    var fmt = S.boardFmt || ev.format, b = M.board(ev, lp, S.entries, scoreList());
    var ranked = fmt === 'gross' ? b.ranked.slice().sort(function (x, y) { return (x.totals.gross - x.totals.parThru) - (y.totals.gross - y.totals.parThru) || x.hcp - y.hcp; }).map(function (r, i) { return Object.assign({}, r, { pos: i + 1 }); }) : C.rank(b.ranked, fmt);
    var me = S.user.uid;
    var list = ranked.map(function (r) {
      var val = fmt === 'stableford' ? r.totals.points + '<span class="small muted"> pts</span>' : fmt === 'net' ? C.fmtToPar(r.totals.netToPar) : C.fmtToPar(r.totals.gross - r.totals.parThru);
      return '<div class="lb-row' + (r.id === me ? ' me' : '') + '"><b style="width:26px;color:' + (r.pos <= 3 ? 'var(--brand)' : 'var(--ink)') + '">' + r.pos + '</b>' + U.av(r.name, 32) +
        '<div style="flex:1;min-width:0"><div style="font-weight:500">' + esc(r.name) + (r.guest ? ' <span class="small muted">guest</span>' : '') + '</div><div class="small muted">HCP ' + r.hcp + ' · ' + (r.totals.complete ? 'finished' : 'thru ' + r.totals.thru) + '</div></div><b style="font-size:18px">' + val + '</b></div>';
    }).join('') + b.waiting.map(function (r) { return '<div class="lb-row"><b style="width:26px" class="muted">-</b>' + U.av(r.name, 32) + '<div style="flex:1"><div style="font-weight:500">' + esc(r.name) + '</div><div class="small muted">not started</div></div></div>'; }).join('');
    var pins = (ev.ctpHoles || []).map(function (h) { var p = S.pins.filter(function (x) { return String(x._id) === String(h); })[0]; return '<div class="row" style="justify-content:space-between"><span>📍 Hole ' + h + '</span><b>' + (p ? esc(p.name) + ' · ' + p.metres + ' m' : '<span class="muted" style="font-weight:400">open</span>') + '</b></div>'; }).join('');
    return page(head(S.group ? S.group.name : '', esc(ev.name) + (ev.status === 'done' ? ' · final' : ' · live'), 't', true),
      '<div class="chips">' + [['stableford', 'Stableford'], ['net', 'Net'], ['gross', 'Gross']].map(function (x) { return '<button class="chip' + (fmt === x[0] ? ' on' : '') + '" data-bf="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div>' +
      '<div class="p-card" style="padding:4px 0">' + list + '</div>' + (pins ? '<div class="p-card col"><h3>Closest to the pin</h3>' + pins + '</div>' : '') +
      (ev.status === 'done' ? '<div class="small muted">Guests are shown but do not win prizes.</div>' : ''));
  }

  /* P11 notifications */
  function vFeed() {
    var ev = S.ev, notes = [];
    if (ev) {
      notes = S.feed.map(function (f) { return { at: f.at, text: f.text, type: f.type }; });
      notes.push({ at: ev.createdAt, text: 'New event: ' + ev.name + '. Mark the dates you can play.', type: 'info' });
      if (ev.status === 'done') notes.push({ at: ev.concludedAt, text: 'Results are in for ' + ev.name + '.', type: 'lead' });
    }
    if (S.me && S.me.decidedAt) notes.push({ at: S.me.decidedAt, text: 'You were approved for ' + (S.group ? S.group.name : 'the group') + '.', type: 'info' });
    notes.sort(function (a, b) { return (b.at || 0) - (a.at || 0); });
    var col = { birdie: 'var(--gold)', pin: 'var(--brand)', lead: 'var(--ink2)', info: 'var(--muted)' };
    return page(head('Notifications', esc(S.group ? S.group.name : ''), 'group'), '<div class="p-card" style="padding:4px 0">' +
      (notes.length ? notes.map(function (n) { return '<div class="feed-item"><span class="dot" style="background:' + (col[n.type] || col.info) + '"></span><div style="flex:1">' + esc(n.text) + '</div><span class="small muted">' + (n.at ? U.ago(n.at) : '') + '</span></div>'; }).join('') : '<p class="muted" style="padding:14px">Nothing yet.</p>') +
      '</div><div class="small muted">In the real app these also arrive as push notifications: new event, date fixed, registration closes tomorrow, flights published, results in.</div>');
  }

  /* P13 season */
  function vSeason() {
    if (!S.me || S.me.status !== 'approved' || !S.course) return page(head('Season', '', 't'), '<div class="p-card muted">Loading…</div>');
    if (!S.season) { S.season = { loading: true }; M.season(S.gid, S.course, S.events).then(function (r) { S.season = r; render(); }).catch(U.fail); }
    var r = S.season;
    if (r.loading) return page(head(S.group.name, 'Season ' + new Date().getFullYear(), 't', true), '<div class="p-card muted">Loading…</div>');
    var mine = r.rows.filter(function (x) { return x.id === S.user.uid; })[0];
    return page(head(S.group.name, 'Season ' + new Date().getFullYear() + ' · ' + r.events + ' event' + (r.events === 1 ? '' : 's'), 't', true),
      (mine ? '<div class="grid" style="grid-template-columns:repeat(3,1fr);gap:8px"><div class="stat"><span class="small muted">Avg pts</span><b>' + C.round1(mine.pts / mine.played) + '</b></div><div class="stat"><span class="small muted">Birdies</span><b>' + mine.birdies + '</b></div><div class="stat"><span class="small muted">Pin wins</span><b>' + mine.pins + '</b></div></div>' : '') +
      '<div class="p-card" style="padding:4px 0">' + (r.rows.length ? r.rows.map(function (s, i) {
        return '<div class="lb-row' + (s.id === S.user.uid ? ' me' : '') + '"><b style="width:26px">' + (i + 1) + '</b><div style="flex:1"><div style="font-weight:500">' + esc(s.name) + '</div><div class="small muted">' + s.played + ' played · best ' + U.ordinal(s.best) + '</div></div><b>' + C.round1(s.pts / s.played) + '</b></div>';
      }).join('') : '<p class="muted" style="padding:14px">No concluded events yet.</p>') + '</div>');
  }

  /* ───────── events ───────── */
  function bind() {
    var q = function (s) { return $(s); }, all = function (s) { return document.querySelectorAll(s); };
    if (q('#lgo')) q('#lgo').onclick = function () { D.auth.signInName(q('#ln').value.trim() || 'Player'); };
    if (q('#gGo')) q('#gGo').onclick = function () { D.auth.signInGoogle().catch(U.fail); };
    if (q('#eGo')) q('#eGo').onclick = function () { D.auth.signInEmail(q('#em').value.trim(), q('#pw').value).catch(U.fail); };
    if (q('#eNew')) q('#eNew').onclick = function () { D.auth.signUpEmail(q('#em').value.trim(), q('#pw').value, q('#em').value.split('@')[0]).catch(U.fail); };
    if (q('#so')) q('#so').onclick = function () { D.auth.signOut(); };
    all('[data-open]').forEach(function (b) { b.onclick = function () { openGroup(b.dataset.open); go('group'); }; });
    if (q('#jgo')) q('#jgo').onclick = function () {
      var code = q('#jc').value.trim().toUpperCase(), h = parseFloat(q('#jh').value.replace(',', '.'));
      if (code.length !== 5) return U.toast('The code has 5 letters', true); if (isNaN(h)) return U.toast('Fill in your handicap index', true);
      this.disabled = true;
      M.requestJoin(S.user, code, { name: q('#jn').value.trim(), hcp: h, gender: q('#jg').value })
        .then(function (gc) { return loadGroups().then(function () { openGroup(gc.groupId); go('group'); }); })
        .catch(function (e) { q('#jgo').disabled = false; U.toast(/not found|permission/i.test(e.message) ? 'Code not found. Check the letters with your organizer.' : e.message, true); });
    };
    all('[data-date]').forEach(function (b) { b.onclick = function () {
      var mine = ((S.myAvail && S.myAvail.dates) || []).slice(), d = b.dataset.date, i = mine.indexOf(d); if (i >= 0) mine.splice(i, 1); else mine.push(d);
      M.setAvailability(S.gid, S.ev._id, S.user.uid, S.me.name, mine.sort()).catch(U.fail);
    }; });
    if (q('#in')) q('#in').onclick = function () { M.answer(S.gid, S.ev._id, Object.assign({ _id: S.user.uid }, S.me), 'in').then(function () { U.toast('You are in'); }).catch(U.fail); };
    if (q('#out')) q('#out').onclick = function () { M.answer(S.gid, S.ev._id, Object.assign({ _id: S.user.uid }, S.me), 'out').catch(U.fail); };
    if (q('#claim')) q('#claim').onclick = function () { var f = myFlight(); M.claimScorer(S.gid, S.ev._id, f._id, { uid: S.user.uid, displayName: S.me.name }).then(function () { S.openFirst = true; if (S.route === 'card') render(); else go('card'); }).catch(U.fail); };
    if (q('#takeover')) q('#takeover').onclick = function () { var f = myFlight(); if (confirm('Take over scoring from ' + f.scorerName + '?')) M.claimScorer(S.gid, S.ev._id, f._id, { uid: S.user.uid, displayName: S.me.name }).then(function () { U.toast('You keep score now'); }).catch(U.fail); };
    all('[data-cell]').forEach(function (b) { b.onclick = function () { var p = b.dataset.cell.split(':'); S.sheet = { kind: 'score', entryId: p[0], hole: +p[1] }; render(); }; });
    all('[data-k]').forEach(function (b) { b.onclick = function () { enter(S.sheet.entryId, S.sheet.hole, +b.dataset.k); }; });
    if (q('#kClose')) q('#kClose').onclick = function () { S.sheet = null; render(); };
    if (q('#sbg')) q('#sbg').onclick = function (e) { if (e.target.id === 'sbg') { S.sheet = null; render(); } };
    function afterPin(hole) { var ms = mergedScores(), f = myFlight(); S.sheet = hole < loop().holes && f.entryIds.some(function (id) { return !ms[id] || ms[id][String(hole + 1)] == null; }) ? { kind: 'score', entryId: f.entryIds[0], hole: hole + 1 } : null; render(); }
    if (q('#pinSkip')) q('#pinSkip').onclick = function () { afterPin(S.sheet.hole); };
    if (q('#pinGo')) q('#pinGo').onclick = function () {
      var who = q('#pinWho').value, m = parseFloat(q('#pinM').value.replace(',', '.')), hole = S.sheet.hole;
      if (!who) return afterPin(hole); if (isNaN(m) || m <= 0) return U.toast('Fill in the distance', true);
      var e = entryById(who);
      M.setPin(S.gid, S.ev._id, hole, { entryId: who, name: e.name, metres: Math.round(m * 10) / 10, flightId: myFlight()._id })
        .then(function (r) { U.toast(r.lead ? e.name + ' leads hole ' + hole : 'Not closer than ' + r.kept.name + ' (' + r.kept.metres + ' m)'); afterPin(hole); }).catch(U.fail);
    };
    all('[data-bf]').forEach(function (b) { b.onclick = function () { S.boardFmt = b.dataset.bf; render(); }; });
  }

  var queued = false;
  function render() {
    if (queued) return; queued = true;
    requestAnimationFrame(function () {
      queued = false; var app = $('#app'), keep = {};
      ['jc', 'jn', 'jh', 'jg', 'pinM', 'pinWho', 'ln'].forEach(function (id) { var el = document.getElementById(id); if (el) keep[id] = el.value; });
      var focus = document.activeElement && document.activeElement.id;
      if (!S.user) app.innerHTML = vSignIn();
      else if (S.route === 'menu') app.innerHTML = vMenu();
      else if (S.route === 't' || (!S.gid && S.route !== 'menu')) app.innerHTML = vList();
      else app.innerHTML = ({ group: vGroup, card: vCard, board: vBoard, feed: vFeed, season: vSeason }[S.route] || vGroup)();
      Object.keys(keep).forEach(function (id) { var el = document.getElementById(id); if (el) el.value = keep[id]; });
      if (focus && document.getElementById(focus)) document.getElementById(focus).focus();
      bind();
    });
  }

  S.route = location.hash.slice(1) || 'menu';
  D.auth.onChange(function (u) {
    S.user = u; clear(S.un); clear(S.unE); S.gid = null; S.me = null;
    if (!u) { render(); return; }
    loadGroups().then(function () {
      var want = localStorage.getItem('pm_play_gid');
      if (want && S.groups.some(function (g) { return g.gid === want; })) openGroup(want);
      flushAll();
    });
    render();
  });
  window.PMPlayerState = S; // for tests
})();
