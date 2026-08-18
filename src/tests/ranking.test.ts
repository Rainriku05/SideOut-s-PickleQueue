import { describe, expect, it } from "vitest";
import { buildLeaderboard, calculateRankingScore } from "../ranking/calculatePlayerRanking";
import { sortLeaderboard } from "../ranking/sortLeaderboard";
import { completedMatch, player } from "./testFactories";

describe("rankings", () => {
  it("ranks a higher win percentage above a lower win percentage", () => {
    const players = [player("a", "A"), player("b", "B")];
    const matches = [
      ...Array.from({ length: 8 }, (_, index) => completedMatch(`a-win-${index}`, ["a", "x"], ["b", "y"], "TEAM_A")),
      ...Array.from({ length: 2 }, (_, index) => completedMatch(`a-loss-${index}`, ["a", "x"], ["b", "y"], "TEAM_B")),
      ...Array.from({ length: 7 }, (_, index) => completedMatch(`b-extra-win-${index}`, ["b", "z"], ["c", "d"], "TEAM_A", { sessionId: "session_2" })),
      ...Array.from({ length: 3 }, (_, index) => completedMatch(`b-extra-loss-${index}`, ["b", "z"], ["c", "d"], "TEAM_B", { sessionId: "session_2" }))
    ];

    const leaderboard = sortLeaderboard(
      buildLeaderboard(players, matches, { minimumRankedGames: 5 })
    );

    expect(leaderboard[0].player.id).toBe("a");
  });

  it("keeps a perfect 4-0 player unranked when the minimum is five games", () => {
    const stats = {
      rankedGames: 4,
      wins: 4,
      losses: 0
    };

    expect(calculateRankingScore(stats, 5)).toBe(0);
  });

  it("does not count games without recorded results in W-L or win rate", () => {
    const leaderboard = buildLeaderboard(
      [player("a", "A")],
      [
        completedMatch("tracked", ["a", "b"], ["c", "d"], "TEAM_A"),
        completedMatch("untracked", ["a", "b"], ["c", "d"])
      ],
      { minimumRankedGames: 1 }
    );

    expect(leaderboard[0].stats.gamesPlayed).toBe(2);
    expect(leaderboard[0].stats.rankedGames).toBe(1);
    expect(leaderboard[0].stats.wins).toBe(1);
    expect(leaderboard[0].stats.losses).toBe(0);
    expect(leaderboard[0].stats.winPercentage).toBe(1);
  });

  it("limits the session leaderboard to the current session", () => {
    const players = [player("a", "A")];
    const matches = [
      completedMatch("session", ["a", "b"], ["c", "d"], "TEAM_A", { sessionId: "session_1" }),
      completedMatch("other", ["a", "b"], ["c", "d"], "TEAM_A", { sessionId: "session_2" })
    ];

    const sessionBoard = buildLeaderboard(players, matches, {
      minimumRankedGames: 1,
      sessionId: "session_1"
    });
    const allTimeBoard = buildLeaderboard(players, matches, { minimumRankedGames: 1 });

    expect(sessionBoard[0].stats.gamesPlayed).toBe(1);
    expect(allTimeBoard[0].stats.gamesPlayed).toBe(2);
  });

  it("aggregates completed sessions into all-time rankings", () => {
    const players = [player("a", "A")];
    const matches = [
      completedMatch("one", ["a", "b"], ["c", "d"], "TEAM_A", { sessionId: "session_1" }),
      completedMatch("two", ["a", "b"], ["c", "d"], "TEAM_B", { sessionId: "session_2" })
    ];

    const allTimeBoard = buildLeaderboard(players, matches, { minimumRankedGames: 1 });

    expect(allTimeBoard[0].stats.gamesPlayed).toBe(2);
    expect(allTimeBoard[0].stats.wins).toBe(1);
    expect(allTimeBoard[0].stats.losses).toBe(1);
  });
});
