// ─── Parmate · safe text (v48, 31 Dec 2026) ───
// Other players write part of what this app shows: course names, player names, team names, photo links.
// This file makes sure such text can never act as code. Two layers:
//   1. Every document read from Firestore is cleaned the moment it arrives (pmCleanData).
//   2. The screens still escape what they put in HTML: esc() for text, pmId() for ids inside onclick.
// Must load after the Firebase scripts and before the first read.
(function (w) {
  'use strict';

  // < > and " have no use in a name, but are what turns text into HTML. They become look-alikes.
  function text(s) { return s.replace(/</g, '\u2039').replace(/>/g, '\u203A').replace(/"/g, '\u201D'); }

  // Photo links: only https, our own icons or an embedded picture, without characters that can break out of src="" or url('').
  function url(s) {
    s = String(s == null ? '' : s).trim();
    if (/[\s<>"'`\\()]/.test(s)) return '';
    if (/^https:\/\/[^/]+/i.test(s)) return s;
    if (/^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(s)) return s;
    if (/^\/?icons\/[\w./-]+$/.test(s)) return s;
    return '';
  }

  var URL_KEY = /^(avatarUrl|coverUrl|photoURL|photoUrl|logo)$/;

  function clean(v, key) {
    if (typeof v === 'string') return URL_KEY.test(key || '') ? url(v) : text(v);
    if (Array.isArray(v)) return v.map(function (x) { return clean(x, key); });
    if (v && typeof v === 'object') {
      var p = Object.getPrototypeOf(v);
      if (p !== Object.prototype && p !== null) return v;      // Timestamp, reference and so on: untouched
      var out = {};
      Object.keys(v).forEach(function (k) { out[k] = clean(v[k], k); });
      return out;
    }
    return v;
  }

  // For an id inside onclick="fn('...')": anything unusual becomes a \uXXXX code, so it stays one plain string.
  function id(v) {
    return String(v == null ? '' : v).replace(/[^\w.:@~ -]/g, function (c) {
      return '\\u' + ('000' + c.charCodeAt(0).toString(16)).slice(-4);
    });
  }

  // Not cleaned: chat (always shown as plain text) and FAQ articles (only the admin can write them).
  var SKIP = /^(threads|faq_articles)\//;

  function guard(proto) {
    if (!proto || !Object.prototype.hasOwnProperty.call(proto, 'data') || proto.data._pmSafe) return;
    var original = proto.data;
    proto.data = function () {
      var d = original.apply(this, arguments);
      if (!d) return d;
      var path = (this.ref && this.ref.path) || '';
      return SKIP.test(path) ? d : clean(d);
    };
    proto.data._pmSafe = true;
  }

  w.pmCleanData = clean; w.pmUrl = url; w.pmId = id;

  var F = w.firebase && w.firebase.firestore;
  if (F) {
    guard(F.QueryDocumentSnapshot && F.QueryDocumentSnapshot.prototype);
    guard(F.DocumentSnapshot && F.DocumentSnapshot.prototype);
  }
})(window);
