/* Helper role (decision 23 Dec 2026): on the day only. Local demo mode.
 * Run: serve manager/ on :8765, then  node manager/tests/helper.test.js */
const { chromium } = require('playwright');
const BASE = process.env.PM_URL || 'http://localhost:8765/';
function ok(c, m) { if (!c) throw new Error('FAIL: ' + m); console.log('  ✓ ' + m); }
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext();
  await ctx.route(/gstatic\.com|googleapis\.com/, r => r.abort());
  const A = await ctx.newPage(); const errors = []; A.on('pageerror', e => errors.push(e.message)); A.on('dialog', d => d.accept());
  await A.goto(BASE + '?local=1');
  await A.evaluate(() => { Object.keys(localStorage).filter(k => k.indexOf('pmdb:') === 0 || /^pm_/.test(k)).forEach(k => localStorage.removeItem(k)); sessionStorage.clear(); });
  await A.reload();
  for (let i = 0; i < 5 && !(await A.$('#demoGo')); i++) { await A.fill('#lname', 'Hanna H.'); await A.click('#lgo'); await A.waitForTimeout(300); }
  await A.click('#demoGo'); await A.waitForSelector('#newCode');
  ok(await A.$('.m-nav a[href="#event"]'), 'organizer sees Event: dates and setup');
  // Make this account a helper (local mode has no rules; the rules are checked separately)
  await A.evaluate(() => { const S = window.PMAdminState, a = Object.assign({}, S.group.admins); a[S.user.uid] = 'helper'; return window.PMDB.update('groups/' + S.gid, { admins: a }); });
  await A.waitForFunction(() => !document.querySelector('.m-nav a[href="#event"]'));
  ok(true, 'helper has no Event: dates and setup in the menu');
  ok((await A.innerText('body')).includes('You are a helper in this group'), 'helper sees what a helper can do');
  await A.goto(BASE + '?local=1#event'); await A.waitForFunction(() => location.hash === '#live');
  ok(true, 'helper opening event setup lands on Live round');
  await A.goto(BASE + '?local=1#flights'); await A.waitForTimeout(500);
  ok(!(await A.$('#fDraw')) && !(await A.$('#fPub')), 'helper cannot draw or publish flights');
  await A.goto(BASE + '?local=1#players'); await A.waitForTimeout(500);
  ok(!(await A.$('#lock')) && !(await A.$('[data-chk]')), 'helper cannot check or lock handicaps');
  ok(await A.$('.m-nav a[href="#players"]') && await A.$('.m-nav a[href="#live"]'), 'helper keeps Players, Flights and Live round');
  ok(!errors.length, 'no page errors ' + errors.join(' | '));
  console.log('All helper checks passed'); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
