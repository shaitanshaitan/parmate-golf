/* Parmate Scramble Manager · data layer
 * One small API over two backends:
 *   firebase  the test Firebase project (real sign-in, syncs between phones)
 *   local     in-browser memory, shared between tabs of one browser (?local=1)
 *             for quick demos without signing in, and for the automated tests
 * Paths are plain strings: "groups/g1/events/e1".
 */
(function () {
  'use strict';
  var params = new URLSearchParams(location.search);
  // Demo mode holds for this tab only. It used to be remembered for good, so a laptop that once opened ?local=1
  // stayed in demo mode and its group code did not exist for a phone on the test database.
  var MODE = 'firebase';
  try {
    localStorage.removeItem('pm_mode');
    if (params.get('local') === '1') sessionStorage.setItem('pm_mode', 'local');
    if (params.get('local') === '0') sessionStorage.removeItem('pm_mode');
    if (sessionStorage.getItem('pm_mode') === 'local') MODE = 'local';
  } catch (e) { if (params.get('local') === '1') MODE = 'local'; }
  if (window.PM_CONFIG && window.PM_CONFIG.live) MODE = 'firebase'; // demo mode never runs against the live project

  function slug(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }
  function clone(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }
  function parent(path) { return path.split('/').slice(0, -1).join('/'); }
  function newId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function setDotted(obj, key, val) {
    var parts = key.split('.'), o = obj;
    for (var i = 0; i < parts.length - 1; i++) { if (typeof o[parts[i]] !== 'object' || o[parts[i]] === null) o[parts[i]] = {}; o = o[parts[i]]; }
    if (val && val.__delete) delete o[parts[parts.length - 1]]; else o[parts[parts.length - 1]] = val;
  }
  function getField(obj, key) { return key.split('.').reduce(function (o, k) { return o == null ? undefined : o[k]; }, obj); }
  function matches(doc, where) {
    if (!where) return true;
    var v = getField(doc, where[0]);
    if (where[1] === '==') return v === where[2];
    if (where[1] === 'in') return where[2].indexOf(v) >= 0;
    if (where[1] === 'array-contains') return Array.isArray(v) && v.indexOf(where[2]) >= 0;
    return true;
  }
  function deepMerge(a, b) {
    // Same as Firestore's set with merge: an EMPTY map replaces the stored map (it does not merge), and undefined is refused.
    var out = clone(a) || {};
    Object.keys(b).forEach(function (k) {
      if (b[k] === undefined) throw new Error('Unsupported field value: undefined (' + k + ')');
      if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && !Object.keys(b[k]).length) { out[k] = {}; return; }
      if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && !b[k].__delete && out[k] && typeof out[k] === 'object' && !Array.isArray(out[k])) out[k] = deepMerge(out[k], b[k]);
      else if (b[k] && b[k].__delete) delete out[k];
      else out[k] = clone(b[k]);
    });
    return out;
  }

  /* ───────────── local backend ───────────── */
  function LocalBackend() {
    // Each document is its own localStorage key ("pmdb:" + path). A tab only ever writes the documents it
    // changes, so a tab with a slightly old copy can never undo another tab's work.
    var PFX = 'pmdb:', store = {}, docL = [], colL = [], chan = null;
    function fresh() {
      var out = {};
      try { for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k && k.indexOf(PFX) === 0) { try { out[k.slice(PFX.length)] = JSON.parse(localStorage.getItem(k)); } catch (e) {} } } } catch (e) {}
      store = out;
    }
    function readDoc(p) { try { var v = localStorage.getItem(PFX + p); store[p] = v ? JSON.parse(v) : undefined; if (!v) delete store[p]; } catch (e) {} }
    fresh();
    try { chan = new BroadcastChannel('pm_local_db'); } catch (e) { chan = null; }
    function persist(paths) {
      (paths || []).forEach(function (p) { try { if (store[p] === undefined) localStorage.removeItem(PFX + p); else localStorage.setItem(PFX + p, JSON.stringify(store[p])); } catch (e) {} });
      if (chan) chan.postMessage('changed');
    }
    function fire() {
      docL.forEach(function (l) { var d = store[l.path]; l.cb(d ? Object.assign({ _id: l.path.split('/').pop() }, clone(d)) : null); });
      colL.forEach(function (l) { l.cb(listCol(l.col, l.where)); });
    }
    if (chan) chan.onmessage = function () { fresh(); fire(); };
    window.addEventListener('storage', function (e) { if (e.key && e.key.indexOf(PFX) === 0) { readDoc(e.key.slice(PFX.length)); fire(); } });
    function listCol(col, where) {
      var depth = col.split('/').length + 1, out = [];
      Object.keys(store).forEach(function (p) {
        if (p.indexOf(col + '/') === 0 && p.split('/').length === depth && matches(store[p], where))
          out.push(Object.assign({ _id: p.split('/').pop() }, clone(store[p])));
      });
      return out;
    }
    function apply(op) {
      if (op.type === 'delete') { delete store[op.path]; return; }
      if (op.type === 'update') {
        if (!store[op.path]) throw new Error('No document to update: ' + op.path);
        var d = clone(store[op.path]); Object.keys(op.data).forEach(function (k) { setDotted(d, k, clone(op.data[k])); }); store[op.path] = d; return;
      }
      store[op.path] = op.merge && store[op.path] ? deepMerge(store[op.path], op.data) : deepMerge({}, op.data);
    }
    var me = null;
    try { me = JSON.parse(sessionStorage.getItem('pm_local_user') || 'null'); } catch (e) { me = null; }
    var authL = [];
    return {
      get: function (p) { fresh(); var d = store[p]; return Promise.resolve(d ? Object.assign({ _id: p.split('/').pop() }, clone(d)) : null); },
      list: function (c, w) { fresh(); return Promise.resolve(listCol(c, w)); },
      set: function (p, d, o) { readDoc(p); apply({ type: 'set', path: p, data: d, merge: o && o.merge }); persist([p]); fire(); return Promise.resolve(); },
      update: function (p, d) { readDoc(p); try { apply({ type: 'update', path: p, data: d }); } catch (e) { return Promise.reject(e); } persist([p]); fire(); return Promise.resolve(); },
      add: function (c, d) { var id = newId(), p = c + '/' + id; apply({ type: 'set', path: p, data: d }); persist([p]); fire(); return Promise.resolve(id); },
      del: function (p) { apply({ type: 'delete', path: p }); persist([p]); fire(); return Promise.resolve(); },
      batch: function (ops) { ops.forEach(function (o) { readDoc(o.path); }); try { ops.forEach(apply); } catch (e) { return Promise.reject(e); } persist(ops.map(function (o) { return o.path; })); fire(); return Promise.resolve(); },
      watchDoc: function (p, cb) { var l = { path: p, cb: cb }; docL.push(l); setTimeout(function () { if (docL.indexOf(l) < 0) return; var d = store[p]; cb(d ? Object.assign({ _id: p.split('/').pop() }, clone(d)) : null); }, 0); return function () { docL = docL.filter(function (x) { return x !== l; }); }; },
      watchCol: function (c, cb, w) { var l = { col: c, cb: cb, where: w }; colL.push(l); setTimeout(function () { if (colL.indexOf(l) >= 0) cb(listCol(c, w)); }, 0); return function () { colL = colL.filter(function (x) { return x !== l; }); }; },
      auth: {
        current: function () { return me; },
        onChange: function (cb) { authL.push(cb); setTimeout(function () { cb(me); }, 0); },
        signInName: function (name, email) {
          me = { uid: 'local-' + slug(name), displayName: name, email: email || (slug(name) + '@demo.local') };
          sessionStorage.setItem('pm_local_user', JSON.stringify(me)); authL.forEach(function (cb) { cb(me); }); return Promise.resolve(me);
        },
        setName: function (n) { if (me) { me = Object.assign({}, me, { displayName: n }); sessionStorage.setItem('pm_local_user', JSON.stringify(me)); } return Promise.resolve(); },
        signOut: function () { me = null; sessionStorage.removeItem('pm_local_user'); authL.forEach(function (cb) { cb(null); }); return Promise.resolve(); }
      },
      reset: function () { Object.keys(store).forEach(function (p) { store[p] = undefined; }); persist(Object.keys(store)); store = {}; fire(); }
    };
  }

  /* ───────────── firebase backend (compat SDK) ───────────── */
  function FirebaseBackend() {
    var app = firebase.apps.length ? firebase.app() : firebase.initializeApp(window.PM_CONFIG.firebase);
    if (app.options.projectId !== window.PM_CONFIG.expectedProjectId) throw new Error('Wrong Firebase project');
    var db = firebase.firestore(), auth = firebase.auth();
    /** named: false when the account has no name yet (for example made in the Firebase console); the pages then ask for it. */
    function who(u) { return u ? { uid: u.uid, displayName: u.displayName || (u.email || '').split('@')[0], email: u.email, emailVerified: !!u.emailVerified, named: !!u.displayName } : null; }
    function wrap(snap) { return snap.exists ? Object.assign({ _id: snap.id }, snap.data()) : null; }
    function q(c, w) { var r = db.collection(c); return w ? r.where(w[0], w[1], w[2]) : r; }
    function toFs(data) { // {__delete:true} → FieldValue.delete()
      var out = {}; Object.keys(data).forEach(function (k) { var v = data[k]; out[k] = v && v.__delete ? firebase.firestore.FieldValue.delete() : v; }); return out;
    }
    return {
      get: function (p) { return db.doc(p).get().then(wrap); },
      list: function (c, w) { return q(c, w).get().then(function (s) { return s.docs.map(wrap); }); },
      set: function (p, d, o) { return db.doc(p).set(d, { merge: !!(o && o.merge) }); },
      update: function (p, d) { return db.doc(p).update(toFs(d)); },
      add: function (c, d) { return db.collection(c).add(d).then(function (r) { return r.id; }); },
      del: function (p) { return db.doc(p).delete(); },
      batch: function (ops) {
        var b = db.batch();
        ops.forEach(function (op) {
          var r = db.doc(op.path);
          if (op.type === 'delete') b.delete(r); else if (op.type === 'update') b.update(r, toFs(op.data)); else b.set(r, op.data, { merge: !!op.merge });
        });
        return b.commit();
      },
      watchDoc: function (p, cb) { return db.doc(p).onSnapshot(function (s) { cb(wrap(s)); }, function (e) { console.warn('watch', p, e); }); },
      watchCol: function (c, cb, w) { return q(c, w).onSnapshot(function (s) { cb(s.docs.map(wrap)); }, function (e) { console.warn('watch', c, e); }); },
      auth: {
        current: function () { return who(auth.currentUser); },
        onChange: function (cb) { auth.onAuthStateChanged(function (u) { cb(who(u)); }); },
        signInGoogle: function () { return auth.signInWithPopup(new firebase.auth.GoogleAuthProvider()); },
        signInEmail: function (e, p) { return auth.signInWithEmailAndPassword(e, p); },
        signUpEmail: function (e, p, name) { return auth.createUserWithEmailAndPassword(e, p).then(function (c) { return name ? c.user.updateProfile({ displayName: name }) : null; }); },
        setName: function (n) { return auth.currentUser ? auth.currentUser.updateProfile({ displayName: n }) : Promise.resolve(); },
        sendVerify: function () { return auth.currentUser ? auth.currentUser.sendEmailVerification() : Promise.resolve(); },
        // after the email link is clicked: fresh token, so the rules see email_verified
        reload: function () { var u = auth.currentUser; return u ? u.reload().then(function () { return u.getIdToken(true); }).then(function () { return who(auth.currentUser); }) : Promise.resolve(null); },
        signOut: function () { return auth.signOut(); }
      }
    };
  }

  var backend = MODE === 'local' ? LocalBackend() : FirebaseBackend();
  window.PMDB = Object.assign({ mode: MODE, newId: newId, slug: slug, DELETE: { __delete: true }, now: function () { return Date.now(); } }, backend);
})();
