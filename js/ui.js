// Presentation only: menu, current-tab highlight, full-screen scoring. No league data is changed here.
(function () {
  var TABS = ['leaderboard', 'record', 'profiles', 'awards', 'manage'];
  var body = document.body;
  var menuBtn = document.getElementById('btn-menu');
  var banner = document.getElementById('submit-success-banner');
  var pickers = ['t1p1', 't1p2', 't2p1', 't2p2'].map(function (id) { return document.getElementById(id); });
  var bannerTimer;

  function setMenu(open) {
    body.classList.toggle('menu-open', open);
    menuBtn.setAttribute('aria-expanded', String(open));
  }

  // switchTab() shows one section and hides the rest; follow whichever is visible.
  function syncTab() {
    var current = TABS.filter(function (t) { return !document.getElementById('section-' + t).classList.contains('hidden'); })[0];
    var scoring = current === 'record';
    if (scoring !== body.classList.contains('scoring')) window.scrollTo(0, 0);
    body.classList.toggle('scoring', scoring);
    setMenu(false);
    document.querySelectorAll('.nav-btn').forEach(function (b) {
      if ((b.getAttribute('onclick') || '').indexOf("'" + current + "'") !== -1) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });
  }

  // Real visible height: on older tablet browsers 100vh includes the address bar.
  // Skipped while typing, so the on-screen keyboard does not squash the form.
  function syncHeight() {
    var el = document.activeElement;
    if (el && el.tagName === 'INPUT') return;
    document.documentElement.style.setProperty('--app-h', window.innerHeight + 'px');
  }

  // Grey out players already picked in another box, so nobody can be chosen twice.
  function syncPickers() {
    pickers.forEach(function (sel) {
      var taken = pickers.filter(function (o) { return o !== sel && o.value; }).map(function (o) { return o.value; });
      Array.prototype.forEach.call(sel.options, function (opt) { opt.disabled = !!opt.value && taken.indexOf(opt.value) !== -1; });
    });
  }

  menuBtn.addEventListener('click', function (e) { e.stopPropagation(); setMenu(!body.classList.contains('menu-open')); });
  document.addEventListener('click', function () { setMenu(false); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') setMenu(false); });
  pickers.forEach(function (sel) {
    ['focus', 'change', 'touchstart', 'mousedown'].forEach(function (evt) { sel.addEventListener(evt, syncPickers); });
  });
  window.addEventListener('resize', syncHeight);
  document.addEventListener('focusout', function () { setTimeout(syncHeight, 300); });

  if (window.MutationObserver) {
    var tabs = new MutationObserver(syncTab);
    TABS.forEach(function (t) { tabs.observe(document.getElementById('section-' + t), { attributes: true, attributeFilter: ['class'] }); });
    // The "Recorded" message closes itself after 8 seconds.
    new MutationObserver(function () {
      clearTimeout(bannerTimer);
      if (!banner.classList.contains('hidden')) bannerTimer = setTimeout(function () { banner.classList.add('hidden'); }, 8000);
    }).observe(banner, { attributes: true, childList: true, subtree: true });
  }
  syncHeight();
  syncTab();
})();
