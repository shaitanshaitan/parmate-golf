/* Parmate Scramble Manager · small UI helpers */
(function () {
  'use strict';
  var COLORS = ['#7c3aed', '#ea580c', '#2563eb', '#1a1a1a', '#0f766e', '#be185d', '#4d7c0f', '#b45309'];
  var U = {
    esc: function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); },
    initials: function (n) { return String(n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(function (w) { return w[0]; }).join('').toUpperCase(); },
    color: function (s) { var h = 0; String(s || '').split('').forEach(function (c) { h = (h * 31 + c.charCodeAt(0)) >>> 0; }); return COLORS[h % COLORS.length]; },
    av: function (name, size) { size = size || 34; return '<span class="av" style="width:' + size + 'px;height:' + size + 'px;background:' + U.color(name) + '">' + U.esc(U.initials(name)) + '</span>'; },
    fmtDate: function (iso) {
      if (!iso) return ''; var d = new Date(iso + 'T12:00:00');
      return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
    },
    /** Scorecards of a concluded round (member and manager): the player that was clicked, then the whole flight.
     *  o: { ev, lp, rows (the flight's leaderboard rows), sel (entry id), place (text), back } */
    roundCard: function (o) {
      var C = window.PMCore, esc = U.esc, ev = o.ev, lp = o.lp, rows = o.rows, is18 = lp.holes === 18;
      var me = rows.filter(function (r) { return r.id === o.sel; })[0], t = me.totals, n = [0, 0, 0, 0, 0];
      t.perHole.forEach(function (x, i) { if (!x) return; var d = x.gross - lp.parPerHole[i]; n[x.picked || d >= 2 ? 4 : d === 1 ? 3 : d === 0 ? 2 : d === -1 ? 1 : 0]++; });
      var kinds = [['Eagle or better', n[0]], ['Birdie', n[1]], ['Par', n[2]], ['Bogey', n[3]], ['Double or more', n[4]]].filter(function (k, i) { return i > 0 || k[1]; });
      function num(v, l) { return '<div><b>' + v + '</b><span>' + l + '</span></div>'; }
      function sum(label, from, to) {
        return '<tr class="sum"><th scope="row">' + label + '</th><td></td><td>' + lp.parPerHole.slice(from - 1, to).reduce(function (a, b) { return a + b; }, 0) + '</td>' + rows.map(function (r) {
          if (!r.totals.holesPlayed.some(function (h) { return h >= from && h <= to; })) return '';
          var g = 0, p = 0; for (var h = from; h <= to; h++) { var x = r.totals.perHole[h - 1]; if (x) { g += x.gross; p += x.points; } }
          return '<td' + cls(r) + '><span class="sp"><b>' + g + '</b><small>' + p + '</small></span></td>'; }).join('') + '</tr>';
      }
      function cls(r) { return r.id === o.sel ? ' class="sel"' : ''; }
      var body = '';
      for (var k = 1; k <= lp.holes; k++) {
        var par = lp.parPerHole[k - 1], pin = (ev.ctpHoles || []).indexOf(k) >= 0;
        body += '<tr><th scope="row"' + (pin ? ' class="pin" title="Closest to the pin"' : '') + '>' + k + '</th><td class="muted">' + lp.indexPerHole[k - 1] + '</td><td>' + par + '</td>' + rows.map(function (r) {
          if (r.totals.holesPlayed.indexOf(k) < 0) { var first = (r.nine === 'back' && k === 1) || (r.nine === 'front' && k === 10); return first ? '<td rowspan="' + (is18 ? 10 : 9) + '" class="notplay"><span>Not playing the ' + (r.nine === 'back' ? 'front' : 'back') + ' 9</span></td>' : ''; }
          var x = r.totals.perHole[k - 1], st = r.totals.strokes[k - 1], fx = r.fix && r.fix[String(k)];
          return '<td' + cls(r) + '>' + (x ? '<span class="sp"><b' + (!x.picked && x.gross < par ? ' class="birdie"' : '') + '>' + x.gross + (x.picked ? '<sup>P</sup>' : '') + '</b><span class="sr-only"> strokes, </span><small>' + x.points + '<span class="sr-only"> points</span></small></span>' : '') +
            (st ? '<span class="dots" aria-hidden="true">' + '•'.repeat(Math.abs(st)) + '</span>' : '') + (fx ? '<span class="chg" title="changed by ' + esc(fx.name) + '">✎</span>' : '') + '</td>';
        }).join('') + '</tr>';
        if (is18 && k === 9) body += sum('Out', 1, 9);
      }
      if (is18) body += sum('In', 10, 18);
      function foot(label, fn) { return '<tr><th scope="row" colspan="3">' + label + '</th>' + rows.map(function (r) { return '<td' + cls(r) + '>' + fn(r.totals) + '</td>'; }).join('') + '</tr>'; }
      return {
        player: '<div class="rc-top">' + U.av(me.name, 52) + '<div><h2>' + esc(me.name) + '</h2><div class="small muted">' + o.place + ' · HCP ' + me.hcp + (t.capped != null ? ' <b class="capnote">capped at ' + t.index + '</b>' : '') + ' · playing hcp ' + t.ph + (me.nine ? ' · ' + me.nine + ' 9' : '') + '</div></div></div>' +
          '<div class="rc-nums">' + num(t.gross, 'strokes') + num(t.points, 'points') + num(C.fmtToPar(t.netToPar), 'net') + num(C.fmtToPar(t.gross - t.parThru), 'gross') + '</div>' +
          '<div class="rc-kinds">' + kinds.map(function (x) { return '<span><b>' + x[1] + '</b> ' + x[0] + '</span>'; }).join('') + '</div>',
        table: '<table class="sc rc"><thead><tr><th scope="col" style="width:11%">Hole</th><th scope="col" style="width:8%">SI</th><th scope="col" style="width:8%">Par</th>' + rows.map(function (r) {
            return '<th scope="col"' + cls(r) + '><a href="#round/' + encodeURIComponent(r.id) + '"' + (r.id === o.sel ? ' aria-current="true"' : '') + ' aria-label="Show ' + esc(r.name) + '">' + U.av(r.name, 30) + '<span>' + esc(r.name.split(' ')[0] === 'Guest' ? r.name.split(' ')[1] || r.name : r.name.split(' ')[0]) + '</span></a></th>'; }).join('') + '</tr></thead><tbody>' + body + '</tbody><tfoot>' +
          foot('Strokes', function (x) { return x.gross; }) + foot('Points', function (x) { return '<span style="color:var(--brand)">' + x.points + '</span>'; }) + foot('Net', function (x) { return C.fmtToPar(x.netToPar); }) + '</tfoot></table>',
        legend: '<div class="small muted">Big number = strokes, <span style="color:var(--brand);font-weight:700">green</span> number = Stableford points. Circle = under par. • = handicap stroke. Gold hole = closest to the pin.' +
          (rows.some(function (r) { return r.totals.pickups; }) ? ' P = picked up, counted as a net double bogey.' : '') + (rows.some(function (r) { return Object.keys(r.fix || {}).length; }) ? ' ✎ = corrected by the organizer.' : '') + '</div>'
      };
    },
    /** What roundCard needs for one player, or null when there is nothing to show. */
    roundOf: function (ev, lp, board, flights, id) {
      var me = board.all.filter(function (r) { return r.id === id; })[0]; if (!me || !lp) return null;
      var f = flights.filter(function (x) { return x._id === me.flightId; })[0], rows = f ? f.entryIds.map(function (i) { return board.all.filter(function (r) { return r.id === i; })[0]; }).filter(Boolean) : [];
      if (rows.indexOf(me) < 0) rows = [me];
      var pr = window.PMModel.prizeRanking(board).filter(function (r) { return r.id === id; })[0];
      return { ev: ev, lp: lp, rows: rows, sel: id, flight: f, place: me.guest ? 'Guest' : me.nine ? 'Not ranked' : pr ? 'Finished ' + U.ordinal(pr.prizePos) : 'No result' };
    },
    /** A redraw replaces the buttons. Between finger down and the click that would lose the tap, so redraws wait for it. */
    holdWhilePressed: function (redraw) {
      var down = false, late = false;
      function free() { down = false; if (late) { late = false; redraw(); } }
      function up() { setTimeout(free, 80); } // no click followed (a scroll or drag)
      document.addEventListener('click', function () { down = false; setTimeout(free, 0); }, true);
      document.addEventListener('pointerdown', function () { down = true; }, true);
      ['pointerup', 'pointercancel'].forEach(function (n) { document.addEventListener(n, up, true); });
      window.addEventListener('blur', up);
      return function () { if (down) late = true; return down; };
    },
    ago: function (ms) { var m = Math.round((Date.now() - ms) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min' : Math.round(m / 60) + ' h'; },
    toast: function (msg, err) {
      document.querySelectorAll('.toast').forEach(function (x) { x.remove(); }); var t = document.createElement('div'); t.className = 'toast' + (err ? ' err' : ''); t.textContent = msg; document.body.appendChild(t);
      setTimeout(function () { t.remove(); }, 2800);
    },
    fail: function (e) { console.error(e); U.toast((e && e.message) || 'Something went wrong', true); },
    /** Sign-in errors in plain words. */
    authFail: function (e) {
      var c = (e && e.code) || '';
      U.toast(/invalid|wrong-password|user-not-found/.test(c) ? 'Email or password is not right. Check both and try again.' : /email-already/.test(c) ? 'This email already has an account. Click Sign in.'
        : /weak-password/.test(c) ? 'Use a password of at least 6 characters.' : /network/.test(c) ? 'No connection. Try again in a moment.' : /too-many/.test(c) ? 'Too many tries. Wait a few minutes.' : (e && e.message) || 'Sign in did not work', true);
    },
    ordinal: function (n) { var s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); },
    testbar: function () {
      var C = window.PM_CONFIG || {};
      if (C.rehearsal) return '<div class="testbar live">Rehearsal on the LIVE database · real accounts, real data · delete the test group afterwards</div>';
      if (C.live) return '';
      return '<div class="testbar">Test project · test data only' + (window.PMDB.mode === 'local' ? ' · demo mode, this browser' : '') + '</div>';
    }
  };
  window.PMUI = U;
})();
