// Presentation only: menu, current-tab highlight, full-screen scoring, rankings card. No league data is changed here.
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

  // ---- Standings: player rankings are the first card in the awards grid ----
  // "View all" swaps the grid for the full sortable table. Both follow the same age choice.
  var section = document.getElementById('section-leaderboard');
  var grid = document.getElementById('award-spotlight-grid');
  var tablePanel = section.children[0];
  var cardsPanel = section.children[1];
  var ageButtons = document.getElementById('age-filter-buttons');
  var ageSelects = [];

  function ageSelect() {
    var sel = document.createElement('select');
    sel.setAttribute('aria-label', 'Age group');
    sel.className = 'bg-slate-900 border border-slate-700 rounded-lg px-2 text-white shrink-0';
    AGE_GROUPS.forEach(function (g) { sel.add(new Option(g.label, g.id)); });
    sel.addEventListener('change', function () {
      ageSelects.forEach(function (o) { o.value = sel.value; });
      setAgeGroupFilter(sel.value);
      fillCard();
    });
    ageSelects.push(sel);
    return sel;
  }

  function showTable(on) {
    tablePanel.classList.toggle('hidden', !on);
    cardsPanel.classList.toggle('hidden', on);
    window.scrollTo(0, 0);
  }

  var card = document.createElement('div');
  card.className = 'bg-slate-900/60 border border-slate-700 rounded-2xl p-5 shadow-xl';
  card.innerHTML =
    '<div class="flex items-center justify-between mb-2">' +
      '<div class="flex items-center gap-2"><span class="text-2xl">&#127992;</span><h3 class="text-base font-black text-white">Player Rankings</h3></div>' +
      '<button type="button" class="text-[11px] text-lime-400 font-bold hover:underline">View all</button>' +
    '</div>' +
    '<div class="age-slot flex items-center justify-between gap-2"><span class="text-[11px] text-slate-400">Ranked by Elo rating.</span></div>' +
    '<div class="ranking-body"></div>';
  card.querySelector('button').addEventListener('click', function () { showTable(true); });
  card.querySelector('.age-slot').appendChild(ageSelect());

  function elo(p) { return Math.round(p.elo); }

  function fillCard() {
    var age = window.state.activeAgeGroup;
    var list = window.state.computedPlayers.filter(function (p) { return p.matches > 0 && (age === 'all' || p.ageBracket === age); });
    var box = card.querySelector('.ranking-body');
    if (!list.length) {
      box.innerHTML = '<div class="text-xs text-slate-500 py-6 text-center">No games played in this age group yet</div>';
      return;
    }
    var leaders = list.filter(function (p) { return elo(p) === elo(list[0]); });
    var rest = list.slice(leaders.length, leaders.length + 10);
    box.innerHTML =
      '<div class="bg-gradient-to-r from-amber-500/20 to-lime-500/20 border border-amber-500/40 rounded-xl p-3 flex justify-between items-center gap-3 my-3">' +
        '<div><span class="text-[10px] font-bold text-amber-400 uppercase tracking-widest block"><i class="fa-solid fa-crown"></i> ' + (leaders.length > 1 ? 'Joint Leaders' : 'Current Leader') + '</span>' +
        '<span class="text-base font-black text-white">' + leaders.map(function (p) { return esc(p.name); }).join(', ') + '</span></div>' +
        '<span class="text-lime-400 font-mono font-black text-lg">' + elo(list[0]) + '</span>' +
      '</div>' +
      '<div class="space-y-1 mt-3">' + rest.map(function (p) {
        var rank = list.filter(function (o) { return elo(o) > elo(p); }).length + 1;
        return '<div class="flex justify-between text-xs py-1 border-b border-slate-700/40">' +
          '<span class="text-slate-300">' + rank + '. ' + esc(p.name) + ' <span class="text-slate-500">' + p.wins + '-' + p.losses + '</span></span>' +
          '<span class="text-lime-400 font-mono font-bold">' + elo(p) + '</span></div>';
      }).join('') + '</div>';
  }

  // The awards grid is redrawn after every load or save, so put the card back in front each time.
  function placeCard() {
    if (grid.firstElementChild === card) return;
    fillCard();
    grid.insertBefore(card, grid.firstElementChild);
  }

  cardsPanel.querySelector('h2').lastChild.textContent = ' Rankings & Awards';
  grid.className = 'grid grid-cols-1 min-[560px]:grid-cols-2 lg:grid-cols-3 gap-4';
  ageButtons.classList.add('hidden');
  ageButtons.parentNode.classList.remove('flex-col', 'sm:flex-row');
  ageButtons.parentNode.classList.add('items-center');
  ageButtons.parentNode.appendChild(ageSelect());
  var back = document.createElement('button');
  back.type = 'button';
  back.className = 'bg-slate-900 border border-slate-700 rounded-lg text-lime-400 font-bold text-sm px-4';
  back.innerHTML = '&larr; Back to rankings &amp; awards';
  back.addEventListener('click', function () { showTable(false); });
  tablePanel.insertBefore(back, tablePanel.firstChild);
  section.classList.remove('space-y-8');
  if (window.MutationObserver) new MutationObserver(placeCard).observe(grid, { childList: true });
  placeCard();
  showTable(false);
  // Tapping a menu tab always starts from the cards.
  document.querySelectorAll('.nav-btn').forEach(function (b) { b.addEventListener('click', function () { showTable(false); }); });

  syncHeight();
  syncTab();
})();
