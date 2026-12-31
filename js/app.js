function getPlayerName(id) {
  let p = window.state.players.find(x => x.id === id);
  return p ? p.name : 'Unknown';
}

function adjustWinnerScore(val) {
  let input = document.getElementById('winner-score');
  let curr = parseInt(input.value) || 21;
  let next = curr + val;
  if (next >= 21 && next <= 30) input.value = next;
}

function adjustLoserScore(val) {
  let input = document.getElementById('loser-score');
  let curr = parseInt(input.value) || 0;
  let next = curr + val;
  if (next >= 0 && next <= 29) input.value = next;
}

// Mirrors the server's rules (the server re-checks everything; this just gives instant feedback).
function parseWhole(v) {
  v = String(v === null || v === undefined ? '' : v).trim();
  return /^\d{1,3}$/.test(v) ? Number(v) : NaN;
}

function validateScores(win, lose) {
  if (isNaN(win) || isNaN(lose)) return 'Scores must be whole numbers.';
  if (win < 21 || win > 30) return 'The winner score must be between 21 and 30.';
  if (lose < 0 || lose > 29) return 'The runner-up score must be between 0 and 29.';
  if (win <= lose) return 'The winner score must be higher than the runner-up score.';
  return '';
}

function handleMatchSubmit(e) {
  e.preventDefault();
  let t1p1 = document.getElementById('t1p1').value, t1p2 = document.getElementById('t1p2').value;
  let t2p1 = document.getElementById('t2p1').value, t2p2 = document.getElementById('t2p2').value;
  let winnerPts = parseWhole(document.getElementById('winner-score').value);
  let loserPts = parseWhole(document.getElementById('loser-score').value);

  if ([t1p1, t1p2, t2p1, t2p2].some(v => !v)) { alert("Select all 4 players."); return Promise.resolve(false); }
  if (new Set([t1p1, t1p2, t2p1, t2p2]).size !== 4) { alert("All 4 players must be unique."); return Promise.resolve(false); }
  let problem = validateScores(winnerPts, loserPts);
  if (problem) { alert(problem); return Promise.resolve(false); }

  let n1 = [t1p1, t1p2].map(id => getPlayerName(id)).join(' & ');
  let n2 = [t2p1, t2p2].map(id => getPlayerName(id)).join(' & ');

  return runAction('addMatch', { team1: [t1p1, t1p2], team2: [t2p1, t2p2], scoreA: winnerPts, scoreB: loserPts, date: getLocalDateStr() })
    .then(function (res) {
      if (!res) return false;
      let banner = document.getElementById('submit-success-text');
      banner.textContent = '';
      let icon = document.createElement('i');
      icon.className = 'fa-solid fa-circle-check text-emerald-400';
      banner.appendChild(icon);
      banner.appendChild(document.createTextNode(' Recorded: ' + n1 + ' (' + winnerPts + ') - (' + loserPts + ') ' + n2));
      document.getElementById('submit-success-banner').classList.remove('hidden');
      document.getElementById('match-form').reset();
      document.getElementById('winner-score').value = 21;
      document.getElementById('loser-score').value = 0;
      showSavedOnButton();
      return true;
    });
}

// Confirms on the button itself; the short lock also absorbs an accidental second tap.
function showSavedOnButton() {
  let btn = document.querySelector('#match-form button[type="submit"]');
  let idle = btn.innerHTML;
  btn.innerHTML = '&#10003; Saved';
  btn.classList.add('saved');
  btn.disabled = true;
  setTimeout(() => {
    btn.classList.remove('saved');
    btn.disabled = false;
    btn.innerHTML = idle;
  }, 1500);
}

function editMatchScore(matchId) {
  if (!window.state.isAdmin) return Promise.resolve(false);
  let match = window.state.matches.find(m => m.id === matchId);
  if (!match) return Promise.resolve(false);

  let n1 = match.team1.map(id => getPlayerName(id)).join(' & ');
  let n2 = match.team2.map(id => getPlayerName(id)).join(' & ');
  let oldA = match.scores[0].a, oldB = match.scores[0].b;

  let newWinnerScore = prompt(`Editing Match:\n${n1} vs ${n2}\n\nEnter new WINNER score:`, oldA);
  if (newWinnerScore === null) return Promise.resolve(false);
  let newLoserScore = prompt(`Enter new RUNNER-UP score:`, oldB);
  if (newLoserScore === null) return Promise.resolve(false);

  let nextA = parseWhole(newWinnerScore), nextB = parseWhole(newLoserScore);
  let problem = validateScores(nextA, nextB);
  if (problem) { alert(problem + ' Nothing was changed.'); return Promise.resolve(false); }

  return runAction('editMatch', { id: match.id, scoreA: nextA, scoreB: nextB })
    .then(function (res) { if (res) alert("Match score updated!"); return !!res; });
}

function deleteMatch(matchId) {
  if (!window.state.isAdmin) return Promise.resolve(false);
  let match = window.state.matches.find(m => m.id === matchId);
  if (!match) return Promise.resolve(false);

  let n1 = match.team1.map(id => getPlayerName(id)).join(' & ');
  let n2 = match.team2.map(id => getPlayerName(id)).join(' & ');
  let s = match.scores[0];

  if (!confirm(`Delete this match?\n${match.date}: ${n1} (${s.a}) - (${s.b}) ${n2}`)) return Promise.resolve(false);

  return runAction('deleteMatch', { id: match.id })
    .then(function (res) { if (res) alert("Match deleted."); return !!res; });
}

function handleAddPlayer(e) {
  e.preventDefault();
  let input = document.getElementById('new-player-name'), name = input.value.trim();
  let bracketSelect = document.getElementById('new-player-age-bracket'), bracket = bracketSelect.value;
  if (!name || !bracket) return Promise.resolve(false);
  return runAction('addPlayer', { name: name, ageBracket: bracket })
    .then(function (res) {
      if (!res) return false;
      input.value = '';
      bracketSelect.value = '';
      alert(name + " added!");
      return true;
    });
}

function openEditPlayerModal(playerId) {
  let player = window.state.players.find(p => p.id === playerId);
  if (!player) return;

  document.getElementById('edit-player-id').value = player.id;
  document.getElementById('edit-player-name').value = player.name;
  document.getElementById('edit-player-bracket').value = player.ageBracket || "20-30";
  document.getElementById('edit-player-modal').classList.remove('hidden');
}

function toggleEditPlayerModal(show) {
  document.getElementById('edit-player-modal').classList.toggle('hidden', !show);
}

function handleEditPlayerSubmit(e) {
  e.preventDefault();
  let id = document.getElementById('edit-player-id').value;
  let name = document.getElementById('edit-player-name').value.trim();
  let bracket = document.getElementById('edit-player-bracket').value;
  return runAction('editPlayer', { id: id, name: name, ageBracket: bracket })
    .then(function (res) { if (res) toggleEditPlayerModal(false); return !!res; });
}

function changeHistoryPage(direction) {
  window.state.historyPage += direction;
  renderNightLogModalContent();
}

function jumpToDate(dateStr) {
  if (!dateStr) return;
  let matches = [...window.state.matches].reverse();
  let index = matches.findIndex(m => m.date === dateStr);
  if (index !== -1) {
    window.state.historyPage = Math.floor(index / window.state.historyPageSize) + 1;
    renderNightLogModalContent();
  } else {
    alert("No matches found on date: " + dateStr);
  }
}

function switchTab(tabId) {
  ['leaderboard', 'record', 'profiles', 'awards', 'manage'].forEach(t => {
    let el = document.getElementById('section-' + t);
    if (el) el.classList.toggle('hidden', t !== tabId);
  });
}

function lockAdmin() {
  window.state.isAdmin = false;
  window.state.adminPass = null;
  document.querySelectorAll('.admin-only').forEach(el => el.classList.add('hidden'));
  document.getElementById('badge-view-mode').innerText = "Public View";
  document.getElementById('badge-view-mode').className = "px-2 py-0.5 rounded-full text-[10px] font-bold border bg-slate-800 text-slate-400 border-slate-700";
  document.getElementById('btn-auth-toggle').innerText = "Admin";
  switchTab('leaderboard');
  renderNightLogModalContent();
}

function handleAuthToggle() {
  if (!window.state.isAdmin) {
    document.getElementById('login-modal').classList.remove('hidden');
  } else {
    lockAdmin();
  }
}

function toggleLoginModal(show) {
  document.getElementById('login-modal').classList.toggle('hidden', !show);
}

function toggleNightLogModal(show) {
  document.getElementById('night-log-modal').classList.toggle('hidden', !show);
  if (show) renderNightLogModalContent();
}

// The passcode is checked by the server, never in this page. It is kept in memory only (not saved
// anywhere) and sent with each change; leaving admin mode or reloading the page forgets it.
function handleAdminLogin(e) {
  e.preventDefault();
  let input = document.getElementById('admin-pass-input');
  let pass = input.value;
  if (window.state.saving) return Promise.resolve(false);
  window.state.saving = true;
  setSavingUi(true, 'Checking...');
  return callApi('/login', { passcode: pass })
    .then(function () {
      window.state.saving = false;
      setSavingUi(false);
      window.state.isAdmin = true;
      window.state.adminPass = pass;
      input.value = '';
      toggleLoginModal(false);
      document.querySelectorAll('.admin-only').forEach(el => el.classList.remove('hidden'));
      document.getElementById('badge-view-mode').innerText = "Admin Mode";
      document.getElementById('badge-view-mode').className = "px-2 py-0.5 rounded-full text-[10px] font-bold border bg-emerald-950 text-emerald-400 border-emerald-800";
      document.getElementById('btn-auth-toggle').innerText = "Exit Admin";
      switchTab('record');
      renderNightLogModalContent();
      resetInactivityTimer();
      return true;
    })
    .catch(function (err) {
      window.state.saving = false;
      setSavingUi(false);
      alert(err && err.status === 401 ? "Incorrect passcode!" : friendlyError(err));
      return false;
    });
}

// A shared tablet left on another page returns to scoring after 5 idle minutes.
// It never clears the form: a half-entered game stays exactly as it was.
var IDLE_RETURN_MS = 5 * 60 * 1000;
var inactivityTimer;
function resetInactivityTimer() {
  clearTimeout(inactivityTimer);
  if (window.state.isAdmin) inactivityTimer = setTimeout(() => switchTab('record'), IDLE_RETURN_MS);
}
['click', 'touchstart', 'mousemove', 'keydown', 'scroll'].forEach(evt => window.addEventListener(evt, resetInactivityTimer));

window.onload = initData;
