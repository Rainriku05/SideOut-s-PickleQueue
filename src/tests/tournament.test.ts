import { describe, expect, it } from "vitest";
import type { Tournament, TournamentBracket, TournamentMatchCode } from "../models";
import { buildLeaderboard } from "../ranking/calculatePlayerRanking";
import { createEmptyAppData, validateImportedData } from "../services/storage/db";
import {
  completeTournamentMatch,
  startTournament
} from "../tournament/advanceWinner";
import { calculateBracketStandings } from "../tournament/calculateStandings";
import {
  createMiniTournament,
  tournamentTeamById
} from "../tournament/createTournament";
import { scheduleConsecutivePenalty } from "../tournament/optimizeRoundRobinSchedule";
import { resetTournamentMatchResult } from "../tournament/resetDownstreamMatches";
import { resolveTournamentTieDraw } from "../tournament/resolveTieDraw";
import { randomizeTournamentMatchups } from "../tournament/shuffleTeams";
import { tournamentRankingMatches } from "../tournament/tournamentRanking";
import { player } from "./testFactories";

const now = "2026-08-19T08:00:00.000Z";
const later = "2026-08-19T08:12:00.000Z";

function createTournament(): Tournament {
  return createMiniTournament([], now, () => "tournament_test");
}

function matchByCode(tournament: Tournament, code: TournamentMatchCode) {
  const match = tournament.matches.find((item) => item.code === code);
  if (!match) throw new Error(`Missing match ${code}`);
  return match;
}

function matchBetween(
  tournament: Tournament,
  bracket: TournamentBracket,
  team1Id: string,
  team2Id: string
) {
  const match = tournament.matches.find(
    (item) =>
      item.stage === "ROUND_ROBIN" &&
      item.bracket === bracket &&
      ((item.team1Id === team1Id && item.team2Id === team2Id) ||
        (item.team1Id === team2Id && item.team2Id === team1Id))
  );
  if (!match) throw new Error("Missing round robin match");
  return match;
}

function completeByWinner(
  tournament: Tournament,
  matchId: string,
  winnerTeamId: string,
  winnerScore = 11,
  loserScore = 7
): Tournament {
  const match = tournament.matches.find((item) => item.id === matchId);
  if (!match?.team1Id || !match.team2Id) throw new Error("Match missing teams");
  const team1Score = match.team1Id === winnerTeamId ? winnerScore : loserScore;
  const team2Score = match.team2Id === winnerTeamId ? winnerScore : loserScore;
  return completeTournamentMatch(
    tournament,
    match.id,
    winnerTeamId,
    later,
    team1Score,
    team2Score
  );
}

function completeRoundRobin(
  tournament: Tournament,
  bracket: TournamentBracket,
  winnerIndex: number,
  loserIndex: number,
  winnerScore = 11,
  loserScore = 7
): Tournament {
  const teams = bracket === "A" ? tournament.bracketA : tournament.bracketB;
  const winnerId = teams[winnerIndex].id;
  const loserId = teams[loserIndex].id;
  return completeByWinner(
    tournament,
    matchBetween(tournament, bracket, winnerId, loserId).id,
    winnerId,
    winnerScore,
    loserScore
  );
}

function completeBracketStraight(
  tournament: Tournament,
  bracket: TournamentBracket
): Tournament {
  let next = tournament;
  next = completeRoundRobin(next, bracket, 0, 1, 11, 5);
  next = completeRoundRobin(next, bracket, 0, 2, 11, 6);
  next = completeRoundRobin(next, bracket, 0, 3, 11, 7);
  next = completeRoundRobin(next, bracket, 1, 2, 11, 6);
  next = completeRoundRobin(next, bracket, 1, 3, 11, 7);
  next = completeRoundRobin(next, bracket, 2, 3, 11, 8);
  return next;
}

describe("tournament mode", () => {
  it("generates six unique round robin matches per bracket", () => {
    const tournament = createTournament();

    for (const bracket of ["A", "B"] as const) {
      const matches = tournament.matches.filter(
        (match) => match.stage === "ROUND_ROBIN" && match.bracket === bracket
      );
      const appearances = new Map<string, number>();
      const pairs = new Set<string>();

      for (const match of matches) {
        expect(match.team1Id).not.toBe(match.team2Id);
        const pair = [match.team1Id, match.team2Id].sort().join("|");
        pairs.add(pair);
        for (const teamId of [match.team1Id, match.team2Id]) {
          if (teamId) appearances.set(teamId, (appearances.get(teamId) ?? 0) + 1);
        }
      }

      expect(matches).toHaveLength(6);
      expect(pairs.size).toBe(6);
      expect([...appearances.values()]).toEqual([3, 3, 3, 3]);
    }
  });

  it("randomizes schedule order without changing bracket membership or duplicate pairs", () => {
    const tournament = createTournament();
    const randomized = randomizeTournamentMatchups(tournament, () => 0.42);

    for (const bracket of ["A", "B"] as const) {
      const originalPairs = tournament.matches
        .filter((match) => match.stage === "ROUND_ROBIN" && match.bracket === bracket)
        .map((match) => [match.team1Id, match.team2Id].sort().join("|"))
        .sort();
      const randomizedMatches = randomized.matches.filter(
        (match) => match.stage === "ROUND_ROBIN" && match.bracket === bracket
      );
      const randomizedPairs = randomizedMatches
        .map((match) => [match.team1Id, match.team2Id].sort().join("|"))
        .sort();

      expect(randomizedPairs).toEqual(originalPairs);
      expect(randomizedMatches.every((match) => match.bracket === bracket)).toBe(true);
      expect(scheduleConsecutivePenalty(randomizedMatches)).toBeLessThanOrEqual(2);
    }
  });

  it("ranks a clean 3-0, 2-1, 1-2, 0-3 bracket correctly", () => {
    const tournament = completeBracketStraight(startTournament(createTournament(), now), "A");
    const standings = calculateBracketStandings(tournament, "A");

    expect(standings.standings.map((standing) => standing.teamId)).toEqual(
      tournament.bracketA.map((team) => team.id)
    );
    expect(standings.standings.map((standing) => standing.wins)).toEqual([3, 2, 1, 0]);
    expect(standings.qualifiers).toEqual([
      tournament.bracketA[0].id,
      tournament.bracketA[1].id
    ]);
  });

  it("uses head-to-head for an exact two-team tie", () => {
    let tournament = startTournament(createTournament(), now);
    tournament = completeRoundRobin(tournament, "A", 1, 0);
    tournament = completeRoundRobin(tournament, "A", 0, 2);
    tournament = completeRoundRobin(tournament, "A", 0, 3);
    tournament = completeRoundRobin(tournament, "A", 1, 2);
    tournament = completeRoundRobin(tournament, "A", 3, 1);
    tournament = completeRoundRobin(tournament, "A", 2, 3);

    const standings = calculateBracketStandings(tournament, "A");

    expect(standings.standings[0].teamId).toBe(tournament.bracketA[1].id);
    expect(standings.standings[1].teamId).toBe(tournament.bracketA[0].id);
    expect(standings.standings[0].tieBreakNote).toBe("Head-to-head");
  });

  it("uses point differential and points scored for a circular three-team tie", () => {
    let tournament = startTournament(createTournament(), now);
    tournament = completeRoundRobin(tournament, "A", 0, 1, 11, 10);
    tournament = completeRoundRobin(tournament, "A", 1, 2, 11, 6);
    tournament = completeRoundRobin(tournament, "A", 2, 0, 11, 8);
    tournament = completeRoundRobin(tournament, "A", 0, 3, 11, 0);
    tournament = completeRoundRobin(tournament, "A", 1, 3, 11, 0);
    tournament = completeRoundRobin(tournament, "A", 2, 3, 11, 0);

    const standings = calculateBracketStandings(tournament, "A");

    expect(standings.standings[0].teamId).toBe(tournament.bracketA[1].id);
    expect(standings.standings[1].teamId).toBe(tournament.bracketA[0].id);
    expect(standings.standings[2].teamId).toBe(tournament.bracketA[2].id);
  });

  it("requires a saved random draw when all prior tiebreakers remain tied", () => {
    let tournament = startTournament(createTournament(), now);
    tournament = completeRoundRobin(tournament, "A", 0, 1, 11, 9);
    tournament = completeRoundRobin(tournament, "A", 1, 2, 11, 9);
    tournament = completeRoundRobin(tournament, "A", 2, 0, 11, 9);
    tournament = completeRoundRobin(tournament, "A", 0, 3, 11, 0);
    tournament = completeRoundRobin(tournament, "A", 1, 3, 11, 0);
    tournament = completeRoundRobin(tournament, "A", 2, 3, 11, 0);

    const beforeDraw = calculateBracketStandings(tournament, "A");
    expect(beforeDraw.qualifiers).toBeUndefined();
    expect(beforeDraw.unresolvedTieGroups[0].teamIds).toHaveLength(3);

    tournament = resolveTournamentTieDraw(
      tournament,
      "A",
      beforeDraw.unresolvedTieGroups[0].key,
      () => 0
    );
    const afterDraw = calculateBracketStandings(tournament, "A");

    expect(afterDraw.qualifiers).toHaveLength(2);
    expect(afterDraw.unresolvedTieGroups).toHaveLength(0);
    expect(Object.values(tournament.tieBreakDraws ?? {})[0]).toHaveLength(3);
  });

  it("creates crossover semifinals as A1 vs B2 and B1 vs A2", () => {
    let tournament = startTournament(createTournament(), now);
    tournament = completeBracketStraight(tournament, "A");
    tournament = completeBracketStraight(tournament, "B");

    expect(matchByCode(tournament, "SF1").team1Id).toBe(tournament.bracketA[0].id);
    expect(matchByCode(tournament, "SF1").team2Id).toBe(tournament.bracketB[1].id);
    expect(matchByCode(tournament, "SF2").team1Id).toBe(tournament.bracketB[0].id);
    expect(matchByCode(tournament, "SF2").team2Id).toBe(tournament.bracketA[1].id);
    expect(matchByCode(tournament, "SF1").team2Id).not.toBe(tournament.bracketA[1].id);
    expect(matchByCode(tournament, "SF2").team1Id).not.toBe(tournament.bracketA[0].id);
  });

  it("advances semifinal winners into the championship", () => {
    let tournament = startTournament(createTournament(), now);
    tournament = completeBracketStraight(tournament, "A");
    tournament = completeBracketStraight(tournament, "B");
    const sf1 = matchByCode(tournament, "SF1");
    const sf2 = matchByCode(tournament, "SF2");

    tournament = completeByWinner(tournament, sf1.id, sf1.team1Id ?? "");
    tournament = completeByWinner(tournament, sf2.id, sf2.team2Id ?? "");

    expect(matchByCode(tournament, "CHAMPIONSHIP").team1Id).toBe(sf1.team1Id);
    expect(matchByCode(tournament, "CHAMPIONSHIP").team2Id).toBe(sf2.team2Id);
    expect(matchByCode(tournament, "CHAMPIONSHIP").status).toBe("READY");
  });

  it("undoes a group result and recalculates qualification and playoff slots", () => {
    let tournament = startTournament(createTournament(), now);
    tournament = completeBracketStraight(tournament, "A");
    tournament = completeBracketStraight(tournament, "B");
    expect(matchByCode(tournament, "SF1").status).toBe("READY");

    const groupMatch = matchBetween(
      tournament,
      "A",
      tournament.bracketA[0].id,
      tournament.bracketA[1].id
    );
    tournament = resetTournamentMatchResult(tournament, groupMatch.id);

    expect(calculateBracketStandings(tournament, "A").qualifiers).toBeUndefined();
    expect(matchByCode(tournament, "SF1").team1Id).toBeUndefined();
    expect(matchByCode(tournament, "SF2").team2Id).toBeUndefined();
  });

  it("stores the championship winner as tournament champion", () => {
    let tournament = startTournament(createTournament(), now);
    tournament = completeBracketStraight(tournament, "A");
    tournament = completeBracketStraight(tournament, "B");
    tournament = completeByWinner(tournament, matchByCode(tournament, "SF1").id, matchByCode(tournament, "SF1").team1Id ?? "");
    tournament = completeByWinner(tournament, matchByCode(tournament, "SF2").id, matchByCode(tournament, "SF2").team1Id ?? "");
    const championship = matchByCode(tournament, "CHAMPIONSHIP");

    tournament = completeByWinner(tournament, championship.id, championship.team2Id ?? "");

    expect(tournament.status).toBe("COMPLETED");
    expect(tournament.championTeamId).toBe(championship.team2Id);
  });

  it("serializes and restores tournament progress", () => {
    let tournament = startTournament(createTournament(), now);
    tournament = completeRoundRobin(tournament, "A", 0, 1, 11, 8);

    const appData = { ...createEmptyAppData(), tournaments: [tournament] };
    const restored = JSON.parse(JSON.stringify(appData));

    expect(validateImportedData(restored)).toBe(true);
    expect(restored.tournaments[0].matches).toEqual(tournament.matches);
  });

  it("only contributes to rankings when enabled and avoids double counting edits", () => {
    const players = [
      player("melrose", "Melrose"),
      player("panny", "Panny"),
      player("john", "John"),
      player("fonts", "Fonts")
    ];
    let tournament = startTournament(createMiniTournament(players, now, () => "ranking"), now);
    const sf1 = matchBetween(
      tournament,
      "A",
      tournament.bracketA[0].id,
      tournament.bracketA[1].id
    );
    tournament = completeByWinner(tournament, sf1.id, sf1.team1Id ?? "", 11, 8);
    tournament = completeByWinner(tournament, sf1.id, sf1.team2Id ?? "", 11, 9);

    const disabledMatches = tournamentRankingMatches([tournament]);
    const enabledMatches = tournamentRankingMatches([
      { ...tournament, countResultsInRankings: true }
    ]);
    const leaderboard = buildLeaderboard(players, enabledMatches, {
      minimumRankedGames: 1
    });

    expect(disabledMatches).toHaveLength(0);
    expect(enabledMatches).toHaveLength(1);
    expect(leaderboard.find((entry) => entry.player.id === "john")?.stats.wins).toBe(1);
    expect(leaderboard.find((entry) => entry.player.id === "melrose")?.stats.losses).toBe(1);
  });

  it("links preset names to existing players when names match", () => {
    const tournament = createMiniTournament(
      [player("melrose-id", "Melrose"), player("gab-id", "Gab")],
      now,
      () => "linked"
    );

    expect(tournament.bracketA[0].player1.playerId).toBe("melrose-id");
    expect(tournament.bracketA[3].player2.playerId).toBe("gab-id");
    expect(tournamentTeamById(tournament, tournament.bracketA[0].id)?.player1.name).toBe(
      "Melrose"
    );
  });
});
