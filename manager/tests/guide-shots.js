/* Walks the admin test guide (manager/guide/) step by step in demo mode and takes its screenshots.
 * Run: serve manager/ on :8765, then  node manager/tests/guide-shots.js <folder>   (PNG; convert to WebP for the guide) */
const { chromium } = require('playwright');
const BASE = process.env.PM_URL || 'http://localhost:8765/', OUT = process.argv[2];
(async () => {
  const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2, locale: 'en-GB' });
  await ctx.route(/gstatic\.com|googleapis\.com/, r => r.abort());
  const errs = [];
  const shot = async (p, n, sel) => { await p.waitForTimeout(250); await p.evaluate(() => { document.querySelectorAll('.toast').forEach(t => t.remove()); document.querySelectorAll('.testbar').forEach(t => { t.textContent = 'Prototype · test data only'; });
      const w = document.createTreeWalker(document.body, 4); while (w.nextNode()) if (w.currentNode.nodeValue.includes('localhost')) w.currentNode.nodeValue = w.currentNode.nodeValue.replace('http://localhost:8765/play/?local=1', 'https://deploy-preview-18--parmate.netlify.app/manager/play/'); if (document.activeElement) document.activeElement.blur(); });
    if (sel) await p.locator(sel).first().evaluate(e => window.scrollTo(0, e.getBoundingClientRect().top + scrollY - (document.querySelector('.pa-top') ? 140 : 20))); else await p.evaluate(() => window.scrollTo(0, 0));
    await p.waitForTimeout(120); await p.screenshot({ path: `${OUT}/${n}.png` }); console.log('shot', n); };
  // sign-in screens as in the real test (email and password)
  const c2 = await b.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
  await c2.route(/gstatic\.com|googleapis\.com/, r => r.abort());
  await c2.addInitScript(() => { const auth = { onAuthStateChanged: f => setTimeout(() => f(null), 0), currentUser: null }; window.firebase = { apps: [], initializeApp: c => ({ options: c }), firestore: () => ({}), auth: () => auth }; });
  const s1 = await c2.newPage(); await s1.goto(BASE); await s1.waitForSelector('#eGo'); await shot(s1, 'a-signin');
  const s2 = await c2.newPage(); await s2.setViewportSize({ width: 390, height: 780 }); await s2.goto(BASE + 'play/'); await s2.waitForSelector('#eGo'); await shot(s2, 'm-signin');

  const A = await ctx.newPage(); A.on('pageerror', e => errs.push(e.message)); A.on('dialog', d => d.accept());
  await A.goto(BASE + '?local=1'); await A.fill('#lname', 'Jan de Vries'); await A.click('#lgo'); await A.waitForSelector('#demoGo'); await shot(A, 'a-create', '.note');
  await A.click('#demoGo'); await A.waitForSelector('#newCode'); await A.waitForFunction(() => document.body.innerText.includes('Draft · step 1')); await shot(A, 'a-home');
  const code = (await A.textContent('.m-head .card div div:nth-child(2)')).trim();
  const P = await ctx.newPage(); P.on('pageerror', e => errs.push(e.message)); await P.setViewportSize({ width: 390, height: 780 });
  await P.goto(BASE + 'play/?local=1'); await P.fill('#ln', 'Mila Bakker'); await P.click('#lgo'); await P.waitForSelector('.pa-cover'); await shot(P, 'm-home');
  await P.click('#menuGo'); await P.waitForSelector('#menuT'); await shot(P, 'm-menu'); await P.click('#menuT');
  await P.waitForSelector('#jc'); await P.fill('#jc', code); await P.fill('#jh', '22.3'); await P.selectOption('#jg', 'F'); await shot(P, 'm-join');
  await P.click('#jgo'); await P.waitForFunction(() => document.body.innerText.includes('Request sent'));
  await A.waitForSelector('[data-approve]'); await shot(A, 'a-approve'); await A.click('[data-approve]');
  await P.waitForFunction(() => document.body.innerText.includes('No event planned yet')); await shot(P, 'm-approved');
  await A.click('.m-nav [data-choose]'); await A.waitForSelector('#chBg'); await A.click((await A.$('[data-cont^="e:"]')) ? '[data-cont^="e:"]' : '[data-new="event"]'); await A.waitForSelector('#evNext'); await shot(A, 'a-setup');
  await A.click('#evNext'); await A.waitForSelector('.cal');
  const m0 = await A.evaluate(() => PMAdminState.calMonth); await A.click('[data-cal="1"]'); await A.waitForFunction(m => PMAdminState.calMonth !== m && document.querySelector('.cal button[data-day^="' + PMAdminState.calMonth + '"]'), m0);
  const sat = await A.$$eval('.cal button[data-day]', x => x.map(y => y.dataset.day).filter(d => [0, 6].includes(new Date(d + 'T12:00').getDay())));
  for (const d of sat.slice(0, 3)) { await A.click(`[data-day="${d}"]`); await A.waitForSelector(`[data-undate="${d}"]`); }
  await A.fill('#evAnswer', 'Friday, 20:00'); await A.press('#evAnswer', 'Tab'); await shot(A, 'a-dates');
  await A.click('#evSend'); await A.waitForFunction(() => document.body.innerText.includes('Send invitation again'));
  await P.waitForSelector('[data-date]'); await P.click('[data-date] >> nth=0'); await P.waitForFunction(() => document.body.innerText.includes('✓ I can')); await P.click('[data-date] >> nth=2'); await P.waitForFunction(() => document.querySelectorAll('.datebtn.on').length === 2); await shot(P, 'm-poll'); await P.click('#pollSend'); await P.waitForFunction(() => document.body.innerText.includes('Your answer is sent')); await shot(P, 'm-sent');
  await A.click('#demoPoll'); await A.waitForFunction(() => /1\d of 14 answered/.test(document.body.innerText)); await A.click('[data-pick]'); await A.waitForSelector('a[href="#event/open"].btn'); await shot(A, 'a-pick', 'section:has(#demoPoll)');
  await A.click('a[href="#event/open"].btn'); await A.waitForSelector('#evOpen'); await A.fill('#evClose', 'Thursday, 20:00'); await shot(A, 'a-open'); await A.click('#evOpen'); await A.waitForSelector('#lock');
  await P.waitForSelector('#in'); await shot(P, 'm-register'); await P.click('#in');
  await A.click('#demoAns'); await A.waitForFunction(() => document.querySelectorAll('[data-hcp]').length >= 11);
  const me = await A.evaluate(() => PMAdminState.members.find(m => m.name === 'Jan de Vries')._id); await A.click(`[data-add="${me}"]`); await A.waitForFunction(() => document.querySelectorAll('[data-hcp]').length >= 12);
  await A.fill('#gN', 'Guest Tom'); await A.fill('#gH', '18'); await A.click('#gGo'); await A.waitForFunction(() => document.querySelectorAll('[data-hcp]').length === 13); await shot(A, 'a-players');
  await A.click('#lock'); await A.click('a[href="#flights"]'); await A.waitForSelector('#fDraw');
  await A.selectOption('#rqWho', { label: 'Anna S.' }); await A.selectOption('#rqWhat', 'last'); await A.click('#rqGo'); await A.waitForFunction(() => document.body.innerText.includes('Anna S. asked'));
  await A.click('#fDraw'); await A.waitForFunction(() => document.body.innerText.includes('Request met:'));
  const fl = await A.evaluate(() => { const E = PMAdminState.entries; return { jan: E.find(e => e.name === 'Jan de Vries').flightId, mila: E.find(e => e.name === 'Mila Bakker').flightId }; });
  if (fl.jan !== fl.mila) { await A.locator('li.dragitem', { hasText: 'Jan de Vries' }).locator('[data-moveopen]').click(); await A.waitForSelector('.movemenu'); await shot(A, 'a-flights', 'section.note'); await A.click(`.movemenu [data-moveto="${fl.mila}"]`); await A.waitForFunction(f => PMAdminState.entries.find(e => e.name === 'Jan de Vries').flightId === f, fl.mila); } else await shot(A, 'a-flights', 'section.note');
  await A.click('#fPub'); await A.waitForSelector('#sim3');
  await P.waitForSelector('#claim'); await shot(P, 'm-flight'); await P.click('#claim'); await P.waitForSelector('.keypad'); await shot(P, 'm-keypad');
  await A.click('#sim3'); await A.waitForTimeout(400);
  let n = 0, pin = false, mid = false;
  while (n++ < 120) {
    const k = await P.evaluate(() => document.querySelector('.keypad') ? 's' : document.querySelector('#pinWho') ? 'p' : '');
    if (!k) break;
    if (k === 'p') { if (!pin) { pin = true; await P.selectOption('#pinWho', { label: 'Mila Bakker' }); await P.fill('#pinM', '2.4'); await shot(P, 'm-pin'); await P.click('#pinGo'); } else await P.click('#pinSkip'); await P.waitForTimeout(60); continue; }
    const t = await P.$eval('.sheet', s => s.innerText), hole = +/Hole (\d+)/.exec(t)[1], par = +/par (\d+)/.exec(t)[1];
    if (hole === 4 && !mid) { mid = true; await A.waitForTimeout(400); await shot(A, 'a-live'); await P.click('#kClose'); await P.waitForTimeout(150); await P.click('[data-view="points"]'); await shot(P, 'm-card'); await P.goto(BASE + 'play/?local=1#board'); await P.waitForSelector('.lb-row'); await shot(P, 'm-board'); await P.goto(BASE + 'play/?local=1#card'); await P.waitForSelector('[data-cell$=":4"]'); await P.click('[data-cell$=":4"]'); await P.waitForSelector('.keypad'); continue; }
    const i = n % 4; await P.click(`.keypad button[data-k="${par + (/Mila/.test(t) && hole === 5 ? -1 : [1, 0, 2, 1][i])}"]`); await P.waitForTimeout(80);
  }
  await P.click('#finish'); await P.waitForSelector('#finYes'); await shot(P, 'm-finish'); await P.click('#finYes'); await P.waitForFunction(() => document.body.innerText.includes('Flight finished'));
  await A.click('#simAll'); await A.waitForFunction(() => PMAdminState.ev.status === 'done'); await A.click('a[href="#results"]'); await A.waitForSelector('#share'); await shot(A, 'a-results');
  await P.goto(BASE + 'play/?local=1#group'); await P.waitForSelector('.podium'); await shot(P, 'm-results'); await P.click('a[href="#past"]'); await P.waitForSelector('[data-past]'); await shot(P, 'm-past'); await P.goto(BASE + 'play/?local=1#board'); await P.waitForSelector('[data-bf="gross"]'); await P.click('a.lb-row:has-text("Mila")'); await P.waitForSelector('table.rc'); await shot(P, 'm-round');
  await A.click('a[href="#scores"]'); await A.waitForSelector('.fixt'); const mila = await A.evaluate(() => PMAdminState.entries.find(e => e.name === 'Mila Bakker')._id);
  await A.click(`[data-fix="${mila}:3"]`); await A.waitForSelector('#fixYes'); const now = await A.evaluate(id => PMAdminState.scores.find(s => s._id === id).h['3'], mila); await A.click(`[data-fv="${now - 1}"]`); await A.waitForSelector('#fixYes:not([disabled])'); await shot(A, 'a-correct'); await A.click('#fixYes'); await A.waitForSelector('.fixed');
  await A.click('a[href="#season"]'); await A.waitForSelector('.podium-row'); await shot(A, 'a-season');
  await A.click('a[href="#past"]'); await A.waitForSelector('[data-results]'); await shot(A, 'a-past');
  await P.goto(BASE + 'play/?local=1#season'); await P.waitForSelector('a[href="#profile"]'); await shot(P, 'm-season'); await P.click('a[href="#profile"]'); await P.waitForSelector('.bars'); await shot(P, 'm-profile');
  await A.click('a[href="#settings"]'); await A.waitForSelector('#gpName'); await shot(A, 'a-settings');
  console.log(errs.length ? 'ERRORS ' + errs.join('|') : 'no page errors'); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
