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
    ago: function (ms) { var m = Math.round((Date.now() - ms) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min' : Math.round(m / 60) + ' h'; },
    toast: function (msg, err) {
      document.querySelectorAll('.toast').forEach(function (x) { x.remove(); }); var t = document.createElement('div'); t.className = 'toast' + (err ? ' err' : ''); t.textContent = msg; document.body.appendChild(t);
      setTimeout(function () { t.remove(); }, 2800);
    },
    fail: function (e) { console.error(e); U.toast((e && e.message) || 'Something went wrong', true); },
    ordinal: function (n) { var s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); },
    testbar: function () {
      return '<div class="testbar">Prototype · test data only (' + (window.PMDB.mode === 'local' ? 'this browser' : 'test project parmate-manager-test') + ')</div>';
    }
  };
  window.PMUI = U;
})();
