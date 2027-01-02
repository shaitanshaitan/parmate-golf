/* End-to-end click-through in local demo mode (?local=1), version 1.1 flow.
 * Run: serve manager/ on :8765, then  node manager/tests/e2e.test.js [shotsDir]
 * Needs playwright (pre-installed in the sandbox, or on NODE_PATH). */
const { chromium } = require('playwright');
const zlib = require('zlib');
const BASE = process.env.PM_URL || 'http://localhost:8765/';
const SHOTS = process.argv[2] || null;
const PAGES = [];
let step = 0;
function ok(c, m) { if (!c) throw new Error('FAIL: ' + m); console.log('  ✓ ' + m); }
async function shot(p, n) { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${String(++step).padStart(2, '0')}-${n}.png`, fullPage: true }); }
const text = p => p.evaluate(() => document.body.innerText);

/** A tiny real PNG (40x30, green) for the logo upload. */
function png() {
  const w = 40, h = 30, raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; for (let x = 0; x < w; x++) { const o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = 26; raw[o + 1] = 107; raw[o + 2] = 60; } }
  const crc = b => { let c, t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } c = 0xffffffff; for (const x of b) c = t[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const l = Buffer.alloc(4); l.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext();
  await ctx.route(/gstatic\.com|googleapis\.com/, r => r.abort());
  const errors = [];
  const open = async (url, vp) => { const p = await ctx.newPage(); PAGES.push(p); if (vp) await p.setViewportSize(vp); p.on('pageerror', e => errors.push(e.message)); p.on('dialog', d => d.accept(d.type() === 'prompt' ? 'Monthly 18 holes test' : undefined)); await p.goto(BASE + url); return p; };
  const LAP = { width: 1280, height: 860 }, PHONE = { width: 390, height: 844 };

  console.log('Admin: sign in, demo group, step 1 setup');
  const A = await open('?local=1', LAP);
  await A.evaluate(() => { Object.keys(localStorage).filter(k => k.indexOf('pmdb:') === 0 || /^pm_/.test(k)).forEach(k => localStorage.removeItem(k)); sessionStorage.clear(); });
  await A.reload();
  await A.fill('#lname', 'Robbie B.'); await A.waitForTimeout(400);
  ok(await A.$eval('#lname', i => i.value) === 'Robbie B.', 'typed name stays while the page loads'); await A.click('#lgo');
  await A.waitForSelector('#demoGo'); await A.click('#demoGo');
  await A.waitForSelector('#newCode');
  const code = (await A.textContent('.m-head .card div div:nth-child(2)')).trim();
  ok(/^[A-Z2-9]{5}$/.test(code), 'group code ' + code);
  ok(!(await A.$('#amGo')) && (await text(A)).includes('Members join only through the Parmate app'), 'no members added by hand: members join through the app');
  await A.waitForFunction(() => document.body.innerText.includes('Draft · step 1'));
  ok(true, 'demo event starts as a draft at step 1');
  await A.click('.m-nav [data-choose]'); await A.waitForSelector('#chBg'); await A.click((await A.$('[data-cont^="e:"]')) ? '[data-cont^="e:"]' : '[data-new="event"]'); await A.waitForSelector('#evCourse');
  ok(await A.$$eval('#evCourse option', o => o.length) >= 15, 'course chooser lists the Parmate course database');
  ok(await A.$eval('#evCap', i => i.value) === '36' && await A.$eval('#evCapOn', i => i.checked), 'handicap cap 36 comes from the group default');
  await A.selectOption('#evLoop', '18-holes');
  await A.waitForFunction(() => [...document.querySelectorAll('#ctp .chip.on')].map(b => b.textContent).join() === '1,9,10,18');
  ok(true, '18 holes: closest to the pin defaults to 1, 9, 10 and 18');
  await A.fill('#evName', 'June tournament');
  await A.click('#evTpl'); await A.waitForFunction(() => document.body.innerText.includes('Template saved'));
  await A.click('#evSave'); await A.waitForFunction(() => document.querySelector('h1').textContent === 'June tournament');
  ok(true, 'draft saved, template saved');
  await shot(A, 'admin-step1-setup');

  console.log('Admin: step 2 dates and invitation');
  await A.click('#evNext'); await A.waitForSelector('.cal');
  for (let i = 0; i < 2; i++) {
    const m0 = await A.evaluate(() => window.PMAdminState.calMonth);
    await A.click('[data-cal="1"]');
    await A.waitForFunction(m => window.PMAdminState.calMonth !== m && document.querySelector('.cal button[data-day^="' + window.PMAdminState.calMonth + '"]'), m0);
  }
  const days = await A.$$eval('.cal button[data-day]:not([disabled])', b => b.map(x => x.dataset.day));
  for (const d of [days[5], days[6], days[12]]) { await A.click(`[data-day="${d}"]`); await A.waitForSelector(`[data-undate="${d}"]`); }
  ok(await A.$$eval('.dchip', c => c.length) === 3, 'three dates proposed with the calendar');
  await A.fill('#evAnswer', 'Fri 4 Jun, 20:00'); await A.press('#evAnswer', 'Tab');
  await A.click('#evSend'); await A.waitForFunction(() => document.body.innerText.includes('Send invitation again'));
  ok(true, 'invitation sent (date poll open)');
  const link = (await A.$eval('#evMsg', t => t.parentNode.querySelector('.small.muted').textContent)).replace('The link is added at the end: ', '').trim();
  ok(/play\/\?local=1#ev\/[^/]+\/[^/]+$/.test(link), 'invitation link points at the event: ' + link.replace(BASE, ''));
  await shot(A, 'admin-step2-dates');

  console.log('Player Robbie opens the invitation link');
  const P1 = await open(link.replace(/^.*?play\//, 'play/'), PHONE);
  await P1.waitForFunction(() => document.body.innerText.includes('land on the date poll'));
  await P1.fill('#ln', 'Robbie B.'); await P1.click('#lgo');
  await P1.waitForSelector('[data-date]'); await shot(P1, 'player-poll-from-link');
  ok(true, 'link lands on the date poll after sign-in');
  ok(await P1.$eval('#pollSend', b => b.textContent.includes('Send without a date') && !b.disabled), 'the member can also send without a date');
  await P1.click('[data-date]'); await P1.waitForFunction(() => document.body.innerText.includes('✓ I can') && document.body.innerText.includes('Not sent yet'));
  ok(await A.evaluate(() => window.PMAdminState.avail.length) === 0, 'a clicked date is not sent before Send');
  await P1.click('#pollSend'); await P1.waitForFunction(() => document.body.innerText.includes('Your answer is sent') && !document.querySelector('[data-date]'));
  ok(true, 'after Send the poll says so and folds');
  await P1.click('#pollFold'); await P1.waitForSelector('#pollSend[disabled]'); await P1.click('#pollFold'); await P1.waitForFunction(() => !document.querySelector('[data-date]'));

  console.log('Player Sanne: link for a group she has not joined, then join with code');
  const P2 = await open(link.replace(/^.*?play\//, 'play/'), PHONE);
  await P2.fill('#ln', 'Sanne P.'); await P2.click('#lgo');
  await P2.waitForFunction(() => document.body.innerText.includes('have not joined yet'));
  ok(true, 'non-member gets a join hint instead of the event');
  await P2.fill('#jc', code.toLowerCase()); await P2.fill('#jh', '22,3'); await P2.selectOption('#jg', 'F'); await P2.click('#jgo');
  await P2.waitForFunction(() => document.body.innerText.includes('Request sent'));
  await P2.goto(BASE + 'play/?local=1#t'); await P2.waitForSelector('#jc'); await P2.fill('#jc', code); await P2.fill('#jh', '22,3'); await P2.click('#jgo');
  await P2.waitForFunction(() => document.body.innerText.includes('already asked to join')); ok(true, 'asking twice opens the request instead of an error');
  const fresh = await ctx.newPage(); await fresh.goto(BASE + 'guide/'); ok(await fresh.evaluate(() => localStorage.getItem('pm_mode')) === null, 'demo mode is not remembered outside its own tab'); await fresh.close();
  await A.click('a[href="#home"]'); await A.waitForSelector('[data-approve]'); await A.click('[data-approve]');
  await P2.waitForSelector('[data-date]', { timeout: 8000 });
  await P2.click('#pollSend'); await P2.waitForFunction(() => document.body.innerText.includes('You gave no dates'));
  ok(true, 'Sanne approved, sends the poll without a date');

  console.log('Admin: availability, pick a date, step 3');
  await A.click('.m-nav [data-choose]'); await A.waitForSelector('#chBg'); await A.click((await A.$('[data-cont^="e:"]')) ? '[data-cont^="e:"]' : '[data-new="event"]'); await A.waitForSelector('#demoPoll');
  ok(await A.$$eval('.steps li', l => l.map(x => x.innerText).join('|')) === '1 Setup|2 Dates|3 Registration · closed', 'event has three steps; registration closed until a date is picked');
  await A.click('#demoPoll');
  await A.waitForFunction(() => /\d+ of 14 answered/.test(document.body.innerText));
  await A.click('[data-pick]'); await A.waitForFunction(() => document.body.innerText.includes('Picked date'));
  ok(true, 'date picked from the poll: ' + (await A.textContent('.ok b')));
  await shot(A, 'admin-step2-picked');
  await A.click('a[href="#event/open"]'); await A.waitForSelector('#evOpen');
  await A.fill('#evClose', 'Thu 10 Jun, 20:00'); await shot(A, 'admin-step3-open');
  await A.click('#evOpen'); await A.waitForSelector('#lock');
  ok(true, 'registration open');

  console.log('Players register, admin sets 9 holes and checks the cap');
  await P1.waitForSelector('#in'); await P1.click('#in');
  await P2.waitForSelector('#in'); await P2.click('#in');
  await A.waitForSelector('#demoAns'); await A.click('#demoAns');
  await A.waitForFunction(() => document.querySelectorAll('[data-hcp]').length >= 12);
  const sanneRow = () => A.$eval('[data-nine]', () => [...document.querySelectorAll('tr')].find(t => t.innerText.includes('Sanne')).querySelector('[data-nine]').dataset.nine);
  const sid = await sanneRow();
  await A.selectOption(`[data-nine="${sid}"]`, 'back');
  await A.waitForFunction(() => (window.PMAdminState.entries.find(e => e.name === 'Sanne P.') || {}).nine === 'back' && /Back 9, joins at hole 10/.test(document.body.innerText));
  const sanne = await A.evaluate(() => { const r = [...document.querySelectorAll('tr')].find(t => t.innerText.includes('Sanne')); return r.cells[6].innerText; });
  ok(sanne.trim() === '12', 'Sanne on the back 9: 9-hole playing handicap 12 (got ' + sanne + ')');
  const anna = await A.evaluate(() => { const r = [...document.querySelectorAll('tr')].find(t => t.innerText.includes('Anna S.')); return r ? r.innerText : ''; });
  ok(/plays off 36 \(cap\)/.test(anna) && /\b39\b/.test(anna), 'Anna 48.5 is capped at 36 and plays off 39 on 18 holes');
  await shot(A, 'admin-players-18');
  const jh = await A.evaluate(() => window.PMAdminState.entries.find(e => e.name === 'Joost N.')._id);
  await A.click(`[data-hcp="${jh}"]`, { clickCount: 3 }); await A.keyboard.type('1'); await A.evaluate(() => window.PMModel.feed(window.PMAdminState.gid, window.PMAdminState.ev._id, 'info', 'a member does something')); await A.waitForTimeout(150); await A.keyboard.type('5.2'); await A.keyboard.press('Tab');
  await A.waitForFunction(id => window.PMAdminState.entries.find(e => e._id === id).hcp === 15.2, jh, { timeout: 4000 }); ok(true, 'a handicap typed while the page refreshes is saved');
  await A.click('#lock');
  await A.click('a[href="#flights"]'); await A.waitForSelector('#fDraw');
  const annaId = await A.evaluate(() => window.PMAdminState.entries.find(x => x.name === 'Anna S.')._id);
  await A.selectOption('#rqWho', annaId); await A.selectOption('#rqWhat', 'last'); await A.click('#rqGo');
  await A.waitForFunction(() => document.body.innerText.includes('Anna S. asked for the last flight'));
  ok(true, 'admin notes a flight request made in person');
  await A.click('#fDraw'); await A.waitForSelector('.flight');
  await A.waitForFunction(() => { const S = window.PMAdminState, a = S.entries.find(x => x.name === 'Anna S.'); return S.flights.length && a.flightId === S.flights[S.flights.length - 1]._id && document.body.innerText.includes('Request met:'); });
  ok(true, 'draw puts Anna in the last flight and shows Request met');
  await shot(A, 'admin-flight-request');
  // make sure Robbie and Sanne share a flight, so the scorecard shows the back-9 column
  const fl = await A.evaluate(() => { const S = window.PMAdminState, f = n => (S.entries.find(x => x.name === n) || {}).flightId; return [f('Robbie B.'), f('Sanne P.')]; });
  if (fl[0] !== fl[1]) {
    const full = await A.evaluate(fid => window.PMAdminState.flights.find(f => f._id === fid).entryIds.length, fl[0]);
    if (full >= 5) await A.evaluate(() => {});
    await A.locator('li.dragitem', { hasText: 'Sanne P.' }).locator('[data-moveopen]').click();
    await A.click(`.movemenu [data-moveto="${fl[0]}"]`);
    await A.waitForFunction(fid => window.PMAdminState.entries.find(x => x.name === 'Sanne P.').flightId === fid, fl[0]);
  }
  ok(true, 'Robbie and Sanne in the same flight');
  await A.click('[data-edittime="f1"]'); await A.waitForSelector('#ftTime'); await A.fill('#ftTime', '10:05'); await A.click('[data-savetime="f1"]');
  await A.waitForFunction(() => { const S = window.PMAdminState, g = S.ev.interval || 10, f = n => S.flights.find(x => x.no === n);
    return f(1).time === '10:05' && S.ev.firstTee === '10:05' && S.flights.every(x => x.time === window.PMCore.addMinutes('10:05', (x.no - 1) * g)); });
  ok(true, 'pencil on flight 1: first tee 10:05, the other flights move along');
  if (await A.evaluate(() => window.PMAdminState.flights.length >= 3)) {
    await A.click('[data-edittime="f2"]'); await A.waitForSelector('#ftTime'); await A.fill('#ftTime', '10:30'); await A.click('[data-savetime="f2"]');
    await A.waitForFunction(() => { const S = window.PMAdminState, g = S.ev.interval || 10, f = n => S.flights.find(x => x.no === n);
      return f(2).time === '10:30' && f(1).time === '10:05' && f(3).time === window.PMCore.addMinutes('10:30', g); });
    ok(true, 'pencil on flight 2: flight 3 moves along, flight 1 keeps its time');
  }
  await A.waitForTimeout(150); await A.fill('#flGap', '12'); const tick = () => A.evaluate(() => window.PMModel.feed(window.PMAdminState.gid, window.PMAdminState.ev._id, 'info', 'a member does something')); await tick(); await A.waitForTimeout(120); await A.press('#flGap', 'Tab');
  await A.waitForFunction(() => { const S = window.PMAdminState, fl = S.flights.slice().sort((a, b) => a.no - b.no);
    return fl[0].time === '10:05' && fl.every((x, i) => i === 0 || x.customTime || x.time === window.PMCore.addMinutes(fl[i - 1].time, 12)); });
  ok(true, 'minutes between flights: each flight without its own time starts 12 minutes after the one before');
  await A.click('#fPub'); await A.waitForSelector('#simReal');
  await A.click('a[href="#flights"]'); await A.waitForSelector('#fUnpub'); await A.click('#fUnpub');
  await A.waitForSelector('li.dragitem'); await A.waitForSelector('#fPub');
  ok(await A.$('[data-moveopen]') !== null, 'unpublish brings back drag and drop and Move');
  await A.click('#fPub'); await A.waitForSelector('#simReal');
  ok(true, 'flights published again');

  console.log('Robbie keeps score for 18 holes, Sanne only the back 9');
  await P1.goto(BASE + 'play/?local=1#group'); await P1.waitForSelector('#claim'); await P1.click('#claim');
  await P1.waitForSelector('.keypad');
  ok(await P1.$('td.notplay') !== null, 'scorecard greys out the front 9 for Sanne');
  await shot(P1, 'player-scorecard-18');
  const pars = [3, 4, 5, 3, 5, 4, 3, 4, 3, 3, 4, 5, 3, 5, 4, 3, 4, 3];
  let n = 0, sanneTaps = 0;
  while (n++ < 200) {
    const kind = await P1.evaluate(() => document.querySelector('.keypad') ? 'score' : document.querySelector('#pinWho') ? 'pin' : 'none');
    if (kind === 'none') break;
    if (kind === 'pin') { if (await P1.$eval('.sheet h2', h => h.textContent.includes('hole 10'))) { await P1.selectOption('#pinWho', { label: 'Sanne P.' }); await P1.fill('#pinM', '1,2'); await P1.click('#pinGo'); } else await P1.click('#pinSkip'); await P1.waitForTimeout(40); continue; }
    const info = await P1.$eval('.sheet', s => s.innerText);
    const hole = +/Hole (\d+)/.exec(info)[1];
    if (/Sanne/.test(info)) sanneTaps++;
    const v = hole === 13 && /Sanne/.test(info) ? pars[hole - 1] - 1 : pars[hole - 1] + (hole % 3 === 0 ? 1 : 0);
    await P1.click(`.keypad button[data-k="${v}"]`); await P1.waitForTimeout(25);
  }
  ok(sanneTaps === 9, 'keypad asked for Sanne on 9 holes only (' + sanneTaps + ')');
  await P1.click('#finish'); await P1.waitForFunction(() => document.body.innerText.includes('You have finished the round'));
  await shot(P1, 'player-finish-ready');
  await P1.click('#finYes'); await P1.waitForFunction(() => document.body.innerText.includes('Flight finished'));
  ok(true, 'flight finished with the Finish round check');
  await shot(P1, 'player-flight-finished');

  console.log('Admin: finish the other flights, results and season');
  await A.click('a[href="#live"]'); await A.waitForSelector('#sim3'); await A.click('#sim3');
  await A.waitForFunction(() => window.PMAdminState.flights.some(f => f.scorerUid === null && f.entryIds.every(id => Object.keys((window.PMAdminState.scores.find(s => s._id === id) || { h: {} }).h).length === 3)));
  ok(true, 'demo flights play 3 holes while a real flight keeps its own scores');
  await A.click('#simReal');
  await A.waitForFunction(() => window.PMAdminState.ev && window.PMAdminState.ev.status === 'done', null, { timeout: 8000 });
  ok(true, 'round concluded automatically');
  await A.click('a[href="#results"]'); await A.waitForSelector('#share');
  const res = await text(A);
  ok(/9 holes \(not ranked\)/.test(res) && /Sanne P\./.test(res.split('9 holes (not ranked)')[1] || ''), 'results list Sanne under 9 holes (not ranked)');
  // the organizer corrects a closest to the pin (decision: wrong pins can be fixed after the round)
  await A.waitForSelector('[data-pinfix]'); await A.click('[data-pinfix]'); await A.waitForSelector('#pfSave');
  await A.selectOption('#pfWho', { label: 'Robbie B.' }); await A.fill('#pfM', '0,8'); await A.click('#pfSave');
  await A.waitForFunction(() => /Robbie B\.[^]*corrected[^]*0\.8 m/.test(document.body.innerText));
  ok(true, 'organizer corrects closest to the pin: Robbie B. 0.8 m, marked corrected');
  const winner = await A.textContent('.grid .card div:nth-child(2)');
  ok(winner && !/Guest|Sanne/.test(winner), 'winner is a ranked 18-hole player: ' + winner.trim());
  ok(/Hole 10 · Sanne P\./.test(res), 'Sanne can win closest to the pin on hole 10');
  ok(/Edited/.test(res), 'results show the Edited column');
  await shot(A, 'admin-results-18');

  console.log('Admin reopens the round, Robbie corrects a score, admin closes it again');
  await A.click('#reopen'); await A.waitForSelector('#closeAgain'); await A.waitForTimeout(400);
  ok(await A.evaluate(() => window.PMAdminState.ev.status) === 'live', 'reopened round stays open');
  const robbie = await A.evaluate(() => window.PMAdminState.entries.find(x => x.name === 'Robbie B.')._id);
  await P1.goto(BASE + 'play/?local=1#card'); await P1.waitForSelector(`[data-cell="${robbie}:1"]`);
  await P1.click(`[data-cell="${robbie}:1"]`); await P1.click('.keypad button[data-k="6"]');
  await A.waitForFunction(id => window.PMAdminState.scores.find(s => s._id === id).h['1'] === 6, robbie); await A.waitForTimeout(300);
  ok(await A.evaluate(() => window.PMAdminState.ev.status) === 'live', 'score corrected, round does not close by itself');
  await shot(A, 'admin-reopened');
  await A.click('#closeAgain'); await A.waitForSelector('#share');
  ok(await A.evaluate(() => window.PMAdminState.ev.status === 'done' && !window.PMAdminState.ev.reopenedAt), 'admin closes the round; results are back');

  console.log('Admin corrects a score on the scorecard of the whole leaderboard');
  const total = () => A.evaluate(id => { const S = window.PMAdminState, h = S.scores.find(s => s._id === id).h; return Object.values(h).reduce((a, b) => a + b, 0); }, robbie);
  const was = await total();
  await A.click('a[href="#scores"]'); await A.waitForSelector('.fixt'); await shot(A, 'admin-scores');
  ok(await A.$$eval('.fixt tbody tr', t => t.length) === await A.evaluate(() => window.PMAdminState.entries.filter(e => e.answer === 'in').length), 'scorecard shows every player');
  await A.click(`[data-fix="${robbie}:1"]`); await A.waitForSelector('#fixYes[disabled]'); await A.click('[data-fv="4"]'); await A.waitForSelector('#fixYes:not([disabled])'); await shot(A, 'admin-score-sheet'); await A.click('#fixYes');
  await A.waitForSelector(`[data-fix="${robbie}:1"].fixed`);
  ok(await total() === was - 2 && await A.evaluate(() => window.PMAdminState.ev.status) === 'done', 'score corrected from 6 to 4, the round stays concluded');
  await A.click('a[href="#results"]'); await A.waitForSelector('#share');
  ok((await text(A)).includes('hole 1, was 6, by Robbie B.'), 'results show what it was and who corrected it');
  await P1.goto(BASE + 'play/?local=1#board'); await P1.waitForSelector('.lb-row');

  await A.click('a[href="#season"]'); await A.waitForFunction(() => document.body.innerText.includes('Season points rule') && document.querySelector('.podium-row'));
  const seasonTxt = await text(A);
  ok(/Sanne P\. 9 holes only\s+0\s+\d+/.test(seasonTxt), 'season: Sanne listed with 9-hole points only (played 0)');
  const top = await A.evaluate(() => { const r = document.querySelector('table.season tbody tr'); return { name: r.cells[1].innerText, pts: +r.querySelector('.ptsbar b').textContent }; });
  const winnerPts = await A.evaluate(() => 15 + 1);
  ok(top.pts >= winnerPts, 'season points use the agreed scale (leader ' + top.name + ': ' + top.pts + ')');
  await shot(A, 'admin-season');

  console.log('Player: leaderboard, season, profile');
  await P1.goto(BASE + 'play/?local=1#board'); await P1.waitForSelector('.lb-row');
  ok((await text(P1)).includes('9 holes (not ranked)'), 'player leaderboard separates 9-hole players');
  await P1.goto(BASE + 'play/?local=1#season'); await P1.waitForSelector('a[href="#profile"]'); await P1.click('a[href="#profile"]');
  await P1.waitForSelector('.bars'); await shot(P1, 'player-profile');
  ok((await text(P1)).includes('RECENT RESULTS'), 'player profile with chart and recent results');

  console.log('Admin: settings profile, logo, members');
  await A.click('a[href="#settings"]'); await A.waitForSelector('#gpName');
  await A.setInputFiles('#gpLogo', { name: 'logo.png', mimeType: 'image/png', buffer: png() });
  await A.waitForSelector('.logo-slot img'); ok(true, 'logo uploaded and cropped to a square');
  await A.fill('#gpAbout', 'Monthly individual tournament. Updated by the test.'); await A.click('#gpSave');
  await A.waitForFunction(() => window.PMAdminState.group.about === 'Monthly individual tournament. Updated by the test.');
  ok(true, 'group profile saved');
  await shot(A, 'admin-settings');
  await A.click('a[href="#home"]'); await A.waitForSelector('a[href="#members"]'); await A.click('a[href="#members"]');
  await A.waitForSelector('#mbSearch'); await A.fill('#mbSearch', 'anna s');
  await A.waitForFunction(() => document.querySelectorAll('[data-remove]').length === 1);
  ok(true, 'All members page with search');
  await A.click('[data-remove]'); await A.waitForFunction(() => window.PMAdminState.members.find(m => m.name === 'Anna S.').status === 'removed');
  ok(true, 'member removed after confirmation');
  await A.fill('#mbSearch', '');

  console.log('Admin: new events, delete a draft, cancel an event');
  await A.evaluate(() => { location.hash = 'event'; }); await A.waitForSelector('#evSel');
  ok(await A.$('.evbar [data-choose="new"]') !== null, 'event pages always offer + New event');
  await A.click('.evbar [data-choose="new"], [data-choose="new"]'); await A.click('[data-new="event"]'); await A.waitForSelector('#neFrom');
  await A.selectOption('#neFrom', { label: 'Monthly 18 holes test' }); await A.click('#neGo');
  await A.waitForSelector('#evLoop');
  ok(await A.$eval('#evLoop', s => s.value) === '18-holes', 'new draft filled in from the template (18 holes)');
  await A.fill('#evName', 'July tournament'); await A.click('#evSave'); await A.waitForFunction(() => document.querySelector('h1').textContent === 'July tournament');
  // a second draft while July is in progress, then delete it
  await A.click('.evbar [data-choose="new"], [data-choose="new"]'); await A.click('[data-new="event"]'); await A.waitForSelector('#neGo'); await A.click('#neGo');
  await A.waitForSelector('#evDel');
  ok(await A.$$eval('#evSel option', o => o.length) === 3, 'event selector lists June (results), July and the new draft');
  const seen = await P2.evaluate(() => new Promise(r => { const S = window.PMPlayerState, un = window.PMModel.watchMemberEvents(S.gid, l => { r({ member: l.map(e => e.status) }); setTimeout(() => un(), 0); }); }));
  const drafts = await A.evaluate(() => window.PMAdminState.events.filter(e => e.status === 'draft').length);
  ok(drafts === 2 && seen.member.length === 1 && seen.member[0] === 'done', 'drafts never reach a member: admin has 2 drafts, the member gets only June');
  await A.click('#evDel'); await A.waitForFunction(() => window.PMAdminState.events.length === 2);
  ok(true, 'draft deleted');
  // July: send the invitation, then cancel it
  await A.evaluate(() => { const S = window.PMAdminState; location.hash = 'event/dates'; });
  await A.waitForSelector('#evSel');
  const julyId = await A.evaluate(() => window.PMAdminState.events.find(e => e.name === 'July tournament')._id);
  await A.selectOption('#evSel', julyId); await A.waitForFunction(id => window.PMAdminState.ev._id === id, julyId);
  await A.evaluate(() => { location.hash = 'event/dates'; }); await A.waitForSelector('.cal');
  const d2 = await A.$$eval('.cal button[data-day]:not([disabled])', b => b.map(x => x.dataset.day));
  await A.click(`[data-day="${d2[d2.length - 1]}"]`); await A.waitForSelector('.dchip');
  await A.click('#evSend'); await A.waitForFunction(() => window.PMAdminState.ev.status === 'poll');
  await A.waitForSelector('#evCancel'); await A.click('#evCancel');
  await A.waitForFunction(() => window.PMAdminState.events.some(e => e.name === 'July tournament' && e.status === 'cancelled'));
  ok(true, 'event with an open date poll cancelled');
  await P2.goto(BASE + 'play/?local=1#home'); await P2.waitForSelector('.pa-cover'); await shot(P2, 'player-home');
  await P2.click('.pa-play'); await P2.waitForFunction(() => document.body.innerText.includes('Not part of this test'));
  await P2.click('#menuGo'); await P2.waitForSelector('#menuT'); await shot(P2, 'player-menu');
  await P2.click('#menuT'); await P2.waitForSelector('[data-open]'); await shot(P2, 'player-groups'); await P2.click('[data-open]');
  ok(true, 'member side looks like the app: home, menu, Tournaments, group');
  await P2.waitForFunction(() => document.body.innerText.includes('July tournament is cancelled'));
  ok(true, 'members see that the event is cancelled');
  await A.click('a[href="#settings"]'); await A.waitForSelector('.addadmin');
  ok(await A.$('.addrow #roleWho') !== null, 'add admin row with labelled member and role fields');
  await shot(A, 'admin-settings-admins');

  console.log('Phone width admin');
  await A.setViewportSize(PHONE); await A.click('a[href="#home"]'); await A.waitForSelector('#newCode');
  ok(!(await A.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)), 'no horizontal page scroll on phone');
  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log('\nAll end-to-end checks passed');
})().catch(async e => { console.error(e); for (const p of PAGES) { try { console.error('--- ' + p.url() + '\n' + (await p.innerText('body')).slice(0, 1500)); } catch (x) {} } process.exit(1); });
