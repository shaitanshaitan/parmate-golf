/* Parmate Scramble Manager · player demo page (screens P0-P13)
 * Shows how the "Tournaments" module would work inside the Parmate player app.
 * This page lives in manager/play/ and never touches the live player app.
 */
(function () {
  'use strict';
  var D = window.PMDB, M = window.PMModel, C = window.PMCore, U = window.PMUI;
  /* Inside the Parmate player app (Menu › Tournaments) the host page passes PM_HOST: a root element, the event link
   * and a way back. Routes then live in the app's own history instead of the address bar; the app draws its own header. */
  var HOST = window.PM_HOST || null, EMB = !!HOST;
  var esc = U.esc, $ = function (s) { return document.querySelector(s); };
  var PKEY = 'pm_pending_scores';
  var S = { user: null, route: 'home', menuOpen: false, groups: [], gid: null, group: null, me: null, members: [], events: [], ev: null, entries: [], flights: [],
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
    }).catch(function (e) {
      clearTimeout(t); console.warn('score not synced', e);
      if (/permission/i.test((e && (e.code || e.message)) || '')) { // the round is closed: keeping it would overwrite a later correction
        S.pending = S.pending.filter(function (p) { return p !== item; }); savePending(); U.toast('Score not saved: the round is closed', true);
      } else S.syncWarn = true;
      render();
    });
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
    return Promise.all([D.get(M.userRec(S.user.uid)).catch(function () { return null; }), M.myAdminGroups(S.user.uid).catch(function () { return []; }),
      EMB ? Promise.resolve(null) : D.get('users/' + S.user.uid).catch(function () { return null; })]).then(function (r) {
      var ids = Object.keys(Object.assign({}, (r[2] && r[2].groups) || {}, (r[0] && r[0].groups) || {})); // r[2]: test groups made before 24 Dec 2026
      r[1].forEach(function (g) { if (ids.indexOf(g._id) < 0) ids.push(g._id); });
      return Promise.all(ids.map(function (gid) {
        return D.get(M.G(gid) + '/members/' + S.user.uid).catch(function () { return null; }).then(function (m) {
          if (!m) return null;
          return D.get(M.G(gid)).catch(function () { return null; }).then(function (g) { return { gid: gid, name: g ? g.name : 'Group', logo: g ? g.logo : null, status: m.status, member: m }; });
        });
      }));
    }).then(function (l) { S.groups = l.filter(Boolean); render(); });
  }
  function openGroup(gid) {
    // S.me = null: opening a group again (or another one) must set up its watches again (watchApproved runs on the first 'approved')
    clear(S.un); clear(S.unE); S.gid = gid; S.ev = null; S.season = null; S.me = null; localStorage.setItem('pm_play_gid', gid);
    S.un.push(D.watchDoc(M.G(gid) + '/members/' + S.user.uid, function (m) {
      var was = S.me && S.me.status; S.me = m; if (m) S.linkNotMember = false;
      S.groups.forEach(function (g) { if (g.gid === gid && m) { if (m.status === 'approved' && g.status !== 'approved') D.get(M.G(gid)).then(function (x) { if (x) { g.name = x.name; g.logo = x.logo; render(); } }).catch(function () {}); g.status = m.status; g.member = m; } });
      render();
      if (m && m.status === 'approved' && was !== 'approved') watchApproved(gid);
    }));
  }
  function watchApproved(gid) {
    S.un.push(D.watchCol(M.G(gid) + '/members', function (l) { S.memberList = l; }));
    S.un.push(D.watchDoc(M.G(gid), function (g) { S.group = g; if (g) M.loadCourse(g.courseId).then(function (c) { S.course = c; loadEvCourse(); render(); }); render(); }));
    if (window.PMLeaguePlay) window.PMLeaguePlay.watch(gid, S.un);
    S.un.push(M.watchMemberEvents(gid, function (l) {
      // drafts (step 1 of the setup) never reach members; a cancelled event shows only as a short notice for two weeks
      S.events = l.filter(function (e) { return e.status !== 'cancelled'; }).sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
      S.cancelled = l.filter(function (e) { return e.status === 'cancelled' && e.cancelledAt > Date.now() - 14 * 86400000; });
      if (S.link && S.link.gid === gid) { if (S.events.some(function (e) { return e._id === S.link.eid; })) S.pickEid = S.link.eid; S.link = null; }
      if (S.pastEid && !doneById(S.pastEid)) S.pastEid = null; // reopened by the organizer: not a past event any more
      var cur = S.pastEid ? doneById(S.pastEid) : currentEvent();
      if (cur && (!S.ev || S.ev._id !== cur._id)) watchEvent(gid, cur._id);
      S.ev = cur; loadEvCourse(); render();
    }));
  }
  /** The event of now: the chosen one while it is still running, else the newest that is not concluded, else the last result. */
  function currentEvent() {
    var act = S.events.filter(function (e) { return e.status !== 'done'; });
    return act.filter(function (e) { return e._id === S.pickEid; })[0] || act[0] || S.events[0] || null;
  }
  function doneById(id) { return S.events.filter(function (e) { return e._id === id && e.status === 'done'; })[0] || null; }
  function showEvent(ev) { if (ev && (!S.ev || S.ev._id !== ev._id)) { watchEvent(S.gid, ev._id); S.ev = ev; loadEvCourse(); } }
  /** A past event is open only on its leaderboard and scorecards; everywhere else the member is back at the event of now. */
  function leavePast() { if (S.pastEid && S.route !== 'board' && S.route.indexOf('round/') !== 0) { S.pastEid = null; showEvent(currentEvent()); } }
  function watchEvent(gid, eid) {
    clear(S.unE); S.entries = []; S.flights = []; S.scores = []; S.pins = []; S.feed = []; S.myAvail = null;
    var b = M.E(gid, eid);
    S.unE.push(D.watchCol(b + '/entries', function (l) { S.entries = l; render(); }));
    S.unE.push(D.watchCol(b + '/flights', function (l) { S.flights = l.sort(function (x, y) { return x.no - y.no; }); render(); }));
    S.unE.push(D.watchCol(b + '/scores', function (l) { S.scores = l; render(); }));
    S.unE.push(D.watchCol(b + '/pins', function (l) { S.pins = l; render(); }));
    S.unE.push(D.watchCol(b + '/feed', function (l) { S.feed = l.sort(function (x, y) { return y.at - x.at; }); newsToast(eid); render(); }));
    S.unE.push(D.watchDoc(b + '/availability/' + S.user.uid, function (a) { S.myAvail = a; render(); }));
  }
  /** Bell: how many messages are new since the bell was last opened, and a short message when one comes in. */
  function seenAt() { try { return +localStorage.getItem('pm_seen_' + S.user.uid + '_' + (S.ev ? S.ev._id : '')) || 0; } catch (e) { return 0; } }
  function unread() { if (!S.ev || !S.user || S.pastEid) return 0; // the bell is about the event of now
    var t = seenAt(); return S.feed.filter(function (f) { return f.at > t && f.by !== S.user.uid; }).length; }
  function newsToast(eid) {
    var top = S.feed[0]; if (!top) return;
    if (S.newsEid === eid && top.at > S.newsAt && top.by !== S.user.uid && S.route !== 'feed') U.toast((top.type === 'birdie' ? '🐦 ' : top.type === 'pin' ? '📍 ' : '') + top.text);
    S.newsEid = eid; S.newsAt = top.at;
  }
  function loadEvCourse() {
    var id = (S.ev && S.ev.courseId) || (S.group && S.group.courseId); if (!id) return;
    if (S.evCourse && S.evCourse.courseId === id) return;
    M.loadCourse(id).then(function (c) { S.evCourse = c; render(); });
  }
  function loop() { return S.evCourse && S.ev && (!S.ev.courseId || S.evCourse.courseId === S.ev.courseId) ? M.loopOf(S.evCourse, S.ev) : null; }
  function opts() { return M.opts(S.ev, S.evCourse, loop()); }
  function boardOf(scores) { return M.board(S.ev, loop(), S.entries, scores || scoreList(), opts()); }
  function myEntry() { return S.entries.filter(function (e) { return e._id === S.user.uid; })[0] || null; }
  function myFlight() { var e = myEntry(); return e && e.flightId ? S.flights.filter(function (f) { return f._id === e.flightId; })[0] || null : null; }
  function entryById(id) { return S.entries.filter(function (e) { return e._id === id; })[0]; }

  /* ───────── routing ───────── */
  function go(r) {
    if (EMB) { if (S.route !== r) { try { history.pushState({ screen: 'tournaments', tm: r }, ''); } catch (e) {} } routeTo(r); return; }
    if (location.hash !== '#' + r) location.hash = r; else { S.route = r; render(); }
  }
  /** What a hash change does on the test page; inside the app the same, driven by go() and the back button. */
  function routeTo(r) {
    var from = S.route; if (from === 'board') S.boardY = scrollY();
    S.route = r || (EMB ? 't' : 'home'); S.sheet = null; S.menuOpen = false; readLink(); leavePast();
    if (S.route.indexOf('ev/') === 0 && S.user && S.groups) followLink(); else render();
    // a scorecard opens at the top; back on the leaderboard you are where you were
    var y = S.route.indexOf('round/') === 0 && from.indexOf('round/') !== 0 ? 0 : S.route === 'board' && from.indexOf('round/') === 0 ? S.boardY || 0 : null;
    if (y != null) requestAnimationFrame(function () { requestAnimationFrame(function () { scrollTo(y); }); });
  }
  function scrollY() { return EMB ? HOST.scroller().scrollTop : window.scrollY; }
  function scrollTo(y) { if (EMB) HOST.scroller().scrollTop = y; else window.scrollTo(0, y); }
  function setRoute(r) { if (EMB) { try { history.replaceState({ screen: 'tournaments', tm: r }, ''); } catch (e) {} } else history.replaceState(null, '', location.pathname + location.search + '#' + r); }
  /** Link from the invitation (WhatsApp): #ev/<group>/<event>. Remembered through sign-in. */
  function readLink() {
    var m = /^ev\/([^/]+)\/([^/]+)$/.exec(S.route);
    if (m) { S.link = { gid: m[1], eid: m[2] }; try { sessionStorage.setItem('pm_link', JSON.stringify(S.link)); } catch (e) {} }
    else if (!S.link) { try { S.link = JSON.parse(sessionStorage.getItem('pm_link') || 'null'); } catch (e) { S.link = null; } }
  }
  function followLink() {
    if (!S.link || !S.user) return false;
    var g = S.groups.filter(function (x) { return x.gid === S.link.gid; })[0];
    if (!g) { S.linkNotMember = true; S.route = 't'; setRoute('t'); render(); return true; }
    S.linkNotMember = false;
    if (S.gid !== g.gid) openGroup(g.gid);
    else if (S.events.length) { S.pickEid = S.link.eid; S.pastEid = null; showEvent(currentEvent()); S.link = null; }
    try { sessionStorage.removeItem('pm_link'); } catch (e) {}
    S.route = 'group'; setRoute('group'); render();
    return true;
  }
  if (!EMB) window.addEventListener('hashchange', function () { routeTo(location.hash.slice(1)); });
  else {
    // links inside the module (href="#board") stay inside the module
    HOST.root().addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('a[href^="#"]'); if (!a || !HOST.root().contains(a)) return;
      e.preventDefault(); go(a.getAttribute('href').slice(1) || 't');
    });
    window.addEventListener('popstate', function (e) { if (e.state && e.state.screen === 'tournaments' && e.state.tm) routeTo(e.state.tm); });
  }

  /* ───────── shell pieces ───────── */
  var ICON = {
    buddy: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 19.5c.6-3 3.2-4.8 6.5-4.8 1.5 0 2.8.4 3.9 1.1"/><line x1="18" y1="13" x2="18" y2="20"/><line x1="14.5" y1="16.5" x2="21.5" y2="16.5"/>',
    bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2H4.5L6 16z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
    menu: '<line x1="5" y1="8" x2="19" y2="8"/><line x1="5" y1="12" x2="19" y2="12"/><line x1="5" y1="16" x2="19" y2="16"/>',
    home: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>',
    info: '<circle cx="12" cy="12" r="9"/><line x1="12" y1="11" x2="12" y2="17"/><circle cx="12" cy="7.5" r=".6" fill="currentColor"/>'
  };
  function svg(k, n) { return '<svg width="' + n + '" height="' + n + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICON[k] + '</svg>'; }
  /** The real app's header. Items outside Tournaments are there for the look; they say so when clicked (data-off). */
  function appHead() {
    return '<div class="pa-head"><a class="pa-logo" href="#home"><img src="img/crown.png" alt="">Parmate</a><div class="pa-icons">' +
      '<button class="pa-ic" data-off aria-label="Add buddy">' + svg('buddy', 18) + '</button><button class="pa-ic" id="bell" aria-label="Notifications' + (unread() ? ', ' + unread() + ' new' : '') + '">' + svg('bell', 18) + (unread() ? '<b class="badge">' + Math.min(99, unread()) + '</b>' : '') + '</button>' +
      '<button class="pa-ic" id="menuGo" aria-label="Menu">' + svg('menu', 18) + '</button></div></div>';
  }
  function dock() {
    return '<div class="pa-dock"><nav class="pa-nav" aria-label="App"><a class="pa-tab' + (S.route === 'home' ? ' on' : '') + '" href="#home">' + svg('home', 22) + 'Home</a>' +
      '<button class="pa-tab" data-off><img src="img/nav-teams.svg" alt="">Teams</button><span></span><button class="pa-tab" data-off><img src="img/nav-matches.svg" alt="">Matches</button>' +
      '<button class="pa-tab" data-off>' + svg('info', 22) + 'Info</button></nav><button class="pa-play" data-off>PLAY<br>GOLF</button></div>';
  }
  function head(title, sub, back, tabs) {
    return '<div class="pa-top">' + (EMB ? '' : U.testbar() + appHead()) + '<div class="pa-title"><h1>' + esc(title) + '</h1>' + (EMB && (!back || back === 'home') ? '<button class="pa-back" id="tmLeave">BACK</button>' : '<a class="pa-back" href="#' + (back || 'home') + '">BACK</a>') + '</div></div>' +
      (tabs ? '<nav class="pa-tabs' + (LGP() ? ' four' : '') + '" aria-label="Group">' + [['group', 'Events'], ['board', 'Leaderboard'], ['season', 'Season']].concat(LGP() ? [['lg', 'League']] : []).map(function (t) {
        var n = t[0] === 'lg' ? window.PMLeaguePlay.toAnswer() : 0;
        return '<a href="#' + t[0] + '" class="' + (S.route === t[0] || (t[0] === 'group' && (S.route === 'card' || S.route === 'past')) || (t[0] === 'board' && S.route.indexOf('round/') === 0) || (t[0] === 'lg' && S.route.indexOf('lg') === 0) ? 'on' : '') + '">' + t[1] + (n ? ' <b class="tabbadge" aria-label="' + n + ' to answer">' + n + '</b>' : '') + '</a>'; }).join('') + '</nav>' : '') +
      (sub ? '<div class="pa-sub">' + sub + '</div>' : '');
  }
  /** League (match play), screens in league-play.js: shown as a fourth group tab once the group has a League. */
  function LGP() { return window.PMLeaguePlay && window.PMLeaguePlay.has(); }
  function page(h, body, cls) { return '<div class="p-shell">' + h + '<main class="p-main' + (cls ? ' ' + cls : '') + '">' + body + '</main>' + (EMB ? '' : dock()) + '</div>' + (S.sheet ? sheetHtml() : '') + (S.menuOpen && !EMB ? menuHtml() : ''); }
  function myName() { var g = S.groups.filter(function (x) { return x.member && x.member.name; })[0]; return (S.me && S.me.name) || (g && g.member.name) || S.user.displayName || S.user.email || ''; }
  function myHcp() { var g = S.groups.filter(function (x) { return x.member && x.member.hcp != null; })[0]; return S.me && S.me.hcp != null ? S.me.hcp : g ? g.member.hcp : null; }

  /* P0 sign in, home, app menu */
  function vSignIn() {
    var local = D.mode === 'local';
    return U.testbar() + '<div class="pa-splash"><div class="brand"><img src="img/crown.png" alt=""><b>Parmate</b><span>MEMBER SIDE · TEST</span></div>' +
      (S.link ? '<div class="ok">Sign in once and you land on the date poll of your group\'s event.</div>' : '') + '<div class="p-card col"><h2>Sign in</h2>' + (local
      ? '<p class="muted small" style="margin:0">Demo mode in this browser. Use the same name as on the manager page to play as the organizer, or a new name to try joining.</p><div class="field"><label for="ln">Your name</label><input id="ln" placeholder="e.g. Jan de Vries" autocomplete="name"></div><button class="btn big" id="lgo">Sign in</button>'
      : '<div class="field"><label for="em">Email</label><input id="em" type="email" autocomplete="email"></div><div class="field"><label for="pw">Password</label><input id="pw" type="password" autocomplete="current-password"></div><button class="btn big" id="eGo">Sign in</button><button class="btn sec" id="gGo">Continue with Google</button><button class="btn link" id="eNew">Create an account with this email</button>') + '</div></div>';
  }
  function vHome() {
    var h = myHcp();
    return page('<div class="pa-top">' + U.testbar() + appHead() + '</div>',
      '<div class="pa-cover">' + U.av(myName(), 74) + '<div class="st"><div><b>0</b>BUDDIES</div><div><b>' + (h == null ? '-' : h) + '</b>HCP</div></div><div class="nm">' + esc(myName()) + '</div></div>' +
      [['1vs1 Matches', 'Last 5', 'No 1vs1 matches yet. Challenge a buddy to see it here.'], ['Team Rounds', 'Last 5', 'No team rounds yet. Play a round to see your best here.'],
        ['Team Matches', 'Last 5', 'No team matches yet. Play a match to see your best here.'], ['Solo Rounds', 'Last 5', 'No solo rounds yet. Play a Solo Round to see it here.']].map(function (x) {
        return '<section class="pa-sec"><h2>' + x[0] + ' <span>| ' + x[1] + '</span></h2><p>' + x[2] + '</p></section>'; }).join(''), 'home');
  }
  function menuHtml() {
    function off(t) { return '<button class="pa-item" data-off>' + t + '<i aria-hidden="true">›</i></button>'; }
    return '<div class="pa-menu" id="menuBg"><div class="pa-panel" role="dialog" aria-label="Menu"><div class="pa-user">' + U.av(myName(), 76) + '<b>' + esc(myName()) + '</b><span class="small">Free account</span></div>' +
      '<div class="pa-lang">Language<div class="pa-seg"><button class="on" id="menuEn">EN</button><button data-off="nl">NL</button></div></div>' +
      ['Public Profile', 'Personal Information', 'Account Settings', 'Privacy &amp; Legal statements', 'Find Buddies', 'Messages', 'Join game'].map(off).join('') +
      '<a class="pa-item new" href="#t" id="menuT">Tournaments <span class="pill gold">NEW</span><i aria-hidden="true">›</i></a>' + off('Support &amp; FAQ') +
      '<button class="pa-out" id="so">Sign out</button></div></div>';
  }

  function logoOr(g, size) { return g && g.logo ? '<img src="' + esc(g.logo) + '" alt="" style="width:' + size + 'px;height:' + size + 'px;border-radius:12px;object-fit:cover;flex-shrink:0">' : U.av(g ? g.name : '?', size); }

  /* P1 tournaments list + join, P2 pending */
  function vList() {
    var appr = S.groups.filter(function (g) { return g.status === 'approved'; }), pend = S.groups.filter(function (g) { return g.status === 'pending'; });
    return page(head('Tournaments', 'Your golf groups', 'home'),
      (S.linkNotMember ? '<div class="note">This link is for a group you have not joined yet. Ask the organizer for the group code and send a request below.</div>' : '') +
      appr.map(function (g) { return '<button class="p-card row" data-open="' + g.gid + '" style="flex-direction:row;flex-wrap:nowrap;text-align:left;cursor:pointer;width:100%">' + logoOr(g, 42) + '<div style="flex:1"><b>' + esc(g.name) + '</b><div class="small muted">Member</div></div><span style="font-size:22px;color:var(--brand)">›</span></button>'; }).join('') +
      pend.map(function (g) { return '<button class="p-card row" data-open="' + g.gid + '" style="flex-direction:row;flex-wrap:nowrap;text-align:left;cursor:pointer;width:100%">' + logoOr(g, 42) + '<div style="flex:1"><b>' + esc(g.name) + '</b><div class="small" style="color:#6b5500">Waiting for approval</div></div></button>'; }).join('') +
      '<div class="p-card col"><h2>Join a group</h2><p class="muted small" style="margin:0">Enter the code of 5 characters your organizer shared.</p>' +
      '<div class="field"><label for="jc">Group code</label><input id="jc" maxlength="5" autocomplete="off" autocapitalize="characters" style="font:700 26px Inter,sans-serif;letter-spacing:.35em;text-transform:uppercase;text-align:center"></div>' +
      '<div class="row"><div class="field" style="flex:1"><label for="jn">Name</label><input id="jn" value="' + esc(S.user.named === false ? '' : S.user.displayName || '') + '" placeholder="e.g. Jan de Vries"></div><div class="field"><label for="jh">HCP index</label><input id="jh" inputmode="decimal" style="width:90px"></div></div>' +
      '<div class="field"><label for="jg">Gender (for the right tee)</label><select id="jg"><option value="M">Man</option><option value="F">Woman</option></select></div>' +
      '<button class="btn big" id="jgo">Send request</button></div>');
  }
  function vPending() {
    var g = S.groups.filter(function (x) { return x.gid === S.gid; })[0] || {};
    if (S.me && S.me.status === 'removed') return page(head(g.name || 'Group', '', 't'), '<div class="p-card col"><h2>No longer a member</h2><p class="muted" style="margin:0">The organizer removed you from this group. Your past results stay in the season. To come back, enter the group code again.</p></div>');
    if (S.me && S.me.status === 'declined') return page(head(g.name || 'Group', '', 't'), '<div class="p-card col"><h2>Request not accepted</h2><p class="muted" style="margin:0">The organizer did not approve this request. Contact them if you think this is a mistake.</p></div>');
    return page(head(g.name || 'Group', '', 't'), '<div class="p-card col" style="align-items:center;text-align:center;padding:30px 20px"><div style="font-size:40px">⏳</div><h2>Request sent</h2>' +
      '<p class="muted" style="margin:0">The organizer of ' + esc(g.name || 'the group') + ' gets your request. You will see the events here as soon as you are approved.</p></div>');
  }

  /* P3 group: current event */
  function vGroup() {
    if (!S.me) return page(head('Loading…', '', 't'), '');
    if (S.me.status !== 'approved') return vPending();
    var g = S.group || {}, ev = S.ev, body = '';
    var active = S.events.filter(function (e) { return e.status !== 'done'; });
    var label = { poll: 'date poll', open: 'registration', live: 'live' };
    if (active.length > 1) body += '<div class="chips" role="group" aria-label="Events">' + active.map(function (e) { return '<button class="chip' + (ev && e._id === ev._id ? ' on' : '') + '" data-pickev="' + e._id + '">' + esc(e.name) + ' · ' + label[e.status] + '</button>'; }).join('') + '</div>';
    (S.cancelled || []).forEach(function (e) { body += '<div class="note">The ' + esc(e.name) + ' is cancelled.</div>'; });
    if (!ev) body += '<div class="p-card"><p class="muted" style="margin:0">No event planned yet. You get a notification when the organizer plans one.</p></div>';
    else if (ev.status === 'poll') body += pollCard(ev);
    else if (ev.status === 'open') body += registerCard(ev);
    else if (ev.status === 'live') body += liveCard(ev);
    else body += doneCard(ev);
    var past = S.events.filter(function (e) { return e.status === 'done'; }).length + (window.PMLeaguePlay ? window.PMLeaguePlay.pastCount() : 0);
    if (past) body += '<a class="p-card row pastgo" href="#past"><span><b>Past events</b><span class="small muted">' + past + (past === 1 ? ' event' : ' events') + ' with leaderboard and scorecards</span></span><i class="go" aria-hidden="true">›</i></a>';
    if (g.about || g.logo) body += '<div class="p-card row" style="flex-wrap:nowrap;align-items:flex-start">' + (g.logo ? logoOr(g, 48) : '') + '<span class="small muted">' + esc(g.about || '') + '</span></div>';
    return page(head(g.name || 'Group', esc((ev && ev.courseName) || g.courseName || ''), 't', true), body);
  }
  function evLine(ev) { return esc(ev.courseName || '') + ' · ' + (ev.holes || 9) + ' holes · ' + (ev.format === 'net' ? 'Net strokeplay' : 'Stableford') + ((ev.ctpHoles || []).length ? ' · closest to the pin ' + ev.ctpHoles.join(', ') : '') + (ev.cap != null && ev.cap !== '' ? ' · max handicap ' + ev.cap : ''); }
  /** Date poll: choose dates, then Send. Sent without dates only means: no availability given. Whether someone plays is decided at registration (I'm in / I'm not in / no answer). */
  function pollSel(ev) { if (!S.poll || S.poll.eid !== ev._id) S.poll = { eid: ev._id, sel: null, open: null }; return S.poll.sel || (S.myAvail && S.myAvail.dates) || []; }
  function pollCard(ev) {
    var sel = pollSel(ev).filter(function (d) { return (ev.pollDates || []).indexOf(d) >= 0; }), saved = S.myAvail ? (S.myAvail.dates || []) : null;
    var changed = !saved || (S.poll.sel && S.poll.sel.slice().sort().join() !== saved.slice().sort().join()), open = S.poll.open == null ? !saved : S.poll.open;
    var sentLine = saved ? (saved.length ? 'You can play: ' + saved.map(U.fmtDate).join(', ') : 'You gave no dates. You can still register when registration opens') : '';
    return '<div class="p-card col"><button class="foldhead" id="pollFold" aria-expanded="' + open + '"><span class="col" style="gap:8px"><span class="row" style="gap:8px"><span class="pill gold">DATE POLL</span>' + (saved && !changed ? '<span class="pill">✓ SENT</span>' : '') + '</span><b>' + esc(ev.name) + '</b></span><i aria-hidden="true">' + (open ? '▴' : '▾') + '</i></button>' +
      (saved ? '<div class="ok"><b>Your answer is sent.</b> ' + sentLine + '.' + (open ? '' : ' Open this to change it.') + '</div>' : open ? '' : '<div class="note">You have not answered yet.</div>') +
      (!open ? '' : '<div class="small muted">' + evLine(ev) + '</div>' +
        '<p style="margin:0"><b>Click the dates you can play, then click Send.</b>' + (ev.answerBy ? ' Answer before ' + esc(ev.answerBy) + '.' : '') + ' Don\'t know yet? You can send without a date, and you can always register later, also for a date you did not pick.</p>' +
        (ev.pollDates || []).map(function (d) { var on = sel.indexOf(d) >= 0; return '<button class="datebtn' + (on ? ' on' : '') + '" data-date="' + d + '" aria-pressed="' + on + '"><span>' + U.fmtDate(d) + '</span><b>' + (on ? '✓ I can' : '') + '</b></button>'; }).join('') +
        '<button class="btn big" id="pollSend"' + (changed ? '' : ' disabled') + '>' + (!changed ? '✓ Sent' : saved ? 'Send changes' : sel.length ? 'Send ' + sel.length + (sel.length === 1 ? ' date' : ' dates') : 'Send without a date') + '</button>' +
        '<div class="small muted">' + (changed ? (saved ? 'Your changes are not sent yet.' : 'Not sent yet.') : 'You can change this until the organizer picks the date.') + '</div>') + '</div>';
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
        var lp = loop(), tee = lp ? C.teeFor(lp, e.gender, e.tee) : null, t = lp ? C.playerTotals(e, lp, null, opts()) : null;
        return '<div class="row" style="flex-wrap:nowrap">' + U.av(e.name) + '<div style="flex:1"><b style="font-weight:500">' + esc(e.name) + (id === me ? ' (you)' : '') + '</b><div class="small muted">HCP ' + e.hcp + (t && t.capped != null ? ' (plays off ' + t.index + ')' : '') + ' · ' + esc(tee ? tee.label : '') + ' tee · plays ' + (t ? t.ph : '') +
          (t && t.nine ? ' · <span style="color:var(--goldink)">' + (t.nine === 'back' ? 'back 9, joins at hole 10' : 'front 9') + '</span>' : '') + '</div></div>' +
          (e.uid && e.uid === scorer ? '<span class="pill">scorer</span>' : '') + '</div>'; }).join('') +
      (withActions ? (!scorer ? '<button class="btn big" id="claim">I\'ll keep score</button><div class="small muted">One player scores for the whole flight. Anyone in the flight can take over later.</div>'
        : scorer === me ? '<a class="btn big" href="#card">Open scorecard</a>'
          : '<a class="btn big" href="#card">View scorecard</a><div class="small muted">' + esc(f.scorerName) + ' keeps score.</div>') : '') + '</div>';
  }
  function liveCard(ev) {
    var f = myFlight(), e = myEntry();
    if (!e || e.answer !== 'in' || !f) return '<div class="p-card col"><span class="pill">LIVE</span><h2>' + esc(ev.name) + '</h2><p class="muted" style="margin:0">You are not playing this round. Follow it on the leaderboard.</p><a class="btn" href="#board">Leaderboard</a></div>';
    var t = C.playerTotals(e, loop(), mergedScores()[e._id], opts());
    return '<div class="p-card col" style="background:var(--deep);color:#fff;border:none"><span class="pill gold" style="align-self:flex-start">LIVE</span><h2 style="color:#fff">' + esc(ev.name) + '</h2>' +
      '<div class="small">Thru ' + t.thru + ' · ' + (ev.format === 'net' ? 'net ' + C.fmtToPar(t.netToPar) : t.points + ' points') + '</div><a class="btn gold" href="#board">View leaderboard</a></div>' + flightCard(f, true);
  }
  /** Strokes so far, the same number as in the manager; a picked up hole counts as a net double bogey and is named. */
  function strokesText(t) { return t.gross + (t.gross === 1 ? ' stroke' : ' strokes') + (t.pickups ? ', incl. ' + t.pickups + ' picked up' : ''); }
  function doneCard(ev) {
    var lp = loop(); if (!lp) return '';
    var pr = M.prizeRanking(boardOf(S.scores)), mine = pr.filter(function (r) { return r.id === S.user.uid; })[0];
    var top = pr.slice(0, 3), h = [90, 64, 48], order = [1, 0, 2];
    return '<div class="p-card col"><span class="pill dark" style="align-self:flex-start">RESULTS</span><h2>' + esc(ev.name) + '</h2>' +
      '<div class="podium" style="margin-top:8px">' + order.map(function (i) { var r = top[i]; if (!r) return '<div></div>';
        return '<div>' + U.av(r.name, 40) + '<b class="small" style="margin:4px 0">' + esc(r.name) + '</b><span class="small muted">' + (ev.format === 'net' ? 'net ' + C.fmtToPar(r.totals.netToPar) : r.totals.points + ' pts') + '</span><span class="small muted">' + strokesText(r.totals) + '</span>' +
          '<span class="blk" style="height:' + h[i] + 'px;background:' + (i === 0 ? 'var(--gold)' : 'var(--wash2)') + ';display:flex;align-items:center;justify-content:center;font-weight:700">' + (i + 1) + '</span></div>'; }).join('') + '</div>' +
      (mine ? '<div class="ok">You finished ' + U.ordinal(mine.prizePos) + ' with ' + (ev.format === 'net' ? 'net ' + C.fmtToPar(mine.totals.netToPar) : mine.totals.points + ' points') + ', ' + strokesText(mine.totals) + '.</div>' : '') +
      (entryById(S.user.uid) && entryById(S.user.uid).answer === 'in' ? '<a class="btn big" href="#round/' + encodeURIComponent(S.user.uid) + '">My scorecard</a>' : '') + '<a class="btn sec" href="#board">Full results</a></div>';
  }

  /* P5 scorecard (P5g 18 holes with a 9-hole player), keypad, P5b pin entry, P5c take over, P5e/P5f finish, P5d flight done */
  var TAKEOVER_MS = 30 * 60 * 1000;
  function flightPlayers(f, lp, ms) {
    return f.entryIds.map(function (id) { var e = entryById(id) || { _id: id, name: id, hcp: 0, gender: 'M' }; return { e: e, t: C.playerTotals(e, lp, ms[id], opts()) }; });
  }
  function plays(p, h) { return p.t.holesPlayed.indexOf(h) >= 0; }
  function missing(players, ms, lp) {
    var out = [];
    for (var h = 1; h <= lp.holes; h++) if (players.some(function (p) { return plays(p, h) && (!ms[p.e._id] || ms[p.e._id][String(h)] == null); })) out.push(h);
    return out;
  }
  /** Last sign of life from the scorer: their claim, or the newest score sent for this flight. */
  function scorerIdleMs(f) {
    var last = f.scorerAt || 0;
    S.scores.forEach(function (sc) { if (sc.flightId === f._id && sc.updatedAt > last) last = sc.updatedAt; });
    return last ? Date.now() - last : 0;
  }
  function vCard() {
    var ev = S.ev, f = myFlight(), lp = loop();
    if (!ev || ev.status !== 'live' || !f || !lp) return page(head('Scorecard', '', 'group'), '<div class="p-card muted">' + (ev && ev.status === 'done' ? 'The round is concluded. See the results.' : 'No live round for you right now.') + '</div>');
    var me = S.user.uid, isScorer = f.scorerUid === me, ms = mergedScores(), view = S.cardView || 'strokes';
    var players = flightPlayers(f, lp, ms), miss = missing(players, ms, lp), cur = miss[0] || 0;
    var canEdit = !!f.scorerUid && !f.finishedAt; // the scorer, and any flight member correcting a score, until the flight finishes
    if (S.openFirst && isScorer && cur) { S.openFirst = false; var first = players.filter(function (p) { return plays(p, cur) && (!ms[p.e._id] || ms[p.e._id][String(cur)] == null); })[0]; if (first) S.sheet = { kind: 'score', entryId: first.e._id, hole: cur }; }
    var is18 = lp.holes === 18;
    var head1 = '<tr><th scope="col" style="width:12%">Hole</th><th scope="col" style="width:8%">SI</th><th scope="col" style="width:8%">Par</th>' + players.map(function (p) {
      return '<th scope="col">' + U.av(p.e.name, 28) + '<span style="display:block;font-size:10px' + (p.t.nine ? ';color:var(--goldink);font-weight:700' : '') + '">' + (p.t.nine ? (p.t.nine === 'back' ? 'Back 9' : 'Front 9') : p.t.ph) + '</span></th>'; }).join('') + '</tr>';
    function cell(p, k) {
      var g = ms[p.e._id] ? ms[p.e._id][String(k)] : null, ph = p.t.perHole[k - 1], par = lp.parPerHole[k - 1], st = p.t.strokes[k - 1];
      var shown = view === 'points' ? (ph ? ph.points : null) : g;
      var label = g == null ? (canEdit && k === cur ? '<span class="plus">+</span>' : canEdit ? '<span class="nx">+</span>' : '') : view === 'points' ? '<span class="pts">' + shown + '<small>' + (g === 0 ? 'picked up' : g) + '</small></span>' : g === 0 ? ph.gross + '<sup>P</sup>' : (g <= par - 1 ? '<span class="birdie">' + g + '</span>' : g);
      var dots = st ? '<span class="dots" aria-hidden="true">' + '•'.repeat(Math.abs(st)) + '</span>' : '';
      var by = ms[p.e._id] && S.scores.filter(function (x) { return x._id === p.e._id; })[0], who = by && by.by && by.by[String(k)];
      var fix = by && by.fix && by.fix[String(k)], other = fix ? fix.name : who && f.scorerUid && who !== f.scorerUid ? nameOf(who) : null;
      var changed = other ? '<span class="chg" title="changed by ' + esc(other) + '">✎</span>' : '';
      return '<td style="position:relative">' + (canEdit ? '<button class="cell' + (g == null ? ' empty' : '') + '" data-cell="' + p.e._id + ':' + k + '" aria-label="Hole ' + k + ', ' + esc(p.e.name) + (g != null ? ', ' + g : '') + '">' + label + '</button>' : '<span>' + label + '</span>') + dots + changed + '</td>';
    }
    function sumRow(label, from, to) {
      return '<tr class="sum"><th scope="row">' + label + '</th><td></td><td>' + lp.parPerHole.slice(from - 1, to).reduce(function (a, b) { return a + b; }, 0) + '</td>' + players.map(function (p) {
        if (!p.t.holesPlayed.some(function (h) { return h >= from && h <= to; })) return '';
        var t = 0, pts = 0, any = false; for (var h = from; h <= to; h++) { var x = p.t.perHole[h - 1]; if (x) { any = true; t += x.gross; pts += x.points; } }
        return '<td>' + (any ? (view === 'points' ? pts : t) : '') + '</td>'; }).join('') + '</tr>';
    }
    var rows = '';
    for (var k = 1; k <= lp.holes; k++) {
      var ctp = (ev.ctpHoles || []).indexOf(k) >= 0;
      rows += '<tr class="' + (k === cur ? 'cur' : '') + '"><th scope="row"' + (ctp ? ' class="pin" title="Closest to the pin"' : k === cur ? ' class="curh"' : '') + '>' + k + '</th><td class="muted">' + lp.indexPerHole[k - 1] + '</td><td>' + lp.parPerHole[k - 1] + '</td>' +
        players.map(function (p) {
          if (plays(p, k)) return cell(p, k);
          var startsHere = (p.t.nine === 'back' && k === 1) || (p.t.nine === 'front' && k === 10);
          return startsHere ? '<td rowspan="10" class="notplay"><span>Not playing the ' + (p.t.nine === 'back' ? 'front' : 'back') + ' 9</span></td>' : '';
        }).join('') + '</tr>';
      if (is18 && k === 9) rows += sumRow('Out', 1, 9);
    }
    if (is18) rows += sumRow('In', 10, 18);
    var foot = '<tr><th scope="row" style="font-size:12px">' + (view === 'points' ? 'Points' : miss.length ? 'Thru ' + (cur ? cur - 1 : lp.holes) : 'Total') + '</th><td></td><td>' + lp.par + '</td>' + (view === 'points' ? players.map(function (p) { return '<td style="color:var(--brand)">' + p.t.points + '</td>'; }).join('') + '</tr>' : players.map(function (p) { return '<td>' + (p.t.gross || '') + '</td>'; }).join('') + '</tr>' +
      '<tr><th scope="row" style="font-size:12px;color:var(--brand)">' + (ev.format === 'net' ? 'Net' : 'Points') + '</th><td></td><td></td>' + players.map(function (p) { return '<td style="color:var(--brand)">' + (ev.format === 'net' ? C.fmtToPar(p.t.netToPar) : p.t.points) + '</td>'; }).join('') + '</tr>');
    var banner = S.syncWarn && S.pending.length ? '<div class="note" role="status">' + S.pending.length + ' score' + (S.pending.length === 1 ? '' : 's') + ' not synced yet. They are kept on this phone and sent when you have signal.</div>' : '';
    var idle = f.scorerUid && !isScorer ? scorerIdleMs(f) + (S.fakeIdle || 0) : 0;
    var top = isScorer ? '' : !f.scorerUid ? '<div class="p-card col"><b>Nobody keeps score for this flight yet</b><button class="btn big" id="claim">I\'ll keep score</button></div>'
      : idle >= TAKEOVER_MS ? '<div class="p-card col" style="box-shadow:0 6px 24px rgba(0,0,0,.10)"><h2>Take over scoring?</h2><p style="margin:0">' + esc(f.scorerName) + '\'s phone hasn\'t sent scores for ' + Math.round(idle / 60000) + ' minutes. If you take over, you continue from hole ' + (cur || lp.holes) + '. All scores so far are kept, and ' + esc(f.scorerName) + ' sees that you keep score now.</p>' +
          '<button class="btn big" id="takeover">Take over</button></div>'
      : '<div class="p-card col" style="gap:6px"><div class="row" style="flex-wrap:nowrap">' + U.av(f.scorerName, 34) + '<div style="flex:1"><b style="font-weight:500">' + esc(f.scorerName) + ' keeps score</b><div class="small muted">You can correct any score; it shows as changed by you. Take over is offered when ' + esc(f.scorerName) + '\'s phone sends nothing for 30 minutes.</div></div></div>' +
          '<button class="btn link small" id="fakeIdle" style="align-self:flex-start;color:var(--goldink)">Test: pretend 30 minutes passed</button></div>';
    var fin = f.finishedAt ? '<div class="p-card col" style="background:var(--deep);color:#fff;border:none;text-align:center"><div style="font-size:34px">🏁</div><h2 style="color:#fff">Flight finished</h2>' +
      players.map(function (p) { return '<div>' + esc(p.e.name) + ': ' + (ev.format === 'net' ? 'net ' + C.fmtToPar(p.t.netToPar) : p.t.points + ' points') + (p.t.nine ? ' <span class="small">(9 holes)</span>' : '') + '</div>'; }).join('') +
      '<div class="small" style="opacity:.85">The round closes by itself when the last flight is in. Is a score wrong? Ask the organizer to correct it.</div><a class="btn gold" href="#board">See leaderboard</a></div>' : '';
    var pinList = (ev.ctpHoles || []).map(function (h) { var p = S.pins.filter(function (x) { return String(x._id) === String(h); })[0], e9 = p && entryById(p.entryId);
      return '<div class="row" style="justify-content:space-between;flex-wrap:nowrap"><span>Pin hole ' + h + (p ? ' · leader <b>' + esc(p.name) + '</b>' + (e9 && e9.nine && is18 ? ' <span class="small" style="color:var(--goldink)">9 holes</span>' : '') : ' · <span class="muted">asked when you enter its scores</span>') + '</span><b>' + (p ? p.metres + ' m' : '') + '</b></div>'; }).join('');
    return page(head(ev.courseName || 'Scorecard', esc(ev.name) + ' · Flight ' + f.no + ' · ' + lp.holes + ' holes', 'group', true),
      banner + top + fin +
      '<div class="row" style="flex-wrap:nowrap"><div class="chips"><button class="chip' + (view === 'strokes' ? ' on' : '') + '" data-view="strokes">Strokes</button><button class="chip' + (view === 'points' ? ' on' : '') + '" data-view="points">Stableford</button></div>' +
      '<span class="small muted" style="margin-left:auto">' + (S.pending.length ? S.pending.length + ' to sync' : 'All synced') + '</span></div>' +
      players.filter(function (p) { return p.t.nine; }).map(function (p) { return '<div class="ok small"><b>' + esc(p.e.name) + ' plays the ' + p.t.nine + ' 9.</b> ' + (p.t.nine === 'back' ? 'Joins the flight at hole 10. ' : '') + 'Not ranked, but plays for closest to the pin and birdies.</div>'; }).join('') +
      '<div class="p-card" style="padding:8px 4px"><table class="sc"><thead>' + head1 + '</thead><tbody>' + rows + '</tbody><tfoot>' + foot + '</tfoot></table></div>' +
      (pinList ? '<div class="p-card col" style="gap:6px;font-size:14px">' + pinList + '</div>' : '') +
      (view === 'points' ? '<div class="small muted">Big number = Stableford points for that hole, small number = strokes.</div>' : '') +
      '<div class="small muted">• = handicap stroke on that hole. Gold hole = closest to the pin. ✎ = changed by another player or the organizer.' + (players.some(function (p) { return p.t.pickups; }) ? ' P = picked up: 0 points, counted as a net double bogey in the strokes.' : '') + '</div>' +
      (isScorer && !f.finishedAt ? '<button class="btn big" id="finish">Finish round</button>' : ''));
  }
  /** Scorecards after the round: opened from the final leaderboard or the results, only when the round is concluded. */
  function vRound() {
    var ev = S.ev, lp = loop(), id = decodeURIComponent(S.route.slice(6));
    if (!ev || ev.status !== 'done') return page(head('Scorecard', '', 'board', true), '<div class="p-card muted">Scorecards open when the round is concluded and the leaderboard is final.</div>');
    if (!lp || !S.entries.length) return page(head('Scorecard', '', 'board', true), '<div class="p-card muted">Loading…</div>');
    var o = U.roundOf(ev, lp, boardOf(S.scores), S.flights, id);
    if (!o) return page(head('Scorecard', '', 'board', true), '<div class="p-card muted">This player has no scorecard in this round.</div>');
    var c = U.roundCard(o);
    return page(head('Scorecard', esc(ev.name) + ' · final', 'board', true), '<div class="p-card col">' + c.player + '</div>' +
      (o.flight ? '<div class="row" style="justify-content:space-between;margin:2px 2px 0"><h2 style="font-size:16px">Flight ' + o.flight.no + '</h2>' + (o.rows.length > 1 ? '<span class="small muted">Click a name to switch</span>' : '') + '</div>' : '') +
      '<div class="p-card" style="padding:8px 4px">' + c.table + '</div>' + c.legend);
  }
  function nameOf(uid) { var e = S.entries.filter(function (x) { return x.uid === uid; })[0]; return e ? e.name : 'another player'; }
  function sheetHtml() {
    var sh = S.sheet, lp = loop(), ev = S.ev; if (!lp || !ev) return '';
    var f = myFlight();
    if (sh.kind === 'finish') {
      var ms0 = mergedScores(), miss = missing(flightPlayers(f, lp, ms0), ms0, lp);
      if (miss.length) return '<div class="sheet-bg" id="sbg"><div class="sheet col" role="dialog" aria-label="You haven\'t finished the round"><div class="row" style="flex-wrap:nowrap"><span class="sheet-ic warn">!</span><h2>You haven\'t finished the round</h2></div>' +
        '<p style="margin:0">' + (miss.length === 1 ? 'Hole ' + miss[0] + ' has' : 'Holes ' + miss.join(', ').replace(/, (\d+)$/, ' and $1') + ' have') + ' no scores yet. Are you sure you want to finish now?</p>' +
        '<button class="btn big" id="finKeep">Keep scoring</button><button class="btn danger" id="finYes" style="min-height:48px">Yes, finish anyway</button></div></div>';
      return '<div class="sheet-bg" id="sbg"><div class="sheet col" role="dialog" aria-label="You have finished the round"><div class="row" style="flex-wrap:nowrap"><span class="sheet-ic ok">✓</span><h2>You have finished the round</h2></div>' +
        '<p style="margin:0">All holes are entered for all ' + f.entryIds.length + ' players. Proceed to finish the round and hand in your flight\'s card.</p>' +
        '<button class="btn big" id="finYes">Finish round</button><button class="btn sec" id="finKeep" style="min-height:48px">Check the scorecard first</button></div></div>';
    }
    var e = entryById(sh.entryId) || { name: '' };
    if (sh.kind === 'pin') {
      var cur = S.pins.filter(function (p) { return String(p._id) === String(sh.hole); })[0];
      var who = f.entryIds.filter(function (id) { var x = entryById(id); if (!x || x.guest) return false; return C.holesPlayed(lp, lp.holes === 18 ? x.nine : null).indexOf(sh.hole) >= 0; });
      return '<div class="sheet-bg" id="sbg"><div class="sheet col" role="dialog" aria-label="Closest to the pin"><h2>Closest to the pin · hole ' + sh.hole + '</h2>' +
        '<div class="small muted">' + (cur ? 'Current leader: ' + esc(cur.name) + ', ' + cur.metres + ' m' : 'No one on the green yet.') + '</div>' +
        '<div class="field"><label for="pinWho">Who is closest in your flight?</label><select id="pinWho"><option value="">Nobody on the green</option>' +
        who.filter(function (id) { var e = entryById(id); return e && !e.guest; }).map(function (id) { return '<option value="' + id + '">' + esc(entryById(id).name) + '</option>'; }).join('') + '</select></div>' +
        '<div class="field"><label for="pinM">Distance to the pin</label><div class="row" style="flex-wrap:nowrap;gap:8px"><input id="pinM" inputmode="decimal" placeholder="e.g. 2.4" style="flex:1;min-width:0"><span>metres</span></div><span class="small muted" id="pinSay" aria-live="polite">With a dot or a comma, for example 2.5 or 2,5</span></div>' +
        '<div class="row" style="flex-wrap:nowrap"><button class="btn sec big" id="pinSkip">Skip</button><button class="btn big" id="pinGo">Save</button></div></div></div>';
    }
    var par = lp.parPerHole[sh.hole - 1], ms = mergedScores(), val = ms[sh.entryId] ? ms[sh.entryId][String(sh.hole)] : null;
    var keys = []; for (var i = 1; i <= 10; i++) keys.push(i);
    return '<div class="sheet-bg" id="sbg"><div class="sheet col" role="dialog" aria-label="Enter score"><div class="row" style="justify-content:space-between"><h2>' + esc(e.name) + '</h2><span class="muted">Hole ' + sh.hole + ' · par ' + par + '</span></div>' +
      '<div class="keypad">' + keys.map(function (n) { return '<button data-k="' + n + '" class="' + (n === val ? 'on' : '') + '" style="' + (n === par ? 'border-color:var(--brand);font-weight:700' : '') + '">' + n + '</button>'; }).join('') + '</div>' +
      '<div class="row" style="flex-wrap:nowrap">' + (ev.format !== 'net' ? '<button class="btn sec big" data-k="0">Pick up</button>' : '') + '<button class="btn sec big" id="kClose">Close</button></div></div></div>';
  }
  /** After a score: the next player on this hole who plays it, then the pin question, then the next hole. */
  function nextCell(entryId, hole) {
    var f = myFlight(), lp = loop(), ms = mergedScores(), players = flightPlayers(f, lp, ms);
    var onHole = players.filter(function (p) { return plays(p, hole); }), i = onHole.map(function (p) { return p.e._id; }).indexOf(entryId);
    if (i >= 0 && i < onHole.length - 1) return { kind: 'score', entryId: onHole[i + 1].e._id, hole: hole };
    if ((S.ev.ctpHoles || []).indexOf(hole) >= 0) return { kind: 'pin', hole: hole };
    return nextOpen(hole);
  }
  function nextOpen(hole) {
    var f = myFlight(), lp = loop(), ms = mergedScores(), players = flightPlayers(f, lp, ms);
    for (var h = hole + 1; h <= lp.holes; h++) {
      var p = players.filter(function (x) { return plays(x, h) && (!ms[x.e._id] || ms[x.e._id][String(h)] == null); })[0];
      if (p) return { kind: 'score', entryId: p.e._id, hole: h };
    }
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
    var lp = loop(); if (!lp || !S.ev || S.ev.status !== 'live' || S.ev.reopenedAt) return; // a reopened round is closed by the admin
    if (M.allComplete(boardOf(), S.flights)) M.conclude(S.gid, S.ev._id).catch(function () {});
  }

  /* P6 leaderboard, P7 results */
  function vBoard() {
    var ev = S.ev, lp = loop();
    if (!S.me || S.me.status !== 'approved') return page(head('Leaderboard', '', 't'), '<div class="p-card muted">Open your group first.</div>');
    if (!ev || ev.status === 'poll' || ev.status === 'open' || !lp) return page(head(S.group ? S.group.name : '', '', 't', true), '<div class="p-card muted">The leaderboard appears when the round starts.</div>');
    var fmt = S.boardFmt || ev.format, b = boardOf();
    function grossRank(l) { return l.slice().sort(function (x, y) { return (x.totals.gross - x.totals.parThru) - (y.totals.gross - y.totals.parThru) || x.hcp - y.hcp; }).map(function (r, i) { return Object.assign({}, r, { pos: i + 1 }); }); }
    var ranked = fmt === 'gross' ? grossRank(b.ranked) : C.rank(b.ranked, fmt);
    var nines = (fmt === 'gross' ? grossRank(b.nines) : C.rank(b.nines, fmt));
    var me = S.user.uid;
    function line(r, pos) {
      var val = fmt === 'stableford' ? r.totals.points + '<span class="small muted"> pts</span>' : fmt === 'net' ? C.fmtToPar(r.totals.netToPar) : C.fmtToPar(r.totals.gross - r.totals.parThru);
      var open = ev.status === 'done';
      return '<' + (open ? 'a href="#round/' + encodeURIComponent(r.id) + '"' : 'div') + ' class="lb-row' + (r.id === me ? ' me' : '') + '"><b style="width:26px;color:' + (pos && pos <= 3 ? 'var(--brand)' : 'var(--ink)') + '">' + (pos || '-') + '</b>' + U.av(r.name, 32) +
        '<div style="flex:1;min-width:0"><div style="font-weight:500">' + esc(r.name) + (r.guest ? ' <span class="small muted">guest</span>' : '') + '</div><div class="small muted">HCP ' + r.hcp + (r.totals.capped != null ? ' (plays off ' + r.totals.index + ')' : '') + (r.nine ? ' · ' + r.nine + ' 9' : '') + ' · ' + (r.totals.complete ? 'finished' : 'thru ' + r.totals.thru) + '</div></div><div class="lb-val"><b>' + val + '</b><span>' + r.totals.gross + ' strokes</span>' + (r.totals.pickups ? '<span class="muted">' + r.totals.pickups + ' picked up</span>' : '') + '</div>' + (open ? '<i class="go" aria-hidden="true">›</i></a>' : '</div>');
    }
    var list = ranked.map(function (r) { return line(r, r.pos); }).join('') + b.waiting.filter(function (r) { return !r.nine; }).map(function (r) { return '<div class="lb-row"><b style="width:26px" class="muted">-</b>' + U.av(r.name, 32) + '<div style="flex:1"><div style="font-weight:500">' + esc(r.name) + '</div><div class="small muted">not started</div></div></div>'; }).join('');
    var nineList = nines.map(function (r) { return line(r, null); }).join('');
    var pins = (ev.ctpHoles || []).map(function (h) { var p = S.pins.filter(function (x) { return String(x._id) === String(h); })[0]; return '<div class="row" style="justify-content:space-between"><span>📍 Hole ' + h + '</span><b>' + (p ? esc(p.name) + ' · ' + p.metres + ' m' : '<span class="muted" style="font-weight:400">open</span>') + '</b></div>'; }).join('');
    var birdies = b.all.filter(function (r) { return !r.guest && r.totals.birdies.length; }).map(function (r) { return '<div class="row" style="justify-content:space-between"><span>🐦 ' + esc(r.name) + '</span><b>hole ' + r.totals.birdies.join(', ') + '</b></div>'; }).join('');
    return page(head(S.group ? S.group.name : '', esc(ev.name) + (S.pastEid && ev.date ? ' · ' + U.fmtDate(ev.date) + ' ' + ev.date.slice(0, 4) : '') + (ev.status === 'done' ? ' · final' : ' · live'), S.pastEid ? 'past' : 't', true),
      (S.pastEid && currentEvent() && currentEvent()._id !== ev._id ? '<div class="note row" style="justify-content:space-between;flex-wrap:nowrap"><span>You are looking at a past event.</span><a href="#group" style="white-space:nowrap;font-weight:600">Current event</a></div>' : '') +
      '<div class="chips">' + [['stableford', 'Stableford'], ['net', 'Net'], ['gross', 'Gross']].map(function (x) { return '<button class="chip' + (fmt === x[0] ? ' on' : '') + '" data-bf="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div>' +
      (ev.status === 'done' ? '<div class="small muted">Click a player to see the scorecard per hole.</div>' : '') +
      '<div class="p-card" style="padding:4px 0">' + list + '</div>' +
      (nineList ? '<h2 style="margin:4px 2px 0;font-size:16px">9 holes (not ranked)</h2><div class="p-card" style="padding:4px 0">' + nineList + '</div>' : '') +
      (pins ? '<div class="p-card col"><h3>Closest to the pin</h3>' + pins + '</div>' : '') +
      '<div class="p-card col"><h3>Birdies</h3>' + (birdies || '<span class="muted">None yet</span>') + '</div>' +
      (ev.status === 'live' && myFlight() ? '<a class="btn big" href="#card">' + (myFlight().finishedAt ? 'View scorecard' : 'Back to scorecard') + '</a>' : '') +
      (ev.status === 'done' ? '<div class="small muted">Guests are shown but do not win prizes.</div>' : ''));
  }

  /* P11 notifications */
  function vFeed() {
    var ev = S.ev, notes = [];
    if (ev && S.feed.length) { try { localStorage.setItem('pm_seen_' + S.user.uid + '_' + ev._id, String(Math.max(seenAt(), S.feed[0].at))); } catch (e) {} }
    if (ev) {
      notes = S.feed.map(function (f) { return { at: f.at, text: f.text, type: f.type }; });
      if (!S.feed.some(function (f) { return /^New event/.test(f.text); })) notes.push({ at: ev.invitedAt || ev.createdAt, text: 'New event: ' + ev.name + '. Mark the dates you can play.', type: 'info' });
      if (ev.status === 'done') notes.push({ at: ev.concludedAt, text: 'Results are in for ' + ev.name + '.', type: 'lead' });
    }
    if (S.me && S.me.decidedAt) notes.push({ at: S.me.decidedAt, text: 'You were approved for ' + (S.group ? S.group.name : 'the group') + '.', type: 'info' });
    notes.sort(function (a, b) { return (b.at || 0) - (a.at || 0); });
    var col = { birdie: 'var(--gold)', pin: 'var(--brand)', lead: 'var(--ink2)', info: 'var(--muted)' };
    return page(head('Notifications', esc(S.group ? S.group.name : ''), 'group'), '<div class="p-card" style="padding:4px 0">' +
      (notes.length ? notes.map(function (n) { return '<div class="feed-item"><span class="dot" style="background:' + (col[n.type] || col.info) + '"></span><div style="flex:1">' + esc(n.text) + '</div><span class="small muted">' + (n.at ? U.ago(n.at) : '') + '</span></div>'; }).join('') : '<p class="muted" style="padding:14px">Nothing yet.</p>') +
      '</div><div class="small muted">In the real app these also arrive as push notifications: new event, date fixed, registration closes tomorrow, flights published, results in.</div>');
  }

  /* Past events: every concluded round with its leaderboard and scorecards */
  var pastCache = null;
  function vPast() {
    if (!S.me || S.me.status !== 'approved') return page(head('Past events', '', 't'), '<div class="p-card muted">Open your group first.</div>');
    var done = S.events.filter(function (e) { return e.status === 'done'; }), key = S.gid + done.map(function (e) { return e._id + e.concludedAt + (e.correctedAt || ''); }).join();
    if (!pastCache || pastCache.key !== key) { var c = pastCache = { key: key, list: null }; M.pastEvents(S.gid, done).then(function (l) { c.list = l; render(); }).catch(U.fail); }
    function score(ev, t) { return ev.format === 'net' ? 'net ' + C.fmtToPar(t.netToPar) : t.points + ' points'; }
    var lgPast = window.PMLeaguePlay ? window.PMLeaguePlay.pastCount() : 0;
    return page(head('Past events', esc(S.group ? S.group.name : ''), 'group', true), !pastCache.list ? '<p class="muted">Loading…</p>' : !done.length && !lgPast ? '<div class="p-card muted">No concluded events yet.</div>' :
      '<div class="small muted">Click an event to see its leaderboard and scorecards.</div>' + (lgPast ? window.PMLeaguePlay.pastHtml() : '') + pastCache.list.map(function (x) {
        var w = x.top[0], me = x.ranking.filter(function (r) { return r.id === S.user.uid; })[0], played = x.all.filter(function (r) { return r.id === S.user.uid; })[0];
        return '<button class="p-card row pastgo" data-past="' + x.ev._id + '"><span><b>' + esc(x.ev.name) + '</b><span class="small muted">' + (x.ev.date ? U.fmtDate(x.ev.date) + ' ' + x.ev.date.slice(0, 4) + ' · ' : '') + esc(x.ev.courseName || '') + ' · ' + x.holes + ' holes</span>' +
          (w ? '<span class="small">🏆 ' + esc(w.name) + ', ' + score(x.ev, w.totals) + '</span>' : '') +
          '<span class="small" style="color:var(--brand);font-weight:600">' + (me ? 'You finished ' + U.ordinal(me.prizePos) + ' of ' + x.ranking.length + ', ' + score(x.ev, me.totals) : played && played.nine ? 'You played 9 holes, ' + score(x.ev, played.totals) : 'You did not play') + '</span></span><i class="go" aria-hidden="true">›</i></button>';
      }).join(''));
  }

  /* P8 season, P9 player profile */
  function loadSeason() {
    var key = S.events.filter(function (e) { return e.status === 'done'; }).map(function (e) { return e._id + e.concludedAt + (e.correctedAt || ''); }).join(); // again after a round closes or a score is corrected
    if (!S.season || S.seasonKey !== key) { S.seasonKey = key; S.season = { loading: true }; M.season(S.gid, S.course, S.events).then(function (r) { if (S.seasonKey === key) S.season = r; render(); }).catch(U.fail); }
    return S.season;
  }
  function seasonYear(done) { var y = done.map(function (e) { return (e.date || '').slice(0, 4); }).filter(Boolean).sort().pop(); return y || new Date().getFullYear(); }
  function vSeason() {
    if (!S.me || S.me.status !== 'approved' || !S.course) return page(head('Season', '', 't'), '<div class="p-card muted">Loading…</div>');
    var r = loadSeason();
    if (r.loading) return page(head(S.group.name, 'Season ' + new Date().getFullYear(), 't', true), '<div class="p-card muted">Loading…</div>');
    var mine = r.rows.filter(function (x) { return x.id === S.user.uid; })[0], R = M.SEASON_RULE;
    var tile = function (l, v) { return '<div class="tile"><span>' + l + '</span><b>' + v + '</b></div>'; };
    return page(head(S.group.name, 'Season ' + seasonYear(r.list || []) + ' · after ' + r.events + ' event' + (r.events === 1 ? '' : 's'), 't', true),
      '<section class="p-card col"><div class="row" style="justify-content:space-between"><h2 class="small muted" style="margin:0;letter-spacing:.04em;font-weight:500">YOUR SEASON</h2><a href="#profile" style="font-weight:500">My profile</a></div>' +
      '<div class="tiles">' + tile('Rank', mine ? U.ordinal(mine.rank) : '-') + tile('Season points', mine ? mine.season : 0) + tile('Avg Stableford', mine && mine.played ? C.round1(mine.pts / mine.played) : '-') + tile('Birdies', mine ? mine.birdies + mine.eagles + mine.hios : 0) + tile('Pin wins', mine ? mine.pins : 0) + tile('Played', mine ? mine.played : 0) + '</div></section>' +
      '<section class="p-card" style="padding:4px 0"><div class="row" style="justify-content:space-between;padding:10px 16px 6px;font-size:12px" ><span class="muted">Ranking</span><span class="muted">Season points</span></div>' +
      (r.rows.length ? r.rows.map(function (x) {
        return '<a class="lb-row' + (x.id === S.user.uid ? ' me' : '') + '" href="#profile/' + encodeURIComponent(x.id) + '" style="color:inherit;text-decoration:none"><b style="width:24px;color:' + (x.rank <= 3 ? 'var(--brand)' : 'var(--ink)') + '">' + x.rank + '</b>' +
          '<span style="flex:1;min-width:0' + (x.id === S.user.uid ? ';font-weight:600' : '') + '">' + esc(x.name) + (x.id === S.user.uid ? ' · you' : '') + (x.played ? '' : ' <span class="small" style="color:var(--goldink)">9 holes</span>') + '</span><b style="font-size:17px">' + x.season + '</b></a>';
      }).join('') : '<p class="muted" style="padding:14px">No concluded events yet.</p>') + '</section>' +
      '<p class="small muted" style="margin:0">Places 1 to 10 earn ' + R.place.join(', ') + ' points. Everyone who plays gets ' + R.part + ' point. Birdie ' + R.birdie + ' points, eagle ' + R.eagle + ', hole in one ' + R.hio + ' (instead of eagle), closest to the pin ' + R.pin + '. Guests are not ranked.</p>');
  }
  function vProfile() {
    if (!S.me || S.me.status !== 'approved' || !S.course) return page(head('Profile', '', 'season'), '<div class="p-card muted">Loading…</div>');
    var r = loadSeason(); if (r.loading) return page(head('Profile', '', 'season'), '<div class="p-card muted">Loading…</div>');
    var id = S.route.indexOf('profile/') === 0 ? decodeURIComponent(S.route.slice(8)) : S.user.uid;
    var member = S.memberList && S.memberList.filter(function (m) { return m._id === id; })[0];
    var s = r.rows.filter(function (x) { return x.id === id; })[0] || { name: (member && member.name) || (id === S.user.uid ? S.me.name : 'Player'), played: 0, wins: 0, seconds: 0, birdies: 0, eagles: 0, hios: 0, pins: 0, pts: 0, season: 0, hist: [] };
    var hist = s.hist.slice(-12), view = S.profileView || 'pts';
    var hcp = id === S.user.uid ? S.me.hcp : member ? member.hcp : null;
    function bars(key, color) {
      var vals = hist.map(function (h) { return key === 'pts' ? (h.pos == null ? null : h.pts) : h[key]; });
      var max = Math.max.apply(null, vals.filter(function (v) { return v != null; }).concat([1]));
      return '<div class="bars" role="img" aria-label="' + ({ pts: 'Stableford points', birdies: 'Birdies', pins: 'Closest to the pin wins' })[key] + ' per event">' + hist.map(function (h, i) {
        var v = vals[i], ht = v == null ? 3 : Math.max(3, Math.round(v / max * 120));
        return '<div class="bcol"><b>' + (v == null ? '·' : v) + '</b><i style="height:' + ht + 'px' + (!v ? ';background:#cfd8d3' : '') + '"></i><span>' + (h.date ? new Date(h.date + 'T12:00').toLocaleDateString('en-GB', { month: 'short' }) : '') + '</span></div>';
      }).join('') + '</div>';
    }
    var places = { 1: 0, 2: 0, 3: 0, rest: 0 }; hist.forEach(function (h) { if (h.pos == null) return; if (h.pos <= 3) places[h.pos]++; else places.rest++; });
    var pmax = Math.max(1, places[1], places[2], places[3], places.rest);
    var chart = !hist.length ? '<p class="muted" style="margin:0">No concluded events yet.</p>'
      : view === 'pos' ? '<div class="col" style="gap:8px">' + [['Wins', 1, 'var(--gold)'], ['2nd places', 2, 'var(--brand)'], ['3rd places', 3, 'var(--brand)'], ['4th and lower', 'rest', '#9fc2ad']].map(function (x) {
          return '<div class="hb"><span>' + x[0] + '</span><i style="width:' + Math.round(places[x[1]] / pmax * 60) + '%;background:' + x[2] + '"></i><b>' + places[x[1]] + '</b></div>'; }).join('') + '</div>'
      : bars(view);
    var avg = s.played ? C.round1(s.pts / s.played) : null, best = hist.filter(function (h) { return h.pos != null; }).sort(function (a, b) { return b.pts - a.pts; })[0];
    var note = view === 'pts' ? (avg != null ? 'Average ' + avg + ' points' + (best ? ' · best ' + best.pts + ' in ' + esc(best.name) : '') : '') : view === 'birdies' ? s.birdies + ' birdies in ' + hist.length + ' events' : view === 'pins' ? s.pins + ' closest to the pin wins in ' + hist.length + ' events' : '';
    return page(head(s.name, esc(S.group.name) + ' · player profile' + (hcp != null ? ' · HCP ' + hcp : ''), 'season'),
      '<div class="grid" style="grid-template-columns:repeat(3,minmax(0,1fr));gap:8px">' +
      [['Played', s.played], ['Wins', s.wins], ['2nd places', s.seconds || 0], ['Birdies', (s.birdies || 0) + (s.eagles || 0) + (s.hios || 0)], ['Pin wins', s.pins], ['Season points', s.season || 0]].map(function (x) { return '<div class="stat"><span class="small muted">' + x[0] + '</span><b>' + x[1] + '</b></div>'; }).join('') + '</div>' +
      '<section class="p-card col"><div class="row" style="justify-content:space-between"><h2 style="margin:0;font-size:16px">' + (id === S.user.uid ? 'My chart' : 'Chart') + '</h2><span class="small muted">Last ' + hist.length + ' event' + (hist.length === 1 ? '' : 's') + '</span></div>' +
      '<div class="chips">' + [['pts', 'Stableford points'], ['birdies', 'Birdies'], ['pins', 'Pin wins'], ['pos', 'Wins and 2nd places']].map(function (c) { return '<button class="chip' + (view === c[0] ? ' on' : '') + '" data-pview="' + c[0] + '">' + c[1] + '</button>'; }).join('') + '</div>' +
      chart + (note ? '<p class="small muted" style="margin:0">' + note + '</p>' : '') + '</section>' +
      '<section class="p-card" style="padding:6px 0"><h2 class="small muted" style="margin:0;padding:8px 16px;letter-spacing:.04em;font-weight:500">RECENT RESULTS</h2>' +
      (hist.length ? hist.slice().reverse().map(function (h) { return '<div class="row" style="justify-content:space-between;padding:11px 16px;border-top:1px solid var(--line)"><span>' + esc(h.name) + '</span><span>' + (h.pos != null ? '<b>' + U.ordinal(h.pos) + '</b> <span class="muted">· ' + h.pts + ' pts</span>' : '<span class="muted">9 holes · ' + h.pts + ' pts</span>') + '</span></div>'; }).join('')
        : '<p class="muted" style="padding:0 16px">Nothing yet.</p>') + '</section>');
  }

  /* ───────── events ───────── */
  function bind() {
    var q = function (s) { return $(s); }, all = function (s) { return document.querySelectorAll(s); };
    if (q('#lgo')) q('#lgo').onclick = function () { D.auth.signInName(q('#ln').value.trim() || 'Player'); };
    if (q('#gGo')) q('#gGo').onclick = function () { D.auth.signInGoogle().catch(U.fail); };
    if (q('#eGo')) q('#eGo').onclick = function () { D.auth.signInEmail(q('#em').value.trim(), q('#pw').value).catch(U.authFail); };
    if (q('#eNew')) q('#eNew').onclick = function () { D.auth.signUpEmail(q('#em').value.trim(), q('#pw').value, q('#em').value.split('@')[0]).catch(U.authFail); };
    if (q('#so')) q('#so').onclick = function () { S.menuOpen = false; S.groups = []; D.auth.signOut(); go('home'); };
    if (q('#menuGo')) q('#menuGo').onclick = function () { S.menuOpen = true; render(); };
    if (q('#menuBg')) q('#menuBg').onclick = function (e) { if (e.target.id === 'menuBg') { S.menuOpen = false; render(); } };
    if (q('#menuT')) q('#menuT').onclick = function () { S.menuOpen = false; render(); };
    if (q('#bell')) q('#bell').onclick = function () { if (S.gid && S.me && S.me.status === 'approved') go('feed'); else U.toast('No notifications yet'); };
    all('[data-off]').forEach(function (b) { b.onclick = function () { U.toast(b.dataset.off === 'nl' ? 'Dutch follows after this test' : 'Not part of this test. Go to Menu › Tournaments'); }; });
    all('[data-open]').forEach(function (b) { b.onclick = function () { openGroup(b.dataset.open); go('group'); }; });
    if (q('#jgo')) q('#jgo').onclick = function () {
      var code = q('#jc').value.trim().toUpperCase(), h = parseFloat(q('#jh').value.replace(',', '.'));
      if (code.length !== 5) return U.toast('The code has 5 characters', true); if (!q('#jn').value.trim()) return U.toast('Fill in your name', true); if (isNaN(h)) return U.toast('Fill in your handicap index', true);
      this.disabled = true;
      M.requestJoin(S.user, code, { name: q('#jn').value.trim(), hcp: h, gender: q('#jg').value })
        .then(function (gc) { if (gc.already) U.toast(gc.already === 'approved' ? 'You are already a member with this account' : 'You already asked to join. The organizer still has to approve you'); return loadGroups().then(function () { openGroup(gc.groupId); go('group'); }); })
        .catch(function (e) { q('#jgo').disabled = false; console.warn('join', e); U.toast(/not found/i.test(e.message) ? (D.mode === 'local' ? 'Code not found. This phone or browser is in demo mode: open the page without ?local=1' : 'Code not found. Check the code on Group home. Is the manager signed in with an email address, not in demo mode?') : /permission/i.test(e.message) ? 'The code is right, but the test database refused the request. Are the newest Firebase rules published?' : e.message, true); });
    };
    all('[data-date]').forEach(function (b) { b.onclick = function () {
      var mine = pollSel(S.ev).slice(), d = b.dataset.date, i = mine.indexOf(d); if (i >= 0) mine.splice(i, 1); else mine.push(d);
      S.poll.sel = mine.sort(); S.poll.open = true; render();
    }; });
    if (q('#pollFold')) q('#pollFold').onclick = function () { S.poll.open = this.getAttribute('aria-expanded') !== 'true'; render(); };
    if (q('#pollSend')) q('#pollSend').onclick = function () {
      var ev = S.ev, mine = pollSel(ev).filter(function (d) { return (ev.pollDates || []).indexOf(d) >= 0; }); this.disabled = true;
      M.setAvailability(S.gid, ev._id, S.user.uid, S.me.name, mine).then(function () {
        S.myAvail = { dates: mine }; S.poll = { eid: ev._id, sel: null, open: false }; U.toast(mine.length ? 'Sent: the organizer has your dates' : 'Sent without dates. You can still register later'); render(); window.scrollTo(0, 0);
      }).catch(function (e) { U.fail(e); drawn.html = null; render(); });
    };
    if (q('#in')) q('#in').onclick = function () { M.answer(S.gid, S.ev._id, Object.assign({ _id: S.user.uid }, S.me), 'in').then(function () { U.toast('You are in'); }).catch(U.fail); };
    if (q('#out')) q('#out').onclick = function () { M.answer(S.gid, S.ev._id, Object.assign({ _id: S.user.uid }, S.me), 'out').catch(U.fail); };
    if (q('#claim')) q('#claim').onclick = function () { var f = myFlight(); M.claimScorer(S.gid, S.ev._id, f._id, { uid: S.user.uid, displayName: S.me.name }).then(function () { S.openFirst = true; if (S.route === 'card') render(); else go('card'); }).catch(U.fail); };
    if (q('#takeover')) q('#takeover').onclick = function () { var f = myFlight(); S.fakeIdle = 0; M.claimScorer(S.gid, S.ev._id, f._id, { uid: S.user.uid, displayName: S.me.name }).then(function () { U.toast('You keep score now'); S.openFirst = true; render(); }).catch(U.fail); };
    all('[data-cell]').forEach(function (b) { b.onclick = function () { var p = b.dataset.cell.split(':'); S.sheet = { kind: 'score', entryId: p[0], hole: +p[1] }; render(); }; });
    var shown = S.sheet; // the player and hole this keypad was drawn for
    all('[data-k]').forEach(function (b) { b.onclick = function () { if (S.sheet === shown) enter(shown.entryId, shown.hole, +b.dataset.k); }; });
    if (q('#kClose')) q('#kClose').onclick = function () { S.sheet = null; render(); };
    if (q('#sbg')) q('#sbg').onclick = function (e) { if (e.target.id === 'sbg') { S.sheet = null; render(); } };
    function afterPin(hole) { S.sheet = nextOpen(hole); render(); }
    if (q('#pinSkip')) q('#pinSkip').onclick = function () { afterPin(S.sheet.hole); };
    if (q('#pinM')) q('#pinM').oninput = function () { var v = M.parseMetres(this.value); q('#pinSay').textContent = v ? 'Saved as ' + v + ' m' : this.value ? 'Not clear yet. For example 2.5 or 2,5' : 'With a dot or a comma, for example 2.5 or 2,5'; };
    if (q('#pinGo')) q('#pinGo').onclick = function () {
      var who = q('#pinWho').value, m = M.parseMetres(q('#pinM').value), hole = S.sheet.hole;
      if (!who) return afterPin(hole); if (!m) return U.toast('Write the distance in metres, for example 2.5', true);
      var e = entryById(who);
      M.setPin(S.gid, S.ev._id, hole, { entryId: who, name: e.name, metres: m, flightId: myFlight()._id })
        .then(function (r) { U.toast(r.lead ? e.name + ' leads hole ' + hole : 'Not closer than ' + r.kept.name + ' (' + r.kept.metres + ' m)'); afterPin(hole); }).catch(U.fail);
    };
    all('[data-bf]').forEach(function (b) { b.onclick = function () { S.boardFmt = b.dataset.bf; render(); }; });
    all('[data-past]').forEach(function (b) { b.onclick = function () { var ev = doneById(b.dataset.past); if (!ev) return; S.pastEid = ev._id; S.boardFmt = null; showEvent(ev); go('board'); window.scrollTo(0, 0); }; });
    all('[data-pickev]').forEach(function (b) { b.onclick = function () {
      S.pickEid = b.dataset.pickev; var ev = S.events.filter(function (e) { return e._id === S.pickEid; })[0];
      if (ev && (!S.ev || S.ev._id !== ev._id)) { watchEvent(S.gid, ev._id); S.ev = ev; S.season = null; loadEvCourse(); render(); }
    }; });
    all('[data-view]').forEach(function (b) { b.onclick = function () { S.cardView = b.dataset.view; render(); }; });
    all('[data-pview]').forEach(function (b) { b.onclick = function () { S.profileView = b.dataset.pview; render(); }; });
    if (q('#fakeIdle')) q('#fakeIdle').onclick = function () { S.fakeIdle = TAKEOVER_MS; render(); };
    if (q('#finish')) q('#finish').onclick = function () { S.sheet = { kind: 'finish' }; render(); };
    if (q('#finKeep')) q('#finKeep').onclick = function () {
      var lp = loop(), ms = mergedScores(), miss = missing(flightPlayers(myFlight(), lp, ms), ms, lp);
      S.sheet = miss.length ? nextOpen(miss[0] - 1) : null; render();
    };
    if (q('#finYes')) q('#finYes').onclick = function () {
      var f = myFlight(); S.sheet = null;
      M.finishFlight(S.gid, S.ev._id, f._id, S.user).then(function () { U.toast('Flight finished'); render(); maybeConclude(); }).catch(U.fail);
    };
  }

  var queued = false, drawn = { html: null }, lateTimer = null, pressed = U.holdWhilePressed(function () { render(); });
  /** Someone is typing or choosing here: a redraw would close the phone's keyboard and swallow characters. */
  function busyTyping() {
    if (S.sheet && S.sheet.kind === 'pin' && drawn.sheet === S.sheet && $('#pinM')) return true; // drawn once, until it closes
    var a = document.activeElement; return !!(a && a.isConnected && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && drawn.route === S.route && drawn.user === S.user && drawn.sheet === S.sheet && drawn.menu === S.menuOpen);
  }
  document.addEventListener('focusout', function () { clearTimeout(lateTimer); lateTimer = setTimeout(function () { if (S.late) render(); }, 500); });
  function render() {
    if (queued) return; queued = true;
    requestAnimationFrame(function () {
      queued = false; if (pressed()) return; if (busyTyping()) { S.late = true; return; } S.late = false;
      var app = EMB ? HOST.root() : $('#app'), keep = {}, html;
      ['jc', 'jn', 'jh', 'jg', 'pinM', 'pinWho', 'ln', 'lgCorr'].forEach(function (id) { var el = document.getElementById(id); if (el) keep[id] = el.value; });
      var focus = document.activeElement && document.activeElement.id;
      if (EMB && S.route === 'home') S.route = 't';
      if (!S.user) html = EMB ? '<div class="p-main"><p class="muted">Sign in to see your groups.</p></div>' : vSignIn();
      else if (S.route === 'home') html = vHome();
      else if (S.route === 't' || !S.gid) html = vList();
      else if (S.route.indexOf('lg') === 0 && window.PMLeaguePlay && S.me && S.me.status === 'approved') html = window.PMLeaguePlay.view() || vGroup();
      else html = (S.route.indexOf('profile') === 0 ? vProfile : S.route.indexOf('round/') === 0 ? vRound : { group: vGroup, card: vCard, board: vBoard, feed: vFeed, season: vSeason, past: vPast }[S.route] || vGroup)();
      drawn.route = S.route; drawn.user = S.user; drawn.sheet = S.sheet; drawn.menu = S.menuOpen;
      if (html === drawn.html) return; // nothing changed on this page
      drawn.html = html; app.innerHTML = html;
      Object.keys(keep).forEach(function (id) { var el = document.getElementById(id); if (el) el.value = keep[id]; });
      if (focus && document.getElementById(focus)) document.getElementById(focus).focus();
      bind(); if (window.PMLeaguePlay) window.PMLeaguePlay.bind();
      if (EMB && $('#tmLeave')) $('#tmLeave').onclick = function () { HOST.leave(); };
    });
  }

  if (window.PMLeaguePlay) window.PMLeaguePlay.init({ S: S, page: page, head: head, render: render, go: go });
  S.route = EMB ? 't' : location.hash.slice(1) || 'home';
  if (EMB && HOST.link) { S.link = HOST.link; S.route = 'ev/' + HOST.link.gid + '/' + HOST.link.eid; }
  readLink();
  D.auth.onChange(function (u) {
    S.user = u; clear(S.un); clear(S.unE); S.gid = null; S.me = null;
    if (!u) { render(); return; }
    loadGroups().then(function () {
      if (!followLink()) {
        var want = localStorage.getItem('pm_play_gid');
        if (want && S.groups.some(function (g) { return g.gid === want; })) openGroup(want);
      }
      flushAll();
    });
    render();
  });
  window.PMPlayerState = S; // for tests
  /** The player app calls this when the module opens again, for example from a new invitation link. */
  window.PMTournaments = { open: function (link) { if (link) { S.link = link; if (S.user && S.groups) followLink(); } else if (S.route.indexOf('ev/') === 0) go('t'); else render(); },
    stop: function () { clear(S.un); clear(S.unE); S.user = null; } };
})();
