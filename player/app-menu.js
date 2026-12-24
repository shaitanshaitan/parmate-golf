// Parmate player app — hamburger menu overlay
// Loaded by index.html with a plain <script src> at its original spot (no defer/async/module).


// ── Hamburger Menu: true overlay over the current screen (blurred behind) ──
function setMenuLang(lang){ if(typeof setLang==='function') setLang(lang); syncMenuLang(); }
function syncMenuLang(){ var cur='en'; try{ cur=_lang||'en'; }catch(e){} var opts=document.querySelectorAll('#menuOverlay .menu-lang-opt'); opts.forEach(function(b){ b.classList.toggle('active', b.getAttribute('data-lang')===cur); }); }
function openMenu(){
  var ov=document.getElementById('menuOverlay'); if(!ov) return;
  renderMenu(ov);
  syncMenuLang();
  // force reflow so the slide/blur transition runs
  ov.style.display='block'; void ov.offsetWidth;
  ov.classList.add('open'); ov.setAttribute('aria-hidden','false');
}
function closeMenu(){
  var ov=document.getElementById('menuOverlay'); if(!ov) return;
  ov.classList.remove('open'); ov.setAttribute('aria-hidden','true');
  setTimeout(function(){ if(!ov.classList.contains('open')) ov.style.display='none'; }, 320);
}
function menuSignOut(){ closeMenu(); if(typeof doSignOut==="function") doSignOut(); else if(window._fbAuth) window._fbAuth.signOut(); }

// ── Edit Courses (Pro only) ──────────────────────────────────────────────
function openEditCourses(){
  closeMenu();
  if (typeof isProUser === 'function' && !isProUser()) {
    if (typeof showToast === 'function') showToast('Editing courses is a Pro feature — upgrade to edit the shared course database.', 'error');
    return;
  }
  showScreen('editcourses');
  renderEditCoursesList();
}

function renderEditCoursesList(filter){
  var listEl = document.getElementById('ec_courseList');
  if (!listEl) return;
  var courses = (typeof _sharedCourses !== 'undefined' && Array.isArray(_sharedCourses)) ? _sharedCourses.slice() : [];
  var f = (filter || '').trim().toLowerCase();
  if (f) courses = courses.filter(function(c){ return (c.name||'').toLowerCase().indexOf(f) >= 0 || (c.city||'').toLowerCase().indexOf(f) >= 0; });
  courses.sort(function(a,b){ return (a.name||'').localeCompare(b.name||''); });
  if (!courses.length) {
    listEl.innerHTML = '<div class="ec-empty">' + (f ? 'No courses match \u201c' + f + '\u201d.' : 'No courses in the database yet.') + '</div>';
    return;
  }
  listEl.innerHTML = courses.map(function(c){
    var loopCount = Array.isArray(c.loops) ? c.loops.length : 1;
    var hasWomen = Array.isArray(c.loops) ? c.loops.some(function(l){ return Array.isArray(l.women) && l.women.length; }) : (Array.isArray(c.women) && c.women.length);
    var meta = [];
    if (c.city) meta.push(c.city);
    meta.push(loopCount + (loopCount === 1 ? ' loop' : ' loops'));
    if (hasWomen) meta.push('women\u2019s tees');
    var safeId = (c._docId || '').replace(/"/g, '');
    return '<div class="ec-course-row" data-docid="' + safeId + '" onclick="ecPickCourse(\'' + safeId + '\')">' +
             '<div class="ec-course-main">' +
               '<div class="ec-course-name">' + (c.name || 'Unnamed course') + '</div>' +
               '<div class="ec-course-meta">' + meta.join(' \u00b7 ') + '</div>' +
             '</div>' +
             '<span class="ec-course-chevron">\u203a</span>' +
           '</div>';
  }).join('');
}

function ecPickCourse(docId){
  var course = (typeof _sharedCourses !== 'undefined')
    ? _sharedCourses.find(function(c){ return c._docId === docId; }) : null;
  if (!course) { if (typeof showToast === 'function') showToast('Course not found.', 'error'); return; }
  if (typeof acStartEdit === 'function') acStartEdit(course);
}
function renderMenu(ov){
  var nm=ov.querySelector('.menu-user-name');
  if(nm) nm.textContent=(typeof _profile!=='undefined' && _profile && _profile.displayName) ? _profile.displayName : 'Your profile';
  var _mav=ov.querySelector('.menu-avatar-wrap img');
  if(_mav){ var _MAV=(typeof AVATARS!=='undefined')?AVATARS:{}; _mav.src=(typeof _profile!=='undefined'&&_profile)?(_profile.avatarUrl||(_profile.avatarId&&_MAV[_profile.avatarId])||'icons/home-crown.png'):'icons/home-crown.png'; }
  var tier=ov.querySelector('.menu-account-tier');
  if(tier) tier.textContent=(typeof _profile!=='undefined' && _profile && _profile.tier) ? _profile.tier : 'Free account';
  var go=function(target){
    if(target==='legal'){ closeMenu(); if(typeof openLegal==='function') openLegal(); else if(typeof showToast==='function') showToast('Coming soon'); return; }
    if(target==='join'){ closeMenu(); if(typeof openJoinMatch==='function') openJoinMatch(); else if(typeof showToast==='function') showToast('Coming soon'); return; }
    if(target==='buddies'){ closeMenu(); if(typeof openBuddySearch==='function') openBuddySearch(); else if(typeof showToast==='function') showToast('Coming soon'); return; }
    if(target==='messages'){ closeMenu(); if(typeof openInbox==='function') openInbox(); return; }
    if(document.getElementById('screen-'+target)){ showScreen(target); closeMenu(); }
    else if(typeof showToast==='function'){ showToast('Coming soon'); }
  };
  // Show + wire the Pro-only "Edit Courses" item by ID (kept out of the
  // index-based `targets` mapping so inserting it doesn't shift the others).
  var editCoursesItem = ov.querySelector('#menuItemEditCourses');
  var isPro = (typeof isProUser === 'function') && isProUser();
  if (editCoursesItem) {
    editCoursesItem.style.display = isPro ? 'flex' : 'none';
    editCoursesItem.onclick = function(){ openEditCourses(); };
  }
  // Tournaments: wired by ID and skipped in the position count, like Edit Courses
  var tmItem = ov.querySelector('#menuItemTournaments');
  if (tmItem) tmItem.onclick = function(){ closeMenu(); openTournaments(); };
  var targets=['profile','editprofile','settings','legal','buddies','messages','join','faq'];
  ov.querySelectorAll('.menu-item:not(#menuItemEditCourses):not(#menuItemTournaments)').forEach(function(it,idx){ it.onclick=function(){ go(targets[idx]); }; });
}




// ── Tournaments (groups and monthly events) ─────────────────────────────────
// The module (app-tournaments.js + .css, generated from manager/) loads only the first time a player opens it,
// so players who never use Tournaments load nothing extra and read no group data.
var _tmLoading = null;
function loadTournaments(){
  if (window.PMTournaments) return Promise.resolve();
  if (_tmLoading) return _tmLoading;
  var V = '20261224b';
  _tmLoading = new Promise(function(resolve, reject){
    var css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'app-tournaments.css?v=' + V; document.head.appendChild(css);
    window.PM_COURSES_URL = 'tournament-courses.json?v=' + V;
    var s = document.createElement('script'); s.src = 'app-tournaments.js?v=' + V;
    s.onload = function(){ resolve(); };
    s.onerror = function(){ _tmLoading = null; reject(new Error('Tournaments could not load. Check your connection and try again.')); };
    document.body.appendChild(s);
  });
  return _tmLoading;
}
/** Open Tournaments; link = {gid, eid} from an invitation, or nothing for the group list. */
function openTournaments(link){
  var root = document.getElementById('tmRoot'); if (!root) return;
  if (!window.PMTournaments) {
    window.PM_HOST = {
      root: function(){ return root; },
      scroller: function(){ return root; },
      link: link || null,
      leave: function(){ if (typeof screenBack === 'function') screenBack(); else showScreen('home'); }
    };
    root.innerHTML = '<p style="padding:24px;color:#555">Loading\u2026</p>';
  }
  showScreen('tournaments');
  try { history.replaceState({ screen: 'tournaments', tm: link ? 'ev/' + link.gid + '/' + link.eid : 't' }, ''); } catch(e){}
  var first = !window.PMTournaments;   // the first load starts on its own, with PM_HOST.link
  loadTournaments().then(function(){ if (!first) window.PMTournaments.open(link || null); })
    .catch(function(e){ root.innerHTML = ''; if (typeof showToast === 'function') showToast(e.message, 'error'); });
}
function stopTournaments(){ if (window.PMTournaments) { try { window.PMTournaments.stop(); } catch(e){} } }
