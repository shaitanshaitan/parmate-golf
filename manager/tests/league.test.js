/* League (match play) click-through in local demo mode (?local=1).
 * Run: serve manager/ on :8765, then  node manager/tests/league.test.js [shotsDir] */
const { chromium } = require('playwright');
const BASE = process.env.PM_URL || 'http://localhost:8765/';
const SHOTS = process.argv[2] || null;
let step = 0;
function ok(c, m) { if (!c) throw new Error('FAIL: ' + m); console.log('  ✓ ' + m); }
const text = p => p.evaluate(() => document.body.innerText);
const until = (p, t) => p.waitForFunction(x => document.body.innerText.includes(x), t, { timeout: 8000 });

(async () => {
  const browser = await chromium.launch(), ctx = await browser.newContext();
  await ctx.route(/gstatic\.com|googleapis\.com/, r => r.abort());
  const errors = [];
  const open = async (url, vp) => { const p = await ctx.newPage(); await p.setViewportSize(vp); p.on('pageerror', e => errors.push(e.message)); p.on('dialog', d => d.accept()); await p.goto(BASE + url); return p; };
  const shot = async (p, n) => { if (SHOTS) { await p.waitForTimeout(300); await p.screenshot({ path: `${SHOTS}/lg-${String(++step).padStart(2, '0')}-${n}.png`, fullPage: true }); } };

  console.log('Manager: demo group, open the League, demo matches');
  const A = await open('?local=1', { width: 1280, height: 900 });
  await A.evaluate(() => { Object.keys(localStorage).forEach(k => localStorage.removeItem(k)); sessionStorage.clear(); }); await A.reload();
  await A.fill('#lname', 'Robbie B.'); await A.click('#lgo'); await A.waitForSelector('#demoGo'); await A.click('#demoGo'); await A.waitForSelector('#newCode');
  await A.click('.m-nav [data-choose]'); await A.waitForSelector('#chBg'); ok(true, 'Events opens the chooser');
  ok((await text(A)).includes('Monthly event') && (await text(A)).includes('Match play League') && (await text(A)).includes('Match play knockout'), 'chooser: monthly event or Match play League (knockout coming later)');
  await shot(A, 'chooser');
  await A.click('[data-new="league"]'); await A.waitForSelector('#lgSave');
  ok(await A.$eval('#lgCap', i => i.value) === '36', 'handicap cap comes from the group (36)');
  await shot(A, 'setup');
  await A.click('#lgSave'); await A.waitForSelector('#lgSeed'); ok(true, 'League opened');
  await A.click('#lgSeed'); await until(A, 'Correction asked'); ok(true, 'demo matches, a live match and a correction request');
  await shot(A, 'overview');

  console.log('Member: table, answer a challenge, play, confirm');
  const P = await open('play/?local=1', { width: 390, height: 844 });
  await P.fill('#ln', 'Robbie B.'); await P.click('#lgo'); await P.waitForTimeout(500);
  await P.goto(BASE + 'play/?local=1#t'); await P.waitForSelector('[data-open]'); await P.click('[data-open]');
  await P.waitForSelector('a[href="#lg"]'); ok(true, 'League tab in the group');
  await P.click('a[href="#lg"]'); await until(P, 'Your place'); await until(P, 'Top 4 play the play-offs');
  ok((await text(P)).includes('Live now'), 'live match listed');
  await shot(P, 'table');
  await P.click('a[href="#lg/mine"]'); await P.waitForSelector('a.lg-row[href*="demo-me-challenge"]');
  ok((await text(P)).toLowerCase().includes('needs your answer'), 'the challenge waits for an answer');
  await P.click('a.lg-row[href*="demo-me-challenge"]'); await P.waitForSelector('#lgAccept'); await shot(P, 'answer');
  await P.click('[data-pick="1"]'); await P.waitForFunction(() => document.querySelector('#lgAccept').textContent.indexOf('Accept') === 0);
  await P.click('#lgAccept'); await P.waitForSelector('#lgStartGo'); ok(true, 'second date accepted: match planned');
  await P.click('#lgStartGo'); await P.waitForSelector('#lgTeeOff'); await until(P, 'receives'); await shot(P, 'strokes');
  await P.click('#lgTeeOff'); await P.waitForSelector('[data-pad="a"]'); ok(true, 'tee off: live scorecard');
  await P.click('[data-pad="a"]'); await P.click('[data-key="4"]'); await P.waitForTimeout(200);
  ok(await P.$('#lgPadBg') && (await P.textContent('#lgPadBg h2')).includes('Robbie'), 'after a score the numpad moves to the other player');
  await P.click('[data-key="5"]'); await P.waitForTimeout(300);
  ok((await P.textContent('.lg-nav b')).includes('Hole 2'), 'both scores in: next hole');
  await P.click('[data-conc="b"]'); await until(P, 'wins the hole'); ok(true, 'each player has their own Concede');
  await shot(P, 'live');
  await P.click('#lgTestFinish'); await P.waitForSelector('#lgConfirm'); await until(P, 'one of you confirms'); await shot(P, 'confirm');
  await P.click('#lgConfirm'); await until(P, 'Match finished'); ok(true, 'one player confirms: the result counts');
  await shot(P, 'done');
  await P.click('#lgCorrGo'); await P.fill('#lgCorr', 'Hole 3 was halved'); await P.click('#lgCorrSend'); await until(P, 'You asked the organizer');

  console.log('Member: challenge, follow');
  await P.goto(BASE + 'play/?local=1#lg/challenge'); await P.waitForSelector('#lgSend');
  await P.click('.lg-opp:not([disabled]) >> nth=2'); await P.fill('#lgD0', '2027-04-17'); await P.fill('#lgT0', '09:30');
  await P.click('#lgSend'); await P.waitForSelector('.lg-tabs a.on[href="#lg/mine"]');
  ok((await text(P)).toLowerCase().includes('waiting for an answer'), 'challenge sent with one date');
  await P.goto(BASE + 'play/?local=1#lg/follow'); await P.waitForSelector('a.lg-live'); await P.click('a.lg-live'); await P.waitForSelector('[data-follow]');
  await P.click('[data-follow]'); await until(P, '1 following'); ok(true, 'follow a live match'); await shot(P, 'watch');

  console.log('Manager: correct a score, play-offs');
  await A.bringToFront(); await A.goto(BASE + '?local=1#league'); await until(A, 'asks for a correction');
  await A.click('a.btn[href*="#league/m/demo-me-challenge"], a.btn[href*="#league/m/"]'); await A.waitForSelector('[data-fix]');
  await A.selectOption('[data-fix] >> nth=1', '9'); await until(A, 'Score corrected'); await A.click('#lgCorrDone'); await until(A, 'Correction handled');
  ok(true, 'organizer corrects a score and marks the request handled');
  await A.goto(BASE + '?local=1#league/playoffs'); await A.waitForSelector('#lgStartPo'); await A.click('#lgStartPo'); await A.waitForSelector('#lgDlS');
  await A.fill('#lgDlS', '2027-11-15'); await A.fill('#lgDlF', '2027-11-30'); await A.click('#lgDlSave'); await until(A, 'Dates saved');
  ok((await text(A)).includes('Semi final 1'), 'play-offs started from the table');
  if (await A.$('#lgPlayKo')) { await A.click('#lgPlayKo'); await until(A, 'Played'); }
  await shot(A, 'playoffs');
  const ko = async () => A.evaluate(() => { const S = window.PMAdminLeague.state; return window.PMLeague.demo.playKnockout(S.gid, S.lg, S.matches, S.course, true); });
  await ko(); await until(A, 'Final'); await A.waitForTimeout(400); await ko(); await A.waitForTimeout(600);
  await A.goto(BASE + '?local=1#past'); await until(A, 'match play League'); ok((await text(A)).includes('won the final'), 'finished League in Past events with its champion');
  await shot(A, 'past');
  await P.goto(BASE + 'play/?local=1#past'); await until(P, 'Champion'); ok(true, 'members see the League in Past events');
  await P.click('[data-pastlg]'); await until(P, 'League champion'); await shot(P, 'past-league');
  await P.goto(BASE + 'play/?local=1#lg/playoffs'); await until(P, 'How the play-offs work'); await shot(P, 'playoffs');
  ok((await text(P)).toLowerCase().includes('semi finals · play by mon 15 nov'), 'members see the semi finals and the play by date');
  const wide = await P.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  ok(!wide, 'no horizontal page scroll on phone');
  ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log('\nAll League checks passed');
})().catch(e => { console.error(e); process.exit(1); });
