/* Current events on Group home: delete a draft, and an active event with the warning. Local demo mode.
 * Run: serve manager/ on :8765, then  node manager/tests/delete.test.js */
const { chromium } = require('playwright');
const BASE = process.env.PM_URL || 'http://localhost:8765/';
function ok(c, m) { if (!c) throw new Error('FAIL: ' + m); console.log('  ✓ ' + m); }
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext(); await ctx.route(/gstatic\.com|googleapis\.com/, r => r.abort());
  const A = await ctx.newPage(); const errors = []; A.on('pageerror', e => errors.push(e.message)); A.on('dialog', d => d.accept());
  await A.goto(BASE + '?local=1');
  await A.evaluate(() => { Object.keys(localStorage).filter(k => k.indexOf('pmdb:') === 0 || /^pm_/.test(k)).forEach(k => localStorage.removeItem(k)); sessionStorage.clear(); });
  await A.reload();
  for (let i = 0; i < 5 && !(await A.$('#demoGo')); i++) { await A.fill('#lname', 'Robbie B.'); await A.click('#lgo'); await A.waitForTimeout(300); }
  await A.click('#demoGo'); await A.waitForSelector('#newCode');
  const g = await A.evaluate(() => PMAdminState.gid);
  // a second event that is live, with an entry and a score
  await A.evaluate(gid => Promise.all([
    PMDB.set('groups/' + gid + '/events/evlive', { name: 'Live test round', status: 'live', createdAt: Date.now(), courseId: 'golf-amsteldijk', holes: 9, format: 'stableford' }),
    PMDB.set('groups/' + gid + '/events/evlive/entries/x1', { name: 'X', answer: 'in' }), PMDB.set('groups/' + gid + '/events/evlive/scores/x1', { h: { 1: 4 } })]), g);
  await A.waitForSelector('[data-delev="e:evlive"]');
  ok((await A.innerText('body')).includes('Current events'), 'Group home lists the current events');
  await A.click('[data-openev="evlive"]'); await A.waitForFunction(() => location.hash === '#live' && PMAdminState.ev && PMAdminState.ev._id === 'evlive');
  ok(true, 'Open on a live event goes to Live round with that event');
  const dr = await A.evaluate(() => PMAdminState.events.find(e => e.status === 'draft')._id);
  await A.goto(BASE + '?local=1#home'); await A.waitForSelector('[data-openev="' + dr + '"]'); await A.click('[data-openev="' + dr + '"]');
  await A.waitForFunction(id => /^#event/.test(location.hash) && PMAdminState.ev && PMAdminState.ev._id === id, dr);
  ok(true, 'Open on a draft goes to Event: dates and setup with that event');
  await A.goto(BASE + '?local=1#home'); await A.waitForSelector('[data-delev="e:evlive"]');
  const draft = await A.evaluate(() => PMAdminState.events.find(e => e.status === 'draft')._id);
  await A.click('[data-delev="e:' + draft + '"]'); await A.waitForSelector('#delYes');
  ok(!(await A.innerText('#delT')).includes('active'), 'a draft gets the plain check');
  await A.click('#delNo'); await A.waitForTimeout(200); ok(!(await A.$('#delYes')), 'Keep event closes the check');
  await A.click('[data-delev="e:evlive"]'); await A.waitForSelector('#delYes');
  ok((await A.innerText('#delT')) === 'You are about to delete an active event' && (await A.innerText('[role=alertdialog]')).includes('Are you sure you want to delete Live test round?'), 'an active event gets the warning');
  await A.click('#delYes'); await A.waitForFunction(() => !document.querySelector('[data-delev="e:evlive"]'));
  ok(await A.evaluate(gid => !Object.keys(localStorage).some(k => k.indexOf('pmdb:groups/' + gid + '/events/evlive') === 0), g), 'the event and everything in it is deleted');
  await A.click('[data-delev="e:' + draft + '"]'); await A.waitForSelector('#delYes'); await A.click('#delYes');
  await A.waitForFunction(() => !document.querySelector('[data-delev]')); ok(true, 'the draft is deleted too');
  ok(!errors.length, 'no page errors ' + errors.join(' | '));
  console.log('All delete checks passed'); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
