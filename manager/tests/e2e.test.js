/* End-to-end click-through in local demo mode (?local=1).
 * Run: serve manager/ on :8765, then  node manager/tests/e2e.test.js [shotsDir]
 * Needs playwright on NODE_PATH. */
const { chromium } = require('playwright');
const BASE = process.env.PM_URL || 'http://localhost:8765/';
const SHOTS = process.argv[2] || null;
const PAGES = [];
let step = 0;
function ok(c, m) { if (!c) throw new Error('FAIL: ' + m); console.log('  ✓ ' + m); }
async function shot(p, n) { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${String(++step).padStart(2, '0')}-${n}.png`, fullPage: true }); }

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext();
  await ctx.route(/gstatic\.com|googleapis\.com/, r => r.abort());
  const errors = [];
  const open = async (url, vp) => { const p = await ctx.newPage(); if (vp) await p.setViewportSize(vp); PAGES.push(p); p.on('pageerror', e => errors.push(e.message)); await p.goto(BASE + url); return p; };
  const LAP = { width: 1280, height: 860 }, PHONE = { width: 390, height: 844 };

  console.log('Admin: sign in and load demo group');
  const A = await open('?local=1', LAP);
  await A.evaluate(() => { Object.keys(localStorage).filter(k => k.indexOf('pmdb:') === 0 || k === 'pm_local_db').forEach(k => localStorage.removeItem(k)); localStorage.removeItem('pm_gid'); localStorage.removeItem('pm_pending_scores'); localStorage.removeItem('pm_play_gid'); });
  await A.reload();
  await shot(A, 'admin-signin');
  await A.fill('#lname', 'Robbie B.'); await A.click('#lgo');
  await A.waitForSelector('#demoGo'); await shot(A, 'admin-create');
  await A.click('#demoGo');
  await A.waitForSelector('#newCode');
  const code = (await A.textContent('.m-head .card div div:nth-child(2)')).trim();
  ok(/^[A-Z2-9]{5}$/.test(code), 'group code ' + code);
  await A.waitForFunction(() => document.body.innerText.includes('Date poll open'));
  await shot(A, 'admin-home');

  console.log('Admin: pick date, open registration');
  await A.click('a[href="#event"]'); await A.waitForSelector('[data-pick]');
  await shot(A, 'admin-event-poll');
  await A.click('[data-pick]');
  await A.waitForFunction(() => document.body.innerText.includes('chosen'));
  await A.fill('#evClose', 'the day before, 20:00');
  await A.click('#evOpen'); await A.waitForSelector('#lock');
  ok(true, 'registration opened');

  console.log('Player Robbie (organizer as player): register');
  const P1 = await open('play/?local=1', PHONE);
  await P1.fill('#ln', 'Robbie B.'); await P1.click('#lgo');
  await P1.waitForSelector('[data-open]'); await shot(P1, 'player-tournaments');
  ok(await P1.$('#jc') !== null, 'player link lands on Tournaments (groups + join)');
  await P1.click('[data-open]');
  await P1.waitForSelector('#in'); await shot(P1, 'player-register');
  await P1.click('#in'); await P1.waitForFunction(() => document.body.innerText.toLowerCase().includes('✓ i\'m in'));
  ok(true, 'Robbie is in');

  console.log('Player Sanne: join with code, admin approves');
  const P2 = await open('play/?local=1', PHONE);
  await P2.fill('#ln', 'Sanne P.'); await P2.click('#lgo');
  await P2.waitForSelector('#jc');
  await P2.fill('#jc', 'ZZZZZ'); await P2.fill('#jh', '22,3'); await P2.selectOption('#jg', 'F'); await P2.click('#jgo');
  await P2.waitForFunction(() => document.body.innerText.includes('Code not found'));
  ok(true, 'wrong code rejected');
  await P2.fill('#jc', code.toLowerCase()); await P2.click('#jgo');
  await P2.waitForFunction(() => document.body.innerText.includes('Request sent')); await shot(P2, 'player-pending');
  await A.click('a[href="#home"]'); await A.waitForSelector('[data-approve]'); await shot(A, 'admin-join-request');
  await A.click('[data-approve]');
  await P2.waitForSelector('#in', { timeout: 8000 });
  ok(true, 'Sanne approved and sees registration');
  await P2.click('#in');

  console.log('Admin: demo answers, players, guest, flights');
  await A.click('a[href="#players"]'); await A.waitForSelector('#demoAns'); await A.click('#demoAns');
  await A.waitForFunction(() => document.querySelectorAll('[data-hcp]').length >= 15);
  await A.fill('#gN', 'Guest Tom'); await A.fill('#gH', '18'); await A.click('#gGo');
  await A.waitForFunction(() => document.body.innerText.includes('GUEST'));
  const ins = await A.$$eval('[data-hcp]', l => l.length);
  ok(ins === 16, 'players in: ' + ins + ' (13 demo + Robbie + Sanne + guest)');
  const sanneTee = await A.$eval('[data-tee]', () => { const r = [...document.querySelectorAll('tr')].find(t => t.innerText.includes('Sanne')); return r.querySelector('[data-tee]').value + '|' + r.cells[5].innerText; });
  ok(sanneTee === 'Forward|12', 'Sanne on red (Forward), playing HCP 12 on 9 holes (got ' + sanneTee + ')');
  await shot(A, 'admin-players');
  await A.click('#lock');
  await A.click('a[href="#flights"]'); await A.waitForSelector('#fDraw'); await A.click('#fDraw');
  await A.waitForSelector('.flight'); await shot(A, 'admin-flights');
  const flights = await A.$$eval('.flight', l => l.map(f => f.querySelectorAll('li').length));
  ok(flights.join() === '4,4,4,4', 'flights ' + flights.join());
  const sizes = () => A.$$eval('.flight', l => l.map(f => f.querySelectorAll('li.dragitem').length).join());
  // drag the first name of flight 1 onto flight 2 with the mouse
  const src = await A.$('.flight:nth-child(1) li.dragitem'), dst = await A.$('.flight:nth-child(2) ul');
  const sb = await src.boundingBox(), db = await dst.boundingBox();
  const draggedName = await src.$eval('span[style*="flex:1"]', n => n.textContent);
  await A.mouse.move(sb.x + 40, sb.y + sb.height / 2); await A.mouse.down();
  await A.mouse.move(sb.x + 80, sb.y + 30, { steps: 4 }); await A.mouse.move(db.x + 60, db.y + db.height / 2, { steps: 10 });
  ok(await A.$('.flight.drop') !== null, 'target flight lights up while dragging');
  await shot(A, 'admin-flights-dragging');
  await A.mouse.up();
  await A.waitForFunction(() => [...document.querySelectorAll('.flight')].map(f => f.querySelectorAll('li.dragitem').length).join() === '3,5,4,4');
  ok((await A.$eval('.flight:nth-child(2)', f => f.innerText)).includes(draggedName), 'drag and drop moved ' + draggedName + ' to flight 2 (' + await sizes() + ')');
  // a full flight (5) refuses a sixth player via Move
  await A.locator('.flight:nth-child(3) [data-moveopen]').first().click(); await A.waitForSelector('.movemenu');
  ok(await A.$eval('.movemenu [data-moveto="f2"]', b => b.disabled), 'full flight cannot be chosen in Move');
  await A.locator('.flight:nth-child(3) [data-moveopen]').first().click();
  await A.waitForFunction(() => !document.querySelector('.movemenu'));
  // move the dragged player back with the Move button (phone and keyboard backup)
  await A.locator(`.flight:nth-child(2) li.dragitem:has-text("${draggedName}") [data-moveopen]`).click();
  await A.waitForSelector('.movemenu'); await shot(A, 'admin-flights-move-menu');
  await A.click('.movemenu [data-moveto="f1"]');
  await A.waitForFunction(() => [...document.querySelectorAll('.flight')].map(f => f.querySelectorAll('li.dragitem').length).join() === '4,4,4,4');
  ok(true, 'Move button moved ' + draggedName + ' back to flight 1');
  await A.click('#fPub'); await A.waitForSelector('#simAll');
  ok(true, 'flights published, round live');

  console.log('Players: keep score');
  async function playFlight(P, name) {
    await P.waitForSelector('#claim'); await shot(P, name + '-flight');
    await P.click('#claim'); await P.waitForSelector('[data-cell]');
    const nPlayers = await P.$$eval('thead th', l => l.length - 2);
    for (let h = 1; h <= 9; h++) {
      for (let i = 0; i < nPlayers; i++) {
        await P.waitForSelector('.keypad');
        const par = [3, 4, 5, 3, 5, 4, 3, 4, 3][h - 1];
        const v = (h === 2 && i === 0) ? par - 1 : par + ((h + i) % 3 === 0 ? 1 : 0);
        await P.click(`.keypad button[data-k="${v}"]`);
      }
      if (h === 1 || h === 9) { await P.waitForSelector('#pinWho'); if (h === 1) { await P.selectOption('#pinWho', { index: 1 }); await P.fill('#pinM', name === 'robbie' ? '3,2' : '2.1'); await P.click('#pinGo'); } else await P.click('#pinSkip'); }
      if (h === 1) { await P.waitForTimeout(150); await shot(P, name + '-scorecard'); }
    }
    await P.waitForFunction(() => document.body.innerText.includes('Flight finished'));
    await shot(P, name + '-done');
  }
  // open the scorecard via the group page
  await P1.goto(BASE + 'play/?local=1#group'); await playFlight(P1, 'robbie');
  ok(true, 'Robbie scored his flight');
  const sameFlight = await A.evaluate(() => { const S = window.PMAdminState; const f = e => (S.entries.find(x => x.name === e) || {}).flightId; return f('Robbie B.') === f('Sanne P.'); });
  if (!sameFlight) { await P2.goto(BASE + 'play/?local=1#group'); await playFlight(P2, 'sanne'); ok(true, 'Sanne scored her flight'); }
  else ok(true, 'Sanne is in Robbie\'s flight');

  console.log('Admin: live board, finish demo flights, auto conclude');
  await A.click('a[href="#live"]'); await A.waitForSelector('#sim3'); await A.click('#sim3');
  await A.waitForTimeout(300); await shot(A, 'admin-live');
  await A.click('#simAll');
  await A.waitForFunction(() => window.PMAdminState.ev && window.PMAdminState.ev.status === 'done', null, { timeout: 8000 });
  ok(true, 'round concluded automatically');
  await A.click('a[href="#results"]'); await A.waitForSelector('#reopen'); await shot(A, 'admin-results');
  const winner = await A.textContent('.card div:nth-child(2)');
  ok(winner && !/Guest/.test(winner), 'winner is not a guest: ' + winner.trim());
  await A.click('a[href="#season"]'); await A.waitForFunction(() => document.body.innerText.includes('Avg points') || document.body.innerText.includes('Best finish'));
  await shot(A, 'admin-season');

  console.log('Player: results, leaderboard, notifications, season');
  await P1.goto(BASE + 'play/?local=1#group'); await P1.waitForSelector('.podium'); await shot(P1, 'player-results');
  await P1.click('a[href="#board"]'); await P1.waitForSelector('.lb-row'); await shot(P1, 'player-board');
  await P1.click('a[href="#feed"]'); await P1.waitForSelector('.feed-item'); await shot(P1, 'player-feed');
  const feed = await P1.textContent('main');
  ok(/birdied/.test(feed) && /hole 1/.test(feed), 'feed shows birdie and pin');
  await P1.goto(BASE + 'play/?local=1#season'); await P1.waitForSelector('.lb-row'); await shot(P1, 'player-season');

  console.log('Phone width admin');
  await A.setViewportSize(PHONE); await A.click('a[href="#home"]'); await shot(A, 'admin-phone-home');
  const overflow = await A.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  ok(!overflow, 'no horizontal page scroll on phone');

  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log('\nAll end-to-end checks passed');
})().catch(async e => { console.error(e); for (const p of PAGES) { try { console.error('--- ' + p.url() + '\n' + (await p.innerText('body')).slice(0, 1500)); } catch (x) {} } process.exit(1); });
