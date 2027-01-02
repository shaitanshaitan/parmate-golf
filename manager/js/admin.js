/* Parmate Scramble Manager · admin manager (screens A0-A8, version 1.1) */
(function () {
  'use strict';
  var TT = !!(window.PM_CONFIG && window.PM_CONFIG.testTools); // test tools only on the test project
  var D = window.PMDB, M = window.PMModel, C = window.PMCore, U = window.PMUI, SEED = window.PMSeed;
  var esc = U.esc, $ = function (s) { return document.querySelector(s); };
  var S = { user: null, groups: [], gid: null, group: null, members: [], events: [], templates: [], ev: null, entries: [], avail: [], flights: [],
    scores: [], pins: [], feed: [], course: null, evCourse: null, courseList: [], fmt: null, unsubG: [], unsubE: [], route: 'home',
    calMonth: null, memberSearch: '' };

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
    clear(S.unsubG); clear(S.unsubE); S.gid = gid; S.ev = null; S.evId = null; localStorage.setItem('pm_gid', gid);
    S.unsubG.push(D.watchDoc(M.G(gid), function (g) { S.group = g; if (g) M.loadCourse(g.courseId).then(function (c) { S.course = c; loadEvCourse(); render(); }); render(); }));
    S.unsubG.push(D.watchCol(M.G(gid) + '/members', function (l) { S.members = l.sort(byName); render(); }));
    if (window.PMAdminLeague) window.PMAdminLeague.watch(gid, S.unsubG);
    S.unsubG.push(D.watchCol(M.G(gid) + '/templates', function (l) { S.templates = l.sort(byName); render(); }));
    S.unsubG.push(D.watchCol(M.G(gid) + '/events', function (l) {
      S.events = l.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
      var live = S.events.filter(function (e) { return e.status !== 'cancelled'; });
      if (!S.evId) { try { S.evId = localStorage.getItem('pm_evid_' + gid); } catch (e) {} }
      var cur = live.filter(function (e) { return e._id === S.evId; })[0] || live.filter(function (e) { return e.status !== 'done'; })[0] || live[0] || null;
      if (!cur) { S.ev = null; clear(S.unsubE); render(); return; }
      if (!S.ev || S.ev._id !== cur._id) watchEvent(cur._id);
      S.ev = cur; loadEvCourse(); render();
    }));
    if ((S.route === 'create' && S.created) || S.route === 'signin') { S.created = false; go('home'); } else render();
  }
  function loadEvCourse() {
    var id = (S.ev && S.ev.courseId) || (S.group && S.group.courseId);
    if (!id) return;
    if (S.evCourse && S.evCourse.courseId === id) return;
    M.loadCourse(id).then(function (c) { S.evCourse = c; render(); });
  }
  /** Pick which event the event pages show (several can run side by side, e.g. February planned while January is live). */
  function selectEvent(eid) {
    S.evId = eid; try { localStorage.setItem('pm_evid_' + S.gid, eid || ''); } catch (e) {}
    var ev = S.events.filter(function (e) { return e._id === eid; })[0];
    if (ev) { if (!S.ev || S.ev._id !== ev._id) watchEvent(ev._id); S.ev = ev; loadEvCourse(); }
    else { S.ev = null; clear(S.unsubE); }
    cleanAll(); render();
  }
  var STATUS_LABEL = { draft: 'draft', poll: 'date poll', open: 'registration open', live: 'live', done: 'results', cancelled: 'cancelled' };
  var EVENT_ROUTES = /^(event|players|flights|live|results|scores|round|league)/;
  var LG_LABEL = { open: 'match play League', playoffs: 'match play League, play-offs', done: 'match play League, finished' };
  /* A Match play League is an event too (League artboards, Robbie 19 Dec 2026): it is set up from Events and picked in the same selector. */
  function LGA() { return window.PMAdminLeague; }
  function lgMode() { return S.route.indexOf('league') === 0 && S.route !== 'league/new'; }
  function leagues() { return LGA() ? LGA().list() : []; }
  function eventBar() {
    var list = S.events.filter(function (e) { return e.status !== 'cancelled'; }), lgs = leagues(), cur = LGA() && LGA().current();
    if (S.route === 'event/new' || S.route === 'league/new') return '';
    return '<div class="evbar"><label for="evSel">Event</label><select id="evSel">' + (list.length || lgs.length ? '' : '<option value="">No events yet</option>') +
      lgs.map(function (l) { return '<option value="lg:' + l._id + '"' + (lgMode() && cur && cur._id === l._id ? ' selected' : '') + '>' + esc(l.name) + ' · ' + LG_LABEL[l.status] + '</option>'; }).join('') +
      list.map(function (e) { return '<option value="' + e._id + '"' + (!lgMode() && S.ev && e._id === S.ev._id ? ' selected' : '') + '>' + esc(e.name) + ' · ' + STATUS_LABEL[e.status] + (e.date ? ' · ' + U.fmtDate(e.date) : '') + '</option>'; }).join('') +
      '</select><button class="btn sec" data-choose="new">+ New event</button></div>';
  }
  /** Events: choose a monthly event (the normal tournament flow) or a Match play League, or carry on with one that runs. */
  function chooser() {
    var run = S.events.filter(function (e) { return ['draft', 'poll', 'open', 'live'].indexOf(e.status) >= 0; }), lgs = leagues().filter(function (l) { return l.status !== 'done'; });
    var onlyNew = S.choose === 'new';
    return '<div class="sheet-bg center" id="chBg"><div class="sheet col ev-choose" role="dialog" aria-modal="true" aria-labelledby="chT"><div class="row" style="justify-content:space-between"><h2 id="chT">' + (onlyNew ? 'New event' : 'Events') + '</h2><button class="btn sec" id="chClose" aria-label="Close">Close</button></div>' +
      '<h3 class="lbl">Set up something new</h3><div class="lg-formats">' +
      '<button class="card lg-fmt" data-new="event"><b>Monthly event</b><span>Stableford or net strokeplay on one day, with date poll, registration and flights.</span></button>' +
      '<button class="card lg-fmt" data-new="league"><b>Match play League</b><span>Everyone can play everyone over a season. Players plan their own matches, top 4 play off.</span></button>' +
      '<div class="card lg-fmt off" aria-disabled="true"><b>Match play knockout</b><span>Draw and rounds with deadlines. Coming later.</span></div></div>' +
      (!onlyNew && (run.length || lgs.length) ? '<h3 class="lbl">Or continue with</h3><div class="col" style="gap:8px">' +
        lgs.map(function (l) { return '<button class="ev-cont" data-cont="l:' + l._id + '"><b>' + esc(l.name) + '</b><span class="small muted">' + LG_LABEL[l.status] + '</span><i aria-hidden="true">›</i></button>'; }).join('') +
        run.map(function (e) { return '<button class="ev-cont" data-cont="e:' + e._id + '"><b>' + esc(e.name) + '</b><span class="small muted">' + STATUS_LABEL[e.status] + (e.date ? ' · ' + U.fmtDate(e.date) : '') + '</span><i aria-hidden="true">›</i></button>'; }).join('') + '</div>' : '') +
      '</div></div>';
  }
  function watchEvent(eid) {
    clear(S.unsubE); S.entries = []; S.avail = []; S.flights = []; S.scores = []; S.pins = []; S.feed = [];
    var base = M.E(S.gid, eid);
    S.unsubE.push(D.watchCol(base + '/entries', function (l) { S.entries = l.sort(byName); render(); }));
    S.unsubE.push(D.watchCol(base + '/availability', function (l) { S.avail = l; render(); }));
    S.unsubE.push(D.watchCol(base + '/flights', function (l) { S.flights = l.sort(function (a, b) { return a.no - b.no; }); render(); autoConclude(); }));
    S.unsubE.push(D.watchCol(base + '/scores', function (l) { S.scores = l; render(); autoConclude(); }));
    S.unsubE.push(D.watchCol(base + '/pins', function (l) { S.pins = l; render(); }));
    S.unsubE.push(D.watchCol(base + '/feed', function (l) { S.feed = l.sort(function (a, b) { return b.at - a.at; }); render(); }));
  }
  function byName(a, b) { return String(a.name).localeCompare(String(b.name)); }
  function loop() { return S.evCourse && S.ev ? M.loopOf(S.evCourse, S.ev) : null; }
  function scoreOpts(ev) { var lp = loop(); return M.opts(ev || S.ev, S.evCourse, lp); }
  function board(ev) { return M.board(ev || S.ev, loop(), S.entries, S.scores, scoreOpts(ev)); }
  function autoConclude() {
    if (!S.ev || S.ev.status !== 'live' || S.ev.reopenedAt || !loop()) return;
    if (M.allComplete(board(), S.flights)) M.conclude(S.gid, S.ev._id).then(function () { U.toast('Round concluded: every flight is in'); }).catch(U.fail);
  }
  function approvedMembers() { return S.members.filter(function (m) { return m.status === 'approved'; }); }
  function formatName(f) { return f === 'net' ? 'Net strokeplay' : 'Stableford'; }
  function shortFormat(f) { return f === 'net' ? 'net strokeplay' : 'Stableford'; }

  /* ───────── routing ───────── */
  function go(r) { if (location.hash !== '#' + r) location.hash = r; else { S.route = r; render(); } }
  window.addEventListener('hashchange', function () { S.route = location.hash.slice(1) || 'home'; render(); if (S.route.indexOf('round/') === 0) window.scrollTo(0, 0); });

  var NAV = [['home', 'Group home'], ['event', 'Event: dates and setup'], ['players', 'Players and handicaps'], ['flights', 'Flights'],
    ['live', 'Live round'], ['results', 'Results'], ['past', 'Past events'], ['season', 'Season statistics'], ['settings', 'Group settings']];
  /** With a Match play League picked, its own pages take the place of the monthly event pages. */
  var NAV_LG = [['home', 'Group home'], ['event', 'Event: dates and setup'], ['league', 'League table and matches'], ['league/playoffs', 'Play-offs'],
    ['past', 'Past events'], ['season', 'Season statistics'], ['settings', 'Group settings']];
  /** A helper works on the day itself (decision 23 Dec 2026): scores, pins, moving players, tee times, a guest or late player. */
  function isHelper() { return !!(S.group && S.user && S.group.admins && S.group.admins[S.user.uid] === 'helper'); }
  var HELPER_HIDE = '#fDraw, #fPub, #fUnpub, #lock, #reopen, #closeAgain, #rqGo, [data-unreq], [data-chk], [data-approve], [data-decline], [data-remove], [data-new], a[href="#event/new"], #sim3, #simAll, #simReal';
  var HELPER_LOCK = '[data-hcp], [data-tee], #fSize, #flFirst, #flGap, #rqWho, #rqWhat';
  function helperTrim(root) {
    root.querySelectorAll(HELPER_HIDE).forEach(function (el) { el.remove(); });
    root.querySelectorAll(HELPER_LOCK).forEach(function (el) { el.disabled = true; });
    var main = root.querySelector('.m-main');
    if (main && !main.querySelector('.helper-note')) main.insertAdjacentHTML('afterbegin', '<div class="note helper-note">You are a helper in this group. On the day you can correct scores and closest to the pin, move players, change tee times and add a guest or a late player. Organizers do the rest.</div>');
  }
  function navOn(key) { return S.route === key || (key === 'league' && S.route.indexOf('league/m/') === 0) || (key === 'event' && (S.route.indexOf('event') === 0 || S.route === 'league/setup' || S.route === 'league/new')) || (key === 'home' && S.route === 'members') || ((S.route === 'scores' || S.route.indexOf('round/') === 0) && S.ev && key === (S.ev.status === 'done' ? 'results' : 'live')); }

  function shell(inner) {
    var g = S.group;
    return U.testbar() + '<header class="m-top"><div class="m-brand">' + (g && g.logo ? '<img src="' + esc(g.logo) + '" alt="" class="m-logo">' : '') + '<b>Parmate</b><span class="m-badge">Manager</span></div>' +
      '<div class="row" style="gap:14px;font-size:14px">' +
      (S.groups.length > 1 ? '<select id="grpSel" aria-label="Group">' + S.groups.map(function (x) { return '<option value="' + x._id + '"' + (x._id === S.gid ? ' selected' : '') + '>' + esc(x.name) + '</option>'; }).join('') + '</select>'
        : (g ? '<span style="border:1px solid rgba(255,255,255,.35);border-radius:8px;padding:6px 12px">' + esc(g.name) + '</span>' : '')) +
      (window.PM_CONFIG.live ? '<a href="https://play.parmate.golf/" target="_blank" rel="noopener" style="color:#fff">Parmate app</a>' : '<a href="../play/' + location.search + '" style="color:#fff">Player page</a>') +
      '<button class="btn sec" id="signOut" style="min-height:34px;padding:6px 12px">Sign out</button></div></header>' +
      '<div class="m-wrap"><nav class="m-nav" aria-label="Manager">' +
      (lgMode() ? NAV_LG : NAV).filter(function (n) { return !(isHelper() && n[0] === 'event'); }).map(function (n) { return '<a href="#' + n[0] + '" class="' + (navOn(n[0]) ? 'on' : '') + '"' + (n[0] === 'event' ? ' data-choose="all"' : '') + '>' + n[1] + '</a>'; }).join('') +
      '</nav><main class="m-main">' + (EVENT_ROUTES.test(S.route) ? eventBar() : '') + inner + '</main></div>' + (S.choose ? chooser() : '') + deleteDialog();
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
        ? '<p class="muted small" style="margin:0">Demo mode in this browser: type any name.</p><div class="field"><label for="lname">Your name</label><input id="lname" placeholder="e.g. Jan de Vries" autocomplete="name"></div><button class="btn big" id="lgo">Sign in</button>'
        : '<button class="btn sec" id="gGo">Continue with Google</button><div class="field"><label for="em">Email</label><input id="em" type="email" autocomplete="email"></div>' +
          '<div class="field"><label for="pw">Password</label><input id="pw" type="password" autocomplete="current-password"></div>' +
          '<button class="btn big" id="eGo">Sign in</button>' +
          '<div class="note col" style="gap:6px"><b>Want to start your own tournament?</b><span class="small">Parmate approves every organizer. Send a request and we get back to you.</span>' +
          '<a class="btn sec" href="https://parmate.golf/tournaments/#request" target="_blank" rel="noopener">Contact us</a></div>') +
      '</div></div></div>';
  }
  function bindSignIn() {
    if ($('#lgo')) $('#lgo').onclick = function () { var n = $('#lname').value.trim(); if (!n) return U.toast('Type your name first', true); D.auth.signInName(n); };
    if ($('#gGo')) $('#gGo').onclick = function () { D.auth.signInGoogle().catch(U.fail); };
    if ($('#eGo')) $('#eGo').onclick = function () { D.auth.signInEmail($('#em').value.trim(), $('#pw').value).catch(U.authFail); };

  }
  function courseOptions(sel) {
    return S.courseList.map(function (c) { return '<option value="' + esc(c.courseId) + '"' + (c.courseId === sel ? ' selected' : '') + '>' + esc(c.name) + (c.city ? ' · ' + esc(c.city) : '') + '</option>'; }).join('');
  }
  /** Signed in, no group yet, and not (yet) approved as organizer: nothing to do here but ask. */
  function vNoAccess() {
    var a = S.access, mail = S.user && S.user.email ? S.user.email : '';
    var body = a === 'checking' ? '<p class="muted">Checking your account…</p>'
      : a === 'unverified' ? '<h1>Confirm your email address</h1><p class="muted" style="margin:0">Before you can start a tournament, confirm <b>' + esc(mail) + '</b>. We send you an email with a link.</p>' +
          '<div class="row"><button class="btn" id="vfSend">Send the email</button><button class="btn sec" id="vfDone">I clicked the link</button></div>'
      : '<h1>Your account is not approved as organizer yet</h1><p class="muted" style="margin:0">Signed in as <b>' + esc(mail) + '</b>. Parmate approves every organizer before they can start a tournament. Already sent a request? We get back to you by email.</p>' +
          '<div class="row"><a class="btn" href="https://parmate.golf/tournaments/#request" target="_blank" rel="noopener">Request access</a><button class="btn sec" id="acAgain">Check again</button></div>' +
          '<p class="small muted" style="margin:0">Helping out in an existing group? Join it in the Parmate app with the group code, then ask its owner to make you organizer or helper under Group settings. You see the group here after that.</p>';
    return '<header class="m-top"><div class="m-brand"><b>Parmate</b><span class="m-badge">Manager</span></div><button class="btn sec" id="signOut" style="min-height:34px">Sign out</button></header>' +
      '<main style="max-width:720px;margin:0 auto;padding:28px 24px" class="col"><div class="card col">' + body + '</div></main>';
  }
  function bindNoAccess() {
    if ($('#vfSend')) $('#vfSend').onclick = function () { this.disabled = true; D.auth.sendVerify().then(function () { U.toast('Email sent. Click the link in it, then come back here.'); }).catch(U.fail); };
    if ($('#vfDone')) $('#vfDone').onclick = function () { D.auth.reload().then(function (u) { if (u) S.user = Object.assign({}, S.user, u); checkAccess(); }).catch(U.fail); };
    if ($('#acAgain')) $('#acAgain').onclick = checkAccess;
  }
  function checkAccess() { S.access = 'checking'; render(); M.organizerStatus(S.user).then(function (a) { S.access = a; render(); }); }
  function vCreate() {
    return U.testbar() + '<header class="m-top"><div class="m-brand"><b>Parmate</b><span class="m-badge">Manager</span></div><button class="btn sec" id="signOut" style="min-height:34px">Sign out</button></header>' +
      '<main style="max-width:900px;margin:0 auto;padding:28px 24px" class="col"><h1>Create your group</h1><p class="muted" style="margin:0">A group is the people you play with every month. You set it up once.</p>' +
      '<div class="card col"><div class="field"><label for="cgMe">Your name (members see this)</label><input id="cgMe" autocomplete="name" placeholder="e.g. Jan de Vries" value="' + esc(S.user.named === false ? '' : S.user.displayName || '') + '"></div></div>' +
      '<div class="card col"><div class="field"><label for="cgName">Group name</label><input id="cgName" value="The Internationals"></div>' +
      '<div class="field"><label for="cgCourse">Home course</label><select id="cgCourse">' + courseOptions('golf-amsteldijk') + '</select><span class="small muted">From the Parmate course database</span></div>' +
      '<div class="field"><label for="cgAbout">About the group (shown to players)</label><textarea id="cgAbout" rows="2">Monthly individual tournament. Trophy for the winner.</textarea></div>' +
      '<div class="field"><label>Default format</label><div class="chips" id="cgFmt"><button class="chip on" data-v="stableford">Stableford</button><button class="chip" data-v="net">Net strokeplay</button></div></div>' +
      '<div class="row"><button class="btn" id="cgGo">Create group</button></div></div>' +
      (!TT ? '</main>' : '<div class="note col"><b>Test project: quick start</b><span>Create The Internationals with 12 demo members and next month\'s event at step 1, so you can try every step right away. You are added as owner and as a playing member.</span>' +
      '<div class="row"><div class="field"><label for="dmH">Your handicap</label><input id="dmH" value="14.5" style="width:110px"></div><div class="field"><label for="dmG">Gender</label><select id="dmG"><option value="M">Man</option><option value="F">Woman</option></select></div>' +
      '<button class="btn gold" id="demoGo" style="align-self:flex-end">Load demo group</button></div></div></main>');
  }
  function bindCreate() {
    var fmt = 'stableford';
    document.querySelectorAll('#cgFmt .chip').forEach(function (b) { b.onclick = function () { fmt = b.dataset.v; document.querySelectorAll('#cgFmt .chip').forEach(function (x) { x.classList.toggle('on', x === b); }); }; });
    function withName(btn, go) {
      var n = $('#cgMe').value.trim(); if (!n) { U.toast('Fill in your name first', true); $('#cgMe').focus(); return; }
      btn.disabled = true; D.auth.setName(n).then(function () { S.user = Object.assign({}, S.user, { displayName: n, named: true }); go(); }).catch(U.fail);
    }
    $('#cgGo').onclick = function () { withName(this, function () {
      M.createGroup(S.user, { name: $('#cgName').value.trim() || 'My group', about: $('#cgAbout').value, defaultFormat: fmt, courseId: $('#cgCourse').value })
        .then(function (gid) {
          return M.addMember(gid, { id: S.user.uid, uid: S.user.uid, name: S.user.displayName || 'Organizer', hcp: 18, gender: 'M' }).then(function () { return gid; });
        }).then(function (gid) { U.toast('Group created'); localStorage.setItem('pm_gid', gid); S.created = true; return loadGroups(); }).catch(U.fail);
    }); };
    if ($('#demoGo')) $('#demoGo').onclick = function () { withName(this, function () {
      SEED.createDemo(S.user, { name: S.user.displayName, hcp: parseFloat($('#dmH').value) || 14.5, gender: $('#dmG').value })
        .then(function (gid) { U.toast('Demo group loaded'); localStorage.setItem('pm_gid', gid); S.created = true; return loadGroups(); }).catch(U.fail);
    }); };
  }

  /* ───────── A1 group home, A1b all members ───────── */
  /** Every event that is not finished: monthly events and Leagues, each with Open and Delete (organizers). */
  function currentEvents() {
    var evs = S.events.filter(function (e) { return ['draft', 'poll', 'open', 'live'].indexOf(e.status) >= 0; });
    var lgs = LGA() ? (LGA().state.leagues || []).filter(function (l) { return l.status !== 'done'; }) : [];
    if (!evs.length && !lgs.length) return '';
    var canDel = S.group && S.group.admins && ['owner', 'organizer'].indexOf(S.group.admins[S.user.uid]) >= 0;
    function row(kind, id, name, label, active) {
      return '<div class="row" style="justify-content:space-between;border-top:1px solid var(--line);padding-top:10px"><span><b style="font-weight:500">' + esc(name) + '</b> <span class="pill ' + (active ? 'gold' : 'grey') + '">' + label + '</span></span>' +
        '<span class="row" style="gap:8px"><button class="btn sec" ' + (kind === 'e' ? 'data-openev="' + id + '"' : 'data-lgopen="' + id + '"') + '>Open</button>' +
        (canDel ? '<button class="btn danger" data-delev="' + kind + ':' + id + '">Delete</button>' : '') + '</span></div>';
    }
    return '<section class="card col"><h2>Current events</h2>' +
      evs.map(function (e) { return row('e', e._id, e.name, STATUS_LABEL[e.status], e.status !== 'draft'); }).join('') +
      lgs.map(function (l) { return row('l', l._id, l.name || 'Match play League', l.status === 'playoffs' ? 'League play-offs' : 'League running', true); }).join('') + '</section>';
  }
  /** Delete with a check. An event members can already see (date poll, registration, live) or a running League gets the red warning. */
  function deleteDialog() {
    var d = S.delAsk; if (!d) return '';
    return '<div class="sheet-bg" id="delBg" style="position:fixed;inset:0;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;z-index:50;padding:16px">' +
      '<div class="card col" role="alertdialog" aria-modal="true" aria-labelledby="delT" style="max-width:440px;width:100%;' + (d.active ? 'border:2px solid var(--red)' : '') + '">' +
      (d.active ? '<h2 id="delT" style="color:var(--red)">You are about to delete an active event</h2><p style="margin:0">Are you sure you want to delete <b>' + esc(d.name) + '</b>?</p>' +
        '<p class="small muted" style="margin:0">Members can already see it. ' + (d.kind === 'l' ? 'All League matches, results and the table' : 'Its dates, registrations, flights and scores') + ' are deleted for everyone. This can\'t be undone.</p>'
        : '<h2 id="delT">Delete ' + esc(d.name) + '?</h2><p class="small muted" style="margin:0">It is a draft: members haven\'t seen it. This can\'t be undone.</p>') +
      '<div class="row" style="justify-content:flex-end;gap:8px"><button class="btn sec" id="delNo">Keep event</button><button class="btn danger" id="delYes">Delete event</button></div></div></div>';
  }
  function bindDelete() {
    document.querySelectorAll('[data-delev]').forEach(function (b) { b.onclick = function () {
      var p = b.dataset.delev.split(':'), kind = p[0], id = p[1], name, active;
      if (kind === 'e') { var e = S.events.filter(function (x) { return x._id === id; })[0]; if (!e) return; name = e.name; active = e.status !== 'draft'; }
      else { var l = (LGA().state.leagues || []).filter(function (x) { return x._id === id; })[0]; if (!l) return; name = l.name || 'Match play League'; active = true; }
      S.delAsk = { kind: kind, id: id, name: name, active: active }; render();
    }; });
    if (!$('#delYes')) return;
    var close = function () { S.delAsk = null; render(); };
    $('#delNo').onclick = close;
    $('#delBg').onclick = function (e) { if (e.target.id === 'delBg') close(); };
    $('#delYes').onclick = function () {
      var d = S.delAsk; this.disabled = true;
      (d.kind === 'e' ? M.deleteEvent(S.gid, d.id) : window.PMLeague.deleteLeague(S.gid, d.id)).then(function () {
        if (d.kind === 'e' && S.ev && S.ev._id === d.id) { S.ev = null; S.pickEid = null; }
        if (d.kind === 'l' && LGA().state.lg && LGA().state.lg._id === d.id) LGA().select(null);
        S.delAsk = null; U.toast(d.name + ' deleted'); render();
      }).catch(function (e) { S.delAsk = null; U.fail(e); render(); });
    };
  }
  function leagueCard() {
    var lg = LGA() && LGA().current(); if (!lg || lg.status === 'done') return '';
    var ms = LGA().state.matches, played = ms.filter(function (m) { return m.status === 'done'; }).length, live = ms.filter(function (m) { return m.status === 'live'; }).length;
    return '<section class="card col"><div class="row" style="justify-content:space-between"><h2>Match play League</h2><span class="pill gold">' + (lg.status === 'playoffs' ? 'play-offs' : 'running') + '</span></div>' +
      '<div style="font:600 22px Inter,sans-serif;color:var(--ink2)">' + esc(lg.name) + '</div><div class="muted small">' + U.fmtDate(lg.start) + ' to ' + U.fmtDate(lg.end) + ' · ' + played + ' matches played' + (live ? ' · ' + live + ' live now' : '') + '</div>' +
      '<div class="row"><button class="btn" data-lgopen="' + lg._id + '">Open League</button></div></section>';
  }
  function vHome() {
    var g = S.group; if (!g) return shell('<p class="muted">Loading…</p>');
    var pending = S.members.filter(function (m) { return m.status === 'pending'; });
    var approved = approvedMembers();
    var ev = S.ev, evCard;
    var next = S.events.filter(function (e) { return ['draft', 'poll', 'open', 'live'].indexOf(e.status) >= 0; });
    if (ev && next.indexOf(ev) < 0) ev = null;
    if (!ev) evCard = '<h2>Next event</h2>' + (next.length ? next.map(function (e) { return '<div class="row" style="justify-content:space-between"><span><b style="font-weight:500">' + esc(e.name) + '</b> <span class="small muted">' + STATUS_LABEL[e.status] + '</span></span><button class="btn sec" data-selev="' + e._id + '">Open</button></div>'; }).join('')
        : '<p class="muted" style="margin:0">No event planned.</p>') + '<button class="btn" data-choose="new" style="align-self:flex-start">+ New event</button>';
    else {
      var label = { draft: 'Draft · step 1', poll: 'Date poll open', open: 'Registration open', live: 'Round live' }[ev.status];
      var answered = S.avail.length, ins = S.entries.filter(function (e) { return e.answer === 'in'; }).length;
      var line = ev.status === 'draft' ? 'Not sent yet: members see nothing'
        : ev.status === 'poll' ? answered + ' of ' + approved.length + ' members answered the date poll'
        : ev.status === 'open' ? U.fmtDate(ev.date) + ' · ' + ins + (ins === 1 ? ' player in' : ' players in') : U.fmtDate(ev.date) + ' · ' + S.flights.length + ' flights';
      var pct = ev.status === 'draft' ? 0 : ev.status === 'poll' ? Math.round(answered / Math.max(1, approved.length) * 100) : ev.status === 'open' ? Math.round(ins / Math.max(1, approved.length) * 100) : 100;
      evCard = '<div class="row" style="justify-content:space-between"><h2>Next event</h2><span class="pill gold">' + label + '</span></div>' +
        '<div style="font:600 22px Inter,sans-serif;color:var(--ink2)">' + esc(ev.name) + '</div><div class="muted small">' + esc(ev.courseName || g.courseName) + ' · ' + (ev.holes || 9) + ' holes · ' +
        formatName(ev.format) + ' · ' + line + '</div><div class="bar"><i style="width:' + pct + '%"></i></div>' +
        '<div class="row"><a class="btn" href="#' + (ev.status === 'live' ? 'live' : ev.status === 'open' ? 'players' : 'event') + '">Open event</a><button class="btn sec" data-choose="new">+ New event</button></div>' +
        (next.length > 1 ? '<div class="small muted">Also in progress: ' + next.filter(function (e) { return e !== ev; }).map(function (e) { return '<button class="btn link small" data-selev="' + e._id + '">' + esc(e.name) + ' (' + STATUS_LABEL[e.status] + ')</button>'; }).join(', ') + '</div>' : '');
    }
    var preview = approved.slice(0, 8);
    return shell('<div class="m-head"><div class="row" style="gap:14px">' + (g.logo ? '<img src="' + esc(g.logo) + '" alt="' + esc(g.name) + ' logo" style="width:56px;height:56px;border-radius:12px;object-fit:cover;background:#fff">' : '') +
      '<div><h1>' + esc(g.name) + '</h1><p class="muted" style="margin:6px 0 0">' + esc(g.courseName) + ' · ' + approved.length + ' members</p></div></div>' +
      '<div class="card row" style="padding:10px 14px"><div><div class="small muted">Group code</div><div style="font:700 22px Inter,sans-serif;letter-spacing:.18em">' + esc(g.code) + '</div></div>' +
      '<button class="btn sec" id="newCode">New code</button><button class="btn sec" id="copyMsg">Copy invite</button><button class="btn sec" id="mailCode">Email invite</button></div></div>' +
      '<div class="grid"><section class="card col">' + evCard + '</section>' + leagueCard() + currentEvents() +
      '<section class="card col"><div class="row" style="justify-content:space-between"><h2>Join requests</h2><span class="pill dark">' + pending.length + '</span></div>' +
      (pending.length ? pending.map(function (m) {
        return '<div class="row" style="border-top:1px solid var(--line);padding-top:10px">' + U.av(m.name) + '<div style="flex:1;min-width:120px"><b style="font-weight:500">' + esc(m.name) + '</b><div class="small muted">HCP ' + m.hcp + ' · ' + (m.gender === 'F' ? 'woman' : 'man') + '</div></div>' +
          '<button class="btn" data-approve="' + m._id + '">Approve</button><button class="btn danger" data-decline="' + m._id + '">Decline</button></div>';
      }).join('') : '<p class="muted small" style="margin:0">No open requests. Players join with the code under Menu › Tournaments.</p>') + '</section></div>' +
      '<section class="card"><div class="row" style="justify-content:space-between;margin-bottom:8px"><h2>Members</h2><span class="muted small">' + approved.length + ' approved</span></div>' +
      '<div class="scroll"><table class="t"><thead><tr><th scope="col" style="width:46%">Member</th><th scope="col" style="width:18%">HCP</th><th scope="col" style="width:18%">Gender</th><th scope="col" style="width:18%">Account</th></tr></thead><tbody>' +
      preview.map(function (m) { return '<tr><th scope="row" style="font-weight:500">' + esc(m.name) + '</th><td>' + m.hcp + '</td><td>' + (m.gender === 'F' ? 'Woman' : 'Man') + '</td><td class="muted">' + (m.uid ? 'Parmate app' : 'demo data') + '</td></tr>'; }).join('') +
      '</tbody></table></div><a href="#members" style="display:inline-block;margin-top:12px;font-weight:500">All members (' + approved.length + ')</a>' +
      (TT && S.members.filter(function (m) { return m.demo && m.status === 'approved'; }).length < 12 ? '<div class="row" style="margin-top:12px"><button class="btn gold" id="demoMembers">Test: add 12 demo members</button></div>' : '') +
      '<p class="small muted" style="margin:12px 0 0">Members join only through the Parmate app with the group code, and you approve them. That way every member has their own account and no one is added twice. A guest who plays one event without competing: add them on the Players page of that event.</p></section>');
  }
  function bindHome() {
    if ($('#demoMembers')) $('#demoMembers').onclick = function () { SEED.addDemoMembers(S.gid).then(function () { U.toast('12 demo members added'); }).catch(U.fail); };
    document.querySelectorAll('[data-approve]').forEach(function (b) { b.onclick = function () { M.setMemberStatus(S.gid, b.dataset.approve, 'approved').then(function () { U.toast('Approved'); }).catch(U.fail); }; });
    document.querySelectorAll('[data-decline]').forEach(function (b) { b.onclick = function () { M.setMemberStatus(S.gid, b.dataset.decline, 'declined').catch(U.fail); }; });
    if ($('#newCode')) $('#newCode').onclick = function () { if (confirm('Make a new group code? The old code stops working; approved members stay in.')) M.newCode(S.gid, S.group).then(function (c) { U.toast('New code ' + c); }).catch(U.fail); };
    var codeInvite = function () { return 'Join ' + S.group.name + ' in Parmate: open play.parmate.golf, go to Menu › Tournaments and enter code ' + S.group.code + '.'; };
    if ($('#copyMsg')) $('#copyMsg').onclick = function () { copyText(codeInvite(), 'Invite copied'); };
    if ($('#mailCode')) $('#mailCode').onclick = function () { openMail('Join ' + S.group.name + ' in Parmate', codeInvite()); };
  }

  var playedCache = null;
  /** Per member: events played and the date of the last one (concluded events only). */
  function playedStats() {
    var done = S.events.filter(function (e) { return e.status === 'done'; });
    var key = done.map(function (e) { return e._id + e.concludedAt; }).join();
    if (playedCache && playedCache.key === key) return playedCache.data;
    playedCache = { key: key, data: null };
    Promise.all(done.map(function (ev) { return D.list(M.E(S.gid, ev._id) + '/entries').then(function (l) { return { ev: ev, entries: l }; }); })).then(function (all) {
      var out = {};
      all.forEach(function (x) { x.entries.forEach(function (e) {
        if (e.answer !== 'in' || e.guest) return;
        var o = out[e._id] || (out[e._id] = { n: 0, last: '' }); o.n++; if ((x.ev.date || '') > o.last) o.last = x.ev.date || '';
      }); });
      playedCache.data = out; render();
    }).catch(U.fail);
    return null;
  }
  function vMembers() {
    var g = S.group; if (!g) return shell('');
    var stats = playedStats(), q = S.memberSearch.toLowerCase();
    var list = approvedMembers().filter(function (m) { return !q || m.name.toLowerCase().indexOf(q) >= 0; });
    return shell('<div><a href="#home">Back to group home</a><div class="m-head" style="margin-top:8px"><div><h1>All members</h1><p class="muted" style="margin:6px 0 0">' + approvedMembers().length + ' approved members of ' + esc(g.name) + '</p></div>' +
      '<div class="field" style="min-width:240px"><label for="mbSearch">Search members</label><input id="mbSearch" placeholder="Name" value="' + esc(S.memberSearch) + '"></div></div></div>' +
      '<section class="card" style="padding:8px 6px"><div class="scroll"><table class="t"><thead><tr><th scope="col" style="width:34%">Member</th><th scope="col" style="width:12%">HCP</th><th scope="col" style="width:18%">Last played</th><th scope="col" style="width:16%">Events played</th><th scope="col" style="width:20%;text-align:right">Remove</th></tr></thead><tbody>' +
      list.map(function (m) {
        var st = stats && stats[m._id], isOwner = m.uid && g.admins && g.admins[m.uid] === 'owner';
        return '<tr><th scope="row" style="font-weight:500">' + esc(m.name) + '</th><td>' + m.hcp + '</td><td class="muted">' + (stats ? (st && st.last ? new Date(st.last + 'T12:00').toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }) : 'Not yet') : '…') + '</td><td>' + (stats ? (st ? st.n : 0) : '…') + '</td>' +
          '<td style="text-align:right">' + (isOwner ? '<span class="pill dark">Owner</span>' : '<button class="btn danger" style="min-height:34px;padding:6px 12px" data-remove="' + m._id + '" aria-label="Remove ' + esc(m.name) + '">Remove</button>') + '</td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<p class="muted small" style="margin:8px 14px">Removing asks for confirmation. The member loses access to the group\'s events, but their past results stay in the season. To come back they enter the group code and you approve them again.</p></section>');
  }
  function bindMembers() {
    if ($('#mbSearch')) $('#mbSearch').oninput = function () { S.memberSearch = this.value; render(); };
    document.querySelectorAll('[data-remove]').forEach(function (b) { b.onclick = function () {
      var m = S.members.filter(function (x) { return x._id === b.dataset.remove; })[0];
      if (confirm('Remove ' + m.name + ' from ' + S.group.name + '? Past results stay in the season.')) M.removeMember(S.gid, m._id).then(function () { U.toast(m.name + ' removed'); }).catch(U.fail);
    }; });
  }

  /* ───────── A2 event: step 1 setup, step 2 dates and invitation, step 3 date and registration ───────── */
  var STEP_ROUTES = ['event/setup', 'event/dates', 'event/open'];
  function eventStep() {
    var ev = S.ev;
    if (S.route === 'event/setup') return 1; if (S.route === 'event/dates') return 2; if (S.route === 'event/open') return 3;
    if (!ev) return 0;
    return ev.status === 'draft' ? 1 : ev.status === 'poll' ? 2 : 3;
  }
  /** The event setup has three steps. Step 3 (registration) stays closed until a date is picked. */
  function stepPills(cur) {
    var ev = S.ev, names = ['Setup', 'Dates', 'Registration'], links = ['#event/setup', '#event/dates', '#event/open'];
    return '<ol aria-label="Event steps" class="steps">' + names.map(function (n, i) {
      var k = i + 1, here = k === cur, closed = k === 3 && !ev.date;
      var cls = 'step' + (closed ? ' closed' : ' done') + (here ? ' here' : '');
      if (here) return '<li><span class="' + cls + '" aria-current="step">' + k + ' ' + n + '</span></li>';
      if (closed) return '<li><span class="' + cls + '" title="Pick a date in step 2 first">' + k + ' ' + n + ' · closed</span></li>';
      return '<li><a class="' + cls + '" href="' + links[i] + '">' + k + ' ' + n + '</a></li>';
    }).join('') + '</ol>';
  }
  /** Delete a draft, or cancel an event members already know about. Live and finished rounds stay. */
  function dangerZone() {
    var ev = S.ev;
    if (ev.status === 'draft') return '<div class="danger"><span><b>Delete this draft</b><br><span class="small muted">Members never saw it. This can\'t be undone.</span></span><button class="btn danger" id="evDel">Delete draft</button></div>';
    if (ev.status === 'poll' || ev.status === 'open') return '<div class="danger"><span><b>Cancel this event</b><br><span class="small muted">Members get a message that it is cancelled. ' + (ev.status === 'open' ? 'Registrations stay with the cancelled event.' : 'Date answers stay with the cancelled event.') + '</span></span><button class="btn danger" id="evCancel">Cancel event</button></div>';
    return '';
  }
  function evHead(cur, sub) {
    return '<div class="m-head"><div><h1>' + esc(S.ev.name) + '</h1><p class="muted" style="margin:6px 0 0">' + sub + '</p></div>' + stepPills(cur) + '</div>';
  }
  function evLink() { return M.eventLink(S.gid, S.ev._id); }
  function waUrl(text) { return 'https://wa.me/?text=' + encodeURIComponent(text); }
  /** The organizer's own mail app with the invitation filled in; they add the members' addresses (best in Bcc). */
  function mailUrl(subject, text) { return 'mailto:?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(text); }
  function openMail(subject, text) { location.href = mailUrl(subject, text); }
  function copyText(t, okMsg) {
    (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { U.toast(okMsg || 'Copied'); }, function () { prompt('Copy this text', t); });
  }
  function ctpDefault(lp) {
    var p3 = C.par3Holes(lp), out = [];
    [[1, 9], [10, 18]].forEach(function (r) {
      var h = p3.filter(function (x) { return x >= r[0] && x <= r[1]; });
      if (h.length) { out.push(h[0]); if (h.length > 1) out.push(h[h.length - 1]); }
    });
    return out;
  }
  function listAnd(a) { a = (a || []).map(String); return a.length > 1 ? a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1] : a.join(''); }
  /** "9-holes" style names add nothing next to "9 holes"; named loops (Torenbaan, Geel-Rood) are kept. */
  function loopLabel(l) { return /^\d+[- ]?holes?$/i.test(String(l.name).trim()) ? l.holes + ' holes' : esc(l.name) + ', ' + l.holes + ' holes'; }
  function capText(ev) { return ev.cap != null && ev.cap !== '' ? 'Maximum Handicap Index ' + ev.cap : 'No cap'; }
  function sideText(ev) { return ((ev.ctpHoles || []).length ? 'Closest to the pin on hole' + (ev.ctpHoles.length > 1 ? 's ' : ' ') + listAnd(ev.ctpHoles) : 'No closest to the pin') + (ev.birdiePrize ? ' · birdie prize' : ''); }
  function startText(ev) { return (ev.startType === 'shotgun' ? 'Shotgun at ' : 'Tee times from ') + esc(ev.firstTee) + (ev.startType === 'shotgun' ? '' : ', every ' + (ev.interval || 10) + ' min, hole 1'); }
  function loopText(ev, lp) { return esc(ev.courseName || (S.evCourse && S.evCourse.name) || '') + ' · ' + (lp ? loopLabel(lp) + ', par ' + lp.par : (ev.holes || 9) + ' holes'); }
  function summaryBox(title, note, rows) {
    return '<div class="ok col" style="gap:10px"><div class="row" style="justify-content:space-between;align-items:baseline"><h3 style="margin:0">' + title + '</h3><span class="small muted">' + note + '</span></div>' +
      '<dl class="sum">' + rows.map(function (r) { return '<div><dt>' + r[0] + '</dt><dd>' + r[1] + '</dd></div>'; }).join('') + '</dl></div>';
  }
  function inviteMsg(ev) {
    if (ev.inviteMsg) return ev.inviteMsg;
    return ev.name + ' at ' + (ev.courseName || '') + ': ' + (ev.holes || 9) + ' holes ' + shortFormat(ev.format) +
      ((ev.ctpHoles || []).length ? ', closest to the pin on ' + listAnd(ev.ctpHoles) : '') + '. Which dates can you play?' + (ev.answerBy ? ' Answer before ' + ev.answerBy + '.' : '');
  }
  function withLink(text) {
    var l = evLink(); if (text.indexOf(l) >= 0) return text;
    // Live: on iPhone the link may open in Safari; the same event is under Menu › Tournaments (not Join game, which is for matches)
    return text + '\n' + l + (window.PM_CONFIG && window.PM_CONFIG.live ? '\nOr open the Parmate app: Menu › Tournaments (not Join game).' : '');
  }
  function fixedMsg(ev) {
    return 'Date fixed: the ' + ev.name + ' is on ' + U.fmtDate(ev.date) + ', ' + (ev.startType === 'shotgun' ? 'shotgun at ' : 'first tee ') + ev.firstTee + '.' + (ev.closesAt ? ' Register in Parmate before ' + ev.closesAt + '.' : ' Register in Parmate.');
  }

  function vEvent() {
    var ev = S.ev;
    if (!ev || S.route === 'event/new') return shell(vNoEvent());
    if (!S.evCourse) return shell('<p class="muted">Loading…</p>');
    var st = eventStep();
    return shell((st === 1 ? vSetup() : st === 2 ? vDates() : vOpen()) + dangerZone());
  }
  function vNoEvent() {
    var last = S.events.filter(function (e) { return e.status === 'done'; })[0];
    return '<h1>New event</h1><section class="card col"><p style="margin:0">Start with the setup. Members see nothing until you send the invitation in step 2. Events already in progress keep running.</p>' +
      startFrom('neFrom') + '<div class="row"><button class="btn" id="neGo">Start setup</button></div></section>' +
      (last ? '<p class="muted small">Last event: ' + esc(last.name) + (last.date ? ', ' + U.fmtDate(last.date) : '') + '. See Results.</p>' : '');
  }
  function startFrom(id) {
    var prev = S.events.filter(function (e) { return e.status !== 'cancelled' && (id === 'neFrom' || !S.ev || e._id !== S.ev._id); }).slice(0, 6);
    return '<div class="row startfrom"><span style="font-weight:500">Start from</span><select id="' + id + '" aria-label="Start from"><option value="">New event (group defaults)</option>' +
      (S.templates.length ? '<optgroup label="Templates">' + S.templates.map(function (t) { return '<option value="t:' + t._id + '">' + esc(t.name) + '</option>'; }).join('') + '</optgroup>' : '') +
      (prev.length ? '<optgroup label="Previous setup">' + prev.map(function (e) { return '<option value="e:' + e._id + '">' + esc(e.name) + '</option>'; }).join('') + '</optgroup>' : '') +
      '</select><span class="small muted">Fills in the setup. Everything stays editable.</span></div>';
  }
  function fieldsFrom(val) {
    if (!val) return {};
    var src = val[0] === 't' ? (S.templates.filter(function (t) { return 't:' + t._id === val; })[0] || {}).fields : S.events.filter(function (e) { return 'e:' + e._id === val; })[0];
    var f = {}; ['courseId', 'courseName', 'loopName', 'holes', 'format', 'startType', 'firstTee', 'interval', 'ctpHoles', 'birdiePrize', 'cap', 'flightSize']
      .forEach(function (k) { if (src && src[k] !== undefined) f[k] = src[k]; });
    return f;
  }
  function newEventName() { var m = new Date(); m.setMonth(m.getMonth() + 1); return m.toLocaleDateString('en-GB', { month: 'long' }) + ' tournament'; }

  function vSetup() {
    var ev = S.ev, lp = loop(), locked = ev.status === 'live' || ev.status === 'done';
    var p3 = lp ? C.par3Holes(lp) : [];
    var loops = S.evCourse.loops || [];
    var capOn = ev.cap != null && ev.cap !== '';
    return evHead(1, ev.status === 'draft' ? 'Step 1 · draft · members see nothing until you send the invitation' : 'Step 1 · setup · invitation already sent, changes show for members right away') +
      '<section class="card col"><h2>1 Setup</h2><div class="grid">' +
      '<div class="field"><label for="evName">Name</label><input id="evName" value="' + esc(ev.name) + '"' + (locked ? ' disabled' : '') + '></div>' +
      '<div class="field"><label for="evCourse">Course</label><select id="evCourse"' + (locked ? ' disabled' : '') + '>' + courseOptions(ev.courseId || S.group.courseId) + '</select><span class="small muted">From the Parmate course database' + (S.group.courseId === ev.courseId ? ' · home course' : '') + '</span></div>' +
      '<div class="field"><label for="evLoop">Holes</label><select id="evLoop"' + (locked ? ' disabled' : '') + '>' + loops.map(function (l) { return '<option value="' + esc(l.name) + '"' + (lp && l.name === lp.name ? ' selected' : '') + '>' + loopLabel(l).replace(', ', ' · ') + ' · par ' + l.par + '</option>'; }).join('') + '</select></div>' +
      '<div class="field"><label for="evTee">First tee time</label><input id="evTee" type="time" value="' + esc(ev.firstTee) + '"' + (locked ? ' disabled' : '') + '></div>' +
      '<div class="field"><label for="evInt">Minutes between flights</label><input id="evInt" type="number" min="5" max="20" value="' + (ev.interval || 10) + '"' + (locked ? ' disabled' : '') + '></div></div>' +
      '<div class="grid" style="border-top:1px solid var(--line);padding-top:18px">' +
      '<fieldset class="fs"><legend>Format</legend><div class="chips" data-set="format"><button class="chip' + (ev.format !== 'net' ? ' on' : '') + '" data-v="stableford">Stableford</button><button class="chip' + (ev.format === 'net' ? ' on' : '') + '" data-v="net">Net strokeplay</button></div><p class="small muted" style="margin:8px 0 0">Full playing handicap (100%). Ties: lowest handicap wins.</p></fieldset>' +
      '<fieldset class="fs"><legend>Start</legend><div class="chips" data-set="startType"><button class="chip' + (ev.startType !== 'shotgun' ? ' on' : '') + '" data-v="tee">Tee times</button><button class="chip' + (ev.startType === 'shotgun' ? ' on' : '') + '" data-v="shotgun">Shotgun</button></div><p class="small muted" style="margin:8px 0 0">' + startText(ev) + '</p></fieldset>' +
      '<fieldset class="fs"><legend>Side games</legend><div class="row" style="gap:8px"><span class="small">Closest to the pin:</span><span class="chips" id="ctp">' + p3.map(function (h) { return '<button class="chip' + ((ev.ctpHoles || []).indexOf(h) >= 0 ? ' on' : '') + '" data-h="' + h + '" aria-pressed="' + ((ev.ctpHoles || []).indexOf(h) >= 0) + '">' + h + '</button>'; }).join('') + '</span></div>' +
      '<label class="row small" style="color:var(--ink);margin-top:10px"><input type="checkbox" id="evBirdie" style="min-height:0"' + (ev.birdiePrize ? ' checked' : '') + '> Birdie prize</label></fieldset>' +
      '<fieldset class="fs"><legend>Handicap cap</legend><div class="row" style="gap:10px"><label class="row small" style="color:var(--ink)"><input type="checkbox" id="evCapOn" style="min-height:0"' + (capOn ? ' checked' : '') + '> Maximum Handicap Index</label><input id="evCap" aria-label="Maximum Handicap Index" inputmode="decimal" value="' + esc(capOn ? ev.cap : (S.group.capDefault || 36)) + '" style="width:72px"></div>' +
      '<p class="small muted" style="margin:8px 0 0">Players above the cap play off the cap on their own tee. Group default from Group settings; change it for this event only.</p></fieldset></div>' +
      '<p class="small muted" style="margin:0">Par 3s are offered for closest to the pin.' + (lp && lp.holes === 18 ? ' Members can also play only the front or back 9 (set per player under Players and handicaps); they are not ranked.' : '') + '</p>' +
      summaryBox('Summary: what the invitation will say', 'Check before you send it', [
        ['Course and holes', loopText(ev, lp)], ['Start', startText(ev)], ['Format', formatName(ev.format) + ' · full handicap · ties: lowest handicap wins'],
        ['Side games', sideText(ev)], ['Handicap cap', capText(ev)], ['Date', ev.date ? U.fmtDate(ev.date) : 'Members pick from your proposed dates in step 2']]) +
      '<div class="row" style="justify-content:flex-end"><p class="small muted" style="margin:0 auto 0 0;max-width:360px">A template keeps course, holes, format, start, side games and the handicap cap. Dates and registration are set for each event.</p>' +
      '<button class="btn sec" id="evTpl">Save as template</button><button class="btn sec" id="evSave"' + (locked ? ' disabled' : '') + '>Save draft</button><button class="btn" id="evNext">Next: dates and invitation</button></div></section>';
  }

  function calendar(ev) {
    var ym = S.calMonth || (ev.pollDates && ev.pollDates[0] ? ev.pollDates[0].slice(0, 7) : null);
    if (!ym) { var n = new Date(); n.setDate(1); n.setMonth(n.getMonth() + 1); ym = n.toISOString().slice(0, 7); }
    S.calMonth = ym;
    var y = +ym.slice(0, 4), m = +ym.slice(5, 7) - 1, first = new Date(y, m, 1), days = new Date(y, m + 1, 0).getDate();
    var lead = (first.getDay() + 6) % 7, today = new Date().toISOString().slice(0, 10), cells = '';
    for (var i = 0; i < lead; i++) cells += '<span></span>';
    for (var d = 1; d <= days; d++) {
      var iso = ym + '-' + (d < 10 ? '0' : '') + d, on = (ev.pollDates || []).indexOf(iso) >= 0, past = iso < today;
      cells += '<button data-day="' + iso + '" class="' + (on ? 'on' : '') + '"' + (past ? ' disabled' : '') + ' aria-pressed="' + on + '" aria-label="' + U.fmtDate(iso) + '">' + d + '</button>';
    }
    return '<div class="calbox"><div class="row" style="justify-content:space-between;flex-wrap:nowrap"><button class="calnav" data-cal="-1" aria-label="Previous month">‹</button>' +
      '<span style="font:600 16px Inter,sans-serif">' + first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) + '</span><button class="calnav" data-cal="1" aria-label="Next month">›</button></div>' +
      '<div class="cal" role="group" aria-label="Click dates to propose them">' + ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map(function (w) { return '<span class="wd">' + w + '</span>'; }).join('') + cells + '</div>' +
      '<p class="small muted" style="margin:0">Click a date to add it, click again to remove it.</p></div>';
  }
  function vDates() {
    var ev = S.ev, approved = approvedMembers();
    var counts = {}; S.avail.forEach(function (a) { (a.dates || []).forEach(function (d) { counts[d] = (counts[d] || 0) + 1; }); });
    var dates = (ev.pollDates || []).slice().sort();
    var best = dates.slice().sort(function (a, b) { return (counts[b] || 0) - (counts[a] || 0) || (a < b ? -1 : 1); })[0];
    var sent = ev.status !== 'draft', none = S.avail.filter(function (a) { return !(a.dates || []).length; }).length;
    var sub = sent ? 'Step 2 · invitation sent' + (ev.invitedAt ? ' ' + new Date(ev.invitedAt).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '') + (ev.answerBy ? ' · answers close ' + esc(ev.answerBy) : '')
      : 'Step 2 · pick the dates members can choose from, then send the invitation';
    var availRows = dates.map(function (d) {
      var n = counts[d] || 0, picked = ev.date === d;
      return '<tr><th scope="row" style="font-weight:' + (d === best && n ? 600 : 500) + '">' + U.fmtDate(d) + (d === best && n ? ' · most' : '') + '</th><td' + (d === best && n ? ' style="font-weight:600"' : '') + '>' + n + '</td>' +
        '<td><div class="bar"><i style="width:' + Math.round(n / Math.max(1, approved.length) * 100) + '%;' + (d === best && n ? '' : 'background:#8fbfa0') + '"></i></div></td>' +
        '<td>' + (picked ? '<span class="pill" style="font-size:14px;padding:8px 12px">✓ Picked</span>' : '<button class="btn sec" style="min-height:36px;padding:6px 12px" data-pick="' + d + '"' + (sent ? '' : ' disabled title="Send the invitation first"') + '>' + (ev.date ? 'Pick instead' : 'Pick') + '</button>') + '</td></tr>';
    }).join('');
    return evHead(2, sub) +
      '<section class="card col"><div class="row" style="justify-content:space-between"><h2>2 Dates to propose</h2><button class="btn link" id="skipPoll" aria-expanded="' + !!S.skipOpen + '">Date already known? Skip the poll</button></div>' +
      (S.skipOpen ? '<div class="ok row"><label for="skipDate" style="font-weight:500">Date of the event</label><input id="skipDate" type="date" value="' + esc(ev.date || '') + '"><button class="btn" id="skipGo">Use this date and go to registration</button>' +
        '<span class="small muted" style="flex-basis:100%">No date poll: members get the event when you open registration in step 3.</span></div>' : '') +
      '<div class="row" style="align-items:flex-start;gap:24px">' + calendar(ev) +
      '<div class="col" style="flex:1 1 240px"><span class="small muted" style="font-weight:500">' + dates.length + ' date' + (dates.length === 1 ? '' : 's') + ' members can choose from</span>' +
      '<div class="chips">' + dates.map(function (d) { return '<span class="dchip">' + U.fmtDate(d) + '<button data-undate="' + d + '" aria-label="Remove ' + U.fmtDate(d) + '">×</button></span>'; }).join('') + '</div>' +
      '<div class="field" style="max-width:280px"><label for="evAnswer">Answer by</label><input id="evAnswer" placeholder="e.g. Fri 8 Jan, 20:00" value="' + esc(ev.answerBy || '') + '"></div></div></div></section>' +
      '<section class="card col"><div class="row" style="justify-content:space-between"><h2>Invitation</h2>' + (sent ? '<span class="pill">Sent to ' + approved.length + ' members</span>' : '<span class="pill grey">Not sent yet</span>') + '</div>' +
      '<div class="grid" style="align-items:start"><div class="field"><label for="evMsg">Message (also used for WhatsApp and email)</label><textarea id="evMsg" rows="5">' + esc(inviteMsg(ev)) + '</textarea>' +
      '<span class="small muted">The link is added at the end: ' + esc(evLink()) + '</span></div>' +
      '<div class="col" style="gap:10px"><button class="btn ' + (sent ? 'sec' : '') + '" id="evSend"' + (dates.length ? '' : ' disabled') + '>' + (sent ? 'Send invitation again' : 'Send invitation') + '</button>' +
      '<button class="btn ' + (sent ? '' : 'sec') + '" id="evWa"' + (dates.length ? '' : ' disabled') + '>' + WA_ICON + 'Share on WhatsApp</button><button class="btn sec" id="evMail"' + (dates.length ? '' : ' disabled') + '>Share by email</button><button class="btn sec" id="evCopy">Copy link</button>' +
      '<p class="small muted" style="margin:0">The link opens the Parmate app on this date poll. Members sign in once; every answer is saved under their own name.</p></div></div></section>' +
      '<section class="card col"><div class="row" style="justify-content:space-between"><h2>3 Availability</h2><span class="muted small">' + S.avail.length + ' of ' + approved.length + ' answered' + (none ? ' · ' + none + ' gave no dates' : '') + ' · updates live</span></div>' +
      (ev.date ? '<div class="ok row" style="justify-content:space-between"><span>Picked date: <b>' + U.fmtDate(ev.date) + '</b> · ' + (counts[ev.date] || 0) + ' members can play. Pick another date below to change it.</span><a class="btn" href="#event/open">Continue to step 3</a></div>' : '') +
      (dates.length ? '<div class="scroll"><table class="t"><thead><tr><th scope="col" style="width:26%">Date</th><th scope="col" style="width:14%">Can play</th><th scope="col" style="width:38%">Of ' + approved.length + ' members</th><th scope="col" style="width:22%"><br></th></tr></thead><tbody>' + availRows + '</tbody></table></div>'
        : '<p class="muted" style="margin:0">Add dates in the calendar above.</p>') +
      '<div class="row" style="justify-content:space-between"><p class="small muted" style="margin:0">Members answer the poll in the Parmate app.</p>' +
      '<div class="row">' + (TT && S.members.some(function (m) { return m.demo; }) && sent ? '<button class="btn gold" id="demoPoll">Test: demo members answer</button>' : '') +
      '</div></div></section>';
  }
  var WA_ICON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 11.5a8.4 8.4 0 0 1-12.4 7.4L3 21l2.1-5.4A8.4 8.4 0 1 1 21 11.5z"/></svg>';

  /** Step 3: members register for the chosen date (I'm in / I'm not in in the Parmate app). */
  function vOpen() {
    var ev = S.ev, lp = loop(), approved = approvedMembers(), opened = ['open', 'live', 'done'].indexOf(ev.status) >= 0;
    if (!ev.date) return evHead(3, 'Step 3 · registration is closed until a date is picked') +
      '<section class="card col" style="align-items:flex-start"><span class="pill grey">Closed</span><h2>Registration opens for one date</h2><p style="margin:0">Pick the date in step 2: from the availability, or with "Date already known? Skip the poll". Then members can register here for that date.</p><a class="btn" href="#event/dates">Go to step 2: dates</a></section>';
    var counts = 0; S.avail.forEach(function (a) { if ((a.dates || []).indexOf(ev.date) >= 0) counts++; });
    var ins = S.entries.filter(function (e) { return e.answer === 'in'; }).length, outs = S.entries.filter(function (e) { return e.answer === 'out' && !e.guest; }).length;
    var none = Math.max(0, approved.length - S.entries.filter(function (e) { return !e.guest; }).length);
    var state = opened ? '<span class="pill">Open</span>' : '<span class="pill gold">Ready to open</span>';
    return evHead(3, opened ? 'Step 3 · members register for ' + U.fmtDate(ev.date) + (ev.closesAt ? ' until ' + esc(ev.closesAt) : '')
        : 'Step 3 · members can register for ' + U.fmtDate(ev.date) + ' once you open registration' + ((ev.pollDates || []).indexOf(ev.date) >= 0 && S.avail.length ? ' · ' + counts + ' said they can play' : '')) +
      '<section class="card col"><div class="row" style="justify-content:space-between"><h2>3 Registration</h2>' + state + '</div>' +
      '<p style="margin:0">Members register in the Parmate app for <b>' + U.fmtDate(ev.date) + '</b> with <b>I\'m in</b> or <b>I\'m not in</b>. No answer counts as not in. Who registered shows under Players and handicaps.</p>' +
      (opened ? '<div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr))"><div class="stat"><span class="small muted">I\'m in</span><b style="color:var(--brand)">' + ins + '</b></div><div class="stat"><span class="small muted">I\'m not in</span><b>' + outs + '</b></div><div class="stat"><span class="small muted">No answer yet</span><b>' + none + '</b></div></div>' : '') +
      '<div class="grid">' +
      '<div class="field"><label for="evDate">Date</label><input id="evDate" type="date" value="' + esc(ev.date || '') + '"' + (opened ? ' disabled' : '') + '>' + (opened ? '<span class="small muted">Fixed: members registered for this date</span>' : '') + '</div>' +
      '<div class="field"><label for="evClose">Registration closes</label><input id="evClose" placeholder="e.g. Thu 14 Jan, 20:00" value="' + esc(ev.closesAt || '') + '"' + (ev.status === 'live' || ev.status === 'done' ? ' disabled' : '') + '></div></div>' +
      summaryBox('Summary: what members will see', opened ? 'Registration is open' : 'Check before opening registration', [
        ['Course and holes', loopText(ev, lp)], ['Date and start', U.fmtDate(ev.date) + ' · ' + startText(ev)],
        ['Format', formatName(ev.format) + ' · full handicap · ties: lowest handicap wins'], ['Side games', sideText(ev)], ['Handicap cap', capText(ev)],
        ['Registration', (ev.closesAt ? 'Closes ' + esc(ev.closesAt) : 'No closing time set') + ' · no answer counts as not in'], ['Sent to', 'All ' + approved.length + ' approved members, with a notification']]) + '</section>' +
      '<section class="card col"><h2>Notification</h2><div class="msgbox">' + esc(fixedMsg(ev)) + '<br><span style="color:var(--brand)">' + esc(evLink()) + '</span></div>' +
      '<div class="row" style="justify-content:flex-end">' + (opened ? '' : '<button class="btn sec" id="evSave3">Save draft</button>') +
      '<button class="btn sec" id="evWa3">' + WA_ICON + 'Share on WhatsApp</button><button class="btn sec" id="evMail3">Share by email</button>' +
      (opened ? '' : '<button class="btn" id="evOpen">Open registration and notify</button>') + '</div></section>' +
      (opened ? '<div class="row" style="justify-content:flex-end"><a class="btn" href="#players">Go to players</a></div>' : '');
  }

  function bindEvent() {
    if ($('#neGo')) $('#neGo').onclick = function () {
      this.disabled = true;
      var f = fieldsFrom($('#neFrom').value), g = S.group;
      var base = { name: newEventName(), courseId: g.courseId, courseName: g.courseName, cap: g.capDefault != null ? g.capDefault : null };
      M.loadCourse(f.courseId || g.courseId).then(function (c) {
        var lp = M.loopOf(c, f.loopName ? f : { holes: 9 });
        return M.createEvent(S.gid, Object.assign(base, { loopName: lp.name, holes: lp.holes, ctpHoles: ctpDefault(lp) }, f));
      }).then(function (eid) { selectEvent(eid); U.toast('Draft created'); go('event/setup'); }).catch(U.fail);
    };
    if (!S.ev) return;
    var gid = S.gid, eid = S.ev._id, ev = S.ev;
    function afterRemove() { var other = S.events.filter(function (e) { return e._id !== eid && ['draft', 'poll', 'open', 'live'].indexOf(e.status) >= 0; })[0]; selectEvent(other ? other._id : null); go('home'); }
    if ($('#evDel')) $('#evDel').onclick = function () { if (confirm('Delete the draft "' + ev.name + '"? This can\'t be undone.')) M.deleteDraft(gid, eid).then(function () { U.toast('Draft deleted'); afterRemove(); }).catch(U.fail); };
    if ($('#evCancel')) $('#evCancel').onclick = function () { if (confirm('Cancel the ' + ev.name + '? Members get a message that it is cancelled.')) M.cancelEvent(gid, eid, ev).then(function () { U.toast(ev.name + ' cancelled'); afterRemove(); }).catch(U.fail); };
    function upd(p, msg) { return M.updateEvent(gid, eid, p).then(function () { if (msg) U.toast(msg); }).catch(U.fail); }
    // step 1
    if ($('#evCourse')) $('#evCourse').onchange = function () {
      M.loadCourse(this.value).then(function (c) {
        var lp = M.loopOf(c, { holes: ev.holes || 9 });
        S.evCourse = c; upd({ courseId: c.courseId, courseName: c.name, loopName: lp.name, holes: lp.holes, ctpHoles: ctpDefault(lp) });
      });
    };
    if ($('#evLoop')) $('#evLoop').onchange = function () {
      var lp = M.loopOf(S.evCourse, { loopName: this.value }); upd({ loopName: lp.name, holes: lp.holes, ctpHoles: ctpDefault(lp) });
    };
    document.querySelectorAll('[data-set] .chip').forEach(function (b) { b.onclick = function () { var p = {}; p[b.parentNode.dataset.set] = b.dataset.v; upd(p); }; });
    document.querySelectorAll('#ctp .chip').forEach(function (b) { b.onclick = function () { var h = +b.dataset.h, l = (ev.ctpHoles || []).slice(); var i = l.indexOf(h); if (i >= 0) l.splice(i, 1); else l.push(h); l.sort(function (a, c) { return a - c; }); upd({ ctpHoles: l }); }; });
    if ($('#evBirdie')) $('#evBirdie').onchange = function () { upd({ birdiePrize: this.checked }); };
    if ($('#evCapOn')) $('#evCapOn').onchange = function () { var v = parseFloat($('#evCap').value.replace(',', '.')); upd({ cap: this.checked && !isNaN(v) ? v : null }); };
    if ($('#evCap')) $('#evCap').onchange = function () { var v = parseFloat(this.value.replace(',', '.')); if (isNaN(v)) return U.toast('Not a number', true); if ($('#evCapOn').checked) upd({ cap: v }); };
    function collect1() {
      return { name: $('#evName').value.trim() || ev.name, firstTee: $('#evTee').value || '10:20', interval: +$('#evInt').value || 10 };
    }
    if ($('#evSave')) $('#evSave').onclick = function () { upd(collect1(), 'Draft saved').then(cleanAll); };
    if ($('#evNext')) $('#evNext').onclick = function () { (ev.status === 'live' || ev.status === 'done' ? Promise.resolve() : M.updateEvent(gid, eid, collect1())).then(function () { cleanAll(); go('event/dates'); }).catch(U.fail); };
    if ($('#evTpl')) $('#evTpl').onclick = function () {
      var name = prompt('Template name', (ev.holes === 18 ? 'Monthly 18 holes ' : 'Monthly 9 holes ') + shortFormat(ev.format)); if (!name) return;
      M.saveTemplate(gid, name, Object.assign({}, ev, collect1())).then(function () { U.toast('Template saved'); }).catch(U.fail);
    };
    // step 2
    document.querySelectorAll('[data-cal]').forEach(function (b) { b.onclick = function () {
      var y = +S.calMonth.slice(0, 4), m = +S.calMonth.slice(5, 7) - 1 + (+b.dataset.cal), d = new Date(y, m, 1);
      S.calMonth = d.getFullYear() + '-' + (d.getMonth() < 9 ? '0' : '') + (d.getMonth() + 1); render();
    }; });
    function setDates(l) { l = l.filter(function (x, i, a) { return a.indexOf(x) === i; }).sort(); var p = { pollDates: l }; if (ev.date && l.indexOf(ev.date) < 0 && ev.status === 'poll') p.date = ''; upd(p); }
    document.querySelectorAll('[data-day]').forEach(function (b) { b.onclick = function () {
      var d = b.dataset.day, l = (ev.pollDates || []).slice(), i = l.indexOf(d); if (i >= 0) l.splice(i, 1); else l.push(d); setDates(l);
    }; });
    document.querySelectorAll('[data-undate]').forEach(function (b) { b.onclick = function () { setDates((ev.pollDates || []).filter(function (x) { return x !== b.dataset.undate; })); }; });
    if ($('#evAnswer')) $('#evAnswer').onchange = function () { upd({ answerBy: this.value.trim() }).then(function () { clean('evAnswer'); }); };
    function msg() { var t = $('#evMsg').value.trim(); return t; }
    function saveMsg() { var t = msg(); return t && t !== inviteMsg(Object.assign({}, ev, { inviteMsg: null })) ? M.updateEvent(gid, eid, { inviteMsg: t }) : Promise.resolve(); }
    if ($('#evSend')) $('#evSend').onclick = function () {
      if (!(ev.pollDates || []).length) return U.toast('Add at least one date', true);
      saveMsg().then(function () { return M.sendInvitation(gid, eid, Object.assign({}, ev, { answerBy: $('#evAnswer').value.trim() })); })
        .then(function () { clean('evMsg'); U.toast('Invitation sent to ' + approvedMembers().length + ' members'); }).catch(U.fail);
    };
    if ($('#evMail')) $('#evMail').onclick = function () {
      saveMsg().then(function () { clean('evMsg'); openMail(ev.name + ': which dates can you play?', withLink(msg())); });
    };
    if ($('#evWa')) $('#evWa').onclick = function () {
      saveMsg().then(function () { clean('evMsg'); window.open(waUrl(withLink(msg())), '_blank', 'noopener'); });
    };
    if ($('#evCopy')) $('#evCopy').onclick = function () { copyText(evLink(), 'Link copied'); };
    document.querySelectorAll('[data-pick]').forEach(function (b) { b.onclick = function () { upd({ date: b.dataset.pick }, 'Picked ' + U.fmtDate(b.dataset.pick)); }; });
    if ($('#skipPoll')) $('#skipPoll').onclick = function () { S.skipOpen = !S.skipOpen; render(); };
    if ($('#skipGo')) $('#skipGo').onclick = function () {
      var d = $('#skipDate').value; if (!d) return U.toast('Pick the date first', true);
      var l = (ev.pollDates || []).indexOf(d) >= 0 ? ev.pollDates : (ev.pollDates || []).concat([d]).sort();
      M.updateEvent(gid, eid, { date: d, pollDates: l }).then(function () { S.skipOpen = false; cleanAll(); go('event/open'); }).catch(U.fail);
    };
    if ($('#demoPoll')) $('#demoPoll').onclick = function () { SEED.demoPoll(gid, ev, S.members).then(function () { U.toast('Demo members answered the poll'); }).catch(U.fail); };
    // step 3
    function collect3() { return { date: $('#evDate').value, closesAt: $('#evClose').value.trim() }; }
    if ($('#evSave3')) $('#evSave3').onclick = function () { upd(collect3(), 'Saved').then(cleanAll); };
    if ($('#evClose') && ['open', 'live', 'done'].indexOf(ev.status) >= 0) $('#evClose').onchange = function () { upd({ closesAt: this.value.trim() }, 'Saved').then(cleanAll); };
    if ($('#evDate')) $('#evDate').onchange = function () { if (this.value) upd({ date: this.value }).then(function () { clean('evDate'); }); };
    if ($('#evWa3')) $('#evWa3').onclick = function () { window.open(waUrl(fixedMsg(Object.assign({}, ev, collect3())) + '\n' + evLink()), '_blank', 'noopener'); };
    if ($('#evMail3')) $('#evMail3').onclick = function () { openMail(ev.name + ': registration is open', fixedMsg(Object.assign({}, ev, collect3())) + '\n' + evLink()); };
    if ($('#evOpen')) $('#evOpen').onclick = function () {
      var p = collect3(); if (!p.date) return U.toast('Pick a date first', true);
      M.updateEvent(gid, eid, Object.assign(p, { status: 'open' })).then(function () {
        return M.feed(gid, eid, 'info', 'Date fixed: ' + U.fmtDate(p.date) + '. Register now' + (p.closesAt ? ' (closes ' + p.closesAt + ')' : '') + '.');
      }).then(function () { cleanAll(); U.toast('Registration open'); go('players'); }).catch(U.fail);
    };
  }

  /* ───────── A3 players and handicaps ───────── */
  function notOpenYet(title) { return shell('<h1>' + title + '</h1><div class="note">Fix the date and open registration first (Event: dates and setup, step 3).</div>'); }
  function vPlayers() {
    var ev = S.ev; if (!ev || ev.status === 'draft' || ev.status === 'poll') return notOpenYet('Players and handicaps');
    var loopX = loop(), opts = scoreOpts(), approved = approvedMembers(), is18 = loopX && loopX.holes === 18;
    var byId = {}; S.entries.forEach(function (e) { byId[e._id] = e; });
    var ins = S.entries.filter(function (e) { return e.answer === 'in'; }), outs = S.entries.filter(function (e) { return e.answer === 'out' && !e.guest; });
    var none = approved.filter(function (m) { return !byId[m._id]; }), guests = ins.filter(function (e) { return e.guest; });
    var nines = ins.filter(function (e) { return is18 && e.nine; });
    var locked = ev.handicapsLocked;
    function teeSel(e) {
      var list = loopX ? (e.gender === 'F' ? loopX.women : loopX.tees) : [], cur = loopX ? C.teeFor(loopX, e.gender, e.tee) : null;
      return '<select data-tee="' + e._id + '" aria-label="Tee for ' + esc(e.name) + '"' + (locked ? ' disabled' : '') + '>' + list.map(function (t) { return '<option' + (cur && t.label === cur.label ? ' selected' : '') + '>' + t.label + '</option>'; }).join('') + '</select>';
    }
    function holesSel(e) {
      var v = e.nine || '18';
      return '<select data-nine="' + e._id + '" aria-label="Holes for ' + esc(e.name) + '"' + (v !== '18' ? ' class="hi"' : '') + (locked ? ' disabled' : '') + '>' +
        [['18', '18 holes'], ['front', 'Front 9'], ['back', 'Back 9']].map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === v ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>';
    }
    var empty = '<td></td><td></td>' + (is18 ? '<td></td>' : '') + '<td></td>';
    var rows = ins.map(function (e) {
      var t = loopX ? C.playerTotals(e, loopX, null, opts) : null;
      return '<tr><th scope="row" style="font-weight:500">' + esc(e.name) + (e.guest ? ' <span class="pill grey">GUEST</span>' : '') + (t && t.nine ? '<span class="small" style="display:block;color:var(--goldink);font-weight:400">' + (t.nine === 'back' ? 'Back 9, joins at hole 10' : 'Front 9') + ': not ranked</span>' : '') + '</th><td><span class="pill">In</span></td>' +
        '<td><input id="hcp-' + esc(e._id) + '" data-hcp="' + e._id + '" aria-label="Handicap index for ' + esc(e.name) + '" value="' + e.hcp + '" style="width:80px"' + (locked ? ' disabled' : '') + '>' + (t && t.capped != null ? '<span class="small" style="display:block;color:var(--goldink)">plays off ' + t.index + ' (cap)</span>' : '') + '</td>' +
        '<td><label class="row small" style="color:var(--ink)"><input type="checkbox" data-chk="' + e._id + '"' + (e.checked ? ' checked' : '') + (locked ? ' disabled' : '') + ' style="min-height:0"> checked</label></td>' +
        '<td>' + teeSel(e) + '</td>' + (is18 ? '<td>' + holesSel(e) + '</td>' : '') + '<td style="font-weight:600">' + (t && t.ph != null ? t.ph : '') + '</td><td><button class="btn link" style="color:var(--red)" data-out="' + e._id + '"' + (locked ? ' disabled' : '') + '>Remove</button></td></tr>';
    }).join('') + outs.map(function (e) {
      return '<tr><th scope="row" style="font-weight:500;color:var(--muted)">' + esc(e.name) + '</th><td><span class="pill grey">Not in</span></td><td class="muted">' + e.hcp + '</td>' + empty + '<td><button class="btn link" data-in="' + e._id + '">Add as in</button></td></tr>';
    }).join('') + none.map(function (m) {
      return '<tr><th scope="row" style="font-weight:500;color:var(--muted)">' + esc(m.name) + '</th><td><span class="pill grey" style="background:#fff;border:1px dashed var(--line2)">No answer</span></td><td class="muted">' + m.hcp + '</td>' + empty + '<td><button class="btn link" data-add="' + m._id + '">Add as in</button></td></tr>';
    }).join('');
    var demoBtn = TT && S.members.some(function (m) { return m.demo; }) && ev.status === 'open' ? '<button class="btn gold" id="demoAns">Test: demo members answer</button>' : '';
    return shell('<div class="m-head"><div><h1>Players and handicaps</h1><p class="muted" style="margin:6px 0 0">' + esc(ev.name) + ' · ' + U.fmtDate(ev.date) + ' · ' + (loopX ? loopX.holes : 9) + ' holes' + (ev.closesAt ? ' · registration closes ' + esc(ev.closesAt) : '') + '</p></div>' +
      '<div class="row">' + demoBtn + '<button class="btn ' + (locked ? 'sec' : 'gold') + '" id="lock">' + (locked ? 'Unlock handicaps' : 'Lock handicaps') + '</button></div></div>' +
      '<div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr))"><div class="stat"><span class="small muted">I\'m in</span><b style="color:var(--brand)">' + (ins.length - guests.length) + '</b></div>' +
      (is18 ? '<div class="stat"><span class="small muted">Playing 9 holes</span><b>' + nines.length + '</b></div>' : '') +
      '<div class="stat"><span class="small muted">I\'m not in</span><b>' + outs.length + '</b></div><div class="stat"><span class="small muted">No answer (counts as not in)</span><b>' + none.length + '</b></div>' +
      '<div class="stat"><span class="small muted">Guests</span><b>' + guests.length + '</b></div></div>' +
      (locked ? '<div class="ok">Handicaps are locked for this round. Playing handicaps follow the WHS formula for ' + (loopX ? loopX.holes : 9) + ' holes' + (opts.cap != null ? ', with a maximum Handicap Index of ' + opts.cap : '') + '.</div>' : '') +
      '<section class="card" style="padding:8px 6px"><div class="scroll"><table class="t"><thead><tr><th scope="col" style="width:20%">Player</th><th scope="col" style="width:9%">Answer</th><th scope="col" style="width:14%">HCP index</th>' +
      '<th scope="col" style="width:13%">Golf.nl</th><th scope="col" style="width:12%">Tee</th>' + (is18 ? '<th scope="col" style="width:13%">Holes</th>' : '') + '<th scope="col" style="width:9%">Playing HCP</th><th scope="col" style="width:10%"><br></th></tr></thead><tbody>' + rows + '</tbody></table></div></section>' +
      (is18 ? '<section class="note col" style="gap:6px"><b>Playing 9 holes in an 18-hole event</b><span>Front 9 or Back 9 gives the WHS 9-hole playing handicap on the player\'s own tee: half the index, rounded to one decimal. Strokes go to the hardest of their 9 holes by the 18-hole stroke index.</span>' +
        '<span>9-hole players appear in their own list, not ranked: they can\'t finish 1st or 2nd. They do play for closest to the pin and the birdie prize on their holes. A Back 9 player joins their flight at hole 10.</span></section>' : '') +
      '<p class="muted small" style="margin:0">Handicaps come from the player or their Parmate profile. Change one to match Golf.nl; on the morning of the event, Lock handicaps fixes them for the round. Guests are scored but never win a prize.' + (opts.cap != null ? ' Handicap cap for this event: ' + opts.cap + '.' : '') + '</p>' +
      '<section class="card col"><h2>Add a guest</h2><p class="muted small" style="margin:0">Guests play with you and get a score, but don\'t compete for the main prize or the side games (closest to the pin, birdie prize) and don\'t count in the season. They don\'t need the app.</p>' +
      '<div class="row"><input id="gN" placeholder="Name" style="flex:1;min-width:140px"><input id="gH" placeholder="HCP" style="width:90px"><select id="gG"><option value="M">Man</option><option value="F">Woman</option></select><button class="btn sec" id="gGo">Add guest</button></div></section>' +
      '<div class="row" style="justify-content:flex-end"><a class="btn" href="#flights">Next: flights</a></div>');
  }
  function bindPlayers() {
    if (!S.ev) return; var gid = S.gid, eid = S.ev._id;
    document.querySelectorAll('[data-hcp]').forEach(function (i) { i.onchange = function () { var v = parseFloat(i.value.replace(',', '.')); if (isNaN(v)) return U.toast('Not a number', true); M.updateEntry(gid, eid, i.dataset.hcp, { hcp: v }).then(function () { clean(i.id); }).catch(U.fail); }; });
    document.querySelectorAll('[data-chk]').forEach(function (i) { i.onchange = function () { M.updateEntry(gid, eid, i.dataset.chk, { checked: i.checked }).catch(U.fail); }; });
    document.querySelectorAll('[data-tee]').forEach(function (i) { i.onchange = function () { M.updateEntry(gid, eid, i.dataset.tee, { tee: i.value }).catch(U.fail); }; });
    document.querySelectorAll('[data-nine]').forEach(function (i) { i.onchange = function () { M.updateEntry(gid, eid, i.dataset.nine, { nine: i.value === '18' ? null : i.value }).catch(U.fail); }; });
    document.querySelectorAll('[data-out]').forEach(function (b) { b.onclick = function () { M.removeEntry(gid, eid, b.dataset.out).catch(U.fail); }; });
    document.querySelectorAll('[data-in]').forEach(function (b) { b.onclick = function () { M.updateEntry(gid, eid, b.dataset.in, { answer: 'in' }).catch(U.fail); }; });
    document.querySelectorAll('[data-add]').forEach(function (b) { b.onclick = function () { var m = S.members.filter(function (x) { return x._id === b.dataset.add; })[0]; M.answer(gid, eid, m, 'in').catch(U.fail); }; });
    if ($('#gGo')) $('#gGo').onclick = function () { var n = $('#gN').value.trim(), h = parseFloat($('#gH').value.replace(',', '.')); if (!n || isNaN(h)) return U.toast('Fill in name and handicap', true); M.addGuest(gid, eid, { name: n, hcp: h, gender: $('#gG').value }).then(function () { U.toast('Guest added'); clean('gN', 'gH'); }).catch(U.fail); };
    if ($('#lock')) $('#lock').onclick = function () { M.updateEvent(gid, eid, { handicapsLocked: !S.ev.handicapsLocked }).catch(U.fail); };
    if ($('#demoAns')) $('#demoAns').onclick = function () { SEED.demoAnswers(gid, S.ev, S.members).then(function () { U.toast('Demo members answered'); }).catch(U.fail); };
  }
  /* ───────── A4 flights ───────── */
  var MAX_FLIGHT = 5;
  function teeShort(e) { var lp = loop(), t = lp ? C.teeFor(lp, e.gender, e.tee) : null; return t ? esc(t.label) : ''; }
  function vFlights() {
    var ev = S.ev; if (!ev || ev.status === 'draft' || ev.status === 'poll') return notOpenYet('Flights');
    var ins = S.entries.filter(function (e) { return e.answer === 'in'; });
    var byId = {}; S.entries.forEach(function (e) { byId[e._id] = e; });
    var editable = ev.status === 'open';
    var anyScores = S.scores.some(function (sc) { return Object.keys(sc.h || {}).length; });
    var cards = S.flights.map(function (f) {
      var editing = editable && S.editTime === f._id;
      return '<section class="flight" data-fid="' + f._id + '" aria-label="Flight ' + f.no + '"><header>' +
        (editing ? '<span class="row" style="gap:6px;flex-wrap:nowrap"><input id="ftTime" type="time" value="' + esc(f.time) + '" aria-label="Tee time of flight ' + f.no + '" style="min-height:36px;padding:4px 8px;width:110px"><button class="btn" style="min-height:36px;padding:4px 10px" data-savetime="' + f._id + '">Save</button></span>'
          : '<span class="row" style="gap:2px;flex-wrap:nowrap"><b style="font:700 18px Inter,sans-serif">' + esc(f.time) + '</b>' + (editable ? '<button class="pencil" data-edittime="' + f._id + '" aria-label="Edit tee time of flight ' + f.no + '"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg></button>' : '') + '</span>') +
        '<span class="small">Flight ' + f.no + ' · hole ' + f.startHole + (f.customTime ? ' · own time' : '') + '</span></header><ul>' +
        f.entryIds.map(function (id) {
          var e = byId[id] || { name: id, hcp: '' };
          var open = editable && S.moveOpen === id;
          return '<li data-eid="' + id + '"' + (editable ? ' class="dragitem"' : '') + '><span class="grip" aria-hidden="true">⋮⋮</span>' +
            '<span style="flex:1;min-width:70px">' + esc(e.name) + (e.guest ? ' <span class="small muted">guest</span>' : '') + '</span>' +
            '<span class="small muted" style="text-align:right">' + (typeof e.hcp === 'number' ? e.hcp.toFixed(1) : esc(e.hcp)) + ' · ' + teeShort(e) + (e.nine ? ' · ' + (e.nine === 'back' ? 'back 9 from hole 10' : 'front 9') : '') + '</span>' +
            (editable ? '<button class="movebtn" data-moveopen="' + id + '" aria-expanded="' + open + '" aria-label="Move ' + esc(e.name) + ' to another flight">Move</button>' : '') + '</li>' +
            (open ? '<li class="movemenu" role="group" aria-label="Move ' + esc(e.name) + ' to"><span class="small muted">Move to</span>' + S.flights.filter(function (x) { return x._id !== f._id; }).map(function (x) {
              var full = x.entryIds.length >= MAX_FLIGHT;
              return '<button class="chip" data-moveto="' + x._id + '" data-mid="' + id + '"' + (full ? ' disabled title="Full"' : '') + '>Flight ' + x.no + ' · ' + esc(x.time) + (full ? ' (full)' : '') + '</button>';
            }).join('') + '</li>' : '');
        }).join('') + '</ul><div class="small muted" style="padding:0 16px 12px">' + (f.scorerName ? 'Scorer: ' + esc(f.scorerName) : 'No scorer yet: a player offers in the app') + '</div></section>';
    }).join('');
    var sub = ins.length + ' players · ' + (!S.flights.length ? 'not drawn yet' : ev.flightsPublished ? 'published' + (ev.status === 'live' ? ', round live' : '') : 'drawn at random · drag a name to move it · not yet published');
    var controls = editable
      ? '<div class="field"><label for="flFirst">First tee</label><input id="flFirst" type="time" value="' + esc(ev.firstTee) + '" style="width:120px"></div>' +
        '<div class="field"><label for="flGap">Minutes between</label><input id="flGap" type="number" min="1" max="30" step="1" inputmode="numeric" value="' + (ev.interval || 10) + '" style="width:100px"></div>' +
        '<div class="field"><label for="fSize">Players per flight</label><select id="fSize">' + [2, 3, 4].map(function (n) { return '<option' + (n === Math.min(4, ev.flightSize || 4) ? ' selected' : '') + '>' + n + '</option>'; }).join('') + '</select></div>' +
        '<button class="btn sec" id="fDraw" style="align-self:flex-end">' + (S.flights.length ? 'Draw again' : 'Draw random flights') + '</button>' +
        (S.flights.length ? '<button class="btn" id="fPub" style="align-self:flex-end">Publish flights</button>' : '')
      : ev.status === 'live' ? '<span class="pill" style="align-self:center">Published</span><button class="btn sec" id="fUnpub">Unpublish flights</button>' : '<span class="pill grey">Round concluded</span>';
    return shell('<div class="m-head"><div><h1>Flights</h1><p class="muted" style="margin:6px 0 0">' + sub + '</p></div><div class="row" style="align-items:flex-end">' + controls + '</div></div>' +
      (editable && S.flights.length ? '<div class="ok">Drag a name onto another flight, or use Move. Publishing locks the handicaps and starts the round.</div>' : '') +
      (ev.status === 'live' ? '<div class="note">Flights are published and the round is live, so they can\'t be changed. Need a last change? Unpublish the flights, change players or flights, then publish again.' + (anyScores ? ' Scores already entered stay.' : '') + '</div>' : '') +
      (S.flights.length ? '' : '<div class="note">Flights are drawn at random from the players who are in. Afterwards you can drag a name to another flight.</div>') +
      requestsBox(ev, ins, editable) +
      '<div class="grid">' + cards + '</div>' +
      (S.flights.length ? '<p class="muted small" style="margin:0">Tee times fill in from the first tee and the minutes between flights. Use the pencil to change the time of a flight: the flights after it move along with the same minutes between them, the flights before it keep theirs.</p>' +
        '<p class="muted small" style="margin:0">No scorer is set here: on the day, a player in each flight offers to score in the app, and any flight member can take over.</p>' : ''));
  }
  /** Requests come to the admin in person (e.g. "can I go out first?"); only the admin notes them. */
  function requestsBox(ev, ins, editable) {
    var reqs = ins.filter(function (e) { return e.request; }), last = S.flights.length ? S.flights[S.flights.length - 1] : null;
    var word = { first: 'the first flight', last: 'the last flight' };
    function met(e) {
      if (!S.flights.length) return null;
      var f = e.request === 'first' ? S.flights[0] : last; return f && f.entryIds.indexOf(e._id) >= 0;
    }
    var lines = reqs.map(function (e) {
      var m = met(e);
      return '<div class="row" style="justify-content:space-between;flex-wrap:nowrap"><span>' + (m === null ? '' : m ? '<b style="color:var(--brand)">Request met:</b> ' : '<b style="color:var(--red)">Not met:</b> ') +
        esc(e.name) + ' asked for ' + word[e.request] + '.</span>' + (editable ? '<button class="btn link" style="color:var(--red)" data-unreq="' + e._id + '">Remove</button>' : '') + '</div>';
    }).join('');
    var free = ins.filter(function (e) { return !e.request; });
    return '<section class="note col" style="gap:8px"><b>Requests</b>' + (lines || '<span>No requests. Players ask you in person; you note them here and the draw takes them into account.</span>') +
      (editable ? '<div class="row" style="gap:8px"><select id="rqWho" aria-label="Player"><option value="">Choose a player</option>' + free.map(function (e) { return '<option value="' + e._id + '">' + esc(e.name) + '</option>'; }).join('') + '</select>' +
        '<select id="rqWhat" aria-label="Request"><option value="first">First flight</option><option value="last">Last flight</option></select><button class="btn sec" id="rqGo">Add request</button></div>' : '') +
      (S.flights.length ? '<span class="small">Publishing sends every player a notification with their tee time.</span>' : '') + '</section>';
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
    if ($('#flFirst')) $('#flFirst').onchange = function () {
      var v = this.value; if (!v) return;
      M.updateEvent(gid, S.ev._id, { firstTee: v }).then(function () { return M.retime(gid, Object.assign({}, S.ev, { firstTee: v }), S.flights); }).then(function () { clean('flFirst'); U.toast('Tee times updated'); }).catch(U.fail);
    };
    if ($('#flGap')) $('#flGap').onchange = function () {
      var v = +this.value; if (!v || v < 1) return U.toast('Fill in the minutes between flights', true);
      M.updateEvent(gid, S.ev._id, { interval: v }).then(function () { return M.retime(gid, Object.assign({}, S.ev, { interval: v }), S.flights); }).then(function () { clean('flGap'); U.toast('Tee times updated'); }).catch(U.fail);
    };
    document.querySelectorAll('[data-edittime]').forEach(function (b) { b.onclick = function () { S.editTime = b.dataset.edittime; render(); setTimeout(function () { var i = $('#ftTime'); if (i) i.focus(); }, 30); }; });
    document.querySelectorAll('[data-savetime]').forEach(function (b) { b.onclick = function () {
      var v = $('#ftTime').value; if (!v) return;
      M.setFlightTime(gid, S.ev, S.flights, b.dataset.savetime, v).then(function () { S.editTime = null; clean('ftTime'); U.toast(S.ev.startType === 'shotgun' ? 'Tee time changed' : 'Tee time changed; the flights after it moved along'); }).catch(U.fail);
    }; });
    if ($('#rqGo')) $('#rqGo').onclick = function () {
      var id = $('#rqWho').value; if (!id) return U.toast('Choose a player first', true);
      clean('rqWho'); M.updateEntry(gid, S.ev._id, id, { request: $('#rqWhat').value }).then(function () { U.toast(S.flights.length ? 'Request noted: draw again or move the player to meet it' : 'Request noted: the draw will take it into account'); }).catch(U.fail);
    };
    document.querySelectorAll('[data-unreq]').forEach(function (b) { b.onclick = function () { M.updateEntry(gid, S.ev._id, b.dataset.unreq, { request: null }).catch(U.fail); }; });
    if ($('#fUnpub')) $('#fUnpub').onclick = function () {
      var n = S.scores.filter(function (sc) { return Object.keys(sc.h || {}).length; }).length;
      if (!confirm('Unpublish the flights? The round stops being live until you publish again.' + (n ? ' Scores already entered stay.' : ''))) return;
      M.unpublishFlights(gid, S.ev._id).then(function () { return M.feed(gid, S.ev._id, 'info', 'Flights are being changed. You get a new notification when they are published again.'); })
        .then(function () { U.toast('Flights unpublished: you can change them now'); }).catch(U.fail);
    };
    if ($('#fPub')) $('#fPub').onclick = function () {
      M.publishFlights(gid, S.ev._id).then(function () { return M.feed(gid, S.ev._id, 'info', 'Flights published. Good luck!'); })
        .then(function () { U.toast('Flights published'); go('live'); }).catch(U.fail);
    };
  }


  /* ───────── A5 live, A6 results ───────── */
  function uidNames() { var n = {}; S.entries.forEach(function (e) { if (e.uid) n[e.uid] = e.name; }); Object.keys((S.group && S.group.adminNames) || {}).forEach(function (u) { n[u] = n[u] || S.group.adminNames[u]; }); return n; }
  /** Holes entered by someone other than the flight's scorer: "hole 5 by Marc S." */
  function editedText(r) {
    var f = S.flights.filter(function (x) { return x._id === r.flightId; })[0], names = uidNames(), out = [];
    Object.keys(r.fix || {}).forEach(function (h) { var x = r.fix[h]; out.push('hole ' + h + (x.from == null ? '' : ', was ' + (x.from === 0 ? 'picked up' : x.from)) + ', by ' + x.name); });
    if (!f || !f.scorerUid) return out.join('; ');
    Object.keys(r.by || {}).forEach(function (h) { if (r.fix && r.fix[h]) return; var u = r.by[h]; if (u && u !== f.scorerUid && names[u]) out.push('hole ' + h + ' by ' + names[u]); });
    return out.join('; ');
  }
  function boardHtml(b, fmt, showEdited) {
    var cols = '<th scope="col" style="width:8%">Pos</th><th scope="col" style="width:' + (showEdited ? 26 : 32) + '%">Player</th><th scope="col" style="width:9%">HCP</th><th scope="col" style="width:8%">Thru</th><th scope="col" style="width:11%">Points</th><th scope="col" style="width:11%">Net</th><th scope="col" style="width:10%">Strokes</th>' + (showEdited ? '<th scope="col" style="width:17%">Edited</th>' : '');
    function row(r, pos) {
      var ed = showEdited ? editedText(r) : '';
      return '<tr><td style="font-weight:700;color:' + (pos && pos <= 3 ? 'var(--brand)' : 'inherit') + '">' + (pos || '-') + '</td><th scope="row" style="font-weight:500">' + (showEdited ? '<a href="#round/' + encodeURIComponent(r.id) + '">' + esc(r.name) + '</a>' : esc(r.name)) + (r.guest ? ' <span class="small muted">guest, no prize</span>' : '') +
        (r.totals.capped != null ? ' <span class="small" style="color:var(--goldink);font-weight:400">capped from ' + r.totals.capped + '</span>' : '') + (r.nine ? ' <span class="small muted" style="font-weight:400">' + (r.nine === 'back' ? 'Back 9' : 'Front 9') + '</span>' : '') + '</th>' +
        '<td>' + r.hcp + '</td><td>' + (r.totals.complete ? 'F' : r.totals.thru) + '</td><td style="font-weight:' + (fmt === 'stableford' ? 700 : 400) + '">' + r.totals.points + '</td><td style="font-weight:' + (fmt === 'net' ? 700 : 400) + '">' + C.fmtToPar(r.totals.netToPar) + '</td><td>' + (r.totals.gross || '') + (r.totals.pickups ? '<span class="small muted" style="display:block;white-space:nowrap">' + r.totals.pickups + ' picked up</span>' : '') + '</td>' +
        (showEdited ? '<td class="small" style="color:' + (ed ? 'var(--goldink)' : 'var(--muted)') + '">' + (ed || '-') + '</td>' : '') + '</tr>';
    }
    var waiting = b.waiting.map(function (r) { return '<tr><td class="muted">-</td><th scope="row" style="font-weight:500;color:var(--muted)">' + esc(r.name) + (r.nine ? ' <span class="small" style="font-weight:400">' + (r.nine === 'back' ? 'Back 9' : 'Front 9') + '</span>' : '') + '</th><td>' + r.hcp + '</td><td class="muted">-</td><td></td><td></td><td></td>' + (showEdited ? '<td></td>' : '') + '</tr>'; }).join('');
    var main = '<div class="scroll"><table class="t"><thead><tr>' + cols + '</tr></thead><tbody>' + b.ranked.map(function (r) { return row(r, r.pos); }).join('') + (b.nines && b.nines.length ? '' : waiting) + '</tbody></table></div>';
    if (!b.nines || !b.nines.length) return main;
    return '<h2 style="margin:4px 10px 8px">' + (loop() ? loop().holes : 18) + ' holes</h2>' + main +
      (waiting ? '<div class="scroll"><table class="t"><tbody>' + waiting + '</tbody></table></div>' : '') +
      '<h2 style="margin:18px 10px 4px">9 holes (not ranked)</h2><p class="small muted" style="margin:0 10px 8px">Can\'t finish 1st or 2nd. Closest to the pin and the birdie prize count on their holes, and so do birdies and pin wins in the season.</p>' +
      '<div class="scroll"><table class="t"><thead><tr>' + cols + '</tr></thead><tbody>' + b.nines.map(function (r) { return row(r, null); }).join('') + '</tbody></table></div>';
  }
  function sideGames(b) {
    var ev = S.ev, nineOf = {}; b.all.forEach(function (r) { nineOf[r.id] = r.nine; });
    var pins = (ev.ctpHoles || []).map(function (h) { var p = S.pins.filter(function (x) { return String(x._id) === String(h); })[0];
      var row = '<div class="row" style="justify-content:space-between;border-bottom:1px solid var(--line);padding:6px 0"><span>Hole ' + h + (p ? ' · ' + esc(p.name) + (nineOf[p.entryId] ? ' <span class="small" style="color:var(--goldink)">9 holes</span>' : '') + (p.fix ? ' <span class="small muted">✎ corrected</span>' : '') : '') + '</span>' +
        '<span class="row" style="gap:10px"><b>' + (p ? p.metres + ' m' : '<span class="muted" style="font-weight:400">no one yet</span>') + '</b>' + (S.pinFix === h ? '' : '<button class="btn link small" data-pinfix="' + h + '">Correct</button>') + '</span></div>';
      if (S.pinFix !== h) return row;
      var who = S.entries.filter(function (e) { return e.answer === 'in' && !e.guest; }).sort(function (x, y) { return x.name < y.name ? -1 : 1; });
      return row + '<div class="col" style="gap:8px;padding:8px 0 12px"><div class="row" style="gap:8px">' +
        '<select id="pfWho" aria-label="Player closest on hole ' + h + '">' + who.map(function (e) { return '<option value="' + e._id + '"' + (p && p.entryId === e._id ? ' selected' : '') + '>' + esc(e.name) + '</option>'; }).join('') + '</select>' +
        '<input id="pfM" inputmode="decimal" aria-label="Distance in metres" placeholder="metres" style="width:96px" value="' + (p ? p.metres : '') + '">' +
        '<button class="btn" id="pfSave">Save</button>' + (p ? '<button class="btn danger" id="pfClear">No winner</button>' : '') + '<button class="btn sec" id="pfCancel">Cancel</button></div>' +
        '<span class="small muted">The correction is kept with the old entry and shows as corrected.</span></div>'; }).join('');
    var birdies = []; b.all.forEach(function (r) { if (!r.guest) r.totals.birdies.forEach(function (h) { birdies.push(esc(r.name) + ' · hole ' + h + (r.nine ? ' <span class="small" style="color:var(--goldink)">9 holes</span>' : '')); }); });
    return '<section class="card col"><h3>Closest to the pin</h3>' + (pins || '<span class="muted small">No pin holes in this event</span>') + '</section><section class="card col"><h3>Birdies</h3>' + (birdies.length ? birdies.map(function (x) { return '<div>' + x + '</div>'; }).join('') : '<span class="muted small">None yet</span>') + '</section>';
  }
  function vLive() {
    var ev = S.ev, lp = loop(); if (!ev || ev.status !== 'live' || !lp) return shell('<h1>Live round</h1><div class="note">' + (ev && ev.status === 'done' ? 'The round is concluded. See Results.' : 'Publish the flights to start the round.') + '</div>');
    var b = board(), fmt = S.fmt || ev.format, byId = {}; b.all.forEach(function (r) { byId[r.id] = r; });
    var fl = S.flights.map(function (f) {
      var thru = Math.min.apply(null, f.entryIds.map(function (id) { var r = byId[id]; return r ? (r.nine === 'back' ? 9 + r.totals.thru : r.nine === 'front' ? (r.totals.complete ? lp.holes : r.totals.thru) : r.totals.thru) : 0; }));
      return '<div class="stat"><div style="font-weight:600">' + esc(f.time) + ' · Flight ' + f.no + '</div><div class="small ' + (f.scorerName ? 'muted' : '') + '" style="margin:4px 0 8px;' + (f.scorerName ? '' : 'color:#6b5500') + '">' +
        (f.scorerName ? 'Scorer ' + esc(f.scorerName) : 'No scorer yet') + ' · thru ' + thru + '</div><div class="bar"><i style="width:' + Math.round(thru / lp.holes * 100) + '%"></i></div></div>';
    }).join('');
    var anyDemo = TT && S.flights.some(SEED.isDemoFlight);
    var rb = { ranked: C.rank(b.ranked, fmt), nines: C.rank(b.nines, fmt).map(function (r) { r.pos = null; return r; }), waiting: b.waiting };
    return shell('<div class="m-head"><div><span class="pill">LIVE</span><h1 style="margin-top:6px">' + esc(ev.name) + '</h1><p class="muted" style="margin:6px 0 0">' + formatName(ev.format) + ' · ' + lp.holes + ' holes · ' + (ev.reopenedAt ? 'reopened for corrections' : 'concludes on its own when every flight has entered its last hole') + '</p></div>' +
      '<div class="row">' + (ev.reopenedAt ? '<button class="btn" id="closeAgain">Close round</button>' : '') + '<a class="btn sec" href="#scores">Correct a score</a>' + (anyDemo ? '<button class="btn gold" id="sim3">Test: play 3 holes for demo flights</button><button class="btn gold" id="simAll">Test: finish demo flights</button>' : '') + '<button class="btn gold" id="simReal" title="Fills only the empty holes. Scores already entered stay.">Test: finish all flights</button>' + '</div></div>' +
      (ev.reopenedAt ? '<div class="note">The round is open for corrections. Players can change the scores of their own flight in the app, and you can with Correct a score. Click Close round when the scores are right; the results and the season then update.</div>' : '') +
      '<div class="grid">' + fl + '</div><div class="row" style="align-items:flex-start;gap:20px"><section class="card" style="flex:999 1 460px;min-width:0;padding:16px 8px 8px">' +
      '<div class="chips" style="padding:0 10px 10px"><button class="chip' + (fmt === 'stableford' ? ' on' : '') + '" data-fmt="stableford">Stableford</button><button class="chip' + (fmt === 'net' ? ' on' : '') + '" data-fmt="net">Net</button></div>' +
      boardHtml(rb, fmt, false) + '</section><aside class="col" style="flex:1 1 260px">' + sideGames(b) +
      '<section class="card col"><h3>Happening now</h3>' + (S.feed.slice(0, 8).map(function (f) { return '<div class="small">' + esc(f.text) + ' <span class="muted">· ' + U.ago(f.at) + '</span></div>'; }).join('') || '<span class="muted small">Nothing yet</span>') + '</section>' +
      '<p class="small muted" style="margin:0">The leaderboard is only visible to approved members of the group, in the Parmate app.</p></aside></div>');
  }
  function bindLive() {
    document.querySelectorAll('[data-fmt]').forEach(function (b) { b.onclick = function () { S.fmt = b.dataset.fmt; render(); }; });
    if ($('#closeAgain')) $('#closeAgain').onclick = function () { M.closeAgain(S.gid, S.ev._id).then(function () { return M.feed(S.gid, S.ev._id, 'lead', 'The round is closed again. The results are up to date.'); }).then(function () { U.toast('Round closed'); go('results'); }).catch(U.fail); };
    if ($('#sim3')) $('#sim3').onclick = function () { var lp = loop(), done = 0, demoIds = {};
      S.flights.forEach(function (f) { if (SEED.isDemoFlight(f)) f.entryIds.forEach(function (id) { demoIds[id] = true; }); });
      S.scores.forEach(function (s) { if (demoIds[s._id]) done = Math.max(done, Object.keys(s.h || {}).length); }); SEED.playOtherFlights(S.gid, S.ev, lp, S.entries, S.flights, Math.min(lp.holes, done + 3), { scores: S.scores }).catch(U.fail); };
    if ($('#simReal')) $('#simReal').onclick = function () {
      if (!confirm('Test only: fill every empty hole in every flight, including flights with real players? Scores already entered stay. The round then concludes and Results and Season fill up.')) return;
      var btn = this, ev = S.ev; btn.disabled = true; btn.textContent = 'Filling in scores…';
      // One click: fill the empty holes, then finish every flight and conclude, without waiting for live updates.
      SEED.playOtherFlights(S.gid, ev, loop(), S.entries, S.flights, null, { includeReal: true, scores: S.scores })
        .then(function () { return M.finishAll(S.gid, ev._id, S.flights); })
        .then(function () { U.toast('All flights finished: the round is concluded'); go('results'); })
        .catch(function (e) { btn.disabled = false; btn.textContent = 'Test: finish all flights'; U.fail(e); });
    };
    if ($('#simAll')) $('#simAll').onclick = function () { SEED.playOtherFlights(S.gid, S.ev, loop(), S.entries, S.flights, null, { scores: S.scores }).catch(U.fail); };
  }
  function resultsText(ev, b, pr) {
    var val = function (r) { return ev.format === 'net' ? 'net ' + C.fmtToPar(r.totals.netToPar) : r.totals.points + ' points'; };
    var lines = [ev.name + ' · ' + (S.group ? S.group.name : '') + ' · ' + U.fmtDate(ev.date)];
    pr.slice(0, 3).forEach(function (r, i) { lines.push((i + 1) + '. ' + r.name + ', ' + val(r)); });
    (ev.ctpHoles || []).forEach(function (h) { var p = S.pins.filter(function (x) { return String(x._id) === String(h); })[0]; if (p) lines.push('Closest to the pin hole ' + h + ': ' + p.name + ', ' + p.metres + ' m'); });
    var bl = []; b.all.forEach(function (r) { if (!r.guest) r.totals.birdies.forEach(function (h) { bl.push(r.name + ' (' + h + ')'); }); });
    if (bl.length) lines.push('Birdies: ' + bl.join(', '));
    return lines.join('\n');
  }
  function vResults() {
    var ev = S.ev && S.ev.status === 'done' ? S.ev : null;
    if (!ev) {
      var done = S.events.filter(function (e) { return e.status === 'done'; });
      return shell('<h1>Results</h1><div class="note">' + (S.ev && S.ev.status === 'live' ? 'The ' + esc(S.ev.name) + ' is still live. Results appear here when the last flight is in.' : 'The selected event has no results yet.') + '</div>' +
        (done.length ? '<section class="card col"><h2>Concluded events</h2>' + done.map(function (e) { return '<button class="btn sec" style="justify-content:space-between" data-selev="' + e._id + '">' + esc(e.name) + (e.date ? ' · ' + U.fmtDate(e.date) : '') + '<span>Show results</span></button>'; }).join('') + '</section>' : ''));
    }
    var lp = loop(); if (!lp) return shell('<p class="muted">Loading…</p>');
    var b = board(ev), pr = M.prizeRanking(b);
    var w = pr[0], second = pr[1], val = function (r) { return ev.format === 'net' ? 'net ' + C.fmtToPar(r.totals.netToPar) : r.totals.points + ' points'; };
    var tie = w && second && (ev.format === 'net' ? w.totals.netToPar === second.totals.netToPar : w.totals.points === second.totals.points);
    return shell('<div class="m-head"><div><h1>' + esc(ev.name) + ': results</h1><p class="muted" style="margin:6px 0 0">' + U.fmtDate(ev.date) + ' · ' + lp.holes + ' holes · concluded ' + (ev.concludedAt ? new Date(ev.concludedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '') + ' · players were notified</p></div>' +
      '<div class="row"><a class="btn sec" href="#scores">Correct a score</a><button class="btn danger" id="reopen">Reopen round</button><button class="btn" id="share">Share results</button></div></div>' +
      '<div class="grid"><div class="card" style="background:var(--deep);color:#fff;border:none"><div class="small" style="color:var(--gold);font-weight:700">WINNER · TROPHY</div><div style="font:700 22px Inter,sans-serif">' + (w ? esc(w.name) : '-') + '</div><div class="small">' + (w ? val(w) : '') + '</div></div>' +
      '<div class="card"><div class="small muted" style="font-weight:700">SECOND</div><div style="font:700 22px Inter,sans-serif">' + (second ? esc(second.name) : '-') + '</div><div class="small muted">' + (second ? val(second) + (tie ? ' · lower handicap wins the tie' : '') : '') + '</div></div></div>' +
      '<div class="row" style="align-items:flex-start;gap:20px"><section class="card" style="flex:999 1 520px;min-width:0;padding:16px 8px 8px">' + boardHtml(b, ev.format, true) +
      '<p class="small muted" style="margin:8px 14px 6px">Click a name to see the scorecard per hole. Scores changed by you or by another player in the flight are listed in Edited.</p></section><aside class="col" style="flex:1 1 260px">' + sideGames(b) + '</aside></div>');
  }
  function bindResults() {
    if ($('#reopen')) $('#reopen').onclick = function () { if (confirm('Reopen the round? Players can change the scores of their own flight again, until you close the round.')) M.reopen(S.gid, S.ev._id, S.flights).then(function () { return M.feed(S.gid, S.ev._id, 'info', 'The round is open again for score corrections.'); }).then(function () { go('live'); }).catch(U.fail); };
    if ($('#share')) $('#share').onclick = function () {
      var ev = S.ev, b = board(ev), t = resultsText(ev, b, M.prizeRanking(b));
      if (navigator.share) navigator.share({ title: ev.name + ' results', text: t }).catch(function () {});
      else window.open(waUrl(t), '_blank', 'noopener');
    };
  }

  /* ───────── past events ───────── */
  var pastCache = null;
  function vPast() {
    var done = S.events.filter(function (e) { return e.status === 'done'; }), off = S.events.filter(function (e) { return e.status === 'cancelled'; });
    var key = S.gid + done.map(function (e) { return e._id + e.concludedAt + (e.correctedAt || ''); }).join();
    if (!pastCache || pastCache.key !== key) { var c = pastCache = { key: key, list: null }; M.pastEvents(S.gid, S.events).then(function (l) { c.list = l; render(); }).catch(U.fail); }
    var lgp = LGA() ? LGA().past() : [], nDone = done.length + (LGA() ? leagues().filter(function (x) { return x.status === 'done'; }).length : 0);
    var l = pastCache.list, h = '<div class="m-head"><div><h1>Past events</h1><p class="muted" style="margin:6px 0 0">' + nDone + ' concluded event' + (nDone === 1 ? '' : 's') + ', newest first</p></div></div>';
    if (!l || lgp === null) return shell(h + '<p class="muted">Loading…</p>');
    var rows = l.map(function (x) { return { at: x.ev.date || '', html: pastRow(x) }; }).concat(lgp.map(function (x) {
      var lg = x.lg;
      return { at: lg.end || '', html: '<tr><th scope="row" style="font-weight:500">' + esc(lg.name) + '<span class="small muted" style="display:block;font-weight:400">' + esc(lg.courseName || '') + '</span></th><td>' + U.fmtDate(lg.start) + ' to ' + U.fmtDate(lg.end) + ' ' + String(lg.end).slice(0, 4) + '</td><td>' + lg.holes + ' holes, match play League</td><td>' + x.players + '</td>' +
        [x.first, x.second].map(function (r) { return '<td>' + (r ? '<b style="font-weight:600">' + esc(r.name) + '</b><span class="small muted" style="display:block">' + esc(r.note) + '</span>' : '-') + '</td>'; }).join('') +
        '<td style="text-align:right"><button class="btn sec" data-lgopen="' + lg._id + '" data-to="' + (lg.playoffs && lg.playoffs.on !== false ? 'league/playoffs' : 'league') + '">Results</button></td></tr>' };
    })).sort(function (a, b) { return a.at < b.at ? 1 : -1; });
    function val(x, r) { return x.ev.format === 'net' ? 'net ' + C.fmtToPar(r.totals.netToPar) : r.totals.points + ' points'; }
    function pastRow(x) { return '<tr><th scope="row" style="font-weight:500">' + esc(x.ev.name) + '<span class="small muted" style="display:block;font-weight:400">' + esc(x.ev.courseName || '') + '</span></th><td>' + (x.ev.date ? U.fmtDate(x.ev.date) + ' ' + x.ev.date.slice(0, 4) : '-') + '</td><td>' + x.holes + ' holes, ' + formatName(x.ev.format) + '</td><td>' + x.players + '</td>' +
        [0, 1].map(function (i) { var r = x.top[i]; return '<td>' + (r ? '<b style="font-weight:600">' + esc(r.name) + '</b><span class="small muted" style="display:block">' + val(x, r) + '</span>' : '-') + '</td>'; }).join('') +
        '<td style="text-align:right"><button class="btn sec" data-results="' + x.ev._id + '">Results</button></td></tr>'; }
    return shell(h + (rows.length ? '<section class="card" style="padding:8px 6px"><div class="scroll"><table class="t"><thead><tr><th scope="col">Event</th><th scope="col">Date</th><th scope="col">Format</th><th scope="col">Players</th><th scope="col">Winner</th><th scope="col">Second</th><th scope="col"><span class="sr-only">Open</span></th></tr></thead><tbody>' +
      rows.map(function (r) { return r.html; }).join('') + '</tbody></table></div></section>'
      : '<div class="note">No concluded events yet. An event moves here when its round is finished.</div>') +
      (off.length ? '<section class="card col"><h2>Cancelled</h2>' + off.map(function (e) { return '<div>' + esc(e.name) + (e.date ? ' · ' + U.fmtDate(e.date) : '') + '</div>'; }).join('') + '</section>' : ''));
  }
  function bindPast() { bindSeason(); }

  /* ───────── A6b correct a score: the whole leaderboard as one scorecard ───────── */
  /** Scorecards of a concluded round, opened from Results: the same view the members have. */
  function vRound() {
    var ev = S.ev, lp = loop(), id = decodeURIComponent(S.route.slice(6)), back = '<a href="#results">Back to results</a>';
    if (!ev || ev.status !== 'done') return shell(back + '<h1>Scorecard</h1><div class="note">Scorecards open when the round is concluded.</div>');
    var o = lp && S.entries.length ? U.roundOf(ev, lp, board(ev), S.flights, id) : null; if (!o) return shell(back + '<p class="muted">No scorecard for this player.</p>');
    var c = U.roundCard(o);
    return shell('<div>' + back + '<h1 style="margin-top:6px">Scorecard</h1><p class="muted" style="margin:6px 0 0">' + esc(ev.name) + (o.flight ? ' · Flight ' + o.flight.no : '') + (o.rows.length > 1 ? ' · click a name to switch' : '') + '</p></div>' +
      '<div class="row" style="align-items:flex-start;gap:20px"><section class="card col" style="flex:1 1 280px">' + c.player + '</section><section class="card" style="flex:2 1 460px;min-width:0;padding:12px 8px">' + c.table + '</section></div>' + c.legend);
  }
  function vScores() {
    var ev = S.ev, lp = loop(); if (!ev || ['live', 'done'].indexOf(ev.status) < 0 || !lp) return shell('<h1>Correct a score</h1><div class="note">Scores appear here once the flights are published.</div>');
    var b = board(ev), order = b.ranked.concat(b.nines, b.waiting), fid = S.fixFlight || '', back = ev.status === 'done' ? 'results' : 'live', is18 = lp.holes === 18;
    if (fid && !S.flights.some(function (f) { return f._id === fid; })) fid = '';
    var rows = order.filter(function (r) { return !fid || r.flightId === fid; });
    function sum(a, from, to) { return a.slice(from - 1, to).reduce(function (x, y) { return x + y; }, 0); }
    function part(r, from, to) { var t = 0, any = false; for (var h = from; h <= to; h++) { var x = r.totals.perHole[h - 1]; if (x) { any = true; t += x.gross; } } return any ? t : ''; }
    function cells(fn, out, inn) { var o = ''; for (var h = 1; h <= lp.holes; h++) { o += fn(h); if (is18 && h === 9) o += out; } return o + (is18 ? inn : ''); }
    var fno = {}; S.flights.forEach(function (f) { fno[f._id] = f.no; });
    var body = rows.map(function (r) {
      var sc = S.scores.filter(function (x) { return x._id === r.id; })[0], got = (sc && sc.h) || {};
      return '<tr><td><b' + (r.pos && r.pos <= 3 ? ' style="color:var(--brand)"' : '') + '>' + (r.pos || '-') + '</b></td><th scope="row">' + esc(r.name) + '<span>Flight ' + (fno[r.flightId] || '-') + (r.guest ? ' · guest' : '') + (r.nine ? ' · ' + r.nine + ' 9' : '') + '</span></th>' +
        cells(function (h) {
          if (r.totals.holesPlayed.indexOf(h) < 0) return '<td class="off"></td>';
          var v = got[String(h)], par = lp.parPerHole[h - 1], fx = r.fix[String(h)];
          return '<td><button data-fix="' + esc(r.id) + ':' + h + '" class="' + (v == null ? 'empty' : v > 0 && v < par ? 'under' : '') + (fx ? ' fixed' : '') + '" aria-label="' + esc(r.name) + ', hole ' + h + ', ' + (v == null ? 'no score' : v === 0 ? 'picked up, counts as ' + r.totals.perHole[h - 1].gross : v) + (fx ? ', corrected' : '') + '">' + (v == null ? '+' : v === 0 ? r.totals.perHole[h - 1].gross + '<sup>P</sup>' : v) + '</button></td>';
        }, '<td class="s">' + part(r, 1, 9) + '</td>', '<td class="s">' + part(r, 10, 18) + '</td>') +
        '<td class="s">' + (r.totals.gross || '') + '</td><td class="s p">' + (r.totals.thru ? (ev.format === 'net' ? C.fmtToPar(r.totals.netToPar) : r.totals.points) : '') + '</td></tr>';
    }).join('');
    return shell('<div class="m-head"><div><a href="#' + back + '">Back to ' + (back === 'live' ? 'live round' : 'results') + '</a><h1 style="margin-top:6px">Correct a score</h1><p class="muted" style="margin:6px 0 0">' + esc(ev.name) + ' · click a score to change it. The leaderboard' + (ev.status === 'done' ? ', results and season follow' : ' follows') + ' right away.</p></div></div>' +
      '<div class="chips" role="group" aria-label="Show">' + [{ _id: '', no: 0 }].concat(S.flights).map(function (f) { return '<button class="chip' + (fid === f._id ? ' on' : '') + '" data-ff="' + f._id + '">' + (f.no ? 'Flight ' + f.no : 'All players') + '</button>'; }).join('') + '</div>' +
      '<section class="card" style="padding:8px"><div class="scroll"><table class="fixt"><thead><tr><th scope="col">Pos</th><th scope="col" class="n">Player</th>' + cells(function (h) { return '<th scope="col">' + h + '</th>'; }, '<th scope="col" class="s">Out</th>', '<th scope="col" class="s">In</th>') + '<th scope="col" class="s">Total</th><th scope="col" class="s">' + (ev.format === 'net' ? 'Net' : 'Points') + '</th></tr>' +
      '<tr class="par"><td></td><th scope="row">Par</th>' + cells(function (h) { return '<td>' + lp.parPerHole[h - 1] + '</td>'; }, '<td class="s">' + sum(lp.parPerHole, 1, 9) + '</td>', '<td class="s">' + sum(lp.parPerHole, 10, 18) + '</td>') + '<td class="s">' + lp.par + '</td><td></td></tr></thead><tbody>' + body + '</tbody></table></div></section>' +
      '<p class="small muted" style="margin:0">Circle = under par. Gold = corrected by the organizer. P = picked up: 0 points, and it counts as a net double bogey in the strokes (par + 2 + handicap strokes). During the round players see a ✎ next to a corrected score.</p>' + (S.fix ? fixSheet(lp) : ''));
  }
  function fixSheet(lp) {
    var f = S.fix, e = S.entries.filter(function (x) { return x._id === f.id; })[0]; if (!e) return '';
    var par = lp.parPerHole[f.hole - 1], keys = []; for (var i = 1; i <= 12; i++) keys.push(i);
    return '<div class="sheet-bg center" id="fixBg"><div class="sheet col" role="dialog" aria-label="Correct a score"><div class="row" style="justify-content:space-between"><h2>' + esc(e.name) + '</h2><span class="muted">Hole ' + f.hole + ' · par ' + par + '</span></div>' +
      '<div class="muted">Now: <b style="color:var(--ink)">' + (f.from == null ? 'no score' : f.from === 0 ? 'picked up' : f.from) + '</b>' + (f.v != null && f.v !== f.from ? ' · new: <b style="color:var(--brand)">' + (f.v === 0 ? 'picked up' : f.v) + '</b>' : ' · choose the right score') + '</div>' +
      '<div class="keypad" style="grid-template-columns:repeat(6,minmax(0,1fr))">' + keys.map(function (n) { return '<button data-fv="' + n + '" class="' + (f.v === n ? 'on' : '') + '"' + (n === par ? ' style="border-color:var(--brand)"' : '') + '>' + n + '</button>'; }).join('') + '</div>' +
      '<div class="row">' + (S.ev.format !== 'net' ? '<button class="btn sec" data-fv="0">Picked up</button>' : '') + '<button class="btn sec" id="fixNo" style="margin-left:auto">Cancel</button><button class="btn" id="fixYes"' + (f.v == null || f.v === f.from ? ' disabled' : '') + '>Save score</button></div></div></div>';
  }
  function bindScores() {
    document.querySelectorAll('[data-ff]').forEach(function (b) { b.onclick = function () { S.fixFlight = b.dataset.ff; render(); }; });
    document.querySelectorAll('[data-fix]').forEach(function (b) { b.onclick = function () {
      var i = b.dataset.fix.lastIndexOf(':'), id = b.dataset.fix.slice(0, i), h = +b.dataset.fix.slice(i + 1), sc = S.scores.filter(function (x) { return x._id === id; })[0], v = sc && sc.h ? sc.h[String(h)] : null;
      S.fix = { id: id, hole: h, from: v == null ? null : v, v: v == null ? null : v }; render();
    }; });
    document.querySelectorAll('[data-fv]').forEach(function (b) { b.onclick = function () { S.fix.v = +b.dataset.fv; render(); }; });
    if ($('#fixNo')) $('#fixNo').onclick = function () { S.fix = null; render(); };
    if ($('#fixBg')) $('#fixBg').onclick = function (e) { if (e.target.id === 'fixBg') { S.fix = null; render(); } };
    if ($('#fixYes')) $('#fixYes').onclick = function () {
      var f = S.fix, e = S.entries.filter(function (x) { return x._id === f.id; })[0]; this.disabled = true;
      var me = { uid: S.user.uid, displayName: ((S.group && S.group.adminNames) || {})[S.user.uid] || S.user.displayName };
      M.correctScore(S.gid, S.ev, e, f.hole, f.v, f.from, me).then(function () { S.fix = null; U.toast(e.name + ', hole ' + f.hole + ' is now ' + (f.v === 0 ? 'picked up' : f.v)); render(); }).catch(U.fail);
    };
  }

  /* ───────── A7 season, A8 settings ───────── */
  var seasonCache = null;
  var PARTS = [['place', 'Place', 'var(--brand)'], ['part', 'Taking part', '#8fbfa0'], ['holes', 'Birdies and eagles', 'var(--gold)'], ['pins', 'Closest to the pin', '#2563eb']];
  function seasonYear(done) { var y = done.map(function (e) { return (e.date || '').slice(0, 4); }).filter(Boolean).sort().pop(); return y || new Date().getFullYear(); }
  function vSeason() {
    if (!S.course) return shell('<p class="muted">Loading…</p>');
    var done = S.events.filter(function (e) { return e.status === 'done'; });
    var key = done.map(function (e) { return e._id + e.concludedAt + (e.correctedAt || ''); }).join();
    if (!seasonCache || seasonCache.key !== key) {
      seasonCache = { key: key, r: null };
      M.season(S.gid, S.course, S.events).then(function (r) { seasonCache.r = r; render(); }).catch(U.fail);
    }
    var r = seasonCache.r, year = seasonYear(done), R = M.SEASON_RULE;
    var headHtml = '<div class="m-head"><div><h1>Season ' + year + '</h1><p class="muted" style="margin:6px 0 0">After ' + done.length + ' concluded event' + (done.length === 1 ? '' : 's') + ' · ranked by season points · guests are not ranked</p></div></div>';
    if (!r) return shell(headHtml + '<p class="muted">Loading…</p>');
    var rows = r.rows, max = Math.max.apply(null, rows.map(function (x) { return x.season; }).concat([1]));
    var medal = ['#e1c245', '#c9d1cc', '#d9a77a'];
    var podium = rows.slice(0, 3).map(function (x, i) {
      return '<div class="pod pod' + (i + 1) + '"><span class="pod-rank" style="background:' + medal[i] + '">' + (i + 1) + '</span>' + U.av(x.name, 48) +
        '<div><div class="pod-name">' + esc(x.name) + '</div><div class="small muted">' + x.played + ' played · ' + x.wins + ' win' + (x.wins === 1 ? '' : 's') + '</div></div><div class="pod-pts"><b>' + x.season + '</b><span>points</span></div></div>';
    }).join('');
    function leader(label, val, fmt) {
      var best = rows.filter(function (x) { return val(x) > 0; }).sort(function (a, b) { return val(b) - val(a); })[0];
      return '<div class="stat"><span class="small muted">' + label + '</span><b>' + (best ? fmt(best) : '-') + '</b><span class="small">' + (best ? esc(best.name) : 'nobody yet') + '</span></div>';
    }
    var leaders = '<div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(170px,1fr))">' +
      leader('Most birdies', function (x) { return x.birdies + x.eagles; }, function (x) { return x.birdies + x.eagles; }) +
      leader('Most pin wins', function (x) { return x.pins; }, function (x) { return x.pins; }) +
      leader('Best average Stableford', function (x) { return x.played ? x.pts / x.played : 0; }, function (x) { return C.round1(x.pts / x.played); }) +
      leader('Most wins', function (x) { return x.wins; }, function (x) { return x.wins; }) + '</div>';
    var table = '<section class="card" style="padding:14px 8px 8px"><div class="row" style="justify-content:space-between;padding:0 10px 8px"><h2>Ranking</h2><div class="legend">' +
      PARTS.map(function (p) { return '<span><i style="background:' + p[2] + '"></i>' + p[1] + '</span>'; }).join('') + '</div></div>' +
      '<div class="scroll"><table class="t season"><thead><tr><th scope="col" style="width:6%">Pos</th><th scope="col" style="width:20%">Player</th><th scope="col" style="width:8%">Played</th><th scope="col" style="width:28%">Season points</th><th scope="col" style="width:10%">Avg Stableford</th><th scope="col" style="width:9%">Avg net</th><th scope="col" style="width:9%">Birdies</th><th scope="col" style="width:10%">Pin wins</th></tr></thead><tbody>' +
      rows.map(function (x) {
        var p = x.played, bar = PARTS.map(function (q) { var v = x.parts[q[0]]; return v ? '<i style="width:' + (v / max * 100) + '%;background:' + q[2] + '" title="' + q[1] + ': ' + v + '"></i>' : ''; }).join('');
        return '<tr><td style="font-weight:700;color:' + (x.rank <= 3 ? 'var(--brand)' : 'inherit') + '">' + x.rank + '</td><th scope="row" style="font-weight:500">' + esc(x.name) + (p ? '' : ' <span class="small" style="color:var(--goldink);font-weight:400">9 holes only</span>') + '</th><td>' + p + '</td>' +
          '<td><div class="ptsbar"><b>' + x.season + '</b><span class="stack" role="img" aria-label="' + PARTS.map(function (q) { return q[1] + ' ' + x.parts[q[0]]; }).join(', ') + '">' + bar + '</span></div></td>' +
          '<td>' + (p ? C.round1(x.pts / p) : '-') + '</td><td>' + (p ? C.fmtToPar(Math.round(x.net / p)) : '-') + '</td><td>' + (x.birdies + x.eagles + x.hios) + '</td><td>' + x.pins + '</td></tr>';
      }).join('') + '</tbody></table></div>' + (rows.length ? '' : '<p class="muted" style="padding:0 12px">No concluded events yet.</p>') + '</section>';
    var rule = '<section class="card col" style="gap:4px"><h2 style="margin-bottom:6px">Season points rule</h2>' +
      [['Places 1 to 10', R.place.join(', ')], ['Taking part', R.part], ['Birdie · eagle', R.birdie + ' · ' + R.eagle], ['Hole in one (instead of eagle)', R.hio], ['Closest to the pin', R.pin]].map(function (x, i, a) {
        return '<div class="row" style="justify-content:space-between;flex-wrap:nowrap;padding:7px 0;' + (i < a.length - 1 ? 'border-bottom:1px solid var(--line)' : '') + '"><span>' + x[0] + '</span><b style="font-weight:500;text-align:right">' + x[1] + '</b></div>'; }).join('') +
      '<p class="small muted" style="margin:6px 0 0">Guests are skipped, so members move up a place. 9-hole rounds in an 18-hole event earn birdie, eagle and pin points only.</p></section>';
    var evs = S.events.filter(function (e) { return e.status !== 'cancelled'; }).slice().reverse();
    var evList = '<section class="card col" style="gap:4px"><h2 style="margin-bottom:6px">Events this season</h2>' + (evs.length ? evs.map(function (e, i, a) {
      return '<div class="row" style="justify-content:space-between;flex-wrap:nowrap;padding:7px 0;' + (i < a.length - 1 ? 'border-bottom:1px solid var(--line)' : '') + '"><span>' + esc(e.name) + (e.date ? ' · ' + U.fmtDate(e.date) : '') + '</span>' +
        (e.status === 'done' ? '<button class="btn link" data-results="' + e._id + '">Results</button>' : '<span class="small muted">' + STATUS_LABEL[e.status] + '</span>') + '</div>'; }).join('') : '<p class="muted" style="margin:0">No events yet.</p>') + '</section>';
    return shell(headHtml + (rows.length ? '<div class="podium-row">' + podium + '</div>' + leaders : '') + table + '<div class="grid">' + rule + evList + '</div>');
  }
  function bindSeason() {
    document.querySelectorAll('[data-results]').forEach(function (b) { b.onclick = function () { selectEvent(b.dataset.results); go('results'); }; });
  }
  function vSettings() {
    var g = S.group; if (!g) return shell('');
    var withApp = S.members.filter(function (m) { return m.uid && m.status === 'approved'; });
    var role = g.admins && g.admins[S.user.uid], isOwner = role === 'owner', canEdit = role === 'owner' || role === 'organizer';
    var capOn = g.capDefault != null && g.capDefault !== '';
    return shell('<h1>Group settings</h1>' +
      '<section class="card col"><div class="row" style="justify-content:space-between"><h2>Group profile</h2><span class="small muted">Members see this in the Parmate app</span></div>' +
      '<div class="profile-grid"><div class="col" style="gap:8px"><div class="logo-slot">' + (g.logo ? '<img src="' + esc(g.logo) + '" alt="' + esc(g.name) + ' logo">' : '<span>Group logo</span>') + '</div>' +
      (canEdit ? '<label class="btn sec" for="gpLogo" style="cursor:pointer">' + (g.logo ? 'Change logo' : 'Upload logo') + '</label><input id="gpLogo" type="file" accept="image/png,image/jpeg,image/webp" class="sr-only">' +
        (g.logo ? '<button class="btn link" id="gpLogoDel" style="color:var(--red)">Remove logo</button>' : '') : '') +
      '<span class="small muted">PNG or JPG. Cropped to a square.</span></div>' +
      '<div class="col"><div class="field"><label for="gpName">Group name</label><input id="gpName" value="' + esc(g.name) + '"' + (canEdit ? '' : ' disabled') + '></div>' +
      '<div class="field"><label for="gpAbout">Description</label><textarea id="gpAbout" rows="3"' + (canEdit ? '' : ' disabled') + '>' + esc(g.about || '') + '</textarea></div>' +
      '<div class="field"><label for="gpCourse">Home course</label><select id="gpCourse"' + (canEdit ? '' : ' disabled') + '>' + courseOptions(g.courseId) + '</select><span class="small muted">Pre-filled in every new event</span></div>' +
      (canEdit ? '<div class="row" style="justify-content:flex-end"><button class="btn" id="gpSave">Save profile</button></div>' : '') + '</div></div></section>' +
      '<section class="card col"><div class="row" style="justify-content:space-between"><h2>Admins and roles</h2></div><div class="scroll"><table class="t"><thead><tr><th scope="col" style="width:30%">Person</th><th scope="col" style="width:22%">Role</th><th scope="col" style="width:48%">Can</th></tr></thead><tbody>' +
      Object.keys(g.admins || {}).map(function (uid) { var r = g.admins[uid]; return '<tr><th scope="row" style="font-weight:500">' + esc((g.adminNames || {})[uid] || uid) + '</th><td><span class="pill ' + (r === 'owner' ? 'dark' : '') + '">' + r.charAt(0).toUpperCase() + r.slice(1) + '</span></td><td class="muted">' +
        { owner: 'Everything, including admins', organizer: 'Events, players, handicaps, flights, results', helper: 'Fix scores and flights on the day' }[r] + '</td></tr>'; }).join('') + '</tbody></table></div>' +
      (isOwner ? (function () {
        var cand = withApp.filter(function (m) { return !(g.admins || {})[m.uid]; });
        return '<div class="addadmin"><h3>Add an admin</h3>' + (cand.length
          ? '<div class="addrow"><div class="field"><label for="roleWho">Member</label><select id="roleWho"><option value="">Choose a member</option>' + cand.map(function (m) { return '<option value="' + m.uid + '">' + esc(m.name) + '</option>'; }).join('') + '</select></div>' +
            '<div class="field"><label for="roleWhat">Role</label><select id="roleWhat"><option value="organizer">Organizer</option><option value="helper">Helper</option></select></div>' +
            '<button class="btn" id="roleGo">Add admin</button></div><p class="small muted" style="margin:0">Only members who use the Parmate app can become admin.</p>'
          : '<p class="small muted" style="margin:0">No other members use the Parmate app yet. Once a member joins with the group code, you can make them organizer or helper here.</p>') + '</div>';
      })() : '') + '</section>' +
      '<div class="grid"><section class="card col"><h2>Handicap cap</h2><div class="row" style="gap:10px"><label class="row small" style="color:var(--ink)"><input type="checkbox" id="gsCapOn" style="min-height:0"' + (capOn ? ' checked' : '') + (canEdit ? '' : ' disabled') + '> Maximum Handicap Index</label>' +
      '<input id="gsCap" aria-label="Maximum Handicap Index" inputmode="decimal" value="' + esc(capOn ? g.capDefault : 36) + '" style="width:72px"' + (canEdit ? '' : ' disabled') + '></div>' +
      '<p class="small muted" style="margin:0">Players above the cap play off the cap on their own tee. Pre-filled in every new event; change it per event in the setup.</p></section>' +
      '<section class="card col"><h2>Group code</h2><div style="font:700 28px Inter,sans-serif;letter-spacing:.2em">' + esc(g.code) + '</div><p class="muted small" style="margin:0">Players enter it in the Parmate app under Menu › Tournaments.</p><a href="#home">Group code and join requests</a></section>' +
      '<section class="card col"><h2>Privacy</h2><p class="muted" style="margin:0">Handicaps, scores and the leaderboard are visible to this group\'s approved members only. ' + (TT ? 'This version runs on a separate test project with test data.' : 'Members can leave the group at any time; their past results stay with the season.') + '</p></section></div>' +
      (!TT ? '' : '<section class="note row" style="justify-content:space-between"><span><b>Test: start again</b><br>Make a fresh demo group. This group stays; switch between groups at the top.</span><a class="btn gold" href="#create">New demo group</a></section>'));
  }
  /** Shrink an image to a 256 px square (centre crop) as a data URL, small enough to keep with the group. */
  function squareLogo(file) {
    return new Promise(function (resolve, reject) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        var s = Math.min(img.width, img.height), c = document.createElement('canvas'); c.width = c.height = 256;
        var ctx = c.getContext('2d'); ctx.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 256, 256);
        URL.revokeObjectURL(url);
        var png = c.toDataURL('image/png'); resolve(png.length < 180000 ? png : c.toDataURL('image/jpeg', 0.86));
      };
      img.onerror = function () { reject(new Error('Could not read this image')); };
      img.src = url;
    });
  }
  function bindSettings() {
    var g = S.group;
    if ($('#roleGo')) $('#roleGo').onclick = function () { var uid = $('#roleWho').value; if (!uid) return U.toast('Choose a member first', true); var m = S.members.filter(function (x) { return x.uid === uid; })[0]; M.setRole(S.gid, uid, m.name, $('#roleWhat').value).then(function () { U.toast('Admin added'); }).catch(U.fail); };
    if ($('#gpLogo')) $('#gpLogo').onchange = function () { var f = this.files[0]; if (!f) return; squareLogo(f).then(function (d) { return M.updateGroup(S.gid, g, { logo: d }); }).then(function () { U.toast('Logo saved'); }).catch(U.fail); };
    if ($('#gpLogoDel')) $('#gpLogoDel').onclick = function () { M.updateGroup(S.gid, g, { logo: null }).then(function () { U.toast('Logo removed'); }).catch(U.fail); };
    if ($('#gpSave')) $('#gpSave').onclick = function () {
      var cid = $('#gpCourse').value, c = S.courseList.filter(function (x) { return x.courseId === cid; })[0];
      M.updateGroup(S.gid, g, { name: $('#gpName').value.trim() || g.name, about: $('#gpAbout').value.trim(), courseId: cid, courseName: c ? c.name : g.courseName })
        .then(function () { cleanAll(); U.toast('Profile saved'); }).catch(U.fail);
    };
    function saveCap() { var v = parseFloat($('#gsCap').value.replace(',', '.')); M.updateGroup(S.gid, g, { capDefault: $('#gsCapOn').checked && !isNaN(v) ? v : null }).then(function () { cleanAll(); U.toast('Handicap cap saved'); }).catch(U.fail); }
    if ($('#gsCapOn')) $('#gsCapOn').onchange = saveCap;
    if ($('#gsCap')) $('#gsCap').onchange = function () { if ($('#gsCapOn').checked) saveCap(); };
  }

  /* ───────── render ───────── */
  var VIEWS = { home: [vHome, bindHome], members: [vMembers, bindMembers], event: [vEvent, bindEvent], 'event/setup': [vEvent, bindEvent], 'event/dates': [vEvent, bindEvent], 'event/open': [vEvent, bindEvent], 'event/new': [vEvent, bindEvent],
    players: [vPlayers, bindPlayers], flights: [vFlights, bindFlights], live: [vLive, bindLive], scores: [vScores, bindScores], results: [vResults, bindResults], past: [vPast, bindPast], season: [vSeason, bindSeason], settings: [vSettings, bindSettings] };
  /* Fields someone is typing in keep their text across live re-renders until saved. */
  var dirty = {};
  document.addEventListener('input', function (e) { var t = e.target; if (t && t.id && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && t.type !== 'checkbox' && t.type !== 'file') dirty[t.id] = t.value; }, true);
  /* While someone types, redraws wait until the field is left: a redraw halfway would save the half typed value
   * (1 instead of 15.2) and drop the rest. The member search redraws on purpose. */
  var editing = null, lateEdit = false;
  document.addEventListener('input', function (e) { var t = e.target; if (/^(INPUT|TEXTAREA)$/.test(t.tagName) && !/^(checkbox|radio|file)$/.test(t.type) && t.id !== 'mbSearch') editing = t; }, true);
  function doneEditing() { editing = null; if (lateEdit) { lateEdit = false; setTimeout(render, 0); } }
  document.addEventListener('change', doneEditing, true); document.addEventListener('focusout', doneEditing, true);
  function clean() { for (var i = 0; i < arguments.length; i++) delete dirty[arguments[i]]; }
  function cleanAll() { dirty = {}; }
  var pendingRender = false, lastRoute = null, pressed = U.holdWhilePressed(function () { render(); });
  function render() {
    if (S.dragging) { S.renderAfterDrag = true; return; }
    if (pendingRender) return; pendingRender = true;
    requestAnimationFrame(function () {
      pendingRender = false; if (pressed()) return;
      if (editing && editing.isConnected && document.activeElement === editing && S.route === lastRoute) { lateEdit = true; return; }
      if (S.route !== lastRoute) { cleanAll(); lastRoute = S.route; S.fix = null; S.choose = null; S.pinFix = null; S.delAsk = null; }
      var app = $('#app'), act = document.activeElement, focus = act && act.id, selS = act && act.selectionStart, selE = act && act.selectionEnd;
      if (!S.user) { if (!$('#lgo, #eGo')) { app.innerHTML = vSignIn(); bindSignIn(); } return; } // drawn once, so typed text is never lost
      function keepTyped() { Object.keys(dirty).forEach(function (id) { var el = document.getElementById(id); if (el && el.value !== dirty[id]) el.value = dirty[id]; }); }
      if (S.route === 'create' || !S.gid) {
        if (S.access == null) { checkAccess(); return; }
        if (S.access !== 'approved') { app.innerHTML = vNoAccess(); bindNoAccess(); bindCommon(); return; }
        app.innerHTML = vCreate(); bindCreate(); bindCommon(); keepTyped(); if (focus && $('#' + focus)) $('#' + focus).focus(); return;
      }
      if (isHelper() && (/^event/.test(S.route) || S.route === 'league/setup' || S.route === 'league/new')) { go('live'); return; }
      var v = VIEWS[S.route] || (S.route.indexOf('round/') === 0 ? [vRound, function () {}] : S.route.indexOf('league') === 0 && window.PMAdminLeague ? [window.PMAdminLeague.view, window.PMAdminLeague.bind] : VIEWS.home); app.innerHTML = v[0](); v[1](); bindCommon(); if (isHelper()) helperTrim(app);
      keepTyped();
      if (focus) { var el = document.getElementById(focus); if (el && el !== document.activeElement) { el.focus(); try { if (selS != null) el.setSelectionRange(selS, selE); } catch (e) {} } }
    });
  }
  function bindPinFix() {
    document.querySelectorAll('[data-pinfix]').forEach(function (b) { b.onclick = function () { S.pinFix = +b.dataset.pinfix; render(); }; });
    if (!$('#pfSave')) return;
    var hole = S.pinFix, done = function () { S.pinFix = null; render(); };
    $('#pfCancel').onclick = done;
    $('#pfSave').onclick = function () {
      var m = parseFloat($('#pfM').value.replace(',', '.')), e = S.entries.filter(function (x) { return x._id === $('#pfWho').value; })[0];
      if (!e || isNaN(m) || m < 0) return U.toast('Choose a player and fill in the distance', true);
      M.correctPin(S.gid, S.ev, hole, { entryId: e._id, name: e.name, flightId: e.flightId || null, metres: Math.round(m * 100) / 100 }, S.user).then(function () { U.toast('Closest to the pin corrected'); done(); }).catch(U.fail);
    };
    if ($('#pfClear')) $('#pfClear').onclick = function () { M.correctPin(S.gid, S.ev, hole, null, S.user).then(function () { U.toast('Closest to the pin cleared'); done(); }).catch(U.fail); };
  }
  function bindCommon() {
    bindPinFix(); bindDelete();
    if ($('#signOut')) $('#signOut').onclick = function () { D.auth.signOut(); };
    if ($('#grpSel')) $('#grpSel').onchange = function () { openGroup(this.value); };
    if ($('#evSel')) $('#evSel').onchange = function () {
      var v = this.value; if (!v) return;
      if (v.indexOf('lg:') === 0) { LGA().select(v.slice(3)); go('league'); return; }
      selectEvent(v); if (lgMode()) go('event');
    };
    document.querySelectorAll('[data-selev]').forEach(function (b) { b.onclick = function () { selectEvent(b.dataset.selev); }; });
    // Open from Current events: select the event and go to the page for where it stands
    document.querySelectorAll('[data-openev]').forEach(function (b) { b.onclick = function () {
      var ev = S.events.filter(function (e) { return e._id === b.dataset.openev; })[0]; if (!ev) return;
      selectEvent(ev._id); go(ev.status === 'live' ? 'live' : ev.status === 'open' ? 'players' : 'event');
    }; });
    document.querySelectorAll('[data-choose]').forEach(function (b) { b.onclick = function (e) { e.preventDefault(); S.choose = b.dataset.choose; render(); }; });
    if ($('#chClose')) $('#chClose').onclick = function () { S.choose = null; render(); };
    if ($('#chBg')) $('#chBg').onclick = function (e) { if (e.target.id === 'chBg') { S.choose = null; render(); } };
    document.querySelectorAll('[data-new]').forEach(function (b) { b.onclick = function () { S.choose = null; go(b.dataset.new === 'league' ? 'league/new' : 'event/new'); }; });
    document.querySelectorAll('[data-cont]').forEach(function (b) { b.onclick = function () {
      var v = b.dataset.cont; S.choose = null;
      if (v[0] === 'l') { LGA().select(v.slice(2)); go('league/setup'); } else { selectEvent(v.slice(2)); go('event'); }
    }; });
    document.querySelectorAll('[data-lgopen]').forEach(function (b) { b.onclick = function () { LGA().select(b.dataset.lgopen); go(b.dataset.to || 'league'); }; });
  }

  if (window.PMAdminLeague) window.PMAdminLeague.init({ S: S, shell: shell, render: render, go: go });
  S.route = location.hash.slice(1) || 'home';
  M.courses().then(function (l) { S.courseList = l; render(); });
  D.auth.onChange(function (u) {
    S.user = u; clear(S.unsubG); clear(S.unsubE);
    S.access = null; // checked again for every account
    if (u) { if (S.route === 'create') S.route = 'home'; loadGroups(); } else render();
  });
  window.PMAdminState = S; // for tests
})();
