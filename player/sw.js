// ─── Parmate Team HCP · Service Worker ───
// v50 — Buddies get a notification again when you add them to a team; sample name and email address removed from the page.
// v49 — Buddies only: rounds, teams and buddy lists are readable by buddies, becoming buddies needs a real request, notifications come from buddies only.
// v48 — Safety: names, course texts and photo links written by other players are cleaned when they arrive and escaped on screen (app-safe.js); changing a shared course is checked for Pro.
// v47 — Dutch texts for Tournaments (scoped to that screen), Course = Golfbaan.
// v46 — Tournaments: League match play added (still loaded only when a player opens Tournaments).
// v45 — Menu › Tournaments (groups, monthly events). Its files (app-tournaments.js/.css, tournament-courses.json) are NOT in the shell: they load only when a player opens Tournaments.
// v44 — GPS courses are read from gps/index.json, so a new course needs no app release; the list is always fetched fresh (network first), course files are stored on first use. v43 — GPS hole map for Pro: Map button on the distances card opens a full-screen map of the hole (your position, 100/150/200 rings, tap for a target), Golf Amsteldijk first; free users see a short Pro note. v42 — GPS distances no longer keep the screen on (battery): the phone sleeps as usual, GPS pauses and picks up again when the phone wakes. v41 — No blinking text cursor or text selection when tapping the app (text fields, chat and FAQ articles stay selectable). v40 — GPS distances (free): front, centre and back of the green on the Team Round, Solo and 1vs1 score screens, Golf Amsteldijk first (OpenStreetMap data in gps/), metres or yards in Account Settings > Distances, privacy text on location. v39 — Android navigation bar (installed app) neutral black: manifest theme_color #111111, so it no longer shows green under the black theme. v38 — Black theme: choose Green or Black in Settings > Appearance; saved on the phone and on the account, applied before the first paint (no green flash); black share card in the black theme; score and success colours stay green. v37 — All brand greens moved into theme colour variables at the top of app.css (no visible change). v36 — 1vs1 win/loss is decided by account (uid), not by side, so a copy stored from the opponent's side still counts as a win; on sign-in such a copy is turned to the owner's side and saved. v35 — Profile stats: a 1vs1 counts as a match (and a win when you won), never as a round, so Best Result no longer shows e.g. -34; Best Result only uses holes that have a score; public profile shows Rounds / Matches; Best Result split into Stroke Play (best round vs par) and Match Play (biggest win, 1vs1 and team matches). v34 — Add Buddy and Buddy Profile look like every other screen: orange title bar, same dock, Teams/Matches icons, white-ringed PLAY button, FAQ-style search field. v33 — Privacy: email addresses removed from public profiles (cleaned on sign-in), buddy search finds a player by name or by their FULL email address through a private hashed lookup (email_index), never by partial email. v32 — WHS allowances as default (3 players 30/20/10, 4 players 25/20/15/10), new Scramble Format screen (pills, i, custom pop-up), real email change (re-authentication + confirmation link), FAQ updated. v31 — FAQ rebuilt: 25 articles (old ones corrected, 1vs1, live scoring, Solo, buddies, profile), full EN + NL, same set as the Firestore import. v30 — Game History: the four type buttons size to their label, so Team Round / Team Match never run over the edge. v29 — Live 1vs1: a phone that was locked catches up on wake-up (reconnect + server copy), Continue/Join start from the server copy, a 30 s safety check on the live scorecard, and the shared match is kept until both copies are saved. v28 — Profile reminder: pop-up after sign-in while name, username, gender or the public profile is missing; no Male pre-selected when no gender is saved. v27 — lang.js restored (an upload had replaced it with the Dutch texts) under a new version tag. v26 — Live 1vs1 between buddies: shared scorecard on both phones, invite in the bell, both can enter scores, each saves their own copy (app-m1live.js). v25 — Buddies live: an accepted buddy request shows up right away (no restart), a request from someone can be accepted from their profile or the search list. v24 — Version 1.0 Live: release notes updated (Solo, 1vs1, faster start), Beta labels removed. v23 — Release 3d: Mollie in the privacy policy (in app and privacy.html), payment records kept 7 years. v22 — Release 3c: only / and /index.html become the offline start page, public privacy page, back button closes the sign-in sheet, hint for Instagram/Facebook browsers. v21 — Release 3a: never touch /__/ (Firebase sign-in helpers proxied to firebaseapp.com). v20 — Release 2: sign-in data loads in parallel, 8 s safety net, live listeners no longer restarted on every focus. v19 — Release 1b: spinner behind the Google window (no sign-in sheet on return), Home waits for avatar/cover, green splash. v18 — Release 1: no surprise reload on first install or mid sign-in, green login/spinner, lang-nl.js versioned, icon links fixed. v17 — 1vs1 setup Route B: opponent sheet in two steps. v16 — 1vs1 setup cleanup: no allowance, full names, strokes sentence. v15 — full 1vs1 release in one upload (fresh tags, so no stale cached files). v14 — 1vs1 Dutch texts, player name fallback. v13 — 1vs1 Match Play (app-match.js), new Choose Game order. v12 — Solo screen cleanup, What's New moved to FAQ. v11 — Solo Round (app-solo.js). v10 — NL button text size. v9 — Dutch translation engine (i18n.js + lang-nl.js). App split into separate files: lang.js, faq-data.js, vendor/qrcode-generator.js, app.css and app-*.js.
// Bump APP_VERSION on every deploy that must invalidate caches.
// When a ?v= tag changes in index.html, change it in APP_SHELL below too (same value).
const APP_VERSION = 'parmate-team-hcp-v50';
const APP_CACHE   = APP_VERSION;

// Minimal app shell (served at the site root). Kept tiny and cached individually
// so a single missing file can never abort install (the v2 bug that wedged the SW).
const ASSET_V   = '20261013';   // must match the ?v= tags in index.html
const APP_SHELL = [
  '/', '/index.html', '/manifest.json',
  '/app-safe.js?v=20261231a',
  '/lang.js?v=20261231b',
  '/faq-data.js?v=20261021c',
  '/vendor/qrcode-generator.js?v=' + ASSET_V,
  '/lang-nl.js?v=20261226a',
  '/i18n.js?v=20261226a',
  '/app.css?v=20261107a',
  '/app-main.js?v=20261231b',
  '/app-solo.js?v=20261231a',
  '/app-match.js?v=20261030a',
  '/app-gps.js?v=20261125a',
  '/gps/index.json',
  '/gps/golf-amsteldijk.json?v=20261030a',
  '/gps/golf-amsteldijk-map.json?v=20261107a',
  '/app-m1live.js?v=20261020a',
  '/app-tm-flow.js?v=20261022a',
  '/app-tm-hcp.js?v=20261231a',
  '/app-tm-code.js?v=20261013c',
  '/app-tm-scorecard.js?v=20261231a',
  '/app-tm-summary.js?v=20261013c',
  '/app-nav.js?v=20261013c',
  '/app-myteams.js?v=20261231a',
  '/app-profile.js?v=20261231c',
  '/app-faq.js?v=20261013d',
  '/app-menu.js?v=20261231a',
  '/app-chat.js?v=20261013c',
  '/app-sharecard.js?v=20261023a'
];

// External origins that must always hit the network and never be cached.
const NETWORK_ONLY_ORIGINS = [
  'firebaseapp.com',
  'googleapis.com',
  'gstatic.com',
  'firebaseio.com',
  'google-analytics.com',
  'fonts.googleapis.com',
  'fonts.gstatic.com',
  'cloudfunctions.net',
  'identitytoolkit'
];

// ─── INSTALL — precache shell, tolerating individual failures ───
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(APP_CACHE).then(cache =>
      Promise.all(APP_SHELL.map(url =>
        fetch(url, { cache: 'no-cache' })
          .then(res => { if (res && res.ok) return cache.put(url, res); })
          .catch(() => {})   // never let one bad URL abort install
      ))
    ).then(() => self.skipWaiting())
  );
});

// ─── ACTIVATE — delete old caches, take control ───
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(key => key !== APP_CACHE).map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

// ─── FETCH — strategy per request type ───
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Firebase sign-in helpers (/__/auth/handler, /__/auth/iframe, /__/firebase/init.json)
  // are proxied to firebaseapp.com by Netlify. Never serve or cache them here: the
  // navigation branch below would otherwise store the sign-in page as /index.html.
  if (url.pathname.startsWith('/__/')) return;

  // Cross-origin (Firebase, Google APIs, fonts, CDNs) → let the browser fetch it.
  if (url.origin !== self.location.origin ||
      NETWORK_ONLY_ORIGINS.some(origin => url.hostname.includes(origin))) {
    return; // no respondWith → default network fetch, never cached
  }

  // Navigations (the HTML document) → network-first so the latest index.html always
  // wins; fall back to the cached shell only when offline.
  if (req.mode === 'navigate' || req.destination === 'document') {
    event.respondWith(
      fetch(req)
        .then(res => {
          // Only the app page itself may become the offline start page. Other pages in
          // scope (/privacy.html, error pages) must never overwrite it (Release 3c, H7).
          const isApp = url.pathname === '/' || url.pathname === '/index.html';
          if (isApp && res && res.ok) {
            const clone = res.clone();
            caches.open(APP_CACHE).then(c => c.put('/index.html', clone)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(req).then(c => c || caches.match('/index.html')))
    );
    return;
  }

  // v44: the GPS course list → network-first, so a course added by Course Builder shows up on the
  // next open; the cached copy is used only offline.
  if (url.pathname === '/gps/index.json') {
    event.respondWith(
      fetch(req, { cache: 'no-cache' })
        .then(res => {
          if (res && res.ok) {
            const clone = res.clone();
            caches.open(APP_CACHE).then(c => c.put('/gps/index.json', clone)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match('/gps/index.json'))
    );
    return;
  }

  // Same-origin assets (images, css, js) → stale-while-revalidate.
  // Serve from cache instantly when present, but always refresh in the background so
  // new deploys (e.g. avatar images) are picked up. NEVER substitute index.html here —
  // that was what turned missing images into broken icons.
  event.respondWith(
    caches.match(req).then(cached => {
      const networkFetch = fetch(req)
        .then(res => {
          if (res && res.ok && res.type === 'basic') {
            const clone = res.clone();
            caches.open(APP_CACHE).then(c => c.put(req, clone)).catch(() => {});
          }
          return res;
        })
        .catch(() => cached);   // offline → whatever we had (may be undefined)
      return cached || networkFetch;
    })
  );
});

// ─── MESSAGE — force update from app ───
self.addEventListener('message', event => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});
