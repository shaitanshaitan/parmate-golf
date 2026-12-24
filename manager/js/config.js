/* Parmate Manager · configuration
 * The database is picked by the page's address:
 *   organizations.parmate.golf            → live project (whs-teamhcp-trg-26-app), no test tools
 *   deploy previews + localhost           → test project (parmate-manager-test), test tools on
 *   deploy preview with ?db=live          → live project for the rehearsal (step 6), holds for this tab,
 *                                           red bar on every page, no test tools
 * The member test page (play/) never uses the live project: in the live version members use the player app.
 * Both web configs are public values (they ship in every page), kept inline in index.html.
 */
(function () {
  var host = location.hostname, params = new URLSearchParams(location.search);
  var LIVE_HOSTS = ['organizations.parmate.golf'];
  var isPreview = /^deploy-preview-\d+--parmate\.netlify\.app$/.test(host);
  var memberPage = /\/play\//.test(location.pathname);
  var live = LIVE_HOSTS.indexOf(host) >= 0;
  if (!live && isPreview && !memberPage) {
    try {
      if (params.get('db') === 'live') sessionStorage.setItem('pm_db', 'live');
      if (params.get('db') === 'test') sessionStorage.removeItem('pm_db');
      live = sessionStorage.getItem('pm_db') === 'live';
    } catch (e) { live = params.get('db') === 'live'; }
  }
  var cfg = live ? window.PM_FIREBASE_LIVE : window.PM_FIREBASE;
  window.PM_CONFIG = {
    live: live,
    rehearsal: live && LIVE_HOSTS.indexOf(host) < 0,
    testTools: !live,
    firebase: cfg || {},
    expectedProjectId: live ? 'whs-teamhcp-trg-26-app' : 'parmate-manager-test',
    build: 'manager-release-2026-12-24'
  };
  if (live && LIVE_HOSTS.indexOf(host) >= 0 && cfg) cfg.authDomain = host; // Google sign in through /__/auth on our own domain (netlify.toml)
  if (!cfg || !cfg.apiKey || cfg.projectId !== window.PM_CONFIG.expectedProjectId || (memberPage && live)) {
    throw new Error('Parmate Manager refuses to start: unknown database for this address.');
  }
})();
