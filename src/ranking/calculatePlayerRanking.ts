import type { LeaderboardEntry, Match, Player, PlayerStats, Winner } from "../models";

export function calculateRankingScore(
  stats: Pick<PlayerStats, "rankedGames" | "wins" | "losses">,
  minimumRankedGames: number
): number {
  if (stats.rankedGames < minimumRankedGames) return 0;
  const winPercentage = stats.rankedGames > 0 ? stats.wins / stats.rankedGames : 0;
  return winPercentage * 1000 + (stats.wins - stats.losses) * 10 + stats.wins;
}

function didPlayerWin(match: Match, playerId: string): boolean | undefined {
  if (!match.resultRecorded || !match.winner) return undefined;
  const winningTeam = match.winner === "TEAM_A" ? match.teamA : match.teamB;
  const losingTeam = match.winner === "TEAM_A" ? match.teamB : match.teamA;
  if (winningTeam.includes(playerId)) return true;
  if (losingTeam.includes(playerId)) return false;
  return undefined;
}

function teammateFor(match: Match, playerId: string): string | undefined {
  if (match.teamA.includes(playerId)) {
    return match.teamA.find((id) => id !== playerId);
  }
  if (match.teamB.includes(playerId)) {
    return match.teamB.find((id) => id !== playerId);
  }
  return undefined;
}

export function calculatePlayerStats(
  playerId: string,
  matches: Match[],
  minimumRankedGames: number,
  waitByPlayerId: Record<string, number> = {}
): PlayerStats {
  const completed = matches
    .filter(
      (match) =>
        match.completedAt &&
        [...match.teamA, ...match.teamB].includes(playerId)
    )
    .sort(
      (a, b) =>
        new Date(a.completedAt ?? a.startedAt).getTime() -
        new Date(b.completedAt ?? b.startedAt).getTime()
    );

  const ranked = completed.filter((match) => match.resultRecorded && match.winner);
  const wins = ranked.filter((match) => didPlayerWin(match, playerId) === true).length;
  const losses = ranked.filter((match) => didPlayerWin(match, playerId) === false).length;

  let currentWinningStreak = 0;
  let bestWinningStreak = 0;
  let currentLosingStreak = 0;
  let activeLosses = 0;
  const partnerCounts = new Map<string, number>();
  const partnerWins = new Map<string, { wins: number; losses: number }>();

  for (const match of completed) {
    const partnerId = teammateFor(match, playerId);
    if (partnerId) {
      partnerCounts.set(partnerId, (partnerCounts.get(partnerId) ?? 0) + 1);
    }

    const won = didPlayerWin(match, playerId);
    if (won === undefined || !partnerId) continue;

    const partnerRecord = partnerWins.get(partnerId) ?? { wins: 0, losses: 0 };
    if (won) {
      currentWinningStreak += 1;
      bestWinningStreak = Math.max(bestWinningStreak, currentWinningStreak);
      activeLosses = 0;
      partnerRecord.wins += 1;
    } else {
      activeLosses += 1;
      currentWinningStreak = 0;
      partnerRecord.losses += 1;
    }
    partnerWins.set(partnerId, partnerRecord);
  }
  currentLosingStreak = activeLosses;

  const totalPlayMilliseconds = completed.reduce(
    (total, match) => total + (match.durationMilliseconds ?? 0),
    0
  );
  const gamesPlayed = completed.length;
  const rankedGames = ranked.length;
  const winPercentage = rankedGames > 0 ? wins / rankedGames : undefined;
  const totalWaitingMilliseconds = waitByPlayerId[playerId] ?? 0;

  const mostFrequentPartnerId = [...partnerCounts.entries()].sort(
    (a, b) => b[1] - a[1]
  )[0]?.[0];
  const mostSuccessfulPartnerId = [...partnerWins.entries()].sort((a, b) => {
    const aGames = a[1].wins + a[1].losses;
    const bGames = b[1].wins + b[1].losses;
    const aPct = aGames > 0 ? a[1].wins / aGames : 0;
    const bPct = bGames > 0 ? b[1].wins / bGames : 0;
    if (bPct !== aPct) return bPct - aPct;
    return bGames - aGames;
  })[0]?.[0];

  const baseStats = {
    playerId,
    gamesPlayed,
    rankedGames,
    wins,
    losses,
    winPercentage,
    winLossDifference: wins - losses,
    isRanked: rankedGames >= minimumRankedGames,
    gamesNeededForRank: Math.max(0, minimumRankedGames - rankedGames),
    averageWaitMilliseconds:
      gamesPlayed > 0 ? totalWaitingMilliseconds / gamesPlayed : 0,
    totalWaitingMilliseconds,
    totalPlayMilliseconds,
    averageMatchDurationMilliseconds:
      gamesPlayed > 0 ? totalPlayMilliseconds / gamesPlayed : 0,
    currentWinningStreak,
    bestWinningStreak,
    currentLosingStreak,
    differentPartners: partnerCounts.size,
    mostFrequentPartnerId,
    mostSuccessfulPartnerId
  } satisfies Omit<PlayerStats, "rankingScore">;

  return {
    ...baseStats,
    rankingScore: calculateRankingScore(baseStats, minimumRankedGames)
  };
}

export function buildLeaderboard(
  players: Player[],
  matches: Match[],
  options: {
    minimumRankedGames: number;
    sessionId?: string;
    waitByPlayerId?: Record<string, number>;
  }
): LeaderboardEntry[] {
  const scopedMatches = options.sessionId
    ? matches.filter((match) => match.sessionId === options.sessionId)
    : matches;

  return players.map((player) => ({
    player,
    stats: calculatePlayerStats(
      player.id,
      scopedMatches,
      options.minimumRankedGames,
      options.waitByPlayerId
    )
  }));
}

export function winningTeam(match: Match): [string, string] | undefined {
  if (!match.resultRecorded || !match.winner) return undefined;
  return match.winner === "TEAM_A" ? match.teamA : match.teamB;
}

export function losingTeam(match: Match): [string, string] | undefined {
  if (!match.resultRecorded || !match.winner) return undefined;
  return match.winner === "TEAM_A" ? match.teamB : match.teamA;
}

export function resultForPlayer(match: Match, playerId: string): Winner | undefined {
  if (!match.resultRecorded || !match.winner) return undefined;
  if (winningTeam(match)?.includes(playerId)) return match.winner;
  return undefined;
}
