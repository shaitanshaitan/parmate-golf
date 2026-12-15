/* Parmate Scramble Manager · configuration
 * Points ONLY at the separate test project "parmate-manager-test".
 * The live player app project (whs-teamhcp-trg-26-app) is never used here.
 * The web config itself sits inline in index.html and play/index.html (window.PM_FIREBASE).
 */
window.PM_CONFIG = {
  firebase: window.PM_FIREBASE || {},
  expectedProjectId: 'parmate-manager-test',
  liveProjectId: 'whs-teamhcp-trg-26-app',
  build: 'manager-prototype-2026-12-13'
};
if (!window.PM_CONFIG.firebase.apiKey || window.PM_CONFIG.firebase.projectId !== window.PM_CONFIG.expectedProjectId ||
    window.PM_CONFIG.firebase.projectId === window.PM_CONFIG.liveProjectId) {
  throw new Error('Parmate Manager refuses to start: it may only use the test project.');
}
