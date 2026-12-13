/* Parmate Scramble Manager · configuration
 * Points ONLY at the separate test project "parmate-manager-test".
 * The live player app project (whs-teamhcp-trg-26-app) is never used here.
 */
window.PM_CONFIG = {
  firebase: {
    apiKey: 'AIzaSyA9XlMLfRTmOrn0pq2T50eqEXSLA8pOdxQ',
    authDomain: 'parmate-manager-test.firebaseapp.com',
    projectId: 'parmate-manager-test',
    storageBucket: 'parmate-manager-test.firebasestorage.app',
    messagingSenderId: '272108623366',
    appId: '1:272108623366:web:91eb6937c661236dfb9587'
  },
  expectedProjectId: 'parmate-manager-test',
  liveProjectId: 'whs-teamhcp-trg-26-app',
  build: 'manager-prototype-2026-12-13'
};
if (window.PM_CONFIG.firebase.projectId !== window.PM_CONFIG.expectedProjectId ||
    window.PM_CONFIG.firebase.projectId === window.PM_CONFIG.liveProjectId) {
  throw new Error('Parmate Manager refuses to start: it may only use the test project.');
}
