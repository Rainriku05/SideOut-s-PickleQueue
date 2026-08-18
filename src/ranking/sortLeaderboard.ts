import type { LeaderboardEntry } from "../models";

export function sortLeaderboard(entries: LeaderboardEntry[]): LeaderboardEntry[] {
  let rank = 1;
  return [...entries]
    .sort((a, b) => {
      if (a.stats.isRanked !== b.stats.isRanked) {
        return a.stats.isRanked ? -1 : 1;
      }
      if (a.stats.rankingScore !== b.stats.rankingScore) {
        return b.stats.rankingScore - a.stats.rankingScore;
      }
      if (a.stats.winLossDifference !== b.stats.winLossDifference) {
        return b.stats.winLossDifference - a.stats.winLossDifference;
      }
      if (a.stats.wins !== b.stats.wins) return b.stats.wins - a.stats.wins;
      if (a.stats.gamesPlayed !== b.stats.gamesPlayed) {
        return b.stats.gamesPlayed - a.stats.gamesPlayed;
      }
      return a.player.name.localeCompare(b.player.name);
    })
    .map((entry) => ({
      ...entry,
      stats: {
        ...entry.stats,
        rank: entry.stats.isRanked ? rank++ : undefined
      }
    }));
}
