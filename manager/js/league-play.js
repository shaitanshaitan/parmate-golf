/* Parmate Manager · member side of the League (match play), screens 1 to 9 of the League artboards (19 Dec 2026).
 * Plugs into player.js through window.PMPlayer (state, page, head, render, go). Routes start with "lg".
 * Scoring works like the 1vs1 match in the player app: a score box per player opens the numpad, after a score it moves
 * to the other player, and each player has their own Concede button (the player who gives up the hole clicks it).
 */
(function () {
  'use strict';
  var D = window.PMDB, M = window.PMModel, U = window.PMUI, LG = window.PMLeague, MC = window.PMMatch;
  var esc = U.esc, P = null;
  var LS = { leagues: [], lg: null, matches: [], courses: {}, unM: null, opp: null, slots: null, msg: '', courseId: null, hole: {}, pad: null,
    start: null, startIdx: {}, corr: null, seen: null, gid: null };

  /* ───────── data ───────── */
  function watch(gid, un) {
    LS.gid = gid; LS.leagues = []; LS.lg = null; LS.matches = []; LS.seen = null;
    LS.viewId = null; LS.past = null;
    un.push(function () { if (LS.unM) { LS.unM(); LS.unM = null; } });
    un.push(LG.watchLeagues(gid, function (l) { LS.leagues = l; pick(); P.render(); }));
  }
  /** The League shown: a finished one picked from Past events, else the one running now. */
  function pick() {
    var cur = LG.current(LS.leagues || [], LS.viewId);
    // (re)subscribe when the League changes, or when the group's watches were cleared and opened again
    if (cur && (!LS.lg || LS.lg._id !== cur._id || !LS.unM)) { if (LS.unM) LS.unM(); if (!LS.lg || LS.lg._id !== cur._id) { LS.matches = []; LS.seen = null; } LS.unM = LG.watchMatches(LS.gid, cur._id, onMatches); }
    LS.lg = cur; if (cur) course(cur.courseId);
  }
  function viewing() { return LS.viewId && LS.lg && LS.lg._id === LS.viewId && LG.current(LS.leagues, null) && LG.current(LS.leagues, null)._id !== LS.viewId; }
  /** Finished Leagues for the member's Past events (winner and the member's own place). */
  function pastList() {
    var done = (LS.leagues || []).filter(function (l) { return l.status === 'done'; }), key = done.map(function (l) { return l._id + (l.doneAt || ''); }).join();
    if (!done.length) return [];
    if (!LS.past || LS.past.key !== key) { var c = LS.past = { key: key, list: null }; Promise.all(done.map(function (l) { return LG.summary(LS.gid, l, members()); })).then(function (x) { c.list = x; P.render(); }).catch(U.fail); }
    return LS.past.list;
  }
  function pastHtml() {
    var l = pastList(); if (l === null) return '<p class="muted">Loading…</p>';
    var me = meId();
    return l.map(function (x) {
      var mine = x.table.filter(function (r) { return r.id === me; })[0];
      return '<button class="p-card row pastgo" data-pastlg="' + x.lg._id + '"><span><b>' + esc(x.lg.name) + '</b><span class="small muted">' + U.fmtDate(x.lg.start) + ' to ' + U.fmtDate(x.lg.end) + ' ' + String(x.lg.end).slice(0, 4) + ' · match play League · ' + x.lg.holes + ' holes</span>' +
        (x.first ? '<span class="small">Champion: ' + esc(x.first.name) + '</span>' : '') +
        '<span class="small" style="color:var(--brand);font-weight:600">' + (mine && mine.p ? 'You finished ' + U.ordinal(mine.pos) + ' in the table, ' + mine.pts + ' points' : 'You did not play') + '</span></span><i class="go" aria-hidden="true">›</i></button>';
    }).join('');
  }
  function onMatches(l) {
    var prev = LS.seen; LS.matches = l; LS.seen = {};
    l.forEach(function (m) { LS.seen[m._id] = m.status; });
    if (prev) l.forEach(function (m) { // short messages, like the bell in the 1vs1 match
      var was = prev[m._id], me = meId(), uid = P.S.user && P.S.user.uid;
      if (m.turn === me && m.status === 'challenge' && was !== 'challenge') U.toast(LG.other(m, me).name + (m.round !== 'league' ? ' proposes dates for your ' + LG.ROUND_NAME[m.round] : ' challenges you'));
      if (was === 'challenge' && m.status === 'planned' && m.by === me) U.toast(LG.other(m, me).name + ' accepted: ' + U.fmtDate(m.date) + ' ' + m.time);
      if (m.followers && m.followers[uid] && !LG.side(m, me) && was && was !== m.status && (m.status === 'live' || m.status === 'done')) U.toast(m.a.name + ' vs ' + m.b.name + (m.status === 'live' ? ' has started' : ': ' + resultLine(m)));
    });
    P.render();
  }
  function course(id) {
    id = id || 'golf-amsteldijk';
    if (LS.courses[id]) return LS.courses[id];
    LS.courses[id] = null; M.loadCourse(id).then(function (c) { LS.courses[id] = c; P.render(); });
    return null;
  }
  function loopOf(m) { var c = course(m && m.courseId || LS.lg.courseId); return c ? LG.loopFor(c, LS.lg) : null; }
  function calcOf(m) { var lp = loopOf(m); return lp ? MC.calc(m, lp, LG.opts(LS.lg)) : null; }
  function meId() { return P.S.me ? P.S.me._id || P.S.user.uid : P.S.user.uid; }
  function meRec() { return Object.assign({ _id: meId() }, P.S.me); }
  function members() { return (P.S.memberList || []).filter(function (m) { return m.status === 'approved'; }); }
  function league() { return (LS.matches || []).filter(function (m) { return !m.round || m.round === 'league'; }); }
  function table() { return MC.standings(members(), league(), LS.lg.points); }
  function byId(id) { return LS.matches.filter(function (m) { return m._id === id; })[0]; }
  function mine(m) { return !!LG.side(m, meId()); }
  function resultLine(m) {
    if (!m.result) return '';
    if (m.result.winner === 'H') return 'all square';
    return (m.result.winner === 'a' ? m.a : m.b).name + ' won ' + m.result.text;
  }
  function when(m) { return m.date ? U.fmtDate(m.date) + (m.time ? ' · ' + esc(m.time) : '') : ''; }
  function stateText(m, r) {
    if (!r) return '';
    var st = r.state, o = r.out;
    if (o.done) return o.winner === 'H' ? 'All square' : (o.winner === 'a' ? m.a : m.b).name.split(' ')[0] + ' wins ' + o.text;
    if (st.allSquareEnd) return 'All square · sudden death';
    if (!st.up) return 'All square';
    return (st.up > 0 ? m.a : m.b).name.split(' ')[0] + ' ' + Math.abs(st.up) + ' up';
  }
  function subText(r) {
    if (!r) return '';
    var st = r.state;
    if (r.out.done) return r.state.played + ' holes played';
    if (st.allSquareEnd) return 'extra hole ' + (r.extra.length + 1);
    return (st.played ? 'after ' + st.played + ' · ' : '') + st.left + ' to play' + (st.dormie ? ' · dormie' : '');
  }
  function pill(text, kind) { var c = { win: 'background:var(--brand);color:#fff', tie: 'background:var(--goldwash);color:var(--goldink)', loss: 'background:#eef1ec;color:var(--muted)',
    live: 'background:#c0392b;color:#fff', plan: 'background:var(--chip);color:var(--deep)', wait: 'background:var(--goldwash);color:var(--goldink)' }[kind] || '';
    return '<span class="pill lg-pill" style="' + c + '">' + text + '</span>'; }

  /* ───────── layout ───────── */
  function lgHead(title, back) {
    return P.head(title || (P.S.group ? P.S.group.name : 'League'), '', back || 'lg', true) +
      (viewing() ? '<div class="note row" style="justify-content:space-between;flex-wrap:nowrap;margin:10px 16px 0"><span>You are looking at ' + esc(LS.lg.name) + ', a past League.</span><button class="btn link" data-lgcur style="white-space:nowrap;font-weight:600">Current League</button></div>' : '');
  }
  function subTabs() {
    var r = P.S.route;
    return '<nav class="lg-tabs" aria-label="League">' + [['lg', 'League'], ['lg/mine', 'My matches'], ['lg/follow', 'Follow']].map(function (t) {
      return '<a href="#' + t[0] + '" class="' + (r === t[0] ? 'on' : '') + '">' + t[1] + '</a>'; }).join('') + '</nav>';
  }
  function intro() { var lg = LS.lg; return '<div class="small muted">' + esc(lg.name) + ' · ' + U.fmtDate(lg.start) + ' to ' + U.fmtDate(lg.end) + ' · ' + lg.holes + ' holes match play</div>'; }
  function matchRow(m, extra) {
    var me = meId(), o = mine(m) ? 'vs ' + esc(LG.other(m, me).name) : esc(m.a.name) + ' vs ' + esc(m.b.name);
    return '<a class="lg-row" href="#lg/m/' + m._id + '"><span class="lg-main"><b>' + o + '</b><span class="small muted">' + extra + '</span></span>' + (arguments[2] || '') + '</a>';
  }

  /* 1 League table */
  function vTable() {
    var lg = LS.lg, t = table(), me = meId(), my = t.filter(function (r) { return r.id === me; })[0], po = lg.playoffs && lg.playoffs.on !== false;
    var left = 0, twice = 0, once = 0; members().forEach(function (m) { if (m._id === me) return; var n = MC.pairCount(LS.matches, me, m._id), l = Math.max(0, (lg.maxPerPair || 2) - n); left += l; if (l === 2) twice++; else if (l === 1) once++; });
    var live = LS.matches.filter(function (m) { return m.status === 'live'; });
    var body = subTabs() + intro();
    if (lg.status !== 'open') body += '<a class="note row lg-go" href="#lg/playoffs"><span><b>' + (lg.status === 'done' ? 'The League is finished' : 'Play-offs') + '</b><br><span class="small">' + (lg.status === 'done' ? 'See the final and the podium' : 'The top 4 play for 1st, 2nd and 3rd') + '</span></span><i aria-hidden="true">›</i></a>';
    if (my) body += '<section class="lg-hero"><div class="row" style="justify-content:space-between;align-items:flex-end"><div><div class="small">Your place</div><div class="lg-big">' + (my.p ? U.ordinal(my.pos) : '-') + '</div></div>' +
      '<div style="text-align:right"><div class="lg-big gold">' + my.pts + '</div><div class="small">points from ' + my.p + (my.p === 1 ? ' match' : ' matches') + '</div></div></div>' +
      (lg.status === 'open' ? '<div class="small">You can still play ' + left + (left === 1 ? ' match' : ' matches') + (lg.maxPerPair === 2 ? ': ' + twice + ' members twice, ' + once + ' once more.' : '.') + '</div><a class="btn big gold" href="#lg/challenge">Challenge a member</a>' : '') + '</section>';
    live.forEach(function (m) { var r = calcOf(m); body += '<a class="p-card lg-live" href="#lg/m/' + m._id + '"><span class="lg-dot" aria-hidden="true"></span><span style="flex:1"><b>Live now</b> · ' + esc(m.a.name) + ' vs ' + esc(m.b.name) + '<br><span class="small muted">' + stateText(m, r) + (r ? ' · ' + subText(r) : '') + ' · ' + Object.keys(m.followers || {}).length + ' following</span></span><span class="lg-link">Watch</span></a>'; });
    body += '<div class="p-card lg-table" style="padding:0"><div class="lg-tr lg-th"><span>#</span><span>Player</span><span>P</span><span>W</span><span>T</span><span>L</span><span>Pts</span></div>' +
      t.map(function (r, i) {
        return (po && i === 4 ? '<div class="lg-line">Top 4 play the play-offs</div>' : '') +
          '<div class="lg-tr' + (r.id === me ? ' me' : '') + '"><b>' + (r.p ? r.pos + (r.shared ? '=' : '') : '-') + '</b><span class="lg-name">' + esc(r.name) + (r.id === me ? ' (you)' : '') + '</span><span>' + r.p + '</span><span>' + r.w + '</span><span>' + r.t + '</span><span>' + r.l + '</span><b>' + r.pts + '</b></div>'; }).join('') + '</div>';
    var tie = t.filter(function (r) { return r.byH2h; })[0];
    body += '<div class="small muted col" style="gap:4px"><span>Win ' + lg.points.win + ' points · Tie ' + lg.points.tie + ' point' + (lg.points.tie === 1 ? '' : 's') + ' · Loss ' + lg.points.loss + ' points.</span><span>Equal points: head to head first, then most wins. Still equal (=): the organizer decides.</span>' +
      (tie ? '<span>' + esc(tie.name) + ' is placed on head to head.</span>' : '') + '</div>';
    return P.page(lgHead(), body);
  }

  /* 2 Challenge a member */
  function vChallenge() {
    var lg = LS.lg, me = meRec(), list = members().filter(function (m) { return m._id !== me._id; }).sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); });
    if (!LS.slots) LS.slots = [{ date: '', time: '' }, { date: '', time: '' }];
    var cid = LS.courseId || lg.courseId, body = '';
    if (lg.status !== 'open') return P.page(lgHead('Challenge a member'), '<div class="p-card muted">The League is closed for new matches.</div>');
    body += '<section class="col" style="gap:8px"><h3 class="lg-lb">1 · Who do you want to play?</h3>' + list.map(function (m) {
      var n = MC.pairCount(LS.matches, me._id, m._id), l = Math.max(0, (lg.maxPerPair || 2) - n), why = LG.canChallenge(lg, LS.matches, me, m);
      var open = LS.matches.filter(function (x) { return LG.ACTIVE.indexOf(x.status) >= 0 && (!x.round || x.round === 'league') && LG.side(x, me._id) && LG.side(x, m._id); })[0];
      var last = LS.matches.filter(function (x) { return x.status === 'done' && (!x.round || x.round === 'league') && LG.side(x, me._id) && LG.side(x, m._id); }).sort(function (a, b) { return (b.confirmedAt || 0) - (a.confirmedAt || 0); })[0];
      var sub = open ? (open.status === 'challenge' ? (open.turn === me._id ? 'Challenged you, answer in My matches' : 'Challenge sent, waiting for ' + esc(m.name.split(' ')[0])) : 'Match planned ' + when(open)) :
        last ? n + ' played · ' + (last.result.winner === 'H' ? 'all square' : (last.result.winner === LG.side(last, me._id) ? 'you won ' : esc(m.name.split(' ')[0]) + ' won ') + esc(last.result.text)) : 'Not played yet';
      var badge = open ? pill('Open', 'wait') : l ? pill(l + ' left', l === 2 ? 'plan' : 'win') : pill('Done', 'loss');
      return '<button class="lg-opp' + (LS.opp === m._id ? ' on' : '') + '" data-opp="' + esc(m._id) + '"' + (why ? ' disabled' : '') + '>' + U.av(m.name, 34) + '<span class="lg-main"><b>' + esc(m.name) + '</b><span class="small muted">' + sub + '</span></span>' + badge + '</button>';
    }).join('') + '</section>';
    var cs = (window.PMLeaguePlay.courseList || []);
    body += '<section class="col" style="gap:8px"><h3 class="lg-lb">2 · Where</h3><div class="field"><label for="lgCourse">Course</label><select id="lgCourse"' + (lg.otherCourses === false ? ' disabled' : '') + '>' +
      (cs.length ? cs : [{ courseId: lg.courseId, name: lg.courseName }]).filter(function (c) { return lg.otherCourses !== false || c.courseId === lg.courseId; }).map(function (c) {
        return '<option value="' + esc(c.courseId) + '"' + (c.courseId === cid ? ' selected' : '') + '>' + esc(c.name) + (c.courseId === lg.courseId ? ' (home course)' : '') + '</option>'; }).join('') + '</select></div>' +
      '<div class="small muted">' + lg.holes + ' holes, match play with handicap. Each player plays from their own tee.</div></section>';
    body += '<section class="col" style="gap:8px"><h3 class="lg-lb">3 · When (1 to 3 options)</h3>' + slotEditor() + '</section>';
    body += '<div class="field"><label for="lgMsg">Message (optional)</label><textarea id="lgMsg" rows="2" placeholder="e.g. Coffee after?">' + esc(LS.msg) + '</textarea></div>' +
      '<button class="btn big" id="lgSend">Send challenge</button><p class="small muted" style="margin:0">' + (LS.opp ? esc((list.filter(function (m) { return m._id === LS.opp; })[0] || {}).name || '') : 'Your opponent') + ' gets a notification and picks one of your options, suggests other dates or declines. Nothing counts until the match is played.</p>';
    return P.page(lgHead('Challenge a member'), body);
  }
  function slotEditor() {
    return LS.slots.map(function (s, i) {
      return '<div class="lg-slot"><input type="date" id="lgD' + i + '" aria-label="Date, option ' + (i + 1) + '" value="' + esc(s.date) + '" data-slot="' + i + '" data-k="date"><input type="time" id="lgT' + i + '" aria-label="Tee time, option ' + (i + 1) + '" value="' + esc(s.time) + '" data-slot="' + i + '" data-k="time" step="600">' +
        '<button class="lg-x" data-rmslot="' + i + '" aria-label="Remove option ' + (i + 1) + '"' + (LS.slots.length < 2 ? ' disabled' : '') + '>×</button></div>'; }).join('') +
      (LS.slots.length < 3 ? '<button class="lg-add" id="lgAddSlot">+ Add ' + (LS.slots.length === 1 ? 'a second' : 'a third') + ' option</button>' : '');
  }
  function readSlots() {
    var out = LS.slots.filter(function (s) { return s.date; });
    if (!out.length) { U.toast('Pick at least one date', true); return null; }
    var bad = out.filter(function (s) { return !s.time; })[0]; if (bad) { U.toast('Add a tee time to each date', true); return null; }
    return out.map(function (s) { return { date: s.date, time: s.time }; });
  }

  /* 3 to 7: one match, whatever its state */
  function vMatch() {
    var id = P.S.route.slice(5), m = byId(id);
    if (!m) return P.page(lgHead('Match'), '<div class="p-card muted">' + (LS.matches.length ? 'This match is not there any more.' : 'Loading…') + '</div>');
    var me = meId(), sd = LG.side(m, me), opp = sd ? LG.other(m, me) : null, round = LG.ROUND_NAME[m.round || 'league'];
    var title = sd ? (m.status === 'challenge' && m.turn === me ? 'New challenge' : 'vs ' + opp.name) : m.a.name + ' vs ' + m.b.name;
    var top = '<div class="small muted">' + esc(round) + ' · ' + esc(m.courseName || LS.lg.courseName) + ' · ' + LS.lg.holes + ' holes</div>';
    if (m.status === 'challenge') return P.page(lgHead(title, 'lg/mine'), top + challengeView(m, me, sd));
    if (m.status === 'toplan') return P.page(lgHead(title, 'lg/playoffs'), top + toPlanView(m, sd));
    if (m.status === 'planned') return P.page(lgHead(title, 'lg/mine'), top + (sd && LS.start === m._id ? startView(m) : plannedView(m, sd)));
    if (m.status === 'live') return P.page(lgHead(title, sd ? 'lg/mine' : 'lg/follow'), top + (sd ? playView(m, sd) : watchView(m)));
    if (m.status === 'done') return P.page(lgHead(sd ? 'Match finished' : title, sd ? 'lg/mine' : 'lg/follow'), top + doneView(m, sd));
    return P.page(lgHead(title, 'lg/mine'), top + '<div class="p-card muted">This challenge was ' + (m.status === 'declined' ? 'declined' : 'cancelled') + '. It does not count.</div>');
  }
  function h2hText(m) {
    var me = meId(), opp = LG.other(m, me);
    var prev = LS.matches.filter(function (x) { return x._id !== m._id && x.status === 'done' && (!x.round || x.round === 'league') && LG.side(x, me) && LG.side(x, opp.id); });
    if (!prev.length) return 'Your first League match against each other';
    var x = prev[0]; return 'Match 1: ' + (x.result.winner === 'H' ? 'all square' : x.result.winner === LG.side(x, me) ? 'you won ' + esc(x.result.text) : esc(opp.name.split(' ')[0]) + ' won ' + esc(x.result.text));
  }
  function challengeView(m, me, sd) {
    var opp = sd ? LG.other(m, me) : null, by = m.by === m.a.id ? m.a : m.b, k = LS.startIdx[m._id] || 0;
    if (!sd) return '<div class="p-card"><b>' + esc(by.name) + '</b> proposed dates. Waiting for an answer.</div>';
    if (m.turn !== me) return '<div class="p-card col"><h2>Waiting for ' + esc(opp.name) + '</h2><p class="muted" style="margin:0">You proposed:</p>' + m.slots.map(function (s) { return '<div class="lg-slotline">' + U.fmtDate(s.date) + ' · ' + esc(s.time) + '</div>'; }).join('') +
      '<p class="small muted" style="margin:0">' + esc(opp.name.split(' ')[0]) + ' picks one, suggests other dates or declines.</p></div>' + (m.round === 'league' || !m.round ? '<button class="btn sec" id="lgCancel">Cancel challenge</button>' : '') + testAnswer(m, opp);
    if (LS.slots && LS.counter === m._id) return '<div class="p-card col"><h2>Suggest other dates</h2><p class="small muted" style="margin:0">1 to 3 options, sent back to ' + esc(opp.name.split(' ')[0]) + '.</p>' + slotEditor() + '<button class="btn big" id="lgCounterSend">Send dates</button><button class="btn sec" id="lgCounterBack">Back</button></div>';
    return '<section class="p-card col"><div class="row" style="flex-wrap:nowrap">' + U.av(by.name, 48) + '<div><h2>' + esc(by.name) + (m.round && m.round !== 'league' ? ' proposes dates' : ' challenges you') + '</h2><div class="small muted">' + esc(m.courseName) + '</div></div></div>' +
      (m.message ? '<div class="lg-msg">“' + esc(m.message) + '”</div>' : '') + (m.round === 'league' || !m.round ? '<div class="small muted">' + h2hText(m) + '</div>' : '') + '</section>' +
      '<section class="col" style="gap:8px"><h3 class="lg-lb">Pick a date</h3>' + m.slots.map(function (s, i) {
        return '<label class="lg-pick' + (i === k ? ' on' : '') + '"><input type="radio" name="lgSlot" value="' + i + '"' + (i === k ? ' checked' : '') + ' data-pick="' + i + '"><span style="flex:1"><b>' + U.fmtDate(s.date) + '</b> · ' + esc(s.time) + '</span><span class="small muted">Option ' + (i + 1) + '</span></label>'; }).join('') + '</section>' +
      '<button class="btn big" id="lgAccept">Accept ' + U.fmtDate(m.slots[k].date) + '</button><div class="row" style="flex-wrap:nowrap"><button class="btn sec" style="flex:1" id="lgCounter">Suggest other dates</button>' +
      (m.round === 'league' || !m.round ? '<button class="btn sec lg-red" style="flex:1" id="lgDecline">Decline</button>' : '') + '</div>' +
      '<p class="small muted" style="margin:0">' + (m.round === 'league' || !m.round ? 'Declining costs no points; ' + esc(by.name.split(' ')[0]) + ' can challenge you again later.' : 'Play-off matches are played before the deadline the organizer set.') + '</p>';
  }
  function testAnswer(m, opp) { return window.PM_CONFIG.testTools && /^demo-app-/.test(opp.uid || '') ? '<button class="btn gold" id="lgTestAnswer">Test: ' + esc(opp.name) + ' takes the first date</button>' : ''; }
  function toPlanView(m, sd) {
    var dl = LS.lg.deadlines || {}, d = m.round === 'final' || m.round === 'third' ? dl.final : dl.semi;
    if (!sd) return '<div class="p-card muted">' + esc(m.a.name) + ' and ' + esc(m.b.name) + ' still plan this match' + (d ? ', to be played by ' + U.fmtDate(d) : '') + '.</div>';
    if (!LS.slots || LS.counter !== m._id) { LS.slots = [{ date: '', time: '' }]; LS.counter = m._id; }
    return '<div class="p-card col"><h2>Plan your ' + esc(LG.ROUND_NAME[m.round]) + '</h2><p class="muted" style="margin:0">Against ' + esc(LG.other(m, meId()).name) + (d ? '. Play it by ' + U.fmtDate(d) : '') + '. Propose 1 to 3 dates.</p>' + slotEditor() + '<button class="btn big" id="lgCounterSend">Send dates</button></div>';
  }
  function plannedView(m, sd) {
    var me = meId(), f = !!(m.followers || {})[P.S.user.uid];
    var html = '<section class="p-card col"><div class="row" style="justify-content:space-between"><h2>' + (sd ? 'Match planned' : esc(m.a.name) + ' vs ' + esc(m.b.name)) + '</h2>' + pill('Planned', 'plan') + '</div>' +
      '<div>' + esc(m.a.name) + ' vs ' + esc(m.b.name) + '<br>' + when(m) + ' · ' + esc(m.courseName) + '</div>' + (sd ? '<div class="small muted">Book the tee time at the club as usual.</div>' : '') + '</section>';
    if (sd) html += '<button class="btn big" id="lgStartGo">Start match</button><div class="row" style="flex-wrap:nowrap"><button class="btn sec" style="flex:1" id="lgReplan">Change date</button>' + (m.round === 'league' || !m.round ? '<button class="btn sec lg-red" style="flex:1" id="lgCancel">Cancel match</button>' : '') + '</div>' +
      (LS.slots && LS.counter === m._id ? '<div class="p-card col"><h3>New dates for ' + esc(LG.other(m, me).name.split(' ')[0]) + '</h3>' + slotEditor() + '<button class="btn" id="lgCounterSend">Send dates</button></div>' : '');
    else html += followBtn(m, f);
    return html;
  }
  function followBtn(m, f) { return '<button class="btn ' + (f ? '' : 'sec') + ' big" data-follow="' + m._id + '">' + (f ? 'Following' : 'Follow this match') + '</button><p class="small muted" style="margin:0">Followers get a notice when the match starts and ends, and can watch it live.</p>'; }

  /* 5 Match day: handicaps and strokes */
  function startView(m) {
    var lp = loopOf(m); if (!lp) return '<div class="p-card muted">Loading the course…</div>';
    var hA = LS.hcp && LS.hcp.a != null ? LS.hcp.a : m.a.hcp, hB = LS.hcp && LS.hcp.b != null ? LS.hcp.b : m.b.hcp;
    var r = MC.calc(Object.assign({}, m, { hcpA: hA, hcpB: hB }), lp, LG.opts(LS.lg)), st = r.strokes, rec = st.receiver ? m[st.receiver] : null;
    function prow(p, sd, h, x) { return '<div class="lg-prow">' + U.av(p.name, 44) + '<div style="flex:1;min-width:0"><b>' + esc(p.name) + '</b>' + (p.id === meId() ? ' (you)' : '') + '<div class="small muted"><label for="lgH' + sd + '" class="sr-only">Handicap index of ' + esc(p.name) + '</label>HCP index <input id="lgH' + sd + '" class="lg-hin" inputmode="decimal" value="' + esc(h) + '"> · ' + esc(x.tee) + ' tee' + (x.capped ? ' · capped at ' + x.index : '') + '</div></div><div class="lg-ph"><b>' + x.ph + '</b><span>playing</span></div></div>'; }
    var holes = lp.indexPerHole.map(function (si, i) { var a = st.a[i], b = st.b[i], n = a || b; return '<div class="lg-hc' + (n ? ' on' : '') + '"><b>' + (i + 1) + '</b>SI ' + si + '<i>' + (n ? '•'.repeat(n) : '') + '</i></div>'; }).join('');
    var list = []; lp.indexPerHole.forEach(function (si, i) { if (st.a[i] || st.b[i]) list.push(i + 1); });
    return '<div class="small muted">' + when(m) + ' · ' + LS.lg.holes + ' holes match play · ' + (LS.lg.allowance === 0.75 ? 'three quarters of the difference' : LS.lg.allowance === 0.5 ? 'half the difference' : 'full handicap difference') + '</div>' +
      '<section class="col" style="gap:0"><h3 class="lg-lb">Check the handicaps</h3>' + prow(m.a, 'a', hA, r.a) + prow(m.b, 'b', hB, r.b) + '</section>' +
      '<section class="p-card col"><h2>' + (rec ? esc(rec.name) + ' receives ' + st.diff + (st.diff === 1 ? ' stroke' : ' strokes') : 'No strokes: same playing handicap') + '</h2>' +
      (rec ? '<p class="small muted" style="margin:0">The difference between the ' + LS.lg.holes + ' hole playing handicaps (' + Math.max(r.a.ph, r.b.ph) + ' minus ' + Math.min(r.a.ph, r.b.ph) + '), on the hardest holes first.</p>' : '') +
      '<div class="lg-holes" style="grid-template-columns:repeat(' + lp.holes + ',minmax(0,1fr))">' + holes + '</div>' + (list.length ? '<div class="small muted">Stroke holes: ' + list.join(', ') + '.</div>' : '') + '</section>' +
      '<div class="ok small">Both of you can enter both scores, like a 1vs1 match. ' + (LS.lg.stop !== false ? 'The match stops as soon as it is decided. ' : '') + 'Group members can follow this match live.</div>' +
      '<button class="btn big" id="lgTeeOff">Tee off</button><button class="btn sec" id="lgStartBack">Back</button>';
  }

  /* 6 Live scorecard (the scorecard table, then the 1vs1 score entry) */
  function cardTable(m, r, lp, cur) {
    var n = lp.holes, rows = '', max = Math.max(n, r.lastHole || 0, cur || 0, n + r.extra.length);
    var A = m.a.name.split(' ')[0], B = m.b.name.split(' ')[0];
    var up = 0;
    for (var k = 1; k <= max; k++) {
      var ch = MC.courseHole(k, n), x = (m.s || {})[String(k)] || {}, res = k <= n ? r.results[k - 1] : r.extra[k - n - 1];
      if (k <= n && res) up += res === 'a' ? 1 : res === 'b' ? -1 : 0;
      var cc = (m.c || {})[String(k)], txt = res ? (k > n ? (res === 'H' ? 'Halved' : (res === 'a' ? A : B) + ' wins') : up === 0 ? 'All square' : (up > 0 ? A : B) + ' ' + Math.abs(up) + ' up') : k === cur ? 'Playing' : '';
      var after = r.out.done && r.lastHole && k > r.lastHole;
      if (after) continue;
      function cell(sd) { var v = x[sd], won = res === sd; return '<span class="' + (won ? 'lg-won' : '') + '">' + (cc === sd ? 'conc.' : v == null ? '' : v === 0 ? 'P' : v) + (r.strokes[sd][ch - 1] ? '<sup>' + '•'.repeat(r.strokes[sd][ch - 1]) + '</sup>' : '') + '</span>'; }
      rows += '<div class="lg-sr' + (k === cur ? ' cur' : '') + '"><b>' + (k > n ? k + '<small> (' + ch + ')</small>' : k) + '</b><span>' + lp.parPerHole[ch - 1] + '</span><span class="muted">' + lp.indexPerHole[ch - 1] + '</span>' + cell('a') + cell('b') + '<span class="lg-mtxt">' + txt + '</span></div>';
    }
    return '<div class="p-card lg-card" style="padding:0"><div class="lg-sr lg-th"><span>Hole</span><span>Par</span><span>SI</span><span>' + esc(U.initials(m.a.name)) + '</span><span>' + esc(U.initials(m.b.name)) + '</span><span>Match</span></div>' + rows + '</div>';
  }
  function banner(m, r) {
    return '<section class="lg-banner"><div><b>' + esc(m.a.name) + '</b><span>plays off ' + r.a.ph + (r.strokes.receiver === 'a' ? ' · ' + r.strokes.diff + ' strokes' : '') + '</span></div>' +
      '<div class="lg-st"><b>' + esc(stateText(m, r)).toUpperCase() + '</b><span>' + subText(r) + '</span></div>' +
      '<div><b>' + esc(m.b.name) + '</b><span>plays off ' + r.b.ph + (r.strokes.receiver === 'b' ? ' · ' + r.strokes.diff + ' strokes' : '') + '</span></div></section>';
  }
  function playView(m, mySd) {
    var lp = loopOf(m); if (!lp) return '<div class="p-card muted">Loading the course…</div>';
    var r = MC.calc(m, lp, LG.opts(LS.lg)), n = lp.holes;
    var maxNav = r.out.done ? (r.lastHole || n) : (r.next || n), h = LS.hole[m._id] || (r.out.done ? r.lastHole || n : r.next || 1);
    if (h > maxNav) h = maxNav; LS.hole[m._id] = h;
    var ch = MC.courseHole(h, n), x = (m.s || {})[String(h)] || {}, cc = (m.c || {})[String(h)], res = h <= n ? r.results[h - 1] : r.extra[h - n - 1];
    function prow(sd) {
      var p = m[sd], k = r.strokes[sd][ch - 1], v = x[sd], act = LS.pad && LS.pad.mid === m._id && LS.pad.sd === sd && LS.pad.h === h;
      return '<div class="lg-prow' + (res === sd ? ' won' : '') + '">' + U.av(p.name, 36) + '<div style="flex:1;min-width:0"><b>' + esc(p.name) + '</b><div class="small muted">' + (k ? '•'.repeat(k) + ' ' + k + (k === 1 ? ' stroke' : ' strokes') : 'No stroke') + '</div></div>' +
        '<button class="lg-conc' + (cc === sd ? ' on' : '') + '" data-conc="' + sd + '" aria-pressed="' + (cc === sd) + '">' + (cc === sd ? 'Conceded' : 'Concede') + '</button>' +
        '<button class="lg-score' + (act ? ' act' : '') + '" data-pad="' + sd + '" aria-label="Score of ' + esc(p.name) + ' on hole ' + h + '"' + (cc ? ' disabled' : '') + '>' + (v == null ? '–' : v === 0 ? 'P' : v) + '</button></div>';
    }
    var A = m.a.name.split(' ')[0], B = m.b.name.split(' ')[0];
    var hr = res === 'H' ? 'Hole halved' : res ? (cc ? (cc === 'a' ? A : B) + ' concedes · ' : '') + (res === 'a' ? A : B) + ' wins the hole' : '';
    var dots = ''; for (var k = 1; k <= Math.max(n, maxNav); k++) { var rr = k <= n ? r.results[k - 1] : r.extra[k - n - 1]; if (r.out.done && r.lastHole && k > r.lastHole) break;
      dots += '<button class="lg-dotb ' + (rr === mySd ? 'won' : rr === 'H' ? 'halved' : rr ? 'lost' : '') + (k === h ? ' cur' : '') + '" data-hole="' + k + '" aria-label="Hole ' + k + '"' + (k > maxNav ? ' disabled' : '') + '></button>'; }
    var html = banner(m, r) + '<div class="small muted row" style="justify-content:space-between"><span>• = handicap stroke</span><span>' + Object.keys(m.followers || {}).length + ' following</span></div>' + cardTable(m, r, lp, r.out.done ? null : r.next);
    html += '<section class="p-card col lg-entry"><div class="lg-nav"><button class="lg-arrow" data-hole="' + (h - 1) + '" aria-label="Previous hole"' + (h <= 1 ? ' style="visibility:hidden"' : '') + '>‹</button><div><b>' + (h > n ? 'Extra hole ' + (h - n) : 'Hole ' + h + ' / ' + n) + '</b><div class="small muted">' + (h > n ? 'Hole ' + ch + ' · ' : '') + 'Par ' + lp.parPerHole[ch - 1] + ' · SI ' + lp.indexPerHole[ch - 1] + '</div></div>' +
      '<button class="lg-arrow" data-hole="' + (h + 1) + '" aria-label="Next hole"' + (h >= maxNav ? ' style="visibility:hidden"' : '') + '>›</button></div>' + prow('a') + prow('b') + '<div class="lg-hres" aria-live="polite">' + hr + '</div><div class="lg-dots">' + dots + '</div></section>';
    if (r.out.done) html += confirmBox(m, r);
    else html += '<p class="small muted" style="margin:0">Click a score box to open the numpad; after a score it moves to the other player. The player who gives up the hole clicks his own Concede. ' + (LS.lg.stop !== false ? 'When one player is more holes up than there are holes left, the match ends. Check the holes together, then one of you confirms the result.' : '') + '</p>' + (window.PM_CONFIG.testTools && /^demo-app-/.test(LG.other(m, meId()).uid || '') ? '<button class="btn gold" id="lgTestFinish">Test: play the other holes</button>' : '');
    if (LS.pad && LS.pad.mid === m._id) html += padHtml(m, lp);
    return html;
  }
  function padHtml(m, lp) {
    var p = m[LS.pad.sd], ch = MC.courseHole(LS.pad.h, lp.holes), keys = [];
    for (var i = 1; i <= 9; i++) keys.push('<button data-key="' + i + '">' + i + '</button>');
    return '<div class="sheet-bg" id="lgPadBg"><div class="sheet col" role="dialog" aria-label="Enter score"><div class="row" style="justify-content:space-between"><h2>' + esc(p.name) + '</h2><span class="muted">Hole ' + LS.pad.h + ' · par ' + lp.parPerHole[ch - 1] + '</span></div>' +
      '<div class="keypad lg-keys">' + keys.join('') + '<button data-key="10">10</button></div><div class="row" style="flex-wrap:nowrap"><button class="btn sec big" data-key="0">Pick up</button><button class="btn sec big" data-key="del">Clear</button><button class="btn sec big" id="lgPadClose">Close</button></div></div></div>';
  }
  function confirmBox(m, r) {
    var w = r.out.winner, pts = LS.lg.points, ko = m.round && m.round !== 'league';
    return '<section class="lg-result"><div class="lg-big">' + (w === 'H' ? 'All square' : esc((w === 'a' ? m.a : m.b).name) + ' wins ' + esc(r.out.text)) + '</div>' +
      (ko ? '<div class="small">' + esc(LG.ROUND_NAME[m.round]) + '</div>' : '<div class="row lg-pts"><div><b class="gold">+' + (w === 'H' ? pts.tie : w === 'a' ? pts.win : pts.loss) + '</b><span>' + esc(m.a.name) + '</span></div><div><b>+' + (w === 'H' ? pts.tie : w === 'b' ? pts.win : pts.loss) + '</b><span>' + esc(m.b.name) + '</span></div></div>') + '</section>' +
      '<section class="p-card col"><h2>Agree, then one of you confirms</h2><p style="margin:0">Check the holes together before you leave the course. When you agree, one of you confirms. That is enough.</p><p class="small muted" style="margin:0">The result counts straight away and ' + esc(LG.other(m, meId()).name.split(' ')[0]) + ' gets a notification.</p></section>' +
      '<button class="btn big" id="lgConfirm">Confirm result</button><p class="small muted" style="margin:0">Use the holes above to fix a score first. Found a mistake after confirming? Ask the group admin, who can correct the scorecard.</p>';
  }
  /* 8 a match as a follower */
  function watchView(m) {
    var lp = loopOf(m); if (!lp) return '<div class="p-card muted">Loading the course…</div>';
    var r = MC.calc(m, lp, LG.opts(LS.lg)), f = !!(m.followers || {})[P.S.user.uid];
    return banner(m, r) + '<div class="small muted">Live · ' + (r.next ? (r.next > lp.holes ? 'extra hole' : 'playing hole ' + r.next) : 'finished, waiting for confirmation') + ' · ' + Object.keys(m.followers || {}).length + ' following</div>' + cardTable(m, r, lp, r.next) + followBtn(m, f);
  }
  /* 7 done: the result and the scorecard */
  function doneView(m, sd) {
    var lp = loopOf(m); if (!lp) return '<div class="p-card muted">Loading the course…</div>';
    var r = MC.calc(m, lp, LG.opts(LS.lg)), w = m.result.winner, ko = m.round && m.round !== 'league', pts = LS.lg.points;
    var html = '<section class="lg-result"><div class="lg-big">' + (w === 'H' ? 'All square' : esc((w === 'a' ? m.a : m.b).name) + ' wins ' + esc(m.result.text)) + '</div><div class="small">' + when(m) + ' · ' + esc(m.courseName) + '</div>' +
      (ko ? '' : '<div class="row lg-pts"><div><b class="gold">+' + (w === 'H' ? pts.tie : w === 'a' ? pts.win : pts.loss) + '</b><span>' + esc(m.a.name) + '</span></div><div><b>+' + (w === 'H' ? pts.tie : w === 'b' ? pts.win : pts.loss) + '</b><span>' + esc(m.b.name) + '</span></div></div>') + '</section>';
    html += '<div class="small muted">' + esc(U.initials(m.a.name)) + ' won ' + r.state.wonA + ', ' + esc(U.initials(m.b.name)) + ' won ' + r.state.wonB + ', ' + r.state.halved + ' halved' + (m.confirmedBy ? ' · confirmed by ' + esc(m.confirmedBy.name) : '') + '</div>' + cardTable(m, r, lp, null);
    if (Object.keys(m.fix || {}).length) html += '<div class="small muted">Corrected by the organizer.</div>';
    if (sd) {
      if (m.correction) html += '<div class="note">You asked the organizer for a correction: “' + esc(m.correction.text) + '”</div>';
      else if (LS.corr === m._id) html += '<div class="p-card col"><div class="field"><label for="lgCorr">What is not right?</label><textarea id="lgCorr" rows="2" placeholder="e.g. Hole 9 was halved"></textarea></div><button class="btn" id="lgCorrSend">Send to the organizer</button></div>';
      else html += '<button class="btn sec" id="lgCorrGo">Something is not right</button>';
    }
    return html;
  }

  /* 4 My matches */
  function vMine() {
    var me = meId(), my = LS.matches.filter(function (m) { return mine(m); }), today = new Date().toISOString().slice(0, 10), body = subTabs();
    function dsort(a, b) { return (a.date + a.time) < (b.date + b.time) ? -1 : 1; }
    var live = my.filter(function (m) { return m.status === 'live'; }), plan = my.filter(function (m) { return m.status === 'planned'; }).sort(dsort);
    var answer = my.filter(function (m) { return m.status === 'challenge' && m.turn === me; }), wait = my.filter(function (m) { return m.status === 'challenge' && m.by === me; });
    var toplan = my.filter(function (m) { return m.status === 'toplan'; }), done = my.filter(function (m) { return m.status === 'done'; }).sort(function (a, b) { return (b.confirmedAt || 0) - (a.confirmedAt || 0); });
    live.concat(plan.filter(function (m) { return m.date === today; })).forEach(function (m) {
      body += '<section class="lg-hero"><div class="row" style="justify-content:space-between"><b class="lg-h2">vs ' + esc(LG.other(m, me).name) + '</b>' + pill(m.status === 'live' ? 'Live' : esc(m.time), m.status === 'live' ? 'live' : 'tie') + '</div><div class="small">' + when(m) + ' · ' + esc(m.courseName) + ' · ' + esc(LG.ROUND_NAME[m.round || 'league']) + '</div>' +
        '<a class="btn big lg-white" href="#lg/m/' + m._id + '">' + (m.status === 'live' ? 'Back to the scorecard' : 'Start match') + '</a></section>';
    });
    function sec(t, l, fn) { if (l.length) body += '<h3 class="lg-lb">' + t + '</h3>' + l.map(fn).join(''); }
    sec('Needs your answer', answer, function (m) { return matchRow(m, (m.round !== 'league' ? esc(LG.ROUND_NAME[m.round]) + ' · ' : '') + m.slots.length + (m.slots.length === 1 ? ' date' : ' dates') + ' proposed', pill('Answer', 'win')); });
    sec('To plan', toplan, function (m) { return matchRow(m, esc(LG.ROUND_NAME[m.round]) + ' · propose dates', pill('Plan', 'win')); });
    sec('Planned', plan.filter(function (m) { return m.date !== today; }), function (m) { return matchRow(m, when(m) + ' · ' + esc(LG.ROUND_NAME[m.round || 'league']), pill('Planned', 'plan')); });
    sec('Waiting for an answer', wait, function (m) { return matchRow(m, 'You sent ' + m.slots.length + (m.slots.length === 1 ? ' date' : ' dates'), pill('Sent', 'wait')); });
    var pts = done.filter(function (m) { return !m.round || m.round === 'league'; }).reduce(function (a, m) { var p = MC.points(m, LS.lg.points); return a + (p ? p[LG.side(m, me)] : 0); }, 0);
    sec('Played · ' + pts + ' points', done, function (m) {
      var w = m.result.winner, mys = LG.side(m, me), ko = m.round && m.round !== 'league', p = MC.points(m, LS.lg.points)[mys];
      var t = w === 'H' ? 'All square' : w === mys ? 'You won ' + esc(m.result.text) : esc(LG.other(m, me).name.split(' ')[0]) + ' won ' + esc(m.result.text);
      return matchRow(m, (m.date ? U.fmtDate(m.date) + ' · ' : '') + t + (ko ? ' · ' + esc(LG.ROUND_NAME[m.round]) : ''), ko ? '' : pill((w === 'H' ? 'Tie' : w === mys ? 'Win' : 'Loss') + ' +' + p, w === 'H' ? 'tie' : w === mys ? 'win' : 'loss'));
    });
    if (!my.length) body += '<div class="p-card muted">No matches yet. Challenge a member from the League tab.</div>';
    if (LS.lg.status === 'open') body += '<a class="btn big" href="#lg/challenge">Challenge a member</a>';
    return P.page(lgHead(), body);
  }

  /* 8 Follow */
  function vFollow() {
    var uid = P.S.user.uid, body = subTabs();
    var live = LS.matches.filter(function (m) { return m.status === 'live'; }), up = LS.matches.filter(function (m) { return m.status === 'planned'; }).sort(function (a, b) { return (a.date + a.time) < (b.date + b.time) ? -1 : 1; });
    var res = LS.matches.filter(function (m) { return m.status === 'done'; }).sort(function (a, b) { return (b.confirmedAt || 0) - (a.confirmedAt || 0); }).slice(0, 10);
    body += '<h3 class="lg-lb">Live now</h3>' + (live.length ? live.map(function (m) { var r = calcOf(m); return '<a class="p-card lg-live" href="#lg/m/' + m._id + '"><span class="lg-dot" aria-hidden="true"></span><span style="flex:1"><b>' + esc(m.a.name) + ' vs ' + esc(m.b.name) + '</b><br><span class="small muted">' + stateText(m, r) + (r ? ' · ' + subText(r) : '') + '</span></span><span class="lg-link">' + ((m.followers || {})[uid] ? 'Following' : 'Watch') + '</span></a>'; }).join('') : '<div class="small muted">No match is being played right now.</div>');
    body += '<h3 class="lg-lb">Coming up</h3>' + (up.length ? up.map(function (m) { var f = (m.followers || {})[uid]; return '<div class="lg-row"><a class="lg-main" href="#lg/m/' + m._id + '"><b>' + esc(m.a.name) + ' vs ' + esc(m.b.name) + '</b><span class="small muted">' + when(m) + '</span></a>' + (mine(m) ? pill('You play', 'plan') : '<button class="lg-fb' + (f ? ' on' : '') + '" data-follow="' + m._id + '">' + (f ? 'Following' : 'Follow') + '</button>') + '</div>'; }).join('') : '<div class="small muted">No matches planned yet.</div>');
    body += '<h3 class="lg-lb">Results</h3>' + (res.length ? res.map(function (m) { return matchRow(m, (m.date ? U.fmtDate(m.date) + ' · ' : '') + esc(resultLine(m)), '<span class="lg-link">Scorecard</span>'); }).join('') : '<div class="small muted">No results yet.</div>');
    body += '<p class="small muted" style="margin:0">Only members of ' + esc(P.S.group ? P.S.group.name : 'the group') + ' can follow. You get a notice when a match you follow starts and when it ends.</p>';
    return P.page(lgHead(), body);
  }

  /* 9 Play-offs */
  function vPlayoffs() {
    var lg = LS.lg, by = {}; LS.matches.forEach(function (m) { by[m._id] = m; });
    var dl = lg.deadlines || {}, seeds = {}; (lg.seeds || []).forEach(function (id, i) { seeds[id] = i + 1; });
    function card(m, label) {
      if (!m) return '<div class="lg-ko muted"><div class="lg-kop">' + label + '</div></div>';
      var w = m.status === 'done' ? m.result.winner : null;
      function pl(sd) { var p = m[sd]; return '<div class="lg-kop' + (w === sd ? ' win' : '') + '"><span class="lg-seed">' + (seeds[p.id] || '') + '</span><span style="flex:1">' + esc(p.name) + '</span>' + (w === sd ? '<span>won ' + esc(m.result.text) + '</span>' : '') + '</div>'; }
      return '<a class="lg-ko" href="#lg/m/' + m._id + '">' + pl('a') + pl('b') + '<div class="lg-kof">' + (m.status === 'done' ? 'Played ' + U.fmtDate(m.date) + ' · scorecard' : m.status === 'planned' ? 'Planned ' + when(m) : m.status === 'live' ? 'Live now' : 'To plan') + '</div></a>';
    }
    var pod = LG.podium(LS.matches), body = '';
    if (lg.status === 'open') body += '<div class="note">The play-offs start after ' + U.fmtDate(lg.end) + '. The top 4 of the table play for 1st, 2nd and 3rd.</div>';
    else body += '<div class="note">The League ended. The top 4 play for 1st, 2nd and 3rd.</div>';
    if (pod.first) body += '<section class="lg-result"><div class="lg-big">' + esc(pod.first.name) + '</div><div class="small">League champion</div><div class="row lg-pts"><div><b>2nd</b><span>' + esc(pod.second.name) + '</span></div>' + (pod.third ? '<div><b>3rd</b><span>' + esc(pod.third.name) + '</span></div>' : '') + '</div></section>';
    body += '<h3 class="lg-lb">Semi finals' + (dl.semi ? ' · play by ' + U.fmtDate(dl.semi) : '') + '</h3>' + card(by.semi1, 'Semi final 1') + card(by.semi2, 'Semi final 2');
    body += '<h3 class="lg-lb">Final' + (dl.final ? ' · play by ' + U.fmtDate(dl.final) : '') + '</h3>' + card(by.final, 'Winners of the semi finals');
    if ((lg.playoffs || {}).third !== false) body += '<h3 class="lg-lb">Match for 3rd place</h3>' + card(by.third, 'The two semi final losers');
    body += '<div class="p-card col small muted"><b style="color:var(--ink2)">How the play-offs work</b><span>' + lg.holes + ' holes match play with handicap, planned with the same planner.</span><span>All square after ' + lg.holes + ': extra holes until a hole is won.</span><span>Semi finals: ' + ((lg.playoffs || {}).pairing === '1v4' ? '1 vs 4 and 2 vs 3' : '1 vs 3 and 2 vs 4') + '.</span></div>';
    return P.page(lgHead('Play-offs'), body);
  }

  function view() {
    var r = P.S.route;
    if (!P.S.me || P.S.me.status !== 'approved') return null;
    if (!LS.lg) return P.page(lgHead(), '<div class="p-card muted">' + (LS.leagues ? 'Your group has no League yet.' : 'Loading…') + '</div>');
    if (r === 'lg/mine') return vMine();
    if (r === 'lg/follow') return vFollow();
    if (r === 'lg/challenge') return vChallenge();
    if (r === 'lg/playoffs') return vPlayoffs();
    if (r.indexOf('lg/m/') === 0) return vMatch();
    return vTable();
  }

  /* ───────── events ───────── */
  function bind() {
    var S = P.S, $ = function (s) { return document.querySelector(s); }, all = function (s) { return document.querySelectorAll(s); };
    if (!LS.lg || S.route.indexOf('lg') !== 0) return;
    var m = S.route.indexOf('lg/m/') === 0 ? byId(S.route.slice(5)) : null, gid = S.gid, lid = LS.lg._id;
    function done(msg) { return function () { if (msg) U.toast(msg); P.render(); }; }
    all('[data-opp]').forEach(function (b) { b.onclick = function () { LS.opp = b.dataset.opp; P.render(); }; });
    all('[data-slot]').forEach(function (i) { i.oninput = i.onchange = function () { LS.slots[+i.dataset.slot][i.dataset.k] = i.value; }; });
    all('[data-rmslot]').forEach(function (b) { b.onclick = function () { LS.slots.splice(+b.dataset.rmslot, 1); P.render(); }; });
    if ($('#lgAddSlot')) $('#lgAddSlot').onclick = function () { LS.slots.push({ date: '', time: '' }); P.render(); };
    if ($('#lgMsg')) $('#lgMsg').oninput = function () { LS.msg = this.value; };
    if ($('#lgCourse')) $('#lgCourse').onchange = function () { LS.courseId = this.value; };
    if ($('#lgSend')) $('#lgSend').onclick = function () {
      var me = meRec(), opp = members().filter(function (x) { return x._id === LS.opp; })[0];
      if (!opp) return U.toast('Pick who you want to play', true);
      var why = LG.canChallenge(LS.lg, LS.matches, me, opp); if (why) return U.toast(why, true);
      var sl = readSlots(); if (!sl) return;
      var cid = LS.courseId || LS.lg.courseId, btn = this; btn.disabled = true;
      M.loadCourse(cid).then(function (c) { return LG.challenge(gid, LS.lg, me, opp, sl, LS.msg, c); })
        .then(function () { U.toast('Challenge sent to ' + opp.name); LS.opp = null; LS.slots = null; LS.msg = ''; LS.courseId = null; P.go('lg/mine'); }).catch(function (e) { btn.disabled = false; U.fail(e); });
    };
    if (!m) return;
    var me = meId();
    all('[data-pick]').forEach(function (i) { i.onchange = function () { LS.startIdx[m._id] = +i.value; P.render(); }; });
    if ($('#lgAccept')) $('#lgAccept').onclick = function () { LG.accept(gid, lid, m, LS.startIdx[m._id] || 0).then(done('Match planned. ' + LG.other(m, me).name + ' gets a notification.')).catch(U.fail); };
    if ($('#lgDecline')) $('#lgDecline').onclick = function () { if (confirm('Decline this challenge?')) LG.decline(gid, lid, m).then(function () { U.toast('Declined'); P.go('lg/mine'); }).catch(U.fail); };
    if ($('#lgCancel')) $('#lgCancel').onclick = function () { if (confirm('Cancel this match? It does not count.')) LG.cancel(gid, lid, m).then(function () { U.toast('Cancelled'); P.go('lg/mine'); }).catch(U.fail); };
    if ($('#lgCounter')) $('#lgCounter').onclick = function () { LS.slots = [{ date: '', time: '' }]; LS.counter = m._id; P.render(); };
    if ($('#lgReplan')) $('#lgReplan').onclick = function () { LS.slots = [{ date: m.date, time: m.time }]; LS.counter = m._id; P.render(); };
    if ($('#lgCounterBack')) $('#lgCounterBack').onclick = function () { LS.slots = null; LS.counter = null; P.render(); };
    if ($('#lgCounterSend')) $('#lgCounterSend').onclick = function () { var sl = readSlots(); if (!sl) return; LG.propose(gid, lid, m, me, sl).then(function () { LS.slots = null; LS.counter = null; U.toast('Dates sent to ' + LG.other(m, me).name); P.render(); }).catch(U.fail); };
    if ($('#lgTestAnswer')) $('#lgTestAnswer').onclick = function () { LG.demo.answer(gid, lid, m).then(done()).catch(U.fail); };
    if ($('#lgStartGo')) $('#lgStartGo').onclick = function () { LS.start = m._id; LS.hcp = null; P.render(); };
    if ($('#lgStartBack')) $('#lgStartBack').onclick = function () { LS.start = null; P.render(); };
    ['a', 'b'].forEach(function (sd) { var i = $('#lgH' + sd); if (i) i.onchange = function () { var v = parseFloat(i.value.replace(',', '.')); LS.hcp = LS.hcp || {}; if (!isNaN(v)) LS.hcp[sd] = v; P.render(); }; });
    if ($('#lgTeeOff')) $('#lgTeeOff').onclick = function () {
      var hA = parseFloat($('#lgHa').value.replace(',', '.')), hB = parseFloat($('#lgHb').value.replace(',', '.'));
      if (isNaN(hA) || isNaN(hB)) return U.toast('Fill in both handicap indexes', true);
      LG.start(gid, lid, m, hA, hB).then(function () { LS.start = null; LS.hole[m._id] = 1; U.toast('Have a good match'); P.render(); }).catch(U.fail);
    };
    all('[data-hole]').forEach(function (b) { b.onclick = function () { LS.hole[m._id] = +b.dataset.hole; LS.pad = null; P.render(); }; });
    all('[data-pad]').forEach(function (b) { b.onclick = function () { LS.pad = { mid: m._id, sd: b.dataset.pad, h: LS.hole[m._id] }; P.render(); }; });
    all('[data-conc]').forEach(function (b) { b.onclick = function () { var h = LS.hole[m._id], cur = (m.c || {})[String(h)]; LS.pad = null; LG.setConcede(gid, lid, m._id, h, cur === b.dataset.conc ? null : b.dataset.conc).catch(U.fail); }; });
    if ($('#lgPadClose')) $('#lgPadClose').onclick = function () { LS.pad = null; P.render(); };
    if ($('#lgPadBg')) $('#lgPadBg').onclick = function (e) { if (e.target.id === 'lgPadBg') { LS.pad = null; P.render(); } };
    all('[data-key]').forEach(function (b) { b.onclick = function () {
      var pd = LS.pad; if (!pd) return; var k = b.dataset.key, val = k === 'del' ? D.DELETE : +k, sd = pd.sd, h = pd.h, oth = sd === 'a' ? 'b' : 'a';
      var x = (m.s || {})[String(h)] || {};
      // after a score: the other player on this hole if empty, else the next hole
      if (k !== 'del' && x[oth] == null) LS.pad = { mid: m._id, sd: oth, h: h };
      else { LS.pad = null; if (k !== 'del') LS.hole[m._id] = h + 1; }
      LG.setScore(gid, lid, m._id, h, sd, val).catch(U.fail); P.render();
    }; });
    if ($('#lgConfirm')) $('#lgConfirm').onclick = function () { var c = LS.courses[m.courseId || LS.lg.courseId]; this.disabled = true; LG.confirm(gid, LS.lg, m, meRec(), c).then(function () { U.toast('Result confirmed. It counts in the table now.'); P.render(); }).catch(U.fail); };
    if ($('#lgTestFinish')) $('#lgTestFinish').onclick = function () { LG.demo.finish(gid, LS.lg, m, LS.courses[m.courseId || LS.lg.courseId]).then(function () { LS.hole[m._id] = null; P.render(); }).catch(U.fail); };
    all('[data-follow]').forEach(function (b) { b.onclick = function () { var x = byId(b.dataset.follow); var on = !(x.followers || {})[S.user.uid]; LG.follow(gid, lid, x._id, S.user.uid, on).then(done(on ? 'You follow this match' : 'Not following any more')).catch(U.fail); }; });
    if ($('#lgCorrGo')) $('#lgCorrGo').onclick = function () { LS.corr = m._id; P.render(); };
    if ($('#lgCorrSend')) $('#lgCorrSend').onclick = function () { var t = $('#lgCorr').value.trim(); if (!t) return U.toast('Write what is not right', true); LG.askCorrection(gid, lid, m, meRec(), t).then(function () { LS.corr = null; U.toast('Sent to the organizer'); P.render(); }).catch(U.fail); };
  }
  // follow buttons appear on other League pages too
  function bindAll() {
    document.querySelectorAll('[data-pastlg]').forEach(function (b) { b.onclick = function () { LS.viewId = b.dataset.pastlg; pick(); var l = LS.lg; P.go(l && l.playoffs && l.playoffs.on !== false ? 'lg/playoffs' : 'lg'); window.scrollTo(0, 0); }; });
    document.querySelectorAll('[data-lgcur]').forEach(function (b) { b.onclick = function () { LS.viewId = null; pick(); P.go('lg'); }; });
    bind(); if (P.S.route.indexOf('lg/m/') !== 0) document.querySelectorAll('[data-follow]').forEach(function (b) { b.onclick = function () { var x = byId(b.dataset.follow); var on = !(x.followers || {})[P.S.user.uid]; LG.follow(LS.gid, LS.lg._id, x._id, P.S.user.uid, on).then(function () { U.toast(on ? 'You follow this match' : 'Not following any more'); }).catch(U.fail); }; }); }

  window.PMLeaguePlay = {
    init: function (api) { P = api; M.courses().then(function (l) { window.PMLeaguePlay.courseList = l; }); },
    watch: watch, view: view, bind: bindAll, state: LS,
    has: function () { return !!LS.lg; },
    pastHtml: pastHtml, pastCount: function () { return (LS.leagues || []).filter(function (l) { return l.status === 'done'; }).length; },
    /** a member's open challenges to answer (for the tab badge) */
    toAnswer: function () { var me = P && P.S.me ? meId() : null; return LS.matches.filter(function (m) { return (m.status === 'challenge' && m.turn === me) || (m.status === 'toplan' && LG.side(m, me)); }).length; }
  };
})();
