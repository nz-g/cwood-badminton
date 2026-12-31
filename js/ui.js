// Presentation only: menu, current-tab highlight, full-screen scoring, compact standings. No league data is changed here.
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

  // ---- Compact standings: top few players, a "Show all" button, and one age dropdown ----
  var TOP = 5;
  var showAll = false;
  var rows = document.getElementById('age-leaderboard-body');
  var ageButtons = document.getElementById('age-filter-buttons');

  var ageSelect = document.createElement('select');
  ageSelect.setAttribute('aria-label', 'Age group');
  ageSelect.className = 'bg-slate-900 border border-slate-700 rounded-lg px-3 text-white shrink-0';
  AGE_GROUPS.forEach(function (g) { ageSelect.add(new Option(g.label, g.id)); });
  ageSelect.addEventListener('change', function () { showAll = false; setAgeGroupFilter(ageSelect.value); });
  ageButtons.classList.add('hidden');
  ageButtons.parentNode.classList.remove('flex-col', 'sm:flex-row');
  ageButtons.parentNode.classList.add('items-center');
  ageButtons.parentNode.appendChild(ageSelect);

  var moreBtn = document.createElement('button');
  moreBtn.type = 'button';
  moreBtn.className = 'w-full bg-slate-900 border border-slate-700 rounded-lg text-lime-400 font-bold text-sm !mt-2';
  moreBtn.addEventListener('click', function () { showAll = !showAll; compactRows(); });
  rows.closest('table').parentNode.insertAdjacentElement('afterend', moreBtn);

  // Wide screens: rankings on the left, awards on the right, so both show without scrolling.
  // (A wrapper, because the section itself is shown and hidden by switchTab.)
  var section = document.getElementById('section-leaderboard');
  var columns = document.createElement('div');
  columns.className = 'space-y-8 min-[900px]:space-y-0 min-[900px]:grid min-[900px]:grid-cols-2 min-[900px]:gap-4 min-[900px]:items-start';
  while (section.firstElementChild) columns.appendChild(section.firstElementChild);
  section.appendChild(columns);
  Array.prototype.forEach.call(columns.children, function (card) { card.classList.add('min-w-0'); });
  document.getElementById('award-spotlight-grid').className = 'grid grid-cols-1 md:grid-cols-2 min-[900px]:grid-cols-1 xl:grid-cols-2 gap-4';

  // Half-width table: tighter cells, and no age column until there is room (the dropdown covers it).
  function fitCells(tr) {
    Array.prototype.forEach.call(tr.cells, function (cell, i) {
      cell.classList.add('min-[900px]:!px-2');
      if (i === 2 && tr.cells.length > 1) cell.classList.add('min-[900px]:max-xl:hidden');
    });
  }
  fitCells(rows.closest('table').tHead.rows[0]);

  function compactRows() {
    var all = rows.querySelectorAll('tr');
    all.forEach(function (tr, i) {
      tr.classList.toggle('hidden', !showAll && i >= TOP);
      Array.prototype.forEach.call(tr.cells, function (td) { td.classList.add('!py-2'); });
      fitCells(tr);
    });
    moreBtn.classList.toggle('hidden', all.length <= TOP);
    moreBtn.textContent = showAll ? 'Show top ' + TOP + ' only' : 'Show all ' + all.length + ' players';
    moreBtn.setAttribute('aria-expanded', String(showAll));
  }
  // The table is redrawn after every save, sort or filter; shorten it again each time.
  if (window.MutationObserver) new MutationObserver(compactRows).observe(rows, { childList: true });
  compactRows();

  syncHeight();
  syncTab();
})();
