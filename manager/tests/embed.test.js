/* Member screens in embedded mode (as in the player app), local demo data.
 * Run: serve manager/ on :8765, then  node manager/tests/embed.test.js */
const { chromium } = require('playwright');
const BASE = process.env.PM_URL || 'http://localhost:8765/';
function ok(c, m) { if (!c) throw new Error('FAIL: ' + m); console.log('  ✓ ' + m); }
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext();
  await ctx.route(/gstatic\.com|googleapis\.com/, r => r.abort());
  const errors = [];
  const A = await ctx.newPage(); A.on('pageerror', e => errors.push('A ' + e.message)); A.on('dialog', d => d.accept());
  await A.goto(BASE + '?local=1');
  await A.evaluate(() => { Object.keys(localStorage).filter(k => k.indexOf('pmdb:') === 0 || /^pm_/.test(k)).forEach(k => localStorage.removeItem(k)); sessionStorage.clear(); });
  await A.reload();
  for (let i = 0; i < 5 && !(await A.$('#demoGo')); i++) { await A.fill('#lname', 'Robbie B.'); await A.click('#lgo'); await A.waitForTimeout(300); }
  await A.click('#demoGo'); await A.waitForSelector('#newCode');
  const ids = await A.evaluate(() => ({ gid: PMAdminState.gid, eid: PMAdminState.events[0]._id }));
  await A.evaluate(ids => PMDB.update('groups/' + ids.gid + '/events/' + ids.eid, { status: 'poll', invitedAt: Date.now(), pollDates: ['2027-01-16', '2027-01-23'] }), ids);
  // the member: sign in on the test page once (local accounts), then open the embedded page from the invitation link
  const P = await ctx.newPage(); P.on('pageerror', e => errors.push('P ' + e.message)); await P.setViewportSize({ width: 390, height: 844 });
  await P.goto(BASE + 'play/?local=1');
  for (let i = 0; i < 5 && !(await P.evaluate(() => !!(window.PMPlayerState && PMPlayerState.user))); i++) { await P.fill('#ln', 'Robbie B.'); await P.click('#lgo'); await P.waitForTimeout(400); }
  await P.goto(BASE + 'play/embed-test.html?local=1&event=' + ids.gid + '.' + ids.eid);
  await P.waitForFunction(() => document.querySelector('[data-date]'), null, { timeout: 10000 });
  ok(true, 'invitation link lands on the date poll inside the app frame');
  ok(!(await P.$('.pa-head')) && !(await P.$('.pa-dock')) && !(await P.$('.testbar')), 'no own app header, dock or test bar inside the app');
  const hash0 = await P.evaluate(() => location.hash);
  await P.click('.pa-tabs a[href="#board"]'); await P.waitForTimeout(400);
  ok(await P.evaluate(() => PMPlayerState.route === 'board' && location.hash === '' && history.state && history.state.tm === 'board'), 'a tab link stays inside the module and goes into the app history (no address bar change)');
  await P.goBack(); await P.waitForTimeout(400);
  ok(await P.evaluate(() => PMPlayerState.route === 'group'), 'the back button goes back to the event');
  await P.click('.pa-tabs a[href="#season"]'); await P.waitForTimeout(300);
  await P.evaluate(() => { PMPlayerState.route = 't'; }); await P.evaluate(() => window.PMTournaments.open()); await P.waitForTimeout(300);
  ok(await P.$('#tmLeave'), 'the group list has BACK to leave Tournaments');
  await P.click('#tmLeave'); ok(await P.evaluate(() => window.__left === true), 'BACK on the group list hands back to the app');
  ok(hash0 === '', 'address bar never changed');
  // League in the app: the organizer opens a League with demo matches; the member plays it inside the app frame
  await A.click('.m-nav [data-choose]'); await A.waitForSelector('#chBg'); await A.click('[data-new="league"]'); await A.waitForSelector('#lgSave');
  await A.click('#lgSave'); await A.waitForSelector('#lgSeed'); await A.click('#lgSeed'); await A.waitForFunction(() => document.body.innerText.includes('Correction asked'));
  await P.goto(BASE + 'play/embed-test.html?local=1'); await P.waitForSelector('[data-open]'); await P.click('[data-open]');
  await P.waitForSelector('.pa-tabs a[href="#lg"]'); await P.click('.pa-tabs a[href="#lg"]');
  await P.waitForFunction(() => document.body.innerText.includes('Your place'));
  ok(await P.evaluate(() => PMPlayerState.route === 'lg' && location.hash === ''), 'League tab opens inside the app frame');
  await P.click('a[href="#lg/mine"]'); await P.waitForSelector('a.lg-row[href*="demo-me-challenge"]'); await P.click('a.lg-row[href*="demo-me-challenge"]');
  await P.waitForSelector('#lgAccept'); await P.click('[data-pick="1"]'); await P.waitForFunction(() => document.querySelector('#lgAccept').textContent.indexOf('Accept') === 0);
  await P.click('#lgAccept'); await P.waitForSelector('#lgStartGo'); await P.click('#lgStartGo'); await P.waitForSelector('#lgTeeOff');
  ok(true, 'member answers a challenge and starts the match inside the app');
  await P.goBack(); await P.waitForTimeout(400);
  ok(await P.evaluate(() => PMPlayerState.route.indexOf('lg') === 0), 'back button stays in the League');
  ok(!errors.length, 'no page errors ' + errors.join(' | '));
  console.log('All embedded checks passed'); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
