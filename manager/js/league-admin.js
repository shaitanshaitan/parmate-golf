/* Parmate Manager · organizer side of the League (match play): screens 10 and 11 of the League artboards (19 Dec 2026),
 * plus play-offs and the match scorecard where the organizer corrects a score. Plugs into admin.js through window.PMAdmin.
 * Routes: league (setup when there is none yet, else the overview), league/setup, league/playoffs, league/m/<match id>.
 */
(function () {
  'use strict';
  var D = window.PMDB, M = window.PMModel, U = window.PMUI, LG = window.PMLeague, MC = window.PMMatch;
  var esc = U.esc, A = null;
  var AS = { leagues: null, lg: null, matches: [], course: null, unM: null, form: null, filter: 'all', gid: null, selId: null, past: null };

  /** A League is an event: it is picked in the event selector, next to the monthly events. */
  function watch(gid, un) {
    AS.gid = gid; AS.leagues = null; AS.lg = null; AS.matches = []; AS.form = null; AS.past = null;
    try { AS.selId = localStorage.getItem('pm_lgid_' + gid) || null; } catch (e) { AS.selId = null; }
    un.push(function () { if (AS.unM) { AS.unM(); AS.unM = null; } });
    un.push(LG.watchLeagues(gid, function (l) { AS.leagues = l; pick(); A.render(); }));
  }
  function pick() {
    var cur = LG.current(AS.leagues || [], AS.selId);
    if (cur && (!AS.lg || AS.lg._id !== cur._id)) {
      if (AS.unM) AS.unM(); AS.matches = [];
      AS.unM = LG.watchMatches(AS.gid, cur._id, function (x) { AS.matches = x; A.render(); });
      M.loadCourse(cur.courseId).then(function (c) { AS.course = c; A.render(); });
    }
    AS.lg = cur;
  }
  function select(lid) { AS.selId = lid; try { localStorage.setItem('pm_lgid_' + AS.gid, lid || ''); } catch (e) {} AS.form = null; pick(); }
  /** Finished Leagues for Past events, with champion and runner up (loaded once per change). */
  function past() {
    var done = (AS.leagues || []).filter(function (l) { return l.status === 'done'; }), key = done.map(function (l) { return l._id + (l.doneAt || ''); }).join() + '|' + members().length;
    if (!done.length) return [];
    if (!AS.past || AS.past.key !== key) { var c = AS.past = { key: key, list: null }; Promise.all(done.map(function (l) { return LG.summary(AS.gid, l, members()); })).then(function (x) { c.list = x; A.render(); }).catch(U.fail); }
    return AS.past.list;
  }
  function members() { return A.S.members.filter(function (m) { return m.status === 'approved'; }); }
  function league() { return AS.matches.filter(function (m) { return !m.round || m.round === 'league'; }); }
  function table() { return MC.standings(members(), league(), AS.lg.points); }
  function when(m) { return m.date ? U.fmtDate(m.date) + (m.time ? ' ' + esc(m.time) : '') : ''; }
  function resultLine(m) { return !m.result ? '' : m.result.winner === 'H' ? 'All square' : esc((m.result.winner === 'a' ? m.a : m.b).name) + ' won ' + esc(m.result.text); }
  function head(t, sub) { return '<div class="m-head"><div><h1>' + t + '</h1>' + (sub ? '<p class="muted" style="margin:6px 0 0">' + sub + '</p>' : '') + '</div></div>'; }

  /* 10 League setup (also the start of the general match play mode) */
  function form() {
    if (AS.form) return AS.form;
    AS.form = AS.lg ? JSON.parse(JSON.stringify(AS.lg)) : LG.defaults(A.S.group);
    return AS.form;
  }
  function vSetup() {
    var edit = !!AS.lg && A.S.route !== 'league/new'; if (!edit && AS.form && AS.form._id) AS.form = null; if (edit && AS.form && AS.form._id !== AS.lg._id) AS.form = null;
    var f = edit ? form() : (AS.form || (AS.form = LG.defaults(A.S.group))), cs = A.S.courseList || [];
    function chips(key, vals, label) { return '<div class="field"><span class="lbl">' + label + '</span><div class="chips">' + vals.map(function (v) { return '<button class="chip' + (f[key] === v[0] ? ' on' : '') + '" data-fset="' + key + '" data-fval="' + v[0] + '">' + v[1] + '</button>'; }).join('') + '</div></div>'; }
    function check(id, on, text) { return '<label class="lg-ck"><input type="checkbox" id="' + id + '"' + (on ? ' checked' : '') + '>' + text + '</label>'; }
    var po = f.playoffs || {};
    var body = head(edit ? 'Dates and setup' : 'New Match play League', edit ? esc(f.name) + ' · Match play League · changes count for matches from now on' : 'Dates and setup. Monthly events keep running next to the League.');
    body += '<div class="lg-cards">' +
      '<section class="card col"><h2>Season</h2><div class="field"><label for="lgName">Name</label><input id="lgName" value="' + esc(f.name) + '"></div>' +
      '<div class="row" style="flex-wrap:nowrap"><div class="field" style="flex:1 1 0;min-width:0"><label for="lgStart">Starts</label><input id="lgStart" type="date" style="width:100%;min-width:0" value="' + esc(f.start) + '"></div><div class="field" style="flex:1 1 0;min-width:0"><label for="lgEnd">Ends</label><input id="lgEnd" type="date" style="width:100%;min-width:0" value="' + esc(f.end) + '"></div></div>' +
      '<div class="field"><span class="lbl">Who plays</span><span>All ' + members().length + ' approved members. New members join the League when you approve them.</span></div></section>' +
      '<section class="card col"><h2>Matches</h2>' + chips('holes', [[9, '9 holes'], [18, '18 holes']], 'Holes') + chips('maxPerPair', [[1, '1'], [2, '2'], [3, '3']], 'Matches per pair, at most') +
      '<div class="small muted">Every match counts on its own. Playing someone once is allowed.</div>' +
      '<div class="field"><label for="lgCourse">Default course</label><select id="lgCourse">' + (cs.length ? cs : [{ courseId: f.courseId, name: f.courseName }]).map(function (c) { return '<option value="' + esc(c.courseId) + '"' + (c.courseId === f.courseId ? ' selected' : '') + '>' + esc(c.name) + (A.S.group && c.courseId === A.S.group.courseId ? ' (home course)' : '') + '</option>'; }).join('') + '</select></div>' +
      check('lgOther', f.otherCourses !== false, 'Players may choose another course') + check('lgStop', f.stop !== false, 'Stop the match when it is decided') + '</section>' +
      '<section class="card col"><h2>Handicap</h2><div class="field"><label for="lgAllow">Strokes</label><select id="lgAllow"><option value="1"' + ([0.75, 0.5].indexOf(+f.allowance) < 0 ? ' selected' : '') + '>Full difference of the playing handicaps (100%)</option><option value="0.75"' + (+f.allowance === 0.75 ? ' selected' : '') + '>Three quarters of the playing handicaps (75%)</option><option value="0.5"' + (+f.allowance === 0.5 ? ' selected' : '') + '>Half of the playing handicaps (50%)</option></select></div>' +
      '<div class="field"><label for="lgCap">Maximum Handicap Index</label><input id="lgCap" inputmode="decimal" placeholder="No cap" value="' + (f.cap == null ? '' : esc(f.cap)) + '" style="max-width:140px"></div>' +
      '<div class="small muted">Each player checks their own index on the match screen before teeing off.</div></section>' +
      '<section class="card col"><h2>Points and ranking</h2><div class="row" style="flex-wrap:nowrap">' + ['win', 'tie', 'loss'].map(function (k) { return '<div class="field" style="flex:1 1 0;min-width:0"><label for="lgP' + k + '">' + k[0].toUpperCase() + k.slice(1) + '</label><input id="lgP' + k + '" inputmode="numeric" style="width:100%;min-width:0" value="' + f.points[k] + '"></div>'; }).join('') + '</div>' +
      '<div class="field"><span class="lbl">Equal points</span><ol style="margin:0;padding-left:20px"><li>Head to head points</li><li>Most wins</li><li>Still equal: you decide</li></ol></div>' +
      '<div class="small muted">One player confirms the result after both agree. You can correct a scorecard later. Group members can follow matches live.</div></section>' +
      '<section class="card col"><h2>Play-offs</h2>' + check('lgPo', po.on !== false, 'Top 4 play for 1st, 2nd and 3rd after the season') +
      '<div class="field"><label for="lgPair">Semi finals</label><select id="lgPair"><option value="1v3"' + (po.pairing !== '1v4' ? ' selected' : '') + '>1 vs 3 and 2 vs 4</option><option value="1v4"' + (po.pairing === '1v4' ? ' selected' : '') + '>1 vs 4 and 2 vs 3</option></select></div>' +
      check('lgThird', po.third !== false, 'Semi final losers play for 3rd place') + '<div class="small muted">All square after the last hole: extra holes until a hole is won. You set a play by date per round when the play-offs start.</div></section></div>' +
      '<div class="row"><button class="btn" id="lgSave">' + (edit ? 'Save changes' : 'Open the League') + '</button>' + (edit ? '<a class="btn sec" href="#league">League table and matches</a>' : '') + '<span class="small muted">' + (edit ? '' : 'Members see the League in the app and can challenge each other straight away.') + '</span></div>';
    return A.shell(body);
  }
  function readForm() {
    var f = form(), $ = function (s) { return document.querySelector(s); };
    var cap = $('#lgCap').value.trim().replace(',', '.'), c = (A.S.courseList || []).filter(function (x) { return x.courseId === $('#lgCourse').value; })[0];
    var pts = { win: +$('#lgPwin').value || 0, tie: +$('#lgPtie').value || 0, loss: +$('#lgPloss').value || 0 };
    return { name: $('#lgName').value.trim() || 'League', start: $('#lgStart').value, end: $('#lgEnd').value, holes: +f.holes, maxPerPair: +f.maxPerPair,
      courseId: $('#lgCourse').value, courseName: c ? c.name : f.courseName, otherCourses: $('#lgOther').checked, stop: $('#lgStop').checked,
      allowance: +$('#lgAllow').value, cap: cap === '' || isNaN(+cap) ? null : +cap, points: pts,
      playoffs: { on: $('#lgPo').checked, pairing: $('#lgPair').value, third: $('#lgThird').checked } };
  }

  /* 11 League overview */
  function vOverview() {
    var lg = AS.lg, t = table(), all = AS.matches, n = members().length, max = n * (n - 1) / 2 * (lg.maxPerPair || 2), lgm = league();
    var played = lgm.filter(function (m) { return m.status === 'done'; }).length, live = all.filter(function (m) { return m.status === 'live'; });
    var planned = all.filter(function (m) { return m.status === 'planned'; }).sort(function (a, b) { return (a.date + a.time) < (b.date + b.time) ? -1 : 1; });
    var open = all.filter(function (m) { return m.status === 'challenge'; }), old = open.filter(function (m) { return (m.updatedAt || m.createdAt) < Date.now() - 7 * 86400000; });
    var corr = all.filter(function (m) { return m.correction; });
    function tile(l, v, s) { return '<div class="stat"><span class="small muted">' + l + '</span><b>' + v + '</b><span class="small">' + s + '</span></div>'; }
    var body = head(esc(lg.name), U.fmtDate(lg.start) + ' to ' + U.fmtDate(lg.end) + ' · ' + lg.holes + ' holes match play · win ' + lg.points.win + ', tie ' + lg.points.tie + ', loss ' + lg.points.loss + (lg.status !== 'open' ? ' · ' + (lg.status === 'done' ? 'finished' : 'play-offs') : ''));
    body += '<div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(170px,1fr))">' + tile('Matches played', played, 'of at most ' + max) + tile('Live now', live.length, live[0] ? esc(live[0].a.name) + ' vs ' + esc(live[0].b.name) : 'none') +
      tile('Planned', planned.length, planned[0] ? 'next: ' + U.fmtDate(planned[0].date) : 'none') + tile('Open challenges', open.length, old.length ? old.length + ' older than 7 days' : 'all recent') + '</div>';
    if (corr.length || old.length) body += '<section class="card col lg-needs"><h2>Needs you</h2>' + corr.map(function (m) {
      return '<div class="row" style="justify-content:space-between"><div><b>' + esc(m.correction.name) + ' asks for a correction</b> on ' + esc(m.a.name) + ' vs ' + esc(m.b.name) + (m.date ? ', ' + U.fmtDate(m.date) : '') + '. Confirmed: ' + resultLine(m) + '.<br><span class="small">“' + esc(m.correction.text) + '”</span></div><a class="btn" href="#league/m/' + m._id + '">Open scorecard and correct</a></div>'; }).join('') +
      old.map(function (m) { var who = m.turn === m.a.id ? m.a : m.b; return '<div class="row" style="justify-content:space-between"><div>' + esc(who.name) + ' has not answered the challenge of ' + esc((m.by === m.a.id ? m.a : m.b).name) + ' for more than 7 days.</div><a class="btn sec" href="#league/m/' + m._id + '">Open</a></div>'; }).join('') + '</section>';
    var fl = AS.filter, list = all.filter(function (m) {
      return fl === 'all' ? ['declined', 'cancelled'].indexOf(m.status) < 0 : fl === 'live' ? ['live', 'planned'].indexOf(m.status) >= 0 : fl === 'corr' ? !!m.correction : fl === 'done' ? m.status === 'done' : m.status === 'challenge' || m.status === 'toplan';
    }).sort(function (a, b) { var o = { live: 0, planned: 1, challenge: 2, toplan: 2, done: 3 }; return (o[a.status] - o[b.status]) || ((b.date || '') < (a.date || '') ? -1 : 1); });
    var ST = { live: ['Live', 'background:#c0392b;color:#fff'], planned: ['Planned', ''], challenge: ['Challenge sent', 'background:var(--goldwash);color:var(--goldink)'], toplan: ['To plan', 'background:var(--goldwash);color:var(--goldink)'], done: ['', 'background:#eef1ec;color:var(--muted)'] };
    body += '<div class="lg-cards two"><section class="card"><div class="row" style="justify-content:space-between;margin-bottom:8px"><h2>Table</h2>' + (lg.status === 'open' ? '<a class="btn sec" href="#league/playoffs">Play-offs</a>' : '<a class="btn" href="#league/playoffs">Play-offs</a>') + '</div><div class="scroll"><table class="t"><thead><tr><th scope="col">#</th><th scope="col">Player</th><th scope="col">P</th><th scope="col">W</th><th scope="col">T</th><th scope="col">L</th><th scope="col">Pts</th></tr></thead><tbody>' +
      t.map(function (r, i) { return '<tr' + (lg.playoffs && lg.playoffs.on !== false && i < 4 ? ' class="lg-gold"' : '') + '><td><b>' + (r.p ? r.pos + (r.shared ? '=' : '') : '-') + '</b></td><th scope="row" style="font-weight:500">' + esc(r.name) + '</th><td>' + r.p + '</td><td>' + r.w + '</td><td>' + r.t + '</td><td>' + r.l + '</td><td><b>' + r.pts + '</b></td></tr>'; }).join('') +
      '</tbody></table></div><p class="small muted" style="margin:8px 0 0">Gold rows: play-off places. Equal points: head to head, then most wins; = still equal.</p></section>' +
      '<section class="card"><h2 style="margin-bottom:8px">Matches</h2><div class="chips" style="margin-bottom:8px">' + [['all', 'All'], ['live', 'Live and planned'], ['open', 'Challenges'], ['corr', 'Corrections'], ['done', 'Played']].map(function (x) { return '<button class="chip' + (fl === x[0] ? ' on' : '') + '" data-lgf="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div>' +
      '<div class="scroll"><table class="t"><thead><tr><th scope="col">Date</th><th scope="col">Match</th><th scope="col">Status</th><th scope="col"></th></tr></thead><tbody>' +
      (list.length ? list.map(function (m) {
        var st = m.correction ? ['Correction asked', 'background:#fde8e6;color:var(--red)'] : ST[m.status] || [m.status, ''];
        var txt = m.status === 'done' && !m.correction ? resultLine(m) : m.status === 'live' ? 'Live' : st[0];
        return '<tr><td style="white-space:nowrap">' + (when(m) || '<span class="muted">not set</span>') + '</td><td>' + esc(m.a.name) + ' vs ' + esc(m.b.name) + (m.round && m.round !== 'league' ? '<div class="small muted">' + esc(LG.ROUND_NAME[m.round]) + '</div>' : '') + '</td><td><span class="pill" style="' + st[1] + '">' + txt + '</span></td><td><a href="#league/m/' + m._id + '">' + (m.status === 'done' ? 'Correct' : 'Open') + '</a></td></tr>'; }).join('') : '<tr><td colspan="4" class="muted">No matches here.</td></tr>') +
      '</tbody></table></div></section></div>';
    var demoN = members().filter(function (m) { return m.demo; }).length;
    if (lg.status === 'done') body += '<div class="ok">This League is finished. It is listed under Past events.</div>';
    else if (lg.playoffs && lg.playoffs.on === false) body += '<div class="row"><button class="btn" id="lgClose">Close the League</button><span class="small muted">Without play-offs the table decides. Members see the final table; the League moves to Past events.</span></div>';
    body += '<div class="row"><a class="btn sec" href="#league/setup">Dates and setup</a>' + (window.PM_CONFIG.testTools && demoN >= 6 && !AS.matches.some(function (m) { return /^demo-/.test(m._id); }) ? '<button class="btn gold" id="lgSeed">Test: fill the League with demo matches</button>' : '') +
      (window.PM_CONFIG.testTools && demoN < 6 ? '<span class="small muted">Add the demo members on Group home to test with a full League.</span>' : '') + '</div>';
    return A.shell(body);
  }

  /* Play-offs */
  function vPlayoffs() {
    var lg = AS.lg, by = {}; AS.matches.forEach(function (m) { by[m._id] = m; });
    var t = table(), dl = lg.deadlines || {}, body = head('Play-offs', esc(lg.name) + ' · top 4 · ' + ((lg.playoffs || {}).pairing === '1v4' ? '1 vs 4 and 2 vs 3' : '1 vs 3 and 2 vs 4'));
    if ((lg.playoffs || {}).on === false) return A.shell(body + '<div class="note">Play-offs are switched off in the League setup.</div>');
    if (lg.status === 'open') {
      var top = t.slice(0, 4), sp = MC.semis(t, (lg.playoffs || {}).pairing);
      body += '<section class="card col"><h2>Start the play-offs</h2><p style="margin:0">The League ends on ' + U.fmtDate(lg.end) + '. When you start the play-offs, no new League matches can be planned and the top 4 of the table plays the semi finals.</p>' +
        (sp ? '<div class="row">' + sp.map(function (p, i) { return '<div class="card" style="padding:10px 14px"><div class="small muted">Semi final ' + (i + 1) + '</div><b>' + esc(p[0].name) + ' vs ' + esc(p[1].name) + '</b></div>'; }).join('') + '</div>' : '<p class="muted" style="margin:0">Needs at least 4 members.</p>') +
        (top.some(function (r) { return r.shared; }) ? '<div class="note">Places in the top 4 are still equal (=) on points, head to head and wins. You decide the order: start the play-offs once it is settled.</div>' : '') +
        '<div class="row"><button class="btn" id="lgStartPo"' + (sp ? '' : ' disabled') + '>Start the play-offs</button><span class="small muted">Open League matches that are not played yet are cancelled.</span></div></section>';
      return A.shell(body);
    }
    body += '<section class="card col"><h2>Play by dates</h2><div class="row"><div class="field"><label for="lgDlS">Semi finals by</label><input type="date" id="lgDlS" value="' + esc(dl.semi || '') + '"></div><div class="field"><label for="lgDlF">Final and 3rd place by</label><input type="date" id="lgDlF" value="' + esc(dl.final || '') + '"></div><button class="btn sec" id="lgDlSave" style="align-self:flex-end">Save dates</button></div><p class="small muted" style="margin:0">Players plan these matches with the same planner and see the date in the app.</p></section>';
    function card(m, label) {
      if (!m) return '<div class="card"><div class="small muted">' + label + '</div><p class="muted" style="margin:6px 0 0">Not known yet</p></div>';
      return '<div class="card"><div class="small muted">' + label + '</div><b>' + esc(m.a.name) + ' vs ' + esc(m.b.name) + '</b><div class="small">' + (m.status === 'done' ? resultLine(m) : m.status === 'planned' ? 'Planned ' + when(m) : m.status === 'live' ? 'Live now' : m.status === 'challenge' ? 'Dates proposed' : 'To plan') + '</div><a class="small" href="#league/m/' + m._id + '">Open</a></div>';
    }
    var pod = LG.podium(AS.matches);
    if (pod.first) body += '<section class="card col"><h2>Podium</h2><div class="row"><b>1st ' + esc(pod.first.name) + '</b><span>2nd ' + esc(pod.second.name) + '</span>' + (pod.third ? '<span>3rd ' + esc(pod.third.name) + '</span>' : '') + '</div></section>';
    body += '<div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(220px,1fr))">' + card(by.semi1, 'Semi final 1') + card(by.semi2, 'Semi final 2') + card(by.final, 'Final') + ((lg.playoffs || {}).third !== false ? card(by.third, 'Match for 3rd place') : '') + '</div>';
    var demoKo = AS.matches.some(function (m) { return m.round && m.round !== 'league' && m.status !== 'done' && /^demo-app-/.test(m.a.uid || '') && /^demo-app-/.test(m.b.uid || ''); });
    if (window.PM_CONFIG.testTools && demoKo) body += '<div class="row"><button class="btn gold" id="lgPlayKo">Test: play the demo play-off matches</button><span class="small muted">Only matches between two demo members.</span></div>';
    return A.shell(body);
  }

  /* A match: details, and the scorecard where the organizer corrects scores */
  function vMatch() {
    var id = A.S.route.slice(9), m = AS.matches.filter(function (x) { return x._id === id; })[0];
    if (!m) return A.shell('<p class="muted">' + (AS.matches.length ? 'This match is not there.' : 'Loading…') + '</p><a href="#league">Back to the League</a>');
    var lp = AS.course ? LG.loopFor(AS.course, AS.lg) : null; if (!lp) return A.shell('<p class="muted">Loading…</p>');
    var r = MC.calc(m, lp, LG.opts(AS.lg)), n = lp.holes, max = Math.max(n, r.lastHole || 0, n + r.extra.length + (r.state.allSquareEnd && !r.out.done ? 1 : 0));
    var body = '<a href="#league">Back to the League</a>' + head(esc(m.a.name) + ' vs ' + esc(m.b.name), esc(LG.ROUND_NAME[m.round || 'league']) + ' · ' + (when(m) || 'no date yet') + ' · ' + esc(m.courseName || '') + ' · ' + ({ challenge: 'challenge sent', toplan: 'to plan', planned: 'planned', live: 'live', done: 'played', declined: 'declined', cancelled: 'cancelled' }[m.status]));
    if (m.correction) body += '<section class="card col lg-needs"><h2>Correction asked by ' + esc(m.correction.name) + '</h2><p style="margin:0">“' + esc(m.correction.text) + '”</p><div class="row"><span class="small">Change the scores below; the result is worked out again. Then mark it as handled.</span><button class="btn" id="lgCorrDone">Mark as handled</button></div></section>';
    if (m.status === 'done') body += '<div class="ok">Result: ' + resultLine(m) + (m.confirmedBy ? ' · confirmed by ' + esc(m.confirmedBy.name) : '') + '</div>';
    if (m.status === 'challenge') body += '<div class="note">' + esc((m.by === m.a.id ? m.a : m.b).name) + ' proposed ' + m.slots.map(function (s) { return U.fmtDate(s.date) + ' ' + esc(s.time); }).join(', ') + '. Waiting for ' + esc((m.turn === m.a.id ? m.a : m.b).name) + '.</div>';
    if (['live', 'done'].indexOf(m.status) >= 0) {
      var opts = function (v) { var o = '<option value=""' + (v == null ? ' selected' : '') + '>–</option><option value="0"' + (v === 0 ? ' selected' : '') + '>P</option>'; for (var i = 1; i <= 12; i++) o += '<option value="' + i + '"' + (v === i ? ' selected' : '') + '>' + i + '</option>'; return o; };
      var rows = '';
      for (var k = 1; k <= max; k++) {
        if (r.out.done && r.lastHole && k > r.lastHole && !((m.s || {})[String(k)])) continue;
        var ch = MC.courseHole(k, n), x = (m.s || {})[String(k)] || {}, res = k <= n ? r.results[k - 1] : r.extra[k - n - 1], cc = (m.c || {})[String(k)];
        var fx = (m.fix || {}); function mark(sd) { return fx[k + sd] ? ' <span class="small muted" title="changed by ' + esc(fx[k + sd].name) + '">✎</span>' : ''; }
        rows += '<tr><th scope="row">' + (k > n ? k + ' (' + ch + ')' : k) + '</th><td>' + lp.parPerHole[ch - 1] + '</td><td class="muted">' + lp.indexPerHole[ch - 1] + '</td>' +
          ['a', 'b'].map(function (sd) { return '<td><label class="sr-only" for="fx' + k + sd + '">' + esc(m[sd].name) + ' hole ' + k + '</label><select id="fx' + k + sd + '" data-fix="' + k + '" data-sd="' + sd + '">' + opts(x[sd]) + '</select>' + (r.strokes[sd][ch - 1] ? ' <span class="muted">' + '•'.repeat(r.strokes[sd][ch - 1]) + '</span>' : '') + mark(sd) + '</td>'; }).join('') +
          '<td>' + (cc ? esc(m[cc].name.split(' ')[0]) + ' conceded · ' : '') + (res === 'H' ? 'halved' : res ? esc(m[res].name.split(' ')[0]) : '') + '</td></tr>';
      }
      body += '<section class="card"><h2 style="margin-bottom:8px">Scorecard</h2><div class="scroll"><table class="t"><thead><tr><th scope="col">Hole</th><th scope="col">Par</th><th scope="col">SI</th><th scope="col">' + esc(m.a.name) + ' (plays off ' + r.a.ph + ')</th><th scope="col">' + esc(m.b.name) + ' (plays off ' + r.b.ph + ')</th><th scope="col">Hole won by</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
        '<p class="small muted" style="margin:8px 0 0">• = handicap stroke. P = picked up. ✎ = corrected by the organizer. Now: ' + (r.out.done ? (r.out.winner === 'H' ? 'all square' : esc(m[r.out.winner].name) + ' wins ' + esc(r.out.text)) : esc(r.out.text)) + '.</p></section>';
    }
    return A.shell(body);
  }

  function view() {
    if (AS.leagues === null) return A.shell('<p class="muted">Loading…</p>');
    var r = A.S.route;
    if (r === 'league/new' || (r === 'league/setup' && AS.lg)) return vSetup();
    if (!AS.lg) return A.shell(head('Match play League') + '<div class="note">No League yet. Click Event: dates and setup and choose Match play League.</div>');
    if (r === 'league/playoffs') return vPlayoffs();
    if (r.indexOf('league/m/') === 0) return vMatch();
    return vOverview();
  }
  function bind() {
    var $ = function (s) { return document.querySelector(s); }, all = function (s) { return document.querySelectorAll(s); }, gid = A.S.gid;
    all('[data-fset]').forEach(function (b) { b.onclick = function () { form()[b.dataset.fset] = +b.dataset.fval; A.render(); }; });
    if ($('#lgSave')) $('#lgSave').onclick = function () {
      var f = readForm(); if (!f.start || !f.end || f.end < f.start) return U.toast('Check the start and end date', true);
      var btn = this; btn.disabled = true;
      var edit = AS.lg && A.S.route !== 'league/new';
      (edit ? LG.updateLeague(gid, AS.lg._id, f) : LG.createLeague(gid, Object.assign({ status: 'open', deadlines: { semi: '', final: '' } }, f)))
        .then(function (lid) { AS.form = null; if (!edit) select(lid); U.toast(edit ? 'Saved' : 'The League is open. Members see it in the app.'); A.go('league'); }).catch(function (e) { btn.disabled = false; U.fail(e); });
    };
    if ($('#lgClose')) $('#lgClose').onclick = function () { if (!confirm('Close the League? Open matches are cancelled and the table is final.')) return;
      var open = league().filter(function (m) { return LG.ACTIVE.indexOf(m.status) >= 0; });
      Promise.all(open.map(function (m) { return LG.cancel(gid, AS.lg._id, m); })).then(function () { return LG.updateLeague(gid, AS.lg._id, { status: 'done', doneAt: D.now() }); }).then(function () { U.toast('The League is closed'); }).catch(U.fail); };
    all('[data-lgf]').forEach(function (b) { b.onclick = function () { AS.filter = b.dataset.lgf; A.render(); }; });
    if ($('#lgSeed')) $('#lgSeed').onclick = function () { this.disabled = true; LG.demo.seed(gid, AS.lg, A.S.members, A.S.user.uid, AS.course).then(function () { U.toast('Demo matches added'); }).catch(U.fail); };
    if ($('#lgStartPo')) $('#lgStartPo').onclick = function () {
      if (!confirm('Start the play-offs? No new League matches can be planned after this.')) return;
      var lg = AS.lg, open = league().filter(function (m) { return LG.ACTIVE.indexOf(m.status) >= 0; });
      Promise.all(open.map(function (m) { return LG.cancel(gid, lg._id, m); })).then(function () { return LG.startPlayoffs(gid, lg, table()); })
        .then(function () { U.toast('Play-offs started. The 4 players see their semi final in the app.'); }).catch(U.fail);
    };
    if ($('#lgDlSave')) $('#lgDlSave').onclick = function () { LG.updateLeague(gid, AS.lg._id, { deadlines: { semi: $('#lgDlS').value, final: $('#lgDlF').value } }).then(function () { U.toast('Dates saved'); }).catch(U.fail); };
    if ($('#lgPlayKo')) $('#lgPlayKo').onclick = function () { this.disabled = true; LG.demo.playKnockout(gid, AS.lg, AS.matches, AS.course).then(function () { U.toast('Played'); A.render(); }).catch(U.fail); };
    var m = A.S.route.indexOf('league/m/') === 0 ? AS.matches.filter(function (x) { return x._id === A.S.route.slice(9); })[0] : null;
    if (!m) return;
    all('[data-fix]').forEach(function (s) { s.onchange = function () {
      var v = s.value === '' ? D.DELETE : +s.value;
      LG.fixScore(gid, AS.lg, m, +s.dataset.fix, s.dataset.sd, v, A.S.user, AS.course).then(function () { U.toast('Score corrected'); }).catch(U.fail);
    }; });
    if ($('#lgCorrDone')) $('#lgCorrDone').onclick = function () { LG.clearCorrection(gid, AS.lg._id, m).then(function () { U.toast('Correction handled'); }).catch(U.fail); };
  }
  window.PMAdminLeague = { init: function (api) { A = api; }, watch: watch, view: view, bind: bind, state: AS, select: select, past: past,
    list: function () { return AS.leagues || []; }, current: function () { return AS.lg; } };
})();
