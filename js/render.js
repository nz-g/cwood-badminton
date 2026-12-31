function refreshAllViews() {
  recalculateAllStats();
  renderAwardSpotlight();
  renderAgeFilterButtons();
  renderAgeLeaderboard();
  renderAwardsPage();
  renderPlayerDirectory();
  renderManageTab();
  renderNightLogModalContent();
  populateDropdowns();
}

function esc(v) {
  return String(v === null || v === undefined ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// A player only "counts" for an award once they have actually earned something in it.
function awardEligible(awardId, p) {
  if (!p || p.matches === 0) return false;
  if (awardId === 'mvp') return true;
  if (awardId === 'iron') return true;
  if (awardId === 'social') return p.uniquePartners > 0;
  if (awardId === 'underdog') return p.upsetWins > 0;
  if (awardId === 'streak') return p.maxStreak > 0;
  if (awardId === 'improved') return p.elo - INITIAL_ELO > 0;
  return true;
}

// Everyone tied for the lead (not just whoever is first on the roster), plus the next runners-up.
function getAwardLeaders(awardId) {
  let list = (window.state.computedRankings[awardId] || []).filter(p => awardEligible(awardId, p));
  if (!list.length) return { leaders: [], value: null, runnersUp: [] };
  let value = getStatValForAward(awardId, list[0]);
  let leaders = list.filter(p => getStatValForAward(awardId, p) === value);
  let runnersUp = list.filter(p => leaders.indexOf(p) === -1).slice(0, 10);
  return { leaders: leaders, value: value, runnersUp: runnersUp };
}

// Competition ranking: players level on the stat share a rank; players with nothing earned show "-".
function awardRank(awardId, p) {
  if (!awardEligible(awardId, p)) return '-';
  let v = getStatValForAward(awardId, p);
  let ahead = (window.state.computedRankings[awardId] || []).filter(x => awardEligible(awardId, x) && getStatValForAward(awardId, x) > v).length;
  return String(ahead + 1);
}

function getStatValForAward(awardId, p) {
  if (!p) return 0;
  if (awardId === 'mvp') return Math.round(p.elo);
  if (awardId === 'social') return p.uniquePartners;
  if (awardId === 'iron') return p.matches;
  if (awardId === 'underdog') return p.upsetWins;
  if (awardId === 'streak') return p.maxStreak;
  if (awardId === 'improved') return Math.round(p.elo - INITIAL_ELO);
  return 0;
}

function renderAwardSpotlight() {
  let html = '';
  AWARDS_LIST.forEach(aw => {
    let info = getAwardLeaders(aw.id);
    let leaderNames = info.leaders.length ? info.leaders.map(p => esc(p.name)).join(', ') : 'No leader yet';
    let topVal = info.leaders.length ? info.value : '-';
    let label = info.leaders.length > 1 ? 'Joint Leaders' : 'Current Leader';

    let nextTenHtml = '';
    info.runnersUp.forEach(p => {
      nextTenHtml += `<div class="flex justify-between text-xs py-1 border-b border-slate-700/40">
        <span class="text-slate-300">${esc(p.name)}</span>
        <span class="text-lime-400 font-mono font-bold">${getStatValForAward(aw.id, p)}</span>
      </div>`;
    });

    html += `<div class="bg-slate-900/60 border border-slate-700 rounded-2xl p-5 space-y-4 shadow-xl flex flex-col justify-between">
      <div>
        <div class="flex items-center justify-between mb-2">
          <div class="flex items-center gap-2 cursor-pointer group" onclick="switchTab('awards')">
            <span class="text-2xl">${aw.icon}</span>
            <h3 class="text-base font-black text-white group-hover:text-lime-400 transition-colors">${aw.title}</h3>
          </div>
          <button onclick="switchTab('awards')" class="text-[11px] text-lime-400 font-bold hover:underline">View all</button>
        </div>
        <p class="text-[11px] text-slate-400">${aw.desc}</p>

        <div class="bg-gradient-to-r from-amber-500/20 to-lime-500/20 border border-amber-500/40 rounded-xl p-3 flex justify-between items-center gap-3 my-3">
          <div>
            <span class="text-[10px] font-bold text-amber-400 uppercase tracking-widest block"><i class="fa-solid fa-crown"></i> ${label}</span>
            <span class="text-base font-black text-white">${leaderNames}</span>
          </div>
          <span class="text-lime-400 font-mono font-black text-lg">${topVal}</span>
        </div>

        <div class="space-y-1 mt-3">
          <div class="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">Runner-Ups (Top 10)</div>
          ${nextTenHtml || '<div class="text-xs text-slate-500 py-2 text-center">No other ranked players yet</div>'}
        </div>
      </div>
    </div>`;
  });
  document.getElementById('award-spotlight-grid').innerHTML = html;
}

function renderAgeFilterButtons() {
  let html = '';
  AGE_GROUPS.forEach(g => {
    let active = window.state.activeAgeGroup === g.id;
    html += `<button onclick="setAgeGroupFilter('${g.id}')" class="px-3 py-1 rounded-lg text-xs font-bold border transition-all ${active ? 'bg-lime-400 text-slate-950 border-lime-400' : 'bg-slate-900 text-slate-400 border-slate-700 hover:text-white'}">${g.label}</button>`;
  });
  document.getElementById('age-filter-buttons').innerHTML = html;
}

function setAgeGroupFilter(groupId) {
  window.state.activeAgeGroup = groupId;
  renderAgeFilterButtons();
  renderAgeLeaderboard();
}

function setLeaderboardSort(field) {
  if (window.state.sortField === field) {
    window.state.sortAsc = !window.state.sortAsc;
  } else {
    window.state.sortField = field;
    window.state.sortAsc = false;
  }
  renderAgeLeaderboard();
}

function updateSortIcons() {
  ['elo', 'wins', 'losses'].forEach(f => {
    var el = document.getElementById('sort-icon-' + f);
    if (!el) return;
    if (window.state.sortField === f) {
      el.textContent = window.state.sortAsc ? '↑' : '↓';
      el.className = 'text-[10px] text-lime-400';
    } else {
      el.textContent = '';
      el.className = 'text-[10px] text-slate-500';
    }
  });
}

function renderAgeLeaderboard() {
  let filtered = [...window.state.computedPlayers];
  let curr = window.state.activeAgeGroup;

  if (curr !== 'all') {
    filtered = filtered.filter(p => p.ageBracket === curr);
  }

  let field = window.state.sortField || 'elo';
  let dir = window.state.sortAsc ? 1 : -1;

  filtered.sort((a, b) => {
    let diff = (a[field] - b[field]) * dir;
    if (diff !== 0) return diff;
    if (field !== 'elo') {
      let eloDiff = (b.elo - a.elo);
      if (eloDiff !== 0) return eloDiff;
    }
    return a.name.localeCompare(b.name);
  });

  updateSortIcons();

  let html = '';
  filtered.forEach((p, idx) => {
    html += `<tr class="hover:bg-slate-700/30">
      <td class="py-3 px-4 text-center font-bold text-slate-400">${idx + 1}</td>
      <td class="py-3 px-4 font-bold text-white">${esc(p.name)}</td>
      <td class="py-3 px-4 text-center text-slate-400 font-mono">${esc(p.ageBracket || 'N/A')}</td>
      <td class="py-3 px-4 text-center font-mono font-bold text-lime-400">${Math.round(p.elo)}</td>
      <td class="py-3 px-4 text-center text-slate-300">${p.matches}</td>
      <td class="py-3 px-4 text-center text-slate-300">${p.wins} - ${p.losses}</td>
    </tr>`;
  });
  document.getElementById('age-leaderboard-body').innerHTML = html || '<tr><td colspan="6" class="text-center py-6 text-slate-500">No players registered in this age bracket yet.</td></tr>';
}

function renderAwardsPage() {
  let ranks = window.state.computedRankings;
  let html = '';
  AWARDS_LIST.forEach(aw => {
    let listHtml = '';
    (ranks[aw.id] || []).filter(p => awardEligible(aw.id, p)).forEach(p => {
      listHtml += `<div class="flex justify-between text-xs py-1.5 border-b border-slate-700/40">
          <span class="text-slate-200 font-semibold">${awardRank(aw.id, p)}. ${esc(p.name)}</span>
          <span class="text-lime-400 font-mono font-bold">${getStatValForAward(aw.id, p)}</span>
        </div>`;
    });
    html += `<div class="bg-slate-800 border border-slate-700 rounded-2xl p-6 space-y-4 shadow-xl flex flex-col justify-between">
      <div>
        <div class="text-3xl">${aw.icon}</div>
        <h3 class="text-xl font-black text-white mt-1">${aw.title}</h3>
        <p class="text-xs text-slate-400 leading-relaxed">${aw.desc}</p>
        <div class="mt-4 space-y-1 bg-slate-900/50 p-3 rounded-xl border border-slate-700/60 max-h-60 overflow-y-auto">${listHtml || '<div class="text-xs text-slate-500">No data yet</div>'}</div>
      </div>
    </div>`;
  });
  document.getElementById('awards-grid').innerHTML = html;
}

function renderPlayerDirectory() {
  let sortedByName = [...window.state.computedPlayers].sort((a, b) => a.name.localeCompare(b.name));
  let ranks = window.state.computedRankings;

  let html = '';
  sortedByName.forEach(p => {
    let getRank = (cat) => awardRank(cat, p);
    html += `<div class="bg-slate-900/60 p-4 rounded-xl border border-slate-700 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
      <div>
        <h4 class="font-bold text-white text-base">${esc(p.name)}</h4>
        <p class="text-xs text-slate-400">Elo: <strong class="text-lime-400">${Math.round(p.elo)}</strong> | Record: ${p.wins}-${p.losses} (${Math.round(p.winRate * 100)}%)</p>
      </div>
      <div class="flex flex-wrap gap-2 text-[11px]">
        <span class="bg-slate-800 px-2.5 py-1 rounded border border-slate-700">MVP: <strong>${getRank('mvp')}</strong></span>
        <span class="bg-slate-800 px-2.5 py-1 rounded border border-slate-700">Social: <strong>${getRank('social')}</strong></span>
        <span class="bg-slate-800 px-2.5 py-1 rounded border border-slate-700">Iron: <strong>${getRank('iron')}</strong></span>
        <span class="bg-slate-800 px-2.5 py-1 rounded border border-slate-700">Underdog: <strong>${getRank('underdog')}</strong></span>
      </div>
    </div>`;
  });
  document.getElementById('all-players-directory').innerHTML = html;
}

function populateDropdowns() {
  let sortedPlayers = [...window.state.players].sort((a, b) => a.name.localeCompare(b.name));
  ['t1p1', 't1p2', 't2p1', 't2p2'].forEach((id, idx) => {
    let el = document.getElementById(id);
    let placeholderNum = (idx % 2 === 0) ? '1' : '2';
    if (el) {
      el.innerHTML = `<option value="">Select Player ${placeholderNum}</option>` + sortedPlayers.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('');
    }
  });
}

function renderNightLogModalContent() {
  let matches = [...window.state.matches].reverse();
  let pageSize = window.state.historyPageSize;
  let totalPages = Math.ceil(matches.length / pageSize) || 1;
  if (window.state.historyPage > totalPages) window.state.historyPage = totalPages;
  if (window.state.historyPage < 1) window.state.historyPage = 1;

  let start = (window.state.historyPage - 1) * pageSize;
  let paginated = matches.slice(start, start + pageSize);

  let listHtml = '';
  paginated.forEach(m => {
    let n1 = m.team1.map(id => getPlayerName(id)).join(' & ');
    let n2 = m.team2.map(id => getPlayerName(id)).join(' & ');
    let s = m.scores[0];

    let adminBtns = window.state.isAdmin
      ? `<div class="flex items-center gap-1.5">
           <button onclick="editMatchScore('${esc(m.id)}')" class="bg-slate-800 hover:bg-slate-700 text-lime-400 border border-slate-700 font-bold px-2.5 py-1 rounded text-[11px]"><i class="fa-solid fa-pen-to-square"></i> Edit</button>
           <button onclick="deleteMatch('${esc(m.id)}')" class="bg-slate-800 hover:bg-rose-950 text-rose-400 border border-slate-700 hover:border-rose-800 font-bold px-2.5 py-1 rounded text-[11px]"><i class="fa-solid fa-trash"></i> Delete</button>
         </div>`
      : '';

    listHtml += `<div class="bg-slate-900 p-3 rounded-xl border border-slate-700 flex justify-between items-center text-xs gap-2">
      <div>
        <span class="text-lime-400 font-mono font-bold mr-2"><i class="fa-regular fa-calendar"></i> ${esc(m.date)}</span>
        <strong class="text-white">${esc(n1)} (${s.a}) - (${s.b}) ${esc(n2)}</strong>
      </div>
      ${adminBtns}
    </div>`;
  });
  document.getElementById('night-log-list').innerHTML = listHtml || '<div class="text-xs text-slate-500 text-center py-6">No matches logged yet.</div>';

  let pagingBtns = `<button onclick="changeHistoryPage(-1)" ${window.state.historyPage === 1 ? 'disabled class="opacity-50 cursor-not-allowed bg-slate-800 text-slate-500 border border-slate-700 px-2.5 py-1 rounded text-xs"' : 'class="bg-slate-800 hover:bg-slate-700 text-white border border-slate-600 px-2.5 py-1 rounded text-xs font-bold"'}>&larr; Prev</button>
    <span class="text-xs text-slate-300 px-1 font-mono">Page ${window.state.historyPage} of ${totalPages}</span>
    <button onclick="changeHistoryPage(1)" ${window.state.historyPage === totalPages ? 'disabled class="opacity-50 cursor-not-allowed bg-slate-800 text-slate-500 border border-slate-700 px-2.5 py-1 rounded text-xs"' : 'class="bg-slate-800 hover:bg-slate-700 text-white border border-slate-600 px-2.5 py-1 rounded text-xs font-bold"'}>Next &rarr;</button>`;

  document.getElementById('history-pagination-top').innerHTML = pagingBtns;
  document.getElementById('history-pagination-bottom').innerText = matches.length ? `Showing ${start + 1}-${Math.min(start + pageSize, matches.length)} of ${matches.length} matches` : '0 matches';
}

function renderManageTab() {
  let rosterHtml = '';
  window.state.players.forEach(p => {
    rosterHtml += `<div class="flex items-center justify-between bg-slate-900 p-2.5 rounded-lg border border-slate-700 text-xs">
      <span class="font-bold text-white">${esc(p.name)} <span class="text-slate-500 font-normal">(${esc(p.ageBracket || 'N/A')})</span></span>
      <button onclick="openEditPlayerModal('${esc(p.id)}')" class="bg-slate-800 hover:bg-slate-700 text-lime-400 border border-slate-700 font-bold px-2 py-0.5 rounded text-[11px]">
        <i class="fa-solid fa-pen"></i> Edit
      </button>
    </div>`;
  });
  document.getElementById('manage-roster-list').innerHTML = rosterHtml;

  let historyHtml = '';
  [...window.state.matches].reverse().forEach(m => {
    let n1 = m.team1.map(id => getPlayerName(id)).join(' & ');
    let n2 = m.team2.map(id => getPlayerName(id)).join(' & ');
    let s = m.scores[0];

    historyHtml += `<div class="bg-slate-900 p-3 rounded-xl border border-slate-700 flex justify-between items-center text-xs gap-2">
      <div>
        <strong>${esc(n1)} (${s.a}) - (${s.b}) ${esc(n2)}</strong>
        <div class="text-[11px] text-slate-400">${esc(m.date)}</div>
      </div>
      <div class="flex items-center gap-1.5">
        <button onclick="editMatchScore('${esc(m.id)}')" class="bg-slate-800 hover:bg-slate-700 text-lime-400 border border-slate-700 font-bold px-2.5 py-1 rounded text-[11px]">
          <i class="fa-solid fa-pen-to-square"></i> Edit
        </button>
        <button onclick="deleteMatch('${esc(m.id)}')" class="bg-slate-800 hover:bg-rose-950 text-rose-400 border border-slate-700 hover:border-rose-800 font-bold px-2.5 py-1 rounded text-[11px]">
          <i class="fa-solid fa-trash"></i> Delete
        </button>
      </div>
    </div>`;
  });
  document.getElementById('manage-history-list').innerHTML = historyHtml || '<div class="text-xs text-slate-500 text-center py-4">No matches recorded.</div>';
}
