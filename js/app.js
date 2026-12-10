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

function handleMatchSubmit(e) {
  e.preventDefault();
  let t1p1 = document.getElementById('t1p1').value, t1p2 = document.getElementById('t1p2').value;
  let t2p1 = document.getElementById('t2p1').value, t2p2 = document.getElementById('t2p2').value;
  let winnerPts = parseInt(document.getElementById('winner-score').value) || 21;
  let loserPts = parseInt(document.getElementById('loser-score').value) || 0;

  if ([t1p1, t1p2, t2p1, t2p2].some(v => !v)) { alert("Select all 4 players."); return; }
  if (new Set([t1p1, t1p2, t2p1, t2p2]).size !== 4) { alert("All 4 players must be unique."); return; }

  let newMatch = {
    id: 'm_' + Date.now(),
    date: getLocalDateStr(),
    type: 'doubles',
    team1: [t1p1, t1p2],
    team2: [t2p1, t2p2],
    scores: [{ a: winnerPts, b: loserPts }]
  };

  window.state.matches.push(newMatch);

  let n1 = newMatch.team1.map(id => getPlayerName(id)).join(' & ');
  let n2 = newMatch.team2.map(id => getPlayerName(id)).join(' & ');

  commitToGitHub(
    { players: window.state.players, matches: window.state.matches },
    function() {
      document.getElementById('submit-success-text').innerHTML = `<i class="fa-solid fa-circle-check text-emerald-400"></i> Recorded: ${n1} (${winnerPts}) - (${loserPts}) ${n2}`;
      document.getElementById('submit-success-banner').classList.remove('hidden');

      document.getElementById('match-form').reset();
      document.getElementById('winner-score').value = 21;
      document.getElementById('loser-score').value = 0;
      refreshAllViews();
    },
    { action: "MATCH_ADD", detail: "id=" + newMatch.id + " date=" + newMatch.date + " | " + n1 + " (" + winnerPts + ") - (" + loserPts + ") " + n2 }
  );
}

function editMatchScore(matchId) {
  let match = window.state.matches.find(m => m.id === matchId);
  if (!match) return;

  let n1 = match.team1.map(id => getPlayerName(id)).join(' & ');
  let n2 = match.team2.map(id => getPlayerName(id)).join(' & ');
  let oldA = match.scores[0].a, oldB = match.scores[0].b;

  let newWinnerScore = prompt(`Editing Match:\n${n1} vs ${n2}\n\nEnter new WINNER score:`, oldA);
  if (newWinnerScore === null) return;
  let newLoserScore = prompt(`Enter new RUNNER-UP score:`, oldB);
  if (newLoserScore === null) return;

  let nextA = parseInt(newWinnerScore) || 21;
  let nextB = parseInt(newLoserScore) || 0;
  match.scores[0].a = nextA;
  match.scores[0].b = nextB;

  commitToGitHub(
    { players: window.state.players, matches: window.state.matches },
    function() {
      refreshAllViews();
      alert("Match score updated!");
    },
    { action: "MATCH_EDIT", detail: "id=" + match.id + " date=" + match.date + " | " + n1 + " vs " + n2 + " | " + oldA + "-" + oldB + " -> " + nextA + "-" + nextB }
  );
}

function deleteMatch(matchId) {
  if (!window.state.isAdmin) return;
  let idx = window.state.matches.findIndex(m => m.id === matchId);
  if (idx === -1) return;

  let match = window.state.matches[idx];
  let n1 = match.team1.map(id => getPlayerName(id)).join(' & ');
  let n2 = match.team2.map(id => getPlayerName(id)).join(' & ');
  let s = match.scores[0];

  if (!confirm(`Delete this match?\n${match.date}: ${n1} (${s.a}) - (${s.b}) ${n2}`)) return;

  window.state.matches.splice(idx, 1);

  commitToGitHub(
    { players: window.state.players, matches: window.state.matches },
    function() {
      refreshAllViews();
      alert("Match deleted.");
    },
    { action: "MATCH_DELETE", detail: "id=" + match.id + " date=" + match.date + " | " + n1 + " (" + s.a + ") - (" + s.b + ") " + n2 }
  );
}

function handleAddPlayer(e) {
  e.preventDefault();
  let input = document.getElementById('new-player-name'), name = input.value.trim();
  let bracketSelect = document.getElementById('new-player-age-bracket'), bracket = bracketSelect.value;
  if (name && bracket) {
    let newPlayer = { id: 'p_' + Date.now(), name: name, ageBracket: bracket };
    window.state.players.push(newPlayer);
    commitToGitHub(
      { players: window.state.players, matches: window.state.matches },
      function() {
        input.value = '';
        bracketSelect.value = '';
        refreshAllViews();
        alert(name + " added!");
      },
      { action: "PLAYER_ADD", detail: "id=" + newPlayer.id + " name=\"" + name + "\" bracket=" + bracket }
    );
  }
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

  let player = window.state.players.find(p => p.id === id);
  if (player) {
    let oldName = player.name, oldBracket = player.ageBracket;
    player.name = name;
    player.ageBracket = bracket;
    commitToGitHub(
      { players: window.state.players, matches: window.state.matches },
      function() {
        toggleEditPlayerModal(false);
        refreshAllViews();
      },
      { action: "PLAYER_EDIT", detail: "id=" + id + " | \"" + oldName + "\" (" + oldBracket + ") -> \"" + name + "\" (" + bracket + ")" }
    );
  }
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

function handleAuthToggle() {
  if (!window.state.isAdmin) {
    document.getElementById('login-modal').classList.remove('hidden');
  } else {
    window.state.isAdmin = false;
    window.state.adminPasscode = null;
    document.querySelectorAll('.admin-only').forEach(el => el.classList.add('hidden'));
    document.getElementById('badge-view-mode').innerText = "Public View";
    document.getElementById('badge-view-mode').className = "px-2 py-0.5 rounded-full text-[10px] font-bold border bg-slate-800 text-slate-400 border-slate-700";
    document.getElementById('btn-auth-toggle').innerText = "Admin";
    switchTab('leaderboard');
    renderNightLogModalContent();
  }
}

function toggleLoginModal(show) {
  document.getElementById('login-modal').classList.toggle('hidden', !show);
}

function toggleNightLogModal(show) {
  document.getElementById('night-log-modal').classList.toggle('hidden', !show);
  if (show) renderNightLogModalContent();
}

async function handleAdminLogin(e) {
  e.preventDefault();
  var passcode = document.getElementById('admin-pass-input').value;
  try {
    if (await verifyAdminPasscode(passcode)) {
    window.state.adminPasscode = passcode;
    window.state.isAdmin = true;
    toggleLoginModal(false);
    document.querySelectorAll('.admin-only').forEach(el => el.classList.remove('hidden'));
    document.getElementById('badge-view-mode').innerText = "Admin Mode";
    document.getElementById('badge-view-mode').className = "px-2 py-0.5 rounded-full text-[10px] font-bold border bg-emerald-950 text-emerald-400 border-emerald-800";
    document.getElementById('btn-auth-toggle').innerText = "Exit Admin";
    switchTab('record');
    renderNightLogModalContent();
    resetInactivityTimer();
    } else {
      alert("Incorrect passcode!");
    }
  } catch (err) {
    alert("Admin login unavailable: " + err.message);
  }
}

var inactivityTimer;
function resetInactivityTimer() {
  clearTimeout(inactivityTimer);
  if (window.state.isAdmin) {
    inactivityTimer = setTimeout(() => {
      switchTab('record');
      document.getElementById('match-form').reset();
      document.getElementById('winner-score').value = 21;
      document.getElementById('loser-score').value = 0;
      document.getElementById('submit-success-banner').classList.add('hidden');
    }, 60000);
  }
}
['click', 'touchstart', 'mousemove'].forEach(evt => window.addEventListener(evt, resetInactivityTimer));

window.onload = initData;
