/* Parmate Scramble Manager · admin manager (screens A0-A8) */
(function () {
  'use strict';
  var D = window.PMDB, M = window.PMModel, C = window.PMCore, U = window.PMUI, SEED = window.PMSeed;
  var esc = U.esc, $ = function (s) { return document.querySelector(s); };
  var S = { user: null, groups: [], gid: null, group: null, members: [], events: [], ev: null, entries: [], avail: [], flights: [],
    scores: [], pins: [], feed: [], course: null, loop: null, fmt: null, unsubG: [], unsubE: [], route: 'home', draft: null };

  /* ───────── data wiring ───────── */
  function clear(list) { list.forEach(function (u) { try { u(); } catch (e) {} }); list.length = 0; }
  function loadGroups() {
    return M.myAdminGroups(S.user.uid).then(function (gs) {
      S.groups = gs;
      if (!gs.length) { S.gid = null; go('create'); return; }
      var want = localStorage.getItem('pm_gid');
      openGroup(gs.some(function (g) { return g._id === want; }) ? want : gs[0]._id);
    }).catch(U.fail);
  }
  function openGroup(gid) {
    clear(S.unsubG); clear(S.unsubE); S.gid = gid; S.ev = null; localStorage.setItem('pm_gid', gid);
    S.unsubG.push(D.watchDoc(M.G(gid), function (g) { S.group = g; if (g) M.loadCourse(g.courseId).then(function (c) { S.course = c; render(); }); render(); }));
    S.unsubG.push(D.watchCol(M.G(gid) + '/members', function (l) { S.members = l.sort(byName); render(); }));
    S.unsubG.push(D.watchCol(M.G(gid) + '/events', function (l) {
      S.events = l.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
      var cur = S.events.filter(function (e) { return e.status !== 'done'; })[0] || S.events[0] || null;
      if (!cur) { S.ev = null; clear(S.unsubE); render(); return; }
      if (!S.ev || S.ev._id !== cur._id) watchEvent(cur._id);
      S.ev = cur; render();
    }));
    if (S.route === 'create' || S.route === 'signin') go('home'); else render();
  }
  function watchEvent(eid) {
    clear(S.unsubE); S.entries = []; S.avail = []; S.flights = []; S.scores = []; S.pins = []; S.feed = [];
    var base = M.E(S.gid, eid);
    S.unsubE.push(D.watchCol(base + '/entries', function (l) { S.entries = l.sort(byName); render(); }));
    S.unsubE.push(D.watchCol(base + '/availability', function (l) { S.avail = l; render(); }));
    S.unsubE.push(D.watchCol(base + '/flights', function (l) { S.flights = l.sort(function (a, b) { return a.no - b.no; }); render(); }));
    S.unsubE.push(D.watchCol(base + '/scores', function (l) { S.scores = l; render(); autoConclude(); }));
    S.unsubE.push(D.watchCol(base + '/pins', function (l) { S.pins = l; render(); }));
    S.unsubE.push(D.watchCol(base + '/feed', function (l) { S.feed = l.sort(function (a, b) { return b.at - a.at; }); render(); }));
  }
  function byName(a, b) { return String(a.name).localeCompare(String(b.name)); }
  function loop() { return S.course && S.ev ? M.loopOf(S.course, S.ev.holes || 9) : null; }
  function autoConclude() {
    if (!S.ev || S.ev.status !== 'live' || !loop()) return;
    var b = M.board(S.ev, loop(), S.entries, S.scores);
    if (M.allComplete(b)) M.conclude(S.gid, S.ev._id).then(function () { U.toast('Round concluded: every flight is in'); }).catch(U.fail);
  }

  /* ───────── routing ───────── */
  function go(r) { if (location.hash !== '#' + r) location.hash = r; else { S.route = r; render(); } }
  window.addEventListener('hashchange', function () { S.route = location.hash.slice(1) || 'home'; render(); });

  var NAV = [['home', 'Group home'], ['event', 'Event: dates and setup'], ['players', 'Players and handicaps'], ['flights', 'Flights'],
    ['live', 'Live round'], ['results', 'Results'], ['season', 'Season statistics'], ['settings', 'Group settings']];

  function shell(inner) {
    var g = S.group;
    return U.testbar() + '<header class="m-top"><div class="m-brand"><b>Parmate</b><span class="m-badge">Manager</span></div>' +
      '<div class="row" style="gap:14px;font-size:14px">' +
      (S.groups.length > 1 ? '<select id="grpSel" aria-label="Group">' + S.groups.map(function (x) { return '<option value="' + x._id + '"' + (x._id === S.gid ? ' selected' : '') + '>' + esc(x.name) + '</option>'; }).join('') + '</select>'
        : (g ? '<span style="border:1px solid rgba(255,255,255,.35);border-radius:8px;padding:6px 12px">' + esc(g.name) + '</span>' : '')) +
      '<a href="../play/' + location.search + '" style="color:#fff">Player page</a>' +
      '<button class="btn sec" id="signOut" style="min-height:34px;padding:6px 12px">Sign out</button></div></header>' +
      '<div class="m-wrap"><nav class="m-nav" aria-label="Manager">' +
      NAV.map(function (n) { return '<a href="#' + n[0] + '" class="' + (S.route === n[0] ? 'on' : '') + '">' + n[1] + '</a>'; }).join('') +
      '</nav><main class="m-main">' + inner + '</main></div>';
  }

  /* ───────── A0 sign in, A0b create ───────── */
  function vSignIn() {
    var local = D.mode === 'local';
    return U.testbar() + '<div style="min-height:100vh;background:var(--deep);display:flex;flex-wrap:wrap">' +
      '<div style="flex:1 1 420px;padding:56px 40px;color:#fff;display:flex;flex-direction:column;justify-content:center;gap:16px">' +
      '<div class="m-brand"><b style="font-size:32px">Parmate</b><span class="m-badge">Manager</span></div>' +
      '<h1 style="color:#fff;font-size:36px;max-width:520px">Run your group\'s tournaments in one place.</h1>' +
      '<p style="opacity:.9;max-width:480px;margin:0">Dates, registration, handicaps, flights and live scores. Your players use the Parmate app.</p></div>' +
      '<div style="flex:1 1 380px;padding:32px;display:flex;align-items:center;justify-content:center"><div class="card col" style="width:100%;max-width:420px">' +
      '<h2>Sign in</h2>' + (local
        ? '<p class="muted small" style="margin:0">Demo mode in this browser: type any name.</p><div class="field"><label for="lname">Your name</label><input id="lname" value="Robbie B."></div><button class="btn big" id="lgo">Sign in</button>'
        : '<button class="btn sec" id="gGo">Continue with Google</button><div class="field"><label for="em">Email</label><input id="em" type="email" autocomplete="email"></div>' +
          '<div class="field"><label for="pw">Password</label><input id="pw" type="password" autocomplete="current-password"></div>' +
          '<button class="btn big" id="eGo">Sign in</button><button class="btn link" id="eNew">No account yet? Create one with this email and password</button>') +
      '</div></div></div>';
  }
  function bindSignIn() {
    if ($('#lgo')) $('#lgo').onclick = function () { D.auth.signInName($('#lname').value.trim() || 'Organizer'); };
    if ($('#gGo')) $('#gGo').onclick = function () { D.auth.signInGoogle().catch(U.fail); };
    if ($('#eGo')) $('#eGo').onclick = function () { D.auth.signInEmail($('#em').value.trim(), $('#pw').value).catch(U.fail); };
    if ($('#eNew')) $('#eNew').onclick = function () { D.auth.signUpEmail($('#em').value.trim(), $('#pw').value, $('#em').value.split('@')[0]).catch(U.fail); };
  }
  function vCreate() {
    return U.testbar() + '<header class="m-top"><div class="m-brand"><b>Parmate</b><span class="m-badge">Manager</span></div><button class="btn sec" id="signOut" style="min-height:34px">Sign out</button></header>' +
      '<main style="max-width:900px;margin:0 auto;padding:28px 24px" class="col"><h1>Create your group</h1><p class="muted" style="margin:0">A group is the people you play with every month. You set it up once.</p>' +
      '<div class="card col"><div class="field"><label for="cgName">Group name</label><input id="cgName" value="The Internationals"></div>' +
      '<div class="field"><label for="cgCourse">Home course</label><select id="cgCourse"><option>Golf Amsteldijk</option></select></div>' +
      '<div class="field"><label for="cgAbout">About the group (shown to players)</label><textarea id="cgAbout" rows="2">Monthly individual tournament. Trophy for the winner.</textarea></div>' +
      '<div class="field"><label>Default format</label><div class="chips" id="cgFmt"><button class="chip on" data-v="stableford">Stableford</button><button class="chip" data-v="net">Net strokeplay</button></div></div>' +
      '<div class="row"><button class="btn" id="cgGo">Create group</button></div></div>' +
      '<div class="note col"><b>Test project: quick start</b><span>Create The Internationals with 15 demo members and a January event, so you can try every step right away. You are added as owner and as a playing member.</span>' +
      '<div class="row"><div class="field"><label for="dmH">Your handicap</label><input id="dmH" value="14.5" style="width:110px"></div><div class="field"><label for="dmG">Gender</label><select id="dmG"><option value="M">Man</option><option value="F">Woman</option></select></div>' +
      '<button class="btn gold" id="demoGo" style="align-self:flex-end">Load demo group</button></div></div></main>';
  }
  function bindCreate() {
    var fmt = 'stableford';
    document.querySelectorAll('#cgFmt .chip').forEach(function (b) { b.onclick = function () { fmt = b.dataset.v; document.querySelectorAll('#cgFmt .chip').forEach(function (x) { x.classList.toggle('on', x === b); }); }; });
    $('#cgGo').onclick = function () {
      this.disabled = true;
      M.createGroup(S.user, { name: $('#cgName').value.trim() || 'My group', about: $('#cgAbout').value, defaultFormat: fmt })
        .then(function (gid) {
          return M.addMember(gid, { id: S.user.uid, uid: S.user.uid, name: S.user.displayName || 'Organizer', hcp: 18, gender: 'M' }).then(function () { return gid; });
        }).then(function (gid) { U.toast('Group created'); return loadGroups().then(function () { openGroup(gid); }); }).catch(U.fail);
    };
    $('#demoGo').onclick = function () {
      this.disabled = true;
      SEED.createDemo(S.user, { name: S.user.displayName, hcp: parseFloat($('#dmH').value) || 14.5, gender: $('#dmG').value })
        .then(function (gid) { U.toast('Demo group loaded'); localStorage.setItem('pm_gid', gid); return loadGroups(); }).catch(U.fail);
    };
  }

  /* ───────── A1 group home ───────── */
  function vHome() {
    var g = S.group; if (!g) return shell('<p class="muted">Loading…</p>');
    var pending = S.members.filter(function (m) { return m.status === 'pending'; });
    var approved = S.members.filter(function (m) { return m.status === 'approved'; });
    var ev = S.ev, evCard;
    if (!ev || ev.status === 'done') evCard = '<h2>Next event</h2><p class="muted" style="margin:0">No event planned.</p><a class="btn" href="#event">Plan next event</a>';
    else {
      var label = { poll: 'Date poll open', open: 'Registration open', live: 'Round live' }[ev.status];
      var answered = S.avail.length, ins = S.entries.filter(function (e) { return e.answer === 'in'; }).length;
      var line = ev.status === 'poll' ? answered + ' of ' + approved.length + ' members answered the date poll'
        : ev.status === 'open' ? U.fmtDate(ev.date) + ' · ' + ins + (ins === 1 ? ' player in' : ' players in') : U.fmtDate(ev.date) + ' · ' + S.flights.length + ' flights';
      var pct = ev.status === 'poll' ? Math.round(answered / Math.max(1, approved.length) * 100) : ev.status === 'open' ? Math.round(ins / Math.max(1, approved.length) * 100) : 100;
      evCard = '<div class="row" style="justify-content:space-between"><h2>Next event</h2><span class="pill gold">' + label + '</span></div>' +
        '<div style="font:600 22px Inter,sans-serif;color:var(--ink2)">' + esc(ev.name) + '</div><div class="muted small">' + (ev.holes || 9) + ' holes · ' +
        (ev.format === 'net' ? 'Net strokeplay' : 'Stableford') + ' · ' + line + '</div><div class="bar"><i style="width:' + pct + '%"></i></div>' +
        '<a class="btn" style="align-self:flex-start" href="#' + (ev.status === 'live' ? 'live' : ev.status === 'open' ? 'players' : 'event') + '">Open event</a>';
    }
    return shell('<div class="m-head"><div><h1>' + esc(g.name) + '</h1><p class="muted" style="margin:6px 0 0">' + esc(g.courseName) + ' · ' + approved.length + ' members</p></div>' +
      '<div class="card row" style="padding:10px 14px"><div><div class="small muted">Group code</div><div style="font:700 22px Inter,sans-serif;letter-spacing:.18em">' + esc(g.code) + '</div></div>' +
      '<button class="btn sec" id="newCode">New code</button><button class="btn sec" id="copyMsg">Copy invite</button></div></div>' +
      '<div class="grid"><section class="card col">' + evCard + '</section>' +
      '<section class="card col"><div class="row" style="justify-content:space-between"><h2>Join requests</h2><span class="pill dark">' + pending.length + '</span></div>' +
      (pending.length ? pending.map(function (m) {
        return '<div class="row" style="border-top:1px solid var(--line);padding-top:10px">' + U.av(m.name) + '<div style="flex:1;min-width:120px"><b style="font-weight:500">' + esc(m.name) + '</b><div class="small muted">HCP ' + m.hcp + ' · ' + (m.gender === 'F' ? 'woman' : 'man') + '</div></div>' +
          '<button class="btn" data-approve="' + m._id + '">Approve</button><button class="btn danger" data-decline="' + m._id + '">Decline</button></div>';
      }).join('') : '<p class="muted small" style="margin:0">No open requests. Players join with the code under Menu › Tournaments.</p>') + '</section></div>' +
      '<section class="card"><div class="row" style="justify-content:space-between;margin-bottom:8px"><h2>Members</h2><span class="muted small">' + approved.length + ' approved</span></div>' +
      '<div class="scroll"><table class="t"><thead><tr><th scope="col" style="width:46%">Member</th><th scope="col" style="width:18%">HCP</th><th scope="col" style="width:18%">Gender</th><th scope="col" style="width:18%">Account</th></tr></thead><tbody>' +
      approved.map(function (m) { return '<tr><th scope="row" style="font-weight:500">' + esc(m.name) + '</th><td>' + m.hcp + '</td><td>' + (m.gender === 'F' ? 'Woman' : 'Man') + '</td><td class="muted">' + (m.uid ? 'Parmate app' : 'demo / no app') + '</td></tr>'; }).join('') +
      '</tbody></table></div><div class="row" style="margin-top:12px"><input id="amN" placeholder="Name" style="flex:1;min-width:140px"><input id="amH" placeholder="HCP" style="width:90px"><select id="amG"><option value="M">Man</option><option value="F">Woman</option></select><button class="btn sec" id="amGo">Add member without app</button></div></section>');
  }
  function bindHome() {
    document.querySelectorAll('[data-approve]').forEach(function (b) { b.onclick = function () { M.setMemberStatus(S.gid, b.dataset.approve, 'approved').then(function () { U.toast('Approved'); }).catch(U.fail); }; });
    document.querySelectorAll('[data-decline]').forEach(function (b) { b.onclick = function () { M.setMemberStatus(S.gid, b.dataset.decline, 'declined').catch(U.fail); }; });
    if ($('#newCode')) $('#newCode').onclick = function () { if (confirm('Make a new group code? The old code stops working; approved members stay in.')) M.newCode(S.gid, S.group).then(function (c) { U.toast('New code ' + c); }).catch(U.fail); };
    if ($('#copyMsg')) $('#copyMsg').onclick = function () {
      var t = 'Join ' + S.group.name + ' in Parmate: open play.parmate.golf, go to Menu › Tournaments and enter code ' + S.group.code + '.';
      (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { U.toast('Invite copied'); }, function () { prompt('Copy this message', t); });
    };
    if ($('#amGo')) $('#amGo').onclick = function () {
      var n = $('#amN').value.trim(), h = parseFloat($('#amH').value); if (!n || isNaN(h)) return U.toast('Fill in name and handicap', true);
      M.addMember(S.gid, { name: n, hcp: h, gender: $('#amG').value }).then(function () { U.toast('Member added'); }).catch(U.fail);
    };
  }

  /* ───────── A2 event: dates and setup ───────── */
  function vEvent() {
    var ev = S.ev;
    if (!ev || ev.status === 'done' || S.route === 'event-new') return shell(vNewEvent());
    var approved = S.members.filter(function (m) { return m.status === 'approved'; }).length;
    var counts = {}; S.avail.forEach(function (a) { (a.dates || []).forEach(function (d) { counts[d] = (counts[d] || 0) + 1; }); });
    var best = (ev.pollDates || []).slice().sort(function (a, b) { return (counts[b] || 0) - (counts[a] || 0); })[0];
    var p3 = S.course ? C.par3Holes(M.loopOf(S.course, ev.holes || 9)) : [];
    var steps = ['poll', 'open', 'live', 'done'], si = steps.indexOf(ev.status);
    var poll = '<section class="card col"><div class="row" style="justify-content:space-between"><h2>1 Date poll</h2><span class="muted small">' + S.avail.length + ' of ' + approved + ' answered</span></div>' +
      '<div class="scroll"><table class="t"><thead><tr><th scope="col" style="width:30%">Date</th><th scope="col" style="width:14%">Can play</th><th scope="col" style="width:36%">Of ' + approved + ' members</th><th scope="col" style="width:20%"><br></th></tr></thead><tbody>' +
      (ev.pollDates || []).map(function (d) {
        var n = counts[d] || 0, on = ev.date === d;
        return '<tr><th scope="row" style="font-weight:' + (d === best ? 600 : 500) + '">' + U.fmtDate(d) + (d === best ? ' · most' : '') + (on ? ' · <span class="pill">chosen</span>' : '') + '</th><td>' + n + '</td>' +
          '<td><div class="bar"><i style="width:' + Math.round(n / Math.max(1, approved) * 100) + '%"></i></div></td><td><button class="btn ' + (on ? '' : 'sec') + '" data-pick="' + d + '">' + (on ? 'Chosen' : 'Pick') + '</button></td></tr>';
      }).join('') + '</tbody></table></div>' +
      (ev.status === 'poll' ? '<div class="row"><input type="date" id="addDate"><button class="btn sec" id="addDateGo">+ Add a date</button></div>' : '') + '</section>';
    var setup = '<section class="card col"><h2>2 Setup</h2><div class="grid">' +
      '<div class="field"><label for="evName">Name</label><input id="evName" value="' + esc(ev.name) + '"></div>' +
      '<div class="field"><label for="evDate">Date</label><input id="evDate" type="date" value="' + esc(ev.date || '') + '"></div>' +
      '<div class="field"><label for="evClose">Registration closes</label><input id="evClose" placeholder="e.g. Thu 14 Jan, 20:00" value="' + esc(ev.closesAt || '') + '"></div>' +
      '<div class="field"><label for="evHoles">Holes</label><select id="evHoles"><option value="9"' + (ev.holes === 9 ? ' selected' : '') + '>9 holes · par 34</option><option value="18"' + (ev.holes === 18 ? ' selected' : '') + '>18 holes (9 played twice) · par 68</option></select></div>' +
      '<div class="field"><label for="evTee">First tee time</label><input id="evTee" type="time" value="' + esc(ev.firstTee) + '"></div>' +
      '<div class="field"><label for="evInt">Minutes between flights</label><input id="evInt" type="number" min="5" max="20" value="' + (ev.interval || 10) + '"></div></div>' +
      '<div class="grid"><div class="field"><label>Format</label><div class="chips" data-set="format"><button class="chip' + (ev.format !== 'net' ? ' on' : '') + '" data-v="stableford">Stableford</button><button class="chip' + (ev.format === 'net' ? ' on' : '') + '" data-v="net">Net strokeplay</button></div><span class="small muted">Full handicap. Ties: lowest handicap wins.</span></div>' +
      '<div class="field"><label>Start</label><div class="chips" data-set="startType"><button class="chip' + (ev.startType !== 'shotgun' ? ' on' : '') + '" data-v="tee">Tee times</button><button class="chip' + (ev.startType === 'shotgun' ? ' on' : '') + '" data-v="shotgun">Shotgun</button></div></div>' +
      '<div class="field"><label>Closest to the pin</label><div class="chips" id="ctp">' + p3.map(function (h) { return '<button class="chip' + ((ev.ctpHoles || []).indexOf(h) >= 0 ? ' on' : '') + '" data-h="' + h + '">' + h + '</button>'; }).join('') + '</div>' +
      '<label class="row small" style="color:var(--ink)"><input type="checkbox" id="evBirdie" style="min-height:0"' + (ev.birdiePrize ? ' checked' : '') + '> Birdie prize</label></div></div>' +
      '<div class="ok"><b>Summary for members:</b> ' + esc(S.course ? S.course.name : '') + ' · ' + (ev.holes || 9) + ' holes · ' + (ev.date ? U.fmtDate(ev.date) : 'date not fixed') + ' · ' +
      (ev.startType === 'shotgun' ? 'shotgun ' : 'tee times from ') + esc(ev.firstTee) + ' · ' + (ev.format === 'net' ? 'net strokeplay' : 'Stableford') +
      ' · closest to the pin on ' + ((ev.ctpHoles || []).join(' and ') || 'no holes') + (ev.birdiePrize ? ' · birdie prize' : '') + ' · registration closes ' + esc(ev.closesAt || '(not set)') + '</div>' +
      '<div class="row" style="justify-content:flex-end"><button class="btn sec" id="evSave">Save</button>' +
      (ev.status === 'poll' ? '<button class="btn" id="evOpen">Open registration</button>' : '<span class="pill">' + { open: 'Registration open', live: 'Round live', done: 'Done' }[ev.status] + '</span>') + '</div></section>';
    return shell('<div class="m-head"><div><h1>' + esc(ev.name) + '</h1><p class="muted" style="margin:6px 0 0">' +
      (ev.status === 'poll' ? 'Members mark their dates in the app' : 'Date fixed: ' + U.fmtDate(ev.date)) + '</p></div>' +
      '<ol class="chips" style="list-style:none;margin:0;padding:0">' + ['Dates', 'Registration', 'Round', 'Results'].map(function (n, i) { return '<li class="pill ' + (i <= si ? 'dark' : 'grey') + '">' + (i + 1) + ' ' + n + '</li>'; }).join('') + '</ol></div>' + poll + setup);
  }
  function vNewEvent() {
    var month = new Date(); month.setMonth(month.getMonth() + 1);
    var name = month.toLocaleDateString('en-GB', { month: 'long' }) + ' tournament';
    var d = S.draft || (S.draft = { dates: [] });
    return '<h1>New event</h1><section class="card col"><div class="grid"><div class="field"><label for="neName">Name</label><input id="neName" value="' + esc(name) + '"></div>' +
      '<div class="field"><label for="neHoles">Holes</label><select id="neHoles"><option value="9">9 holes (winter)</option><option value="18">18 holes (summer)</option></select></div>' +
      '<div class="field"><label for="neFmt">Format</label><select id="neFmt"><option value="stableford">Stableford</option><option value="net"' + (S.group && S.group.defaultFormat === 'net' ? ' selected' : '') + '>Net strokeplay</option></select></div></div>' +
      '<div class="field"><label>Dates to propose</label><div class="chips">' + d.dates.map(function (x) { return '<span class="pill">' + U.fmtDate(x) + '</span>'; }).join('') + '</div>' +
      '<div class="row"><input type="date" id="neDate"><button class="btn sec" id="neAdd">+ Add date</button></div></div>' +
      '<div class="row"><button class="btn" id="neGo"' + (d.dates.length ? '' : ' disabled') + '>Create and open the date poll</button><span class="muted small">Members get a notification to mark their dates.</span></div></section>';
  }
  function bindEvent() {
    if ($('#neAdd')) $('#neAdd').onclick = function () { var v = $('#neDate').value; if (v && S.draft.dates.indexOf(v) < 0) { S.draft.dates.push(v); S.draft.dates.sort(); render(); } };
    if ($('#neGo')) $('#neGo').onclick = function () {
      this.disabled = true;
      M.createEvent(S.gid, { name: $('#neName').value.trim(), holes: +$('#neHoles').value, format: $('#neFmt').value, pollDates: S.draft.dates, ctpHoles: +$('#neHoles').value === 18 ? [1, 9, 10, 18] : [1, 9] })
        .then(function () { S.draft = null; U.toast('Date poll opened'); go('event'); }).catch(U.fail);
    };
    if (!S.ev) return;
    var eid = S.ev._id;
    document.querySelectorAll('[data-pick]').forEach(function (b) { b.onclick = function () { M.updateEvent(S.gid, eid, { date: b.dataset.pick }).catch(U.fail); }; });
    if ($('#addDateGo')) $('#addDateGo').onclick = function () { var v = $('#addDate').value; if (!v) return; var l = (S.ev.pollDates || []).concat([v]).filter(function (x, i, a) { return a.indexOf(x) === i; }).sort(); M.updateEvent(S.gid, eid, { pollDates: l }).catch(U.fail); };
    document.querySelectorAll('[data-set] .chip').forEach(function (b) { b.onclick = function () { var p = {}; p[b.parentNode.dataset.set] = b.dataset.v; M.updateEvent(S.gid, eid, p).catch(U.fail); }; });
    document.querySelectorAll('#ctp .chip').forEach(function (b) { b.onclick = function () { var h = +b.dataset.h, l = (S.ev.ctpHoles || []).slice(); var i = l.indexOf(h); if (i >= 0) l.splice(i, 1); else l.push(h); l.sort(function (a, c) { return a - c; }); M.updateEvent(S.gid, eid, { ctpHoles: l }).catch(U.fail); }; });
    function collect() {
      return { name: $('#evName').value.trim(), date: $('#evDate').value, closesAt: $('#evClose').value.trim(), holes: +$('#evHoles').value,
        firstTee: $('#evTee').value || '10:20', interval: +$('#evInt').value || 10, birdiePrize: $('#evBirdie').checked };
    }
    if ($('#evSave')) $('#evSave').onclick = function () { M.updateEvent(S.gid, eid, collect()).then(function () { U.toast('Saved'); }).catch(U.fail); };
    if ($('#evOpen')) $('#evOpen').onclick = function () {
      var p = collect(); if (!p.date) return U.toast('Pick a date first', true);
      M.updateEvent(S.gid, eid, Object.assign(p, { status: 'open' })).then(function () {
        return M.feed(S.gid, eid, 'info', 'Date fixed: ' + U.fmtDate(p.date) + '. Register now.');
      }).then(function () { U.toast('Registration open'); go('players'); }).catch(U.fail);
    };
  }

  /* ───────── A3 players and handicaps ───────── */
  function vPlayers() {
    var ev = S.ev; if (!ev || ev.status === 'poll') return shell('<h1>Players and handicaps</h1><div class="note">Fix the date and open registration first (Event: dates and setup).</div>');
    var loopX = loop(), approved = S.members.filter(function (m) { return m.status === 'approved'; });
    var byId = {}; S.entries.forEach(function (e) { byId[e._id] = e; });
    var ins = S.entries.filter(function (e) { return e.answer === 'in'; }), outs = S.entries.filter(function (e) { return e.answer === 'out' && !e.guest; });
    var none = approved.filter(function (m) { return !byId[m._id]; }), guests = ins.filter(function (e) { return e.guest; });
    var locked = ev.handicapsLocked;
    function teeSel(e) {
      var list = loopX ? (e.gender === 'F' ? loopX.women : loopX.tees) : [];
      return '<select data-tee="' + e._id + '"' + (locked ? ' disabled' : '') + '>' + list.map(function (t) { return '<option' + (t.label === e.tee ? ' selected' : '') + '>' + t.label + '</option>'; }).join('') + '</select>';
    }
    var rows = ins.map(function (e) {
      var ph = loopX ? C.playingHandicap(e.hcp, C.teeFor(loopX, e.gender, e.tee), loopX.holes) : '';
      return '<tr><th scope="row" style="font-weight:500">' + esc(e.name) + (e.guest ? ' <span class="pill grey">GUEST</span>' : '') + '</th><td><span class="pill">In</span></td>' +
        '<td><input data-hcp="' + e._id + '" value="' + e.hcp + '" style="width:80px"' + (locked ? ' disabled' : '') + '></td>' +
        '<td><label class="row small" style="color:var(--ink)"><input type="checkbox" data-chk="' + e._id + '"' + (e.checked ? ' checked' : '') + (locked ? ' disabled' : '') + ' style="min-height:0"> checked</label></td>' +
        '<td>' + teeSel(e) + '</td><td>' + (ph === null ? '' : ph) + '</td><td><button class="btn link" style="color:var(--red)" data-out="' + e._id + '"' + (locked ? ' disabled' : '') + '>Remove</button></td></tr>';
    }).join('') + outs.map(function (e) {
      return '<tr><th scope="row" style="font-weight:500;color:var(--muted)">' + esc(e.name) + '</th><td><span class="pill grey">Not in</span></td><td class="muted">' + e.hcp + '</td><td></td><td></td><td></td><td><button class="btn link" data-in="' + e._id + '">Add as in</button></td></tr>';
    }).join('') + none.map(function (m) {
      return '<tr><th scope="row" style="font-weight:500;color:var(--muted)">' + esc(m.name) + '</th><td><span class="pill grey" style="background:#fff;border:1px dashed var(--line2)">No answer</span></td><td class="muted">' + m.hcp + '</td><td></td><td></td><td></td><td><button class="btn link" data-add="' + m._id + '">Add as in</button></td></tr>';
    }).join('');
    var demoBtn = S.members.some(function (m) { return m.demo; }) && ev.status === 'open' ? '<button class="btn sec" id="demoAns">Test: demo members answer</button>' : '';
    return shell('<div class="m-head"><div><h1>Players and handicaps</h1><p class="muted" style="margin:6px 0 0">' + esc(ev.name) + ' · ' + U.fmtDate(ev.date) + (ev.closesAt ? ' · registration closes ' + esc(ev.closesAt) : '') + '</p></div>' +
      '<div class="row">' + demoBtn + '<button class="btn ' + (locked ? 'sec' : 'gold') + '" id="lock">' + (locked ? 'Unlock handicaps' : 'Lock handicaps') + '</button></div></div>' +
      '<div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr))"><div class="stat"><span class="small muted">I\'m in</span><b style="color:var(--brand)">' + (ins.length - guests.length) + '</b></div>' +
      '<div class="stat"><span class="small muted">I\'m not in</span><b>' + outs.length + '</b></div><div class="stat"><span class="small muted">No answer (counts as not in)</span><b>' + none.length + '</b></div>' +
      '<div class="stat"><span class="small muted">Guests</span><b>' + guests.length + '</b></div></div>' +
      (locked ? '<div class="ok">Handicaps are locked for this round. Playing handicaps follow the WHS formula for ' + (ev.holes || 9) + ' holes.</div>' : '') +
      '<section class="card" style="padding:8px 6px"><div class="scroll"><table class="t"><thead><tr><th scope="col" style="width:22%">Player</th><th scope="col" style="width:11%">Answer</th><th scope="col" style="width:13%">HCP index</th>' +
      '<th scope="col" style="width:16%">Golf.nl</th><th scope="col" style="width:14%">Tee</th><th scope="col" style="width:10%">Playing HCP</th><th scope="col" style="width:14%"><br></th></tr></thead><tbody>' + rows + '</tbody></table></div></section>' +
      '<section class="card col"><h2>Add a guest</h2><p class="muted small" style="margin:0">Guests are scored but never win the tournament or a side prize.</p>' +
      '<div class="row"><input id="gN" placeholder="Name" style="flex:1;min-width:140px"><input id="gH" placeholder="HCP" style="width:90px"><select id="gG"><option value="M">Man</option><option value="F">Woman</option></select><button class="btn sec" id="gGo">Add guest</button></div></section>' +
      '<div class="row" style="justify-content:flex-end"><a class="btn" href="#flights">Next: flights</a></div>');
  }
  function bindPlayers() {
    if (!S.ev) return; var gid = S.gid, eid = S.ev._id;
    document.querySelectorAll('[data-hcp]').forEach(function (i) { i.onchange = function () { var v = parseFloat(i.value.replace(',', '.')); if (isNaN(v)) return U.toast('Not a number', true); M.updateEntry(gid, eid, i.dataset.hcp, { hcp: v }).catch(U.fail); }; });
    document.querySelectorAll('[data-chk]').forEach(function (i) { i.onchange = function () { M.updateEntry(gid, eid, i.dataset.chk, { checked: i.checked }).catch(U.fail); }; });
    document.querySelectorAll('[data-tee]').forEach(function (i) { i.onchange = function () { M.updateEntry(gid, eid, i.dataset.tee, { tee: i.value }).catch(U.fail); }; });
    document.querySelectorAll('[data-out]').forEach(function (b) { b.onclick = function () { M.removeEntry(gid, eid, b.dataset.out).catch(U.fail); }; });
    document.querySelectorAll('[data-in]').forEach(function (b) { b.onclick = function () { M.updateEntry(gid, eid, b.dataset.in, { answer: 'in' }).catch(U.fail); }; });
    document.querySelectorAll('[data-add]').forEach(function (b) { b.onclick = function () { var m = S.members.filter(function (x) { return x._id === b.dataset.add; })[0]; M.answer(gid, eid, m, 'in').catch(U.fail); }; });
    if ($('#gGo')) $('#gGo').onclick = function () { var n = $('#gN').value.trim(), h = parseFloat($('#gH').value); if (!n || isNaN(h)) return U.toast('Fill in name and handicap', true); M.addGuest(gid, eid, { name: n, hcp: h, gender: $('#gG').value }).then(function () { U.toast('Guest added'); }).catch(U.fail); };
    if ($('#lock')) $('#lock').onclick = function () { M.updateEvent(gid, eid, { handicapsLocked: !S.ev.handicapsLocked }).catch(U.fail); };
    if ($('#demoAns')) $('#demoAns').onclick = function () { SEED.demoAnswers(gid, S.ev, S.members).then(function () { U.toast('Demo members answered'); }).catch(U.fail); };
  }

  /* ───────── A4 flights ───────── */
  var MAX_FLIGHT = 5;
  function vFlights() {
    var ev = S.ev; if (!ev || ev.status === 'poll') return shell('<h1>Flights</h1><div class="note">Open registration first.</div>');
    var ins = S.entries.filter(function (e) { return e.answer === 'in'; });
    var byId = {}; S.entries.forEach(function (e) { byId[e._id] = e; });
    var editable = ev.status !== 'live' && ev.status !== 'done';
    var cards = S.flights.map(function (f) {
      return '<section class="flight" data-fid="' + f._id + '" aria-label="Flight ' + f.no + '"><header><b style="font:700 18px Inter,sans-serif">' + esc(f.time) + '</b><span class="small">Flight ' + f.no + ' · hole ' + f.startHole + ' · ' + f.entryIds.length + '</span></header><ul>' +
        f.entryIds.map(function (id) {
          var e = byId[id] || { name: id, hcp: '' };
          var open = editable && S.moveOpen === id;
          return '<li data-eid="' + id + '"' + (editable ? ' class="dragitem"' : '') + '>' + (editable ? '<span class="grip" aria-hidden="true">⋮⋮</span>' : '') +
            '<span style="flex:1;min-width:0">' + esc(e.name) + (e.guest ? ' <span class="small muted">guest</span>' : '') + '</span>' +
            '<span class="small muted">' + (typeof e.hcp === 'number' ? e.hcp.toFixed(1) : esc(e.hcp)) + ' · ' + (e.tee === 'Forward' ? 'R' : 'Y') + '</span>' +
            (editable ? '<button class="movebtn" data-moveopen="' + id + '" aria-expanded="' + open + '" aria-label="Move ' + esc(e.name) + ' to another flight">Move</button>' : '') + '</li>' +
            (open ? '<li class="movemenu" role="group" aria-label="Move ' + esc(e.name) + ' to"><span class="small muted">Move to</span>' + S.flights.filter(function (x) { return x._id !== f._id; }).map(function (x) {
              var full = x.entryIds.length >= MAX_FLIGHT;
              return '<button class="chip" data-moveto="' + x._id + '" data-mid="' + id + '"' + (full ? ' disabled title="Full"' : '') + '>Flight ' + x.no + ' · ' + esc(x.time) + (full ? ' (full)' : '') + '</button>';
            }).join('') + '</li>' : '');
        }).join('') + '</ul><div class="small muted" style="padding:0 16px 12px">' + (f.scorerName ? 'Scorer: ' + esc(f.scorerName) : 'No scorer yet: a player offers in the app') + '</div></section>';
    }).join('');
    return shell('<div class="m-head"><div><h1>Flights</h1><p class="muted" style="margin:6px 0 0">' + ins.length + ' players · ' +
      (S.flights.length ? (ev.flightsPublished ? 'published' : 'drawn at random · drag a name to move it · not yet published') : 'not drawn yet') + '</p></div>' +
      '<div class="row">' + (!editable ? '<span class="pill">Published, round live</span>' :
        '<div class="field"><label for="fSize">Players per flight</label><select id="fSize">' + [2, 3, 4, 5].map(function (n) { return '<option' + (n === (ev.flightSize || 4) ? ' selected' : '') + '>' + n + '</option>'; }).join('') + '</select></div>' +
        '<button class="btn sec" id="fDraw" style="align-self:flex-end">' + (S.flights.length ? 'Draw again' : 'Draw random flights') + '</button>' +
        (S.flights.length ? '<button class="btn" id="fPub" style="align-self:flex-end">Publish flights</button>' : '')) + '</div></div>' +
      (S.flights.length ? '' : '<div class="note">Flights are drawn at random from the players who are in. Afterwards you can drag a name to another flight.</div>') +
      (editable && S.flights.length ? '<div class="note">Drag a name onto another flight, or use Move. Publishing locks the handicaps, starts the round and shows every player their flight.</div>' : '') +
      '<div class="grid">' + cards + '</div>');
  }
  function moveEntry(entryId, toFid) {
    var to = S.flights.filter(function (f) { return f._id === toFid; })[0], from = S.flights.filter(function (f) { return f.entryIds.indexOf(entryId) >= 0; })[0];
    if (!to || (from && from._id === toFid)) return;
    if (to.entryIds.length >= MAX_FLIGHT) return U.toast('Flight ' + to.no + ' is full (' + MAX_FLIGHT + ' players)', true);
    var e = S.entries.filter(function (x) { return x._id === entryId; })[0];
    S.moveOpen = null;
    M.moveToFlight(S.gid, S.ev, S.entries, S.flights, entryId, toFid).then(function () {
      U.toast((e ? e.name : 'Player') + ' moved to flight ' + to.no);
      if (from && from.entryIds.length - 1 < 2) U.toast('Flight ' + from.no + ' now has ' + (from.entryIds.length - 1) + ' player' + (from.entryIds.length - 1 === 1 ? '' : 's'), true);
    }).catch(U.fail);
  }
  /* Drag and drop with pointer events: works with mouse, touch and pen. */
  function startDrag(li, ev0) {
    var id = li.dataset.eid, startX = ev0.clientX, startY = ev0.clientY, ghost = null, over = null, moved = false;
    function target(x, y) { var el = document.elementFromPoint(x, y); return el && el.closest ? el.closest('.flight[data-fid]') : null; }
    function onMove(e) {
      if (!moved && Math.abs(e.clientX - startX) + Math.abs(e.clientY - startY) < 6) return;
      if (!moved) {
        moved = true; S.dragging = true; li.classList.add('dragging');
        ghost = document.createElement('div'); ghost.className = 'drag-ghost'; ghost.textContent = li.querySelector('span[style*="flex:1"]').textContent; document.body.appendChild(ghost);
      }
      e.preventDefault();
      ghost.style.left = e.clientX + 'px'; ghost.style.top = e.clientY + 'px';
      var t = target(e.clientX, e.clientY);
      if (t !== over) { if (over) over.classList.remove('drop'); over = t; if (over && !over.contains(li)) over.classList.add('drop'); }
      if (e.clientY < 60) window.scrollBy(0, -12); else if (e.clientY > window.innerHeight - 60) window.scrollBy(0, 12);
    }
    function end(e, cancel) {
      document.removeEventListener('pointermove', onMove); document.removeEventListener('pointerup', onUp); document.removeEventListener('pointercancel', onCancel); document.removeEventListener('keydown', onKey);
      if (ghost) ghost.remove(); if (over) over.classList.remove('drop'); li.classList.remove('dragging');
      S.dragging = false;
      if (moved && !cancel && over && !over.contains(li)) moveEntry(id, over.dataset.fid); else render();
    }
    function onUp(e) { end(e, false); } function onCancel(e) { end(e, true); } function onKey(e) { if (e.key === 'Escape') end(e, true); }
    document.addEventListener('pointermove', onMove, { passive: false }); document.addEventListener('pointerup', onUp); document.addEventListener('pointercancel', onCancel); document.addEventListener('keydown', onKey);
  }
  function bindFlights() {
    if (!S.ev) return; var gid = S.gid;
    if ($('#fDraw')) $('#fDraw').onclick = function () {
      var size = +$('#fSize').value;
      if (S.flights.length && !confirm('Draw all flights again?')) return;
      S.moveOpen = null;
      M.updateEvent(gid, S.ev._id, { flightSize: size }).then(function () { return M.drawFlights(gid, Object.assign({}, S.ev, { flightSize: size }), S.entries, S.flights); })
        .then(function () { U.toast('Flights drawn'); }).catch(U.fail);
    };
    document.querySelectorAll('li.dragitem').forEach(function (li) {
      li.addEventListener('pointerdown', function (e) {
        if (e.button !== 0 || e.target.closest('button')) return;
        if (e.pointerType !== 'mouse' && !e.target.closest('.grip')) return; // on touch screens drag by the grip, so the page still scrolls
        startDrag(li, e);
      });
    });
    document.querySelectorAll('[data-moveopen]').forEach(function (b) { b.onclick = function () { S.moveOpen = S.moveOpen === b.dataset.moveopen ? null : b.dataset.moveopen; render(); }; });
    document.querySelectorAll('[data-moveto]').forEach(function (b) { b.onclick = function () { moveEntry(b.dataset.mid, b.dataset.moveto); }; });
    if ($('#fPub')) $('#fPub').onclick = function () {
      M.publishFlights(gid, S.ev._id).then(function () { return M.feed(gid, S.ev._id, 'info', 'Flights published. Good luck!'); })
        .then(function () { U.toast('Flights published'); go('live'); }).catch(U.fail);
    };
  }

  /* ───────── A5 live, A6 results ───────── */
  function boardHtml(b, fmt, withEdit) {
    var rows = b.ranked.map(function (r) {
      return '<tr><td style="font-weight:700;color:' + (r.pos <= 3 ? 'var(--brand)' : 'inherit') + '">' + r.pos + '</td><th scope="row" style="font-weight:500">' + esc(r.name) + (r.guest ? ' <span class="small muted">guest</span>' : '') + '</th>' +
        '<td>' + r.hcp + '</td><td>' + (r.totals.complete ? 'F' : r.totals.thru) + '</td><td style="font-weight:' + (fmt === 'stableford' ? 700 : 400) + '">' + r.totals.points + '</td><td style="font-weight:' + (fmt === 'net' ? 700 : 400) + '">' + C.fmtToPar(r.totals.netToPar) + '</td><td>' + (r.totals.gross || '') + '</td></tr>';
    }).join('') + b.waiting.map(function (r) { return '<tr><td class="muted">-</td><th scope="row" style="font-weight:500;color:var(--muted)">' + esc(r.name) + '</th><td>' + r.hcp + '</td><td class="muted" colspan="1">-</td><td></td><td></td><td></td></tr>'; }).join('');
    return '<div class="scroll"><table class="t"><thead><tr><th scope="col" style="width:8%">Pos</th><th scope="col" style="width:32%">Player</th><th scope="col" style="width:10%">HCP</th><th scope="col" style="width:10%">Thru</th><th scope="col" style="width:13%">Points</th><th scope="col" style="width:13%">Net</th><th scope="col" style="width:14%">Strokes</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
  }
  function sideGames(b) {
    var ev = S.ev, prize = {}; b.all.forEach(function (r) { prize[r.id] = !r.guest; });
    var pins = (ev.ctpHoles || []).map(function (h) { var p = S.pins.filter(function (x) { return String(x._id) === String(h); })[0];
      return '<div class="row" style="justify-content:space-between;border-bottom:1px solid var(--line);padding:6px 0"><span>Hole ' + h + (p ? ' · ' + esc(p.name) : '') + '</span><b>' + (p ? p.metres + ' m' : '<span class="muted" style="font-weight:400">no one yet</span>') + '</b></div>'; }).join('');
    var birdies = []; b.all.forEach(function (r) { if (!r.guest) r.totals.birdies.forEach(function (h) { birdies.push(esc(r.name) + ' · hole ' + h); }); });
    return '<section class="card col"><h3>Closest to the pin</h3>' + pins + '</section><section class="card col"><h3>Birdies</h3>' + (birdies.length ? birdies.map(function (x) { return '<div>' + x + '</div>'; }).join('') : '<span class="muted small">None yet</span>') + '</section>';
  }
  function vLive() {
    var ev = S.ev, lp = loop(); if (!ev || ev.status !== 'live' || !lp) return shell('<h1>Live round</h1><div class="note">' + (ev && ev.status === 'done' ? 'The round is concluded. See Results.' : 'Publish the flights to start the round.') + '</div>');
    var b = M.board(ev, lp, S.entries, S.scores), fmt = S.fmt || ev.format, byId = {}; b.all.forEach(function (r) { byId[r.id] = r; });
    var fl = S.flights.map(function (f) {
      var thru = Math.min.apply(null, f.entryIds.map(function (id) { return byId[id] ? byId[id].totals.thru : 0; }));
      return '<div class="stat"><div style="font-weight:600">' + esc(f.time) + ' · Flight ' + f.no + '</div><div class="small ' + (f.scorerName ? 'muted' : '') + '" style="margin:4px 0 8px;' + (f.scorerName ? '' : 'color:#6b5500') + '">' +
        (f.scorerName ? 'Scorer ' + esc(f.scorerName) : 'No scorer yet') + ' · thru ' + thru + '</div><div class="bar"><i style="width:' + Math.round(thru / lp.holes * 100) + '%"></i></div></div>';
    }).join('');
    var anyDemo = S.flights.some(function (f) { return !f.uids || !f.uids.length; });
    return shell('<div class="m-head"><div><span class="pill">LIVE</span><h1 style="margin-top:6px">' + esc(ev.name) + '</h1><p class="muted" style="margin:6px 0 0">' + (ev.format === 'net' ? 'Net strokeplay' : 'Stableford') + ' · ' + lp.holes + ' holes · concludes on its own when every flight has entered its last hole</p></div>' +
      '<div class="row"><a class="btn sec" href="../play/' + location.search + '#board">Public leaderboard</a>' + (anyDemo ? '<button class="btn gold" id="sim3">Test: play 3 holes for demo flights</button><button class="btn gold" id="simAll">Test: finish demo flights</button>' : '') + '<button class="btn gold" id="simReal" title="Fills only the empty holes. Scores already entered stay.">Test: finish all flights</button>' + '</div></div>' +
      '<div class="grid">' + fl + '</div><div class="row" style="align-items:flex-start;gap:20px"><section class="card" style="flex:999 1 460px;min-width:0;padding:16px 8px 8px">' +
      '<div class="chips" style="padding:0 10px 10px"><button class="chip' + (fmt === 'stableford' ? ' on' : '') + '" data-fmt="stableford">Stableford</button><button class="chip' + (fmt === 'net' ? ' on' : '') + '" data-fmt="net">Net</button></div>' +
      boardHtml({ ranked: C.rank(b.ranked, fmt), waiting: b.waiting }, fmt) + '</section><aside class="col" style="flex:1 1 260px">' + sideGames(b) +
      '<section class="card col"><h3>Happening now</h3>' + (S.feed.slice(0, 8).map(function (f) { return '<div class="small">' + esc(f.text) + ' <span class="muted">· ' + U.ago(f.at) + '</span></div>'; }).join('') || '<span class="muted small">Nothing yet</span>') + '</section></aside></div>');
  }
  function bindLive() {
    document.querySelectorAll('[data-fmt]').forEach(function (b) { b.onclick = function () { S.fmt = b.dataset.fmt; render(); }; });
    if ($('#sim3')) $('#sim3').onclick = function () { var lp = loop(), done = 0, demoIds = {};
      S.flights.forEach(function (f) { if (!f.uids || !f.uids.length) f.entryIds.forEach(function (id) { demoIds[id] = true; }); });
      S.scores.forEach(function (s) { if (demoIds[s._id]) done = Math.max(done, Object.keys(s.h || {}).length); }); SEED.playOtherFlights(S.gid, S.ev, lp, S.entries, S.flights, Math.min(lp.holes, done + 3)).catch(U.fail); };
    if ($('#simReal')) $('#simReal').onclick = function () {
      if (!confirm('Test only: fill every empty hole in every flight, including flights with real players? Scores already entered stay. The round then concludes and Results and Season fill up.')) return;
      SEED.playOtherFlights(S.gid, S.ev, loop(), S.entries, S.flights, null, { includeReal: true, scores: S.scores }).catch(U.fail);
    };
    if ($('#simAll')) $('#simAll').onclick = function () { SEED.playOtherFlights(S.gid, S.ev, loop(), S.entries, S.flights).catch(U.fail); };
  }
  function vResults() {
    var ev = S.events.filter(function (e) { return e.status === 'done'; })[0];
    if (!ev || !S.ev || S.ev._id !== ev._id) return shell('<h1>Results</h1><div class="note">' + (S.ev && S.ev.status === 'live' ? 'The round is still live. Results appear here when the last flight is in.' : 'No concluded round yet.') + '</div>');
    var lp = loop(); if (!lp) return shell('<p class="muted">Loading…</p>');
    var b = M.board(ev, lp, S.entries, S.scores), pr = M.prizeRanking(b);
    var w = pr[0], second = pr[1];
    return shell('<div class="m-head"><div><h1>' + esc(ev.name) + ': results</h1><p class="muted" style="margin:6px 0 0">Concluded ' + (ev.concludedAt ? new Date(ev.concludedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '') + ' · players were notified</p></div>' +
      '<button class="btn danger" id="reopen">Reopen round</button></div>' +
      '<div class="grid"><div class="card" style="background:var(--deep);color:#fff;border:none"><div class="small" style="color:var(--gold);font-weight:700">WINNER · TROPHY</div><div style="font:700 22px Inter,sans-serif">' + (w ? esc(w.name) : '-') + '</div><div class="small">' + (w ? (ev.format === 'net' ? 'net ' + C.fmtToPar(w.totals.netToPar) : w.totals.points + ' points') : '') + '</div></div>' +
      '<div class="card"><div class="small muted" style="font-weight:700">SECOND</div><div style="font:700 22px Inter,sans-serif">' + (second ? esc(second.name) : '-') + '</div><div class="small muted">' + (second ? (ev.format === 'net' ? 'net ' + C.fmtToPar(second.totals.netToPar) : second.totals.points + ' points') : '') + '</div></div></div>' +
      '<div class="row" style="align-items:flex-start;gap:20px"><section class="card" style="flex:999 1 460px;min-width:0;padding:8px">' + boardHtml(b, ev.format) + '</section><aside class="col" style="flex:1 1 260px">' + sideGames(b) + '</aside></div>');
  }
  function bindResults() { if ($('#reopen')) $('#reopen').onclick = function () { if (confirm('Reopen the round? Scores can be changed again.')) M.reopen(S.gid, S.ev._id).then(function () { go('live'); }).catch(U.fail); }; }

  /* ───────── A7 season, A8 settings ───────── */
  var seasonCache = null;
  function vSeason() {
    if (!S.course) return shell('<p class="muted">Loading…</p>');
    var done = S.events.filter(function (e) { return e.status === 'done'; });
    if (!seasonCache || seasonCache.key !== done.map(function (e) { return e._id + e.concludedAt; }).join()) {
      seasonCache = { key: done.map(function (e) { return e._id + e.concludedAt; }).join(), rows: null };
      M.season(S.gid, S.course, S.events).then(function (r) { seasonCache.rows = r.rows; render();
      }).catch(U.fail);
    }
    var rows = seasonCache.rows;
    return shell('<div class="m-head"><div><h1>Season ' + new Date().getFullYear() + '</h1><p class="muted" style="margin:6px 0 0">After ' + done.length + ' concluded event' + (done.length === 1 ? '' : 's') + ' · guests are not ranked</p></div></div>' +
      '<div class="note">Season points per finishing place are still to be decided. For now players are ordered by average Stableford points.</div>' +
      (rows ? '<section class="card" style="padding:8px"><div class="scroll"><table class="t"><thead><tr><th scope="col" style="width:6%">#</th><th scope="col" style="width:26%">Player</th><th scope="col" style="width:10%">Played</th><th scope="col" style="width:12%">Best finish</th><th scope="col" style="width:14%">Avg points</th><th scope="col" style="width:12%">Avg net</th><th scope="col" style="width:10%">Birdies</th><th scope="col" style="width:10%">Pin wins</th></tr></thead><tbody>' +
        rows.map(function (s, i) { return '<tr><td>' + (i + 1) + '</td><th scope="row" style="font-weight:500">' + esc(s.name) + '</th><td>' + s.played + '</td><td>' + U.ordinal(s.best) + '</td><td>' + C.round1(s.pts / s.played) + '</td><td>' + C.round1(s.net / s.played) + '</td><td>' + s.birdies + '</td><td>' + s.pins + '</td></tr>'; }).join('') +
        '</tbody></table></div></section>' : '<p class="muted">Loading…</p>'));
  }
  function vSettings() {
    var g = S.group; if (!g) return shell('');
    var withApp = S.members.filter(function (m) { return m.uid && m.status === 'approved'; });
    var isOwner = g.admins && g.admins[S.user.uid] === 'owner';
    return shell('<h1>Group settings</h1><section class="card col"><h2>Admins and roles</h2><div class="scroll"><table class="t"><thead><tr><th scope="col" style="width:40%">Person</th><th scope="col" style="width:25%">Role</th><th scope="col" style="width:35%">Can</th></tr></thead><tbody>' +
      Object.keys(g.admins || {}).map(function (uid) { var r = g.admins[uid]; return '<tr><th scope="row" style="font-weight:500">' + esc((g.adminNames || {})[uid] || uid) + '</th><td><span class="pill ' + (r === 'owner' ? 'dark' : '') + '">' + r + '</span></td><td class="muted">' +
        { owner: 'Everything, including admins', organizer: 'Events, players, handicaps, flights, results', helper: 'Fix scores and flights on the day' }[r] + '</td></tr>'; }).join('') + '</tbody></table></div>' +
      (isOwner ? '<div class="row"><select id="roleWho"><option value="">Member with the Parmate app…</option>' + withApp.filter(function (m) { return !(g.admins || {})[m.uid]; }).map(function (m) { return '<option value="' + m.uid + '">' + esc(m.name) + '</option>'; }).join('') + '</select>' +
        '<select id="roleWhat"><option value="organizer">Organizer</option><option value="helper">Helper</option></select><button class="btn sec" id="roleGo">Add admin</button></div>' : '') + '</section>' +
      '<section class="card col"><h2>Group code</h2><div style="font:700 28px Inter,sans-serif;letter-spacing:.2em">' + esc(g.code) + '</div><p class="muted small" style="margin:0">Players enter it in the Parmate app under Menu › Tournaments.</p></section>' +
      '<section class="card col"><h2>Privacy</h2><p class="muted" style="margin:0">Handicaps and scores are visible to this group only. This prototype runs on a separate test project with test data.</p></section>');
  }
  function bindSettings() {
    if ($('#roleGo')) $('#roleGo').onclick = function () { var uid = $('#roleWho').value; if (!uid) return; var m = S.members.filter(function (x) { return x.uid === uid; })[0]; M.setRole(S.gid, uid, m.name, $('#roleWhat').value).then(function () { U.toast('Admin added'); }).catch(U.fail); };
  }

  /* ───────── render ───────── */
  var VIEWS = { home: [vHome, bindHome], event: [vEvent, bindEvent], 'event-new': [vEvent, bindEvent], players: [vPlayers, bindPlayers], flights: [vFlights, bindFlights],
    live: [vLive, bindLive], results: [vResults, bindResults], season: [vSeason, function () {}], settings: [vSettings, bindSettings] };
  var pending = false;
  function render() {
    if (S.dragging) { S.renderAfterDrag = true; return; }
    if (pending) return; pending = true;
    requestAnimationFrame(function () {
      pending = false;
      var app = $('#app'), focus = document.activeElement && document.activeElement.id, val = focus && document.activeElement.value;
      if (!S.user) { app.innerHTML = vSignIn(); bindSignIn(); return; }
      if (S.route === 'create' || !S.gid) { app.innerHTML = vCreate(); bindCreate(); bindCommon(); return; }
      var v = VIEWS[S.route] || VIEWS.home; app.innerHTML = v[0](); v[1](); bindCommon();
      if (focus && document.getElementById(focus) && /^(addDate|neDate|amN|amH|gN|gH)$/.test(focus)) { var el = document.getElementById(focus); el.value = val; el.focus(); }
    });
  }
  function bindCommon() {
    if ($('#signOut')) $('#signOut').onclick = function () { D.auth.signOut(); };
    if ($('#grpSel')) $('#grpSel').onchange = function () { openGroup(this.value); };
    if ($('#newEvt')) $('#newEvt').onclick = function () { go('event-new'); };
  }

  S.route = location.hash.slice(1) || 'home';
  D.auth.onChange(function (u) {
    S.user = u; clear(S.unsubG); clear(S.unsubE);
    if (u) { if (S.route === 'create') S.route = 'home'; loadGroups(); } else render();
  });
  window.PMAdminState = S; // for tests
})();
