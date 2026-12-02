function getTeamAvgElo(teamIds, playerMap) {
  if (!Array.isArray(teamIds) || teamIds.length === 0) return INITIAL_ELO;
  let sum = 0, count = 0;
  teamIds.forEach(id => {
    if (playerMap[id]) {
      sum += playerMap[id].elo;
      count++;
    }
  });
  return count > 0 ? sum / count : INITIAL_ELO;
}

function recalculateAllStats() {
  let map = {};
  window.state.players.forEach(p => {
    map[p.id] = {
      id: p.id,
      name: p.name,
      ageBracket: p.ageBracket || "20-30",
      elo: INITIAL_ELO,
      matches: 0,
      wins: 0,
      losses: 0,
      ptsFor: 0,
      ptsAg: 0,
      streak: 0,
      maxStreak: 0,
      partners: new Set(),
      upsetWins: 0
    };
  });

  window.state.matches.forEach(m => {
    let t1 = Array.isArray(m.team1) ? m.team1 : [];
    let t2 = Array.isArray(m.team2) ? m.team2 : [];
    let s = (Array.isArray(m.scores) && m.scores[0]) ? m.scores[0] : { a: 0, b: 0 };
    if (s.a === s.b) return;

    let t1Won = s.a > s.b;
    let avgElo1 = getTeamAvgElo(t1, map);
    let avgElo2 = getTeamAvgElo(t2, map);

    let expected1 = 1 / (1 + Math.pow(10, (avgElo2 - avgElo1) / 400));
    let expected2 = 1 - expected1;

    let actual1 = t1Won ? 1 : 0;
    let actual2 = t1Won ? 0 : 1;

    let delta1 = ELO_K * (actual1 - expected1);
    let delta2 = ELO_K * (actual2 - expected2);

    let avgEloWin = t1Won ? avgElo1 : avgElo2;
    let avgEloLoss = t1Won ? avgElo2 : avgElo1;
    let isUpset = avgEloLoss > avgEloWin;

    t1.forEach(id => {
      if (!map[id]) return;
      map[id].matches++;
      map[id].ptsFor += s.a;
      map[id].ptsAg += s.b;
      if (t1Won) {
        map[id].wins++;
        map[id].streak++;
        if (map[id].streak > map[id].maxStreak) map[id].maxStreak = map[id].streak;
        if (isUpset) map[id].upsetWins++;
      } else {
        map[id].losses++;
        map[id].streak = 0;
      }
      map[id].elo += delta1;
      t1.forEach(pId => { if (pId !== id) map[id].partners.add(pId); });
    });

    t2.forEach(id => {
      if (!map[id]) return;
      map[id].matches++;
      map[id].ptsFor += s.b;
      map[id].ptsAg += s.a;
      if (!t1Won) {
        map[id].wins++;
        map[id].streak++;
        if (map[id].streak > map[id].maxStreak) map[id].maxStreak = map[id].streak;
        if (isUpset) map[id].upsetWins++;
      } else {
        map[id].losses++;
        map[id].streak = 0;
      }
      map[id].elo += delta2;
      t2.forEach(pId => { if (pId !== id) map[id].partners.add(pId); });
    });
  });

  let arr = Object.values(map).map(p => {
    p.winRate = p.matches > 0 ? p.wins / p.matches : 0;
    p.ratio = p.ptsAg > 0 ? p.ptsFor / p.ptsAg : p.ptsFor;
    p.uniquePartners = p.partners.size;
    return p;
  });

  let rMvp = [...arr].sort((a, b) => b.elo - a.elo);
  let rSoc = [...arr].sort((a, b) => b.uniquePartners - a.uniquePartners);
  let rIrn = [...arr].sort((a, b) => b.matches - a.matches);
  let rUnd = [...arr].sort((a, b) => b.upsetWins - a.upsetWins);
  let rStr = [...arr].sort((a, b) => b.maxStreak - a.maxStreak);
  let rImp = [...arr].sort((a, b) => (b.elo - INITIAL_ELO) - (a.elo - INITIAL_ELO));

  window.state.computedRankings = {
    mvp: rMvp,
    social: rSoc,
    iron: rIrn,
    underdog: rUnd,
    streak: rStr,
    improved: rImp
  };
  window.state.computedPlayers = rMvp;
}
