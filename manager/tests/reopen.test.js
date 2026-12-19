/* Scores must survive everything an admin or player can do with a round: finish, finish all, reopen, correct, close, again and again.
 * Run: serve manager/ on :8765, then  node manager/tests/reopen.test.js   (demo mode follows Firestore's merge rules, see db.js) */
const { chromium } = require('playwright');
const BASE = process.env.PM_URL || 'http://localhost:8765/';
let fails = 0; function ok(c, m) { console.log((c ? '  ✓ ' : '  ✗ FAIL ') + m); if (!c) fails++; }
(async () => {
  const b = await chromium.launch();
  for (const holes of [9, 18]) {
    console.log(holes + ' holes');
    const c = await b.newContext(); await c.route(/gstatic|googleapis/, r => r.abort()); const errs = [];
    const A = await c.newPage(); await A.setViewportSize({ width: 1280, height: 850 }); A.on('dialog', d => d.accept()); A.on('pageerror', e => errs.push(e.message));
    await A.goto(BASE + '?local=1'); await A.fill('#lname', 'Jan de Vries'); await A.click('#lgo'); await A.waitForSelector('#demoGo'); await A.click('#demoGo'); await A.waitForSelector('#newCode');
    const code = (await A.textContent('.m-head .card div div:nth-child(2)')).trim();
    const P = await c.newPage(); await P.setViewportSize({ width: 390, height: 844 }); P.on('pageerror', e => errs.push(e.message)); await P.goto(BASE + 'play/?local=1#t'); await P.fill('#ln', 'Mila Bakker'); await P.click('#lgo');
    await P.waitForSelector('#jc'); await P.fill('#jc', code); await P.fill('#jh', '22.3'); await P.selectOption('#jg', 'F'); await P.click('#jgo'); await A.waitForSelector('[data-approve]'); await A.click('[data-approve]'); await A.waitForTimeout(300);
    await A.evaluate(async holes => { const S = PMAdminState, M = PMModel, g = S.gid, ev = S.events[0];
      await M.updateEvent(g, ev._id, Object.assign({ date: '2027-01-16', status: 'open' }, holes === 18 ? { holes: 18, loopName: '18-holes', ctpHoles: [1, 9, 10, 18] } : {}));
      await PMSeed.demoAnswers(g, ev, S.members); for (const n of ['Jan de Vries', 'Mila Bakker']) await M.answer(g, ev._id, S.members.find(m => m.name === n), 'in');
      await M.addGuest(g, ev._id, { name: 'Guest Tom', hcp: 18, gender: 'M' }); }, holes);
    await A.evaluate(() => { location.hash = 'flights'; }); await A.waitForSelector('#fDraw'); await A.waitForTimeout(300); await A.click('#fDraw'); await A.waitForSelector('#fPub'); await A.waitForTimeout(300); await A.click('#fPub'); await A.waitForSelector('#sim3');
    await P.goto(BASE + 'play/?local=1#board'); await P.waitForSelector('.lb-row'); ok(await P.$('a.lb-row') === null, 'during the round the leaderboard does not open scorecards'); await P.goto(BASE + 'play/?local=1#group');
    await P.waitForSelector('#claim'); ok(await P.$('a.btn[href="#board"]') !== null, 'live card has View leaderboard');
    await P.click('#claim'); await P.waitForSelector('.keypad');
    const snap = () => A.evaluate(() => { const S = PMAdminState; return S.scores.map(s => s._id + ':' + Object.keys(s.h).sort((a, b) => a - b).map(k => k + '=' + s.h[k]).join()).sort().join('|'); });
    const count = () => A.evaluate(() => PMAdminState.scores.reduce((n, s) => n + Object.keys(s.h).length, 0));
    let pins = 0, n = 0;
    while (n++ < 130) { // the member scores the whole flight
      const k = await P.evaluate(() => document.querySelector('.keypad') ? 's' : document.querySelector('#pinWho') ? 'p' : ''); if (!k) { await P.waitForTimeout(120); if (!(await P.$('.keypad, #pinWho'))) break; continue; }
      if (k === 'p') { pins++; await P.selectOption('#pinWho', { label: 'Mila Bakker' }); await P.click('#pinM'); await P.keyboard.type('2'); await A.evaluate(() => PMModel.feed(PMAdminState.gid, PMAdminState.ev._id, 'info', 'something happens')); await P.waitForTimeout(120); await P.keyboard.type(pins % 2 ? ',5' : '.45'); await P.click('#pinGo'); await P.waitForTimeout(80); continue; }
      const t = await P.$eval('.sheet', s => s.innerText), par = +/par (\d+)/.exec(t)[1]; await P.click(`.keypad [data-k="${par + [0, 1, 2, 1, -1][n % 5]}"]`); await P.waitForTimeout(40);
    }
    const pv = await A.evaluate(() => PMAdminState.pins.map(p => p.metres)); ok(pv.length === pins && pv.every(v => v === 2.5 || v === 2.45), 'distances keep their decimals, also when the page refreshes while typing: ' + pv.join(', '));
    await P.click('[data-view="points"]'); await P.waitForFunction(() => document.querySelector('table.sc .pts'));
    const cmp = await P.evaluate(() => { const t = document.querySelector('table.sc'), foot = [...t.tFoot.rows[0].cells].slice(3).map(c => +c.innerText); return { foot, sum: foot.map((_, i) => [...t.querySelectorAll('tbody tr:not(.sum)')].reduce((a, r) => a + parseInt((r.cells[3 + i].querySelector('.pts') || { firstChild: { nodeValue: 0 } }).firstChild.nodeValue || 0, 10), 0)), rows: t.tFoot.rows.length }; });
    const mgr = await A.evaluate(() => { const S = PMAdminState, f = S.flights.find(x => x.scorerUid); const lp = PMModel.loopOf(S.evCourse, S.ev), bd = PMModel.board(S.ev, lp, S.entries, S.scores, PMModel.opts(S.ev, S.evCourse, lp)); return f.entryIds.map(id => bd.all.find(r => r.id === id).totals.points); });
    ok(cmp.rows === 1 && cmp.foot.join() === cmp.sum.join() && cmp.foot.join() === mgr.join(), 'Stableford tab: holes add up to the total and match the manager: ' + cmp.foot.join(', '));
    await P.click('#finish'); await P.click('#finYes'); await P.waitForFunction(() => document.body.innerText.includes('Flight finished'));
    const mine = await P.evaluate(() => PMPlayerState.flights.find(f => f.scorerUid).entryIds);
    const own = async () => A.evaluate(ids => ids.map(id => JSON.stringify(PMAdminState.scores.find(s => s._id === id).h)).join(), mine), before = await own();
    await A.click('#sim3'); await A.waitForTimeout(250); const three = await snap(); await A.click('#sim3'); await A.waitForTimeout(250); const six = await snap();
    ok(three.split('|').every((x, i) => six.split('|')[i].startsWith(x)), 'playing 3 more demo holes keeps the earlier ones');
    ok(await P.$('.badge') !== null && /birdied|eagle| m on hole/.test(await A.evaluate(() => PMAdminState.feed.filter(f => f.by === 'demo').map(f => f.text).join() + PMAdminState.feed.map(f => f.text).join())), 'bell shows new messages, demo flights report birdies and closest to the pin');
    await A.click('#simReal'); await A.waitForSelector('#reopen'); await A.waitForTimeout(200);
    ok(await own() === before, 'finish all flights keeps every score the member entered');
    const full = await count(), players = await A.evaluate(() => PMAdminState.entries.filter(e => e.answer === 'in').length); ok(full === players * holes, 'every player has all holes: ' + full);
    let want = await snap();
    for (let r = 1; r <= 4; r++) { // again and again, each time another route
      await A.click('#reopen'); await A.waitForSelector('#closeAgain'); await A.waitForTimeout(200); ok(await snap() === want, `reopen ${r}: nothing lost`);
      await P.goto(BASE + 'play/?local=1#board'); await P.goto(BASE + 'play/?local=1#card'); await P.waitForSelector('[data-view="strokes"]'); await P.click('[data-view="strokes"]'); await P.waitForFunction(() => document.querySelectorAll('[data-cell]').length);
      ok(await P.$$eval('[data-cell].empty', e => e.length) === 0, `reopen ${r}: the member's scorecard is full`);
      const cell = `${mine[0]}:${r + 1}`, old = await A.evaluate(([id, h]) => PMAdminState.scores.find(s => s._id === id).h[h], [mine[0], r + 1]); await P.click(`[data-cell="${cell}"]`); const nv = old === 7 ? 6 : 7; await P.click(`.keypad [data-k="${nv}"]`); await P.waitForTimeout(200); if (await P.$('#kClose')) await P.click('#kClose');
      if (await P.$('#pinSkip')) await P.click('#pinSkip');
      want = await snap(); ok(await A.evaluate(([id, h]) => PMAdminState.scores.find(s => s._id === id).h[h], [mine[0], r + 1]) === nv, `reopen ${r}: the correction is in`);
      if (r === 2) { await P.click('#finish'); await P.click('#finYes'); await P.waitForTimeout(200); ok(await A.evaluate(() => PMAdminState.ev.status) === 'live', 'finishing the flight again keeps the round open for the admin'); }
      if (r === 3) { await A.click('#simReal'); } else await A.click('#closeAgain');
      await A.waitForSelector('#reopen'); await A.waitForTimeout(200); ok(await snap() === want && await count() === full, `close ${r}${r === 3 ? ' with finish all flights' : ''}: all scores kept`);
    }
    await A.reload(); await A.waitForFunction(() => window.PMAdminState && PMAdminState.scores.length); ok(await snap() === want, 'still there after reloading the manager');
    await P.goto(BASE + 'play/?local=1#board'); await P.reload(); await P.waitForSelector('.lb-row'); const bt = await P.innerText('main'); ok(/Birdies/.test(bt) && /Closest to the pin/.test(bt) && !/not started/.test(bt), 'member leaderboard complete, with birdies and closest to the pin');
    const gross = await A.evaluate(() => { const S = PMAdminState, lp = PMModel.loopOf(S.evCourse, S.ev); return PMModel.board(S.ev, lp, S.entries, S.scores, PMModel.opts(S.ev, S.evCourse, lp)).all.map(r => r.name + '=' + r.totals.gross).sort().join(); });
    for (const tab of ['stableford', 'net', 'gross']) { await P.click(`[data-bf="${tab}"]`); await P.waitForSelector(`[data-bf="${tab}"].on`);
      const seen = await P.$$eval('.lb-row', l => l.map(r => r.querySelector(':scope > div > div').firstChild.nodeValue.trim() + '=' + parseInt(r.querySelector('.lb-val > span').textContent, 10)).sort().join()); ok(seen === gross, `member leaderboard, ${tab}: strokes of every player match the manager`); }
    // scorecards after the round: click a player on the final leaderboard, see the flight, switch player, and back
    const truth = await A.evaluate(() => { const S = PMAdminState, lp = PMModel.loopOf(S.evCourse, S.ev), o = {}; PMModel.board(S.ev, lp, S.entries, S.scores, PMModel.opts(S.ev, S.evCourse, lp)).all.forEach(r => { o[r.id] = { name: r.name, flight: S.flights.find(f => f._id === r.flightId).entryIds, cells: r.totals.perHole.map(x => x.gross + ':' + x.points), tot: [r.totals.gross, r.totals.points] }; }); return o; });
    const readCard = p => p.evaluate(() => { const t = document.querySelector('table.rc'), ids = [...t.querySelectorAll('thead a')].map(a => decodeURIComponent(a.getAttribute('href').slice(7))), rows = [...t.querySelectorAll('tbody tr:not(.sum)')], f = [...t.tFoot.rows];
      return { ids, sel: ids[[...t.querySelectorAll('thead th')].slice(3).findIndex(h => h.classList.contains('sel'))], cells: ids.map((_, i) => rows.map(r => { const c = r.cells[3 + i]; return parseInt(c.querySelector('.sp b').textContent, 10) + ':' + parseInt(c.querySelector('.sp small').textContent, 10); })), tot: ids.map((_, i) => [+f[0].cells[1 + i].textContent, +f[1].cells[1 + i].textContent]) }; });
    const hrefs = await P.$$eval('a.lb-row', l => l.map(a => a.getAttribute('href'))); let good = hrefs.length === Object.keys(truth).length;
    for (const h of hrefs) { const id = decodeURIComponent(h.slice(7)); await P.click(`a.lb-row[href="${h}"]`); await P.waitForFunction(n => document.querySelector('.rc-top h2') && document.querySelector('.rc-top h2').textContent === n, truth[id].name);
      const c = await readCard(P); if (c.sel !== id || c.ids.join() !== truth[id].flight.join() || c.ids.some((x, i) => c.cells[i].join() !== truth[x].cells.join() || c.tot[i].join() !== truth[x].tot.join())) { good = false; console.log('   differs', truth[id].name, JSON.stringify(c).slice(0, 300)); }
      await P.click('.pa-back'); await P.waitForSelector('a.lb-row'); }
    ok(good, `final leaderboard: the scorecard of all ${hrefs.length} players opens with their flight, strokes and points per hole match the manager`);
    await P.click('a.lb-row:has-text("Anna S.")'); await P.waitForSelector('.capnote'); ok((await P.innerText('.rc-top')).includes('capped at 36'), 'scorecard says that the handicap cap applies'); if (process.argv[2]) await P.screenshot({ path: process.argv[2] + '/cap-' + holes + '.png' }); await P.click('.pa-back'); await P.waitForSelector('a.lb-row');
    await P.click('a.lb-row'); await P.waitForSelector('table.rc'); const other = await P.$eval('table.rc thead a:not([aria-current])', a => a.getAttribute('href')); await P.click(`table.rc a[href="${other}"]`); await P.waitForSelector(`table.rc a[href="${other}"][aria-current]`); ok(true, 'another name in the flight switches the player');
    ok(await P.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'scorecard fits the phone');
    await A.click('a[href="#results"]'); await A.waitForSelector('#share'); await A.click('table.t th a'); await A.waitForSelector('table.rc'); const ac = await readCard(A); ok(ac.ids.every((x, i) => ac.cells[i].join() === truth[x].cells.join()), 'manager opens the same scorecard from Results');
    await P.goto(BASE + 'play/?local=1#group'); await P.waitForSelector('.podium'); await P.click('a.btn[href^="#round/"]'); await P.waitForSelector('.rc-top h2'); ok(await P.$eval('.rc-top h2', h => h.textContent) === 'Mila Bakker', 'My scorecard opens from the results'); await P.goto(BASE + 'play/?local=1#group'); await P.waitForSelector('.podium'); ok(/\d+ strokes/.test(await P.innerText('.podium')) && /You finished .* strokes/.test(await P.innerText('main')), 'member results show strokes');
    await A.click('a[href="#past"]'); await A.waitForSelector('[data-results]'); await A.click('.m-nav [data-choose]'); await A.waitForSelector('#chBg'); await A.click('[data-new="event"]'); await A.waitForSelector('#neGo'); await A.click('#neGo'); await A.waitForSelector('#evName');
    await A.click('a[href="#past"]'); await A.waitForSelector('[data-results]'); ok(await A.$$eval('table.t tbody tr', t => t.length) === 1, 'past events lists the concluded event while a new one is being planned'); await A.click('[data-results]'); await A.waitForSelector('#share'); ok(await snap() === want, 'results of the past event open');
    // a second round on another course in net strokeplay, then a new event: the member can still open both past events
    const first = await A.evaluate(() => PMAdminState.ev._id);
    const second = await A.evaluate(async () => { const S = PMAdminState, M = PMModel, g = S.gid, ev = S.events.find(e => e.status === 'draft'), list = await (await fetch(new URL('js/courses.json', location.href))).json(), c = await M.loadCourse((list.courses || list).find(x => x.courseId !== ev.courseId).courseId), lp = M.loopOf(c, { holes: 18 });
      await M.updateEvent(g, ev._id, { name: 'February tournament', courseId: c.courseId, courseName: c.name, loopName: lp.name, holes: lp.holes, format: 'net', ctpHoles: [], date: '2027-02-20', status: 'open' }); await PMSeed.demoAnswers(g, ev, S.members); await M.answer(g, ev._id, S.members.find(m => m.name === 'Mila Bakker'), 'in'); return ev._id; });
    await A.selectOption('#evSel', second); await A.evaluate(() => { location.hash = 'flights'; }); await A.waitForSelector('#fDraw'); await A.waitForTimeout(300); await A.click('#fDraw'); await A.waitForSelector('#fPub'); await A.waitForTimeout(300); await A.click('#fPub'); await A.waitForSelector('#simReal'); await A.click('#simReal'); await A.waitForSelector('#share'); await A.waitForTimeout(200);
    const truth2 = await A.evaluate(() => { const S = PMAdminState, lp = PMModel.loopOf(S.evCourse, S.ev); return PMModel.board(S.ev, lp, S.entries, S.scores, PMModel.opts(S.ev, S.evCourse, lp)).all.map(r => r.name + '=' + r.totals.gross).sort().join(); });
    await A.click('.evbar [data-choose="new"], [data-choose="new"]'); await A.click('[data-new="event"]'); await A.waitForSelector('#neGo'); await A.click('#neGo'); await A.waitForSelector('#evName'); const third = await A.evaluate(async () => { const S = PMAdminState; await PMModel.updateEvent(S.gid, S.ev._id, { name: 'March tournament', pollDates: ['2027-03-13', '2027-03-20'], status: 'poll', invitedAt: Date.now() }); return S.ev._id; });
    await P.goto(BASE + 'play/?local=1#group'); await P.waitForSelector('#pollSend'); await P.click('a[href="#past"]'); await P.waitForSelector('[data-past]');
    const pastTxt = await P.$$eval('[data-past]', l => l.map(x => x.innerText)); ok(pastTxt.length === 2 && /February/.test(pastTxt[0]) && /net/.test(pastTxt[0]) && pastTxt.every(t => /You finished \d/.test(t) && /🏆/.test(t)), 'member: past events, newest first, with the winner and the own place'); if (process.argv[2]) await P.screenshot({ path: process.argv[2] + '/past-list-' + holes + '.png' });
    const lbs = () => P.$$eval('a.lb-row', l => l.map(r => r.querySelector(':scope > div > div').firstChild.nodeValue.trim() + '=' + parseInt(r.querySelector('.lb-val > span').textContent, 10)).sort().join());
    for (const [id, w] of [[second, truth2], [first, gross], [second, truth2]]) { await P.click(`[data-past="${id}"]`); await P.waitForFunction(w => [...document.querySelectorAll('a.lb-row')].length === w, w.split(',').length); await P.waitForTimeout(150); ok(await lbs() === w && (await P.innerText('main')).includes('past event') && !(await P.$('.badge')), 'past leaderboard matches the manager, the bell stays quiet');
      if (process.argv[2] && id === first) await P.screenshot({ path: process.argv[2] + '/past-board-' + holes + '.png' });
      await P.click('a.lb-row >> nth=1'); await P.waitForSelector('table.rc'); await P.click('.pa-back'); await P.waitForSelector('a.lb-row'); ok(await lbs() === w, 'scorecard and back stays in the past event'); await P.click('.pa-back'); await P.waitForSelector('[data-past]'); }
    await P.click(`[data-past="${first}"]`); await P.waitForSelector('a.lb-row'); await P.click('.note a[href="#group"]'); await P.waitForSelector('#pollSend'); ok((await P.innerText('main')).includes('March tournament'), 'Current event leads back to the new date poll');
    // came in through the invitation link of an event that is over: not stuck on it
    const gid = await A.evaluate(() => PMAdminState.gid); await P.goto(BASE + `play/?local=1#ev/${gid}/${first}`); await P.waitForFunction(() => document.body.innerText.includes('March tournament')); await P.reload(); await P.waitForSelector('#pollSend'); ok(await P.evaluate(() => PMPlayerState.ev._id) === third, 'an old invitation link opens the current event');
    ok(!errs.length, 'no page errors ' + errs.join('|')); await c.close();
  }
  await b.close(); console.log(fails ? fails + ' FAILED' : '\nAll reopen checks passed'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
