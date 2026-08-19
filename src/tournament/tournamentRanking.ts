import type { Match, Tournament, TournamentMatch, TournamentTeam } from "../models";
import { tournamentTeamById } from "./createTournament";

function teamPlayerIds(team: TournamentTeam | undefined): [string, string] | undefined {
  const player1Id = team?.player1.playerId;
  const player2Id = team?.player2.playerId;
  return player1Id && player2Id ? [player1Id, player2Id] : undefined;
}

function tournamentMatchToRankingMatch(
  tournament: Tournament,
  match: TournamentMatch
): Match | undefined {
  if (
    !tournament.countResultsInRankings ||
    match.status !== "COMPLETED" ||
    !match.completedAt ||
    !match.winnerTeamId
  ) {
    return undefined;
  }

  const team1 = tournamentTeamById(tournament, match.team1Id);
  const team2 = tournamentTeamById(tournament, match.team2Id);
  const teamA = teamPlayerIds(team1);
  const teamB = teamPlayerIds(team2);
  if (!teamA || !teamB) return undefined;

  return {
    id: `tournament-${tournament.id}-${match.id}`,
    sessionId: `tournament-${tournament.id}`,
    courtId: `tournament-${tournament.id}`,
    courtNumber: 0,
    teamA,
    teamB,
    winner: match.winnerTeamId === match.team1Id ? "TEAM_A" : "TEAM_B",
    startedAt: match.startedAt ?? match.completedAt,
    completedAt: match.completedAt,
    durationMilliseconds:
      match.startedAt && match.completedAt
        ? Math.max(
            0,
            new Date(match.completedAt).getTime() -
              new Date(match.startedAt).getTime()
          )
        : 0,
    resultRecorded: true,
    queueOrderAtSelection: [...teamA, ...teamB]
  };
}

export function tournamentRankingMatches(tournaments: Tournament[] = []): Match[] {
  return tournaments.flatMap((tournament) =>
    tournament.matches
      .map((match) => tournamentMatchToRankingMatch(tournament, match))
      .filter((match): match is Match => Boolean(match))
  );
}
