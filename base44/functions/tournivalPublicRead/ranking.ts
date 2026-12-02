// Shared ranking algorithm mirrored from tournivalEngine.js.
export function computeLeaderboard(playerIds, rounds, results, playerMap, seedOrder = playerIds) {
  const seedIndex = new Map(seedOrder.map((id,i)=>[id,i]));
  const stats = {};
  for (const id of playerIds) {
    stats[id] = { id, name: playerMap[id] || id, played: 0, wins: 0, losses: 0, pf: 0, pa: 0, points: 0 };
  }

  for (const round of rounds) {
    const roundResults = results[round.roundNumber] || {};
    for (const court of round.courts) {
      const result = roundResults[court.courtNumber];
      if (!result) continue;

      const winTeam = result.winner === 'A' ? court.teamA : court.teamB;
      const loseTeam = result.winner === 'A' ? court.teamB : court.teamA;
      const winScore = result.winner === 'A' ? result.scoreA : result.scoreB;
      const loseScore = result.winner === 'A' ? result.scoreB : result.scoreA;

      for (const id of winTeam) {
        if (!stats[id]) continue;
        stats[id].played++;
        stats[id].wins++;
        stats[id].points += 2;
        stats[id].pf += (winScore || 0);
        stats[id].pa += (loseScore || 0);
      }
      for (const id of loseTeam) {
        if (!stats[id]) continue;
        stats[id].played++;
        stats[id].losses++;
        stats[id].pf += (loseScore || 0);
        stats[id].pa += (winScore || 0);
      }
    }
  }

  return Object.values(stats)
    .map(s => ({ ...s, diff: s.pf - s.pa }))
    .sort((a, b) => {
      if (b.points !== a.points) return b.points - a.points;
      if (b.diff !== a.diff) return b.diff - a.diff;
      return b.pf - a.pf || (seedIndex.get(a.id) ?? Infinity) - (seedIndex.get(b.id) ?? Infinity);
    });
}

