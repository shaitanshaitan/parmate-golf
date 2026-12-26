/* Dutch texts: Tournaments texts only inside data-i18n-scope="tournaments". Run: serve player/ on :8766; paths point to a player/ checkout (edit PLAYER). */
const { chromium } = require('playwright');
function ok(c, m) { if (!c) throw new Error('FAIL: ' + m); console.log('  ✓ ' + m); }
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  await p.addInitScript(() => localStorage.setItem('parmate_lang', 'nl'));
  await p.goto('http://localhost:8766/privacy.html');
  await p.setContent(`<div id="out"><p id="o1">Course</p><p id="o2">5 to 9</p><p id="o3">Open</p><p id="o4">Back</p></div>
    <section data-i18n-scope="tournaments"><p id="i1">Your golf groups</p><p id="i2">Challenge sent to Anna S.</p><p id="i3">5 to 9</p><p id="i4">Course</p><p id="i5">Open</p>
    <p id="i6"><b>Your answer is sent.</b> You can play: Sat 16 Jan.</p><p id="i7">Back</p><input id="i8" placeholder="metres"></section>`);
  await p.addScriptTag({ path: '' + (process.env.PLAYER || '../player') + '/lang-nl.js' }); await p.addScriptTag({ path: '' + (process.env.PLAYER || '../player') + '/i18n.js' });
  await p.evaluate(() => { const s = document.createElement('p'); s.id = 'i9'; s.textContent = 'Request sent'; document.querySelector('section').appendChild(s); });
  await p.waitForTimeout(300);
  const t = await p.evaluate(() => Object.fromEntries([...document.querySelectorAll('[id]')].map(e => [e.id, e.tagName === 'INPUT' ? e.placeholder : e.innerHTML])));
  console.log(t);
  ok(t.o1 === 'Golfbaan' && t.i4 === 'Golfbaan', 'Course = Golfbaan everywhere');
  ok(t.o2 === '5 to 9' && t.i3 === '5 tot 9', 'a short Tournaments pattern works only inside Tournaments');
  ok(t.o3 === 'Open' && t.i5 === 'Openen', 'a Tournaments word does not change other screens');
  ok(t.i1 === 'Jouw golfgroepen' && t.i2 === 'Uitdaging verstuurd naar Anna S.' && t.i7 === 'Terug' && t.o4 === 'Terug', 'scoped and global texts inside Tournaments');
  ok(/^<b>Je antwoord is verstuurd\.<\/b> Je kunt spelen op: /.test(t.i6), 'bold text keeps its bold');
  ok(t.i8 === 'meter' && t.i9 === 'Verzoek verstuurd', 'placeholders and text added later');
  ok(await p.evaluate(() => pmI18n.tr('Challenge sent to Bas G.', 'tournaments') === 'Uitdaging verstuurd naar Bas G.' && pmI18n.tr('Challenge sent to Bas G.') === 'Challenge sent to Bas G.'), 'toast translation with the Tournaments scope only');
  console.log('All scope checks passed'); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
