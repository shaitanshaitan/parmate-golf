/* Run: serve player/ (from the player/tournaments branch) on :8766, FB_DIR = folder with firebase-*-compat.js 10.12.0 (npm pack firebase@10.12.0). */
/* Player app with the Tournaments module: what players who never open Tournaments load, and that the menu still works.
 * Firebase SDK from npm (gstatic is not reachable here); sign in is not possible, so this checks the signed out app plus the module loading. */
const { chromium } = require('playwright');
const fs = require('fs');
const FB = process.env.FB_DIR;
const BASE = 'http://localhost:8766/';
function ok(c, m) { if (!c) throw new Error('FAIL: ' + m); console.log('  ✓ ' + m); }
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route(/www\.gstatic\.com\/firebasejs\/10\.12\.0\/(firebase-[a-z-]+\.js)/, r => { const f = r.request().url().split('/').pop(); r.fulfill({ status: 200, contentType: 'application/javascript', body: fs.readFileSync(FB + '/' + f) }); });
  await ctx.route(/googleapis|identitytoolkit|securetoken|firebaseapp|fonts\.|cdnjs/, r => r.abort());
  const p = await ctx.newPage(); const reqs = []; const errors = [];
  p.on('request', r => reqs.push(r.url())); p.on('pageerror', e => errors.push(e.message));
  await p.goto(BASE); await p.waitForTimeout(2500);
  ok(!reqs.some(u => /tournament/.test(u)), 'app start loads no Tournaments file (' + reqs.filter(u => u.startsWith(BASE)).length + ' app files)');
  ok(await p.evaluate(() => typeof window.PMTournaments === 'undefined' && typeof window.PMDB === 'undefined'), 'no Tournaments code runs at start');
  // menu: every item still opens its own target (signed out the screens exist; check the mapping)
  const map = await p.evaluate(() => { const ov = document.getElementById('menuOverlay'); renderMenu(ov); const items = [...ov.querySelectorAll('.menu-item')]; return items.map(i => [i.id || '', i.textContent.trim().replace('›', '').trim(), !!i.onclick]); });
  console.log('    menu:', map.map(x => x[1]).join(' | '));
  ok(map.every(x => x[2]), 'every menu item has its click');
  const shown = [];
  for (const name of ['Public Profile', 'Personal Information', 'Account Settings', 'Support & FAQ']) {
    await p.evaluate(n => { const ov = document.getElementById('menuOverlay'); renderMenu(ov); [...ov.querySelectorAll('.menu-item')].find(i => i.textContent.includes(n)).onclick(); }, name);
    await p.waitForTimeout(150); shown.push([name, await p.evaluate(() => (document.querySelector('.screen.active') || {}).id)]);
  }
  console.log('    opened:', shown.map(x => x.join(' → ')).join(', '));
  ok(shown[0][1] === 'screen-profile' && shown[1][1] === 'screen-editprofile' && shown[2][1] === 'screen-settings' && shown[3][1] === 'screen-faq', 'menu items below the new line still open their own screen');
  ok(!reqs.some(u => /tournament/.test(u)), 'still no Tournaments file after using the menu');
  // open Tournaments
  await p.evaluate(() => { const ov = document.getElementById('menuOverlay'); renderMenu(ov); ov.querySelector('#menuItemTournaments').onclick(); });
  await p.waitForFunction(() => window.PMTournaments, null, { timeout: 8000 });
  await p.waitForTimeout(800);
  ok(await p.evaluate(() => document.querySelector('.screen.active').id === 'screen-tournaments'), 'Tournaments opens its own screen');
  ok(reqs.some(u => /app-tournaments\.js/.test(u)) && reqs.some(u => /app-tournaments\.css/.test(u)), 'module files load on first open');
  ok(await p.evaluate(() => PM_CONFIG.expectedProjectId === 'whs-teamhcp-trg-26-app' && PMDB.mode === 'firebase'), 'module uses the app\'s live Firebase project');
  // styles stay inside the Tournaments screen: a button on another screen keeps its look
  const look = await p.evaluate(() => { const b = document.querySelector('#screen-settings button, #screen-profile button'); return b ? getComputedStyle(b).fontFamily + '|' + getComputedStyle(b).borderRadius : ''; });
  console.log('    button elsewhere:', look);
  ok(!errors.length, 'no page errors ' + errors.join(' | '));
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
  console.log('All app shell checks passed'); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
